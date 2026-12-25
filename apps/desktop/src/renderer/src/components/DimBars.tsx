import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/cn';
import { catColor, HEAT, type ColorMode } from '@/theme';
import { DIMS } from '@vt/core/curriculum';
import type { Scores } from '@vt/shared';
import type { ComponentProps, ReactNode } from 'react';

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
      <span className="w-[76px] flex-none text-[calc(13px*var(--vt-font-scale,1))] text-foreground">
        {label}
      </span>
      <div className="min-w-0 flex-1">
        <Progress
          value={value}
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2"
          style={{ background: track }}
          indicatorStyle={{ background: color }}
        />
      </div>
      <span className="vt-num w-[62px] flex-none text-right text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
        {value}
        {deltaText(delta)}
      </span>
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
