import {
  PITCH_HISTORY_POINTS,
  SPECTROGRAM_ROWS,
  VOLUME_HISTORY_POINTS,
} from '@/lib/realtime-analysis';
import type { VoiceAnalysisResult } from '@vt/core/harmonics';

export interface OfflineHistory {
  readonly pitch: (number | null)[];
  readonly rms: (number | null)[];
  readonly spectrogram: number[][];
  readonly spectrogramPitch: (number | null)[];
}

function cleanPitch(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function cleanDb(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 帧数不足窗口长度时右侧对齐：前面补 null，与声谱图的右对齐保持一致。 */
function padFront<T>(values: readonly T[], length: number): (T | null)[] {
  const pad = length - values.length;
  return [...new Array<T | null>(pad).fill(null), ...values];
}

function bucketRange(
  bucket: number,
  length: number,
  buckets: number,
): readonly [number, number] {
  const start = Math.floor((bucket * length) / buckets);
  const end = Math.max(
    start + 1,
    Math.floor(((bucket + 1) * length) / buckets),
  );
  return [start, end];
}

/** 离线逐帧音高 → 面板窗口长度：每桶取最后一个有效基频，整桶无声保持 null。 */
export function downsamplePitchHistory(
  history: readonly (number | null)[],
  points: number = PITCH_HISTORY_POINTS,
): (number | null)[] {
  if (points <= 0 || history.length === 0) return [];
  if (history.length <= points) {
    return padFront(history.map(cleanPitch), points);
  }
  return Array.from({ length: points }, (_, bucket) => {
    const [start, end] = bucketRange(bucket, history.length, points);
    for (let index = end - 1; index >= start; index--) {
      const hz = cleanPitch(history[index]);
      if (hz !== null) return hz;
    }
    return null;
  });
}

/**
 * 离线逐帧 RMS（dBFS）→ 面板窗口长度：每桶按功率平均（10·log10 均值），
 * 避免 dB 直接算术平均带来的偏差；整桶静音保持 null。
 */
export function downsampleVolumeHistory(
  history: readonly (number | null)[],
  points: number = VOLUME_HISTORY_POINTS,
): (number | null)[] {
  if (points <= 0 || history.length === 0) return [];
  if (history.length <= points) {
    return padFront(history.map(cleanDb), points);
  }
  return Array.from({ length: points }, (_, bucket) => {
    const [start, end] = bucketRange(bucket, history.length, points);
    let power = 0;
    let count = 0;
    for (let index = start; index < end; index++) {
      const db = cleanDb(history[index]);
      if (db === null) continue;
      power += Math.pow(10, db / 10);
      count += 1;
    }
    return count === 0 ? null : 10 * Math.log10(power / count);
  });
}

/** 离线逐帧声谱行 → 最多 targetRows 行：每桶逐列取平均，列数保持不变。 */
export function downsampleSpectrogram(
  rows: readonly (readonly number[])[],
  targetRows: number = SPECTROGRAM_ROWS,
): number[][] {
  if (targetRows <= 0 || rows.length === 0) return [];
  if (rows.length <= targetRows) return rows.map((row) => [...row]);
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return Array.from({ length: targetRows }, (_, bucket) => {
    const [start, end] = bucketRange(bucket, rows.length, targetRows);
    const sums = new Array<number>(columns).fill(0);
    const counts = new Array<number>(columns).fill(0);
    for (let rowIndex = start; rowIndex < end; rowIndex++) {
      const row = rows[rowIndex];
      for (let column = 0; column < row.length; column++) {
        const value = row[column];
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        sums[column] += value;
        counts[column] += 1;
      }
    }
    return sums.map((sum, column) =>
      counts[column] === 0 ? 0 : sum / counts[column],
    );
  });
}

/**
 * 把逐帧基频对齐到声谱图行数：源帧更多时按同样的桶取桶内最后一个有效值；
 * 源帧不足时右对齐、前补 null。输出长度恒等于 rowCount。
 */
export function alignPitchToRows(
  history: readonly (number | null)[],
  rowCount: number,
): (number | null)[] {
  if (rowCount <= 0) return [];
  if (history.length === 0)
    return new Array<number | null>(rowCount).fill(null);
  if (history.length <= rowCount) {
    const offset = rowCount - history.length;
    return Array.from({ length: rowCount }, (_, index) =>
      index < offset ? null : cleanPitch(history[index - offset]),
    );
  }
  return Array.from({ length: rowCount }, (_, bucket) => {
    const [start, end] = bucketRange(bucket, history.length, rowCount);
    for (let index = end - 1; index >= start; index--) {
      const hz = cleanPitch(history[index]);
      if (hz !== null) return hz;
    }
    return null;
  });
}

/** 一次性把离线分析结果换算成四个面板所需的窗口长度数据。 */
export function buildOfflineHistory(
  result: Pick<
    VoiceAnalysisResult,
    'pitchHistory' | 'rmsHistory' | 'spectrogram'
  >,
): OfflineHistory {
  const spectrogram = downsampleSpectrogram(result.spectrogram);
  return {
    pitch: downsamplePitchHistory(result.pitchHistory),
    rms: downsampleVolumeHistory(result.rmsHistory),
    spectrogram,
    spectrogramPitch: alignPitchToRows(result.pitchHistory, spectrogram.length),
  };
}

/** 时长文案：60 秒以内保留一位小数，超过按分秒展示。 */
export function durationLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 秒';
  if (seconds < 60) return Math.round(seconds * 10) / 10 + ' 秒';
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? minutes + ' 分钟' : minutes + ' 分 ' + rest + ' 秒';
}

/** 浊音帧占比文案；帧数为 0 时返回占位符。 */
export function voicedShareLabel(
  frameCount: number,
  voicedFrameCount: number,
): string {
  if (!Number.isFinite(frameCount) || frameCount <= 0) return '—';
  const ratio = Math.min(1, Math.max(0, voicedFrameCount / frameCount));
  return Math.round(ratio * 100) + '%';
}
