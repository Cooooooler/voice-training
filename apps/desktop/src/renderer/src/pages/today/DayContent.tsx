import { DayExercises } from '@/pages/today/DayExercises';
import { WeekBanner } from '@/pages/today/WeekBanner';
import type { PlanDay, PlanWeek, VTState } from '@vt/shared';
import type { ReactNode } from 'react';

export interface DayContentProps {
  state: VTState;
  day: PlanDay;
  week: PlanWeek | null;
  timingId: string | null;
  onToggleTimer: (id: string) => void;
}

export function DayContent({
  state,
  day,
  week,
  timingId,
  onToggleTimer,
}: Readonly<DayContentProps>): ReactNode {
  return (
    <>
      {week ? <WeekBanner day={day} week={week} /> : null}
      <DayExercises
        state={state}
        day={day}
        timingId={timingId}
        onToggleTimer={onToggleTimer}
      />
    </>
  );
}
