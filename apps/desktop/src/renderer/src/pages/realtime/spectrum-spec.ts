import type { ChartPlotInsets } from '@/components/charts/ChartTooltip';
import { ROUGH_STYLE } from '@/components/charts/rough';
import {
  SPECTRUM_CHART_MAX_DB,
  SPECTRUM_CHART_MAX_HZ,
  SPECTRUM_FREQ_TICKS,
  SPECTRUM_LEVEL_TICKS,
  spectrumFrequencyRatio,
  spectrumMarker,
  type SpectrumCurves,
} from '@/lib/realtime-analysis';
import {
  buildG2Theme,
  FONT_MONO,
  SPECTRUM_PALETTE,
  type ColorMode,
  type G2Palette,
} from '@/theme';
import type { G2Spec } from '@antv/g2';

export interface SpectrumChartToken extends G2Palette {
  fontSize: number;
  fontSizeSM: number;
  borderRadiusLG: number;
}

export interface SpectrumLabelDatum {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

export interface SpectrumFreqLabel extends SpectrumLabelDatum {
  readonly align: 'left' | 'center' | 'right';
}

export const SPECTRUM_EMPTY_TEXT = '等待音频输入…';

const CHART_WIDTH = 960;
const CHART_HEIGHT = 420;
const PLOT_LEFT = 52;
const PLOT_RIGHT = CHART_WIDTH - 8;
const PLOT_TOP = 14;
const PLOT_BOTTOM = CHART_HEIGHT - 34;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
/** 绘图区相对图表容器的内边距，与下方 G2 padding 同源 */
export const SPECTRUM_PLOT_INSETS: ChartPlotInsets = {
  left: PLOT_LEFT,
  right: CHART_WIDTH - PLOT_RIGHT,
  top: PLOT_TOP,
  bottom: CHART_HEIGHT - PLOT_BOTTOM,
};
const FREQ_TICK_RATIOS = SPECTRUM_FREQ_TICKS.map(spectrumFrequencyRatio);
const LEVEL_TICK_RATIOS = SPECTRUM_LEVEL_TICKS.map(
  (level) => level / SPECTRUM_CHART_MAX_DB,
);
/** 横轴刻度文字的中线（旧 SVG 基线 410 上移半个字号） */
const FREQ_LABEL_CENTER_PX = CHART_HEIGHT - 10 - 4;
const FREQ_LABEL_Y = (PLOT_BOTTOM - FREQ_LABEL_CENTER_PX) / PLOT_HEIGHT;
const MARKER_LABEL_PADDING = 44;
const MARKER_LABEL_OFFSET = 18;

function formatFreqTick(hz: number): string {
  if (hz === 0) return '0';
  return hz >= 1000 ? hz / 1000 + 'k' : String(hz);
}

function freqTickAlign(tick: number): SpectrumFreqLabel['align'] {
  if (tick === 0) return 'left';
  if (tick === SPECTRUM_CHART_MAX_HZ) return 'right';
  return 'center';
}

function ratioX(px: number): number {
  return (px - PLOT_LEFT) / PLOT_WIDTH;
}

function ratioY(py: number): number {
  return (PLOT_BOTTOM - py) / PLOT_HEIGHT;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function buildSpectrumSpec(
  curves: SpectrumCurves,
  hz: number | null,
  mode: ColorMode,
  token: SpectrumChartToken,
): G2Spec {
  const palette = SPECTRUM_PALETTE[mode];
  const hasData = curves.current.length > 0;
  const marker = spectrumMarker(curves.envelope, hz);
  const markerData = marker === null ? [] : [marker];
  const markerLabel =
    marker !== null && hz !== null ? Math.round(hz) + ' Hz' : '';
  const markerLabelData: SpectrumLabelDatum[] = [];
  if (marker !== null && markerLabel !== '') {
    const markerPx = PLOT_LEFT + marker.x * PLOT_WIDTH;
    const markerPy = PLOT_BOTTOM - marker.y * PLOT_HEIGHT;
    const labelPx = clamp(
      markerPx,
      PLOT_LEFT + MARKER_LABEL_PADDING,
      PLOT_RIGHT - MARKER_LABEL_PADDING,
    );
    const baselinePy = Math.max(
      PLOT_TOP + token.fontSize + 2,
      markerPy - MARKER_LABEL_OFFSET,
    );
    markerLabelData.push({
      x: ratioX(labelPx),
      y: ratioY(baselinePy - token.fontSize / 2),
      text: markerLabel,
    });
  }
  const freqLabels: SpectrumFreqLabel[] = SPECTRUM_FREQ_TICKS.map((tick) => ({
    x: spectrumFrequencyRatio(tick),
    y: FREQ_LABEL_Y,
    text: formatFreqTick(tick),
    align: freqTickAlign(tick),
  }));
  const emptyText = hasData
    ? []
    : [{ x: 0.5, y: 0.5, text: SPECTRUM_EMPTY_TEXT }];
  return {
    type: 'view',
    theme: buildG2Theme(mode, token),
    margin: 0,
    paddingTop: PLOT_TOP,
    paddingRight: CHART_WIDTH - PLOT_RIGHT,
    paddingBottom: CHART_HEIGHT - PLOT_BOTTOM,
    paddingLeft: PLOT_LEFT,
    style: {
      viewFill: palette.plot,
      viewRadius: token.borderRadiusLG,
    },
    legend: false,
    tooltip: false,
    interaction: { tooltip: false },
    axis: {
      x: {
        tickMethod: () => FREQ_TICK_RATIOS,
        label: false,
        title: false,
        line: false,
        grid: false,
        tick: true,
        tickLength: 5,
        tickStroke: palette.grid,
        tickLineWidth: 1,
        tickOpacity: 1,
      },
      y: {
        tickMethod: () => LEVEL_TICK_RATIOS,
        labelFormatter: (value: number) =>
          String(Math.round(value * SPECTRUM_CHART_MAX_DB)),
        title: false,
        labelFill: token.colorText,
        labelFontFamily: FONT_MONO,
        labelFontSize: token.fontSizeSM,
        labelSpacing: 10,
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
      x: { type: 'linear', domain: [0, 1], nice: false },
      y: { type: 'linear', domain: [0, 1], nice: false },
    },
    children: [
      {
        type: 'area',
        animate: false,
        data: curves.envelope,
        encode: { x: 'x', y: 'y' },
        style: {
          fill: palette.area,
          fillOpacity: 0.9,
          stroke: 'none',
          ...ROUGH_STYLE,
        },
      },
      {
        type: 'line',
        animate: false,
        data: curves.envelope,
        encode: { x: 'x', y: 'y' },
        style: {
          stroke: palette.envelope,
          lineWidth: 3,
          lineCap: 'round',
          lineJoin: 'round',
          ...ROUGH_STYLE,
          roughness: 2.1,
          bowing: 2.4,
        },
      },
      {
        type: 'line',
        animate: false,
        data: curves.current,
        encode: { x: 'x', y: 'y' },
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
          x: 'x',
          y: 'y',
          size: { type: 'constant', value: 8 },
          shape: { type: 'constant', value: 'circle' },
        },
        style: {
          fill: palette.marker,
          stroke: palette.markerRing,
          lineWidth: 3,
          ...ROUGH_STYLE,
          fillStyle: 'solid',
          roughness: 1.5,
          bowing: 1.8,
        },
      },
      {
        type: 'text',
        animate: false,
        data: markerLabelData,
        encode: { x: 'x', y: 'y', text: 'text' },
        style: {
          fill: token.colorText,
          fontSize: token.fontSize,
          fontFamily: token.fontFamily,
          fontWeight: 600,
          textAlign: 'center',
          textBaseline: 'middle',
        },
      },
      {
        type: 'text',
        animate: false,
        data: freqLabels,
        encode: { x: 'x', y: 'y', text: 'text' },
        style: {
          fill: token.colorText,
          fontSize: token.fontSizeSM,
          fontFamily: FONT_MONO,
          textAlign: (d: SpectrumFreqLabel) => d.align,
          textBaseline: 'middle',
        },
      },
      {
        type: 'text',
        animate: false,
        data: emptyText,
        encode: { x: 'x', y: 'y', text: 'text' },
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
