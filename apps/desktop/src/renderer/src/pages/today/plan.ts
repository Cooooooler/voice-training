import { allDays, phaseOf } from '@vt/core/curriculum';
import type { Assessment, Plan, PlanDay } from '@vt/shared';

/** 页头副标题：第 N 天 / 100 · 阶段名 */
export function daySubTitle(day: PlanDay | null): string {
  if (!day) return '';
  return `第 ${day.dayIndex} 天 / 100 · ${phaseOf(day.dayIndex).name}`;
}

export interface NeighborDates {
  prev: string | null;
  next: string | null;
}

/** 可以展示的日：已锁定（完成并复评）的历史日 + 不晚于今天的当前待完成日；未到日期的 pending 不可提前查看。 */
export function visibleDays(plan: Plan, today: string): PlanDay[] {
  return allDays(plan).filter((d) => d.locked || d.date <= today);
}

/**
 * 今天这个训练日已完成并锁定，且今天已提交过本轮复评（kind === 'review'）。
 * 不考虑此后是否被取消勾选：取消后仍停留在今天，由复评入口按 dayDone 重新禁用。
 */
export function reviewedToday(
  plan: Plan,
  assessments: Assessment[],
  today: string,
): PlanDay | null {
  const day = allDays(plan).find((d) => d.date === today && d.locked === true);
  if (!day) return null;
  const reviewed = assessments.some(
    (a) =>
      a.kind === 'review' &&
      a.date === today &&
      a.round === plan.round &&
      a.dayIndex === day.dayIndex,
  );
  return reviewed ? day : null;
}

/** 在可见日里找当前查看日的前/后一个训练日；next 永远不会是还没开始的未来 pending 日。 */
export function neighborDates(
  plan: Plan,
  date: string,
  today: string,
): NeighborDates {
  const visible = visibleDays(plan, today);
  const i = visible.findIndex((d) => d.date === date);
  if (i < 0) return { prev: null, next: null };
  return {
    prev: i > 0 ? visible[i - 1].date : null,
    next: i < visible.length - 1 ? visible[i + 1].date : null,
  };
}
