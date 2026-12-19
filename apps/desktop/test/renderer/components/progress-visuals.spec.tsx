import RadarScores from '@/components/charts/RadarScores';
import { PaginationBar } from '@/components/PaginationBar';
import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import { renderPage } from '@test/support/utils';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RecordingItem } from '@vt/shared';
import { describe, expect, it, vi } from 'vitest';

const LABELS = ['共鸣/音色', '音高', '语调旋律', '咬字口型', '舒适与耐力'];

function radar(): HTMLElement {
  return screen.getByRole('img');
}

describe('RadarScores', () => {
  it('渲染五维标签与带分数摘要的 img，缺失值按 0', () => {
    renderPage(
      <RadarScores
        scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
        prev={null}
        mode="light"
      />,
    );

    const svg = radar();
    expect(svg).toHaveAttribute('aria-label');
    expect(svg.getAttribute('aria-label')).toContain('共鸣/音色 70');
    expect(svg.getAttribute('aria-label')).toContain('舒适与耐力 65');
    for (const label of LABELS) {
      expect(within(svg).getByText(label)).toBeInTheDocument();
    }
    expect(svg.querySelectorAll('[data-slot="radar-ring"]')).toHaveLength(4);
    expect(svg.querySelectorAll('[data-slot="radar-point"]')).toHaveLength(5);
    expect(svg.querySelector('[data-slot="radar-prev"]')).toBeNull();
    expect(screen.queryByText('上次')).not.toBeInTheDocument();
    expect(screen.getByText('本次')).toBeInTheDocument();
  });

  it('缺失与非数字分数按 0 处理，越界钳制到 0-100', () => {
    const weird = {
      size: 150,
      pitch: -20,
      melody: Number.NaN,
      comfort: 49.96,
    } as Record<string, number>;
    renderPage(<RadarScores scores={weird} prev={null} mode="dark" />);

    const label = radar().getAttribute('aria-label') ?? '';
    expect(label).toContain('共鸣/音色 100');
    expect(label).toContain('音高 0');
    expect(label).toContain('语调旋律 0');
    expect(label).toContain('咬字口型 0');
    expect(label).toContain('舒适与耐力 50');
  });

  it('有上次分数时叠加上次虚线轮廓、图例与摘要', () => {
    renderPage(
      <RadarScores
        scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
        prev={{ size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 }}
        mode="light"
      />,
    );

    const svg = radar();
    const prev = svg.querySelector('[data-slot="radar-prev"]');
    expect(prev).not.toBeNull();
    expect(prev).toHaveAttribute('stroke-dasharray', '4 4');
    expect(svg.querySelector('[data-slot="radar-current"]')).not.toBeNull();
    expect(svg.getAttribute('aria-label')).toContain('上次：共鸣/音色 50');
    expect(screen.getByText('上次')).toBeInTheDocument();
  });
});

describe('PaginationBar', () => {
  it('只有一页时不渲染', () => {
    renderPage(<PaginationBar page={1} pageCount={1} onPageChange={vi.fn()} />);
    expect(screen.queryByRole('navigation', { name: '分页' })).toBeNull();
  });

  it('页码点击跳转，当前页标记 aria-current，首页时上一页禁用', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    renderPage(
      <PaginationBar page={1} pageCount={4} onPageChange={onPageChange} />,
    );

    const nav = screen.getByRole('navigation', { name: '分页' });
    expect(within(nav).getByRole('link', { name: '上一页' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(nav).getByRole('link', { name: '1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      within(nav).getByRole('link', { name: '下一页' }),
    ).not.toHaveAttribute('aria-disabled');

    await user.click(within(nav).getByRole('link', { name: '3' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    await user.click(within(nav).getByRole('link', { name: '下一页' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
    await user.click(within(nav).getByRole('link', { name: '上一页' }));
    expect(onPageChange).toHaveBeenCalledTimes(2);
  });

  it('末页时下一页禁用，页数多时首末页与省略号并存', () => {
    const onPageChange = vi.fn();
    const { rerender } = renderPage(
      <PaginationBar page={12} pageCount={12} onPageChange={onPageChange} />,
    );

    let nav = screen.getByRole('navigation', { name: '分页' });
    expect(within(nav).getByRole('link', { name: '1' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: '12' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: '下一页' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(
      nav.querySelectorAll('[data-slot="pagination-ellipsis"]').length,
    ).toBeGreaterThanOrEqual(1);
    expect(within(nav).queryByRole('link', { name: '6' })).toBeNull();

    rerender(
      <PaginationBar page={1} pageCount={12} onPageChange={onPageChange} />,
    );
    nav = screen.getByRole('navigation', { name: '分页' });
    expect(within(nav).getByRole('link', { name: '2' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: '4' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: '11' })).toBeNull();
  });
});

describe('RecordingLibraryCard 分页', () => {
  function items(count: number): RecordingItem[] {
    return Array.from({ length: count }, (_, i) => ({
      rel: 'W01/r' + String(i + 1).padStart(2, '0') + '.webm',
      week: 'W01',
      size: 2048,
      mtime: 1,
    }));
  }

  it('点击页码切到第二页并高亮当前页', async () => {
    const user = userEvent.setup();
    renderPage(
      <RecordingLibraryCard
        items={items(25)}
        sources={{}}
        loading={false}
        error={null}
        onAnalyze={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText('W01/r01.webm')).toBeInTheDocument();
    expect(screen.queryByText('W01/r11.webm')).toBeNull();
    const nav = screen.getByRole('navigation', { name: '分页' });
    await user.click(within(nav).getByRole('link', { name: '2' }));
    expect(screen.getByText('W01/r11.webm')).toBeInTheDocument();
    expect(screen.queryByText('W01/r01.webm')).toBeNull();
    expect(within(nav).getByRole('link', { name: '2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
