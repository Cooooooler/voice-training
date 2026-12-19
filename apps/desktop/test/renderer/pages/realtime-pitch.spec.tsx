import { ROUGH_STYLE } from '@/components/charts/rough';
import {
  PITCH_CHART_MAX_HZ,
  PITCH_CHART_MIN_HZ,
  PITCH_HISTORY_POINTS,
  PITCH_ZONES,
} from '@/lib/realtime-analysis';
import { PitchPanel } from '@/pages/realtime/PitchPanel';
import {
  buildPitchSpec,
  PITCH_EMPTY_TEXT,
  PITCH_TRACE_RATIO,
  type PitchChartToken,
} from '@/pages/realtime/pitch-spec';
import { PITCH_PALETTE, useTheme } from '@/theme';
import type { G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const HISTORY = [180, 200, null, 190, 200, 210, null, 220];
const LEVEL_TICKS = [50, 100, 150, 200, 250, 300, 350, 400, 450];
const TICKS = LEVEL_TICKS.map((tick) => tick + ' Hz');
const TOKEN: PitchChartToken = {
  fontFamily: 'Test Sans',
  colorText: 'rgb(10, 10, 10)',
  colorTextSecondary: 'rgb(90, 90, 90)',
  colorTextTertiary: 'rgb(140, 140, 140)',
  colorBorder: 'rgb(200, 200, 200)',
  colorBorderSecondary: 'rgb(220, 220, 220)',
  fontSize: 14,
  fontSizeSM: 12,
  colorFillQuaternary: 'rgb(243, 237, 226)',
};

interface PitchDatum {
  index?: number;
  hz?: number;
  segment?: number;
  x?: number;
  x1?: number;
  y?: number;
  y1?: number;
  fill?: string;
  tick?: number;
  text?: string;
}

interface PitchMark {
  type?: string;
  animate?: boolean;
  data?: PitchDatum[];
  encode?: Record<string, unknown>;
  scale?: Record<string, Record<string, unknown>>;
  style?: Record<string, unknown>;
}

interface PitchView {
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
  interaction?: { tooltip?: unknown };
  axis?: {
    x?: unknown;
    y?: {
      tickMethod?: () => number[];
      labelFormatter?: (value: number) => string;
      [key: string]: unknown;
    };
  };
  scale?: { x?: { domain?: number[] }; y?: { domain?: number[] } };
  children?: PitchMark[];
}

function viewOf(spec: G2Spec): PitchView {
  return spec as unknown as PitchView;
}

function marksOf(spec: G2Spec, type: string): PitchMark[] {
  return (viewOf(spec).children ?? []).filter((child) => child.type === type);
}

function markOf(spec: G2Spec, type: string): PitchMark {
  const mark = marksOf(spec, type)[0];
  if (!mark) throw new Error('missing mark: ' + type);
  return mark;
}

function hexToRgba(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},1)`;
}

function descriptionOf(chart: HTMLElement): string {
  const id = chart.getAttribute('aria-describedby');
  return id === null ? '' : (document.getElementById(id)?.textContent ?? '');
}

function elementsOf(chart: HTMLElement): Element[] {
  return Array.from(chart.querySelectorAll('g.element[data-wrapgroup]'));
}

function linePathOf(chart: HTMLElement, stroke: string): string | null {
  const group = elementsOf(chart).find(
    (el) => el.getAttribute('stroke') === stroke,
  );
  return group?.querySelector('path')?.getAttribute('d') ?? null;
}

function DarkToggle(): ReactNode {
  const { setMode } = useTheme();
  return (
    <button type="button" onClick={() => setMode('dark')}>
      切换到深色
    </button>
  );
}

describe('buildPitchSpec', () => {
  it('builds a 50-450 Hz G2 view with zone bands and broken segments', () => {
    const spec = buildPitchSpec(HISTORY, 'light', TOKEN);
    const view = viewOf(spec);
    expect(view.type).toBe('view');
    expect(view.theme?.type).toBe('classic');
    expect(view.legend).toBe(false);
    expect([view.tooltip, view.interaction]).toEqual([
      false,
      { tooltip: false },
    ]);
    expect(view.margin).toBe(0);
    expect(view.paddingLeft).toBe(58);
    expect(view.paddingRight).toBe(8);
    expect(view.paddingTop).toBe(10);
    expect(view.paddingBottom).toBe(10);
    expect(view.style).toMatchObject({
      mainFill: TOKEN.colorFillQuaternary,
    });
    expect(view.axis?.x).toBe(false);
    expect(view.axis?.y?.tickMethod?.()).toEqual(LEVEL_TICKS);
    expect(view.axis?.y?.labelFormatter?.(50)).toBe('50 Hz');
    expect(view.axis?.y?.labelFormatter?.(450)).toBe('450 Hz');
    expect(view.axis?.y?.grid).toBe(false);
    expect(view.axis?.y?.line).toBe(false);
    expect(view.scale?.x?.domain).toEqual([0, PITCH_HISTORY_POINTS - 1]);
    expect(view.scale?.y?.domain).toEqual([
      PITCH_CHART_MIN_HZ,
      PITCH_CHART_MAX_HZ,
    ]);

    const zones = markOf(spec, 'rect');
    expect(zones.animate).toBe(false);
    expect(zones.data).toHaveLength(PITCH_ZONES.length);
    expect(zones.data?.map((zone) => [zone.x, zone.x1])).toEqual(
      PITCH_ZONES.map(() => [0, PITCH_HISTORY_POINTS - 1]),
    );
    expect(zones.data?.map((zone) => [zone.y, zone.y1])).toEqual([
      [90, 145],
      [145, 175],
      [175, 275],
    ]);
    expect(zones.data?.map((zone) => zone.fill)).toEqual([
      PITCH_PALETTE.light.male,
      PITCH_PALETTE.light.neutral,
      PITCH_PALETTE.light.female,
    ]);
    expect(zones.style).toMatchObject({
      fillStyle: ROUGH_STYLE.fillStyle,
      seed: ROUGH_STYLE.seed,
    });

    const grids = markOf(spec, 'lineY');
    expect(grids.data?.map((grid) => grid.tick)).toEqual(LEVEL_TICKS);
    expect(grids.style).toMatchObject({
      stroke: PITCH_PALETTE.light.grid,
      strokeOpacity: 0.55,
      seed: ROUGH_STYLE.seed,
    });

    const [zoneLabels, emptyText] = marksOf(spec, 'text');
    expect(zoneLabels.data?.map((label) => label.text)).toEqual([
      '男性',
      '中性',
      '女性',
    ]);
    expect(zoneLabels.style).toMatchObject({
      fill: TOKEN.colorText,
      fontSize: TOKEN.fontSize,
      fontWeight: 600,
      textAlign: 'right',
      textBaseline: 'top',
    });
    expect(emptyText.data).toEqual([]);

    const line = markOf(spec, 'line');
    expect(line.animate).toBe(false);
    expect(line.encode).toEqual({
      x: 'index',
      y: 'hz',
      series: 'segment',
    });
    expect(line.data?.map((d) => [d.index, d.hz, d.segment])).toEqual([
      [0, 180, 0],
      [1, 200, 0],
      [3, 190, 1],
      [4, 200, 1],
      [5, 210, 1],
    ]);
    expect(line.scale?.x).toMatchObject({
      domain: [0, PITCH_HISTORY_POINTS - 1],
      range: [0, PITCH_TRACE_RATIO],
      independent: true,
    });
    expect(line.style).toMatchObject({
      stroke: PITCH_PALETTE.light.line,
      lineWidth: 3,
      lineCap: 'round',
      lineJoin: 'round',
      seed: ROUGH_STYLE.seed,
    });

    const points = markOf(spec, 'point');
    expect(points.data?.map((d) => [d.index, d.hz])).toEqual([
      [0, 180],
      [1, 200],
      [3, 190],
      [5, 210],
      [7, 220],
    ]);
    expect(points.encode).toMatchObject({
      x: 'index',
      y: 'hz',
      size: { type: 'constant', value: 5 },
      shape: { type: 'constant', value: 'point' },
    });
    expect(points.style).toMatchObject({
      fill: PITCH_PALETTE.light.point,
      seed: ROUGH_STYLE.seed,
    });
  });

  it('clamps outliers, keeps the latest window and subsamples markers', () => {
    const outliers = buildPitchSpec([null, 20, null, 900], 'light', TOKEN);
    expect(markOf(outliers, 'line').data).toEqual([]);
    expect(markOf(outliers, 'point').data).toEqual([
      { index: 1, hz: PITCH_CHART_MIN_HZ },
      { index: 3, hz: PITCH_CHART_MAX_HZ },
    ]);

    const longer = Array.from(
      { length: PITCH_HISTORY_POINTS + 7 },
      (_, index) => 100 + index,
    );
    const trimmed = markOf(buildPitchSpec(longer, 'light', TOKEN), 'line');
    expect(trimmed.data).toHaveLength(PITCH_HISTORY_POINTS);
    expect(trimmed.data?.[0]).toMatchObject({ index: 0, hz: 107 });
    expect(trimmed.data?.at(-1)).toMatchObject({
      index: PITCH_HISTORY_POINTS - 1,
      hz: 100 + PITCH_HISTORY_POINTS + 6,
    });

    const full = Array.from(
      { length: PITCH_HISTORY_POINTS },
      (_, index) => 180 + index,
    );
    const markers = markOf(buildPitchSpec(full, 'light', TOKEN), 'point').data;
    expect(markers).toHaveLength(49);
    expect(markers?.slice(0, 3).map((d) => d.index)).toEqual([0, 3, 6]);
    expect(markers?.at(-1)?.index).toBe(PITCH_HISTORY_POINTS - 1);
  });

  it('shows waiting text without readings and follows the theme palette', () => {
    const emptySpec = buildPitchSpec([null, Number.NaN], 'light', TOKEN);
    expect(markOf(emptySpec, 'line').data).toEqual([]);
    expect(markOf(emptySpec, 'point').data).toEqual([]);
    expect(marksOf(emptySpec, 'text')[1].data).toEqual([
      {
        x: (PITCH_HISTORY_POINTS - 1) / 2,
        y: (PITCH_CHART_MIN_HZ + PITCH_CHART_MAX_HZ) / 2,
        text: PITCH_EMPTY_TEXT,
      },
    ]);

    const light = viewOf(buildPitchSpec(HISTORY, 'light', TOKEN));
    const darkSpec = buildPitchSpec(HISTORY, 'dark', TOKEN);
    expect(light.theme?.type).toBe('classic');
    expect(viewOf(darkSpec).theme?.type).toBe('classicDark');
    expect(markOf(darkSpec, 'rect').data?.map((zone) => zone.fill)).toEqual([
      PITCH_PALETTE.dark.male,
      PITCH_PALETTE.dark.neutral,
      PITCH_PALETTE.dark.female,
    ]);
    expect(markOf(darkSpec, 'line').style?.stroke).toBe(
      PITCH_PALETTE.dark.line,
    );
    expect(markOf(darkSpec, 'point').style?.fill).toBe(
      PITCH_PALETTE.dark.point,
    );
  });
});

describe('PitchPanel', () => {
  it('renders the current pitch and an AntV G2 chart with zones and ticks', async () => {
    renderPage(<PitchPanel hz={198.4} pitchHistory={HISTORY} />);
    expect(screen.getByText('当前基频')).toBeInTheDocument();
    expect(screen.getByText('198 Hz')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时音高曲线' });
    expect(chart).toHaveStyle({ aspectRatio: '960 / 360' });
    expect(descriptionOf(chart)).toContain('当前基频 198 Hz。');
    expect(descriptionOf(chart)).toContain('纵轴 50 至 450 Hz');
    expect(descriptionOf(chart)).toContain('男性、中性、女性音区');
    await waitFor(() => {
      expect(chart.querySelector('svg')).not.toBeNull();
    });
    for (const tick of TICKS) {
      expect(await within(chart).findByText(tick)).toBeInTheDocument();
    }
    for (const label of ['男性', '中性', '女性']) {
      expect(within(chart).getByText(label)).toBeInTheDocument();
    }
    expect(within(chart).queryByText('hz')).not.toBeInTheDocument();
    expect(within(chart).queryByText(PITCH_EMPTY_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(/滚动显示最近约 10 秒/)).toBeInTheDocument();
    expect(screen.getByText(/停顿处自动断开/)).toBeInTheDocument();
    await waitFor(() => {
      expect(elementsOf(chart).length).toBeGreaterThan(0);
    });
  });

  it('breaks the line across silence and keeps isolated readings as points', async () => {
    renderPage(
      <PitchPanel
        hz={190}
        pitchHistory={[180, null, 190, 200, 210, null, 220]}
      />,
    );
    const chart = screen.getByRole('img', { name: '实时音高曲线' });
    const lineStroke = hexToRgba(PITCH_PALETTE.light.line);
    const pointStroke = hexToRgba(PITCH_PALETTE.light.point);
    await waitFor(() => {
      expect(
        elementsOf(chart).filter(
          (el) => el.getAttribute('stroke') === lineStroke,
        ),
      ).toHaveLength(1);
      expect(
        elementsOf(chart).filter(
          (el) => el.getAttribute('stroke') === pointStroke,
        ),
      ).toHaveLength(4);
    });
  });

  it('keeps a readable marker density across the 10-second pitch history', async () => {
    const history = Array.from(
      { length: PITCH_HISTORY_POINTS },
      (_, index) => 180 + index,
    );
    renderPage(<PitchPanel hz={322} pitchHistory={history} />);
    expect(screen.getByText(/滚动显示最近约 10 秒/)).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时音高曲线' });
    const pointStroke = hexToRgba(PITCH_PALETTE.light.point);
    await waitFor(() => {
      expect(
        elementsOf(chart).filter(
          (el) => el.getAttribute('stroke') === pointStroke,
        ),
      ).toHaveLength(49);
    });
  });

  it('shows the waiting state when no usable readings exist', async () => {
    renderPage(<PitchPanel hz={null} pitchHistory={[]} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: '实时音高曲线' });
    expect(descriptionOf(chart)).toContain('等待音频输入。');
    expect(
      await within(chart).findByText(PITCH_EMPTY_TEXT),
    ).toBeInTheDocument();
  });

  it('switches the G2 palette with the theme', async () => {
    renderPage(
      <>
        <PitchPanel hz={200} pitchHistory={[180, 200, 210]} />
        <DarkToggle />
      </>,
    );
    const chart = screen.getByRole('img', { name: '实时音高曲线' });
    const lightLine = hexToRgba(PITCH_PALETTE.light.line);
    const darkLine = hexToRgba(PITCH_PALETTE.dark.line);
    const lightPoint = hexToRgba(PITCH_PALETTE.light.point);
    const darkPoint = hexToRgba(PITCH_PALETTE.dark.point);
    await waitFor(() => {
      expect(linePathOf(chart, lightLine)).not.toBeNull();
      expect(
        elementsOf(chart).map((el) => el.getAttribute('stroke')),
      ).toContain(lightPoint);
      expect(
        elementsOf(chart).filter((el) => el.getAttribute('stroke') === 'none'),
      ).toHaveLength(3);
    });
    fireEvent.click(screen.getByRole('button', { name: '切换到深色' }));
    await waitFor(() => {
      expect(linePathOf(chart, darkLine)).not.toBeNull();
      expect(
        elementsOf(chart).some((el) => el.getAttribute('stroke') === darkPoint),
      ).toBe(true);
    });
    const label = await within(chart).findByText('女性');
    expect(label.parentElement?.getAttribute('transform')).toBeNull();
  });

  it('shows a hand-drawn tooltip inside the plot and hides it outside', () => {
    renderPage(<PitchPanel hz={198.4} pitchHistory={[120, 200, null]} />);
    const chart = screen.getByRole('img', { name: '实时音高曲线' });
    const host = chart.parentElement as HTMLDivElement;
    const rect = { left: 0, top: 0, width: 960, height: 360 } as DOMRect;
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(rect);
    const move = (index: number): void => {
      fireEvent.pointerMove(host, {
        clientX: 58 + (index / 142) * (960 - 58 - 8),
        clientY: 100,
      });
    };
    move(0);
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveClass('vt-sketch-tooltip');
    expect(tip.querySelector('svg.vt-sketch-svg')).not.toBeNull();
    expect(tip.textContent).toBe('音高音高120 Hz音区男性');
    move(1);
    expect(tip.textContent).toBe('音高音高200 Hz音区女性');
    move(2);
    expect(tip.textContent).toBe('音高音高—音区—');
    fireEvent.pointerLeave(host);
    expect(screen.queryByRole('tooltip')).toBeNull();
    for (const clientX of [40, 955]) {
      fireEvent.pointerMove(host, { clientX, clientY: 100 });
      expect(screen.queryByRole('tooltip')).toBeNull();
    }
  });
});
