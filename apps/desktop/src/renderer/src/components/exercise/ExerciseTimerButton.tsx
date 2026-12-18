import { cn } from '@/lib/cn';
import { Button } from 'antd';
import type { ComponentProps, ReactNode } from 'react';

export type ExerciseTimerButtonProps = Omit<
  ComponentProps<typeof Button>,
  'children' | 'onClick' | 'size' | 'type'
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
  style,
  ...props
}: Readonly<ExerciseTimerButtonProps>): ReactNode {
  return (
    <Button
      {...props}
      size="small"
      type={timing ? 'primary' : 'default'}
      onClick={onToggle}
      aria-pressed={timing}
      className={cn(className)}
      style={{ minWidth: 62, fontVariantNumeric: 'tabular-nums', ...style }}
    >
      {timerLabel(finished, timing, display)}
    </Button>
  );
}
