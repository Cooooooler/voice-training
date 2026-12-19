import { ROUGH_STYLE } from '@/components/charts/rough';
import {
  SPECTRUM_FREQ_TICKS,
  buildSpectrumCurves,
  spectrumFrequencyRatio,
  spectrumHzAtRatio,
  spectrumMarker,
  type SpectrumCurves,
} from '@/lib/realtime-analysis';
import { SpectrumPanel } from '@/pages/realtime/SpectrumPanel';
import {
  SPECTRUM_EMPTY_TEXT,
  SPECTRUM_PLOT_INSETS,
  buildSpectrumSpec,
  type SpectrumChartToken,
} from '@/pages/realtime/spectrum-spec';
import { SPECTRUM_PALETTE, ThemeProvider, useTheme } from '@/theme';
import type { G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const CHART_NAME = '实时频谱图';
const FREQ_LABELS = '0 500 1k 1.5k 2k 2.5k 3k 3.5k 4k'.split(' ');
const LEVELS = ['0', '20', '40', '60', '80', '100'];
const FREQ_TICK_RATIOS = SPECTRUM_FREQ_TICKS.map(spectrumFrequencyRatio);
const TOKEN: SpectrumChartToken = {
  fontFamily: 'Test Sans',
  colorText: 'rgb(10, 10, 10)',
  colorTextSecondary: 'rgb(90, 90, 90)',
  colorTextTertiary: 'rgb(140, 140, 140)',
  colorBorder: 'rgb(200, 200, 200)',
  colorBorderSecondary: 'rgb(220, 220, 220)',
  fontSize: 14,
  fontSizeSM: 12,
  borderRadiusLG: 14,
};

function spectrum(peakDb = -20): number[] {
  const bins = new Array<number>(1025).fill(-80);
  bins[7] = peakDb;
  bins[40] = peakDb - 10;
  bins[80] = peakDb - 25;
  bins[130] = peakDb - 35;
  return bins;
}

function curvesOf(): SpectrumCurves {
  return buildSpectrumCurves(spectrum(), spectrum(-10), 48000, 2048);
}

interface SpectMark {
  type?: string;
  animate?: boolean;
  data?: Array<Record<string, unknown>>;
  encode?: Record<string, unknown>;
  style?: Record<string, unknown>;
}

interface SpectAxis {
  tickMethod?: () => number[];
  labelFormatter?: (value: number) => string;
  [key: string]: unknown;
}

interface SpectView {
  type?: string;
  theme?: { type?: string };
  margin?: number;
  style?: Record<string, unknown>;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  legend?: unknown;
  tooltip?: unknown;
  interaction?: unknown;
  axis?: { x?: SpectAxis; y?: SpectAxis };
  scale?: { x?: { domain?: number[] }; y?: { domain?: number[] } };
  children?: SpectMark[];
}

function viewOf(spec: G2Spec): SpectView {
  return spec as unknown as SpectView;
}
function marksOf(spec: G2Spec, type: string): SpectMark[] {
  return (viewOf(spec).children ?? []).filter((child) => child.type === type);
}
function hexToRgba(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},1)`;
}
function descriptionOf(chart: HTMLElement): string {
  const id = chart.getAttribute('aria-describedby');
  return id === null ? '' : (document.getElementById(id)?.textContent ?? '');
}

function elementsWithStroke(chart: HTMLElement, stroke: string): Element[] {
  return Array.from(chart.querySelectorAll('g.element[data-wrapgroup]')).filter(
    (el) => el.getAttribute('stroke') === stroke,
  );
}

function pathDataOf(chart: HTMLElement, stroke: string): string | null {
  return (
    elementsWithStroke(chart, stroke)[0]
      ?.querySelector('path')
      ?.getAttribute('d') ?? null
  );
}

interface PanelProps {
  readonly spectrumDb: readonly number[];
  readonly spectrumPeakDb: readonly number[];
  readonly hz: number | null;
}

function Panel({
  spectrumDb = spectrum(),
  spectrumPeakDb = spectrum(-10),
  hz = null,
}: Partial<PanelProps>): ReactNode {
  return (
    <SpectrumPanel
      spectrumDb={spectrumDb}
      spectrumPeakDb={spectrumPeakDb}
      sampleRate={48000}
      fftSize={2048}
      hz={hz}
    />
  );
}

function themed(panel: ReactNode): ReactNode {
  return <ThemeProvider>{panel}</ThemeProvider>;
}

function DarkToggle(): ReactNode {
  const { setMode } = useTheme();
  return (
    <button type="button" onClick={() => setMode('dark')}>
      切换到深色
    </button>
  );
}
function nextFrame(db: number, hz: number): Partial<PanelProps> {
  return { spectrumDb: spectrum(db), spectrumPeakDb: spectrum(db + 10), hz };
}
function hoverChart(chart: HTMLElement, ratioX: number): void {
  const host = chart.parentElement as HTMLElement;
  vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 960,
    height: 420,
  } as unknown as DOMRect);
  fireEvent.pointerMove(host, {
    clientX: SPECTRUM_PLOT_INSETS.left + ratioX * 900,
    clientY: 200,
  });
}

describe('buildSpectrumSpec', () => {
  it('builds a G2 view with ERB ticks, envelope area and both curves', () => {
    const curves = curvesOf();
    const spec = buildSpectrumSpec(curves, 175, 'light', TOKEN);
    const view = viewOf(spec);
    expect(view).toMatchObject({ type: 'view', margin: 0 });
    expect(view.theme?.type).toBe('classic');
    expect(view.legend).toBe(false);
    expect(view.tooltip).toBe(false);
    expect(view.interaction).toEqual({ tooltip: false });
    expect(view.paddingLeft).toBe(52);
    expect(view.paddingRight).toBe(8);
    expect(view.paddingTop).toBe(14);
    expect(view.paddingBottom).toBe(34);
    expect(Object.values(SPECTRUM_PLOT_INSETS)).toEqual([52, 8, 14, 34]);
    expect(view.style).toMatchObject({
      viewFill: SPECTRUM_PALETTE.light.plot,
      viewRadius: TOKEN.borderRadiusLG,
    });
    expect(view.scale?.x?.domain).toEqual([0, 1]);
    expect(view.scale?.y?.domain).toEqual([0, 1]);
    expect(view.axis?.x).toMatchObject({
      label: false,
      tick: true,
      tickLength: 5,
      line: false,
      grid: false,
      tickStroke: SPECTRUM_PALETTE.light.grid,
    });
    expect(view.axis?.x?.tickMethod?.()).toEqual(FREQ_TICK_RATIOS);
    expect(view.axis?.y).toMatchObject({
      grid: true,
      line: false,
      tick: false,
      labelFill: TOKEN.colorText,
      labelFontSize: TOKEN.fontSizeSM,
      labelSpacing: 10,
      gridStroke: SPECTRUM_PALETTE.light.grid,
    });
    expect(view.axis?.y?.tickMethod?.()).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    const formatLevel = view.axis?.y?.labelFormatter as (v: number) => string;
    expect(LEVELS.map((_, i) => formatLevel(i / 5))).toEqual(LEVELS);
    const area = marksOf(spec, 'area')[0];
    expect(area.animate).toBe(false);
    expect(area.encode).toEqual({ x: 'x', y: 'y' });
    expect(area.data).toHaveLength(160);
    expect(area.data?.[0]?.x).toBe(0);
    expect(area.data?.at(-1)?.x).toBeCloseTo(1, 5);
    expect(area.style).toMatchObject({
      fill: SPECTRUM_PALETTE.light.area,
      fillOpacity: 0.9,
      seed: ROUGH_STYLE.seed,
    });
    const [envelope, current] = marksOf(spec, 'line');
    expect(envelope.data).toHaveLength(160);
    expect(current.data).toHaveLength(170);
    expect(envelope.style).toMatchObject({
      stroke: SPECTRUM_PALETTE.light.envelope,
      lineWidth: 3,
      lineCap: 'round',
      lineJoin: 'round',
      seed: ROUGH_STYLE.seed,
    });
    expect(current.style).toMatchObject({
      stroke: SPECTRUM_PALETTE.light.line,
      lineWidth: 3,
      lineCap: 'round',
      lineJoin: 'round',
      seed: ROUGH_STYLE.seed,
    });
    const marker = spectrumMarker(curves.envelope, 175);
    const point = marksOf(spec, 'point')[0];
    expect(point.data).toEqual([marker]);
    expect(point.encode).toMatchObject({
      x: 'x',
      y: 'y',
      size: { type: 'constant', value: 8 },
      shape: { type: 'constant', value: 'circle' },
    });
    expect(point.style).toMatchObject({
      fill: SPECTRUM_PALETTE.light.marker,
      stroke: SPECTRUM_PALETTE.light.markerRing,
      lineWidth: 3,
      seed: ROUGH_STYLE.seed,
    });
    const [markerLabel, freqLabels, emptyText] = marksOf(spec, 'text');
    expect(markerLabel.data).toHaveLength(1);
    expect(markerLabel.data?.[0]?.text).toBe('175 Hz');
    expect(markerLabel.style).toMatchObject({
      fill: TOKEN.colorText,
      fontSize: TOKEN.fontSize,
      fontWeight: 600,
      textAlign: 'center',
      textBaseline: 'middle',
    });
    expect(freqLabels.data?.map((d) => d.text)).toEqual(FREQ_LABELS);
    expect(freqLabels.data?.map((d) => d.x)).toEqual(FREQ_TICK_RATIOS);
    const expectedAlign = ['left', ...Array(7).fill('center'), 'right'];
    expect(freqLabels.data?.map((d) => d.align)).toEqual(expectedAlign);
    const align = freqLabels.style?.textAlign as (d: unknown) => string;
    expect(freqLabels.data?.map(align)).toEqual(expectedAlign);
    expect(freqLabels.style).toMatchObject({
      fill: TOKEN.colorText,
      fontSize: TOKEN.fontSizeSM,
      textBaseline: 'middle',
    });
    expect(emptyText.data).toEqual([]);
  });

  it('hides data marks without curves and omits the marker for invalid pitch', () => {
    const empty = buildSpectrumSpec(
      { current: [], envelope: [] },
      175,
      'light',
      TOKEN,
    );
    expect(marksOf(empty, 'area')[0].data).toEqual([]);
    expect(marksOf(empty, 'line').map((m) => m.data?.length)).toEqual([0, 0]);
    expect(marksOf(empty, 'point')[0].data).toEqual([]);
    const [, freqLabels, emptyText] = marksOf(empty, 'text');
    expect(freqLabels.data).toHaveLength(FREQ_LABELS.length);
    expect(emptyText.data).toEqual([
      { x: 0.5, y: 0.5, text: SPECTRUM_EMPTY_TEXT },
    ]);
    const curves = curvesOf();
    for (const hz of [null, 0, Number.NaN]) {
      const spec = buildSpectrumSpec(curves, hz, 'light', TOKEN);
      expect(marksOf(spec, 'point')[0].data).toEqual([]);
      expect(marksOf(spec, 'text')[0].data).toEqual([]);
      expect(marksOf(spec, 'text')[2].data).toEqual([]);
    }
  });

  it('follows the dark theme palette', () => {
    const spec = buildSpectrumSpec(curvesOf(), 175, 'dark', TOKEN);
    const view = viewOf(spec);
    const dark = SPECTRUM_PALETTE.dark;
    expect(view.theme?.type).toBe('classicDark');
    expect(view.style?.viewFill).toBe(dark.plot);
    expect(marksOf(spec, 'area')[0].style?.fill).toBe(dark.area);
    const [envelope, current] = marksOf(spec, 'line');
    expect(envelope.style?.stroke).toBe(dark.envelope);
    expect(current.style?.stroke).toBe(dark.line);
    expect(marksOf(spec, 'point')[0].style).toMatchObject({
      fill: dark.marker,
      stroke: dark.markerRing,
    });
  });
});

describe('SpectrumPanel', () => {
  it('renders ERB ticks, dB ticks, both curves and the pitch marker', async () => {
    renderPage(<Panel hz={175} />);
    const chart = screen.getByRole('img', { name: CHART_NAME });
    expect(chart).toHaveStyle({ aspectRatio: '960 / 420' });
    expect(descriptionOf(chart)).toContain('当前帧实时频谱与峰值保持包络');
    expect(descriptionOf(chart)).toContain('当前基频标记 175 Hz。');
    await waitFor(() => {
      expect(chart.querySelector('svg')).not.toBeNull();
    });
    for (const label of [...FREQ_LABELS.slice(1), ...LEVELS.slice(1)]) {
      expect(await within(chart).findByText(label)).toBeInTheDocument();
    }
    expect(within(chart).getAllByText('0')).toHaveLength(2);
    expect(within(chart).getByText('175 Hz')).toBeInTheDocument();
    expect(within(chart).queryByText(SPECTRUM_EMPTY_TEXT)).toBeNull();
    const envelope = hexToRgba(SPECTRUM_PALETTE.light.envelope);
    const line = hexToRgba(SPECTRUM_PALETTE.light.line);
    const ring = hexToRgba(SPECTRUM_PALETTE.light.markerRing);
    await waitFor(() => {
      expect(elementsWithStroke(chart, envelope)).toHaveLength(1);
      expect(elementsWithStroke(chart, line)).toHaveLength(1);
      expect(elementsWithStroke(chart, ring)).toHaveLength(1);
    });
  });

  it('draws the marker only for a valid pitch and anchors it to the envelope', async () => {
    const view = renderPage(<Panel />);
    const chart = screen.getByRole('img', { name: CHART_NAME });
    expect(descriptionOf(chart)).not.toContain('当前基频标记');
    const ring = hexToRgba(SPECTRUM_PALETTE.light.markerRing);
    const env = hexToRgba(SPECTRUM_PALETTE.light.envelope);
    await waitFor(() => {
      expect(elementsWithStroke(chart, env)).toHaveLength(1);
    });
    expect(elementsWithStroke(chart, ring)).toHaveLength(0);
    view.rerender(themed(<Panel hz={220} />));
    expect(await within(chart).findByText('220 Hz')).toBeInTheDocument();
    expect(descriptionOf(chart)).toContain('当前基频标记 220 Hz。');
    await waitFor(() => {
      expect(elementsWithStroke(chart, ring)).toHaveLength(1);
    });
    view.rerender(themed(<Panel hz={0} />));
    await waitFor(() => {
      expect(within(chart).queryByText('220 Hz')).toBeNull();
      expect(elementsWithStroke(chart, ring)).toHaveLength(0);
    });
    expect(descriptionOf(chart)).not.toContain('当前基频标记');
  });

  it('shows the waiting state and keeps frequency ticks before audio arrives', async () => {
    renderPage(<Panel spectrumDb={[]} spectrumPeakDb={[]} />);
    const chart = screen.getByRole('img', { name: CHART_NAME });
    expect(descriptionOf(chart)).toContain('等待音频输入。');
    const empty = await within(chart).findByText(SPECTRUM_EMPTY_TEXT);
    expect(empty).toBeInTheDocument();
    for (const label of FREQ_LABELS.slice(1)) {
      expect(within(chart).getByText(label)).toBeInTheDocument();
    }
    for (const key of ['line', 'envelope', 'markerRing'] as const) {
      expect(
        elementsWithStroke(chart, hexToRgba(SPECTRUM_PALETTE.light[key])),
      ).toHaveLength(0);
    }
  });

  it('updates the curves and marker label when the next frame arrives', async () => {
    const view = renderPage(<Panel hz={175} />);
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const line = hexToRgba(SPECTRUM_PALETTE.light.line);
    await waitFor(() => {
      expect(pathDataOf(chart, line)).not.toBeNull();
    });
    const first = pathDataOf(chart, line);
    view.rerender(themed(<Panel {...nextFrame(-40, 220)} />));
    expect(await within(chart).findByText('220 Hz')).toBeInTheDocument();
    expect(within(chart).queryByText('175 Hz')).toBeNull();
    await waitFor(() => {
      expect(pathDataOf(chart, line)).not.toBe(first);
    });
  });

  it('switches the curves and marker palette with the theme', async () => {
    renderPage(
      <>
        <Panel hz={175} />
        <DarkToggle />
      </>,
    );
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const strokes = (mode: 'light' | 'dark') =>
      (['envelope', 'line', 'markerRing'] as const).map((key) =>
        elementsWithStroke(chart, hexToRgba(SPECTRUM_PALETTE[mode][key])),
      );
    await waitFor(() => {
      expect(strokes('light').map((els) => els.length)).toEqual([1, 1, 1]);
    });
    fireEvent.click(screen.getByRole('button', { name: '切换到深色' }));
    await waitFor(() => {
      expect(strokes('dark').map((els) => els.length)).toEqual([1, 1, 1]);
    });
    const label = await within(chart).findByText('175 Hz');
    expect(label.parentElement?.getAttribute('transform')).toBeNull();
  });

  it('shows a tooltip with data and hides it when empty or left', () => {
    const empty = renderPage(<Panel spectrumDb={[]} spectrumPeakDb={[]} />);
    hoverChart(screen.getByRole('img', { name: CHART_NAME }), 0.5);
    expect(screen.queryByRole('tooltip')).toBeNull();
    empty.unmount();
    renderPage(<Panel hz={175} />);
    const chart = screen.getByRole('img', { name: CHART_NAME });
    const ratio = 0.5;
    hoverChart(chart, ratio);
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveClass('vt-sketch-host', 'vt-sketch-tooltip');
    expect(tooltip.querySelector('svg.vt-sketch-svg')).not.toBeNull();
    expect(within(tooltip).getByText('频谱')).toBeInTheDocument();
    const curves = curvesOf();
    const envIdx = Math.round(ratio * (curves.envelope.length - 1));
    const nearest = curves.current.reduce((best, point) =>
      Math.abs(point.x - ratio) < Math.abs(best.x - ratio) ? point : best,
    );
    const rows: [string, string][] = [
      ['频率', Math.round(spectrumHzAtRatio(ratio)) + ' Hz'],
      ['当前帧', Math.round(nearest.y * 100) + ' dB'],
      ['峰值保持', Math.round(curves.envelope[envIdx].y * 100) + ' dB'],
    ];
    for (const [label, value] of rows) {
      const row = within(tooltip).getByText(label).parentElement;
      expect(row).toHaveTextContent(value);
    }
    fireEvent.pointerLeave(chart.parentElement as HTMLElement);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
