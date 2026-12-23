import type {
  Assessment,
  BaselineAssessment,
  Checkin,
  Plan,
  PlanDay,
  ReviewAssessment,
  VTState,
} from '@vt/shared';
import {
  allDays,
  calendarWeek,
  consecutivePracticedDays,
  findDay,
  findDayByIndex,
  forcedRestOnDate,
  isDayDone,
  pendingDay,
  practicedDates,
  toISO,
} from './curriculum';

export function todayISO(): string {
  return toISO(new Date());
}

export const DOW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function pad2(n: number): string {
  return ('0' + n).slice(-2);
}

export function doneIds(state: VTState, date: string): string[] {
  return state.checkins[date]?.done ?? [];
}

export function isDone(state: VTState, date: string, id: string): boolean {
  return doneIds(state, date).includes(id);
}

export function dayRatio(state: VTState, day: PlanDay | null): number {
  if (!day?.items.length) return 0;
  const done = doneIds(state, day.date);
  return (
    day.items.filter((it) => done.includes(it.id)).length / day.items.length
  );
}

/** 当前轮的日历周分组键（本轮开始所在自然周为 1） */
export function weekOf(plan: Plan | null, date: string): number {
  if (!plan) return 1;
  return calendarWeek(plan.startDate, date);
}

function addDayStats(
  day: PlanDay,
  ck: Checkin | undefined,
  totals: { total: number; done: number; minutes: number },
): void {
  totals.total += day.items.length;
  if (!ck) return;
  for (const it of day.items) {
    if (ck.done.includes(it.id)) {
      totals.done += 1;
      totals.minutes += it.min;
    }
  }
}

/**
 * 本轮截至今天的累计统计：只统计日期 <= 今天的训练日。
 * 复评提交后会预先生成明天（或更晚）的训练日，那部分任务还没到期，
 * 不能计入「练习项完成」「总进度」等总量（否则刚复评完总量就变大）。
 */
export function globalStats(state: VTState): {
  total: number;
  done: number;
  minutes: number;
} {
  const totals = { total: 0, done: 0, minutes: 0 };
  if (state.plan) {
    const today = todayISO();
    for (const d of allDays(state.plan)) {
      if (d.date > today) continue;
      addDayStats(d, state.checkins[d.date], totals);
    }
  }
  return totals;
}

function isoToDate(iso: string): Date {
  return new Date(
    Number(iso.slice(0, 4)),
    Number(iso.slice(5, 7)) - 1,
    Number(iso.slice(8, 10)),
  );
}

/** 连续完成的天数：从今天（或最近一个到期日）往前数，只有全部勾完的训练日才算 */
export function streak(state: VTState): number {
  const plan = state.plan;
  if (!plan) return 0;
  const today = todayISO();
  const days = allDays(plan);
  let last: PlanDay | null = null;
  for (const d of days) {
    if (d.date <= today && (!last || d.date > last.date)) last = d;
  }
  if (!last) return 0;
  if (
    (isoToDate(today).getTime() - isoToDate(last.date).getTime()) / 86400000 >
    7
  )
    return 0;
  const byDate = new Map(days.map((d) => [d.date, d] as const));
  const cursor = isoToDate(last.date);
  let n = 0;
  for (let i = 0; i < 400; i += 1) {
    const iso = toISO(cursor);
    const day = byDate.get(iso);
    if (day) {
      if (dayRatio(state, day) >= 1) n += 1;
      else if (iso !== today) break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}

export function dayOf(state: VTState, date: string): PlanDay | null {
  return findDay(state.plan, date);
}

/** 当前待完成的那一天（今日页展示的那一天） */
export function currentDay(state: VTState): PlanDay | null {
  return pendingDay(state.plan);
}

/**
 * 已完成的训练日数量：完成当天全部练习并提交复评后，该日被锁定（locked）。
 * 复评后预生成的下一日尚未完成，不计入总进度。
 */
export function completedDays(state: VTState): number {
  return allDays(state.plan).filter((d) => d.locked === true).length;
}

/** 本轮已完成（第 100 天已完成并复评） */
export function roundFinished(state: VTState): boolean {
  const plan = state.plan;
  if (!plan) return false;
  return (
    Boolean(plan.finishedAt) || (!pendingDay(plan) && allDays(plan).length > 0)
  );
}

export function nextTrainingDate(
  plan: Plan | null,
  from: string,
  dir: 1 | -1,
): string | null {
  if (!plan) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return null;
  const d = isoToDate(from);
  for (let i = 0; i < 60; i++) {
    d.setDate(d.getDate() + dir);
    const iso = toISO(d);
    if (findDay(plan, iso)) return iso;
  }
  return null;
}

/** 热力图中每一格的状态；未完成 = 当天有任务但没勾完 */
export type HeatKind =
  'done' | 'partial' | 'missed' | 'empty' | 'rest' | 'idle';

export interface HeatDay {
  date: string;
  done: number;
  total: number;
  ratio: number;
  kind: HeatKind;
  today: boolean;
}

/**
 * 热力图的列（一个自然周，周一–周日）：
 * - key：列周一的 ISO 日期，唯一且稳定（渲染端可用作列表 key / 单元格 id 前缀）
 * - week：相对本轮基线周（plan.startDate 所在自然周为 1）；本轮之前的列为 ≤0；没有路线时为 0
 * - label：仅本轮内的列有标签（'W1'…），本轮之前的列为空串，由渲染端隐藏
 */
export interface HeatYearColumn {
  key: string;
  week: number;
  label: string;
  cells: (HeatDay | null)[];
}

/** 一格的状态：有计划日时按完成度，没有时区分「本轮前/未来」与休息日 */
function heatKindOf(
  day: PlanDay | undefined,
  doneCount: number,
  total: number,
  iso: string,
  today: string,
  plan: Plan | null,
): HeatKind {
  if (!day) {
    if (!plan || iso < plan.startDate || iso > today) return 'idle';
    return 'rest';
  }
  if (total > 0 && doneCount >= total) return 'done';
  if (doneCount > 0) return 'partial';
  return iso < today ? 'missed' : 'empty';
}

/** 单个日历日的格子；超过 today 的用 null 占位 */
function heatCellOf(
  state: VTState,
  byDate: Map<string, PlanDay>,
  iso: string,
  today: string,
  future: boolean,
): HeatDay | null {
  if (future) return null;
  const day = byDate.get(iso);
  const doneCount = day
    ? day.items.filter((it) => doneIds(state, iso).includes(it.id)).length
    : 0;
  const total = day ? day.items.length : 0;
  return {
    date: iso,
    done: doneCount,
    total,
    ratio: total ? doneCount / total : 0,
    kind: heatKindOf(day, doneCount, total, iso, today, state.plan),
    today: iso === today,
  };
}

/**
 * 最近一年的日历格数据：截至 today 的 365 天，按自然周（周一–周日）分列、每列 7 行。
 * 第一列可能不满 7 格（一个月之前的空位用 null 占位）。
 */
export function heatYear(state: VTState, today: string): HeatYearColumn[] {
  const end = isoToDate(today);
  const start = new Date(end);
  start.setDate(start.getDate() - 364);
  // 回退到周一，保证每列从周一开始
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const plan = state.plan;
  const byDate = new Map(allDays(plan).map((d) => [d.date, d] as const));
  const out: HeatYearColumn[] = [];
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    const columnMonday = toISO(cursor);
    const cells: (HeatDay | null)[] = [];
    for (let i = 0; i < 7; i += 1) {
      const iso = toISO(cursor);
      cells.push(
        heatCellOf(state, byDate, iso, today, cursor.getTime() > end.getTime()),
      );
      cursor.setDate(cursor.getDate() + 1);
    }
    const week = plan ? calendarWeek(plan.startDate, columnMonday) : 0;
    out.push({
      key: columnMonday,
      week,
      label: week >= 1 ? 'W' + week : '',
      cells,
    });
  }
  return out;
}

/** 自然周未完成结算的余量：用户设定的每周可休息天数 0..6 */
export function weeklyAllowance(plan: Plan | null): number {
  if (!plan) return 0;
  return Math.max(0, Math.min(6, plan.restDays ?? 2));
}

/** 某一自然周（本轮内）已结算的未完成天数 */
export function missedInWeek(plan: Plan | null, week: number): number {
  if (!plan) return 0;
  return (plan.missed ?? []).filter(
    (d) => calendarWeek(plan.startDate, d) === week,
  ).length;
}

export function dayDone(state: VTState, day: PlanDay | null): boolean {
  if (!day) return false;
  return isDayDone(day, state.checkins[day.date]);
}

/** 留下基线评估（按原有顺序） */
export function baselineAssessments(
  assessments: Assessment[],
): BaselineAssessment[] {
  return assessments.filter((a) => a.kind === 'baseline');
}

/** 留下训练日复评（按原有顺序） */
export function reviewAssessments(
  assessments: Assessment[],
): ReviewAssessment[] {
  return assessments.filter((a) => a.kind === 'review');
}

/**
 * date 这天是否已经完成过一次有效复评：当天存在一条复评（kind === 'review'），
 * 且那条复评对应的训练日练习确实全部勾完（基线不对应训练日，不算复评）。
 */
export function reviewedOn(state: VTState, date: string): boolean {
  const plan = state.plan;
  if (!plan) return false;
  return state.assessments.some((a) => {
    if (a.kind !== 'review' || a.date !== date || a.round !== plan.round) {
      return false;
    }
    const day = findDayByIndex(plan, a.dayIndex);
    return day !== null && isDayDone(day, state.checkins[day.date]);
  });
}

/** 这一天是否完成了当天（或顺延中的）练习 */
export function practicedOn(state: VTState, date: string): boolean {
  return practicedDates(state.plan, state.checkins).has(date);
}

/** 截至 date（含）连续练习的日历天数 */
export function consecutivePractice(state: VTState, date: string): number {
  return consecutivePracticedDays(
    practicedDates(state.plan, state.checkins),
    date,
  );
}

/** 连续练习已满 6 天：今天强制休息，明天再来 */
export function forcedRest(state: VTState, date: string): boolean {
  return forcedRestOnDate(practicedDates(state.plan, state.checkins), date);
}

/** 本周（周一–周日）今天之前已经练习的天数 */
export function practicedThisWeek(state: VTState, date: string): number {
  const practiced = practicedDates(state.plan, state.checkins);
  const d = isoToDate(date);
  const cursor = new Date(d);
  cursor.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  let n = 0;
  while (toISO(cursor) < date) {
    if (practiced.has(toISO(cursor))) n += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return n;
}

/**
 * 建议休息：本周已经练满「7 - 每周休息天数」天。
 * 只是提醒，用户仍可继续练，练了也照样计入 100 天。
 */
export function restReminder(state: VTState, date: string): boolean {
  const plan = state.plan;
  if (!plan) return false;
  const limit = 7 - weeklyAllowance(plan);
  return practicedThisWeek(state, date) >= limit;
}
