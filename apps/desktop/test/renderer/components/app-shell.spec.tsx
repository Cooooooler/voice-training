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
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

function statValue(title: string): string {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>('.ant-statistic'),
  );
  const hit = nodes.find((n) => n.textContent?.startsWith(title));
  if (!hit) throw new Error('missing statistic: ' + title);
  const content = hit.querySelector('.ant-statistic-content');
  return content?.textContent?.replace(/\s/g, '') ?? '';
}

describe('AppShell', () => {
  beforeEach(() => {
    vi.mocked(initFromDisk).mockClear();
  });

  it('loads from disk, renders nav links, outlet, header stats and theme switch', () => {
    const state = stateWithPlanToday();
    resetStores(state);
    const plan = state.plan;
    if (!plan) throw new Error('plan fixture missing');
    const today = todayISO();
    const weekNo = weekIndexForDate(plan, today);
    const todayPlan = dayOf(state, today);
    if (!todayPlan) throw new Error('today plan missing');
    const stats = globalStats(state);
    const totalPct = stats.total
      ? Math.round((stats.done / stats.total) * 100)
      : 0;

    const { container } = renderPage(<AppShell />);

    expect(initFromDisk).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(document.querySelector('.ant-skeleton')).toBeNull();

    for (const [label, href] of NAV) {
      const links = Array.from(
        container.querySelectorAll<HTMLAnchorElement>(`a[href="${href}"]`),
      );
      expect(links.length).toBeGreaterThan(0);
      expect(links.some((a) => a.textContent?.includes(label))).toBe(true);
    }

    expect(screen.getByText(plan.weeks[weekNo - 1].phase)).toBeInTheDocument();
    expect(statValue('周次')).toBe('W' + weekNo);
    expect(statValue('连续')).toBe(String(streak(state)));
    expect(statValue('今日')).toBe('0/' + todayPlan.items.length);
    expect(statValue('总进度')).toBe(totalPct + '%');
    expect(screen.getByLabelText('切换主题')).toBeInTheDocument();
  });

  it('shows the skeleton instead of the outlet while loading', () => {
    resetStores(stateWithPlanToday());
    vtMeta.setState((m) => ({ ...m, loading: true }));

    renderPage(<AppShell />);

    expect(initFromDisk).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.ant-skeleton')).not.toBeNull();
    expect(screen.queryByTestId('outlet')).toBeNull();
  });

  it('reflects today checkins in the header statistics', () => {
    const base = stateWithPlanToday();
    const today = todayISO();
    const todayPlan = dayOf(base, today);
    if (!todayPlan) throw new Error('today plan missing');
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

    expect(statValue('今日')).toBe(done.length + '/' + todayPlan.items.length);
    expect(statValue('连续')).toBe('1');
    expect(statValue('连续')).toBe(String(streak(state)));
    expect(statValue('总进度')).toBe(totalPct + '%');
  });

  it('shows the no-plan fallbacks when there is no plan', () => {
    resetStores();

    renderPage(<AppShell />);

    expect(screen.getByText('未开始')).toBeInTheDocument();
    expect(statValue('周次')).toBe('W—');
    expect(statValue('连续')).toBe('0');
    expect(statValue('今日')).toBe('休息');
    expect(statValue('总进度')).toBe('0%');
  });
});
