import type { VoiceQuadrant } from '@vt/core/harmonics';
import { TILT_BRIGHT_MIN_DB_PER_OCT } from '@vt/core/harmonics';

export {
  BALANCE_SPLIT_HZ,
  REALTIME_FRAME_SIZE as REALTIME_FFT_SIZE,
} from '@/lib/audio-analysis-config';
export const REALTIME_MAX_HZ = 8000;
export const SPECTROGRAM_ROWS = 96;
export const SPECTROGRAM_BINS = 72;
export const SPECTROGRAM_MIN_HZ = 100;
export const SPECTROGRAM_MAX_HZ = 3000;
export const SPECTROGRAM_FREQ_TICKS = [
  100, 200, 300, 400, 500, 1000, 1500, 2000, 2500, 3000,
] as const;
export const SPECTRUM_POINTS = 96;
export const SPECTRUM_MIN_DB = -100;
export const SPECTRUM_MAX_DB = -10;
export const HARMONIC_MIN_DB = -90;
export const HARMONIC_MAX_DB = -10;
export const LOUDNESS_MIN_DB = -60;
export const LOUDNESS_MAX_DB = 0;
export const PITCH_METER_MIN_HZ = 70;
export const PITCH_METER_MAX_HZ = 320;
export const REALTIME_SAMPLE_INTERVAL_MS = 70;
export const SPECTROGRAM_HISTORY_SECONDS =
  (SPECTROGRAM_ROWS * REALTIME_SAMPLE_INTERVAL_MS) / 1000;
export const SPECTROGRAM_GAMMA = 1.65;
export const PITCH_HISTORY_SECONDS = 10;
export const PITCH_CHART_MIN_HZ = 50;
export const PITCH_CHART_MAX_HZ = 450;
export const PITCH_HISTORY_POINTS = Math.ceil(
  (PITCH_HISTORY_SECONDS * 1000) / REALTIME_SAMPLE_INTERVAL_MS,
);
export const VOLUME_HISTORY_SECONDS = 10;
export const VOLUME_HISTORY_POINTS = Math.ceil(
  (VOLUME_HISTORY_SECONDS * 1000) / REALTIME_SAMPLE_INTERVAL_MS,
);
export const VOLUME_CHART_MIN_DB = 10;
export const VOLUME_CHART_MAX_DB = 100;
export const VOLUME_DISPLAY_OFFSET_DB = 100;
export const SPECTRUM_CHART_MAX_HZ = 4000;
export const SPECTRUM_CHART_MAX_DB = 100;
export const SPECTRUM_DISPLAY_OFFSET_DB = 100;
export const SPECTRUM_ENVELOPE_POINTS = 160;
export const SPECTRUM_ENVELOPE_SMOOTH_RADIUS = 6;
export const SPECTRUM_ENVELOPE_AVERAGE_RADIUS = 3;
export const SPECTRUM_PEAK_DECAY_DB = 0.5;
export const SPECTRUM_FREQ_TICKS = [
  0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000,
] as const;
export const SPECTRUM_LEVEL_TICKS = [0, 20, 40, 60, 80, 100] as const;
export const PITCH_ZONES = [
  { key: 'male', label: '男性', minHz: 90, maxHz: 145 },
  { key: 'neutral', label: '中性', minHz: 145, maxHz: 175 },
  { key: 'female', label: '女性', minHz: 175, maxHz: 275 },
] as const;

export interface PitchSample {
  readonly index: number;
  readonly hz: number;
}

export interface VolumeSample {
  readonly index: number;
  readonly db: number;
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

/** 声谱图的一行：按 ERB 感知频率在 100–3000 Hz 取频段，归一化到 0–1。 */
export function downsampleSpectrogramRow(
  spectrumDb: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  bins: number = SPECTROGRAM_BINS,
  maxHz: number = SPECTROGRAM_MAX_HZ,
  minHz: number = SPECTROGRAM_MIN_HZ,
): number[] {
  if (bins <= 0 || spectrumDb.length === 0) return [];
  const valid = validBinCount(spectrumDb.length, sampleRate, fftSize, maxHz);
  const row: number[] = [];
  const hasFrequencyAxis = sampleRate > 0 && fftSize > 0;
  const binHz = sampleRate / fftSize;
  const minErb = erbRate(minHz);
  const maxErb = erbRate(maxHz);
  for (let i = 0; i < bins; i++) {
    let start: number;
    let end: number;
    if (hasFrequencyAxis) {
      const lowErb = minErb + ((maxErb - minErb) * i) / bins;
      const highErb = minErb + ((maxErb - minErb) * (i + 1)) / bins;
      start = Math.min(
        valid - 1,
        Math.max(0, Math.floor(erbToHz(lowErb) / binHz)),
      );
      end = Math.min(
        valid,
        Math.max(start + 1, Math.ceil(erbToHz(highErb) / binHz)),
      );
    } else {
      start = Math.floor((i * valid) / bins);
      end = Math.min(
        valid,
        Math.max(start + 1, Math.floor(((i + 1) * valid) / bins)),
      );
    }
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

export function pitchChartRatio(hz: number): number {
  return normalize(hz, PITCH_CHART_MIN_HZ, PITCH_CHART_MAX_HZ);
}

/** 按静音/无声帧切分浊音段，供折线断开绘制。 */
export function pitchSegments(
  history: readonly (number | null)[],
): PitchSample[][] {
  const segments: PitchSample[][] = [];
  let current: PitchSample[] = [];
  for (let index = 0; index < history.length; index++) {
    const hz = history[index];
    if (hz === null || !Number.isFinite(hz)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      continue;
    }
    current.push({ index, hz });
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

export function volumePercent(db: number | null): number {
  return normalizeDb(db, LOUDNESS_MIN_DB, LOUDNESS_MAX_DB) * 100;
}

export function harmonicPercent(db: number | null): number {
  return normalizeDb(db, HARMONIC_MIN_DB, HARMONIC_MAX_DB) * 100;
}

export interface HarmonicsQuadrantPoint {
  readonly x: number;
  readonly y: number;
}

const QUADRANT_SPREAD = 0.42;
const QUADRANT_TILT_SPAN = 8;
const QUADRANT_BALANCE_SPAN = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function volumeLevelDb(db: number | null): number {
  if (db === null || !Number.isFinite(db)) return VOLUME_CHART_MIN_DB;
  return clamp(
    db + VOLUME_DISPLAY_OFFSET_DB,
    VOLUME_CHART_MIN_DB,
    VOLUME_CHART_MAX_DB,
  );
}

export function volumeChartRatio(db: number | null): number {
  return (
    (volumeLevelDb(db) - VOLUME_CHART_MIN_DB) /
    (VOLUME_CHART_MAX_DB - VOLUME_CHART_MIN_DB)
  );
}

/** 按静音/无效帧切分音量段，供折线断开绘制。 */
export function volumeSegments(
  history: readonly (number | null)[],
): VolumeSample[][] {
  const segments: VolumeSample[][] = [];
  let current: VolumeSample[] = [];
  for (let index = 0; index < history.length; index++) {
    const db = history[index];
    if (db === null || !Number.isFinite(db)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      continue;
    }
    current.push({ index, db });
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

/**
 * 把倾斜/平衡映射到象限图的 0–1 坐标；分界线对准 core 的判定阈值，
 * 因此象限标签与点的位置始终落在同一侧。
 */
export function harmonicQuadrantRatio(
  quadrant: VoiceQuadrant | null,
  tilt: number | null,
  balanceDb: number | null = null,
): HarmonicsQuadrantPoint | null {
  if (quadrant === null) return null;
  let x: number;
  if (tilt !== null && Number.isFinite(tilt)) {
    const clamped = clamp(
      tilt,
      TILT_BRIGHT_MIN_DB_PER_OCT - QUADRANT_TILT_SPAN,
      TILT_BRIGHT_MIN_DB_PER_OCT + QUADRANT_TILT_SPAN,
    );
    x =
      0.5 +
      ((clamped - TILT_BRIGHT_MIN_DB_PER_OCT) / (2 * QUADRANT_TILT_SPAN)) *
        (2 * QUADRANT_SPREAD);
  } else if (balanceDb !== null && Number.isFinite(balanceDb)) {
    const clamped = clamp(
      balanceDb,
      -QUADRANT_BALANCE_SPAN,
      QUADRANT_BALANCE_SPAN,
    );
    x = 0.5 - (clamped / (2 * QUADRANT_BALANCE_SPAN)) * (2 * QUADRANT_SPREAD);
  } else {
    x = quadrant.brightness === 'bright' ? 0.75 : 0.25;
  }
  const y = quadrant.quality === 'pressed' ? 0.18 : 0.82;
  return { x, y };
}

const ERB_RATE_SCALE = 21.4;
const ERB_RATE_COEFF = 0.00437;

/** 频率 → ERB-rate（Glasberg & Moore），频谱图用它做等感知的非线性频率横轴。 */
export function erbRate(hz: number): number {
  if (!Number.isFinite(hz) || hz <= 0) return 0;
  return ERB_RATE_SCALE * Math.log10(1 + ERB_RATE_COEFF * hz);
}

function erbToHz(erb: number): number {
  return (Math.pow(10, erb / ERB_RATE_SCALE) - 1) / ERB_RATE_COEFF;
}

/** 声谱图频率在 100–3000 Hz ERB 纵轴上的 0–1 位置。 */
export function spectrogramFrequencyRatio(hz: number): number {
  if (!Number.isFinite(hz) || hz <= 0) return 0;
  return normalize(
    erbRate(hz),
    erbRate(SPECTROGRAM_MIN_HZ),
    erbRate(SPECTROGRAM_MAX_HZ),
  );
}

/** 把基频历史右对齐到声谱图的时间行，缺少对应帧时补 null。 */
export function alignPitchHistory(
  pitchHistory: readonly (number | null)[],
  historyLength: number,
): (number | null)[] {
  if (historyLength <= 0) return [];
  const offset = pitchHistory.length - historyLength;
  return Array.from({ length: historyLength }, (_, index) => {
    const pitchIndex = offset + index;
    if (pitchIndex < 0 || pitchIndex >= pitchHistory.length) return null;
    const hz = pitchHistory[pitchIndex];
    return hz !== null && Number.isFinite(hz) && hz > 0 ? hz : null;
  });
}

function parseHexColor(hex: string): [number, number, number] {
  const value = hex.slice(1);
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

/** 把色标插值成固定长度的色带，供声谱图逐格取色。 */
export function buildSpectrogramRamp(
  stops: readonly string[],
  size: number = 256,
): string[] {
  if (size <= 0 || stops.length === 0) return [];
  if (stops.length === 1) {
    return Array.from({ length: size }, () => stops[0]);
  }
  const colors = stops.map(parseHexColor);
  const denominator = Math.max(1, size - 1);
  const ramp = new Array<string>(size);
  for (let i = 0; i < size; i++) {
    const scaled = (i / denominator) * (colors.length - 1);
    const index = Math.min(colors.length - 2, Math.floor(scaled));
    const fraction = scaled - index;
    const from = colors[index];
    const to = colors[index + 1];
    const red = Math.round(from[0] + (to[0] - from[0]) * fraction);
    const green = Math.round(from[1] + (to[1] - from[1]) * fraction);
    const blue = Math.round(from[2] + (to[2] - from[2]) * fraction);
    ramp[i] = 'rgb(' + red + ', ' + green + ', ' + blue + ')';
  }
  return ramp;
}

export function sampleSpectrogramColor(
  value: number,
  ramp: readonly string[],
): string {
  if (ramp.length === 0) return 'transparent';
  const normalized = Number.isFinite(value) ? clamp(value, 0, 1) : 0;
  return ramp[Math.round(normalized * (ramp.length - 1))];
}

/** 声谱图能量对比度：压低底噪、保留强谐波的亮色层次。 */
export function spectrogramDisplayLevel(value: number): number {
  const normalized = Number.isFinite(value) ? clamp(value, 0, 1) : 0;
  return Math.pow(normalized, SPECTROGRAM_GAMMA);
}

/** 频率在 0–4 kHz ERB 横轴上的 0–1 位置。 */
export function spectrumFrequencyRatio(hz: number): number {
  if (!Number.isFinite(hz) || hz <= 0) return 0;
  return normalize(erbRate(hz), 0, erbRate(SPECTRUM_CHART_MAX_HZ));
}

/** 频谱横轴 0–1 位置 → 频率（Hz），spectrumFrequencyRatio 的逆映射。 */
export function spectrumHzAtRatio(ratio: number): number {
  const clamped = Number.isFinite(ratio) ? clamp(ratio, 0, 1) : 0;
  return erbToHz(clamped * erbRate(SPECTRUM_CHART_MAX_HZ));
}

/** FFT 幅度 dB → 频谱图 0–100 dB 相对刻度（+100 偏移并钳制）。 */
export function spectrumDisplayDb(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return clamp(db + SPECTRUM_DISPLAY_OFFSET_DB, 0, SPECTRUM_CHART_MAX_DB);
}

/** 显示电平 → 纵轴 0–1 位置（0 在底部）。 */
export function spectrumLevelRatio(levelDb: number): number {
  return normalize(levelDb, 0, SPECTRUM_CHART_MAX_DB);
}

/** 逐频点峰值保持：与当前帧取最大值，历史峰值每帧按 decayDb 衰减。 */
export function updateSpectrumPeak(
  previous: ArrayLike<number>,
  current: ArrayLike<number>,
  decayDb: number = SPECTRUM_PEAK_DECAY_DB,
): number[] {
  if (current.length === 0) return [];
  const sameLength = previous.length === current.length;
  const decay = Number.isFinite(decayDb) ? Math.max(0, decayDb) : 0;
  const result = new Array<number>(current.length);
  for (let i = 0; i < current.length; i++) {
    const value = current[i];
    const currentDb = Number.isFinite(value) ? value : SPECTRUM_MIN_DB;
    const previousValue = previous[i];
    const heldDb =
      sameLength && Number.isFinite(previousValue)
        ? previousValue - decay
        : SPECTRUM_MIN_DB;
    result[i] = Math.max(currentDb, heldDb);
  }
  return result;
}

export interface SpectrumPoint {
  readonly x: number;
  readonly y: number;
}

export interface SpectrumCurves {
  readonly current: readonly SpectrumPoint[];
  readonly envelope: readonly SpectrumPoint[];
}

function fillMissingBands(bands: number[]): void {
  let value = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < bands.length; i++) {
    if (bands[i] === Number.NEGATIVE_INFINITY) bands[i] = value;
    else value = bands[i];
  }
  value = Number.NEGATIVE_INFINITY;
  for (let i = bands.length - 1; i >= 0; i--) {
    if (bands[i] === Number.NEGATIVE_INFINITY) bands[i] = value;
    else value = bands[i];
  }
}

/** 邻域取最大（膨胀），把窄谐波峰扩成宽峰，同时保持峰值高度。 */
function dilateBands(bands: readonly number[], radius: number): number[] {
  const out = new Array<number>(bands.length);
  for (let i = 0; i < bands.length; i++) {
    let best = Number.NEGATIVE_INFINITY;
    const from = Math.max(0, i - radius);
    const to = Math.min(bands.length - 1, i + radius);
    for (let j = from; j <= to; j++) {
      if (bands[j] > best) best = bands[j];
    }
    out[i] = best;
  }
  return out;
}

/** 对膨胀后的频带做滑动平均，得到平滑的包络轮廓（空带按 0 dB 处理）。 */
function averageBands(bands: readonly number[], radius: number): number[] {
  const out = new Array<number>(bands.length);
  for (let i = 0; i < bands.length; i++) {
    let sum = 0;
    let count = 0;
    const from = Math.max(0, i - radius);
    const to = Math.min(bands.length - 1, i + radius);
    for (let j = from; j <= to; j++) {
      const value = bands[j];
      if (Number.isFinite(value)) {
        sum += value;
        count += 1;
      }
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

/**
 * 把一帧 FFT 频谱换算成绘图坐标（x/y 均为 0–1）：
 * - current：当前帧的原始频点折线（x 为 ERB 轴位置，y 为电平）；
 * - envelope：峰值保持包络（ERB 等距采样 + 频带内取最大 + 邻域平滑）。
 */
export function buildSpectrumCurves(
  spectrumDb: ArrayLike<number>,
  peakDb: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
): SpectrumCurves {
  const empty: SpectrumCurves = { current: [], envelope: [] };
  if (
    spectrumDb.length === 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    !Number.isFinite(fftSize) ||
    fftSize <= 0
  ) {
    return empty;
  }
  const bins = validBinCount(
    spectrumDb.length,
    sampleRate,
    fftSize,
    SPECTRUM_CHART_MAX_HZ,
  );
  if (bins < 2) return empty;
  const binHz = sampleRate / fftSize;
  const current: SpectrumPoint[] = [];
  for (let bin = 1; bin < bins; bin++) {
    current.push({
      x: spectrumFrequencyRatio(bin * binHz),
      y: spectrumLevelRatio(spectrumDisplayDb(spectrumDb[bin])),
    });
  }
  const source = peakDb.length === spectrumDb.length ? peakDb : spectrumDb;
  const bands = new Array<number>(SPECTRUM_ENVELOPE_POINTS).fill(
    Number.NEGATIVE_INFINITY,
  );
  for (let bin = 1; bin < bins; bin++) {
    const value = source[bin];
    if (!Number.isFinite(value)) continue;
    const index = Math.min(
      SPECTRUM_ENVELOPE_POINTS - 1,
      Math.max(
        0,
        Math.round(
          spectrumFrequencyRatio(bin * binHz) * (SPECTRUM_ENVELOPE_POINTS - 1),
        ),
      ),
    );
    const level = spectrumDisplayDb(value);
    if (level > bands[index]) bands[index] = level;
  }
  fillMissingBands(bands);
  const dilated = dilateBands(bands, SPECTRUM_ENVELOPE_SMOOTH_RADIUS);
  const smoothed = averageBands(dilated, SPECTRUM_ENVELOPE_AVERAGE_RADIUS);
  return {
    current,
    envelope: smoothed.map((level, index) => ({
      x: index / (SPECTRUM_ENVELOPE_POINTS - 1),
      y: spectrumLevelRatio(level),
    })),
  };
}

/** 基频标记点：落在峰值保持包络的对应频率处；无有效基频或包络时返回 null。 */
export function spectrumMarker(
  envelope: readonly SpectrumPoint[],
  hz: number | null,
): SpectrumPoint | null {
  if (hz === null || !Number.isFinite(hz) || hz <= 0 || envelope.length === 0) {
    return null;
  }
  const x = spectrumFrequencyRatio(hz);
  const index = Math.round(x * (envelope.length - 1));
  return { x, y: envelope[index].y };
}
