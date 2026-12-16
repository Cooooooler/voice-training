import {
  HARMONIC_COUNT,
  matchHarmonicLevels,
  median,
  pct,
  spectralBalanceDb,
  summarizeHarmonics,
  toDecibels,
  type HarmonicFrame,
  type PitchSummary,
  type SpectralShapeSummary,
  type SpectrumSeries,
  type VoiceAnalysisResult,
  type VolumeSummary,
} from '@vt/core';
import type { AnalysisReply, AnalyzeRequest } from './analysis-protocol';

/** 约 85 ms @ 48 kHz：低频（60 Hz）也能把 H1/H2 的主瓣分开 */
const FRAME_SIZE = 4096;
/** 帧移 20 ms：30 秒录音约 1500 帧，统计量足够、耗时也可接受 */
const HOP_SEC = 0.02;
const MIN_F0_HZ = 60;
const MAX_F0_HZ = 500;
const MIN_PITCH_CONFIDENCE = 0.5;
const MIN_VOICED_RMS = 0.003;
const MAX_SPECTRUM_HZ = 8000;
const SPECTRUM_POINTS = 128;
const BALANCE_SPLIT_HZ = 1000;
const PEAK_MAGNITUDE_FLOOR = 1e-6;
const MAX_PEAKS = 100;
const HARMONIC_TOLERANCE = 0.2;

type EssentiaConstructor =
  typeof import('essentia.js/dist/essentia.js-core.es.js').default;
type EssentiaInstance = InstanceType<EssentiaConstructor>;

let engine: EssentiaInstance | null = null;

/**
 * essentia.js 必须按原始 ESM 文件从同源静态路径加载：直接被打包进 worker 后，
 * Rolldown 处理过的 Emscripten 产物会在 HarmonicPeaks 等调用上抛异常。
 * 文件由 electron.vite.config.ts 的 essentiaRuntimePlugin 提供（dev 中间件 / build 拷贝）。
 */
async function getEngine(): Promise<EssentiaInstance> {
  if (engine !== null) return engine;
  const base = import.meta.env.DEV
    ? '/essentia/'
    : new URL('../essentia/', self.location.href).href;
  const core = (await import(
    /* @vite-ignore */ base + 'essentia.js-core.es.js'
  )) as { default: EssentiaConstructor };
  const wasm = (await import(
    /* @vite-ignore */ base + 'essentia-wasm.es.js'
  )) as { EssentiaWASM: unknown };
  engine = new core.default(wasm.EssentiaWASM);
  return engine;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null;
  postMessage(message: AnalysisReply): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent<AnalyzeRequest>): void => {
  void handleMessage(event);
};

async function handleMessage(
  event: MessageEvent<AnalyzeRequest>,
): Promise<void> {
  const request = event.data;
  if (!request || request.type !== 'analyze') return;
  try {
    const instance = await getEngine();
    scope.postMessage({
      type: 'result',
      result: analyzePcm(instance, request.pcm, request.sampleRate),
    });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function analyzePcm(
  e: EssentiaInstance,
  pcm: Float32Array,
  sampleRate: number,
): VoiceAnalysisResult {
  const durationSec = pcm.length / sampleRate;
  const hop = Math.max(1, Math.round(sampleRate * HOP_SEC));
  const halfBins = FRAME_SIZE / 2;
  const maxBin = Math.min(
    Math.floor((MAX_SPECTRUM_HZ * FRAME_SIZE) / sampleRate),
    halfBins,
  );
  const splitBin = Math.min(
    Math.max(1, Math.floor((BALANCE_SPLIT_HZ * FRAME_SIZE) / sampleRate)),
    halfBins + 1,
  );
  const powerSum = new Float64Array(maxBin + 1);
  const frames: HarmonicFrame[] = [];
  const pitches: number[] = [];
  const rmsDbs: number[] = [];
  const centroids: number[] = [];
  const rolloffs: number[] = [];
  const flatnesses: number[] = [];

  let peak = 0;
  for (let i = 0; i < pcm.length; i++) {
    const abs = Math.abs(pcm[i]);
    if (abs > peak) peak = abs;
  }

  const frameStarts: number[] = [];
  if (pcm.length <= FRAME_SIZE) {
    frameStarts.push(0);
  } else {
    for (let start = 0; start + FRAME_SIZE <= pcm.length; start += hop) {
      frameStarts.push(start);
    }
  }

  for (const start of frameStarts) {
    const frame = new Float32Array(FRAME_SIZE);
    const end = Math.min(start + FRAME_SIZE, pcm.length);
    frame.set(pcm.subarray(start, end));
    const frameVec = e.arrayToVector(frame);
    const rms = e.RMS(frameVec).rms;
    const windowed = e.Windowing(frameVec, true, FRAME_SIZE, 'hann', 0, false);
    frameVec.delete();
    const spectrum = e.Spectrum(windowed.frame, FRAME_SIZE);
    windowed.frame.delete();
    const spec = spectrum.spectrum;
    try {
      if (rms >= MIN_VOICED_RMS) rmsDbs.push(toDecibels(rms));
      const pitch = e.PitchYinFFT(
        spec,
        FRAME_SIZE,
        true,
        MAX_F0_HZ,
        MIN_F0_HZ,
        sampleRate,
      );
      if (
        rms < MIN_VOICED_RMS ||
        pitch.pitch <= 0 ||
        pitch.pitchConfidence < MIN_PITCH_CONFIDENCE
      ) {
        continue;
      }
      pitches.push(pitch.pitch);
      const bins = e.vectorToArray(spec);
      let low = 0;
      let high = 0;
      for (let b = 0; b < bins.length; b++) {
        const power = bins[b] * bins[b];
        if (b < splitBin) low += power;
        else high += power;
        if (b <= maxBin) powerSum[b] += power;
      }
      const balanceDb = spectralBalanceDb(low, high);
      const peaks = e.SpectralPeaks(
        spec,
        PEAK_MAGNITUDE_FLOOR,
        MAX_SPECTRUM_HZ,
        MAX_PEAKS,
        0,
        'frequency',
        sampleRate,
      );
      const peakFreqs = e.vectorToArray(peaks.frequencies);
      const peakMags = e.vectorToArray(peaks.magnitudes);
      peaks.frequencies.delete();
      peaks.magnitudes.delete();
      // 不用 Essentia 的 HarmonicPeaks：它在 Chromium 里会随帧抛数字异常；
      // 直接拿 SpectralPeaks 的峰按 k·F0 匹配（纯函数在 @vt/core，有单测）。
      const harmonicsDb = matchHarmonicLevels(
        peakFreqs,
        peakMags,
        pitch.pitch,
        HARMONIC_COUNT,
        HARMONIC_TOLERANCE,
      );
      frames.push({ harmonicsDb, balanceDb });
      centroids.push(e.Centroid(spec).centroid * (sampleRate / 2));
      rolloffs.push(e.RollOff(spec, 0.85, sampleRate).rollOff);
      flatnesses.push(e.Flatness(spec).flatness);
    } finally {
      spec.delete();
    }
  }

  const voicedFrameCount = pitches.length;
  const volume: VolumeSummary | null = rmsDbs.length
    ? {
        rmsDbMedian: median(rmsDbs),
        rmsDbP10: pct(rmsDbs, 0.1),
        rmsDbP90: pct(rmsDbs, 0.9),
        peakDb: toDecibels(peak),
      }
    : null;
  const pitchSummary: PitchSummary | null = voicedFrameCount
    ? {
        median: median(pitches),
        p10: pct(pitches, 0.1),
        p90: pct(pitches, 0.9),
        count: voicedFrameCount,
      }
    : null;
  const spectralShape: SpectralShapeSummary = {
    centroidHz: centroids.length ? median(centroids) : null,
    rolloffHz: rolloffs.length ? median(rolloffs) : null,
    flatness: flatnesses.length ? median(flatnesses) : null,
  };
  return {
    durationSec,
    sampleRate,
    frameCount: frameStarts.length,
    voicedFrameCount,
    harmonics: frames.length ? summarizeHarmonics(frames) : null,
    pitch: pitchSummary,
    volume,
    spectrum: buildSpectrumSeries(
      powerSum,
      voicedFrameCount,
      maxBin,
      sampleRate,
    ),
    spectralShape,
  };
}

function buildSpectrumSeries(
  powerSum: Float64Array,
  voicedFrames: number,
  maxBin: number,
  sampleRate: number,
): SpectrumSeries {
  const freqsHz: number[] = [];
  const magnitudeDb: number[] = [];
  if (voicedFrames === 0 || maxBin < 1) return { freqsHz, magnitudeDb };
  const totalBins = maxBin + 1;
  for (let point = 0; point < SPECTRUM_POINTS; point++) {
    const b0 = Math.floor((point * totalBins) / SPECTRUM_POINTS);
    const b1 = Math.max(
      b0 + 1,
      Math.floor(((point + 1) * totalBins) / SPECTRUM_POINTS),
    );
    let sum = 0;
    let n = 0;
    for (let b = b0; b < b1 && b < totalBins; b++) {
      sum += powerSum[b];
      n += 1;
    }
    const meanPower = n > 0 ? sum / n / voicedFrames : 0;
    freqsHz.push(((b0 + b1 - 1) / 2) * (sampleRate / FRAME_SIZE));
    magnitudeDb.push(toDecibels(Math.sqrt(Math.max(meanPower, 0))));
  }
  return { freqsHz, magnitudeDb };
}
