import DimBars from '@/components/DimBars';
import { flushNow, vtStore } from '@/lib/store';
import ProgressPage from '@/pages/ProgressPage';
import {
  installVt,
  renderPage,
  resetStores,
  seedDayDone,
  stateWithPlan,
} from '@test/support/utils';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  allDays,
  buildPlan,
  completeDay,
  DEFAULT_SCORES,
  findDay,
  heatYear,
  parseISO,
  PHASES,
  ROUND_DAYS,
  todayISO,
  toISO,
} from '@vt/core';
import type { Assessment, Plan } from '@vt/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
}));

/** 用 buildPlan + 逐日 completeDay 滚动出 count 个训练日（最后一天落在今天），跨第 1/2 阶段 */
function rollingPlan(count: number): Plan {
  const start = parseISO(todayISO());
  start.setDate(start.getDate() - (count - 1));
  const plan = buildPlan({
    startDate: toISO(start),
    restDays: 2,
    minutes: 20,
    scores: { ...DEFAULT_SCORES },
    round: 2,
  });
  while (allDays(plan).length < count) {
    completeDay(plan, plan.scores, allDays(plan).at(-1)!.date);
  }
  return plan;
}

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

  const BASELINE: Assessment = {
    kind: 'baseline',
    at: new Date(2026, 0, 10, 9, 30).getTime(),
    date: '2026-01-10',
    round: 1,
    week: 2,
    self: { size: 50, pitch: 50, melody: 50, artic: 50, comfort: 60 },
    f0: null,
    goals: ['日常对话'],
    note: '第一次',
    recording: 'R01/W02/first.webm',
  };

  const CUR: Assessment = {
    ...BASELINE,
    kind: 'review',
    at: new Date(2026, 1, 14, 10, 5).getTime(),
    date: '2026-02-14',
    week: 6,
    dayIndex: 6,
    self: { size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 },
    note: '第二次',
  };

  it('无 plan 时显示空态，点「去做基线」跳转 /assess', async () => {
    const user = userEvent.setup();
    renderPage(<ProgressPage />);

    expect(
      screen.getByText('还没有路线，先去「基线」做基线。'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '去做基线' }));

    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
  });

  it('页头显示轮次与天数，热力图改为最近一年，统计与余量齐全', async () => {
    const initial = stateWithPlan();
    resetStores(initial);
    renderPage(<ProgressPage />);

    const plan = initial.plan;
    expect.assert(plan, 'plan should exist');
    const totalItems = allDays(plan).reduce((n, d) => n + d.items.length, 0);
    const today = todayISO();

    expect(
      screen.getByText('第 1 轮 · 已完成 0 天，还有 100 天课程哦'),
    ).toBeInTheDocument();
    expect(statText('完整打卡天数')).toBe('完整打卡天数0/' + ROUND_DAYS);
    expect(statText('练习项完成')).toBe('练习项完成0/' + totalItems);
    expect(statText('累计训练分钟')).toBe('累计训练分钟0');
    expect(statText('当前连续天数')).toBe('当前连续天数0');
    expect(statText('本轮余量')).toBe('本轮余量本周可休息2天·本周未完成0');

    expect(screen.queryByText('最近一年打卡热力图')).toBeNull();
    expect(
      await screen.findByRole('figure', { name: '最近一年打卡热力图' }),
    ).toBeInTheDocument();
    const weeks = heatYear(initial, today);
    expect(weeks.length).toBeGreaterThanOrEqual(52);
    // 热力图周号相对本轮基线周：基线周之前的列 week<=0、label 为空，只有本周标 W1
    expect(weeks.at(-1)).toMatchObject({ week: 1, label: 'W1' });
    expect(await screen.findAllByText('W1')).not.toHaveLength(0);
    expect(screen.queryByText('W2')).toBeNull();
    for (const label of [
      '完成',
      '部分',
      '未完成（休息日）',
      '未开始',
      '本轮前',
    ]) {
      expect(await screen.findByText(label)).toBeInTheDocument();
    }
    expect(screen.queryByText('未来')).toBeNull();
    expect(screen.getByText('还没有评估记录。')).toBeInTheDocument();
  });

  it('逐日明细基于 plan.weeks：含训练日列、15 条分页，说明按阶段与周分组', () => {
    const initial = stateWithPlan({ plan: rollingPlan(20) });
    resetStores(initial);
    renderPage(<ProgressPage />);

    const plan = initial.plan;
    expect.assert(plan, 'plan should exist');
    // rollingPlan 生成了 20 个训练日，但只有经 completeDay 锁定的前 19 天算完成
    expect(
      screen.getByText('第 2 轮 · 已完成 19 天，还有 81 天课程哦'),
    ).toBeInTheDocument();

    expect(screen.getByText('逐日明细')).toBeInTheDocument();
    const headers = screen
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(headers).toEqual([
      '日期',
      '训练日',
      '周次',
      '阶段',
      '完成项',
      '进度',
      '分钟',
      '备注',
    ]);

    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(16);
    const days = allDays(plan);
    expect(within(rows[1]).getByText(days[0].date)).toBeInTheDocument();
    expect(within(rows[1]).getByText('第 1 天')).toBeInTheDocument();
    expect(within(rows[15]).getByText('第 15 天')).toBeInTheDocument();
    expect(within(table).queryByText('第 16 天')).toBeNull();

    expect(screen.getByText('每周为什么这样排')).toBeInTheDocument();
    expect(screen.getAllByText(PHASES[0].name).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getByText(PHASES[0].goal)).toBeInTheDocument();
    expect(screen.getAllByText(PHASES[1].name).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getByText(PHASES[1].goal)).toBeInTheDocument();
    expect(screen.queryByText(PHASES[2].goal)).toBeNull();
    const firstWeek = plan.weeks[0].week;
    const inWeek = plan.weeks[0].days;
    const head = inWeek[0];
    const tail = inWeek[inWeek.length - 1];
    const range =
      head.dayIndex === tail.dayIndex
        ? '第 ' + head.dayIndex + ' 天'
        : '第 ' + head.dayIndex + '–' + tail.dayIndex + ' 天';
    const span =
      head.date === tail.date ? head.date : head.date + '–' + tail.date;
    const weekLine = 'W' + firstWeek + ' · ' + range + ' · ' + span;
    expect(screen.getByText(weekLine)).toBeInTheDocument();
  });

  it('分页为页码式 Pagination：当前页高亮、点击页码切页、首页禁用上一页', async () => {
    const user = userEvent.setup();
    const initial = stateWithPlan({ plan: rollingPlan(20) });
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
    expect(within(nav).getByRole('link', { name: '2' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: '3' })).toBeNull();
    const days = allDays(plan);
    expect(screen.getByText(days[0].date)).toBeInTheDocument();

    await user.click(within(nav).getByRole('link', { name: '2' }));
    expect(within(nav).getByRole('link', { name: '2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: '1' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByText(days[15].date)).toBeInTheDocument();
    expect(screen.getByText('第 20 天')).toBeInTheDocument();
    expect(screen.queryByText(days[0].date)).toBeNull();
  });

  it('有两次评估时展示「来自 2 次评估」与五维差值', () => {
    resetStores(
      stateWithPlan({
        assessments: [BASELINE, CUR],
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

  it('逐日明细可按周筛选：选中某周只显示该周训练日，切回全部周恢复并重置页码', async () => {
    const user = userEvent.setup();
    const initial = stateWithPlan({ plan: rollingPlan(20) });
    resetStores(initial);
    renderPage(<ProgressPage />);

    const plan = initial.plan;
    expect.assert(plan, 'plan should exist');
    const weeks = plan.weeks.map((w) => w.week);
    expect(weeks.length).toBeGreaterThan(1);
    const target = weeks[1];
    const inWeek = plan.weeks[1].days;

    const trigger = screen.getByRole('combobox', { name: '按周筛选' });
    expect(trigger).toHaveTextContent('全部周');
    await user.click(trigger);
    await user.click(await screen.findByRole('option', { name: 'W' + target }));

    await waitFor(() => expect(trigger).toHaveTextContent('W' + target));
    const table = screen.getByRole('table');
    const shown = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.textContent ?? '');
    expect(shown).toHaveLength(Math.min(inWeek.length, 15));
    for (const d of inWeek.slice(0, 15)) {
      expect(
        within(table).getByText('第 ' + d.dayIndex + ' 天'),
      ).toBeInTheDocument();
    }
    const others = plan.weeks
      .filter((w) => w.week !== target)
      .flatMap((w) => w.days);
    for (const d of others) {
      expect(within(table).queryByText('第 ' + d.dayIndex + ' 天')).toBeNull();
    }
    // 筛选后该周不足一页：分页条整体不渲染
    expect(screen.queryByRole('navigation', { name: '分页' })).toBeNull();

    await user.click(trigger);
    await user.click(await screen.findByRole('option', { name: '全部周' }));
    await waitFor(() => expect(trigger).toHaveTextContent('全部周'));
    expect(screen.getByText(allDays(plan)[0].date)).toBeInTheDocument();
  });

  it('完成当天全部打卡后累计统计、明细与热力图比例更新', async () => {
    const initial = stateWithPlan();
    resetStores(initial);
    renderPage(<ProgressPage />);

    const plan = initial.plan;
    expect.assert(plan, 'plan should exist');
    const totalItems = allDays(plan).reduce((n, d) => n + d.items.length, 0);
    const today = todayISO();
    const day = findDay(plan, today);
    expect.assert(day, 'today should be a training day');
    const minutes = day.items.reduce((a, b) => a + b.min, 0);
    const n = day.items.length;

    expect(statText('完整打卡天数')).toBe('完整打卡天数0/' + ROUND_DAYS);
    expect(statText('练习项完成')).toBe('练习项完成0/' + totalItems);
    expect(statText('累计训练分钟')).toBe('累计训练分钟0');
    expect(statText('当前连续天数')).toBe('当前连续天数0');
    expect(screen.getByText(`${today} 0/${n} 未开始`)).toBeInTheDocument();

    await act(async () => {
      vtStore.setState((s) => seedDayDone(s, day));
      await flushNow();
    });

    await waitFor(() =>
      expect(statText('完整打卡天数')).toBe('完整打卡天数1/' + ROUND_DAYS),
    );
    expect(statText('练习项完成')).toBe('练习项完成' + n + '/' + totalItems);
    expect(statText('累计训练分钟')).toBe('累计训练分钟' + minutes);
    expect(statText('当前连续天数')).toBe('当前连续天数1');
    expect(screen.getByText(`${today} ${n}/${n}`)).toBeInTheDocument();
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());

    const row = screen.getByText(`${today} · 今天`).closest('tr');
    expect.assert(row, 'today row should exist');
    expect(within(row).getByText(`${n}/${n}`)).toBeInTheDocument();
    expect(within(row).getByText('第 1 天')).toBeInTheDocument();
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
