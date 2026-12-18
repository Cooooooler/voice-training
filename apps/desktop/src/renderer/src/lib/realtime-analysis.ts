import { HARMONIC_COUNT, toDecibels } from '@vt/core';

export const REALTIME_FFT_SIZE = 2048;
export const REALTIME_MAX_HZ = 8000;
export const SPECTROGRAM_ROWS = 96;
export const SPECTROGRAM_BINS = 72;
export const SPECTRUM_POINTS = 96;
export const SPECTRUM_MIN_DB = -100;
export const SPECTRUM_MAX_DB = -10;
export const HARMONIC_MIN_DB = -90;
export const HARMONIC_MAX_DB = -10;
export const LOUDNESS_MIN_DB = -60;
export const LOUDNESS_MAX_DB = 0;
export const PITCH_METER_MIN_HZ = 70;
export const PITCH_METER_MAX_HZ = 320;

export interface TimeDomainStats {
  rms: number;
  peak: number;
  rmsDb: number | null;
  peakDb: number | null;
}

/** 时域帧的 RMS 与峰值；静音时 dB 返回 null，避免把 -200 dB 当成有效读数。 */
export function measureTimeDomain(samples: Float32Array): TimeDomainStats {
  let sumSq = 0;
  let peak = 0;
  for (const value of samples) {
    sumSq += value * value;
    const abs = Math.abs(value);
    if (abs > peak) peak = abs;
  }
  const rms = samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0;
  return {
    rms,
    peak,
    rmsDb: rms > 0 ? toDecibels(rms) : null,
    peakDb: peak > 0 ? toDecibels(peak) : null,
  };
}

/** 每两个采样取一个交给自相关，降低实时音高检测的帧长与耗时。 */
export function downsampleByTwo(
  input: ArrayLike<number>,
  output: Float32Array,
): Float32Array {
  const count = Math.min(output.length, Math.floor(input.length / 2));
  for (let i = 0; i < count; i++) output[i] = input[i * 2];
  return output;
}

function validBinCount(
  spectrumLength: number,
  sampleRate: number,
  fftSize: number,
  maxHz: number,
): number {
  if (sampleRate <= 0 || fftSize <= 0) return spectrumLength;
  const maxBin = Math.floor((maxHz * fftSize) / sampleRate) + 1;
  return Math.min(spectrumLength, Math.max(1, maxBin));
}

function averageFinite(
  values: ArrayLike<number>,
  start: number,
  end: number,
): number | null {
  let sum = 0;
  let count = 0;
  for (let i = start; i < end && i < values.length; i++) {
    const value = values[i];
    if (Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return count > 0 ? sum / count : null;
}

/** 在 k·F0 附近取最高谱线作为第 k 阶谐波电平（dB）。 */
export function harmonicsFromSpectrum(
  spectrumDb: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  pitchHz: number,
): (number | null)[] {
  const result: (number | null)[] = Array.from(
    { length: HARMONIC_COUNT },
    () => null,
  );
  if (
    Number.isNaN(pitchHz) ||
    pitchHz <= 0 ||
    Number.isNaN(sampleRate) ||
    sampleRate <= 0 ||
    Number.isNaN(fftSize) ||
    fftSize <= 0 ||
    spectrumDb.length === 0
  ) {
    return result;
  }
  const binHz = sampleRate / fftSize;
  for (let k = 1; k <= HARMONIC_COUNT; k++) {
    const target = pitchHz * k;
    const center = Math.round(target / binHz);
    if (center >= spectrumDb.length) continue;
    const radius = Math.max(1, Math.round((target * 0.08) / binHz));
    const from = Math.max(1, center - radius);
    const to = Math.min(spectrumDb.length - 1, center + radius);
    let best: number | null = null;
    for (let bin = from; bin <= to; bin++) {
      const value = spectrumDb[bin];
      if (Number.isFinite(value) && (best === null || value > best)) {
        best = value;
      }
    }
    result[k - 1] = best;
  }
  return result;
}

/** 把完整 FFT 频点按频段合并成固定数量的频谱点（dB）。 */
export function downsampleSpectrum(
  spectrumDb: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  points: number = SPECTRUM_POINTS,
  maxHz: number = REALTIME_MAX_HZ,
): number[] {
  if (points <= 0 || spectrumDb.length === 0) return [];
  const bins = validBinCount(spectrumDb.length, sampleRate, fftSize, maxHz);
  const output: number[] = [];
  for (let i = 0; i < points; i++) {
    const start = Math.floor((i * bins) / points);
    const end = Math.min(
      bins,
      Math.max(start + 1, Math.floor(((i + 1) * bins) / points)),
    );
    output.push(averageFinite(spectrumDb, start, end) ?? SPECTRUM_MIN_DB);
  }
  return output;
}

/** 声谱图的一行：把频段能量归一化到 0–1，供画布按强度铺色。 */
export function downsampleSpectrogramRow(
  spectrumDb: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  bins: number = SPECTROGRAM_BINS,
  maxHz: number = REALTIME_MAX_HZ,
): number[] {
  if (bins <= 0 || spectrumDb.length === 0) return [];
  const valid = validBinCount(spectrumDb.length, sampleRate, fftSize, maxHz);
  const row: number[] = [];
  for (let i = 0; i < bins; i++) {
    const start = Math.floor((i * valid) / bins);
    const end = Math.min(
      valid,
      Math.max(start + 1, Math.floor(((i + 1) * valid) / bins)),
    );
    const db = averageFinite(spectrumDb, start, end) ?? SPECTRUM_MIN_DB;
    row.push(normalizeDb(db, SPECTRUM_MIN_DB, SPECTRUM_MAX_DB));
  }
  return row;
}

function normalize(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

export function normalizeDb(
  db: number | null,
  minDb: number,
  maxDb: number,
): number {
  if (db === null || !Number.isFinite(db)) return 0;
  return normalize(db, minDb, maxDb);
}

export function pitchPercent(hz: number | null): number {
  if (hz === null || !Number.isFinite(hz)) return 0;
  return normalize(hz, PITCH_METER_MIN_HZ, PITCH_METER_MAX_HZ) * 100;
}

export function volumePercent(db: number | null): number {
  return normalizeDb(db, LOUDNESS_MIN_DB, LOUDNESS_MAX_DB) * 100;
}

export function harmonicPercent(db: number | null): number {
  return normalizeDb(db, HARMONIC_MIN_DB, HARMONIC_MAX_DB) * 100;
}
