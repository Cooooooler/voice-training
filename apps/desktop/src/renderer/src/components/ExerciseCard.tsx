import { ExerciseGuide } from '@/components/exercise/ExerciseGuide';
import { ExerciseMeta } from '@/components/exercise/ExerciseMeta';
import { ExerciseTimerButton } from '@/components/exercise/ExerciseTimerButton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { SketchLayer } from '@/components/ui/sketch';
import { SpringPop } from '@/components/ui/SpringMotion';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useCountdown } from '@/hooks/useCountdown';
import { cn } from '@/lib/cn';
import type { Exercise } from '@vt/shared';
import { useId, type ReactNode } from 'react';

export { ExerciseGuide } from '@/components/exercise/ExerciseGuide';
export { ExerciseMeta } from '@/components/exercise/ExerciseMeta';
export { ExerciseTimerButton } from '@/components/exercise/ExerciseTimerButton';

/** 未勾选项复选框的悬停 / 读屏说明 */
export const UNCHECKED_HINT = '完成一次完整的计时并保存录音后会自动勾选';

type CardState = 'idle' | 'done' | 'timing' | 'saving';

function cardState(timing: boolean, saving: boolean, done: boolean): CardState {
  if (saving) return 'saving';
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
  /** 这一项计时已自然结束，正在落盘保存 */
  saving?: boolean;
  /** 其它项正在计时 / 保存：本卡按钮与复选框禁用（计时中的本卡除外） */
  busy?: boolean;
  /** 勾选已完成后再次点击（请求重新开始），由父级弹确认 */
  onDoneChange: (done: boolean) => void;
  /** 开始 / 提前结束都走这一个口子，由父级保证互斥 */
  onTimerToggle: () => void;
  onTimerFinish: () => void;
  /** 已完成项去录音页查看对应录音 */
  onViewRecording?: () => void;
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
  saving = false,
  busy = false,
  onDoneChange,
  onTimerToggle,
  onTimerFinish,
  onViewRecording,
}: Readonly<ExerciseCardProps>): ReactNode {
  const hintId = useId();
  const { display } = useCountdown({
    minutes,
    active: timing,
    onFinish: onTimerFinish,
  });
  const timerDisabled = !timing && (done || saving || busy);
  const checkboxDisabled = !done || busy;
  const timerTitle = busy && !timing && !done ? '另一项正在计时' : undefined;

  return (
    <ExerciseCardFrame
      ex={ex}
      minutes={minutes}
      done={done}
      timing={timing}
      state={cardState(timing, saving, done)}
      leading={
        <SpringPop active={done} className="mt-[3px] inline-flex">
          {done ? (
            <Checkbox
              checked
              disabled={checkboxDisabled}
              onCheckedChange={(checked) => {
                if (checked !== true) onDoneChange(false);
              }}
              aria-label={'完成：' + ex.title}
            />
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Checkbox
                    checked={false}
                    disabled
                    aria-label={'完成：' + ex.title}
                    aria-describedby={hintId}
                  />
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">{UNCHECKED_HINT}</TooltipContent>
            </Tooltip>
          )}
          {done ? null : (
            <span id={hintId} className="sr-only">
              {UNCHECKED_HINT}
            </span>
          )}
        </SpringPop>
      }
      trailing={
        <ExerciseTimerButton
          timing={timing}
          saving={saving}
          completed={done && !saving}
          display={display}
          title={timerTitle}
          disabled={timerDisabled}
          onToggle={onTimerToggle}
          onView={onViewRecording}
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
      state={cardState(false, false, done)}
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
