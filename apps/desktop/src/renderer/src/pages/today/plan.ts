import type { Plan, PlanDay, PlanWeek } from '@vt/shared';

export function findNextAfter(plan: Plan, viewDate: string): string | null {
  const dates = plan.weeks.flatMap((w) => w.days.map((d) => d.date));
  return dates.find((d) => d > viewDate) ?? null;
}

export function daySubTitle(
  day: PlanDay | null,
  week: PlanWeek | null,
): string {
  return day && week ? '第 ' + day.weekIndex + ' 周 · ' + week.phase : '休息日';
}
