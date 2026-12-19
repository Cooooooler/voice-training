import Heatmap, {
  buildHeatmapSpec,
  type HeatColumn,
  type HeatmapDatum,
} from '@/components/Heatmap';
import { ROUGH_STYLE } from '@/components/charts/rough';
import { HEAT, ThemeProvider, TOKENS, type ColorMode } from '@/theme';
import type { G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

const COLUMNS: HeatColumn[] = [
  {
    week: 1,
    cells: [
      {
        id: '1-0',
        date: '2026-01-05',
        done: 1,
        total: 2,
        ratio: 0.5,
        today: false,
      },
      {
        id: '1-1',
        date: '2026-01-06',
        done: 2,
        total: 2,
        ratio: 1,
        today: true,
      },
      {
        id: '1-2',
        date: '2026-01-07',
        done: 0,
        total: 2,
        ratio: 0,
        today: false,
      },
      {
        id: '1-3',
        date: null,
        done: 0,
        total: 0,
        ratio: 0,
        today: false,
      },
    ],
  },
  {
    week: 2,
    cells: [
      {
        id: '2-0',
        date: '2026-01-12',
        done: 0,
        total: 3,
        ratio: 0,
        today: false,
      },
    ],
  },
];

interface SpecMark {
  type: string;
  animate: boolean;
  encode: Record<string, string>;
  scale: Record<string, { type: string; domain: unknown[]; padding: number }>;
  style: Record<string, unknown>;
  axis: { x: Record<string, unknown>; y: false };
  tooltip: {
    title: { field: string };
    items: Array<(d: HeatmapDatum) => { name: string; value: string }>;
  };
}

interface SpecView {
  type: string;
  theme: Record<string, unknown>;
  data: HeatmapDatum[];
  children: SpecMark[];
}

function viewOf(spec: G2Spec): SpecView {
  return spec as unknown as SpecView;
}

function paletteOf(mode: ColorMode): (typeof TOKENS)[ColorMode] {
  return TOKENS[mode];
}

// rough.js 用 fillOpacity 画 hachure，颜色会被折进 rgba 的 alpha；比对时只保留色相
function normColor(value: string): string {
  const probe = document.createElement('span');
  probe.style.color = value;
  const normalized = probe.style.color;
  return normalized === 'transparent' ? 'rgba(0, 0, 0, 0)' : normalized;
}

function sameHue(a: string, b: string): boolean {
  if (normColor(a) === normColor(b)) return true;
  const parsed = /^rgba?\((\d+), (\d+), (\d+)/.exec(normColor(a));
  const expected = /^rgba?\((\d+), (\d+), (\d+)/.exec(normColor(b));
  return (
    parsed !== null &&
    expected !== null &&
    parsed[1] === expected[1] &&
    parsed[2] === expected[2] &&
    parsed[3] === expected[3]
  );
}

function host(): HTMLElement {
  return screen.getByRole('figure', { name: '12 周打卡热力图' });
}

// rough.js 把手绘形状包进 <g class="element" data-wrapgroup="1">，形状颜色落在该组上
function cellPaths(chart: HTMLElement): Element[] {
  return Array.from(chart.querySelectorAll('g.element[data-wrapgroup]'));
}

function hasFill(chart: HTMLElement, color: string): boolean {
  // rough.js 把 fillStyle 写到 DOM 的 fill 属性上，真实配色落在手绘路径的 stroke/fill 里
  const painted = cellPaths(chart).flatMap((cell) => [
    cell.getAttribute('stroke') ?? '',
    ...Array.from(cell.querySelectorAll('path')).flatMap((path) => [
      path.getAttribute('stroke') ?? '',
      path.getAttribute('fill') ?? '',
    ]),
  ]);
  return painted.some((value) => value !== '' && sameHue(value, color));
}

describe('buildHeatmapSpec', () => {
  it('maps columns to week/row cell data with status colors and tooltip', () => {
    const token = paletteOf('light');
    const view = viewOf(buildHeatmapSpec(COLUMNS, 'light', token));
    const heat = HEAT.light;

    expect(view.type).toBe('view');
    expect(view.theme).toMatchObject({
      type: 'classic',
      axis: { labelFill: token.colorTextTertiary },
    });
    expect(view.data.map((d) => [d.weekLabel, d.row, d.date, d.label])).toEqual(
      [
        ['W1', 0, '2026-01-05', '2026-01-05 1/2'],
        ['W1', 1, '2026-01-06', '2026-01-06 2/2'],
        ['W1', 2, '2026-01-07', '2026-01-07 0/2'],
        ['W1', 3, null, '非训练日'],
        ['W2', 0, '2026-01-12', '2026-01-12 0/3'],
      ],
    );

    const [partial, fullToday, empty, off, week2Empty] = view.data;
    expect(partial).toMatchObject({
      fill: heat.partial,
      stroke: heat.partial,
      lineWidth: 1,
      lineDash: [],
    });
    expect(fullToday).toMatchObject({
      fill: heat.full,
      stroke: heat.today,
      lineWidth: 2,
      lineDash: [],
    });
    expect(empty).toMatchObject({
      fill: heat.empty,
      stroke: token.colorBorderSecondary,
      lineWidth: 1,
      lineDash: [],
    });
    expect(off).toMatchObject({
      fill: heat.off,
      stroke: token.colorBorderSecondary,
      lineWidth: 1,
      lineDash: [4, 4],
    });
    expect(week2Empty).toMatchObject({
      fill: heat.empty,
      stroke: token.colorBorderSecondary,
      lineWidth: 1,
      lineDash: [],
    });

    const mark = view.children[0];
    expect(mark.type).toBe('cell');
    expect(mark.animate).toBe(false);
    expect(mark.encode).toEqual({ x: 'weekLabel', y: 'row' });
    expect(mark.scale.x).toMatchObject({
      type: 'band',
      domain: ['W1', 'W2'],
      padding: 0,
    });
    expect(mark.scale.y).toMatchObject({
      type: 'band',
      domain: [0, 1, 2, 3],
      padding: 0,
    });
    expect(mark.style.radius).toBe(5);
    expect(mark.style.inset).toBe(2.5);
    // 手绘：固定 seed 的粗 hachure（与全局 ROUGH_STYLE 一致），颜色仍由 fill/stroke 数据字段决定
    expect(mark.style).toMatchObject({
      fillStyle: 'hachure',
      hachureGap: 3.5,
      seed: ROUGH_STYLE.seed,
    });
    expect(mark.style.roughness).toBeGreaterThanOrEqual(1.6);
    expect(mark.style.roughness).toBeLessThanOrEqual(2);
    expect(mark.axis.x).toMatchObject({
      position: 'top',
      title: null,
      line: false,
      tick: false,
      grid: false,
    });
    expect(mark.axis.y).toBe(false);
    expect(mark.tooltip.title).toEqual({ field: 'label' });
    // 必须是函数项：G2 的 cell tooltip 仅在存在自定义项时跳过 encode 的 x/y 回落
    expect(mark.tooltip.items).toHaveLength(1);
    const tooltipItem = mark.tooltip.items[0];
    expect(typeof tooltipItem).toBe('function');
    expect(tooltipItem(view.data[0])).toEqual({
      name: '周次',
      value: 'W1',
    });
    expect(tooltipItem(view.data[4])).toEqual({
      name: '周次',
      value: 'W2',
    });
  });

  it('uses the dark palette and classicDark theme in dark mode', () => {
    const token = paletteOf('dark');
    const view = viewOf(buildHeatmapSpec(COLUMNS, 'dark', token));
    const [partial, fullToday] = view.data;

    expect(view.theme).toMatchObject({
      type: 'classicDark',
      label: { fill: token.colorTextSecondary },
    });
    expect(partial).toMatchObject({
      fill: HEAT.dark.partial,
      stroke: HEAT.dark.partial,
    });
    expect(fullToday).toMatchObject({
      fill: HEAT.dark.full,
      stroke: HEAT.dark.today,
    });
  });

  it('produces empty scales and data for empty columns or empty cell lists', () => {
    const token = paletteOf('light');
    const empty = viewOf(buildHeatmapSpec([], 'light', token));
    expect(empty.data).toEqual([]);
    expect(empty.children[0].scale.x.domain).toEqual([]);
    expect(empty.children[0].scale.y.domain).toEqual([]);

    const noCells = viewOf(
      buildHeatmapSpec([{ week: 3, cells: [] }], 'light', token),
    );
    expect(noCells.data).toEqual([]);
    expect(noCells.children[0].scale.x.domain).toEqual(['W3']);
    expect(noCells.children[0].scale.y.domain).toEqual([]);
  });
});

describe('Heatmap', () => {
  it('renders G2 week labels and keeps per-cell accessible names', async () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const chart = host();

    expect(chart).toHaveStyle({ width: '100%', aspectRatio: '2 / 4.55' });
    expect(chart.style.height).toBe('');
    // progress 页会在 G2 异步渲染完成前同步读取 W 标签，sr-only 列表先兜底
    expect(screen.getAllByText('W1').length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(within(chart).getByText('W1')).toBeInTheDocument();
      expect(within(chart).getByText('W2')).toBeInTheDocument();
    });

    const week1 = screen.getByRole('group', { name: '第 1 周' });
    expect(
      Array.from(week1.querySelectorAll('span'))
        .slice(1)
        .map((cell) => cell.textContent),
    ).toEqual([
      '2026-01-05 1/2',
      '2026-01-06 2/2',
      '2026-01-07 0/2',
      '非训练日',
    ]);
    const week2 = screen.getByRole('group', { name: '第 2 周' });
    expect(within(week2).getByText('2026-01-12 0/3')).toBeInTheDocument();
  });

  it('paints partial, full/today, empty and off cells in the rendered SVG', async () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const chart = host();
    const token = paletteOf('light');
    const heat = HEAT.light;

    await waitFor(() => expect(cellPaths(chart)).toHaveLength(5));

    const paths = cellPaths(chart);
    const withFill = (color: string) =>
      paths.filter(
        (path) =>
          normColor(path.getAttribute('fill') ?? '') === normColor(color),
      );

    const partial = withFill(heat.partial);
    expect(partial).toHaveLength(1);
    expect(normColor(partial[0].getAttribute('stroke') ?? '')).toBe(
      normColor(heat.partial),
    );
    expect(partial[0].getAttribute('stroke-width')).toBe('1');
    expect(partial[0].getAttribute('stroke-dasharray')).toBe('');

    const fullToday = withFill(heat.full);
    expect(fullToday).toHaveLength(1);
    expect(normColor(fullToday[0].getAttribute('stroke') ?? '')).toBe(
      normColor(heat.today),
    );
    expect(fullToday[0].getAttribute('stroke-width')).toBe('2');
    expect(fullToday[0].getAttribute('stroke-dasharray')).toBe('');

    const empty = withFill(heat.empty);
    expect(empty).toHaveLength(2);
    for (const path of empty) {
      expect(normColor(path.getAttribute('stroke') ?? '')).toBe(
        normColor(token.colorBorderSecondary),
      );
      expect(path.getAttribute('stroke-width')).toBe('1');
      expect(path.getAttribute('stroke-dasharray')).toBe('');
    }

    const off = withFill(heat.off);
    expect(off).toHaveLength(1);
    expect(normColor(off[0].getAttribute('stroke') ?? '')).toBe(
      normColor(token.colorBorderSecondary),
    );
    expect(off[0].getAttribute('stroke-width')).toBe('1');
    expect(off[0].getAttribute('stroke-dasharray')).toBe('4,4');
  });

  it('renders the four legend items with matching swatches', () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const heat = HEAT.light;

    const expected: Array<[string, string]> = [
      ['未做', heat.empty],
      ['部分', heat.partial],
      ['完成', heat.full],
      ['非训练日', heat.off],
    ];
    for (const [label, color] of expected) {
      const matches = screen.getAllByText(label);
      const text = matches[matches.length - 1];
      const swatch = text.parentElement
        ?.firstElementChild as HTMLElement | null;
      expect(swatch).not.toBeNull();
      expect(
        normColor(getComputedStyle(swatch as HTMLElement).backgroundColor),
      ).toBe(normColor(color));
    }

    const offMatches = screen.getAllByText('非训练日');
    const offText = offMatches[offMatches.length - 1];
    const offSwatch = offText.previousElementSibling as HTMLElement;
    expect(getComputedStyle(offSwatch).borderStyle).toBe('dashed');
  });

  it('does not crash with empty columns and keeps the legend', async () => {
    renderPage(<Heatmap columns={[]} mode="light" />);
    const chart = host();

    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getAllByRole('figure')).toHaveLength(1);
    expect(chart.style.aspectRatio).toBe('1 / 1.55');
    expect(screen.getByText('未做')).toBeInTheDocument();
    expect(screen.getByText('部分')).toBeInTheDocument();
    expect(screen.getByText('完成')).toBeInTheDocument();
    expect(screen.getByText('非训练日')).toBeInTheDocument();

    await waitFor(() => expect(chart.querySelector('svg')).not.toBeNull());
    expect(cellPaths(chart)).toHaveLength(0);
    expect(within(chart).queryByText(/^W\d+$/)).toBeNull();
  });

  it('rebuilds colors and cells when columns or mode change', async () => {
    const view = renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const chart = host();
    await waitFor(() => expect(cellPaths(chart)).toHaveLength(5));
    await waitFor(() => expect(hasFill(chart, HEAT.light.full)).toBe(true));

    const next: HeatColumn[] = [
      {
        week: 3,
        cells: [
          {
            id: '3-0',
            date: '2026-01-19',
            done: 2,
            total: 2,
            ratio: 1,
            today: false,
          },
        ],
      },
    ];
    view.rerender(
      <ThemeProvider>
        <Heatmap columns={next} mode="dark" />
      </ThemeProvider>,
    );

    const rebuilt = host();
    await waitFor(() => {
      expect(within(rebuilt).getByText('W3')).toBeInTheDocument();
      expect(within(rebuilt).queryByText('W1')).toBeNull();
    });
    await waitFor(() => expect(cellPaths(rebuilt)).toHaveLength(1));
    await waitFor(() => expect(hasFill(rebuilt, HEAT.dark.full)).toBe(true));
    expect(hasFill(rebuilt, HEAT.light.full)).toBe(false);
    expect(screen.getByText('2026-01-19 2/2')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '第 1 周' })).toBeNull();
  });
});
