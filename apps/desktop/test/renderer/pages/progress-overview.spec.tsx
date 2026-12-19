import DimBars from '@/components/DimBars';
import { markAll } from '@/lib/store';
import ProgressPage from '@/pages/ProgressPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildPlan, findDay, parseISO, todayISO } from '@vt/core';
import type { Assessment, VTState } from '@vt/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
}));

describe('ProgressPage', () => {
  let vt: ReturnType<typeof installVt>;

  beforeEach(() => {
    localStorage.clear();
    resetStores();
    vt = installVt();
    navigate.mockReset();
  });

  /** 用应用自己的 testid 读统计块整段可见文本（去掉空白） */
  function statText(label: string): string {
    return (
      screen.getByTestId('stat-' + label).textContent?.replace(/\s/g, '') ?? ''
    );
  }

  /** 以今天为第一个训练日建计划（buildPlan 会按 trainingDays[0] 对齐起始日）。 */
  function statePlanFromToday(overrides: Partial<VTState> = {}): VTState {
    const today = todayISO();
    const dow = parseISO(today).getDay();
    const trainingDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => d >= dow);
    const plan = buildPlan({ startDate: today, trainingDays });
    return stateWithPlan({ plan, ...overrides });
  }

  const PREV: Assessment = {
    at: new Date(2026, 0, 10, 9, 30).getTime(),
    date: '2026-01-10',
    weekIndex: 2,
    self: { size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 },
    f0: null,
    goals: ['日常对话'],
    note: '第一次',
    recording: 'W02/first.webm',
  };

  const CUR: Assessment = {
    ...PREV,
    at: new Date(2026, 1, 14, 10, 5).getTime(),
    date: '2026-02-14',
    weekIndex: 6,
    self: { size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 },
    note: '第二次',
  };

  it('无 plan 时显示空态，点「去做基线」跳转 /assess', async () => {
    const user = userEvent.setup();
    renderPage(<ProgressPage />);

    expect(
      screen.getByText('还没有路线，先去「复评」做基线。'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '去做基线' }));

    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
  });

  it('有 plan 时渲染 12 周热力图、累计统计、逐日明细与每周说明', () => {
    const initial = stateWithPlan();
    resetStores(initial);
    renderPage(<ProgressPage />);

    const plan = initial.plan;
    expect.assert(plan, 'plan should exist');
    let totalDays = 0;
    let totalItems = 0;
    plan.weeks.forEach((w) =>
      w.days.forEach((d) => {
        totalDays += 1;
        totalItems += d.items.length;
      }),
    );

    expect(screen.getByText('12 周打卡热力图')).toBeInTheDocument();
    for (let i = 1; i <= 12; i++) {
      expect(screen.getAllByText('W' + i).length).toBeGreaterThanOrEqual(1);
    }
    ['未做', '部分', '完成', '非训练日'].forEach((label) => {
      expect(screen.getByText(label)).toBeInTheDocument();
    });

    expect(statText('完整打卡天数')).toBe('完整打卡天数0/' + totalDays);
    expect(statText('练习项完成')).toBe('练习项完成0/' + totalItems);
    expect(statText('累计训练分钟')).toBe('累计训练分钟0');
    expect(statText('当前连续天数')).toBe('当前连续天数0');
    expect(screen.getByText('还没有评估记录。')).toBeInTheDocument();

    expect(screen.getByText('逐日明细')).toBeInTheDocument();
    expect(screen.getByText(plan.weeks[0].days[0].date)).toBeInTheDocument();
    expect(screen.getByText('每周为什么这样排')).toBeInTheDocument();
    expect(screen.getByText(plan.weeks[0].why)).toBeInTheDocument();
  });

  it('有两次评估时展示「来自 2 次评估」与五维差值', () => {
    resetStores(
      stateWithPlan({
        assessments: [PREV, CUR],
        scores: {
          size: 70,
          pitch: 60,
          melody: 45,
          artic: 55,
          comfort: 65,
        },
      }),
    );
    renderPage(<ProgressPage />);

    expect(screen.getByText(/来自 2 次评估/)).toBeInTheDocument();
    expect(screen.getByText('70 ↑20')).toBeInTheDocument();
    expect(screen.getByText('60 ↑10')).toBeInTheDocument();
    expect(screen.getByText('45 ↓5')).toBeInTheDocument();
    expect(screen.getByText('55 ↑5')).toBeInTheDocument();
    expect(screen.getByText('65 ↑5')).toBeInTheDocument();
  });

  it('分页为页码式 Pagination：当前页高亮、点击页码切页、首页禁用上一页', async () => {
    const user = userEvent.setup();
    const initial = stateWithPlan();
    resetStores(initial);
    renderPage(<ProgressPage />);

    const plan = initial.plan;
    expect.assert(plan, 'plan should exist');
    const nav = screen.getByRole('navigation', { name: '分页' });
    expect(within(nav).getByRole('link', { name: '1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: '上一页' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(
      within(nav).getByRole('link', { name: '下一页' }),
    ).not.toHaveAttribute('aria-disabled');
    expect(within(nav).getAllByRole('link').length).toBeGreaterThanOrEqual(8);
    expect(screen.getByText(plan.weeks[0].days[0].date)).toBeInTheDocument();

    await user.click(within(nav).getByRole('link', { name: '2' }));
    expect(within(nav).getByRole('link', { name: '2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: '1' })).not.toHaveAttribute(
      'aria-current',
    );
    const secondPageFirst =
      plan.weeks.flatMap((w) => w.days.map((d) => d.date))[15] ?? '';
    expect(secondPageFirst).not.toBe('');
    expect(screen.getByText(secondPageFirst)).toBeInTheDocument();
    expect(screen.queryByText(plan.weeks[0].days[0].date)).toBeNull();
  });

  it('完成当天全部打卡后累计统计、明细与热力图比例更新', async () => {
    const initial = statePlanFromToday();
    resetStores(initial);
    renderPage(<ProgressPage />);

    const plan = initial.plan;
    expect.assert(plan, 'plan should exist');
    let totalDays = 0;
    let totalItems = 0;
    plan.weeks.forEach((w) =>
      w.days.forEach((d) => {
        totalDays += 1;
        totalItems += d.items.length;
      }),
    );
    const today = todayISO();
    const day = findDay(plan, today);
    expect.assert(day, 'today should be a training day');
    const minutes = day.items.reduce((a, b) => a + b.min, 0);
    const n = day.items.length;

    expect(statText('完整打卡天数')).toBe('完整打卡天数0/' + totalDays);
    expect(statText('练习项完成')).toBe('练习项完成0/' + totalItems);
    expect(statText('累计训练分钟')).toBe('累计训练分钟0');
    expect(statText('当前连续天数')).toBe('当前连续天数0');
    expect(screen.getByText(`${today} 0/${n}`)).toBeInTheDocument();

    act(() => {
      markAll(day);
    });

    await waitFor(() =>
      expect(statText('完整打卡天数')).toBe('完整打卡天数1/' + totalDays),
    );
    expect(statText('练习项完成')).toBe('练习项完成' + n + '/' + totalItems);
    expect(statText('累计训练分钟')).toBe('累计训练分钟' + minutes);
    expect(statText('当前连续天数')).toBe('当前连续天数1');
    expect(screen.getByText(`${today} ${n}/${n}`)).toBeInTheDocument();
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());

    const row = screen.getByText(`${today} · 今天`).closest('tr');
    expect.assert(row, 'today row should exist');
    expect(within(row).getByText(`${n}/${n}`)).toBeInTheDocument();
    expect(within(row).getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
  });
});

describe('DimBars', () => {
  const LABELS = ['共鸣/音色', '音高', '语调旋律', '咬字口型', '舒适与耐力'];

  function valueOf(label: string): string {
    const row = screen.getByText(label).parentElement;
    return row?.lastElementChild?.textContent ?? '';
  }

  it('renders all five dimension labels and treats missing scores as 0', () => {
    const { container } = renderPage(
      <DimBars scores={{ size: 40, pitch: 65 }} prev={null} mode="light" />,
    );

    for (const label of LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(valueOf('共鸣/音色')).toBe('40');
    expect(valueOf('音高')).toBe('65');
    expect(valueOf('语调旋律')).toBe('0');
    expect(valueOf('咬字口型')).toBe('0');
    expect(valueOf('舒适与耐力')).toBe('0');
    expect(container.textContent).not.toContain('↑');
    expect(container.textContent).not.toContain('↓');
    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(5);
    for (const bar of bars) {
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

  it('shows ↑diff when prev is lower and ↓diff when prev is higher', () => {
    renderPage(
      <DimBars
        scores={{ size: 80, pitch: 65.4, melody: 50, artic: 40, comfort: 70 }}
        prev={{ size: 60, pitch: 50, melody: 70, artic: 45 }}
        mode="light"
      />,
    );

    expect(valueOf('共鸣/音色')).toBe('80 ↑20');
    expect(valueOf('音高')).toBe('65.4 ↑15');
    expect(valueOf('语调旋律')).toBe('50 ↓20');
    expect(valueOf('咬字口型')).toBe('40 ↓5');
    expect(valueOf('舒适与耐力')).toBe('70');
  });

  it('shows no arrow when prev equals current scores', () => {
    const { container } = renderPage(
      <DimBars
        scores={{ size: 50, pitch: 40, melody: 30, artic: 20, comfort: 60 }}
        prev={{ size: 50, pitch: 40, melody: 30, artic: 20, comfort: 60 }}
        mode="light"
      />,
    );

    expect(valueOf('共鸣/音色')).toBe('50');
    expect(valueOf('音高')).toBe('40');
    expect(valueOf('语调旋律')).toBe('30');
    expect(valueOf('咬字口型')).toBe('20');
    expect(valueOf('舒适与耐力')).toBe('60');
    expect(container.textContent).not.toContain('↑');
    expect(container.textContent).not.toContain('↓');
  });

  it('shows no arrow when the rounded delta is zero', () => {
    const { container } = renderPage(
      <DimBars
        scores={{ size: 50.4, pitch: 49.6, melody: 50, artic: 50, comfort: 50 }}
        prev={{ size: 50, pitch: 50, melody: 50.4, artic: 49.6, comfort: 50 }}
        mode="light"
      />,
    );

    expect(valueOf('共鸣/音色')).toBe('50.4');
    expect(valueOf('音高')).toBe('49.6');
    expect(valueOf('语调旋律')).toBe('50');
    expect(valueOf('咬字口型')).toBe('50');
    expect(valueOf('舒适与耐力')).toBe('50');
    expect(container.textContent).not.toContain('↑');
    expect(container.textContent).not.toContain('↓');
  });
});
