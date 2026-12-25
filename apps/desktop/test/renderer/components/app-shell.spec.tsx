import AppShell from '@/components/AppShell';
import {
  acceptFailure,
  initFromDisk,
  settleFailure,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { renderPage, resetStores, stateWithPlan } from '@test/support/utils';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  buildPlan,
  currentDay,
  dayOf,
  phaseOf,
  streak,
  todayISO,
} from '@vt/core';
import type { ReactNode, Ref } from 'react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { navigate, router } = vi.hoisted(() => {
  type Snapshot = {
    location: { pathname: string };
    resolvedLocation?: { pathname: string };
  };
  let snapshot: Snapshot = {
    location: { pathname: '/today' },
    resolvedLocation: { pathname: '/today' },
  };
  const listeners = new Set<() => void>();
  return {
    navigate: vi.fn(),
    router: {
      snapshot: () => snapshot,
      subscribe: (fn: () => void) => {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      },
      set: (location: string, resolved: string | null) => {
        snapshot = {
          location: { pathname: location },
          ...(resolved === null
            ? {}
            : { resolvedLocation: { pathname: resolved } }),
        };
        listeners.forEach((fn) => fn());
      },
    },
  };
});

vi.mock('@/lib/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/store')>();
  return {
    ...actual,
    initFromDisk: vi.fn(async () => undefined),
    settleFailure: vi.fn(() => ({ failed: false })),
    acceptFailure: vi.fn(async () => undefined),
  };
});

vi.mock('@tanstack/react-router', async () => {
  const { createElement, useSyncExternalStore } = await import('react');
  return {
    useNavigate: () => navigate,
    useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
      select(useSyncExternalStore(router.subscribe, router.snapshot)),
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
    restDays: 2,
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
    vi.mocked(settleFailure).mockClear();
    vi.mocked(settleFailure).mockReturnValue({ failed: false });
    vi.mocked(acceptFailure).mockClear();
    navigate.mockReset();
    router.set('/today', '/today');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads from disk, renders nav links, outlet, header stats and theme switch', () => {
    const state = stateWithPlanToday();
    resetStores(state);
    const plan = state.plan;
    expect.assert(plan, 'plan fixture missing');
    const today = todayISO();
    const current = currentDay(state);
    expect.assert(current, 'pending day missing');
    const todayPlan = dayOf(state, today);
    expect.assert(todayPlan, 'today plan missing');

    renderPage(<AppShell />);

    expect(initFromDisk).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    const titlebar = screen.getByRole('banner', { name: '窗口标题栏' });
    expect(titlebar).toHaveAttribute('data-slot', 'window-titlebar');
    expect(titlebar).toHaveTextContent('声音训练');
    expect(titlebar).toHaveTextContent('100 天自我训练');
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

    expect(
      screen.getByText(phaseOf(current.dayIndex).name),
    ).toBeInTheDocument();
    // 总进度 = 当前训练日序号 / 100（休息日不占 dayIndex）
    expect(statText('总进度')).toBe('总进度第' + current.dayIndex + '天/100');
    expect(screen.queryByTestId('stat-训练日')).toBeNull();
    expect(screen.queryByTestId('stat-周次')).toBeNull();
    expect(statText('连续')).toBe('连续' + streak(state));
    expect(statText('今日')).toBe('今日0/' + todayPlan.items.length);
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
    expect(done.length).toBeGreaterThan(0);

    renderPage(<AppShell />);

    expect(statText('今日')).toBe(
      '今日' + done.length + '/' + todayPlan.items.length,
    );
    expect(statText('连续')).toBe('连续1');
    expect(statText('连续')).toBe('连续' + streak(state));
    expect(statText('总进度')).toBe(
      '总进度第' + currentDay(state)?.dayIndex + '天/100',
    );
  });

  it('shows the no-plan fallbacks when there is no plan', () => {
    resetStores();

    renderPage(<AppShell />);

    expect(screen.getByText('未开始')).toBeInTheDocument();
    expect(statText('总进度')).toBe('总进度第—天/100');
    expect(statText('连续')).toBe('连续0');
    expect(statText('今日')).toBe('今日休息');
    const assess = screen
      .getAllByRole('link')
      .find((a) => a.getAttribute('href') === '/assess');
    expect.assert(assess, 'missing /assess nav link');
    expect(assess).toHaveTextContent('基线');
    expect(assess).toHaveAttribute('aria-label', '基线');
  });

  it('无 plan 时折叠侧栏 /assess 的 tooltip 与 aria-label 也是「基线」', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('vt.sidebar.collapsed');
    resetStores();
    renderPage(<AppShell />);
    await user.click(screen.getByRole('button', { name: '收起侧栏' }));

    const assess = screen
      .getAllByRole('link')
      .find((a) => a.getAttribute('href') === '/assess');
    expect.assert(assess, 'missing /assess nav link');
    expect(assess).toHaveAttribute('aria-label', '基线');
    await user.hover(assess);
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('基线');
  });

  it('强制休息日「今日」统计显示休息（连续练满 6 天）', () => {
    const base = stateWithPlanToday();
    const plan = base.plan;
    expect.assert(plan, 'plan fixture missing');
    resetStores({
      ...base,
      plan: {
        ...plan,
        practiced: [
          '2025-12-30',
          '2025-12-31',
          '2026-01-01',
          '2026-01-02',
          '2026-01-03',
          '2026-01-04',
        ],
      },
    });

    renderPage(<AppShell />);

    expect(statText('今日')).toBe('今日休息');
  });

  it('collapses the sidebar into an icon rail and expands it again', async () => {
    const user = userEvent.setup();
    localStorage.removeItem('vt.sidebar.collapsed');
    resetStores(stateWithPlanToday());
    renderPage(<AppShell />);

    // 侧栏底部不再放隐私提示：整页任何位置都不应出现这段文案
    expect(screen.queryByText(/本地运行/)).toBeNull();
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

    await user.click(screen.getByRole('button', { name: '展开侧栏' }));
    expect(sidebar).toHaveAttribute('data-state', 'expanded');
    expect(localStorage.getItem('vt.sidebar.collapsed')).toBe('false');
    expect(
      screen.getByRole('button', { name: '收起侧栏' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/本地运行/)).toBeNull();
  });

  it('挂载后调用 settleFailure 结算；未失败时不弹提示', () => {
    resetStores(stateWithPlanToday());

    renderPage(<AppShell />);

    expect(settleFailure).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('settleFailure 报 failed 时弹出不可取消的失败提示：无关闭按钮、Esc/外部点击/焦点离开都不关', async () => {
    vi.mocked(settleFailure).mockReturnValue({ failed: true });
    resetStores(stateWithPlanToday());

    renderPage(<AppShell />);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('本轮已失败，将清空并重新基线');
    expect(
      within(dialog).queryByRole('button', { name: /关闭|close/i }),
    ).toBeNull();
    expect(within(dialog).getAllByRole('button')).toHaveLength(1);

    // 等 Radix 在 setTimeout(0) 里挂上 pointerdown 监听
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    // 点弹窗外部（遮罩/页面）：onPointerDownOutside / onInteractOutside 阻止关闭
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    // 焦点离开弹窗：onFocusOutside → onInteractOutside 同样阻止关闭
    fireEvent.focusIn(document.body);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(settleFailure).toHaveBeenCalled();
  });

  it('点「接受」后 await acceptFailure 并导航到 /assess；完成后关闭提示', async () => {
    vi.mocked(settleFailure).mockReturnValue({ failed: true });
    resetStores(stateWithPlanToday());
    const user = userEvent.setup();

    renderPage(<AppShell />);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: '接受' }));

    expect(acceptFailure).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('跨零点：每 60s 结算一次；窗口重新可见时也结算', async () => {
    vi.useFakeTimers();
    const state = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    resetStores(stateWithPlanToday());
    try {
      renderPage(<AppShell />);
      expect(settleFailure).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });
      expect(settleFailure).toHaveBeenCalledTimes(2);

      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(settleFailure).toHaveBeenCalledTimes(3);
    } finally {
      if (state) Object.defineProperty(document, 'visibilityState', state);
    }
  });

  it('仅 location 变化（导航未提交）不复位 scrollTop；resolvedLocation 变化才复位', () => {
    resetStores(stateWithPlanToday());
    renderPage(<AppShell />);
    const main = document.querySelector<HTMLElement>('.vt-main');
    expect.assert(main, '.vt-main missing');

    // 导航开始：location 先变，旧页仍应保留滚动位置，等 View Transition 取完旧快照
    main.scrollTop = 240;
    act(() => router.set('/progress', '/today'));
    expect(main.scrollTop).toBe(240);

    // 新路径提交后：view transition 的 update 回调里复位到顶部
    act(() => router.set('/progress', '/progress'));
    expect(main.scrollTop).toBe(0);
  });

  it('loading 期间定时器到点不提前结算，读盘结束（loading=false）后才结算', async () => {
    vi.useFakeTimers();
    resetStores(stateWithPlanToday());
    vtMeta.setState((m) => ({ ...m, loading: true }));

    renderPage(<AppShell />);
    expect(settleFailure).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(settleFailure).not.toHaveBeenCalled();

    act(() => {
      vtMeta.setState((m) => ({ ...m, loading: false }));
    });
    expect(settleFailure).toHaveBeenCalledTimes(1);
  });
  it('非今日统计变更不重渲染 HeaderStats，今日勾选变更才更新', () => {
    const base = stateWithPlanToday();
    const today = todayISO();
    const todayPlan = dayOf(base, today);
    expect.assert(todayPlan, 'today plan missing');
    resetStores(base);
    const commits = vi.fn();
    renderPage(
      <Profiler id="shell" onRender={commits}>
        <AppShell />
      </Profiler>,
    );
    commits.mockClear();
    const setDone = (done: string[]) =>
      act(() =>
        vtStore.setState((s) => ({
          ...s,
          checkins: { ...s.checkins, [today]: { done, note: '', round: 1 } },
        })),
      );
    setDone([]);
    expect(commits).not.toHaveBeenCalled();
    setDone([todayPlan.items[0].id]);
    expect(commits).toHaveBeenCalled();
    expect(statText('今日')).toBe('今日1/' + todayPlan.items.length);
  });
});
