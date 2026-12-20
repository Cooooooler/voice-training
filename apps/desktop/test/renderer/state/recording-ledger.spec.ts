import {
  acceptFailure,
  defaultState,
  flushNow,
  submitAssessment,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { allDays, buildPlan, todayISO } from '@vt/core';
import type { Plan, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SCORES = { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 };
const INPUT = {
  self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  f0: 210,
  goals: ['日常对话'],
  note: '第一次',
  recording: 'R01/W01/D001-take.webm',
};

function planWith(): Plan {
  return buildPlan({
    startDate: todayISO(),
    restDays: 2,
    minutes: 20,
    scores: SCORES,
  });
}

function stateWith(plan: Plan | null, extra: Partial<VTState> = {}): VTState {
  return { ...defaultState(), plan, scores: SCORES, ...extra };
}

function doneCheckin(plan: Plan) {
  const day = allDays(plan)[0];
  return {
    [day.date]: { done: day.items.map((i) => i.id), note: '', round: 1 },
  };
}

describe('录音账本：提交后归档、失败保留、启动与重置后清扫', () => {
  const save = vi.fn<(s: VTState) => Promise<{ ok: true }>>(async () => ({
    ok: true,
  }));
  const commit = vi.fn<(rel: string) => Promise<{ ok: true }>>(async () => ({
    ok: true,
  }));
  const sweep = vi.fn<
    (
      used: string[],
    ) => Promise<{ ok: true; removed: number; committed: number }>
  >(async () => ({ ok: true, removed: 0, committed: 0 }));

  function stubVt(extra: Record<string, unknown> = {}): void {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: {
        state: {
          save,
          load: vi.fn(async () => ({ ok: true as const, state: null })),
        },
        rec: { commit, sweep, remove: vi.fn(async () => ({ ok: true })) },
        ...extra,
      },
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    save.mockReset();
    save.mockResolvedValue({ ok: true });
    commit.mockReset();
    commit.mockResolvedValue({ ok: true });
    sweep.mockReset();
    sweep.mockResolvedValue({ ok: true, removed: 0, committed: 0 });
    stubVt();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function reset(state: VTState = defaultState()): void {
    vtStore.setState(() => state);
    vtMeta.setState(() => ({ loading: false, error: null }));
  }

  it('提交复评：新录音先进 plan.pendingRecordings，落盘成功后 commit 归档并从账本移除', async () => {
    const plan = planWith();
    reset(stateWith(plan, { checkins: doneCheckin(plan) }));
    submitAssessment(INPUT);
    // 账本随状态一起落盘
    expect(vtStore.state.plan?.pendingRecordings).toEqual([
      'R01/W01/D001-take.webm',
    ]);
    expect(save.mock.calls[0]?.[0].plan?.pendingRecordings).toEqual([
      'R01/W01/D001-take.webm',
    ]);
    // 落盘成功后归档；归档成功的那条从内存账本移除
    await vi.advanceTimersByTimeAsync(0);
    expect(commit).toHaveBeenCalledWith('R01/W01/D001-take.webm');
    expect(vtStore.state.plan?.pendingRecordings).toBeUndefined();
    expect(vtStore.state.assessments).toHaveLength(1);
  });

  it('commit 失败时账本保留，下一次落盘重试', async () => {
    const plan = planWith();
    reset(stateWith(plan, { checkins: doneCheckin(plan) }));
    commit.mockResolvedValueOnce({ ok: false as unknown as true });
    submitAssessment(INPUT);
    await vi.advanceTimersByTimeAsync(0);
    expect(vtStore.state.plan?.pendingRecordings).toEqual([
      'R01/W01/D001-take.webm',
    ]);
    await flushNow();
    expect(commit).toHaveBeenCalledTimes(2);
    expect(vtStore.state.plan?.pendingRecordings).toBeUndefined();
  });

  it('commit 抛错与 rec 缺省都不影响落盘结果', async () => {
    const plan = planWith();
    reset(stateWith(plan, { checkins: doneCheckin(plan) }));
    commit.mockRejectedValueOnce(new Error('busy'));
    submitAssessment(INPUT);
    await vi.advanceTimersByTimeAsync(0);
    expect(vtStore.state.plan?.pendingRecordings).toEqual([
      'R01/W01/D001-take.webm',
    ]);
    commit.mockResolvedValueOnce({ ok: true });
    await flushNow();
    expect(vtStore.state.plan?.pendingRecordings).toBeUndefined();

    // rec 上没有 commit 时静默跳过（旧版 preload 兼容）
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: { state: { save, load: vi.fn() }, rec: {} },
    });
    reset(stateWith(planWith(), { checkins: doneCheckin(planWith()) }));
    expect(() => submitAssessment(INPUT)).not.toThrow();
    await vi.advanceTimersByTimeAsync(0);
    expect(vtStore.state.plan?.pendingRecordings).toEqual([
      'R01/W01/D001-take.webm',
    ]);
  });

  it('initFromDisk 读盘后按全部评估引用清扫孤儿，sweep 失败不影响加载', async () => {
    const state = stateWith(planWith(), {
      assessments: [
        {
          kind: 'baseline',
          at: 1,
          date: todayISO(),
          round: 1,
          week: 1,
          self: SCORES,
          f0: 200,
          goals: [],
          note: '',
          recording: 'R01/W01/D000-a.webm',
        },
      ],
    });
    const load = vi.fn(async () => ({ ok: true as const, state }));
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: { state: { load, save }, rec: { commit, sweep } },
    });
    vi.resetModules();
    sweep.mockRejectedValueOnce(new Error('denied'));
    const mod = await import('@/lib/store');
    await mod.initFromDisk();
    expect(sweep).toHaveBeenCalledWith(['R01/W01/D000-a.webm']);
    expect(mod.vtMeta.state).toEqual({ loading: false, error: null });
  });

  it('acceptFailure 清空本轮后按剩余评估引用清扫（含已归档历史轮录音）', async () => {
    const plan = planWith();
    reset(
      stateWith(plan, {
        checkins: doneCheckin(plan),
        history: [{ ...plan, round: 0, finishedAt: 5 }],
        assessments: [
          {
            kind: 'review',
            at: 1,
            date: '2025-12-01',
            round: 0,
            dayIndex: 100,
            week: 1,
            self: SCORES,
            f0: 200,
            goals: [],
            note: '旧轮',
            recording: 'R00/W01/D100-old.webm',
          },
        ],
      }),
    );
    await acceptFailure();
    expect(sweep).toHaveBeenCalledWith(['R00/W01/D100-old.webm']);
    expect(vtStore.state.plan).toBeNull();
  });
});
