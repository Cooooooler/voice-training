/**
 * 本地 VFP（Voice Femininity Percentage）管线里的纯计算。
 *
 * 算法口径逐项移植自 Project-Pitchee/Core 0.5.0（GPL-3.0-only）：
 * src/audio.cpp（多相重采样）、src/vad.cpp（Silero VAD 后处理与周期性过滤）、
 * src/analyzer.cpp（语音窗、自然度特征、SwiftF0 汇总）、src/scoring.cpp（综合分）。
 * 这里不碰 DOM / WASM：只接收已算好的 PCM 或模型输出，便于在 Worker 与单测里复用。
 */

/** 采样率口径：VFP 链路固定 16 kHz 单声道 */
export const VFP_SAMPLE_RATE = 16000;
/** 语音窗长度 24_240 样本 = 1.515 s */
export const VFP_PATCH_SAMPLES = 24240;
/** 语音窗步长 1_600 样本 = 100 ms */
export const VFP_STRIDE_SAMPLES = 1600;
/** 嵌入维度：ECAPA-TDNN 192 维 */
export const VFP_EMBEDDING_DIM = 192;
/** 一次送入 ECAPA 的窗数（模型输入固定为 8） */
export const VFP_BATCH_SIZE = 8;
/** ECAPA 前端输出的帧数上限：长的裁、短的补零 */
export const VFP_FEATURE_FRAMES = 150;
/** VFP 模型清单版本（models/manifest.json 的 modelVersion） */
export const VFP_MODEL_VERSION = '2026-10-ncnn-fp16';

export interface TimeSegment {
  startSec: number;
  endSec: number;
}

export interface SampleWindow {
  start: number;
  length: number;
}

export interface VadResult {
  /** Silero VAD 触发并合并后的原始段数 */
  sileroSegmentCount: number;
  /** 经过周期性过滤后保留的段 */
  segments: TimeSegment[];
  /** 因周期性不足被丢弃的段数 */
  discardedBreathLikeCount: number;
  /** 首尾被裁剪过的段数 */
  trimmedSegmentCount: number;
  speechSeconds: number;
}

export interface VfpWindowScore {
  startSec: number;
  endSec: number;
  score: number;
}

export interface NaturalnessWindowScore {
  startSec: number;
  endSec: number;
  score: number;
}

export type CompositeRule =
  | 'continuous'
  | 'f0_unavailable'
  | 'pass_boost'
  | 'high_f0_stylized_cap'
  | 'low_f0_natural_cap'
  | 'low_f0_stylized_cap'
  | 'high_f0_male_cap';

export interface CompositeScore {
  baseScore: number;
  finalScore: number;
  cap: number | null;
  rule: CompositeRule;
  limited: boolean;
  boosted: boolean;
}

export interface F0Summary {
  meanHz: number | null;
  standardDeviationHz: number | null;
  voicedFrameCount: number;
  voicedWindowCount: number;
  /** 每 50 ms 一个窗的浊音平均 F0，无声窗为 null */
  windowHz: (number | null)[];
}

export interface FemininityAnalysisResult {
  modelVersion: string;
  vad: VadResult;
  vfp: {
    standardScore: number;
    windowCount: number;
    windowDurationSec: number;
    windows: VfpWindowScore[];
  };
  naturalness: {
    score: number;
    windowCount: number;
    windowDurationSec: number;
    windows: NaturalnessWindowScore[];
  };
  f0: F0Summary;
  composite: CompositeScore;
}

interface VfpVadThresholds {
  speechStartProbability: number;
  speechEndProbability: number;
  minimumPeriodicity: number;
  minimumVoicedRatio: number;
}

/** 通用 VAD 工作点（src/internal.hpp general_vad_thresholds） */
const VAD_THRESHOLDS: VfpVadThresholds = {
  speechStartProbability: 0.6,
  speechEndProbability: 0.3,
  minimumPeriodicity: 0.5,
  minimumVoicedRatio: 0.12,
};

const SILERO_WINDOW = 512;
const SILERO_MIN_SPEECH_SAMPLES = 1280;
const VAD_PADDING_SAMPLES = 320;
const PERIODICITY_FRAME = 400;
const PERIODICITY_HOP = 160;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// ---------------------------------------------------------------------------
// 重采样（src/audio.cpp resample_mono）
// ---------------------------------------------------------------------------

const SWR_CUTOFF = 0.97;
const SWR_BASE_FILTER_SIZE = 32;
const SWR_MAX_PHASES = 1024;
const SWR_KAISER_BETA = 9.0;
const PI = Math.PI;

function besselI0(value: number): number {
  let sum = 1.0;
  let term = 1.0;
  const half = value / 2.0;
  for (let order = 1; order < 64; order++) {
    term *= (half / order) * (half / order);
    sum += term;
    if (term < sum * 1e-16) break;
  }
  return sum;
}

function gcd(a: number, b: number): number {
  let x = a;
  let y = b;
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function swrPhaseFilter(
  tapCount: number,
  center: number,
  phase: number,
  phaseCount: number,
  factor: number,
  normalization: number,
): Float64Array {
  const coefficients = new Float64Array(tapCount);
  for (let index = 0; index < tapCount; index++) {
    const distance = index - center - phase / phaseCount;
    const x = PI * distance * factor;
    let coefficient = Math.abs(x) < 1e-12 ? 1.0 : Math.sin(x) / x;
    const windowPosition = (2.0 * distance) / tapCount;
    const windowArgument = Math.max(0.0, 1.0 - windowPosition * windowPosition);
    coefficient *= besselI0(SWR_KAISER_BETA * Math.sqrt(windowArgument));
    coefficients[index] = coefficient / normalization;
  }
  return coefficients;
}

/** 与上游 quantize_pcm16 一致：四舍五入到 int16 再还原成 float */
export function quantizePcm16(value: number): number {
  const scaled = clamp(Math.round(value * 32768.0), -32768.0, 32767.0);
  return scaled / 32768.0;
}

/**
 * 单声道 PCM 重采样到 16 kHz，并量化成 PCM16 再还原。
 * 与上游 resample_mono 一致：Kaiser β=9、cutoff 0.97、32 抽头基准、最多 1024 相位。
 */
export function resampleMonoTo16k(
  pcm: Float32Array,
  sourceRate: number,
): Float32Array {
  const frameCount = pcm.length;
  if (frameCount === 0) return new Float32Array(0);
  if (sourceRate <= 0) throw new Error('采样率无效');
  if (sourceRate === VFP_SAMPLE_RATE) {
    const out = new Float32Array(frameCount);
    for (let i = 0; i < frameCount; i++) out[i] = quantizePcm16(pcm[i]);
    return out;
  }
  const factor = Math.min(1.0, (VFP_SAMPLE_RATE * SWR_CUTOFF) / sourceRate);
  let tapCount = Math.ceil(SWR_BASE_FILTER_SIZE / factor);
  if (tapCount > 1 && tapCount % 2 !== 0) tapCount++;
  const center = Math.floor((tapCount - 1) / 2);
  const divisor = gcd(sourceRate, VFP_SAMPLE_RATE);
  const phaseCount = Math.min(VFP_SAMPLE_RATE / divisor, SWR_MAX_PHASES);
  const filters = buildPhaseFilters(tapCount, center, phaseCount, factor);
  const outputCount = Math.ceil((frameCount * VFP_SAMPLE_RATE) / sourceRate);
  const out = new Float32Array(outputCount);
  const ratio = sourceRate / VFP_SAMPLE_RATE;
  for (let outputIndex = 0; outputIndex < outputCount; outputIndex++) {
    const sourcePosition = outputIndex * ratio;
    const baseIndex = Math.floor(sourcePosition);
    const phasePosition = (sourcePosition - baseIndex) * phaseCount;
    const phase = Math.min(Math.floor(phasePosition), phaseCount - 1);
    const left = filters[phase];
    const right = filters[phase + 1];
    let value = 0;
    for (let tap = 0; tap < tapCount; tap++) {
      const sourceIndex = baseIndex - center + tap;
      if (sourceIndex < 0 || sourceIndex >= frameCount) continue;
      const coefficient =
        left[tap] * (1.0 - (phasePosition - phase)) +
        right[tap] * (phasePosition - phase);
      value += pcm[sourceIndex] * coefficient;
    }
    out[outputIndex] = quantizePcm16(value);
  }
  return out;
}

/** 预计算各相位的归一化滤波器组（phase 0..phaseCount，末项是 phase 0 的副本） */
function buildPhaseFilters(
  tapCount: number,
  center: number,
  phaseCount: number,
  factor: number,
): Float64Array[] {
  const filters: Float64Array[] = [];
  let normalization = 0;
  for (let phase = 0; phase <= phaseCount; phase++) {
    const wrapped = phase === phaseCount ? 0 : phase;
    const filter = swrPhaseFilter(
      tapCount,
      center,
      wrapped,
      phaseCount,
      factor,
      1.0,
    );
    if (phase === 0) {
      for (const v of filter) normalization += v;
    }
    filters.push(filter);
  }
  for (const filter of filters) {
    for (let i = 0; i < filter.length; i++) filter[i] /= normalization;
  }
  return filters;
}

// ---------------------------------------------------------------------------
// VAD 后处理（src/vad.cpp）
// ---------------------------------------------------------------------------

/** 400 样本帧的归一化自相关峰值（周期性），用来剔除呼吸样片段 */
export function framePeriodicity(
  frame: Float32Array | readonly number[],
): number {
  const size = PERIODICITY_FRAME;
  if (frame.length !== size) return 0;
  let mean = 0;
  for (let i = 0; i < size; i++) mean += frame[i];
  mean /= size;
  const centered = new Float64Array(size);
  let energy = 0;
  for (let i = 0; i < size; i++) {
    centered[i] = frame[i] - mean;
    energy += centered[i] * centered[i];
  }
  if (Math.sqrt(energy / size) < 1e-4) return 0;
  for (let i = 0; i < size; i++) {
    centered[i] *= 0.54 - 0.46 * Math.cos((2 * PI * i) / (size - 1));
  }
  energy = 0;
  for (let i = 0; i < size; i++) energy += centered[i] * centered[i];
  if (energy <= 1e-10) return 0;
  let maximum = -1e30;
  for (let lag = 32; lag < 213; lag++) {
    let correlation = 0;
    for (let i = 0; i + lag < size; i++) {
      correlation += centered[i] * centered[i + lag];
    }
    maximum = Math.max(maximum, correlation / energy);
  }
  return Number.isFinite(maximum) ? maximum : 0;
}

interface RawSegment {
  start: number;
  end: number;
}

interface RawAccumulator {
  raw: RawSegment[];
  triggered: boolean;
  currentStart: number;
  temporaryEnd: number;
}

/** 单个概率帧对状态机的影响：触发/续接/结束时把成形的段推入 raw */
function stepVadState(
  state: RawAccumulator,
  probability: number,
  currentSample: number,
  thresholds: VfpVadThresholds,
): void {
  const speech = probability >= thresholds.speechStartProbability;
  if (speech && state.temporaryEnd !== 0) state.temporaryEnd = 0;
  if (speech && !state.triggered) {
    state.triggered = true;
    state.currentStart = currentSample;
    return;
  }
  if (probability >= thresholds.speechEndProbability || !state.triggered) {
    return;
  }
  if (state.temporaryEnd === 0) state.temporaryEnd = currentSample;
  if (currentSample - state.temporaryEnd < SILERO_MIN_SPEECH_SAMPLES) return;
  if (state.temporaryEnd - state.currentStart > SILERO_MIN_SPEECH_SAMPLES) {
    state.raw.push({ start: state.currentStart, end: state.temporaryEnd });
  }
  state.currentStart = 0;
  state.temporaryEnd = 0;
  state.triggered = false;
}

/** 按 VAD 阈值把逐窗概率转成原始语音段（80 ms 起止门槛） */
function collectRawSegments(
  probabilities: ArrayLike<number>,
  total: number,
  thresholds: VfpVadThresholds,
): RawSegment[] {
  const state: RawAccumulator = {
    raw: [],
    triggered: false,
    currentStart: 0,
    temporaryEnd: 0,
  };
  for (let index = 0; index < probabilities.length; index++) {
    stepVadState(
      state,
      probabilities[index],
      index * SILERO_WINDOW,
      thresholds,
    );
  }
  if (
    state.triggered &&
    total - state.currentStart > SILERO_MIN_SPEECH_SAMPLES
  ) {
    state.raw.push({ start: state.currentStart, end: total });
  }
  return state.raw;
}

/** 首尾各留 20 ms 填充；相邻段的间隔不足两倍填充时对半合并，否则各自扩展 */
function padRawSegments(raw: RawSegment[], total: number): void {
  for (let index = 0; index < raw.length; index++) {
    const seg = raw[index];
    if (index === 0) {
      seg.start = Math.max(0, seg.start - VAD_PADDING_SAMPLES);
    }
    const next = raw[index + 1];
    if (next === undefined) {
      seg.end = Math.min(total, seg.end + VAD_PADDING_SAMPLES);
      continue;
    }
    const silenceDuration = next.start - seg.end;
    if (silenceDuration < 2 * VAD_PADDING_SAMPLES) {
      const half = Math.floor(silenceDuration / 2);
      seg.end += half;
      next.start = Math.max(0, next.start - half);
    } else {
      seg.end = Math.min(total, seg.end + VAD_PADDING_SAMPLES);
      next.start = Math.max(0, next.start - VAD_PADDING_SAMPLES);
    }
  }
}

interface PeriodicityTrim {
  start: number;
  end: number;
  /** 至少有足够的周期帧；false 表示整段按呼吸样噪声丢弃 */
  kept: boolean;
  trimmed: boolean;
}

/** 在 400 样本窗 / 160 样本步上估计周期性，过滤呼吸样片段并裁掉首尾非周期部分 */
function trimByPeriodicity(
  signal: Float32Array,
  first: number,
  last: number,
  thresholds: VfpVadThresholds,
): PeriodicityTrim {
  const periodicities: number[] = [];
  for (
    let offset = first;
    offset + PERIODICITY_FRAME <= last;
    offset += PERIODICITY_HOP
  ) {
    periodicities.push(
      framePeriodicity(signal.subarray(offset, offset + PERIODICITY_FRAME)),
    );
  }
  const voiced = periodicities.reduce<number[]>((acc, value, index) => {
    if (value >= thresholds.minimumPeriodicity) acc.push(index);
    return acc;
  }, []);
  const ratio = voiced.length / Math.max(1, periodicities.length);
  if (voiced.length === 0 || ratio < thresholds.minimumVoicedRatio) {
    return { start: first, end: last, kept: false, trimmed: false };
  }
  const trimmedFirst = first + Math.max(0, voiced[0] * PERIODICITY_HOP - 80);
  const lastVoiced = voiced.at(-1) ?? 0;
  const trimmedLast =
    first + Math.min(last - first, (lastVoiced + 1) * PERIODICITY_HOP + 80);
  return {
    start: trimmedFirst,
    end: trimmedLast,
    kept: true,
    trimmed: trimmedFirst > first || trimmedLast < last,
  };
}

/**
 * 把 Silero VAD 的逐窗概率变成语音段：阈值触发/合并 → 20 ms 填充 →
 * 周期性过滤（去呼吸样片段，只在浊音占比 ≥ 0.12 时保留）→ 首尾裁剪。
 * 传入的 signal 必须是 16 kHz 量化后的 PCM。
 */
export function finalizeVad(
  signal: Float32Array,
  probabilities: ArrayLike<number>,
  thresholds: VfpVadThresholds = VAD_THRESHOLDS,
): VadResult {
  const total = signal.length;
  const raw = collectRawSegments(probabilities, total, thresholds);
  padRawSegments(raw, total);
  const segments: TimeSegment[] = [];
  let discarded = 0;
  let trimmed = 0;
  let speechSeconds = 0;
  for (const seg of raw) {
    const first = Math.max(0, seg.start);
    const last = Math.min(total, seg.end);
    if (last <= first) {
      discarded++;
      continue;
    }
    const result = trimByPeriodicity(signal, first, last, thresholds);
    if (!result.kept) {
      discarded++;
      continue;
    }
    if (result.trimmed) trimmed++;
    speechSeconds += (result.end - result.start) / VFP_SAMPLE_RATE;
    segments.push({
      startSec: result.start / VFP_SAMPLE_RATE,
      endSec: result.end / VFP_SAMPLE_RATE,
    });
  }
  return {
    sileroSegmentCount: raw.length,
    segments,
    discardedBreathLikeCount: discarded,
    trimmedSegmentCount: trimmed,
    speechSeconds,
  };
}

/** 每段语音按 1.515 s 窗、100 ms 步长切窗；不足一窗的段整段送入 */
export function buildSpeechWindows(
  sampleCount: number,
  segments: readonly TimeSegment[],
): SampleWindow[] {
  const windows: SampleWindow[] = [];
  for (const segment of segments) {
    const first = Math.min(
      sampleCount,
      Math.floor(segment.startSec * VFP_SAMPLE_RATE),
    );
    const last = Math.min(
      sampleCount,
      Math.floor(segment.endSec * VFP_SAMPLE_RATE),
    );
    if (last <= first) continue;
    const length = last - first;
    if (length <= VFP_PATCH_SAMPLES) {
      windows.push({ start: first, length });
      continue;
    }
    const maximumStart = length - VFP_PATCH_SAMPLES;
    let lastStart = 0;
    let added = false;
    for (let start = 0; start <= maximumStart; start += VFP_STRIDE_SAMPLES) {
      windows.push({ start: first + start, length: VFP_PATCH_SAMPLES });
      lastStart = start;
      added = true;
    }
    if (!added || lastStart !== maximumStart) {
      windows.push({ start: first + maximumStart, length: VFP_PATCH_SAMPLES });
    }
  }
  return windows;
}

// ---------------------------------------------------------------------------
// 自然度特征（src/analyzer.cpp naturalness_features）
// ---------------------------------------------------------------------------

export function l2Normalize(values: ArrayLike<number>): Float64Array {
  const list = Array.from(values);
  const out = new Float64Array(list.length);
  let sum = 0;
  for (const value of list) sum += value * value;
  const norm = Math.sqrt(sum);
  if (norm <= 1e-12) {
    out.set(list);
    return out;
  }
  for (let i = 0; i < list.length; i++) out[i] = list[i] / norm;
  return out;
}

/**
 * 自然度模型的输入：各窗嵌入先 L2 归一化，求均值向量（再归一化）与逐维标准差，
 * 拼成 384 维。返回的 std 也用于逐窗打分。
 */
export function buildNaturalnessFeatures(
  embeddings: readonly (ArrayLike<number> | Float32Array)[],
): { features: Float32Array; standardDeviation: Float32Array } {
  const count = embeddings.length;
  const dim = VFP_EMBEDDING_DIM;
  if (count === 0) throw new Error('没有可用的嵌入');
  const normalized = embeddings.map((e) => l2Normalize(e));
  const rawMean = new Float64Array(dim);
  for (const e of normalized) {
    for (let i = 0; i < dim; i++) rawMean[i] += e[i];
  }
  for (let i = 0; i < dim; i++) rawMean[i] /= count;
  const mean = l2Normalize(rawMean);
  const variance = new Float64Array(dim);
  for (const e of normalized) {
    for (let i = 0; i < dim; i++) {
      const delta = e[i] - rawMean[i];
      variance[i] += delta * delta;
    }
  }
  const standardDeviation = new Float32Array(dim);
  for (let i = 0; i < dim; i++) {
    standardDeviation[i] = Math.sqrt(variance[i] / count);
  }
  const features = new Float32Array(dim * 2);
  for (let i = 0; i < dim; i++) {
    features[i] = mean[i];
    features[dim + i] = standardDeviation[i];
  }
  return { features, standardDeviation };
}

/** 逐窗自然度特征：该窗嵌入归一化 + 全局标准差 */
export function buildNaturalnessWindowFeatures(
  embedding: ArrayLike<number>,
  standardDeviation: ArrayLike<number>,
): Float32Array {
  const normalized = l2Normalize(embedding);
  const features = new Float32Array(VFP_EMBEDDING_DIM * 2);
  for (let i = 0; i < VFP_EMBEDDING_DIM; i++) {
    features[i] = normalized[i];
    features[VFP_EMBEDDING_DIM + i] = standardDeviation[i];
  }
  return features;
}

/** VFP 聚合：逐窗概率均值 × 100，夹在 0–100 */
export function aggregateVfpScore(probabilities: readonly number[]): number {
  if (probabilities.length === 0) return 0;
  let sum = 0;
  for (const p of probabilities) sum += p;
  return clamp((sum / probabilities.length) * 100, 0, 100);
}

/** 自然度模型输出夹在 0–100 */
export function clampNaturalnessScore(value: number): number {
  return clamp(value, 0, 100);
}

/** 把 VFP 概率转成 0–100 的单窗分数（上游 clamp(p*100)） */
export function vfpWindowScoreFromProbability(probability: number): number {
  return clamp(probability * 100, 0, 100);
}

// ---------------------------------------------------------------------------
// SwiftF0 汇总（src/analyzer.cpp analyze_pitch）
// ---------------------------------------------------------------------------

export const SWIFT_F0_MIN_HZ = 75;
export const SWIFT_F0_MAX_HZ = 600;
export const SWIFT_F0_MIN_CONFIDENCE = 0.9;

export function summarizeSwiftF0(
  pitchHz: ArrayLike<number>,
  confidence: ArrayLike<number>,
  sampleCount: number,
): F0Summary {
  const count = Math.max(1, Math.ceil(sampleCount / 800));
  const sums = new Float64Array(count);
  const counts = new Int32Array(count);
  const voicedPitch: number[] = [];
  const frames = Math.min(pitchHz.length, confidence.length);
  for (let index = 0; index < frames; index++) {
    const hz = pitchHz[index];
    const voiced =
      confidence[index] > SWIFT_F0_MIN_CONFIDENCE &&
      hz >= SWIFT_F0_MIN_HZ &&
      hz <= SWIFT_F0_MAX_HZ;
    if (!voiced) continue;
    voicedPitch.push(hz);
    const timestamp = (index * 256 + 127.5) / VFP_SAMPLE_RATE;
    const windowIndex = Math.min(count - 1, Math.floor(timestamp / 0.05));
    sums[windowIndex] += hz;
    counts[windowIndex]++;
  }
  const windowHz: (number | null)[] = [];
  let voicedWindowCount = 0;
  for (let index = 0; index < count; index++) {
    if (counts[index] > 0) {
      windowHz.push(sums[index] / counts[index]);
      voicedWindowCount++;
    } else {
      windowHz.push(null);
    }
  }
  if (voicedPitch.length === 0) {
    return {
      meanHz: null,
      standardDeviationHz: null,
      voicedFrameCount: 0,
      voicedWindowCount,
      windowHz,
    };
  }
  let mean = 0;
  for (const hz of voicedPitch) mean += hz;
  mean /= voicedPitch.length;
  let variance = 0;
  for (const hz of voicedPitch) variance += (hz - mean) * (hz - mean);
  return {
    meanHz: mean,
    standardDeviationHz: Math.sqrt(variance / voicedPitch.length),
    voicedFrameCount: voicedPitch.length,
    voicedWindowCount,
    windowHz,
  };
}

// ---------------------------------------------------------------------------
// 综合分（src/scoring.cpp calculate_composite_score，feminization 档）
// ---------------------------------------------------------------------------

export function compositeFeminizationScore(
  vfpStandardScore: number,
  naturalnessScore: number,
  f0Hz: number | null,
): CompositeScore {
  const standard = clamp(vfpStandardScore, 0, 100);
  const naturalness = clamp(naturalnessScore, 0, 100);
  if (f0Hz === null || !Number.isFinite(f0Hz) || f0Hz <= 0) {
    return {
      baseScore: standard,
      finalScore: standard,
      cap: null,
      rule: 'f0_unavailable',
      limited: false,
      boosted: false,
    };
  }
  const standardRatio = standard / 100;
  const naturalnessRatio = clamp((naturalness - 40) / 50, 0, 1);
  const f0Ratio = clamp((f0Hz - 110) / 90, 0, 1);
  const base =
    100 *
    (0.5 * standardRatio +
      0.2 * naturalnessRatio +
      0.15 * f0Ratio +
      0.15 * standardRatio * naturalnessRatio * f0Ratio);
  let score = base;
  let rule: CompositeRule = 'continuous';
  let cap: number | null = null;
  let boosted = false;
  if (f0Hz > 165 && naturalness > 80 && standard > 50) {
    const strength = Math.min(
      (f0Hz - 165) / 25,
      (naturalness - 80) / 20,
      (standard - 50) / 30,
      1,
    );
    const promoted = 60 + 40 * strength;
    if (promoted > score) {
      score = promoted;
      boosted = true;
    }
    rule = 'pass_boost';
  } else if (f0Hz > 165 && naturalness < 50) {
    rule = 'high_f0_stylized_cap';
    cap = 30;
  } else if (f0Hz <= 165 && naturalness >= 50) {
    rule = 'low_f0_natural_cap';
    cap = 59;
  } else if (f0Hz <= 165 && naturalness < 50) {
    rule = 'low_f0_stylized_cap';
    cap = 20;
  } else if (f0Hz > 165 && naturalness >= 50 && standard < 50) {
    rule = 'high_f0_male_cap';
    cap = 59;
  }
  const finalScore = clamp(cap === null ? score : Math.min(score, cap), 0, 100);
  return {
    baseScore: base,
    finalScore,
    cap,
    rule,
    limited: cap !== null && finalScore < score,
    boosted,
  };
}

/**
 * 把各窗模型输出拼成最终结果。窗口起止秒取切窗时的采样位置。
 */
export function buildFemininityResult(input: {
  vad: VadResult;
  f0: F0Summary;
  windows: readonly SampleWindow[];
  vfpProbabilities: readonly number[];
  naturalnessWindows: readonly number[];
  naturalnessScore: number;
  modelVersion?: string;
}): FemininityAnalysisResult {
  const vfpWindows: VfpWindowScore[] = input.windows.map((w, index) => ({
    startSec: w.start / VFP_SAMPLE_RATE,
    endSec: (w.start + w.length) / VFP_SAMPLE_RATE,
    score: vfpWindowScoreFromProbability(input.vfpProbabilities[index] ?? 0),
  }));
  const naturalnessWindows: NaturalnessWindowScore[] = input.windows.map(
    (w, index) => ({
      startSec: w.start / VFP_SAMPLE_RATE,
      endSec: (w.start + w.length) / VFP_SAMPLE_RATE,
      score: clampNaturalnessScore(input.naturalnessWindows[index] ?? 0),
    }),
  );
  const naturalness = clampNaturalnessScore(input.naturalnessScore);
  const standardScore = aggregateVfpScore(input.vfpProbabilities);
  return {
    modelVersion: input.modelVersion ?? VFP_MODEL_VERSION,
    vad: input.vad,
    vfp: {
      standardScore,
      windowCount: vfpWindows.length,
      windowDurationSec: VFP_PATCH_SAMPLES / VFP_SAMPLE_RATE,
      windows: vfpWindows,
    },
    naturalness: {
      score: naturalness,
      windowCount: naturalnessWindows.length,
      windowDurationSec: VFP_PATCH_SAMPLES / VFP_SAMPLE_RATE,
      windows: naturalnessWindows,
    },
    f0: input.f0,
    composite: compositeFeminizationScore(
      standardScore,
      naturalness,
      input.f0.meanHz,
    ),
  };
}
