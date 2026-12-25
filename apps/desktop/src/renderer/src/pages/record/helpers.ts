import { pad2 } from '@vt/core/selectors';
import type { CourseRecordingItem, RecordingItem } from '@vt/shared';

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

/** 模糊查询的空白分词器（无 g 标志，可在调用间安全复用） */
const QUERY_WHITESPACE = /\s+/;

function normalizeText(text: string): string {
  return text.normalize('NFKC').toLowerCase().trim();
}

function tokenizeQuery(query: string): string[] {
  return normalizeText(query).split(QUERY_WHITESPACE).filter(Boolean);
}

function subsequenceMatch(text: string, token: string): boolean {
  let cursor = 0;
  for (const ch of token) {
    const hit = text.indexOf(ch, cursor);
    if (hit < 0) return false;
    cursor = hit + 1;
  }
  return true;
}

function matchesTokens(text: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack = normalizeText(text);
  return tokens.every(
    (token) => haystack.includes(token) || subsequenceMatch(haystack, token),
  );
}

/** 模糊匹配：空白分词后每个词都要命中（子串或按顺序的子序列） */
export function fuzzyMatch(text: string, query: string): boolean {
  return matchesTokens(text, tokenizeQuery(query));
}

export interface CourseRecordingFilter {
  keyword: string;
  /** 'all' 或周目录名（'W01'） */
  week: string;
  /** 'all' 或训练日编号的字符串形式 */
  day: string;
}

export const ALL_COURSE_FILTER: CourseRecordingFilter = {
  keyword: '',
  week: 'all',
  day: 'all',
};

export function filterCourseRecordings(
  items: CourseRecordingItem[],
  filter: CourseRecordingFilter,
): CourseRecordingItem[] {
  const tokens = tokenizeQuery(filter.keyword);
  return items.filter((it) => {
    if (filter.week !== 'all' && it.week !== filter.week) return false;
    if (filter.day !== 'all' && String(it.dayIndex) !== filter.day)
      return false;
    return matchesTokens(it.rel, tokens);
  });
}

/** 复评录音按文件名模糊筛选 */
export function filterReviewRecordings(
  items: RecordingItem[],
  keyword: string,
): RecordingItem[] {
  const tokens = tokenizeQuery(keyword);
  return items.filter((it) => matchesTokens(it.rel, tokens));
}

/** 课程录音筛选项：去重后的周目录名与训练日编号，均按数值升序 */
export function courseFilterOptions(items: CourseRecordingItem[]): {
  weeks: string[];
  days: number[];
} {
  const weeks = new Set<string>();
  const days = new Set<number>();
  for (const it of items) {
    if (it.week) weeks.add(it.week);
    days.add(it.dayIndex);
  }
  const num = (label: string): number => {
    const n = Number(label.replace(/^[RW]/i, ''));
    return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
  };
  return {
    weeks: [...weeks].sort((a, b) => num(a) - num(b)),
    days: [...days].sort((a, b) => a - b),
  };
}
