import { courseRecordingsStore, vtStore } from '@/lib/store';
import TodayPage from '@/pages/TodayPage';
import {
  installVt,
  makeAssessment,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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

/** 最小 MediaRecorder / 麦克风替身：recorded=true 的流带 stop 计数 */
class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = (): boolean => true;
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  start = vi.fn((timeslice?: number) => {
    this.timeslice = timeslice;
    this.state = 'recording';
  });
  stop = vi.fn(() => {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    this.onstop?.();
  });
  timeslice?: number;
  stream: MediaStream;
  constructor(stream: MediaStream) {
    this.stream = stream;
    FakeMediaRecorder.instances.push(this);
  }
}
const trackStop = vi.fn();
const getUserMedia = vi.fn();
beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  navigate.mockReset();
  FakeMediaRecorder.instances = [];
  trackStop.mockReset();
  getUserMedia.mockReset();
  getUserMedia.mockResolvedValue({
    getTracks: () => [{ stop: trackStop }],
  });
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('TodayPage 今天已复评日', () => {
  it('默认展示今天第 2 天：已勾选项按钮为「去查看」、无批量入口，全勾时复评可用并跳 /assess', async () => {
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
    const doneButtons = screen.getAllByRole('button', { name: '去查看' });
    expect(doneButtons).toHaveLength(3);
    doneButtons.forEach((b) => expect(b).toBeEnabled());
    expect(timerButtons()).toHaveLength(0);

    expect(screen.queryByRole('button', { name: '全部完成' })).toBeNull();
    expect(screen.queryByRole('button', { name: '清空本日' })).toBeNull();
    expect(txt('当天练习已全部勾完，可以去做复评了。')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('今天练完了');
    expect(screen.getByRole('textbox')).not.toHaveAttribute('readonly');

    await user.click(btn('去做复评'));
    expect(navigate).toHaveBeenCalledWith({ to: '/assess' });
    expect(vt.state.save).not.toHaveBeenCalled();
  });

  it('今天已复评日点「去查看」：按当前展示日找到课程录音并带 focusRel 跳 /record', async () => {
    resetStores(reviewedState());
    const rel = 'R01/W01/D002-课程-R1-x.webm';
    courseRecordingsStore.setState(() => [
      {
        rel,
        round: 'R01',
        week: 'W01',
        size: 10,
        mtime: 1,
        roundNo: 1,
        date: TODAY,
        dayIndex: 2,
        itemId: 'R1',
        savedAt: 1,
      },
    ]);
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const card = screen
      .getByRole('checkbox', { name: '完成：' + EX_BY_ID.R1.title })
      .closest('[data-slot="card"]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: '去查看' }));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: '/record',
        search: { focusRel: rel },
      }),
    );
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(timerButtons()).toHaveLength(0);
  });

  it('「去查看」找不到对应录音（日期/练习/轮次不匹配）时提示且不跳转', async () => {
    resetStores(reviewedState());
    courseRecordingsStore.setState(() => [
      {
        rel: 'R01/W01/D002-课程-R1-old.webm',
        round: 'R01',
        week: 'W01',
        size: 10,
        mtime: 1,
        roundNo: 2,
        date: TODAY,
        dayIndex: 2,
        itemId: 'R1',
        savedAt: 1,
      },
    ]);
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const card = screen
      .getByRole('checkbox', { name: '完成：' + EX_BY_ID.R1.title })
      .closest('[data-slot="card"]') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: '去查看' }));
    expect(
      await screen.findByText('没有找到对应的课程录音'),
    ).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('取消勾选需确认：取消保持勾选与录音，确认后删除录音、取消勾选且可重新计时', async () => {
    resetStores(reviewedState());
    const rel = 'R01/W01/D002-课程-R2-x.webm';
    courseRecordingsStore.setState(() => [
      {
        rel,
        round: 'R01',
        week: 'W01',
        size: 10,
        mtime: 1,
        roundNo: 1,
        date: TODAY,
        dayIndex: 2,
        itemId: 'R2',
        savedAt: 1,
      },
    ]);
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const box = screen.getByRole('checkbox', {
      name: '完成：' + EX_BY_ID.R2.title,
    });
    expect(btn('去做复评')).toBeEnabled();

    await user.click(box);
    let dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        `已完成（${EX_BY_ID.R2.title}），要重新开始嘛？`,
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(box).toBeChecked();
    expect(vt.rec.remove).not.toHaveBeenCalled();
    expect(btn('去做复评')).toBeEnabled();

    await user.click(box);
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '重新开始' }));
    await waitFor(() => expect(vt.rec.remove).toHaveBeenCalledWith(rel));
    // 取消勾选后复选框换成禁用态节点，重新查询
    const boxAfter = screen.getByRole('checkbox', {
      name: '完成：' + EX_BY_ID.R2.title,
    });
    await waitFor(() => expect(boxAfter).not.toBeChecked());
    expect(boxAfter).toBeDisabled();
    expect(btn('去做复评')).toBeDisabled();
    expect(txt('复评在全部勾完后解锁。')).toBeInTheDocument();
    expect(txt('第 2 天 / 100 · 第一阶段 · 放松与感知')).toBeInTheDocument();
    expect(vtStore.state.checkins[TODAY].done).toEqual(['R1', 'R3']);
    // 取消后回到可计时状态，但不自动开始
    const timers = screen.getAllByRole('button', { name: '计时' });
    expect(timers).toHaveLength(1);
    expect(timers[0]).toBeEnabled();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('点击计时按钮进入计时录音：读数随时间变化，再点提前结束释放麦克风', async () => {
    const base = reviewedState();
    resetStores({
      ...base,
      checkins: {
        ...base.checkins,
        [TODAY]: { done: ['R1', 'R3'], note: '今天练完了', round: 1 },
      },
    });
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'Date'],
    });
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 0));
    renderPage(<TodayPage />);

    const timers = screen.getAllByRole('button', { name: '计时' });
    expect(timers).toHaveLength(1);
    expect(timers[0]).toHaveAttribute('aria-pressed', 'false');
    act(() => {
      fireEvent.click(timers[0]);
    });
    await act(async () => {
      await Promise.resolve();
    });
    const running = btn('03:00');
    expect(running).toHaveAttribute('aria-pressed', 'true');
    // 同一时刻仅一项在计时：其余已完成项仍为「去查看」可点击，另外两项未勾选项被占用禁用
    expect(screen.queryAllByRole('button', { name: '计时' })).toHaveLength(0);
    const occupied = screen.getAllByRole('button', { name: '去查看' });
    expect(occupied).toHaveLength(2);
    occupied.forEach((b) => expect(b).toBeEnabled());
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(FakeMediaRecorder.instances).toHaveLength(1);
    expect(FakeMediaRecorder.instances[0].start).toHaveBeenCalledWith(250);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(btn('02:59')).toHaveAttribute('aria-pressed', 'true');
    act(() => {
      fireEvent.click(btn('02:59'));
    });
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(vt.rec.courseSave).not.toHaveBeenCalled();
    const idle = screen.getAllByRole('button', { name: '计时' });
    expect(idle).toHaveLength(1);
    expect(idle[0]).toBeEnabled();
    expect(screen.getAllByRole('button', { name: '去查看' })).toHaveLength(2);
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
    expect(screen.getByRole('textbox')).toBeDisabled();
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
    expect(screen.getAllByRole('button', { name: '去查看' })).toHaveLength(3);
    expect(btn('去做复评')).toBeEnabled();
    expect(txt('2026-01-05 周一 · 今天')).toBeInTheDocument();
  });
});
