import {
  ANALYSIS_FRAME_SIZE,
  ANALYSIS_HOP_SEC,
  BALANCE_SPLIT_HZ,
  HARMONIC_TOLERANCE,
  MAX_F0_HZ,
  MAX_PEAKS,
  MAX_SPECTRUM_HZ,
  MIN_F0_HZ,
  MIN_PITCH_CONFIDENCE,
  MIN_VOICED_RMS,
  PEAK_MAGNITUDE_FLOOR,
} from '@/lib/audio-analysis-config';
import { downsampleSpectrogramRow } from '@/lib/realtime-analysis';
import type {
  HarmonicFrame,
  PitchSummary,
  SpectralShapeSummary,
  SpectrumSeries,
  VoiceAnalysisResult,
  VolumeSummary,
} from '@vt/core/harmonics';
import {
  HARMONIC_COUNT,
  matchHarmonicLevels,
  spectralBalanceDb,
  summarizeHarmonics,
  toDecibels,
} from '@vt/core/harmonics';
import { median, pct } from '@vt/core/pitch';

export const FRAME_SIZE = ANALYSIS_FRAME_SIZE;
const HOP_SEC = ANALYSIS_HOP_SEC;
const SPECTRUM_POINTS = 128;

type EssentiaConstructor =
  typeof import('essentia.js/dist/essentia.js-core.es.js').default;
export type EssentiaInstance = InstanceType<EssentiaConstructor>;
type EssentiaVector = ReturnType<EssentiaInstance['Spectrum']>['spectrum'];

interface VoicedFrame {
  pitchHz: number;
  harmonicsDb: (number | null)[];
  balanceDb: number | null;
  centroidHz: number;
  rolloffHz: number;
  flatness: number;
}

interface FrameMeasurement {
  rmsDb: number | null;
  voiced: VoicedFrame | null;
  spectrumDb: number[];
}

function maxAbs(pcm: Float32Array): number {
  let peak = 0;
  for (const sample of pcm) {
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }
  return peak;
}

function frameStartsFor(length: number, hop: number): number[] {
  if (length <= FRAME_SIZE) return [0];
  const starts: number[] = [];
  for (let start = 0; start + FRAME_SIZE <= length; start += hop) {
    starts.push(start);
  }
  return starts;
}

function accumulateSpectrum(
  bins: Float32Array,
  splitBin: number,
  maxBin: number,
  powerSum: Float64Array,
): { low: number; high: number } {
  let low = 0;
  let high = 0;
  for (let b = 0; b < bins.length; b++) {
    const power = bins[b] * bins[b];
    if (b < splitBin) low += power;
    else high += power;
    if (b <= maxBin) powerSum[b] += power;
  }
  return { low, high };
}

function measureVoicedFrame(
  e: EssentiaInstance,
  spec: EssentiaVector,
  rms: number,
  sampleRate: number,
  splitBin: number,
  maxBin: number,
  powerSum: Float64Array,
): VoicedFrame | null {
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
    return null;
  }
  const bins = e.vectorToArray(spec);
  const { low, high } = accumulateSpectrum(bins, splitBin, maxBin, powerSum);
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
  return {
    pitchHz: pitch.pitch,
    harmonicsDb,
    balanceDb: spectralBalanceDb(low, high),
    centroidHz: e.Centroid(spec).centroid * (sampleRate / 2),
    rolloffHz: e.RollOff(spec, 0.85, sampleRate).rollOff,
    flatness: e.Flatness(spec).flatness,
  };
}

function measureFrame(
  e: EssentiaInstance,
  frame: Float32Array,
  sampleRate: number,
  splitBin: number,
  maxBin: number,
  powerSum: Float64Array,
): FrameMeasurement {
  const frameVec = e.arrayToVector(frame);
  const rms = e.RMS(frameVec).rms;
  const windowed = e.Windowing(frameVec, true, FRAME_SIZE, 'hann', 0, false);
  frameVec.delete();
  const spectrum = e.Spectrum(windowed.frame, FRAME_SIZE);
  windowed.frame.delete();
  const spec = spectrum.spectrum;
  try {
    return {
      rmsDb: rms >= MIN_VOICED_RMS ? toDecibels(rms) : null,
      voiced: measureVoicedFrame(
        e,
        spec,
        rms,
        sampleRate,
        splitBin,
        maxBin,
        powerSum,
      ),
      spectrumDb: Array.from(e.vectorToArray(spec), (magnitude) =>
        toDecibels(magnitude),
      ),
    };
  } finally {
    spec.delete();
  }
}

function medianOrNull(values: number[]): number | null {
  return values.length === 0 ? null : median(values);
}

function summarizePitch(pitches: number[]): PitchSummary | null {
  if (pitches.length === 0) return null;
  return {
    median: median(pitches),
    p10: pct(pitches, 0.1),
    p90: pct(pitches, 0.9),
    count: pitches.length,
  };
}

function summarizeVolume(rmsDbs: number[], peak: number): VolumeSummary | null {
  if (rmsDbs.length === 0) return null;
  return {
    rmsDbMedian: median(rmsDbs),
    rmsDbP10: pct(rmsDbs, 0.1),
    rmsDbP90: pct(rmsDbs, 0.9),
    peakDb: toDecibels(peak),
  };
}

function summarizeSpectralShape(
  centroids: number[],
  rolloffs: number[],
  flatnesses: number[],
): SpectralShapeSummary {
  return {
    centroidHz: medianOrNull(centroids),
    rolloffHz: medianOrNull(rolloffs),
    flatness: medianOrNull(flatnesses),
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
  if (voicedFrames === 0) return { freqsHz, magnitudeDb };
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
    const meanPower = sum / n / voicedFrames;
    freqsHz.push(((b0 + b1 - 1) / 2) * (sampleRate / FRAME_SIZE));
    magnitudeDb.push(toDecibels(Math.sqrt(Math.max(meanPower, 0))));
  }
  return { freqsHz, magnitudeDb };
}

/**
 * 在渲染进程的 Web Worker 里跑完整分析：逐帧 YIN FFT 音高、RMS、
 * 谱能量与谱峰匹配，再聚合成 VoiceAnalysisResult。
 */
export function analyzePcm(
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
  const harmonicFrames: HarmonicFrame[] = [];
  const pitches: number[] = [];
  const rmsDbs: number[] = [];
  const centroids: number[] = [];
  const rolloffs: number[] = [];
  const flatnesses: number[] = [];
  const pitchHistory: (number | null)[] = [];
  const rmsHistory: (number | null)[] = [];
  const spectrogram: number[][] = [];
  const frameStarts = frameStartsFor(pcm.length, hop);

  for (const start of frameStarts) {
    const frame = new Float32Array(FRAME_SIZE);
    const end = Math.min(start + FRAME_SIZE, pcm.length);
    frame.set(pcm.subarray(start, end));
    const measured = measureFrame(
      e,
      frame,
      sampleRate,
      splitBin,
      maxBin,
      powerSum,
    );
    if (measured.rmsDb !== null) rmsDbs.push(measured.rmsDb);
    rmsHistory.push(measured.rmsDb);
    spectrogram.push(
      downsampleSpectrogramRow(measured.spectrumDb, sampleRate, FRAME_SIZE),
    );
    const voiced = measured.voiced;
    if (voiced === null) {
      pitchHistory.push(null);
      continue;
    }
    pitchHistory.push(voiced.pitchHz);
    pitches.push(voiced.pitchHz);
    harmonicFrames.push({
      harmonicsDb: voiced.harmonicsDb,
      balanceDb: voiced.balanceDb,
    });
    centroids.push(voiced.centroidHz);
    rolloffs.push(voiced.rolloffHz);
    flatnesses.push(voiced.flatness);
  }

  return {
    durationSec,
    sampleRate,
    frameCount: frameStarts.length,
    voicedFrameCount: pitches.length,
    harmonics: harmonicFrames.length
      ? summarizeHarmonics(harmonicFrames)
      : null,
    pitch: summarizePitch(pitches),
    volume: summarizeVolume(rmsDbs, maxAbs(pcm)),
    spectrum: buildSpectrumSeries(powerSum, pitches.length, maxBin, sampleRate),
    spectralShape: summarizeSpectralShape(centroids, rolloffs, flatnesses),
    pitchHistory,
    rmsHistory,
    spectrogram,
  };
}
