import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import type { ComponentProps, ReactNode } from 'react';

export type ExerciseTimerButtonProps = Omit<
  ComponentProps<typeof Button>,
  'children' | 'onClick' | 'size' | 'variant'
> & {
  timing: boolean;
  finished: boolean;
  display: string;
  onToggle: () => void;
};

function timerLabel(
  finished: boolean,
  timing: boolean,
  display: string,
): string {
  if (finished) return '完成';
  if (timing) return display;
  return '计时';
}

/** 计时按钮：空闲显示「计时」，计时中显示读数，结束时显示「完成」 */
export function ExerciseTimerButton({
  timing,
  finished,
  display,
  onToggle,
  className,
  ...props
}: Readonly<ExerciseTimerButtonProps>): ReactNode {
  return (
    <Button
      {...props}
      size="sm"
      variant={timing ? 'default' : 'outline'}
      onClick={onToggle}
      aria-pressed={timing}
      className={cn('min-w-[68px] tabular-nums', className)}
    >
      {timerLabel(finished, timing, display)}
    </Button>
  );
}
