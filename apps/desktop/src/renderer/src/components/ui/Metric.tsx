import { cn } from '@/lib/cn';
import { FONT_MONO } from '@/theme';
import { theme, Typography } from 'antd';
import { createContext, use, type ComponentProps, type ReactNode } from 'react';

/** 指标数值字号档位：sm 用于分析报告，md 用于实时监测 */
export type MetricSize = 'sm' | 'md';

const MetricSizeContext = createContext<MetricSize>('sm');

export type MetricRootProps = ComponentProps<'div'> & {
  /** 数值字号档位，默认 sm（fontSizeHeading5） */
  size?: MetricSize;
};

export function MetricRoot({
  size = 'sm',
  className,
  style,
  ...props
}: MetricRootProps): ReactNode {
  const { token } = theme.useToken();
  return (
    <MetricSizeContext value={size}>
      <div
        data-slot="metric"
        className={cn(className)}
        style={{
          background: token.colorFillQuaternary,
          borderRadius: token.borderRadiusLG,
          padding: token.paddingSM,
          ...style,
        }}
        {...props}
      />
    </MetricSizeContext>
  );
}

export type MetricLabelProps = ComponentProps<typeof Typography.Text>;

export function MetricLabel({
  type = 'secondary',
  style,
  ...props
}: MetricLabelProps): ReactNode {
  const { token } = theme.useToken();
  return (
    <Typography.Text
      {...props}
      type={type}
      style={{ fontSize: token.fontSizeSM, ...style }}
    />
  );
}

export type MetricValueProps = ComponentProps<'div'>;

export function MetricValue({
  className,
  style,
  ...props
}: MetricValueProps): ReactNode {
  const { token } = theme.useToken();
  const size = use(MetricSizeContext);
  return (
    <div
      data-slot="metric-value"
      className={cn(className)}
      style={{
        fontFamily: FONT_MONO,
        fontSize:
          size === 'md' ? token.fontSizeHeading4 : token.fontSizeHeading5,
        fontWeight: 600,
        ...style,
      }}
      {...props}
    />
  );
}

export type MetricHintProps = ComponentProps<typeof Typography.Text>;

export function MetricHint({
  type = 'secondary',
  style,
  ...props
}: MetricHintProps): ReactNode {
  const { token } = theme.useToken();
  return (
    <Typography.Text
      {...props}
      type={type}
      style={{ fontSize: token.fontSizeSM, ...style }}
    />
  );
}

/** 指标展示的组合原语：Root 定表面与字号档位，Label / Value / Hint 各包一个元素 */
export const Metric = {
  Root: MetricRoot,
  Label: MetricLabel,
  Value: MetricValue,
  Hint: MetricHint,
} as const;
