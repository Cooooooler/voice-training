import { ExerciseGuide } from '@/components/exercise/ExerciseGuide';
import { ExerciseMeta } from '@/components/exercise/ExerciseMeta';
import { ExerciseTimerButton } from '@/components/exercise/ExerciseTimerButton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { SketchLayer } from '@/components/ui/sketch';
import { SpringPop } from '@/components/ui/SpringMotion';
import { useCountdown } from '@/hooks/useCountdown';
import { cn } from '@/lib/cn';
import type { Exercise } from '@vt/shared';
import type { ReactNode } from 'react';

export { ExerciseGuide } from '@/components/exercise/ExerciseGuide';
export { ExerciseMeta } from '@/components/exercise/ExerciseMeta';
export { ExerciseTimerButton } from '@/components/exercise/ExerciseTimerButton';

type CardState = 'idle' | 'done' | 'timing';

function cardState(timing: boolean, done: boolean): CardState {
  if (timing) return 'timing';
  if (done) return 'done';
  return 'idle';
}

export interface ExerciseCardProps {
  ex: Exercise;
  /** 排程给这一项的分钟数（PlanDay.items[].min，可能与练习自带的 min 不同） */
  minutes: number;
  done: boolean;
  /** 这张卡是当前正在计时的那一张 */
  timing: boolean;
  onDoneChange: (done: boolean) => void;
  /** 开始 / 取消 / 收起「完成」都走这一个口子，由父级保证互斥 */
  onTimerToggle: () => void;
  onTimerFinish: () => void;
}

interface ExerciseCardFrameProps {
  ex: Exercise;
  minutes: number;
  done: boolean;
  timing: boolean;
  state: CardState;
  leading: ReactNode;
  trailing?: ReactNode;
}

/** 可编辑卡与历史只读卡共用的版面：复选框前导 + 标题/说明/做法 + 尾部计时位 */
function ExerciseCardFrame({
  ex,
  minutes,
  done,
  timing,
  state,
  leading,
  trailing,
}: Readonly<ExerciseCardFrameProps>): ReactNode {
  return (
    <Card
      className={cn(
        'vt-sketch-host gap-0 border-0 bg-card py-0 shadow-none transition-[background-color] duration-(--vt-dur-state) ease-out',
        done && 'bg-muted',
        timing && 'vt-sketch-ink-accent',
      )}
    >
      <SketchLayer
        shape="rect"
        radius={12}
        roughness={1.1}
        inset={2}
        className={cn(timing && 'vt-sketch-ink-accent')}
      />
      <div className="flex items-start gap-3 px-4 py-3" data-state={state}>
        {leading}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <CardHeader className="gap-0 p-0">
            <CardTitle className="text-[calc(16px*var(--vt-font-scale,1))] leading-snug">
              <ExerciseMeta ex={ex} minutes={minutes} done={done} />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
              {ex.why}
            </p>
            <ExerciseGuide ex={ex} />
          </CardContent>
        </div>
        {trailing}
      </div>
    </Card>
  );
}

export default function ExerciseCard({
  ex,
  minutes,
  done,
  timing,
  onDoneChange,
  onTimerToggle,
  onTimerFinish,
}: Readonly<ExerciseCardProps>): ReactNode {
  const { display, finished } = useCountdown({
    minutes,
    active: timing,
    onFinish: onTimerFinish,
  });

  return (
    <ExerciseCardFrame
      ex={ex}
      minutes={minutes}
      done={done}
      timing={timing}
      state={cardState(timing, done)}
      leading={
        <SpringPop active={done} className="mt-[3px] inline-flex">
          <Checkbox
            checked={done}
            onCheckedChange={(checked) => onDoneChange(checked === true)}
            aria-label={'完成：' + ex.title}
          />
        </SpringPop>
      }
      trailing={
        <ExerciseTimerButton
          timing={timing}
          finished={finished}
          display={display}
          onToggle={onTimerToggle}
        />
      }
    />
  );
}

export interface ExerciseReadonlyCardProps {
  ex: Exercise;
  minutes: number;
  done: boolean;
}

/** 历史只读卡：保留勾选状态展示，但复选框不可操作，也不提供计时按钮 */
export function ExerciseReadonlyCard({
  ex,
  minutes,
  done,
}: Readonly<ExerciseReadonlyCardProps>): ReactNode {
  return (
    <ExerciseCardFrame
      ex={ex}
      minutes={minutes}
      done={done}
      timing={false}
      state={cardState(false, done)}
      leading={
        <Checkbox
          checked={done}
          disabled
          className="mt-[3px]"
          aria-label={'完成：' + ex.title}
        />
      }
    />
  );
}
