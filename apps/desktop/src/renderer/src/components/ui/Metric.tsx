import { cn } from '@/lib/cn';
import { createContext, use, type ComponentProps, type ReactNode } from 'react';

/** 指标数值字号档位：sm 用于分析报告，md 用于实时监测 */
export type MetricSize = 'sm' | 'md';

const MetricSizeContext = createContext<MetricSize>('sm');

export type MetricRootProps = ComponentProps<'div'> & {
  /** 数值字号档位，默认 sm */
  size?: MetricSize;
};

export function MetricRoot({
  size = 'sm',
  className,
  ...props
}: MetricRootProps): ReactNode {
  return (
    <MetricSizeContext value={size}>
      <div
        data-slot="metric"
        className={cn(
          'flex min-w-0 flex-col gap-1 rounded-lg bg-muted/60 px-3 py-2.5',
          className,
        )}
        {...props}
      />
    </MetricSizeContext>
  );
}

export type MetricLabelProps = ComponentProps<'span'>;

export function MetricLabel({
  className,
  ...props
}: MetricLabelProps): ReactNode {
  return (
    <span
      data-slot="metric-label"
      className={cn(
        'text-[calc(12px*var(--vt-font-scale,1))] leading-snug text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export type MetricValueProps = ComponentProps<'div'>;

export function MetricValue({
  className,
  ...props
}: MetricValueProps): ReactNode {
  const size = use(MetricSizeContext);
  return (
    <div
      data-slot="metric-value"
      className={cn(
        'vt-num leading-tight font-semibold text-foreground',
        size === 'md'
          ? 'text-[calc(22px*var(--vt-font-scale,1))]'
          : 'text-[calc(18px*var(--vt-font-scale,1))]',
        className,
      )}
      {...props}
    />
  );
}

export function MetricHint(props: MetricLabelProps): ReactNode {
  return <MetricLabel {...props} />;
}

/** 指标展示的组合原语：Root 定表面与字号档位，Label / Value / Hint 各包一个元素 */
export const Metric = {
  Root: MetricRoot,
  Label: MetricLabel,
  Value: MetricValue,
  Hint: MetricHint,
} as const;
