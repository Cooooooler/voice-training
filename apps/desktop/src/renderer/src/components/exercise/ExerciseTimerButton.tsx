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
  /** 本项已有课程录音（已勾选）：显示「已完成」并禁用 */
  completed?: boolean;
  display: string;
  onToggle: () => void;
};

function timerLabel(
  saving: boolean,
  completed: boolean,
  timing: boolean,
  display: string,
): string {
  if (saving) return '保存中…';
  if (completed) return '已完成';
  if (timing) return display;
  return '计时';
}

/** 计时按钮：空闲「计时」、计时中显示读数（可点=提前结束）、保存中、已完成 */
export function ExerciseTimerButton({
  timing,
  saving = false,
  completed = false,
  display,
  onToggle,
  className,
  disabled,
  ...props
}: Readonly<ExerciseTimerButtonProps>): ReactNode {
  const busy = saving || completed;
  return (
    <Button
      {...props}
      size="sm"
      variant={timing || saving ? 'default' : 'outline'}
      onClick={onToggle}
      disabled={disabled || busy}
      aria-pressed={timing || saving}
      className={cn('min-w-[68px] tabular-nums', className)}
    >
      {timerLabel(saving, completed, timing, display)}
    </Button>
  );
}
