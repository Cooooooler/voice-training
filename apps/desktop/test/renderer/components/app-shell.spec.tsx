import AppShell from '@/components/AppShell';
import { initFromDisk, vtMeta } from '@/lib/store';
import { renderPage, resetStores, stateWithPlan } from '@test/support/utils';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  buildPlan,
  dayOf,
  globalStats,
  streak,
  todayISO,
  weekIndexForDate,
} from '@vt/core';
import type { ReactNode, Ref } from 'react';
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
    // shadcn SidebarMenuButton(asChild) 通过 Radix Slot 合并事件与 ref，mock 必须转发 ref
    // （React 19 中 ref 是普通 prop）。
    Link: ({
      to,
      children,
      ref,
      ...rest
    }: {
      to: string;
      children?: ReactNode;
      ref?: Ref<HTMLAnchorElement>;
    } & Record<string, unknown>) =>
      createElement('a', { ref, href: to, ...rest }, children),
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

/** 用应用自己的 testid 读统计块整段可见文本（去掉空白） */
function statText(title: string): string {
  return (
    screen.getByTestId('stat-' + title).textContent?.replace(/\s/g, '') ?? ''
  );
}

describe('AppShell', () => {
  beforeEach(() => {
    vi.mocked(initFromDisk).mockClear();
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
    const titlebar = screen.getByRole('banner', { name: '窗口标题栏' });
    expect(titlebar).toHaveAttribute('data-slot', 'window-titlebar');
    expect(titlebar).toHaveTextContent('声音训练');
    expect(titlebar).toHaveTextContent('12 周自我训练');
    expect(
      screen.queryByRole('status', { name: '加载中' }),
    ).not.toBeInTheDocument();

    const links = screen.getAllByRole('link');
    for (const [label, href] of NAV) {
      const link = links.find((a) => a.getAttribute('href') === href);
      expect.assert(link, 'missing nav link: ' + href);
      expect(link).toHaveTextContent(label);
    }
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    expect(sidebar).toHaveAttribute('data-state', 'expanded');
    expect(sidebar?.querySelector('[data-slot="sidebar-gap"]')).not.toBeNull();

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

  it('collapses the sidebar into an icon rail and expands it again', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('vt.sidebar.collapsed');
    resetStores(stateWithPlanToday());
    renderPage(<AppShell />);

    expect(screen.getByText('本地运行 · 不上传')).toBeInTheDocument();
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    expect(sidebar).toHaveAttribute('data-state', 'expanded');
    const collapse = screen.getByRole('button', { name: '收起侧栏' });
    await user.click(collapse);
    expect(sidebar).toHaveAttribute('data-state', 'collapsed');
    expect(sidebar).toHaveAttribute('data-collapsible', 'icon');
    expect(localStorage.getItem('vt.sidebar.collapsed')).toBe('true');
    expect(
      screen.getByRole('button', { name: '展开侧栏' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('本地运行 · 不上传')).toBeNull();

    await user.click(screen.getByRole('button', { name: '展开侧栏' }));
    expect(sidebar).toHaveAttribute('data-state', 'expanded');
    expect(localStorage.getItem('vt.sidebar.collapsed')).toBe('false');
    expect(
      screen.getByRole('button', { name: '收起侧栏' }),
    ).toBeInTheDocument();
    expect(screen.getByText('本地运行 · 不上传')).toBeInTheDocument();
  });
});
