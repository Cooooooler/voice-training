import { DIMS } from '@vt/core';
import type { Scores } from '@vt/shared';
import { Progress, Typography } from 'antd';
import type { ReactNode } from 'react';
import { catColor, HEAT, type ColorMode } from '../theme';

function num(v: number | undefined): number | null {
  return typeof v === 'number' ? v : null;
}

function deltaText(delta: number | null): string {
  if (delta === null) return '';
  if (delta > 0) return ' ↑' + delta;
  if (delta < 0) return ' ↓' + Math.abs(delta);
  return '';
}

export default function DimBars({
  scores,
  prev,
  mode,
}: Readonly<{
  scores: Partial<Scores>;
  prev: Partial<Scores> | null;
  mode: ColorMode;
}>): ReactNode {
  return (
    <div className="flex flex-col gap-[10px]">
      {DIMS.map((d) => {
        const cur = num(scores[d.key]) ?? 0;
        const before = prev ? num(prev[d.key]) : null;
        const delta = before === null ? null : Math.round(cur - before);
        return (
          <div key={d.key} className="flex items-center gap-[10px]">
            <Typography.Text style={{ width: 76, flex: '0 0 auto' }}>
              {d.label}
            </Typography.Text>
            <div className="min-w-0 flex-1">
              <Progress
                percent={cur}
                showInfo={false}
                size={['100%', 8]}
                strokeLinecap="round"
                strokeColor={catColor(d.cat, mode)}
                railColor={HEAT[mode].track}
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
              {cur}
              {deltaText(delta)}
            </Typography.Text>
          </div>
        );
      })}
    </div>
  );
}
