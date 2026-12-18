import AppShell from '@/components/AppShell';
import { initFromDisk, vtMeta } from '@/lib/store';
import { renderPage, resetStores, stateWithPlan } from '@test/support/utils';
import { screen } from '@testing-library/react';
import {
  buildPlan,
  dayOf,
  globalStats,
  streak,
  todayISO,
  weekIndexForDate,
} from '@vt/core';
import type { ReactNode } from 'react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/store')>();
  return { ...actual, initFromDisk: vi.fn(async () => undefined) };
});

vi.mock('@tanstack/react-router', async () => {
  const { createElement } = await import('react');
  return {
    useRouterState: ({
      select,
    }: {
      select: (s: { location: { pathname: string } }) => unknown;
    }) => select({ location: { pathname: '/today' } }),
    Link: ({ to, children }: { to: string; children?: ReactNode }) =>
      createElement('a', { href: to }, children),
    Outlet: () =>
      createElement('div', { 'data-testid': 'outlet' }, '路由出口内容'),
  };
});

const NAV: Array<[string, string]> = [
  ['今日', '/today'],
  ['实时', '/realtime'],
  ['进度', '/progress'],
  ['复评', '/assess'],
  ['录音', '/record'],
  ['设置', '/settings'],
];

function stateWithPlanToday(): ReturnType<typeof stateWithPlan> {
  const base = stateWithPlan();
  const plan = buildPlan({
    startDate: todayISO(),
    trainingDays: [new Date().getDay()],
    minutes: base.profile.minutes,
  });
  return stateWithPlan({ plan });
}

/** antd Statistic 没有把标题和值关联起来的语义，用应用自己的 testid 读整段可见文本 */
function statText(title: string): string {
  return (
    screen.getByTestId('stat-' + title).textContent?.replace(/\s/g, '') ?? ''
  );
}

describe('AppShell', () => {
  beforeEach(() => {
    vi.mocked(initFromDisk).mockClear();
  });

  // ProComponents 的 MenuItemTooltip 挂载 400ms 后会 setState 且不清理定时器；
  // 等它触发完再结束 jsdom 环境，避免 teardown 后报 window is not defined。
  afterAll(async () => {
    await new Promise((resolve) => setTimeout(resolve, 450));
  });

  it('loads from disk, renders nav links, outlet, header stats and theme switch', () => {
    const state = stateWithPlanToday();
    resetStores(state);
    const plan = state.plan;
    expect.assert(plan, 'plan fixture missing');
    const today = todayISO();
    const weekNo = weekIndexForDate(plan, today);
    const todayPlan = dayOf(state, today);
    expect.assert(todayPlan, 'today plan missing');
    const stats = globalStats(state);
    const totalPct = stats.total
      ? Math.round((stats.done / stats.total) * 100)
      : 0;

    renderPage(<AppShell />);

    expect(initFromDisk).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: '加载中' }),
    ).not.toBeInTheDocument();

    const links = screen.getAllByRole('link');
    for (const [label, href] of NAV) {
      const link = links.find((a) => a.getAttribute('href') === href);
      expect.assert(link, 'missing nav link: ' + href);
      expect(link).toHaveTextContent(label);
    }

    expect(screen.getByText(plan.weeks[weekNo - 1].phase)).toBeInTheDocument();
    expect(statText('周次')).toBe('周次W' + weekNo);
    expect(statText('连续')).toBe('连续' + streak(state));
    expect(statText('今日')).toBe('今日0/' + todayPlan.items.length);
    expect(statText('总进度')).toBe('总进度' + totalPct + '%');
    expect(screen.getByLabelText('切换主题')).toBeInTheDocument();
  });

  it('shows the skeleton instead of the outlet while loading', () => {
    resetStores(stateWithPlanToday());
    vtMeta.setState((m) => ({ ...m, loading: true }));

    renderPage(<AppShell />);

    expect(initFromDisk).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status', { name: '加载中' })).toBeInTheDocument();
    expect(screen.queryByTestId('outlet')).toBeNull();
  });

  it('reflects today checkins in the header statistics', () => {
    const base = stateWithPlanToday();
    const today = todayISO();
    const todayPlan = dayOf(base, today);
    expect.assert(todayPlan, 'today plan missing');
    const done = todayPlan.items.map((it) => it.id);
    const state = {
      ...base,
      checkins: { [today]: { done, note: '' } },
    };
    resetStores(state);
    const stats = globalStats(state);
    const totalPct = Math.round((stats.done / stats.total) * 100);
    expect(done.length).toBeGreaterThan(0);
    expect(totalPct).toBeGreaterThan(0);

    renderPage(<AppShell />);

    expect(statText('今日')).toBe(
      '今日' + done.length + '/' + todayPlan.items.length,
    );
    expect(statText('连续')).toBe('连续1');
    expect(statText('连续')).toBe('连续' + streak(state));
    expect(statText('总进度')).toBe('总进度' + totalPct + '%');
  });

  it('shows the no-plan fallbacks when there is no plan', () => {
    resetStores();

    renderPage(<AppShell />);

    expect(screen.getByText('未开始')).toBeInTheDocument();
    expect(statText('周次')).toBe('周次W—');
    expect(statText('连续')).toBe('连续0');
    expect(statText('今日')).toBe('今日休息');
    expect(statText('总进度')).toBe('总进度0%');
  });
});
