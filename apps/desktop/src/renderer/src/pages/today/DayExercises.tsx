import ExerciseCard from '@/components/ExerciseCard';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { confirmDialog } from '@/components/ui/confirm';
import { toast } from '@/components/ui/toast';
import { errorText, type CourseSession } from '@/lib/course-recording';
import { restartCourseItem } from '@/lib/store';
import { EX_BY_ID } from '@vt/core/curriculum';
import { isDone } from '@vt/core/selectors';
import type { PlanDay, VTState } from '@vt/shared';
import type { ReactNode } from 'react';

export interface DayExercisesProps {
  state: VTState;
  day: PlanDay;
  /** 今日页唯一计时会话；null 表示空闲 */
  session: CourseSession | null;
  onTimerToggle: (id: string) => void;
  onTimerFinish: (id: string) => void;
  /** 已完成项：去录音页查看对应录音 */
  onViewRecording?: (itemId: string) => void;
}

/** 已勾选项点击复选框：确认后删除课程录音并取消勾选（回到可计时状态） */
function askRestart(date: string, id: string, title: string): void {
  confirmDialog({
    title: '重新开始',
    description: '已完成（' + title + '），要重新开始嘛？',
    confirmLabel: '重新开始',
    cancelLabel: '取消',
    onConfirm: async () => {
      try {
        await restartCourseItem(date, id);
      } catch (error) {
        toast.error(
          '删除课程录音失败：' + errorText(error) + '，这一项仍保持已完成',
        );
      }
    },
  });
}

export function DayExercises({
  state,
  day,
  session,
  onTimerToggle,
  onTimerFinish,
  onViewRecording,
}: Readonly<DayExercisesProps>): ReactNode {
  const cards = day.items.flatMap((it) => {
    const ex = EX_BY_ID[it.id];
    if (!ex) return [];
    const mine = session?.itemId === it.id;
    const timing = mine && session?.phase === 'recording';
    const saving = mine && session?.phase === 'saving';
    // 同一时刻仅一项：其余卡（以及麦克风申请中的本卡）一律按占用禁用
    const busy = session !== null && !timing && !saving;
    return [
      <ExerciseCard
        key={it.id}
        ex={ex}
        minutes={it.min}
        done={isDone(state, day.date, it.id)}
        timing={timing}
        saving={saving}
        busy={busy}
        onDoneChange={(next) => {
          if (!next) askRestart(day.date, it.id, ex.title);
        }}
        onTimerToggle={() => onTimerToggle(it.id)}
        onTimerFinish={() => onTimerFinish(it.id)}
        onViewRecording={
          onViewRecording ? () => onViewRecording(it.id) : undefined
        }
      />,
    ];
  });
  return <SpringStagger className="flex flex-col gap-4">{cards}</SpringStagger>;
}
