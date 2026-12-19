import { vtMeta, vtStore } from '@/lib/store';
import TodayPage from '@/pages/TodayPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DOW,
  EX_BY_ID,
  buildPlan,
  findDay,
  nextTrainingDate,
  parseISO,
  toISO,
  todayISO,
} from '@vt/core';
import type { VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
}));

let vt: ReturnType<typeof installVt>;

beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  navigate.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

/** 以今天为第一个训练日建计划（buildPlan 会按 trainingDays[0] 对齐起始日）。 */
function stateToday(overrides: Partial<VTState> = {}): VTState {
  const today = todayISO();
  const dow = parseISO(today).getDay();
  const trainingDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => d >= dow);
  const plan = buildPlan({ startDate: today, trainingDays });
  return stateWithPlan({ plan, ...overrides });
}

function todayDay() {
  const today = todayISO();
  const day = findDay(vtStore.state.plan, today);
  expect.assert(day, 'today should be a training day');
  return { today, day };
}

describe('TodayPage', () => {
  it('loading 时显示骨架而不是空态', () => {
    vtMeta.setState(() => ({ loading: true, error: null }));
    renderPage(<TodayPage />);

    const status = screen.getByRole('status', { name: '加载中' });
    expect(status).toBeInTheDocument();
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('先花 10 分钟做基线')).not.toBeInTheDocument();
  });

  it('vtMeta.error 显示错误 Alert', () => {
    vtMeta.setState(() => ({
      loading: false,
      error: '读取 state.json 失败',
    }));
    renderPage(<TodayPage />);

    expect(screen.getByText('读取 state.json 失败')).toBeInTheDocument();
  });

  it('无 plan 时显示基线引导，点「去做基线」跳转 /assess', async () => {
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    expect(screen.getByText('先花 10 分钟做基线')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '去做基线' }));

    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
  });

  it('有 plan 时渲染日期头、周阶段、完成项统计与当天练习卡', () => {
    resetStores(stateToday());
    renderPage(<TodayPage />);

    const today = todayISO();
    const day = findDay(vtStore.state.plan, today);
    expect.assert(day, 'today should be a training day');
    const plan = vtStore.state.plan;
    expect.assert(plan, 'plan should exist');
    const week = plan.weeks[day.weekIndex - 1];
    const totalMin = day.items.reduce((a, b) => a + b.min, 0);

    expect(
      screen.getByText(`${today} ${DOW[parseISO(today).getDay()]} · 今天`),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(`第 ${day.weekIndex} 周 · ${week.phase}`).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(week.why)).toBeInTheDocument();
    expect(
      screen.getByText(`0/${day.items.length} 项 · 约 ${totalMin} 分钟`),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(day.items.length);
    day.items.forEach((it) => {
      const ex = EX_BY_ID[it.id];
      expect(screen.getAllByText(ex.title).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('勾选 Checkbox 更新 vtStore 并触发 window.vt.state.save', async () => {
    resetStores(stateToday());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const { today, day } = todayDay();
    const first = day.items[0];
    const boxes = screen.getAllByRole('checkbox');
    await user.click(boxes[0]);

    expect(vtStore.state.checkins[today].done).toEqual([first.id]);
    await waitFor(() => expect(vt.state.save).toHaveBeenCalledTimes(1));
    const saved = vi.mocked(vt.state.save).mock.calls[0][0];
    expect(saved.checkins[today].done).toEqual([first.id]);
    expect(
      screen.getByText(
        `1/${day.items.length} 项 · 约 ${day.items.reduce(
          (a, b) => a + b.min,
          0,
        )} 分钟`,
      ),
    ).toBeInTheDocument();
  });

  it('点「全部完成」把当天所有练习打勾并落盘', async () => {
    resetStores(stateToday());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const { today, day } = todayDay();
    await user.click(screen.getByRole('button', { name: '全部完成' }));

    expect(vtStore.state.checkins[today].done).toEqual(
      day.items.map((i) => i.id),
    );
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());
    const saved = vi.mocked(vt.state.save).mock.calls[0][0];
    expect(saved.checkins[today].done).toHaveLength(day.items.length);
  });

  it('「清空本日」经 modal.confirm 确认后清空勾选并保留备注', async () => {
    const base = stateToday();
    const today = todayISO();
    const day = findDay(base.plan, today);
    expect.assert(day, 'today should be a training day');
    resetStores({
      ...base,
      checkins: {
        [today]: {
          done: day.items.map((i) => i.id),
          note: '嗓子有点干',
        },
      },
    });
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    await user.click(screen.getByRole('button', { name: '清空本日' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(`清空 ${today} 的打卡？`),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /清\s*空/ }));

    await waitFor(() => expect(vtStore.state.checkins[today].done).toEqual([]));
    expect(vtStore.state.checkins[today].note).toBe('嗓子有点干');
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());
  });

  it('点「后一天/前一天」切换日期并渲染对应天', async () => {
    resetStores(stateToday());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const today = todayISO();
    const plan = vtStore.state.plan;
    expect.assert(plan, 'plan should exist');
    const next = nextTrainingDate(plan, today, 1);
    expect.assert(next, 'next training day should exist');
    const nextDay = findDay(plan, next);
    expect.assert(nextDay, 'next day should be in plan');

    expect(screen.getByRole('button', { name: '前一天' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '后一天' }));

    expect(
      screen.getByText(`${next} ${DOW[parseISO(next).getDay()]}`),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ · 今天$/)).not.toBeInTheDocument();
    const totalMin = nextDay.items.reduce((a, b) => a + b.min, 0);
    expect(
      screen.getByText(`0/${nextDay.items.length} 项 · 约 ${totalMin} 分钟`),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '前一天' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '前一天' }));
    expect(
      screen.getByText(`${today} ${DOW[parseISO(today).getDay()]} · 今天`),
    ).toBeInTheDocument();
  });

  it('非训练日显示休息日，点跳到下一个训练日后渲染其安排', async () => {
    const today = todayISO();
    const dow = parseISO(today).getDay();
    const trainingDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== dow);
    const start = parseISO(today);
    start.setDate(start.getDate() - 7);
    const plan = buildPlan({
      startDate: toISO(start),
      trainingDays,
    });
    resetStores(stateWithPlan({ plan }));
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    expect(screen.getByText('这一天不是训练日。')).toBeInTheDocument();
    expect(screen.getAllByText('休息日').length).toBeGreaterThanOrEqual(1);

    const next = nextTrainingDate(plan, today, 1);
    expect.assert(next, 'next training day should exist');
    const nextDay = findDay(plan, next);
    expect.assert(nextDay, 'next day should be in plan');

    await user.click(
      screen.getByRole('button', { name: `跳到 ${next} 的安排` }),
    );

    expect(screen.queryByText('这一天不是训练日。')).not.toBeInTheDocument();
    expect(
      screen.getByText(`${next} ${DOW[parseISO(next).getDay()]}`),
    ).toBeInTheDocument();
    const firstEx = EX_BY_ID[nextDay.items[0].id];
    expect(screen.getAllByText(firstEx.title).length).toBeGreaterThanOrEqual(1);
  });

  it('练习列表以 SpringStagger 错峰入场，每张卡各占一个动画项', async () => {
    resetStores(stateToday());
    renderPage(<TodayPage />);

    const { day } = todayDay();
    const boxes = screen.getAllByRole('checkbox');
    const cardItems = [
      ...new Set(
        boxes.map((box) =>
          box.closest<HTMLElement>('[data-slot="spring-stagger-item"]'),
        ),
      ),
    ];
    expect(cardItems).toHaveLength(day.items.length);
    expect(cardItems).not.toContain(null);
    for (const item of cardItems) {
      expect(item?.querySelector('[data-slot="card"]')).not.toBeNull();
      expect(item?.parentElement).toHaveAttribute(
        'data-slot',
        'spring-stagger',
      );
      expect(item?.parentElement).toHaveClass('gap-4');
    }
    await waitFor(
      () => {
        for (const item of cardItems) {
          expect(item?.style.opacity).toBe('1');
        }
      },
      { timeout: 4000 },
    );
  });
  it('备注输入立即更新 store，400ms 后才落盘', async () => {
    resetStores(stateToday());
    renderPage(<TodayPage />);

    const today = todayISO();
    const textarea = screen.getByPlaceholderText(
      '疼或哑一定要写下来，下次训练前先看这行。',
    );
    vi.useFakeTimers();
    // 本用例的契约是 400ms 防抖边界：fake timers 下 user-event 的输入等待会卡死，
    // 直接用 change 事件置值，把时钟推进交给 advanceTimersByTimeAsync。
    fireEvent.change(textarea, { target: { value: '闷 / 挤' } });

    expect(vtStore.state.checkins[today].note).toBe('闷 / 挤');
    expect(textarea).toHaveValue('闷 / 挤');
    expect(vt.state.save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(399);
    expect(vt.state.save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(vt.state.save).toHaveBeenCalledTimes(1);
    const saved = vi.mocked(vt.state.save).mock.calls[0][0];
    expect(saved.checkins[today].note).toBe('闷 / 挤');
  });
});
