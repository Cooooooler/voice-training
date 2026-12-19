import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import type { ComponentProps, ReactNode } from 'react';

export type LoadingStateProps = Omit<ComponentProps<'output'>, 'children'> & {
  /** 读屏可访问名称，默认「加载中」 */
  label?: string;
  /** 骨架段落行数，默认 6 */
  rows?: number;
};

/** 统一加载态：<output> 自带 status 语义，供读屏宣布加载状态 */
export function LoadingState({
  label = '加载中',
  rows = 6,
  className,
  ...props
}: LoadingStateProps): ReactNode {
  return (
    <output
      {...props}
      aria-label={label}
      aria-busy="true"
      className={cn('flex w-full flex-col gap-2.5', className)}
    >
      <div className="flex items-center gap-3">
        <Skeleton className="size-9 rounded-lg" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3 w-1/5" />
        </div>
      </div>
      {Array.from({ length: Math.max(1, rows) }, (_, i) => (
        <Skeleton
          key={i}
          className="h-12 w-full rounded-lg"
          style={{ opacity: Math.max(0.35, 1 - i * 0.08) }}
        />
      ))}
    </output>
  );
}
