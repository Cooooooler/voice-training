import { cn } from '@/lib/cn';
import { catColor, useTheme } from '@/theme';
import { CATS } from '@vt/core';
import type { Exercise } from '@vt/shared';
import { Typography, theme } from 'antd';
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
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const dot = catColor(ex.cat, mode);
  return (
    <div
      {...props}
      className={cn('flex flex-wrap items-center gap-2', className)}
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 flex-none"
        style={{ borderRadius: '50%', background: dot }}
      />
      <Typography.Text
        strong
        style={{ color: done ? token.colorTextSecondary : undefined }}
      >
        {ex.title}
      </Typography.Text>
      <span
        className="px-[6px]"
        style={{
          fontSize: 11,
          lineHeight: '18px',
          borderRadius: 999,
          border: '1px solid ' + token.colorBorderSecondary,
          color: token.colorTextSecondary,
        }}
      >
        {minutes}′
      </span>
      <span style={{ fontSize: 12, color: dot }}>{CATS[ex.cat].name}</span>
    </div>
  );
}
