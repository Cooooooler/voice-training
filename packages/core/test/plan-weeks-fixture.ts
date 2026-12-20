import type { Plan, PlanDay, PlanWeek } from '@vt/shared';
import { buildPlan, calendarWeek } from '../src/curriculum';

/** 夹具：把平铺的训练日按 calendarWeek 归到所属自然周，周与周内都按升序排列 */
export function weeksOf(startDate: string, days: PlanDay[]): PlanWeek[] {
  const map = new Map<number, PlanDay[]>();
  for (const d of days) {
    const wk = calendarWeek(startDate, d.date);
    const list = map.get(wk) ?? [];
    list.push(d);
    map.set(wk, list);
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([week, ds]) => ({
      week,
      days: [...ds].sort((a, b) => a.date.localeCompare(b.date)),
    }));
}

/**
 * 夹具：用 buildPlan 建底，再用平铺 days 覆盖 weeks（按 calendarWeek 自动归周）。
 * 不传 days 时保留 buildPlan 默认的第 1 周。
 */
export function planWithFlatDays(
  over: Partial<Plan> & { days?: PlanDay[] } = {},
): Plan {
  const { days, ...rest } = over;
  const startDate = rest.startDate ?? '2026-01-05';
  const base = buildPlan({ startDate, minutes: 20 });
  return {
    ...base,
    ...rest,
    weeks: days ? weeksOf(startDate, days) : base.weeks,
  };
}
