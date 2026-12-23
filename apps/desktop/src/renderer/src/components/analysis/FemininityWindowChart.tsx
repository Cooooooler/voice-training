import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { G2Chart } from '@/components/charts/G2Chart';
import { ROUGH_STYLE } from '@/components/charts/rough';
import { SketchLayer } from '@/components/ui/sketch';
import {
  buildG2Theme,
  FONT_MONO,
  useTheme,
  type ColorMode,
  type ThemeTokens,
} from '@/theme';
import type { G2Spec } from '@antv/g2';
import type { FemininityAnalysisResult } from '@vt/core';
import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from 'react';

type VfpWindow = FemininityAnalysisResult['vfp']['windows'][number];

export interface FemininityWindowChartProps {
  readonly windows: readonly VfpWindow[];
}

const CHART_HEIGHT = 240;
const Y_TICKS = [0, 20, 40, 60, 80, 100];
/** 与 G2 主题默认 margin、spec 的 padding 及 band 比例尺参数保持一致 */
const PLOT_INSET = 16 + 16;
const BAND_PADDING_INNER = 0.28;
const BAND_PADDING_OUTER = 0.1;
const BAND_ALIGN = 0.5;

interface WindowHover {
  readonly x: number;
  readonly y: number;
  readonly index: number;
}

/**
 * 按 G2 band 比例尺的几何反查指针命中的柱带：
 * 只命中真实窗口的柱子（柱间留白、坐标轴区域都不命中）。
 */
function hitWindowIndex(
  count: number,
  x: number,
  y: number,
  width: number,
  height: number,
): number {
  const plotWidth = width - PLOT_INSET * 2;
  const plotHeight = height - PLOT_INSET * 2;
  if (y < PLOT_INSET || y > PLOT_INSET + plotHeight) return -1;
  const step =
    plotWidth / (BAND_PADDING_OUTER * 2 + count - BAND_PADDING_INNER);
  const bandWidth = step * (1 - BAND_PADDING_INNER);
  const first =
    PLOT_INSET + (plotWidth - step * (count - BAND_PADDING_INNER)) * BAND_ALIGN;
  for (let index = 0; index < count; index += 1) {
    const left = first + index * step;
    if (x >= left && x <= left + bandWidth) return index;
  }
  return -1;
}

interface WindowDatum {
  readonly label: string;
  readonly score: number;
}

function windowRows(windows: readonly VfpWindow[]): WindowDatum[] {
  return windows.map((window) => ({
    label: window.startSec.toFixed(2) + '–' + window.endSec.toFixed(2) + ' s',
    score: window.score,
  }));
}

function buildWindowSpec(
  rows: readonly WindowDatum[],
  mode: ColorMode,
  token: ThemeTokens,
): G2Spec {
  const primary = token.colorPrimary;
  return {
    type: 'view',
    theme: buildG2Theme(mode, token),
    animate: false,
    padding: 16,
    legend: false,
    tooltip: false,
    interaction: { tooltip: false },
    axis: {
      x: {
        title: false,
        tick: false,
        line: false,
        grid: false,
        labelFill: token.colorTextTertiary,
        labelFontSize: token.fontSizeSM,
        labelFontFamily: FONT_MONO,
        labelSpacing: 6,
      },
      y: {
        title: false,
        tick: false,
        line: false,
        grid: true,
        gridStroke: token.colorBorderSecondary,
        gridStrokeOpacity: 1,
        gridLineWidth: 0.75,
        gridLineDash: [],
        labelFill: token.colorTextTertiary,
        labelFontSize: token.fontSizeSM,
        labelFontFamily: FONT_MONO,
        labelFormatter: (value: number) => String(value),
      },
    },
    scale: {
      x: {
        type: 'band',
        paddingInner: BAND_PADDING_INNER,
        paddingOuter: BAND_PADDING_OUTER,
      },
      y: {
        type: 'linear',
        domain: [0, 100],
        nice: false,
        tickMethod: () => Y_TICKS,
      },
    },
    children: [
      {
        type: 'interval',
        data: rows,
        animate: false,
        encode: { x: 'label', y: 'score' },
        scale: { y: { domain: [0, 100], nice: false } },
        style: {
          fill: primary,
          stroke: primary,
          lineWidth: 1.2,
          ...ROUGH_STYLE,
        },
      },
    ],
  };
}

export function FemininityWindowChart({
  windows,
}: Readonly<FemininityWindowChartProps>): ReactNode {
  const { resolvedTheme: mode, tokens: token } = useTheme();
  const rows = useMemo(() => windowRows(windows), [windows]);
  const spec = useMemo(
    () => buildWindowSpec(rows, mode, token),
    [rows, mode, token],
  );
  const [hover, setHover] = useState<WindowHover | null>(null);
  useEffect(() => {
    const hide = (): void => setHover(null);
    window.addEventListener('blur', hide);
    return () => window.removeEventListener('blur', hide);
  }, []);
  if (windows.length === 0) return null;
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const index = hitWindowIndex(windows.length, x, y, rect.width, rect.height);
    if (index < 0) {
      setHover(null);
      return;
    }
    setHover({ x, y, index });
  };
  const hideTooltip = (): void => setHover(null);
  const hovered =
    hover && hover.index < windows.length ? rows[hover.index] : undefined;
  return (
    <div className="vt-sketch-host vt-sketch-ink-border relative rounded-lg p-2">
      <SketchLayer shape="rect" radius={8} roughness={1.1} inset={1.5} />
      <div
        className="relative"
        onPointerMove={onPointerMove}
        onPointerLeave={hideTooltip}
        onPointerCancel={hideTooltip}
        onMouseLeave={hideTooltip}
      >
        <G2Chart
          spec={spec}
          ariaLabel="逐窗音色分柱图"
          height={CHART_HEIGHT}
          className="relative w-full"
        />
        {hover && hovered ? (
          <ChartTooltip
            x={hover.x}
            y={hover.y}
            title={hovered.label}
            rows={[{ label: '音色分', value: hovered.score.toFixed(1) }]}
          />
        ) : null}
      </div>
    </div>
  );
}
