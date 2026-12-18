import { pad2 } from '@vt/core';

/** 条形进度映射区间（旧版 app.js:215 的 70-320Hz） */
const METER_MIN_HZ = 70;
const METER_MAX_HZ = 320;

/** 音高条刻度（Hz） */
export const PITCH_TICKS = [100, 165, 220];

export function meterPct(hz: number): number {
  return Math.max(
    0,
    Math.min(100, ((hz - METER_MIN_HZ) / (METER_MAX_HZ - METER_MIN_HZ)) * 100),
  );
}

export function mmss(ms: number): string {
  const s = Math.floor(ms / 1000);
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
}

export function stamp(d: Date): string {
  return (
    String(d.getFullYear()) +
    pad2(d.getMonth() + 1) +
    pad2(d.getDate()) +
    '-' +
    pad2(d.getHours()) +
    pad2(d.getMinutes()) +
    pad2(d.getSeconds())
  );
}
