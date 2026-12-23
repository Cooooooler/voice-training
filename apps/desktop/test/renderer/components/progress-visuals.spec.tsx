import RadarScores, {
  buildRadarSpec,
  clampScore,
} from '@/components/charts/RadarScores';
import { ROUGH_STYLE } from '@/components/charts/rough';
import { PaginationBar } from '@/components/PaginationBar';
import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import { TOKENS } from '@/theme';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RecordingItem } from '@vt/shared';
import { describe, expect, it, vi } from 'vitest';

const LABELS = ['共鸣/音色', '音高', '语调旋律', '咬字口型', '舒适与耐力'];

function radar(): HTMLElement {
  return screen.getByRole('figure');
}

describe('RadarScores', () => {
  it('渲染五维标签与带分数摘要的 figure，缺失值按 0', async () => {
    renderPage(
      <RadarScores
        scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
        prev={null}
        mode="light"
      />,
    );

    const figure = radar();
    expect(figure).toHaveAttribute('aria-label');
    expect(figure.getAttribute('aria-label')).toContain(
      '五维能力雷达图：共鸣/音色 70',
    );
    expect(figure.getAttribute('aria-label')).toContain('舒适与耐力 65');
    for (const label of LABELS) {
      expect(await screen.findByText(label)).toBeInTheDocument();
    }
    await waitFor(() => {
      expect(figure.querySelector('svg')).not.toBeNull();
    });
    expect(figure.querySelectorAll('g.element')).toHaveLength(7);
    expect(figure.querySelector('[data-slot="radar-ring"]')).toBeNull();
    expect(figure.querySelector('[data-slot="radar-prev"]')).toBeNull();
    expect(document.querySelector('[data-slot="radar-scores"]')).not.toBeNull();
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
    expect(clampScore(120)).toBe(100);
    expect(clampScore(-5)).toBe(0);
    expect(clampScore('80')).toBe(0);
    expect(clampScore(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('有上次分数时叠加上次虚线轮廓、图例与摘要', async () => {
    renderPage(
      <RadarScores
        scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
        prev={{ size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 }}
        mode="light"
      />,
    );

    const figure = radar();
    expect(figure.getAttribute('aria-label')).toContain('上次：共鸣/音色 50');
    expect(screen.getByText('上次')).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="radar-legend-prev"]'),
    ).not.toBeNull();
    expect(await screen.findByText(LABELS[0])).toBeInTheDocument();
    await waitFor(() => {
      expect(figure.querySelector('svg')).not.toBeNull();
    });
    expect(figure.querySelectorAll('g.element')).toHaveLength(8);

    const spec = buildRadarSpec(
      [70, 60, 45, 55, 65],
      [50, 50, 50, 50, 60],
      'light',
      TOKENS.light,
    ) as {
      tooltip?: unknown;
      interaction?: { tooltip?: unknown };
      children?: Array<{ type?: string; style?: Record<string, unknown> }>;
    };
    expect(spec.tooltip).toBe(false);
    expect(spec.interaction?.tooltip).toBe(false);
    const marks = spec.children ?? [];
    expect(marks.map((m) => m.type)).toEqual(['area', 'line', 'line', 'point']);
    const prevLine = marks[1];
    expect(prevLine.style?.lineDash).toEqual([4, 4]);
    for (const mark of marks) {
      expect(mark.style?.seed).toBe(ROUGH_STYLE.seed);
    }
  });

  it('悬停显示自绘 tooltip（维度名 + 本次/上次），移出或失焦后消失', async () => {
    const rect = {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 320,
      bottom: 260,
      width: 320,
      height: 260,
      toJSON: () => ({}),
    } as DOMRect;
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(rect);
    try {
      renderPage(
        <RadarScores
          scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
          prev={{ size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 }}
          mode="light"
        />,
      );
      const figure = radar();
      await screen.findByText(LABELS[0]);
      expect(screen.queryByRole('tooltip')).toBeNull();

      // 正上方 → 第一维（共鸣/音色）
      fireEvent.pointerMove(figure, { clientX: 160, clientY: 20 });
      const tip = screen.getByRole('tooltip');
      // 与 Tooltip 同一套手绘气泡：纸面铺底 + 墨色描边，不再是规整直边框
      expect(tip).toHaveClass(
        'vt-sketch-host',
        'vt-sketch-ink-border',
        'vt-sketch-tooltip',
      );
      expect(tip.querySelector('svg.vt-sketch-svg')).not.toBeNull();
      expect(
        tip.querySelector('.vt-sketch-wash')?.getAttribute('d'),
      ).toBeTruthy();
      expect(
        tip.querySelector('.vt-sketch-stroke')?.getAttribute('d'),
      ).toBeTruthy();
      expect(tip).toHaveTextContent('共鸣/音色');
      expect(tip).toHaveTextContent('本次');
      expect(tip).toHaveTextContent('70');
      expect(tip).toHaveTextContent('上次');
      expect(tip).toHaveTextContent('50');
      expect(tip.textContent).not.toMatch(/value|series|dim/);

      fireEvent.mouseLeave(figure);
      expect(screen.queryByRole('tooltip')).toBeNull();

      // 右侧 → 第二维（音高），随后指针移出
      fireEvent.pointerMove(figure, { clientX: 310, clientY: 130 });
      expect(screen.getByRole('tooltip')).toHaveTextContent('音高');
      fireEvent.pointerLeave(figure);
      expect(screen.queryByRole('tooltip')).toBeNull();

      fireEvent.pointerMove(figure, { clientX: 160, clientY: 20 });
      expect(screen.getByRole('tooltip')).toBeInTheDocument();
      fireEvent.blur(window);
      expect(screen.queryByRole('tooltip')).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('无上次分数时 tooltip 不显示「上次」，左上方向也归到最近维度', async () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 320,
        bottom: 260,
        width: 320,
        height: 260,
        toJSON: () => ({}),
      } as DOMRect);
    try {
      renderPage(
        <RadarScores
          scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
          prev={null}
          mode="light"
        />,
      );
      const figure = radar();
      await screen.findByText(LABELS[0]);
      // 左上方 → atan2 给出负角，rel 回补 360 后落到第五维（舒适与耐力）
      fireEvent.pointerMove(figure, { clientX: 20, clientY: 20 });
      const tip = screen.getByRole('tooltip');
      expect(tip).toHaveTextContent(LABELS[4]);
      expect(tip).toHaveTextContent('本次');
      expect(tip).not.toHaveTextContent('上次');
    } finally {
      spy.mockRestore();
    }
  });

  it('容器尺寸为零时忽略指针移动，不展示 tooltip', async () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
        toJSON: () => ({}),
      } as DOMRect);
    try {
      renderPage(
        <RadarScores
          scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
          prev={null}
          mode="dark"
        />,
      );
      const figure = radar();
      await screen.findByText(LABELS[0]);
      fireEvent.pointerMove(figure, { clientX: 160, clientY: 20 });
      expect(screen.queryByRole('tooltip')).toBeNull();
    } finally {
      spy.mockRestore();
    }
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
      rel: 'R01/W01/r' + String(i + 1).padStart(2, '0') + '.webm',
      round: 'R01',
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
        inUse={{}}
        onAnalyze={vi.fn()}
        aiAnalyzingRel={null}
        onAiAnalyze={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText('R01/W01/r01.webm')).toBeInTheDocument();
    expect(screen.queryByText('R01/W01/r11.webm')).toBeNull();
    const nav = screen.getByRole('navigation', { name: '分页' });
    await user.click(within(nav).getByRole('link', { name: '2' }));
    expect(screen.getByText('R01/W01/r11.webm')).toBeInTheDocument();
    expect(screen.queryByText('R01/W01/r01.webm')).toBeNull();
    expect(within(nav).getByRole('link', { name: '2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
