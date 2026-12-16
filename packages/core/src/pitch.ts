/**
 * 基频检测 + 统计（逐字移植 public/app.js:137-196）
 * 只做纯计算，不碰 DOM / React。
 */

export const PITCH_MIN_HZ = 60;
export const PITCH_MAX_HZ = 500;
/** 低于这个 RMS 视为无声 */
const RMS_SILENCE = 0.006;
/** 归一化自相关峰值下限 */
const PEAK_THRESHOLD = 0.3;
/** 倍频误判：峰值 85% 以上的更短周期优先 */
const OCTAVE_TOLERANCE = 0.85;

function meanOf(buf: Float32Array): number {
  let mean = 0;
  const n = buf.length;
  for (let i = 0; i < n; i++) mean += buf[i];
  return mean / n;
}

function rmsOf(buf: Float32Array, mean: number): number {
  const n = buf.length;
  let rms = 0;
  for (let i = 0; i < n; i++) {
    const v0 = buf[i] - mean;
    rms += v0 * v0;
  }
  return Math.sqrt(rms / n);
}

function lagCorrelation(
  buf: Float32Array,
  mean: number,
  k: number,
  n: number,
): number {
  let num = 0;
  let e1 = 0;
  let e2 = 0;
  for (let i = 0; i + k < n; i++) {
    const a = buf[i] - mean;
    const b = buf[i + k] - mean;
    num += a * b;
    e1 += a * a;
    e2 += b * b;
  }
  return num / Math.sqrt(e1 * e2 + 1e-9);
}

function refineLag(
  corr: Float32Array,
  minLag: number,
  bestLag: number,
  best: number,
): number {
  const limit = best * OCTAVE_TOLERANCE;
  for (let k2 = minLag + 1; k2 < bestLag; k2++) {
    if (
      corr[k2] >= limit &&
      corr[k2] >= corr[k2 - 1] &&
      corr[k2] >= corr[k2 + 1]
    ) {
      return k2;
    }
  }
  return bestLag;
}

function lagShift(corr: Float32Array, chosen: number): number {
  const y0 = corr[chosen - 1];
  const y1 = corr[chosen];
  const y2 = corr[chosen + 1];
  const denom = y0 - 2 * y1 + y2;
  let shift = denom !== 0 ? (0.5 * (y0 - y2)) / denom : 0;
  if (!Number.isFinite(shift) || Math.abs(shift) > 1) shift = 0;
  return shift;
}

/**
 * 归一化自相关求基频。
 * @returns 检测到则返回 Hz（60-500），否则 -1
 */
export function autoCorrelate(buf: Float32Array, sampleRate: number): number {
  const n = buf.length;
  const mean = meanOf(buf);
  const rms = rmsOf(buf, mean);
  if (rms < RMS_SILENCE) return -1;

  const minLag = Math.max(2, Math.floor(sampleRate / PITCH_MAX_HZ));
  const maxLag = Math.min(n - 3, Math.ceil(sampleRate / PITCH_MIN_HZ));
  if (maxLag <= minLag + 2) return -1;

  const corr = new Float32Array(maxLag + 2);
  let best = -1;
  let bestLag = -1;
  for (let k = minLag; k <= maxLag; k++) {
    const r = lagCorrelation(buf, mean, k, n);
    corr[k] = r;
    if (r > best) {
      best = r;
      bestLag = k;
    }
  }
  if (best < PEAK_THRESHOLD || bestLag < 0) return -1;

  const chosen = refineLag(corr, minLag, bestLag, best);
  const shift = lagShift(corr, chosen);
  const lag = chosen + shift;
  if (!Number.isFinite(lag) || lag <= 0) return -1;
  const hz = sampleRate / lag;
  if (hz < PITCH_MIN_HZ || hz > PITCH_MAX_HZ) return -1;
  return hz;
}

export function median(arr: number[]): number {
  if (!arr.length) return 0;
  const a = arr.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function pct(arr: number[], p: number): number {
  if (!arr.length) return 0;
  const a = arr.slice().sort((x, y) => x - y);
  const i = Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)));
  return a[i];
}
