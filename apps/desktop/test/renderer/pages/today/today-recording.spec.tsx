import { courseRecordingsStore, vtStore } from '@/lib/store';
import TodayPage from '@/pages/TodayPage';
import {
  installVt,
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
import type { CourseRecordingItem, Plan, PlanDay, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDays } from '../../plan-fixtures';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));

const TODAY = '2026-01-05';
const YESTERDAY = '2026-01-04';
const REL = 'R01/W01/D002-课程-R1-x.webm';

type FakeChunk = { size: number };

class FakeBlob {
  parts: FakeChunk[];
  type: string;
  size: number;
  constructor(parts: FakeChunk[] = [], options?: BlobPropertyBag) {
    this.parts = parts;
    this.type = options?.type ?? '';
    this.size = parts.reduce((sum, p) => sum + p.size, 0);
  }
  async arrayBuffer(): Promise<ArrayBuffer> {
    return new ArrayBuffer(this.size);
  }
}

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = (): boolean => true;
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((e: { data: FakeChunk }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  chunkSize = 8;
  start = vi.fn((timeslice?: number) => {
    this.timeslice = timeslice;
    this.state = 'recording';
  });
  stop = vi.fn(() => {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    if (this.chunkSize > 0) {
      this.ondataavailable?.({ data: { size: this.chunkSize } });
    }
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
let vt: ReturnType<typeof installVt>;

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

/** 昨天只读（可翻前一天），今天第 2 天两项各 1 分钟 */
function stateToday(overrides: Partial<VTState> = {}): VTState {
  const plan: Plan = buildPlan({ startDate: TODAY, restDays: 2 });
  return stateWithPlan({
    plan: withDays(plan, [
      mkDay(YESTERDAY, 1, [['R1', 1]], true),
      mkDay(TODAY, 2, [
        ['R1', 1],
        ['R2', 1],
      ]),
    ]),
    ...overrides,
  });
}

function courseItem(
  overrides: Partial<CourseRecordingItem> = {},
): CourseRecordingItem {
  return {
    rel: REL,
    round: 'R01',
    week: 'W01',
    size: 8,
    mtime: 1,
    roundNo: 1,
    date: TODAY,
    dayIndex: 2,
    itemId: 'R1',
    savedAt: 1,
    ...overrides,
  };
}

/** 覆写 rec：courseSave 返回固定 rel，courseList 始终列出刚保存的那条 */
function installRec(overrides: Record<string, unknown> = {}): void {
  let saved = false;
  vt = installVt({
    rec: {
      courseSave: vi.fn(async () => {
        saved = true;
        return { ok: true as const, rel: REL, bytes: 8 };
      }),
      courseList: vi.fn(async () => ({
        ok: true as const,
        items: saved ? [courseItem()] : [],
      })),
      ...overrides,
    },
  });
}

const btn = (name: string | RegExp): HTMLElement =>
  screen.getByRole('button', { name });
const firstTimer = (): HTMLElement =>
  screen.getAllByRole('button', { name: '计时' })[0];
const timerFor = (id: string): HTMLElement =>
  screen.getByRole('checkbox', { name: '完成：' + EX_BY_ID[id].title });

beforeEach(() => {
  localStorage.clear();
  resetStores();
  resetStores(stateToday());
  navigate.mockReset();
  FakeMediaRecorder.instances = [];
  trackStop.mockReset();
  getUserMedia.mockReset();
  getUserMedia.mockResolvedValue({ getTracks: () => [{ stop: trackStop }] });
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  vi.stubGlobal('Blob', FakeBlob);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
  installRec();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('今日页计时录音会话', () => {
  it('完整计时：先落盘再勾选，自动保存并刷新课程录音账本', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 0));
    renderPage(<TodayPage />);

    act(() => {
      fireEvent.click(screen.getAllByRole('button', { name: '计时' })[0]);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(btn('01:00')).toHaveAttribute('aria-pressed', 'true');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    await waitFor(() => expect(vt.rec.courseSave).toHaveBeenCalledTimes(1));
    const input = vi.mocked(vt.rec.courseSave).mock.calls[0][0];
    expect(input).toMatchObject({
      round: 'R01',
      week: 'W01',
      date: TODAY,
      dayIndex: 2,
      itemId: 'R1',
    });
    expect(input.name).toMatch(/^D002-课程-R1-/);
    expect(input.data).toBeInstanceOf(Uint8Array);
    expect(input.data.byteLength).toBe(8);

    await waitFor(() =>
      expect(vtStore.state.checkins[TODAY].done).toContain('R1'),
    );
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());
    const saved = vi.mocked(vt.state.save).mock.calls[0][0];
    expect(saved.checkins[TODAY].done).toContain('R1');
    expect(courseRecordingsStore.state.map((r) => r.rel)).toEqual([REL]);
    // completeCourseRecording 已刷新账本，保存后不再额外 courseList
    expect(vt.rec.courseList).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(btn('去查看')).toBeEnabled());
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText('计时结束，录音已保存，并已自动打勾'),
    ).toBeInTheDocument();
  });

  it('提前结束：再点计时按钮丢弃录音，无 courseSave、不勾选并提示未保存', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    renderPage(<TodayPage />);

    act(() => {
      fireEvent.click(firstTimer());
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(btn('01:00')).toBeInTheDocument();
    act(() => {
      fireEvent.click(btn('01:00'));
    });

    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(vt.rec.courseSave).not.toHaveBeenCalled();
    expect(vtStore.state.checkins[TODAY]).toBeUndefined();
    expect(screen.getAllByRole('button', { name: '计时' })).toHaveLength(2);
    expect(
      await screen.findByText('已提前结束，本次录音未保存'),
    ).toBeInTheDocument();
  });

  it('离开今日页（卸载）丢弃录音：停 recorder 与麦克风，不保存不勾选', async () => {
    const { unmount } = renderPage(<TodayPage />);
    const user = userEvent.setup();
    await user.click(firstTimer());
    await screen.findByRole('button', { name: '01:00' });
    expect(FakeMediaRecorder.instances).toHaveLength(1);

    unmount();

    expect(FakeMediaRecorder.instances[0].stop).toHaveBeenCalledTimes(1);
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(vt.rec.courseSave).not.toHaveBeenCalled();
    expect(vtStore.state.checkins[TODAY]).toBeUndefined();
  });

  it('麦克风被拒绝：不开始计时与录音，不勾选，提示原因', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('Permission denied'));
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    await user.click(firstTimer());

    expect(
      await screen.findByText('拿不到麦克风：Permission denied，无法开始计时'),
    ).toBeInTheDocument();
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(vtStore.state.checkins[TODAY]).toBeUndefined();
    expect(screen.getAllByRole('button', { name: '计时' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^\d\d:\d\d$/ })).toBeNull();
  });

  it('录音为空（0 字节）：不落盘、不勾选，提示没有录到声音', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    renderPage(<TodayPage />);
    act(() => {
      fireEvent.click(firstTimer());
    });
    await act(async () => {
      await Promise.resolve();
    });
    FakeMediaRecorder.instances[0].chunkSize = 0;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(
      await screen.findByText('没有录到声音，本次未保存'),
    ).toBeInTheDocument();
    expect(vt.rec.courseSave).not.toHaveBeenCalled();
    expect(vtStore.state.checkins[TODAY]).toBeUndefined();
    expect(firstTimer()).toBeEnabled();
  });

  it('courseSave 失败：不调用打勾，提示保存失败并回到可计时', async () => {
    installRec({
      courseSave: vi.fn(async () => ({
        ok: false as const,
        error: '磁盘已满',
      })),
    });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    renderPage(<TodayPage />);
    act(() => {
      fireEvent.click(firstTimer());
    });
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(
      await screen.findByText('录音保存失败：磁盘已满，这一项未打勾'),
    ).toBeInTheDocument();
    expect(vtStore.state.checkins[TODAY]).toBeUndefined();
    expect(trackStop).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(firstTimer()).toBeEnabled());
  });

  it('落盘后账本没有该录音（打勾失败）：不勾选并提示，这一项未打勾', async () => {
    installRec({
      courseList: vi.fn(async () => ({ ok: true as const, items: [] })),
    });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    renderPage(<TodayPage />);
    act(() => {
      fireEvent.click(firstTimer());
    });
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });

    expect(
      await screen.findByText(
        '录音保存失败：没有找到对应的课程录音，不能打勾，这一项未打勾',
      ),
    ).toBeInTheDocument();
    expect(vt.rec.courseSave).toHaveBeenCalledTimes(1);
    expect(vtStore.state.checkins[TODAY]).toBeUndefined();
    await waitFor(() => expect(firstTimer()).toBeEnabled());
  });

  it('计时中互斥且日期切换禁用；自然结束后显示「保存中…」并禁用全部操作', async () => {
    let release: (v: { ok: true; rel: string; bytes: number }) => void = () =>
      undefined;
    const pending = new Promise<{ ok: true; rel: string; bytes: number }>(
      (resolve) => {
        release = resolve;
      },
    );
    installRec({
      courseSave: vi.fn(() => pending),
      courseList: vi.fn(async () => ({
        ok: true as const,
        items: [courseItem()],
      })),
    });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    renderPage(<TodayPage />);

    act(() => {
      fireEvent.click(firstTimer());
    });
    await act(async () => {
      await Promise.resolve();
    });
    // 录音中：另一项计时按钮禁用并标注占用，日期前后按钮禁用
    const other = screen.getByRole('button', { name: '计时' });
    expect(other).toBeDisabled();
    expect(other).toHaveAttribute('title', '另一项正在计时');
    expect(btn('前一天')).toBeDisabled();
    expect(btn('后一天')).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    const saving = await screen.findByRole('button', { name: '保存中…' });
    expect(saving).toBeDisabled();
    expect(screen.getByRole('button', { name: '计时' })).toBeDisabled();
    expect(btn('前一天')).toBeDisabled();
    screen
      .getAllByRole('checkbox')
      .forEach((box) => expect(box).toBeDisabled());
    expect(screen.queryByRole('checkbox', { checked: true })).toBeNull();

    await act(async () => {
      release({ ok: true, rel: REL, bytes: 8 });
      await pending;
    });
    await waitFor(() => expect(btn('去查看')).toBeEnabled());
    expect(btn('前一天')).toBeEnabled();
    expect(vtStore.state.checkins[TODAY].done).toEqual(['R1']);
  });

  it('已勾选项重新开始：取消保留录音与勾选；确认删除录音、取消勾选并可重新计时', async () => {
    const base = stateToday();
    resetStores({
      ...base,
      checkins: {
        [TODAY]: { done: ['R1'], note: '保留了备注', round: 1 },
      },
    });
    courseRecordingsStore.setState(() => [courseItem()]);
    const user = userEvent.setup();
    renderPage(<TodayPage />);

    const box = timerFor('R1');
    expect(box).toBeChecked();
    await user.click(box);
    let dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        `已完成（${EX_BY_ID.R1.title}），要重新开始嘛？`,
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(timerFor('R1')).toBeChecked();
    expect(vt.rec.remove).not.toHaveBeenCalled();

    await user.click(timerFor('R1'));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '重新开始' }));
    await waitFor(() => expect(vt.rec.remove).toHaveBeenCalledWith(REL));
    await waitFor(() => expect(timerFor('R1')).not.toBeChecked());
    expect(timerFor('R1')).toBeDisabled();
    expect(vtStore.state.checkins[TODAY].done).toEqual([]);
    expect(vtStore.state.checkins[TODAY].note).toBe('保留了备注');
    expect(timerFor('R2')).toBeDisabled();
    // 取消勾选后恢复可计时，但不自动开始
    const idle = screen.getAllByRole('button', { name: '计时' });
    expect(idle).toHaveLength(2);
    idle.forEach((b) => expect(b).toBeEnabled());
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
