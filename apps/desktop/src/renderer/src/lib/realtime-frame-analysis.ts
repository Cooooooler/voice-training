import type { EssentiaInstance } from '@/lib/analysis-engine';
import {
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
import {
  HARMONIC_COUNT,
  matchHarmonicLevels,
  spectralBalanceDb,
  toDecibels,
} from '@vt/core/harmonics';

export interface RealtimeFrameResult {
  pitchHz: number | null;
  rmsDb: number | null;
  peakDb: number | null;
  harmonicsDb: (number | null)[];
  balanceDb: number | null;
  spectrumDb: number[];
}

function emptyHarmonics(): (number | null)[] {
  return Array.from({ length: HARMONIC_COUNT }, () => null);
}

function emptyResult(): RealtimeFrameResult {
  return {
    pitchHz: null,
    rmsDb: null,
    peakDb: null,
    harmonicsDb: emptyHarmonics(),
    balanceDb: null,
    spectrumDb: [],
  };
}

function peakOf(pcm: Float32Array): number {
  let peak = 0;
  for (const sample of pcm) {
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }
  return peak;
}

function balanceOf(bins: Float32Array, splitBin: number): number | null {
  let low = 0;
  let high = 0;
  for (let bin = 0; bin < bins.length; bin++) {
    const power = bins[bin] * bins[bin];
    if (bin < splitBin) low += power;
    else high += power;
  }
  return spectralBalanceDb(low, high);
}

function harmonicLevels(
  e: EssentiaInstance,
  spectrum: ReturnType<EssentiaInstance['Spectrum']>['spectrum'],
  pitchHz: number,
  sampleRate: number,
): (number | null)[] {
  // 不用 Essentia 的 HarmonicPeaks：它在 Chromium 里会随帧抛数字异常；
  // 谱峰由 SpectralPeaks 生成，这里只做 k·F0 的匹配。
  const peaks = e.SpectralPeaks(
    spectrum,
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
  return matchHarmonicLevels(
    peakFreqs,
    peakMags,
    pitchHz,
    HARMONIC_COUNT,
    HARMONIC_TOLERANCE,
  );
}

/** 用 essentia.js 分析一帧时域 PCM：YIN FFT 音高、RMS、Hann 频谱与谱峰谐波。 */
export function analyzeRealtimeFrame(
  e: EssentiaInstance,
  pcm: Float32Array,
  sampleRate: number,
): RealtimeFrameResult {
  const frameSize = pcm.length;
  if (frameSize < 2 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return emptyResult();
  }
  const input = e.arrayToVector(pcm);
  let rms: number;
  try {
    rms = e.RMS(input).rms;
  } finally {
    input.delete();
  }
  const peak = peakOf(pcm);
  const windowInput = e.arrayToVector(pcm);
  const windowed = e.Windowing(windowInput, true, frameSize, 'hann', 0, false);
  windowInput.delete();
  const spectrum = e.Spectrum(windowed.frame, frameSize);
  windowed.frame.delete();
  const spec = spectrum.spectrum;
  try {
    const bins = e.vectorToArray(spec);
    const spectrumDb = Array.from(bins, (magnitude) => toDecibels(magnitude));
    const voiced =
      Number.isFinite(rms) && rms >= MIN_VOICED_RMS && rms > 0 && peak > 0;
    let pitchHz: number | null = null;
    let harmonicsDb = emptyHarmonics();
    let balanceDb: number | null = null;
    if (voiced) {
      const pitch = e.PitchYinFFT(
        spec,
        frameSize,
        true,
        MAX_F0_HZ,
        MIN_F0_HZ,
        sampleRate,
      );
      if (
        Number.isFinite(pitch.pitch) &&
        pitch.pitch >= MIN_F0_HZ &&
        pitch.pitch <= MAX_F0_HZ &&
        pitch.pitchConfidence >= MIN_PITCH_CONFIDENCE
      ) {
        pitchHz = pitch.pitch;
        harmonicsDb = harmonicLevels(e, spec, pitch.pitch, sampleRate);
        const halfBins = Math.max(1, bins.length - 1);
        const splitBin = Math.min(
          Math.max(1, Math.floor((BALANCE_SPLIT_HZ * frameSize) / sampleRate)),
          halfBins + 1,
        );
        balanceDb = balanceOf(bins, splitBin);
      }
    }
    return {
      pitchHz,
      rmsDb: Number.isFinite(rms) && rms > 0 ? toDecibels(rms) : null,
      peakDb: Number.isFinite(peak) && peak > 0 ? toDecibels(peak) : null,
      harmonicsDb,
      balanceDb,
      spectrumDb,
    };
  } finally {
    spec.delete();
  }
}
