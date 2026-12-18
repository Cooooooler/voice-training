import { cn } from '@/lib/cn';
import { DIMS } from '@vt/core';
import type { Scores } from '@vt/shared';
import { Progress, Typography } from 'antd';
import type { ComponentProps, ReactNode } from 'react';
import { catColor, HEAT, type ColorMode } from '../theme';

export interface DimBarsProps {
  scores: Partial<Scores>;
  prev: Partial<Scores> | null;
  mode: ColorMode;
}

function num(v: number | undefined): number | null {
  return typeof v === 'number' ? v : null;
}

function deltaText(delta: number | null): string {
  if (delta === null) return '';
  if (delta > 0) return ' ↑' + delta;
  if (delta < 0) return ' ↓' + Math.abs(delta);
  return '';
}

export type DimBarRowProps = Omit<ComponentProps<'div'>, 'children'> & {
  label: string;
  value: number;
  delta: number | null;
  color: string;
  track: string;
};

/** 单维度行：标签、带可访问名称的进度条与数值/差值 */
export function DimBarRow({
  label,
  value,
  delta,
  color,
  track,
  className,
  ...props
}: Readonly<DimBarRowProps>): ReactNode {
  return (
    <div {...props} className={cn('flex items-center gap-[10px]', className)}>
      <Typography.Text style={{ width: 76, flex: '0 0 auto' }}>
        {label}
      </Typography.Text>
      <div className="min-w-0 flex-1">
        <Progress
          percent={value}
          showInfo={false}
          size={['100%', 8]}
          strokeLinecap="round"
          strokeColor={color}
          railColor={track}
          aria-label={label}
        />
      </div>
      <Typography.Text
        type="secondary"
        style={{
          width: 62,
          flex: '0 0 auto',
          textAlign: 'right',
          fontSize: 12,
        }}
      >
        {value}
        {deltaText(delta)}
      </Typography.Text>
    </div>
  );
}

export default function DimBars({
  scores,
  prev,
  mode,
}: Readonly<DimBarsProps>): ReactNode {
  return (
    <div className="flex flex-col gap-[10px]">
      {DIMS.map((d) => {
        const cur = num(scores[d.key]) ?? 0;
        const before = prev ? num(prev[d.key]) : null;
        const delta = before === null ? null : Math.round(cur - before);
        return (
          <DimBarRow
            key={d.key}
            label={d.label}
            value={cur}
            delta={delta}
            color={catColor(d.cat, mode)}
            track={HEAT[mode].track}
          />
        );
      })}
    </div>
  );
}
