import { pad2 } from '@vt/core';
import type { RecordingItem } from '@vt/shared';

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

export interface RecordingWeekGroup {
  round: string;
  label: string;
  week: string;
  items: RecordingItem[];
}

function dirNumber(label: string): number {
  const n = Number(label.replace(/^[RW]/i, ''));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

/** rel 前两段（轮/周）作为分组；不合法形状回落到字段本身 */
function roundWeekOf(it: RecordingItem): { label: string } {
  const parts = it.rel.split('/');
  if (parts.length === 3 && parts[0] && parts[1]) {
    return { label: parts[0] + '/' + parts[1] };
  }
  return { label: it.round && it.week ? it.round + '/' + it.week : '' };
}

/**
 * 录音库按『轮 + 周』分组：先轮号升序再周号升序，组内按文件名升序
 * （D001、D002… 训练日编号自然有序）。不修改传入数组；标签为 'R01/W01'。
 */
export function groupRecordingsByWeek(
  items: RecordingItem[],
): RecordingWeekGroup[] {
  const groups = new Map<string, RecordingItem[]>();
  for (const it of items) {
    const key = roundWeekOf(it).label;
    const list = groups.get(key);
    if (list) list.push(it);
    else groups.set(key, [it]);
  }
  return [...groups.entries()]
    .sort((a, b) => {
      const [ra = '', wa = ''] = a[0].split('/');
      const [rb = '', wb = ''] = b[0].split('/');
      const nr = dirNumber(ra) - dirNumber(rb);
      if (nr !== 0) return nr;
      const nw = dirNumber(wa) - dirNumber(wb);
      if (nw !== 0) return nw;
      return a[0].localeCompare(b[0]);
    })
    .map(([key, list]) => {
      const idx = key.indexOf('/');
      const round = idx > 0 ? key.slice(0, idx) : '';
      const week = idx > 0 ? key.slice(idx + 1) : '';
      return {
        round,
        label: key,
        week,
        items: list.slice().sort((a, b) => a.rel.localeCompare(b.rel)),
      };
    });
}
