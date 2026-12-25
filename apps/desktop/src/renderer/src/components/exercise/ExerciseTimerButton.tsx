import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import type { ComponentProps, ReactNode } from 'react';

export type ExerciseTimerButtonProps = Omit<
  ComponentProps<typeof Button>,
  'children' | 'onClick' | 'size' | 'variant'
> & {
  /** 本卡正在计时录音中 */
  timing: boolean;
  /** 计时已结束、正在落盘保存 */
  saving?: boolean;
  /** 本项已有课程录音（已勾选）：显示「去查看」，点击调用 onView */
  completed?: boolean;
  display: string;
  onToggle: () => void;
  /** 已完成项去录音页查看：不触发计时 */
  onView?: () => void;
};

function timerLabel(
  saving: boolean,
  completed: boolean,
  timing: boolean,
  display: string,
): string {
  if (saving) return '保存中…';
  if (completed) return '去查看';
  if (timing) return display;
  return '计时';
}

/** 计时按钮：空闲「计时」、计时中显示读数（可点=提前结束）、保存中、已完成「去查看」 */
export function ExerciseTimerButton({
  timing,
  saving = false,
  completed = false,
  display,
  onToggle,
  onView,
  className,
  disabled,
  ...props
}: Readonly<ExerciseTimerButtonProps>): ReactNode {
  const viewable = completed && !saving;
  return (
    <Button
      {...props}
      size="sm"
      variant={timing || saving ? 'default' : 'outline'}
      onClick={viewable ? onView : onToggle}
      disabled={saving || (!viewable && Boolean(disabled))}
      aria-pressed={timing || saving}
      className={cn('min-w-[68px] tabular-nums', className)}
    >
      {timerLabel(saving, completed, timing, display)}
    </Button>
  );
}
