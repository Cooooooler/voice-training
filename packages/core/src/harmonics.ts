/**
 * 谐波包络与派生指标（纯计算）。
 * H1..H5 是各阶谐波的相对电平（dB），所有函数都不碰 DOM / WASM。
 */

import { median } from './pitch';

export const HARMONIC_COUNT = 5;
/** 0 幅度取这个下限，避免 log10(0) */
const DB_FLOOR = 1e-10;
/** 启发式阈值：H1-H2 小于该值视为已按压（界面标注“参考”） */
export const H1H2_PRESSED_MAX_DB = 4;
/** 启发式阈值：H1-H5 回归斜率大于该值视为更明亮（dB/oct） */
export const TILT_BRIGHT_MIN_DB_PER_OCT = -4;

export type VoiceQuality = 'pressed' | 'soft';
export type VoiceBrightness = 'bright' | 'dark';

export interface VoiceQuadrant {
  quality: VoiceQuality;
  brightness: VoiceBrightness;
  /** 如“紧致且明亮” */
  label: string;
}

export interface VoiceQuadrantInput {
  h1h2: number | null;
  tilt: number | null;
  balanceDb?: number | null;
}

export interface HarmonicFrame {
  /** 每个浊音帧的 H1..H5 电平（dB）；缺失阶为 null */
  harmonicsDb: readonly (number | null)[];
  /** 1 kHz 以下/以上谱能量比（dB），缺失为 null */
  balanceDb: number | null;
}

export interface HarmonicsSummary {
  /** 参与统计的浊音帧数 */
  count: number;
  /** 各阶电平在各帧上的中位数；无数据的阶为 null */
  harmonicsDb: (number | null)[];
  /** 每帧 H1-H2 的中位数 */
  h1h2: number | null;
  /** 每帧 H1-H5 的中位数 */
  h1h5: number | null;
  /** 每帧回归斜率的中位数，dB/oct */
  tilt: number | null;
  /** 每帧 1 kHz 以下/以上谱能量比的中位数，dB */
  balance: number | null;
  quadrant: VoiceQuadrant | null;
}

export interface PitchSummary {
  median: number;
  p10: number;
  p90: number;
  count: number;
}

export interface VolumeSummary {
  rmsDbMedian: number;
  rmsDbP10: number;
  rmsDbP90: number;
  peakDb: number;
}

export interface SpectralShapeSummary {
  centroidHz: number | null;
  rolloffHz: number | null;
  flatness: number | null;
}

export interface SpectrumSeries {
  freqsHz: number[];
  magnitudeDb: number[];
}

export interface VoiceAnalysisResult {
  durationSec: number;
  sampleRate: number;
  frameCount: number;
  voicedFrameCount: number;
  harmonics: HarmonicsSummary | null;
  pitch: PitchSummary | null;
  volume: VolumeSummary | null;
  spectrum: SpectrumSeries;
  spectralShape: SpectralShapeSummary;
  /** 逐帧基频（Hz），无声帧为 null；长度等于 frameCount */
  pitchHistory: (number | null)[];
  /** 逐帧 RMS 电平（dBFS），静音帧为 null；长度等于 frameCount */
  rmsHistory: (number | null)[];
  /** 逐帧声谱图行（100–3000 Hz 的 ERB 等距 0–1 能量，72 列）；长度等于 frameCount */
  spectrogram: number[][];
}

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** 相对幅度 → dB（取绝对值并设 -200 dB 下限） */
export function toDecibels(amplitude: number): number {
  const safe = Number.isFinite(amplitude)
    ? Math.max(Math.abs(amplitude), DB_FLOOR)
    : DB_FLOOR;
  return 20 * Math.log10(safe);
}

export function harmonicDifferences(
  harmonicsDb: readonly (number | null | undefined)[],
): { h1h2: number | null; h1h5: number | null } {
  const h1 = harmonicsDb[0];
  const h2 = harmonicsDb[1];
  const h5 = harmonicsDb[4];
  return {
    h1h2: isFiniteNumber(h1) && isFiniteNumber(h2) ? h1 - h2 : null,
    h1h5: isFiniteNumber(h1) && isFiniteNumber(h5) ? h1 - h5 : null,
  };
}

/**
 * 对 (log2(k), dBk) 做最小二乘回归，返回 dB/oct。
 * 至少需要两个有效阶；缺失阶跳过。
 */
export function harmonicTilt(
  harmonicsDb: readonly (number | null | undefined)[],
): number | null {
  let n = 0;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  const count = Math.min(harmonicsDb.length, HARMONIC_COUNT);
  for (let i = 0; i < count; i++) {
    const y = harmonicsDb[i];
    if (!isFiniteNumber(y)) continue;
    const x = Math.log2(i + 1);
    n += 1;
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }
  if (n < 2) return null;
  return (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
}

/** 低/高频带能量比：10·log10(low / high)，任一侧无能量则无定义 */
/**
 * 从谱峰里量出 H1..Hn 的电平（dB）：对每一阶 k，在相对误差 ≤ tolerance 的峰里
 * 取最接近 k·F0 的那个；该阶没有合格峰时为 null。
 */
export function matchHarmonicLevels(
  peakFreqs: ArrayLike<number>,
  peakMags: ArrayLike<number>,
  pitchHz: number,
  count: number = HARMONIC_COUNT,
  tolerance = 0.2,
): (number | null)[] {
  const levels: (number | null)[] = Array.from({ length: count }, () => null);
  if (!Number.isFinite(pitchHz) || pitchHz <= 0) return levels;
  const peaks = Math.min(peakFreqs.length, peakMags.length);
  for (let k = 1; k <= count; k++) {
    const target = k * pitchHz;
    let best = -1;
    let bestError = Number.POSITIVE_INFINITY;
    for (let j = 0; j < peaks; j++) {
      const freq = peakFreqs[j];
      const mag = peakMags[j];
      if (!Number.isFinite(freq) || !Number.isFinite(mag)) continue;
      const error = Math.abs(freq - target) / target;
      if (error <= tolerance && error < bestError) {
        best = j;
        bestError = error;
      }
    }
    if (best >= 0) levels[k - 1] = toDecibels(peakMags[best]);
  }
  return levels;
}

export function spectralBalanceDb(
  lowEnergy: number,
  highEnergy: number,
): number | null {
  if (
    !Number.isFinite(lowEnergy) ||
    !Number.isFinite(highEnergy) ||
    lowEnergy <= 0 ||
    highEnergy <= 0
  ) {
    return null;
  }
  return 10 * Math.log10(lowEnergy / highEnergy);
}

/**
 * 二维象限的启发式映射：
 * - 压声/气息：H1-H2 < 4 dB 视为已按压，否则更轻柔；
 * - 深色/明亮：H1-H5 斜率 > -4 dB/oct 视为更明亮，缺失斜率时退回平衡值
 *   （低频/高频平衡 < 0 dB 表示高频能量更强 → 更明亮）。
 */
export function classifyVoiceQuadrant(
  input: VoiceQuadrantInput,
): VoiceQuadrant | null {
  const { h1h2, tilt, balanceDb = null } = input;
  if (!isFiniteNumber(h1h2)) return null;
  const quality: VoiceQuality = h1h2 < H1H2_PRESSED_MAX_DB ? 'pressed' : 'soft';
  let brightness: VoiceBrightness | null = null;
  if (isFiniteNumber(tilt)) {
    brightness = tilt > TILT_BRIGHT_MIN_DB_PER_OCT ? 'bright' : 'dark';
  } else if (isFiniteNumber(balanceDb)) {
    brightness = balanceDb < 0 ? 'bright' : 'dark';
  }
  if (!brightness) return null;
  const label =
    (quality === 'pressed' ? '紧致' : '轻柔') +
    '且' +
    (brightness === 'bright' ? '明亮' : '深色');
  return { quality, brightness, label };
}

interface HarmonicAccumulator {
  perHarmonic: number[][];
  diffs12: number[];
  diffs15: number[];
  tilts: number[];
  balances: number[];
}

function createAccumulator(): HarmonicAccumulator {
  return {
    perHarmonic: Array.from({ length: HARMONIC_COUNT }, () => []),
    diffs12: [],
    diffs15: [],
    tilts: [],
    balances: [],
  };
}

function accumulateFrame(acc: HarmonicAccumulator, frame: HarmonicFrame): void {
  for (let k = 0; k < HARMONIC_COUNT; k++) {
    const value = frame.harmonicsDb[k];
    if (isFiniteNumber(value)) acc.perHarmonic[k].push(value);
  }
  const diffs = harmonicDifferences(frame.harmonicsDb);
  if (diffs.h1h2 !== null) acc.diffs12.push(diffs.h1h2);
  if (diffs.h1h5 !== null) acc.diffs15.push(diffs.h1h5);
  const tilt = harmonicTilt(frame.harmonicsDb);
  if (tilt !== null) acc.tilts.push(tilt);
  if (isFiniteNumber(frame.balanceDb)) acc.balances.push(frame.balanceDb);
}

function medianOrNull(values: number[]): number | null {
  return values.length ? median(values) : null;
}

/**
 * 汇总浊音帧：柱值取“各帧电平的中位数”，差值/斜率/平衡取“各帧指标的中位数”。
 * 两层聚合不满足线性，所以摘要差值不必等于柱值之差。
 */
export function summarizeHarmonics(
  frames: readonly HarmonicFrame[],
): HarmonicsSummary {
  const acc = createAccumulator();
  for (const frame of frames) accumulateFrame(acc, frame);
  const harmonicsDb = acc.perHarmonic.map((values) =>
    values.length ? median(values) : null,
  );
  const h1h2 = medianOrNull(acc.diffs12);
  const h1h5 = medianOrNull(acc.diffs15);
  const tilt = medianOrNull(acc.tilts);
  const balance = medianOrNull(acc.balances);
  return {
    count: frames.length,
    harmonicsDb,
    h1h2,
    h1h5,
    tilt,
    balance,
    quadrant: classifyVoiceQuadrant({ h1h2, tilt, balanceDb: balance }),
  };
}
