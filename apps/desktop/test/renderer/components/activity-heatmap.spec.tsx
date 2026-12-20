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
import type { HeatKind } from '@vt/core';
import { describe, expect, it } from 'vitest';

function cell(
  id: string,
  date: string | null,
  done: number,
  total: number,
  today = false,
  kind?: HeatKind,
) {
  return {
    id,
    date,
    done,
    total,
    ratio: total ? done / total : 0,
    today,
    kind,
  };
}

const COLUMNS: HeatColumn[] = [
  {
    key: 'c1',
    week: 1,
    label: 'W1',
    cells: [
      cell('1-0', '2026-01-05', 1, 2),
      cell('1-1', '2026-01-06', 2, 2, true),
      cell('1-2', '2026-01-07', 0, 2),
      cell('1-3', null, 0, 0),
    ],
  },
  { key: 'c2', week: 2, label: 'W2', cells: [cell('2-0', '2026-01-12', 0, 3)] },
];

/** 六种 HeatKind 各一格，用来核对颜色与虚线语义 */
const KINDS = 'done partial missed empty rest idle'.split(' ') as HeatKind[];
const KIND_COLUMNS: HeatColumn[] = [
  {
    key: 'c8',
    week: 8,
    label: 'W8',
    cells: KINDS.map((kind, row) =>
      cell(
        '8-' + row,
        '2026-03-0' + (row + 1),
        kind === 'done' ? 2 : kind === 'partial' ? 1 : 0,
        kind === 'rest' || kind === 'idle' ? 0 : 2,
        false,
        kind,
      ),
    ),
  },
];

interface SpecMark {
  type: string;
  animate: boolean;
  encode: Record<string, string>;
  scale: Record<string, { type: string; domain: unknown[]; padding: number }>;
  style: Record<string, unknown>;
  axis: {
    x: Record<string, unknown> & { labelFormatter: (k: string) => string };
    y: false;
  };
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

const viewOf = (spec: G2Spec): SpecView => spec as unknown as SpecView;
const paletteOf = (mode: ColorMode): (typeof TOKENS)[ColorMode] => TOKENS[mode];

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
  if (parsed === null || expected === null) return false;
  return [1, 2, 3].every((i) => parsed[i] === expected[i]);
}

const host = (): HTMLElement =>
  screen.getByRole('figure', { name: '最近一年打卡热力图' });

// rough.js 把手绘形状包进 <g class="element" data-wrapgroup="1">，形状颜色落在该组上
function cellPaths(chart: HTMLElement): Element[] {
  return Array.from(chart.querySelectorAll('g.element[data-wrapgroup]'));
}

/** rough 插件分两步落色（组的 fill→hachure，再写组/path 的 stroke），中间可能隔一拍，取出现过的任意颜色判定是否已上色 */
const huesOf = (c: Element): string[] =>
  [c, ...Array.from(c.querySelectorAll('path'))]
    .flatMap((el) => [el.getAttribute('fill'), el.getAttribute('stroke')])
    .filter((v): v is string => Boolean(v) && v !== 'hachure' && v !== 'none');

const cellsOf = (paths: Element[], color: string) =>
  paths.filter((cell) => huesOf(cell).some((v) => sameHue(v, color)));

/** 等所有格都上色：给定各颜色的期望格数全部就位才算稳定 */
const waitPainted = (
  chart: HTMLElement,
  expected: Array<[string, number]>,
  total: number,
) =>
  waitFor(
    () => {
      const paths = cellPaths(chart);
      expect(paths).toHaveLength(total);
      for (const [color, n] of expected) {
        expect(cellsOf(paths, color)).toHaveLength(n);
      }
    },
    { timeout: 5000 },
  );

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
        ['W1', 3, null, '未来'],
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
      lineDash: [],
    });
    expect(off).toMatchObject({
      fill: heat.idle,
      stroke: token.colorBorderSecondary,
      lineDash: [4, 4],
    });
    expect(week2Empty).toMatchObject({
      fill: heat.empty,
      stroke: token.colorBorderSecondary,
      lineDash: [],
    });
    // 布局留白：只保留顶部周标签带与首尾标签的半宽，其余由格子矩阵铺满
    expect(view).toMatchObject({
      margin: 0,
      paddingTop: 24,
      paddingBottom: 0,
      paddingLeft: 12,
      paddingRight: 12,
    });
    const mark = view.children[0];
    expect(mark).toMatchObject({
      type: 'cell',
      animate: false,
      encode: { x: 'weekKey', y: 'row' },
      scale: { x: { domain: ['c1', 'c2'], padding: 0 } },
    });
    expect(mark.scale.y).toMatchObject({ domain: [0, 1, 2, 3], padding: 0 });
    expect([mark.style.radius, mark.style.inset]).toEqual([5, 2.5]);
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
    // 轴标签按列的 label 渲染：本轮开始前（label 为空）的列不显示周标签
    expect(mark.axis.x.labelFormatter('c1')).toBe('W1');
    expect(mark.axis.x.labelFormatter('c2')).toBe('W2');
    expect(mark.axis.x.labelFormatter('c0')).toBe('');
    expect(mark.tooltip.title).toEqual({ field: 'label' });
    // 必须是函数项：G2 的 cell tooltip 仅在存在自定义项时跳过 encode 的 x/y 回落
    expect(mark.tooltip.items).toHaveLength(1);
    const tooltipItem = mark.tooltip.items[0];
    expect(typeof tooltipItem).toBe('function');
    expect(tooltipItem(view.data[0])).toEqual({ name: '周次', value: 'W1' });
    expect(tooltipItem(view.data[4])).toEqual({ name: '周次', value: 'W2' });
  });
  it('maps each HeatKind to its own fill, stroke and dash', () => {
    const token = paletteOf('light');
    const heat = HEAT.light;
    const view = viewOf(buildHeatmapSpec(KIND_COLUMNS, 'light', token));
    const [done, partial, missed, empty, rest, idle] = view.data;
    expect(view.data.map((d) => d.label)).toEqual([
      '2026-03-01 2/2',
      '2026-03-02 1/2 部分完成',
      '2026-03-03 0/2 未完成',
      '2026-03-04 0/2 未开始',
      '2026-03-05 休息日',
      '2026-03-06 本轮前',
    ]);
    const border = token.colorBorderSecondary;
    expect([done, partial, missed, empty, rest, idle]).toMatchObject([
      { fill: heat.full, stroke: heat.full, lineDash: [] },
      { fill: heat.partial, stroke: heat.partial, lineDash: [] },
      { fill: heat.missed, stroke: heat.missed, lineDash: [] },
      { fill: heat.empty, stroke: border, lineDash: [] },
      { fill: heat.off, stroke: border, lineDash: [4, 4] },
      { fill: heat.idle, stroke: border, lineDash: [] },
    ]);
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
    const darkKinds = viewOf(buildHeatmapSpec(KIND_COLUMNS, 'dark', token));
    const h = HEAT.dark;
    expect(darkKinds.data.map((d) => d.fill)).toEqual([
      h.full,
      h.partial,
      h.missed,
      h.empty,
      h.off,
      h.idle,
    ]);
  });
  it('produces empty scales and data for empty columns or empty cell lists', () => {
    const token = paletteOf('light');
    const empty = viewOf(buildHeatmapSpec([], 'light', token));
    expect(empty.data).toEqual([]);
    expect(empty.children[0].scale.x.domain).toEqual([]);
    expect(empty.children[0].scale.y.domain).toEqual([]);
    const noCells = viewOf(
      buildHeatmapSpec(
        [{ key: 'c3', week: 3, label: 'W3', cells: [] }],
        'light',
        token,
      ),
    );
    expect(noCells.data).toEqual([]);
    expect(noCells.children[0].scale.x.domain).toEqual(['c3']);
    expect(noCells.children[0].scale.y.domain).toEqual([]);
  });
});
describe('Heatmap', () => {
  it('renders G2 week labels and keeps per-cell accessible names', async () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const chart = host();
    expect(chart).toHaveStyle({ width: '100%', aspectRatio: '2 / 5.5' });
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
    ).toEqual(['2026-01-05 1/2', '2026-01-06 2/2', '2026-01-07 0/2', '未来']);
    const week2 = screen.getByRole('group', { name: '第 2 周' });
    expect(within(week2).getByText('2026-01-12 0/3')).toBeInTheDocument();
  });
  it('paints partial, full/today, empty and idle cells', async () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const chart = host();
    const token = paletteOf('light');
    const heat = HEAT.light;
    // G2 异步落样式：等各状态的颜色都到位后再做精确断言
    await waitPainted(
      chart,
      [
        [heat.partial, 1],
        [heat.full, 1],
        [heat.empty, 2],
        [heat.idle, 1],
      ],
      5,
    );
    const paths = cellPaths(chart);
    const partial = cellsOf(paths, heat.partial);
    expect(normColor(partial[0].getAttribute('stroke') ?? '')).toBe(
      normColor(heat.partial),
    );
    expect(partial[0].getAttribute('stroke-dasharray')).toBe('');
    const fullToday = cellsOf(paths, heat.full);
    expect(normColor(fullToday[0].getAttribute('stroke') ?? '')).toBe(
      normColor(heat.today),
    );
    expect(fullToday[0].getAttribute('stroke-width')).toBe('2');
    for (const path of cellsOf(paths, heat.empty)) {
      expect(normColor(path.getAttribute('stroke') ?? '')).toBe(
        normColor(token.colorBorderSecondary),
      );
      expect(path.getAttribute('stroke-dasharray')).toBe('');
    }
    const idle = cellsOf(paths, heat.idle);
    expect(normColor(idle[0].getAttribute('stroke') ?? '')).toBe(
      normColor(token.colorBorderSecondary),
    );
    expect(idle[0].getAttribute('stroke-dasharray')).toBe('4,4');
  }, 20000);
  it('paints missed and rest kind cells in the rendered SVG', async () => {
    renderPage(<Heatmap columns={KIND_COLUMNS} mode="light" />);
    const chart = host();
    const heat = HEAT.light;
    // G2 异步落样式：等 missed 上色（休息日格是透明填充，靠虚线框辨认）
    await waitPainted(chart, [[heat.missed, 1]], 6);
    const paths = cellPaths(chart);
    const missed = cellsOf(paths, heat.missed)[0];
    expect(missed.getAttribute('stroke-dasharray')).toBe('');
    const dashed = paths.filter(
      (p) => p.getAttribute('stroke-dasharray') === '4,4',
    );
    expect(dashed).toHaveLength(1);
    expect(screen.getByRole('group', { name: '第 8 周' })).toHaveTextContent(
      '2026-03-05 休息日',
    );
  }, 20000);

  it('renders the six legend items with matching swatches', () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const heat = HEAT.light;
    const lastSwatch = (label: string) => {
      const all = screen.getAllByText(label);
      return all[all.length - 1].previousElementSibling as HTMLElement;
    };
    const expected: Array<[string, string]> = [
      ['完成', heat.full],
      ['部分', heat.partial],
      ['未完成', heat.missed],
      ['未开始', heat.empty],
      ['休息日', heat.off],
      ['本轮前 / 未来', heat.idle],
    ];
    for (const [label, color] of expected) {
      const swatch = lastSwatch(label);
      expect(swatch).toHaveAttribute('aria-hidden', 'true');
      expect(normColor(getComputedStyle(swatch).backgroundColor)).toBe(
        normColor(color),
      );
    }
    expect(getComputedStyle(lastSwatch('休息日')).borderStyle).toBe('dashed');
  });

  it('does not crash with empty columns and keeps the legend', async () => {
    renderPage(<Heatmap columns={[]} mode="light" />);
    const chart = host();
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getAllByRole('figure')).toHaveLength(1);
    expect(chart.style.aspectRatio).toBe('1 / 2.5');
    const legend = screen.getByRole('list', { name: '图例' });
    expect(within(legend).getAllByRole('listitem')).toHaveLength(6);
    await waitFor(() => expect(chart.querySelector('svg')).not.toBeNull());
    expect(cellPaths(chart)).toHaveLength(0);
    expect(within(chart).queryByText(/^W\d+$/)).toBeNull();
  });

  it('rebuilds colors and cells when columns or mode change', async () => {
    const view = renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const chart = host();
    await waitPainted(chart, [[HEAT.light.full, 1]], 5);
    const next: HeatColumn[] = [
      {
        key: 'c3',
        week: 3,
        label: 'W3',
        cells: [cell('3-0', '2026-01-19', 2, 2, false, 'done')],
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
    await waitPainted(rebuilt, [[HEAT.dark.full, 1]], 1);
    expect(cellsOf(cellPaths(rebuilt), HEAT.light.full)).toHaveLength(0);
    expect(screen.getByText('2026-01-19 2/2')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '第 1 周' })).toBeNull();
  });
});
