import { cn } from '@/lib/cn';
import { theme } from 'antd';
import type { ComponentProps, ReactNode } from 'react';

export type MeterOrientation = 'horizontal' | 'vertical';

export type MeterProps = Omit<ComponentProps<'div'>, 'children' | 'role'> & {
  /** 0–100 的百分比；null 表示暂无有效读数 */
  value: number | null;
  /** 读屏可访问名称，必填 */
  label: string;
  /** 读屏朗读的数值文本，例如「198 Hz」；缺省按百分比生成 */
  valueText?: string;
  /** 方向：横向为条形（音高/音量），纵向为柱形（谐波） */
  orientation?: MeterOrientation;
  /** 填充色；默认 antd colorPrimary */
  fill?: string;
  /** 轨道底色；不传则不画轨道 */
  track?: string;
  /** 圆角（px），默认 6 */
  radius?: number;
  /** 实时读数时加 120ms 的尺寸过渡 */
  live?: boolean;
  /** 横向轨道的峰值参考线位置（0–100） */
  marker?: number | null;
  /** 峰值参考线颜色，默认 antd colorTextSecondary */
  markerColor?: string;
};

function transitionOf(live: boolean, vertical: boolean): string | undefined {
  if (!live) return undefined;
  return vertical ? 'height 120ms linear' : 'width 120ms linear';
}

/**
 * 可访问的读数条/柱：视觉轨用 aria-hidden，语义交给原生 <meter>（role=meter）。
 * 只负责填充与轨道，刻度与数值文本由调用方布局。
 */
export function Meter({
  value,
  label,
  valueText,
  orientation = 'horizontal',
  fill,
  track,
  radius = 6,
  live = false,
  marker = null,
  markerColor,
  className,
  style,
  ...props
}: Readonly<MeterProps>): ReactNode {
  const { token } = theme.useToken();
  const vertical = orientation === 'vertical';
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  const transition = transitionOf(live, vertical);
  const position = marker === null ? null : Math.max(0, Math.min(100, marker));
  const readableValue =
    valueText ?? (value === null ? '暂无读数' : Math.round(pct) + '%');
  return (
    <>
      <div
        {...props}
        aria-hidden="true"
        data-slot="meter-visual"
        data-orientation={orientation}
        className={cn(
          'relative w-full overflow-hidden',
          vertical ? 'flex items-end' : 'block',
          className,
        )}
        style={{ background: track, borderRadius: radius, ...style }}
      >
        <div
          data-slot="meter-fill"
          style={{
            width: vertical ? '100%' : pct + '%',
            height: vertical ? pct + '%' : '100%',
            background: fill ?? token.colorPrimary,
            borderRadius: vertical ? undefined : radius,
            transition,
          }}
        />
        {position === null ? null : (
          <div
            data-slot="meter-marker"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 'calc(' + position + '% - 1px)',
              width: 2,
              background: markerColor ?? token.colorTextSecondary,
            }}
          />
        )}
      </div>
      <meter
        data-slot="meter"
        data-orientation={orientation}
        className="sr-only"
        min={0}
        max={100}
        value={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={readableValue}
        aria-label={label}
      />
    </>
  );
}
