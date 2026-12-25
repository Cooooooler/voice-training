import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';
import { useTheme } from '@/theme/ThemeProvider';
import { catColor } from '@/theme/tokens';
import { CATS } from '@vt/core/curriculum';
import type { Exercise } from '@vt/shared';
import type { ComponentProps, ReactNode } from 'react';

export type ExerciseMetaProps = Omit<ComponentProps<'div'>, 'children'> & {
  ex: Exercise;
  minutes: number;
  done: boolean;
};

/** 标题行：分类色点、练习名、排程分钟数与分类名 */
export function ExerciseMeta({
  ex,
  minutes,
  done,
  className,
  ...props
}: Readonly<ExerciseMetaProps>): ReactNode {
  const { resolvedTheme: mode } = useTheme();
  const dot = catColor(ex.cat, mode);
  return (
    <div
      {...props}
      className={cn('flex flex-wrap items-center gap-2', className)}
    >
      <span
        aria-hidden="true"
        className="size-2 flex-none rounded-full"
        style={{ background: dot }}
      />
      <span
        className={cn(
          'vt-display text-[calc(16px*var(--vt-font-scale,1))] leading-snug font-semibold transition-colors duration-(--vt-dur-state) ease-out',
          done ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {ex.title}
      </span>
      <Badge
        variant="secondary"
        className="vt-num px-2 text-[calc(12px*var(--vt-font-scale,1))] leading-tight font-normal"
      >
        {minutes}′
      </Badge>
      <span className="text-[calc(12px*var(--vt-font-scale,1))] leading-tight text-muted-foreground">
        {CATS[ex.cat].name}
      </span>
    </div>
  );
}
