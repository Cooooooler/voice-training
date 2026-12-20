import DimBars from '@/components/DimBars';
import type { HeatColumn } from '@/components/Heatmap';
import { HeatmapLegend } from '@/components/heatmap/HeatmapLegend';
import { HeatmapScreenReader } from '@/components/heatmap/HeatmapScreenReader';
import { renderPage } from '@test/support/utils';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

const COLUMNS: HeatColumn[] = [
  {
    key: 'c1',
    week: 1,
    label: 'W1',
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
        date: null,
        done: 0,
        total: 0,
        ratio: 0,
        today: false,
      },
    ],
  },
  {
    key: 'c2',
    week: 2,
    label: 'W2',
    cells: [
      {
        id: '2-0',
        date: '2026-01-12',
        done: 2,
        total: 2,
        ratio: 1,
        today: false,
      },
    ],
  },
];

describe('visualization a11y', () => {
  it('DimBars 为每个进度条补上维度名称并保留读数语义', () => {
    renderPage(
      <DimBars
        scores={{ size: 40, pitch: 65, melody: 30, artic: 20, comfort: 10 }}
        prev={null}
        mode="light"
      />,
    );

    const expected: Array<[string, string]> = [
      ['共鸣/音色', '40'],
      ['音高', '65'],
      ['语调旋律', '30'],
      ['咬字口型', '20'],
      ['舒适与耐力', '10'],
    ];
    for (const [label, value] of expected) {
      const row = screen.getByText(label).parentElement as HTMLElement;
      const bar = within(row).getByRole('progressbar', { name: label });
      expect(bar).toHaveAttribute('aria-valuenow', value);
      expect(bar).toHaveAttribute('aria-valuemin', '0');
      expect(bar).toHaveAttribute('aria-valuemax', '100');
      const indicator = bar.querySelector<HTMLElement>(
        '[data-slot="progress-indicator"]',
      );
      expect(indicator).not.toBeNull();
      expect(indicator?.querySelector('svg.vt-sketch-svg')).not.toBeNull();
      expect(
        indicator?.querySelector('.vt-sketch-wash')?.getAttribute('d'),
      ).toBeTruthy();
      expect(indicator?.style.getPropertyValue('--vt-sketch-fill')).not.toBe(
        '',
      );
    }
  });

  it('DimBars 缺失维度按 0 呈现且仍带可访问名称', () => {
    renderPage(<DimBars scores={{}} prev={null} mode="dark" />);
    const names = screen
      .getAllByRole('progressbar')
      .map((bar) => bar.getAttribute('aria-label'));
    expect(names).toEqual([
      '共鸣/音色',
      '音高',
      '语调旋律',
      '咬字口型',
      '舒适与耐力',
    ]);
    for (const bar of screen.getAllByRole('progressbar')) {
      expect(bar).toHaveAttribute('aria-valuenow', '0');
    }
  });

  it('HeatmapLegend 暴露列表语义、六项图例与装饰色块', () => {
    renderPage(<HeatmapLegend mode="light" />);
    const list = screen.getByRole('list', { name: '图例' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '完成',
      '部分',
      '未完成',
      '未开始',
      '休息日',
      '本轮前 / 未来',
    ]);
    for (const item of items) {
      const swatch = item.firstElementChild as HTMLElement;
      expect(swatch).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('HeatmapScreenReader 保留按周分组与逐格文案', () => {
    renderPage(<HeatmapScreenReader columns={COLUMNS} />);
    const week1 = screen.getByRole('group', { name: '第 1 周' });
    expect(
      Array.from(week1.querySelectorAll('span')).map((s) => s.textContent),
    ).toEqual(['W1', '2026-01-05 1/2', '未来']);
    expect(screen.getByRole('group', { name: '第 2 周' })).toHaveTextContent(
      'W22026-01-12 2/2',
    );
  });

  it('HeatmapScreenReader 空数据时不渲染周分组', () => {
    renderPage(<HeatmapScreenReader columns={[]} />);
    expect(screen.queryByRole('group')).toBeNull();
  });
});
