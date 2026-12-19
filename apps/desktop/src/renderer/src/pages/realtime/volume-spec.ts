import type { ChartPlotInsets } from '@/components/charts/ChartTooltip';
import { ROUGH_STYLE } from '@/components/charts/rough';
import {
  VOLUME_CHART_MAX_DB,
  VOLUME_CHART_MIN_DB,
  VOLUME_HISTORY_POINTS,
  volumeLevelDb,
  volumeSegments,
} from '@/lib/realtime-analysis';
import {
  buildG2Theme,
  FONT_MONO,
  VOLUME_PALETTE,
  type ColorMode,
  type G2Palette,
  type ThemeTokens,
} from '@/theme';
import type { G2Spec } from '@antv/g2';

export interface VolumeChartToken extends G2Palette {
  fontSize: number;
  fontSizeSM: number;
  borderRadiusLG: number;
}

export interface VolumeLinePoint {
  readonly index: number;
  readonly level: number;
  readonly segment: number;
}

export interface VolumePoint {
  readonly index: number;
  readonly level: number;
}

export const VOLUME_EMPTY_TEXT = '等待音频输入…';

export const VOLUME_PLOT_INSETS = {
  left: 78,
  right: 8,
  top: 22,
  bottom: 18,
} as const satisfies ChartPlotInsets;

const VOLUME_LEVEL_TICKS = Array.from(
  { length: 10 },
  (_, index) => VOLUME_CHART_MIN_DB + index * 10,
);
const EMPTY_INDEX = (VOLUME_HISTORY_POINTS - 1) / 2;
const EMPTY_LEVEL = (VOLUME_CHART_MIN_DB + VOLUME_CHART_MAX_DB) / 2;

export function buildVolumeSpec(
  history: readonly (number | null)[],
  mode: ColorMode,
  token: ThemeTokens | VolumeChartToken,
): G2Spec {
  const palette = VOLUME_PALETTE[mode];
  const segments = volumeSegments(history.slice(-VOLUME_HISTORY_POINTS));
  const lineData: VolumeLinePoint[] = [];
  const pointData: VolumePoint[] = [];
  segments.forEach((segment, segmentIndex) => {
    if (segment.length === 1) {
      const sample = segment[0];
      pointData.push({
        index: sample.index,
        level: volumeLevelDb(sample.db),
      });
      return;
    }
    for (const sample of segment) {
      lineData.push({
        index: sample.index,
        level: volumeLevelDb(sample.db),
        segment: segmentIndex,
      });
    }
  });
  const emptyText =
    segments.length === 0
      ? [
          {
            index: EMPTY_INDEX,
            level: EMPTY_LEVEL,
            text: VOLUME_EMPTY_TEXT,
          },
        ]
      : [];
  return {
    type: 'view',
    theme: buildG2Theme(mode, token),
    margin: 0,
    paddingTop: VOLUME_PLOT_INSETS.top,
    paddingRight: VOLUME_PLOT_INSETS.right,
    paddingBottom: VOLUME_PLOT_INSETS.bottom,
    paddingLeft: VOLUME_PLOT_INSETS.left,
    style: {
      viewFill: palette.plot,
      viewRadius: token.borderRadiusLG,
    },
    legend: false,
    tooltip: false,
    interaction: { tooltip: false },
    axis: {
      x: false,
      y: {
        tickMethod: () => VOLUME_LEVEL_TICKS,
        labelFormatter: (value: number) => value + ' dB',
        title: false,
        labelFill: token.colorText,
        labelFontFamily: FONT_MONO,
        labelFontSize: token.fontSizeSM,
        labelSpacing: 12,
        grid: true,
        gridStroke: palette.grid,
        gridStrokeOpacity: 1,
        gridLineWidth: 1,
        gridLineDash: [],
        line: false,
        tick: false,
      },
    },
    scale: {
      x: {
        type: 'linear',
        domain: [0, VOLUME_HISTORY_POINTS - 1],
        nice: false,
      },
      y: {
        type: 'linear',
        domain: [VOLUME_CHART_MIN_DB, VOLUME_CHART_MAX_DB],
        nice: false,
      },
    },
    children: [
      {
        type: 'line',
        animate: false,
        data: lineData,
        encode: { x: 'index', y: 'level', series: 'segment' },
        style: {
          stroke: palette.line,
          lineWidth: 4,
          lineCap: 'round',
          lineJoin: 'round',
          ...ROUGH_STYLE,
          // 实时音量曲线是画面主角：比全局 ROUGH_STYLE 再大胆一点（seed 不变，不逐帧抖动）
          roughness: 2.1,
          bowing: 2.4,
          hachureGap: 3,
          fillWeight: 1.8,
        },
      },
      {
        type: 'point',
        animate: false,
        data: pointData,
        encode: {
          x: 'index',
          y: 'level',
          size: { type: 'constant', value: 3.5 },
          shape: { type: 'constant', value: 'point' },
        },
        style: {
          fill: palette.line,
          stroke: palette.line,
          ...ROUGH_STYLE,
          roughness: 2.1,
          bowing: 2.4,
          fillStyle: 'solid',
        },
      },
      {
        type: 'text',
        animate: false,
        data: emptyText,
        encode: { x: 'index', y: 'level', text: 'text' },
        style: {
          fill: token.colorText,
          fontSize: token.fontSize,
          fontFamily: token.fontFamily,
          textAlign: 'center',
          textBaseline: 'middle',
        },
      },
    ],
  };
}
