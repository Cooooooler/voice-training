import { vtStore } from '@/lib/store';
import TodayPage from '@/pages/TodayPage';
import {
  installVt,
  makeAssessment,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildPlan, EX_BY_ID } from '@vt/core';
import type { PlanDay, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDays } from '../plan-fixtures';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

let vt: ReturnType<typeof installVt>;

const YESTERDAY = '2026-01-04';
const TODAY = '2026-01-05';
const TOMORROW = '2026-01-06';

function mkDay(
  date: string,
  dayIndex: number,
  items: [string, number][],
  locked = false,
): PlanDay {
  return {
    date,
    dayIndex,
    locked,
    items: items.map(([id, min]) => ({ id, min })),
  };
}

/** 昨天是已锁定的第 1 天；今天第 2 天已全部勾完、锁定并复评；明天第 3 天尚未开始。 */
function reviewedState(overrides: Partial<VTState> = {}): VTState {
  const plan = buildPlan({ startDate: TODAY, restDays: 2 });
  return stateWithPlan({
    plan: withDays(plan, [
      mkDay(YESTERDAY, 1, [['R1', 3]], true),
      mkDay(
        TODAY,
        2,
        [
          ['R1', 3],
          ['R2', 3],
          ['R3', 3],
        ],
        true,
      ),
      mkDay(TOMORROW, 3, [['S1', 3]]),
    ]),
    checkins: {
      [YESTERDAY]: { done: ['R1'], note: '昨天有点哑', round: plan.round },
      [TODAY]: {
        done: ['R1', 'R2', 'R3'],
        note: '今天练完了',
        round: plan.round,
      },
    },
    assessments: [
      makeAssessment({ date: TODAY, round: plan.round, dayIndex: 2, week: 1 }),
    ],
    ...overrides,
  });
}

const txt = (t: string | RegExp): HTMLElement => screen.getByText(t);
const btn = (name: string | RegExp): HTMLElement =>
  screen.getByRole('button', { name });
const timerButtons = (): HTMLElement[] =>
  screen.queryAllByRole('button', { name: /计\s*时/ });

beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  navigate.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TodayPage 今天已复评日', () => {
  it('默认展示今天第 2 天：可勾选、可计时、有日操作，全勾时复评可用并跳 /assess', async () => {
    resetStores(reviewedState());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    expect(txt('第 2 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    expect(txt('2026-01-05 周一 · 今天')).toBeInTheDocument();
    expect(screen.queryByText('今天没有安排练习')).toBeNull();
    expect(screen.queryByText(/记录已锁定，只读查看/)).toBeNull();

    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    boxes.forEach((box) => {
      expect(box).toBeChecked();
      expect(box).toBeEnabled();
    });
    for (const id of ['R1', 'R2', 'R3']) {
      expect(screen.getAllByText(EX_BY_ID[id].title).length).toBeTruthy();
    }
    expect(timerButtons()).toHaveLength(3);
    timerButtons().forEach((b) => expect(b).toBeEnabled());

    expect(btn('全部完成')).toBeEnabled();
    expect(btn('清空本日')).toBeEnabled();
    expect(txt('当天练习已全部勾完，可以去做复评了。')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('今天练完了');
    expect(screen.getByRole('textbox')).not.toHaveAttribute('readonly');

    await user.click(btn('去做复评'));
    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
    expect(vt.state.save).not.toHaveBeenCalled();
  });

  it('取消勾选一项后复评禁用且仍停留在今天，全部勾回后恢复可用', async () => {
    resetStores(reviewedState());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const box = screen.getByRole('checkbox', {
      name: '完成：' + EX_BY_ID.R2.title,
    });
    expect(btn('去做复评')).toBeEnabled();

    await user.click(box);
    expect(box).not.toBeChecked();
    expect(btn('去做复评')).toBeDisabled();
    expect(txt('复评在全部勾完后解锁。')).toBeInTheDocument();
    expect(txt('第 2 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    expect(btn('全部完成')).toBeEnabled();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);

    await user.click(box);
    expect(box).toBeChecked();
    expect(btn('去做复评')).toBeEnabled();
    expect(txt('当天练习已全部勾完，可以去做复评了。')).toBeInTheDocument();
  });

  it('点击计时按钮进入计时状态：aria-pressed 为 true 且读数随时间变化', () => {
    resetStores(reviewedState());
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 0));
    renderPage(<TodayPage />);

    const timer = timerButtons()[0];
    expect(timer).toHaveAttribute('aria-pressed', 'false');
    act(() => {
      fireEvent.click(timer);
    });
    const running = btn('03:00');
    expect(running).toHaveAttribute('aria-pressed', 'true');
    expect(timerButtons()).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(btn('02:59')).toHaveAttribute('aria-pressed', 'true');
    act(() => {
      fireEvent.click(btn('02:59'));
    });
    expect(timerButtons()).toHaveLength(3);
    timerButtons().forEach((b) =>
      expect(b).toHaveAttribute('aria-pressed', 'false'),
    );
  });

  it('翻到过去已锁定的历史日仍只读：复选框禁用、无计时、无复评入口，可返回今天', async () => {
    resetStores(reviewedState());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    await user.click(btn('前一天'));
    expect(txt('第 1 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    expect(txt('2026-01-04 周日')).toBeInTheDocument();
    expect(txt(/记录已锁定，只读查看/)).toBeInTheDocument();

    const box = screen.getByRole('checkbox', {
      name: '完成：' + EX_BY_ID.R1.title,
    });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    await user.click(box);
    expect(vtStore.state.checkins[YESTERDAY].done).toEqual(['R1']);
    expect(timerButtons()).toHaveLength(0);
    expect(screen.getByRole('textbox')).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: '全部完成' })).toBeNull();
    expect(screen.queryByRole('button', { name: '清空本日' })).toBeNull();
    expect(screen.queryByRole('button', { name: '去做复评' })).toBeNull();
    expect(btn('后一天')).toBeEnabled();

    await user.click(btn('后一天'));
    expect(txt('第 2 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')[0]).toBeEnabled();
    expect(btn('去做复评')).toBeEnabled();
  });

  it('DateNav 不会暴露明天/未来的 pending 日', async () => {
    resetStores(reviewedState());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    expect(btn('后一天')).toBeDisabled();
    expect(screen.queryByText(EX_BY_ID.S1.title)).toBeNull();
    expect(screen.queryByText(/第 3 天/)).toBeNull();
    expect(screen.queryByText(/2026-01-06/)).toBeNull();

    await user.click(btn('前一天'));
    expect(btn('后一天')).toBeEnabled();
    await user.click(btn('后一天'));
    expect(txt('2026-01-05 周一 · 今天')).toBeInTheDocument();
    expect(btn('后一天')).toBeDisabled();
    expect(screen.queryByText(EX_BY_ID.S1.title)).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(vt.state.save).not.toHaveBeenCalled();
  });

  it('连续练习满 6 天的强制休息分支不隐藏今天已复评日', () => {
    const state = reviewedState();
    const plan = state.plan;
    expect.assert(plan, 'plan fixture missing');
    resetStores({
      ...state,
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
    renderPage(<TodayPage />);

    expect(txt('第 2 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    expect(screen.queryByText(/今天必须休息/)).toBeNull();
    expect(screen.queryByText('今天强制休息')).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(timerButtons()).toHaveLength(3);
    expect(btn('去做复评')).toBeEnabled();
    expect(txt('2026-01-05 周一 · 今天')).toBeInTheDocument();
  });
});
