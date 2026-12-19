import { catColor, type ColorMode } from '@/theme';
import { DIMS } from '@vt/core';
import type { Scores } from '@vt/shared';
import type { ReactNode } from 'react';

export interface RadarScoresProps {
  scores: Partial<Scores>;
  prev: Partial<Scores> | null;
  mode: ColorMode;
}

const WIDTH = 320;
const HEIGHT = 240;
const CX = 160;
const CY = 122;
const R = 80;
const RINGS = [25, 50, 75, 100];

function angleOf(index: number): number {
  return ((-90 + index * 72) * Math.PI) / 180;
}

/** 缺失、非数字与越界都收敛到 0-100 */
export function clampScore(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function roundScore(value: number): number {
  return Math.round(value * 10) / 10;
}

function pointAt(index: number, radius: number): [number, number] {
  const angle = angleOf(index);
  return [CX + Math.cos(angle) * radius, CY + Math.sin(angle) * radius];
}

function polygonPoints(values: number[]): string {
  return values
    .map((v, i) => pointAt(i, (R * v) / 100))
    .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(' ');
}

function labelPlacement(index: number): {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
} {
  const angle = angleOf(index);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const x = CX + cos * (R + 14);
  const y = CY + sin * (R + 14);
  let anchor: 'start' | 'middle' | 'end' = 'middle';
  if (cos > 0.2) anchor = 'start';
  else if (cos < -0.2) anchor = 'end';
  let shiftY = 4;
  if (sin > 0.5) shiftY = 6;
  else if (sin < -0.5) shiftY = -2;
  return { x, y: y + shiftY, anchor };
}

function summaryText(scores: number[], prev: number[] | null): string {
  const describe = (values: number[]): string =>
    values.map((v, i) => `${DIMS[i].label} ${roundScore(v)}`).join('、');
  if (!prev) return `五维能力雷达图：${describe(scores)}`;
  return `五维能力雷达图：${describe(scores)}；上次：${describe(prev)}`;
}

/** 五维能力雷达：五边形网格 + 当前分数轮廓 + 可选的上次虚线轮廓 */
export default function RadarScores({
  scores,
  prev,
  mode,
}: Readonly<RadarScoresProps>): ReactNode {
  const current = DIMS.map((d) => clampScore(scores[d.key]));
  const before = prev ? DIMS.map((d) => clampScore(prev[d.key])) : null;

  return (
    <div
      data-slot="radar-scores"
      className="flex w-full flex-col items-center gap-2"
    >
      <svg
        role="img"
        aria-label={summaryText(current, before)}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full max-w-[320px]"
      >
        {RINGS.map((ring) => (
          <polygon
            key={ring}
            data-slot="radar-ring"
            points={polygonPoints(DIMS.map(() => ring))}
            fill="none"
            stroke="var(--border)"
            strokeWidth={ring === 100 ? 1 : 0.75}
          />
        ))}
        {DIMS.map((d, i) => {
          const [x, y] = pointAt(i, R);
          return (
            <line
              key={d.key}
              data-slot="radar-axis"
              x1={CX}
              y1={CY}
              x2={x}
              y2={y}
              stroke="var(--border)"
              strokeWidth={0.75}
            />
          );
        })}
        {before ? (
          <polygon
            data-slot="radar-prev"
            points={polygonPoints(before)}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            strokeLinejoin="round"
          />
        ) : null}
        <polygon
          data-slot="radar-current"
          points={polygonPoints(current)}
          fill="var(--primary)"
          fillOpacity={0.18}
          stroke="var(--primary)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {DIMS.map((d, i) => {
          const [x, y] = pointAt(i, (R * current[i]) / 100);
          return (
            <circle
              key={d.key}
              data-slot="radar-point"
              cx={x}
              cy={y}
              r={3.5}
              fill={catColor(d.cat, mode)}
              stroke="var(--card)"
              strokeWidth={1.5}
            />
          );
        })}
        {DIMS.map((d, i) => {
          const { x, y, anchor } = labelPlacement(i);
          return (
            <text
              key={d.key}
              data-slot="radar-label"
              x={x}
              y={y}
              textAnchor={anchor}
              dominantBaseline="middle"
              className="fill-muted-foreground text-[12px]"
            >
              {d.label}
            </text>
          );
        })}
      </svg>
      <div
        data-slot="radar-legend"
        className="flex items-center justify-center gap-4 text-[12px] text-muted-foreground"
      >
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-0.5 w-4 rounded-full bg-primary"
          />
          {'本次'}
        </span>
        {before ? (
          <span
            data-slot="radar-legend-prev"
            className="flex items-center gap-1.5"
          >
            <span
              aria-hidden="true"
              className="inline-block w-4 border-t border-dashed border-muted-foreground"
            />
            {'上次'}
          </span>
        ) : null}
      </div>
    </div>
  );
}
