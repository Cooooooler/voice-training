import { G2Chart } from '@/components/charts/G2Chart';
import { ROUGH_STYLE } from '@/components/charts/rough';
import { SketchLayer } from '@/components/ui/sketch';
import {
  buildG2Theme,
  catColor,
  TOKENS,
  useTheme,
  type ColorMode,
  type ThemeTokens,
} from '@/theme';
import type { G2Spec, Mark } from '@antv/g2';
import { DIMS } from '@vt/core/curriculum';
import type { CatKey, Scores } from '@vt/shared';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export interface RadarScoresProps {
  scores: Partial<Scores>;
  prev: Partial<Scores> | null;
  mode: ColorMode;
}

const RADAR_HEIGHT = 260;
const CURRENT = 'current';
const PREV = 'prev';

/** 缺失、非数字与越界都收敛到 0-100 */
export function clampScore(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function roundScore(value: number): number {
  return Math.round(value * 10) / 10;
}

function summaryText(scores: number[], prev: number[] | null): string {
  const describe = (values: number[]): string =>
    values.map((v, i) => `${DIMS[i].label} ${roundScore(v)}`).join('、');
  if (!prev) return `五维能力雷达图：${describe(scores)}`;
  return `五维能力雷达图：${describe(scores)}；上次：${describe(prev)}`;
}

interface RadarDatum {
  dim: string;
  series: string;
  value: number;
  cat: CatKey;
}

function radarRows(values: number[], series: string): RadarDatum[] {
  return DIMS.map((d, i) => ({
    dim: d.label,
    series,
    value: values[i],
    cat: d.cat,
  }));
}

/**
 * G2 v5 spec：polar 坐标（5 个角度轴） + 可选的上次虚线系列。
 * area / line 用 theme token 取色，point 按维度取 catColor；
 * 所有几何标记都带 ROUGH_STYLE（固定 seed），rough.js 插件逐标记重绘笔触。
 */
export function buildRadarSpec(
  scores: number[],
  prev: number[] | null,
  mode: ColorMode,
  palette: ThemeTokens,
): G2Spec {
  const primary = palette.colorPrimary;
  const before = prev ? radarRows(prev, PREV) : [];
  const current = radarRows(scores, CURRENT);
  const currentStyle = {
    fill: primary,
    stroke: primary,
    lineWidth: 2,
    ...ROUGH_STYLE,
  };
  const children: Mark[] = [
    {
      type: 'area',
      data: current,
      animate: false,
      encode: { x: 'dim', y: 'value' },
      style: { ...currentStyle, fillOpacity: 0.18, strokeOpacity: 0 },
    },
    ...(prev
      ? [
          {
            type: 'line',
            data: before,
            animate: false,
            encode: { x: 'dim', y: 'value' },
            style: {
              stroke: palette.colorTextTertiary,
              lineWidth: 1.5,
              lineDash: [4, 4],
              ...ROUGH_STYLE,
            },
          },
        ]
      : []),
    {
      type: 'line',
      data: current,
      animate: false,
      encode: { x: 'dim', y: 'value' },
      style: currentStyle,
    },
    {
      type: 'point',
      data: current,
      animate: false,
      encode: { x: 'dim', y: 'value' },
      style: {
        r: 3.5,
        fill: (d: RadarDatum) => catColor(d.cat, mode),
        stroke: palette.colorBgContainer,
        lineWidth: 1.5,
        ...ROUGH_STYLE,
      },
    },
  ];
  return {
    type: 'view',
    theme: buildG2Theme(mode, palette),
    coordinate: { type: 'polar' },
    padding: 20,
    scale: {
      x: {
        type: 'point',
        domain: DIMS.map((d) => d.label),
        padding: 0.5,
        align: 0,
      },
      y: { domainMin: 0, domainMax: 100, tickCount: 5, nice: false },
    },
    axis: {
      x: {
        title: false,
        line: false,
        tick: false,
        grid: true,
        gridStroke: palette.colorBorderSecondary,
        gridStrokeOpacity: 1,
        gridLineWidth: 0.75,
        gridLineDash: [],
        labelFill: palette.colorTextTertiary,
        labelFontSize: 11,
        labelFontFamily: palette.fontFamily,
        labelAlign: 'horizontal',
        labelSpacing: 8,
      },
      y: {
        title: false,
        label: false,
        tick: false,
        line: false,
        grid: true,
        gridType: 'surround',
        gridConnect: 'line',
        gridFilter: (d: { value: number }) => d.value > 0,
        gridStroke: palette.colorBorderSecondary,
        gridStrokeOpacity: 1,
        gridLineWidth: 0.75,
        gridLineDash: [],
      },
    },
    legend: false,
    // G2 自带 tooltip 字段名会泄漏且挂载/隐藏不受控，改由组件自绘 DOM tooltip
    tooltip: false,
    interaction: { tooltip: false },
    children,
  };
}

interface HoverState {
  index: number;
  x: number;
  y: number;
}

/** 指针相对图表中心的角度 → 最近的维度下标（五维均布，首个在正上方） */
function nearestDimIndex(
  clientX: number,
  clientY: number,
  rect: DOMRect,
): number {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const angle = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  const step = 360 / DIMS.length;
  let rel = (angle + 90) % 360;
  if (rel < 0) rel += 360;
  return Math.round(rel / step) % DIMS.length;
}

export default function RadarScores({
  scores,
  prev,
  mode,
}: Readonly<RadarScoresProps>): ReactNode {
  const { tokens } = useTheme();
  const current = DIMS.map((d) => clampScore(scores[d.key]));
  const before = prev ? DIMS.map((d) => clampScore(prev[d.key])) : null;
  const palette = useMemo<ThemeTokens>(
    () => ({ ...TOKENS[mode], fontFamily: tokens.fontFamily }),
    [mode, tokens.fontFamily],
  );
  // 依赖收敛为值键：否则每次渲染的新数组会让 spec 重建，悬停 tooltip 的 setState 会反复重建 G2 实例
  const currentKey = current.join(',');
  const beforeKey = before ? before.join(',') : '';
  const spec = useMemo(
    () =>
      buildRadarSpec(
        currentKey.split(',').map(Number),
        beforeKey ? beforeKey.split(',').map(Number) : null,
        mode,
        palette,
      ),
    [currentKey, beforeKey, mode, palette],
  );
  const label = summaryText(current, before);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<HoverState | null>(null);

  useEffect(() => {
    const hide = (): void => setHover(null);
    window.addEventListener('blur', hide);
    return () => window.removeEventListener('blur', hide);
  }, []);

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const host = hostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    setHover({
      index: nearestDimIndex(event.clientX, event.clientY, rect),
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };
  const hideTooltip = (): void => setHover(null);
  const hovered = hover ? DIMS[hover.index] : null;

  return (
    <div
      data-slot="radar-scores"
      className="flex w-full flex-col items-center gap-2"
    >
      <div
        ref={hostRef}
        className="relative w-full max-w-[320px]"
        onPointerMove={onPointerMove}
        onPointerLeave={hideTooltip}
        onPointerCancel={hideTooltip}
        onMouseLeave={hideTooltip}
      >
        <G2Chart
          spec={spec}
          ariaLabel={label}
          height={RADAR_HEIGHT}
          className="w-full"
        />
        {hover && hovered ? (
          <div
            role="tooltip"
            data-slot="radar-tooltip"
            className="vt-sketch-host vt-sketch-ink-border vt-sketch-tooltip pointer-events-none absolute z-10 min-w-[104px] rounded-lg px-2.5 py-1.5 text-[calc(12px*var(--vt-font-scale,1))] whitespace-nowrap text-popover-foreground"
            style={{
              left: hover.x,
              top: hover.y,
              transform:
                hover.y < 64
                  ? 'translate(-50%, 12px)'
                  : 'translate(-50%, calc(-100% - 12px))',
            }}
          >
            <SketchLayer
              shape="rect"
              radius={8}
              roughness={1}
              inset={1.5}
              wash
            />
            <div className="mb-0.5 font-medium">{hovered.label}</div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">本次</span>
              <span className="vt-num">{roundScore(current[hover.index])}</span>
            </div>
            {before ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">上次</span>
                <span className="vt-num">
                  {roundScore(before[hover.index])}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        data-slot="radar-legend"
        className="flex items-center justify-center gap-4 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground"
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
