import type { ChartPlotInsets } from '@/components/charts/ChartTooltip';
import { ROUGH_AXIS_STYLE, ROUGH_STYLE } from '@/components/charts/rough';
import {
  PITCH_CHART_MAX_HZ,
  PITCH_CHART_MIN_HZ,
  PITCH_HISTORY_POINTS,
  PITCH_ZONES,
  pitchSegments,
  type PitchSample,
} from '@/lib/realtime-analysis';
import {
  buildG2Theme,
  FONT_MONO,
  PITCH_PALETTE,
  type ColorMode,
  type G2Palette,
} from '@/theme';
import type { G2Spec } from '@antv/g2';

export interface PitchChartToken extends G2Palette {
  fontSize: number;
  fontSizeSM: number;
  colorFillQuaternary: string;
}

export interface PitchLinePoint {
  readonly index: number;
  readonly hz: number;
  readonly segment: number;
}

export interface PitchMarker {
  readonly index: number;
  readonly hz: number;
}

export interface PitchZoneDatum {
  readonly x: number;
  readonly x1: number;
  readonly y: number;
  readonly y1: number;
  readonly fill: string;
}

export interface PitchZoneLabel {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

export const PITCH_EMPTY_TEXT = '等待音频输入…';

const CHART_WIDTH = 960;
const CHART_HEIGHT = 360;
const PLOT_LEFT = 58;
const PLOT_RIGHT = CHART_WIDTH - 8;
const PLOT_TOP = 10;
const PLOT_BOTTOM = CHART_HEIGHT - 10;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const TRACE_RIGHT = CHART_WIDTH - 64;
const TRACE_WIDTH = TRACE_RIGHT - PLOT_LEFT;
export const PITCH_PLOT_INSETS: ChartPlotInsets = {
  left: PLOT_LEFT,
  right: CHART_WIDTH - PLOT_RIGHT,
  top: PLOT_TOP,
  bottom: CHART_HEIGHT - PLOT_BOTTOM,
};
/** 轨迹只占坐标区前 838/894，给右侧音区标签留出空间（与旧 SVG 版一致） */
export const PITCH_TRACE_RATIO = TRACE_WIDTH / PLOT_WIDTH;
const HZ_SPAN = PITCH_CHART_MAX_HZ - PITCH_CHART_MIN_HZ;
const ZONE_LABEL_INSET_HZ = (4 / PLOT_HEIGHT) * HZ_SPAN;
const MARKER_STRIDE = 3;
const PITCH_TICKS = Array.from(
  { length: HZ_SPAN / 50 + 1 },
  (_, index) => PITCH_CHART_MIN_HZ + index * 50,
);

export function pitchLevel(hz: number): number {
  return Math.min(PITCH_CHART_MAX_HZ, Math.max(PITCH_CHART_MIN_HZ, hz));
}

function markerSamples(segment: readonly PitchSample[]): PitchSample[] {
  const last = segment.length - 1;
  return segment.filter(
    (_, index) => index === 0 || index === last || index % MARKER_STRIDE === 0,
  );
}

export function buildPitchSpec(
  history: readonly (number | null)[],
  mode: ColorMode,
  token: PitchChartToken,
  points: number = PITCH_HISTORY_POINTS,
): G2Spec {
  const palette = PITCH_PALETTE[mode];
  const lastIndex = points - 1;
  const zoneLabelX = ((PLOT_RIGHT - 10 - PLOT_LEFT) / PLOT_WIDTH) * lastIndex;
  const segments = pitchSegments(history.slice(-points));
  const lineData: PitchLinePoint[] = [];
  const markerData: PitchMarker[] = [];
  segments.forEach((segment, segmentIndex) => {
    if (segment.length > 1) {
      for (const sample of segment) {
        lineData.push({
          index: sample.index,
          hz: pitchLevel(sample.hz),
          segment: segmentIndex,
        });
      }
    }
    for (const sample of markerSamples(segment)) {
      markerData.push({ index: sample.index, hz: pitchLevel(sample.hz) });
    }
  });
  const zones: PitchZoneDatum[] = PITCH_ZONES.map((zone) => ({
    x: 0,
    x1: lastIndex,
    y: zone.minHz,
    y1: zone.maxHz,
    fill: palette[zone.key],
  }));
  const zoneLabels: PitchZoneLabel[] = PITCH_ZONES.map((zone) => ({
    x: zoneLabelX,
    y: zone.maxHz - ZONE_LABEL_INSET_HZ,
    text: zone.label,
  }));
  const emptyText =
    segments.length === 0
      ? [
          {
            x: lastIndex / 2,
            y: (PITCH_CHART_MIN_HZ + PITCH_CHART_MAX_HZ) / 2,
            text: PITCH_EMPTY_TEXT,
          },
        ]
      : [];
  const traceXScale = {
    type: 'linear' as const,
    domain: [0, lastIndex],
    range: [0, PITCH_TRACE_RATIO],
    independent: true,
    nice: false,
  };
  return {
    type: 'view',
    theme: buildG2Theme(mode, token),
    margin: 0,
    paddingTop: PLOT_TOP,
    paddingRight: CHART_WIDTH - PLOT_RIGHT,
    paddingBottom: CHART_HEIGHT - PLOT_BOTTOM,
    paddingLeft: PLOT_LEFT,
    style: {
      mainFill: token.colorFillQuaternary,
    },
    legend: false,
    tooltip: false,
    interaction: { tooltip: false },
    axis: {
      x: false,
      y: {
        tickMethod: () => PITCH_TICKS,
        labelFormatter: (value: number) => value + ' Hz',
        title: false,
        labelFill: token.colorTextSecondary,
        labelFontFamily: FONT_MONO,
        labelFontSize: token.fontSizeSM,
        labelSpacing: 8,
        grid: false,
        line: false,
        tick: false,
      },
    },
    scale: {
      x: { type: 'linear', domain: [0, lastIndex], nice: false },
      y: {
        type: 'linear',
        domain: [PITCH_CHART_MIN_HZ, PITCH_CHART_MAX_HZ],
        nice: false,
      },
    },
    children: [
      {
        type: 'rect',
        animate: false,
        data: zones,
        encode: { x: 'x', x1: 'x1', y: 'y', y1: 'y1' },
        style: {
          fill: (d: PitchZoneDatum) => d.fill,
          stroke: 'none',
          ...ROUGH_STYLE,
        },
      },
      {
        type: 'lineY',
        animate: false,
        data: PITCH_TICKS.map((tick) => ({ tick })),
        encode: { y: 'tick' },
        style: {
          stroke: palette.grid,
          strokeOpacity: 0.55,
          lineWidth: 1,
          ...ROUGH_AXIS_STYLE,
        },
      },
      {
        type: 'text',
        animate: false,
        data: zoneLabels,
        encode: { x: 'x', y: 'y', text: 'text' },
        style: {
          fill: token.colorText,
          fontSize: token.fontSize,
          fontFamily: token.fontFamily,
          fontWeight: 600,
          textAlign: 'right',
          textBaseline: 'top',
        },
      },
      {
        type: 'line',
        animate: false,
        data: lineData,
        encode: { x: 'index', y: 'hz', series: 'segment' },
        scale: { x: traceXScale },
        style: {
          stroke: palette.line,
          lineWidth: 3,
          lineCap: 'round',
          lineJoin: 'round',
          ...ROUGH_STYLE,
          roughness: 2.1,
          bowing: 2.4,
        },
      },
      {
        type: 'point',
        animate: false,
        data: markerData,
        encode: {
          x: 'index',
          y: 'hz',
          size: { type: 'constant', value: 5 },
          shape: { type: 'constant', value: 'point' },
        },
        scale: { x: traceXScale },
        style: {
          fill: palette.point,
          stroke: palette.point,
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
        encode: { x: 'x', y: 'y', text: 'text' },
        style: {
          fill: token.colorTextSecondary,
          fontSize: token.fontSize,
          fontFamily: token.fontFamily,
          textAlign: 'center',
          textBaseline: 'middle',
        },
      },
    ],
  };
}
