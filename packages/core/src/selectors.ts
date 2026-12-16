import type { Checkin, Plan, PlanDay, VTState } from '@vt/shared';
import { findDay, toISO } from './curriculum';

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

export function weekIndexForDate(plan: Plan | null, date: string): number {
  if (!plan?.weeks.length) return 1;
  const n = plan.weeks.length;
  const first = plan.weeks[0].days[0].date;
  const lastDays = plan.weeks[n - 1].days;
  const last = lastDays[lastDays.length - 1].date;
  if (date < first) return 1;
  if (date > last) return n;
  for (const w of plan.weeks) {
    const ds = w.days;
    if (date >= ds[0].date && date <= ds[ds.length - 1].date) return w.index;
  }
  for (const w of plan.weeks) {
    for (const d of w.days) if (d.date >= date) return w.index;
  }
  return n;
}

function addDayStats(
  day: PlanDay,
  ck: Checkin | undefined,
  totals: { total: number; done: number; minutes: number },
): void {
  totals.total += day.items.length;
  if (!ck) return;
  // 只数「这一天计划里真实存在、且被勾掉」的项。
  // 不能数 ck.done.length：regenerate() 换掉 day.items 却按日期保留 checkins，
  // 旧 id 会一直堆着，done 虚高（甚至超过 total），而 minutes 不涨。
  for (const it of day.items) {
    if (ck.done.includes(it.id)) {
      totals.done += 1;
      totals.minutes += it.min;
    }
  }
}

export function globalStats(state: VTState): {
  total: number;
  done: number;
  minutes: number;
} {
  const totals = { total: 0, done: 0, minutes: 0 };
  if (state.plan) {
    for (const w of state.plan.weeks) {
      for (const d of w.days) {
        addDayStats(d, state.checkins[d.date], totals);
      }
    }
  }
  return totals;
}

/** 计划内、日期不晚于今天的最后一天（ISO 字符串）；没有则 null */
function lastScheduledOnOrBefore(plan: Plan, today: string): string | null {
  let last: string | null = null;
  for (const w of plan.weeks) {
    for (const d of w.days) {
      if (d.date <= today && (!last || d.date > last)) last = d.date;
    }
  }
  return last;
}

function isoToDate(iso: string): Date {
  return new Date(
    Number(iso.slice(0, 4)),
    Number(iso.slice(5, 7)) - 1,
    Number(iso.slice(8, 10)),
  );
}

export function streak(state: VTState): number {
  if (!state.plan) return 0;
  const map = new Map<string, PlanDay>();
  for (const w of state.plan.weeks) for (const d of w.days) map.set(d.date, d);
  const today = todayISO();
  const last = lastScheduledOnOrBefore(state.plan, today);
  // 计划走完后若最后一个训练日距今超过一周，连续天数不再成立、回到 0。
  // 否则 12 周计划结束两个月后再打开应用，还会显示当年那条连击。
  if (
    !last ||
    (isoToDate(today).getTime() - isoToDate(last).getTime()) / 86400000 > 7
  ) {
    return 0;
  }
  const cursor = isoToDate(last);
  let n = 0;
  for (let i = 0; i < 200; i++) {
    const iso = toISO(cursor);
    const day = map.get(iso);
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

export function nextTrainingDate(
  plan: Plan | null,
  from: string,
  dir: 1 | -1,
): string | null {
  if (!plan) return null;
  // 只认严格 YYYY-MM-DD：按下标切字符串对 '2026-1-9' 这类输入会算出 NaN 日期，
  // 然后静默走到循环末尾返回 null，把「格式错」伪装成「找不到下一天」。
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return null;
  const d = isoToDate(from);
  for (let i = 0; i < 60; i++) {
    d.setDate(d.getDate() + dir);
    const iso = toISO(d);
    if (findDay(plan, iso)) return iso;
  }
  return null;
}
