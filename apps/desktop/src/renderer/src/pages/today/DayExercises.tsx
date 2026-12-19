import ExerciseCard from '@/components/ExerciseCard';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { toast } from '@/components/ui/toast';
import { toggleItem } from '@/lib/store';
import { EX_BY_ID, isDone } from '@vt/core';
import type { PlanDay, VTState } from '@vt/shared';
import type { ReactNode } from 'react';

export interface DayExercisesProps {
  state: VTState;
  day: PlanDay;
  timingId: string | null;
  onToggleTimer: (id: string) => void;
}

export function DayExercises({
  state,
  day,
  timingId,
  onToggleTimer,
}: Readonly<DayExercisesProps>): ReactNode {
  const cards = day.items.flatMap((it) => {
    const ex = EX_BY_ID[it.id];
    if (!ex) return [];
    return [
      <ExerciseCard
        key={it.id}
        ex={ex}
        minutes={it.min}
        done={isDone(state, day.date, it.id)}
        timing={timingId === it.id}
        onDoneChange={(v) => toggleItem(day.date, it.id, v)}
        onTimerToggle={() => onToggleTimer(it.id)}
        onTimerFinish={() => {
          toggleItem(day.date, it.id, true);
          toast.success('这一项时间到，自动打了勾');
        }}
      />,
    ];
  });
  return <SpringStagger className="flex flex-col gap-4">{cards}</SpringStagger>;
}
