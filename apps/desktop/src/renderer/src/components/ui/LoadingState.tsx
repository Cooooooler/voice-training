import { cn } from '@/lib/cn';
import { Skeleton } from 'antd';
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
      className={cn('block', className)}
    >
      <Skeleton active paragraph={{ rows }} />
    </output>
  );
}
