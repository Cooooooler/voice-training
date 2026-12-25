import { ExerciseReadonlyCard } from '@/components/ExerciseCard';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { EX_BY_ID } from '@vt/core/curriculum';
import { isDone } from '@vt/core/selectors';
import type { PlanDay, VTState } from '@vt/shared';
import type { ReactNode } from 'react';

/** 已锁定（完成并复评）的历史训练日：版式同今日练习卡，只读、不能勾选，也没有计时按钮。 */
export function LockedDayList({
  state,
  day,
}: Readonly<{ state: VTState; day: PlanDay }>): ReactNode {
  const cards = day.items.flatMap((it) => {
    const ex = EX_BY_ID[it.id];
    if (!ex) return [];
    return [
      <ExerciseReadonlyCard
        key={it.id}
        ex={ex}
        minutes={it.min}
        done={isDone(state, day.date, it.id)}
      />,
    ];
  });
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        第 {day.dayIndex} 天已完成并复评，这一天的记录已锁定，只读查看。
      </p>
      <SpringStagger className="flex flex-col gap-4">{cards}</SpringStagger>
    </div>
  );
}
