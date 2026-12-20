import { allDays, calendarWeek } from '@vt/core';
import type { Plan, PlanDay, PlanWeek } from '@vt/shared';

/** 把平坦的训练日按 startDate 所在自然周（周 1 起）装回 Plan.weeks，周与周内均升序 */
export function weeksFromDays(startDate: string, days: PlanDay[]): PlanWeek[] {
  const byWeek = new Map<number, PlanDay[]>();
  for (const d of days) {
    const week = calendarWeek(startDate, d.date);
    const list = byWeek.get(week);
    if (list) list.push(d);
    else byWeek.set(week, [d]);
  }
  return [...byWeek.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([week, ds]) => ({
      week,
      days: [...ds].sort((a, b) => a.date.localeCompare(b.date)),
    }));
}

/** 用一组平坦训练日替换 plan 的 weeks（按 plan.startDate 归周） */
export function withDays(plan: Plan, days: PlanDay[]): Plan {
  return { ...plan, weeks: weeksFromDays(plan.startDate, days) };
}

/** 本轮全部训练日（plan 可空）；测试断言里短别名 */
export function daysOf(plan: Plan | null): PlanDay[] {
  return allDays(plan);
}

/** 本周（相对 plan.startDate）的周号 */
export function weekOfDate(plan: Plan, date: string): number {
  return calendarWeek(plan.startDate, date);
}
