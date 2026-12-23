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
  allDays,
  buildPlan,
  DOW,
  EX_BY_ID,
  findDay,
  parseISO,
  todayISO,
  toISO,
} from '@vt/core';
import type { Plan, PlanDay, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDays } from '../plan-fixtures';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

let vt: ReturnType<typeof installVt>;

beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  navigate.mockReset();
});

afterEach(() => vi.useRealTimers());

const planNow = (): Plan => buildPlan({ startDate: todayISO(), restDays: 2 });

/** 基线日=今天，第 1 天就是今天（滚动路线只排第 1 天）。 */
function stateToday(overrides: Partial<VTState> = {}): VTState {
  return stateWithPlan({ plan: planNow(), ...overrides });
}

/** 把若干日期记为本轮实际完成练习的日期。 */
function withPracticedLast(n: number): VTState {
  const plan = planNow();
  const d = parseISO(todayISO());
  plan.practiced = Array.from({ length: n }, () => {
    d.setDate(d.getDate() - 1);
    return toISO(d);
  });
  return stateWithPlan({ plan });
}

const mkDay = (
  date: string,
  dayIndex: number,
  items: [string, number][],
  locked = false,
): PlanDay => ({
  date,
  dayIndex,
  locked,
  items: items.map(([id, min]) => ({ id, min })),
});

/** 昨天（2026-01-04）是已锁定的第 1 天（R1 已打勾）；今天（2026-01-05）是待完成的第 2 天。 */
function withHistory(): VTState {
  const plan = planNow();
  return stateWithPlan({
    plan: withDays(plan, [
      mkDay('2026-01-04', 1, [['R1', 3]], true),
      mkDay('2026-01-05', 2, [
        ['R1', 3],
        ['R2', 3],
      ]),
    ]),
    checkins: {
      '2026-01-04': { done: ['R1'], note: '昨天有点哑', round: plan.round },
    },
  });
}

/** 今天没有课：待完成日排到了明天。 */
function stateFuture(): VTState {
  const plan = planNow();
  plan.weeks[0].days[0].date = '2026-01-06';
  return stateWithPlan({ plan });
}

/** 今天不该出现任何可练习/可操作控件。 */
function expectNoPracticeControls(): void {
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  for (const label of [
    '全部完成',
    '清空本日',
    '去做复评',
    '前一天',
    '后一天',
  ]) {
    expect(screen.queryByRole('button', { name: label })).toBeNull();
  }
}

const txt = (t: string | RegExp): HTMLElement => screen.getByText(t);
const btn = (name: string): HTMLElement => screen.getByRole('button', { name });

describe('TodayPage', () => {
  it('loading 时显示骨架而不是空态', () => {
    resetStores();
    vtMeta.setState(() => ({ loading: true, error: null }));
    renderPage(<TodayPage />);

    expect(screen.getByRole('status', { name: '加载中' })).toBeInTheDocument();
    expect(screen.queryByText('先花 10 分钟做基线')).not.toBeInTheDocument();
  });

  it('vtMeta.error 在今日页显示错误 Alert', () => {
    resetStores(stateToday());
    vtMeta.setState(() => ({ loading: false, error: '读取 state 失败' }));
    renderPage(<TodayPage />);

    expect(screen.getByText('读取 state 失败')).toBeInTheDocument();
  });

  it('无 plan 时显示基线引导（100 天文案），点「去做基线」跳转 /assess', async () => {
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    expect(txt('先花 10 分钟做基线')).toBeInTheDocument();
    expect(txt(/马上生成 100 天训练日路线/)).toBeInTheDocument();
    expect(screen.queryByText(/12 周/)).not.toBeInTheDocument();
    await user.click(btn('去做基线'));

    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
  });

  it('有 plan 时展示当前待完成日：第 N 天 / 100 · 阶段名、日期与练习卡', () => {
    resetStores(stateToday());
    renderPage(<TodayPage />);

    const today = todayISO();
    const day = findDay(vtStore.state.plan, today);
    expect.assert(day, 'today should be the pending day');
    const totalMin = day.items.reduce((a, b) => a + b.min, 0);

    expect(txt('第 1 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    const dateLine = `${today} ${DOW[parseISO(today).getDay()]} · 今天`;
    expect(txt(dateLine)).toBeInTheDocument();
    expect(
      txt(`0/${day.items.length} 项 · 约 ${totalMin} 分钟`),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(day.items.length);
    day.items.forEach((it) => {
      expect(screen.getAllByText(EX_BY_ID[it.id].title).length).toBeTruthy();
    });
  });

  it('勾选 Checkbox 更新 vtStore 并触发 save；全部勾完后复评入口解锁', async () => {
    resetStores(stateToday());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const today = todayISO();
    const day = findDay(vtStore.state.plan, today);
    expect.assert(day, 'today should be the pending day');
    expect(btn('去做复评')).toBeDisabled();
    expect(txt('复评在全部勾完后解锁。')).toBeInTheDocument();

    const box = '完成：' + EX_BY_ID[day.items[0].id].title;
    await user.click(screen.getByRole('checkbox', { name: box }));
    expect(vtStore.state.checkins[today].done).toEqual([day.items[0].id]);
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());
    // 只勾了一项、还没全部勾完：复评入口仍然禁用
    expect(btn('去做复评')).toBeDisabled();

    await user.click(btn('全部完成'));
    await waitFor(() => expect(btn('去做复评')).toBeEnabled());
    await user.click(btn('去做复评'));
    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
  });

  it('点「全部完成」把当天所有练习打勾并落盘', async () => {
    const base = stateToday();
    const today = todayISO();
    const day = findDay(base.plan, today);
    expect.assert(day, 'today should be the pending day');
    resetStores(base);
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    await user.click(btn('全部完成'));

    expect(vtStore.state.checkins[today].done).toEqual(
      day.items.map((i) => i.id),
    );
    expect(txt('当天练习已全部勾完，可以去做复评了。')).toBeInTheDocument();
  });

  it('「清空本日」经确认框清空勾选并保留备注', async () => {
    const base = stateToday();
    const today = todayISO();
    const day = findDay(base.plan, today);
    expect.assert(day, 'today should be the pending day');
    resetStores({
      ...base,
      checkins: {
        [today]: { done: day.items.map((i) => i.id), note: '嗓子有点干' },
      },
    });
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    await user.click(btn('清空本日'));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(`清空 ${today} 的打卡？`),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /清\s*空/ }));

    await waitFor(() => expect(vtStore.state.checkins[today].done).toEqual([]));
    expect(vtStore.state.checkins[today].note).toBe('嗓子有点干');
  });

  it('拖欠日（待完成日日期早于今天）提示「今天补第 N 天」', () => {
    const plan = buildPlan({ startDate: '2026-01-01', restDays: 2 });
    resetStores(stateWithPlan({ plan }));
    renderPage(<TodayPage />);

    expect(txt('今天补第 1 天')).toBeInTheDocument();
    expect(txt('2026-01-01 周四')).toBeInTheDocument();
  });

  it('可以翻看已锁定的历史日：只读展示，不能改勾选，也看不到复评入口', async () => {
    resetStores(withHistory());
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const today = todayISO();
    expect(txt('第 2 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    const dateLine = `${today} ${DOW[parseISO(today).getDay()]} · 今天`;
    expect(txt(dateLine)).toBeInTheDocument();
    expect(btn('后一天')).toBeDisabled();

    await user.click(btn('前一天'));

    expect(txt('第 1 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    const box = screen.getByRole('checkbox', {
      name: '完成：' + EX_BY_ID.R1.title,
    });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    await user.click(box);
    expect(vtStore.state.checkins['2026-01-04'].done).toEqual(['R1']);
    expect(screen.queryByRole('button', { name: /计\s*时/ })).toBeNull();
    expect(txt(/记录已锁定，只读查看/)).toBeInTheDocument();
    const note = screen.getByRole('textbox');
    expect(note).toBeDisabled();
    note.focus();
    expect(note).not.toHaveFocus();
    expect(screen.queryByRole('button', { name: '全部完成' })).toBeNull();
    expect(screen.queryByRole('button', { name: '去做复评' })).toBeNull();

    await user.click(btn('后一天'));
    expect(screen.getAllByRole('checkbox')[0]).toBeEnabled();
    expect(screen.getByRole('textbox')).toBeEnabled();
    expect(btn('去做复评')).toBeInTheDocument();
    // 从历史日往后最多回到今天（current），不能翻到未开始的未来日
    expect(btn('后一天')).toBeDisabled();
  });

  it('连续练习满 6 天：今天强制休息，不展示练习内容与任何操作', () => {
    resetStores(withPracticedLast(6));
    renderPage(<TodayPage />);

    expect(txt('连续练习 6 天了，今天必须休息')).toBeInTheDocument();
    expect(
      txt('明天再来；连续无休容易伤声带。今天不练习，也不计入未完成。'),
    ).toBeInTheDocument();
    expect(txt('今天强制休息')).toBeInTheDocument();
    expect(
      screen.queryByText('第 1 天 / 100 · 第一阶段 · 放松与感知'),
    ).toBeNull();
    expectNoPracticeControls();
    const day = findDay(vtStore.state.plan, todayISO());
    expect.assert(day, 'pending day missing');
    day.items.forEach((it) => {
      expect(screen.queryAllByText(EX_BY_ID[it.id].title)).toHaveLength(0);
    });
  });

  it('本周已练满 7 - 休息天数 天：提醒可以休息，但仍可正常练习打卡', async () => {
    vi.setSystemTime(new Date(2026, 0, 10, 10, 0, 0));
    resetStores(withPracticedLast(5));
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    expect(txt('可以休息一天')).toBeInTheDocument();
    expect(
      txt(
        '本周已经练满 5 天了，可以休息一天；想继续练也行，今天练了照样计入 100 天。',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('连续练习 6 天了，今天必须休息')).toBeNull();
    await user.click(screen.getAllByRole('checkbox')[0]);
    expect(vtStore.state.checkins['2026-01-10'].done).toHaveLength(1);
  });

  it('今天没有课、下一次训练在将来：显示休息卡片，不暴露未来训练日内容', () => {
    const state = stateFuture();
    resetStores(state);
    renderPage(<TodayPage />);

    const plan = state.plan;
    expect.assert(plan, 'plan fixture missing');
    const pending = allDays(plan)[0];
    expect(pending.date).toBe('2026-01-06');

    expect(
      screen.getAllByText('今天没有安排练习').length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      txt('第 1 天将在 2026-01-06 周二 开始，到那天再练，今天先休息。'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/第 1 天 \/ 100/)).toBeNull();
    expectNoPracticeControls();
    pending.items.forEach((it) => {
      expect(screen.queryAllByText(EX_BY_ID[it.id].title)).toHaveLength(0);
    });
  });

  it('future 场景即使有已锁定历史日，也不渲染可翻到未来 pending 的 DateNav', () => {
    const plan = stateFuture().plan;
    expect.assert(plan, 'plan fixture missing');
    const locked = mkDay('2026-01-04', 100, [['R1', 3]], true);
    resetStores(
      stateWithPlan({ plan: withDays(plan, [locked, allDays(plan)[0]]) }),
    );
    renderPage(<TodayPage />);

    expect(
      screen.getByRole('heading', { level: 2, name: '今天没有安排练习' }),
    ).toBeInTheDocument();
    expectNoPracticeControls();
    expect(screen.queryByText('2026-01-04 周日')).toBeNull();
  });

  it('第 100 天完成（roundFinished）显示完成卡片，点「进入下一轮」调用 newRound', async () => {
    const plan = planNow();
    resetStores(
      stateWithPlan({
        plan: {
          ...plan,
          weeks: plan.weeks.map((w) => ({
            ...w,
            days: w.days.map((d) => ({ ...d, locked: true })),
          })),
          finishedAt: Date.now(),
        },
        scores: plan.scores,
      }),
    );
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    expect(txt('100 天全部走完')).toBeInTheDocument();
    expect(txt(/第 1 轮已完成/)).toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

    await user.click(btn('进入下一轮'));

    const next = vtStore.state.plan;
    expect.assert(next, 'next round plan should exist');
    expect(next.round).toBe(2);
    expect(allDays(next)[0].dayIndex).toBe(1);
    expect(vtStore.state.history).toHaveLength(1);
    // 新一轮从明天起排：今天仍无课，显示休息卡片而不是提前露出第 1 天
    expect(allDays(next)[0].date).toBe('2026-01-06');
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: '今天没有安排练习',
      }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('有路线但没有待完成训练日时显示无任务兜底卡片', () => {
    const plan = planNow();
    resetStores(stateWithPlan({ plan: { ...plan, weeks: [] } }));
    renderPage(<TodayPage />);

    expect(txt('暂无待完成的训练日')).toBeInTheDocument();
    expect(txt('今天不安排练习，给声音留一点空白。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '全部完成' })).toBeNull();
  });

  it('练习列表以 SpringStagger 错峰入场，每张卡各占一个动画项', async () => {
    resetStores(stateToday());
    renderPage(<TodayPage />);

    const boxes = screen.getAllByRole('checkbox');
    const cardItems = [
      ...new Set(
        boxes.map((box) =>
          box.closest<HTMLElement>('[data-slot="spring-stagger-item"]'),
        ),
      ),
    ];
    expect(cardItems).not.toContain(null);
    expect(cardItems.length).toBeGreaterThan(0);
    for (const item of cardItems) {
      expect(item?.querySelector('[data-slot="card"]')).not.toBeNull();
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
    fireEvent.change(textarea, { target: { value: '闷 / 挤' } });

    expect(vtStore.state.checkins[today].note).toBe('闷 / 挤');
    await vi.advanceTimersByTimeAsync(399);
    expect(vt.state.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(vt.state.save).toHaveBeenCalledTimes(1);
    const saved = vi.mocked(vt.state.save).mock.calls[0][0];
    expect(saved.checkins[today].note).toBe('闷 / 挤');
  });
});
