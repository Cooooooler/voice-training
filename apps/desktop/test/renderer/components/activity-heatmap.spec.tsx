import Heatmap, { type HeatColumn } from '@/components/Heatmap';
import { HEAT } from '@/theme';
import { renderPage } from '@test/support/utils';
import { screen, within } from '@testing-library/react';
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

function normColor(value: string): string {
  const probe = document.createElement('span');
  probe.style.color = value;
  const normalized = probe.style.color;
  return normalized === 'transparent' ? 'rgba(0, 0, 0, 0)' : normalized;
}

function cell(label: string): HTMLElement {
  return screen.getByRole('img', { name: label });
}

describe('Heatmap', () => {
  it('renders week labels, cells and title date done/total', () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);

    expect(screen.getByText('W1')).toBeInTheDocument();
    expect(screen.getByText('W2')).toBeInTheDocument();

    const partial = cell('2026-01-05 1/2');
    const fullToday = cell('2026-01-06 2/2');
    const empty = cell('2026-01-07 0/2');
    expect(partial).toHaveAttribute('title', '2026-01-05 1/2');
    expect(fullToday).toHaveAttribute('title', '2026-01-06 2/2');
    expect(empty).toHaveAttribute('title', '2026-01-07 0/2');

    const week1 = screen.getByRole('group', { name: '第 1 周' });
    const cells = within(week1).getAllByRole('img');
    expect(cells).toHaveLength(4);
    const off = cells[3];
    expect(off).toHaveAccessibleName('非训练日');
    expect(off).not.toHaveAttribute('title');
  });

  it('distinguishes today/partial/full/empty/off styles', () => {
    renderPage(<Heatmap columns={COLUMNS} mode="light" />);
    const heat = HEAT.light;

    const partial = cell('2026-01-05 1/2');
    const partialStyle = getComputedStyle(partial);
    expect(normColor(partialStyle.backgroundColor)).toBe(
      normColor(heat.partial),
    );
    expect(partialStyle.outlineStyle).toBe('none');

    const fullToday = cell('2026-01-06 2/2');
    const fullStyle = getComputedStyle(fullToday);
    expect(normColor(fullStyle.backgroundColor)).toBe(normColor(heat.full));
    expect(fullStyle.outlineStyle).toBe('solid');
    expect(fullStyle.outlineWidth).toBe('2px');
    expect(fullStyle.outlineOffset).toBe('1px');
    expect(normColor(fullStyle.outlineColor)).toBe(normColor(heat.today));

    const empty = cell('2026-01-07 0/2');
    const emptyStyle = getComputedStyle(empty);
    expect(normColor(emptyStyle.backgroundColor)).toBe(normColor(heat.empty));
    expect(emptyStyle.borderStyle).toBe('solid');
    expect(emptyStyle.outlineStyle).toBe('none');

    const week1 = screen.getByRole('group', { name: '第 1 周' });
    const off = within(week1).getByRole('img', { name: '非训练日' });
    const offStyle = getComputedStyle(off);
    expect(offStyle.borderStyle).toBe('dashed');
    expect(normColor(offStyle.backgroundColor)).toBe(normColor(heat.off));
    expect(offStyle.outlineStyle).toBe('none');

    const colors = [partial, fullToday, empty].map(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(new Set(colors).size).toBe(3);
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
      const text = screen.getByText(label);
      const item = text.parentElement;
      const swatch = item?.firstElementChild as HTMLElement | null;
      expect(swatch).not.toBeNull();
      expect(
        normColor(getComputedStyle(swatch as HTMLElement).backgroundColor),
      ).toBe(normColor(color));
    }

    const offText = screen.getByText('非训练日');
    const offSwatch = offText.previousElementSibling as HTMLElement;
    expect(getComputedStyle(offSwatch).borderStyle).toBe('dashed');
  });

  it('does not crash with empty columns and keeps the legend', () => {
    renderPage(<Heatmap columns={[]} mode="light" />);
    expect(screen.queryByText(/^W\d+$/)).toBeNull();
    expect(screen.queryAllByRole('img')).toHaveLength(0);
    expect(screen.getByText('未做')).toBeInTheDocument();
    expect(screen.getByText('部分')).toBeInTheDocument();
    expect(screen.getByText('完成')).toBeInTheDocument();
    expect(screen.getByText('非训练日')).toBeInTheDocument();
  });
});
