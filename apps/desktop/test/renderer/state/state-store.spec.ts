import {
  clearDay,
  defaultState,
  flushNow,
  markAll,
  resetAllData,
  saveProfile,
  setNote,
  submitAssessment,
  toggleItem,
  vtMeta,
  vtStore,
  type RebuildMode,
} from '@/lib/store';
import { buildPlan, todayISO } from '@vt/core';
import type { VTApi, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('store 持久化与动作', () => {
  // store 只在 initFromDisk/flushNow 里碰 window，所以这里给一个假 window 就够跑纯逻辑
  type SaveResult =
    { ok: true; savedAt?: number } | { ok: false; error: string };
  const save = vi.fn<(snapshot: VTState) => Promise<SaveResult>>(async () => ({
    ok: true,
  }));
  const resetAll = vi.fn<
    () => Promise<{ ok: true } | { ok: false; error: string }>
  >(async () => ({ ok: true }));

  const DAY = '2026-01-05';

  function savedSnapshot(index: number): VTState {
    const call = save.mock.calls[index] as unknown as [VTState];
    return call[0];
  }

  beforeEach(() => {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: {
        data: { resetAll },
        state: {
          save,
          load: vi.fn(async () => ({ ok: true as const, state: null })),
        },
      },
    });
    vi.useFakeTimers();
    save.mockReset();
    save.mockResolvedValue({ ok: true });
    resetAll.mockReset();
    resetAll.mockResolvedValue({ ok: true });
    vtStore.setState(() => defaultState());
    vtMeta.setState(() => ({ loading: false, error: null }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('打卡动作', () => {
    it('勾选会写入 checkins 并立即落盘（不等防抖）', async () => {
      toggleItem(DAY, 'w1d1-1', true);
      expect(vtStore.state.checkins[DAY].done).toEqual(['w1d1-1']);

      await vi.advanceTimersByTimeAsync(0);
      expect(save).toHaveBeenCalledTimes(1);
      expect(savedSnapshot(0).checkins[DAY].done).toEqual(['w1d1-1']);
    });

    it('取消勾选只摘掉对应项', () => {
      toggleItem(DAY, 'a', true);
      toggleItem(DAY, 'b', true);
      toggleItem(DAY, 'a', false);
      expect(vtStore.state.checkins[DAY].done).toEqual(['b']);
    });

    it('markAll 与已有的勾选去重', () => {
      toggleItem(DAY, 'x', true);
      markAll({
        date: DAY,
        weekIndex: 1,
        items: [
          { id: 'x', min: 5 },
          { id: 'y', min: 5 },
        ],
      } as never);
      expect(vtStore.state.checkins[DAY].done).toEqual(['x', 'y']);
    });

    it('clearDay 清空勾选但保留当天备注', () => {
      toggleItem(DAY, 'x', true);
      setNote(DAY, '今天嗓子有点干');
      clearDay(DAY);
      expect(vtStore.state.checkins[DAY]).toEqual({
        done: [],
        note: '今天嗓子有点干',
      });
    });
  });

  describe('备注防抖', () => {
    it('400ms 内不落盘，到点才写一次', async () => {
      setNote(DAY, '闷');
      setNote(DAY, '闷 / 挤');
      await vi.advanceTimersByTimeAsync(399);
      expect(save).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(save).toHaveBeenCalledTimes(1);
      expect(savedSnapshot(0).checkins[DAY].note).toBe('闷 / 挤');
    });

    it('flushNow 跳过防抖立即落盘（关窗兜底走这条）', async () => {
      setNote(DAY, '疼');
      await flushNow();
      expect(save).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(400);
      expect(save).toHaveBeenCalledTimes(1);
    });
  });

  describe('复评', () => {
    const input = {
      self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
      f0: 210,
      goals: ['日常对话'],
      note: '第一次',
      recording: 'W01/take.webm',
    };
    it('首次提交会建出 12 周计划并算出五维分；缺音高时拒绝', () => {
      expect(() => submitAssessment({ ...input, f0: null })).toThrow(
        '没有测到有效音高，不能提交评估',
      );
      const res = submitAssessment(input);
      expect(res.first).toBe(true);
      expect(vtStore.state.plan?.weeks).toHaveLength(12);
      expect(vtStore.state.scores).not.toBeNull();
      expect(vtStore.state.assessments).toHaveLength(1);
    });

    it('再次提交只追加记录并重排后续，first 变 false；每条都带绑定录音', () => {
      submitAssessment(input);
      const res = submitAssessment({
        ...input,
        note: '第二次',
        recording: 'W03/second.webm',
      });
      expect(res.first).toBe(false);
      expect(vtStore.state.assessments).toHaveLength(2);
      expect(vtStore.state.assessments[1].note).toBe('第二次');
      expect(vtStore.state.assessments.map((a) => a.recording)).toEqual([
        'W01/take.webm',
        'W03/second.webm',
      ]);
    });
  });

  describe('持久化错误', () => {
    it('防抖落盘失败把 error 写入 vtMeta，后续成功后清除', async () => {
      save.mockResolvedValueOnce({ ok: false, error: '磁盘已满' });
      setNote(DAY, '写不进去');
      await vi.advanceTimersByTimeAsync(400);

      expect(save).toHaveBeenCalledTimes(1);
      expect(vtMeta.state.error).toBe('磁盘已满');

      save.mockResolvedValueOnce({ ok: true });
      await flushNow();
      expect(save).toHaveBeenCalledTimes(2);
      expect(vtMeta.state.error).toBeNull();
    });

    it('flushNow 没有待防抖 timer 也会落盘', async () => {
      await flushNow();

      expect(save).toHaveBeenCalledTimes(1);
      expect(savedSnapshot(0)).toEqual(vtStore.state);
    });
  });

  const SCORES = { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 };

  function storeWithPlan(): VTState {
    const state: VTState = {
      ...defaultState(),
      scores: { ...SCORES },
      plan: buildPlan({
        startDate: todayISO(),
        trainingDays: [1, 2, 3, 4, 5],
        minutes: 20,
        scores: SCORES,
      }),
    };
    vtStore.setState(() => state);
    return state;
  }

  describe('saveProfile', () => {
    it('keep 只更新 plan 的时长与训练日，不重排 weeks', async () => {
      const original = storeWithPlan();
      const originalPlan = original.plan;
      expect.assert(originalPlan, '夹具应带 plan');

      saveProfile({ minutes: 35, trainingDays: [0, 1, 2, 3, 4, 5, 6] }, 'keep');

      expect(vtStore.state.profile.minutes).toBe(35);
      expect(vtStore.state.profile.trainingDays).toEqual([0, 1, 2, 3, 4, 5, 6]);
      const plan = vtStore.state.plan;
      expect.assert(plan, 'plan 应已建立');
      expect(plan.minutes).toBe(35);
      expect(plan.trainingDays).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(plan.weeks).toEqual(originalPlan.weeks);
      expect(plan.replannedAt).toBeUndefined();

      await vi.advanceTimersByTimeAsync(0);
      expect(savedSnapshot(0).profile.minutes).toBe(35);
    });

    it('rebuildUpcoming 按新资料重排今天及之后的计划', async () => {
      const original = storeWithPlan();
      const originalPlan = original.plan;
      expect.assert(originalPlan, '夹具应带 plan');
      const originalDates = originalPlan.weeks.map((w) =>
        w.days.map((d) => d.date),
      );
      const originalFirstItems = originalPlan.weeks[0].days[0].items;

      saveProfile(
        { minutes: 35, trainingDays: [0, 1, 2, 3, 4, 5, 6] },
        'rebuildUpcoming',
      );

      const plan = vtStore.state.plan;
      expect.assert(plan, 'plan 应已建立');
      const today = todayISO();
      const days = plan.weeks.flatMap((w) => w.days);
      expect(plan.minutes).toBe(35);
      expect(plan.scores).toEqual(SCORES);
      expect(plan.replannedAt).toBeTypeOf('number');
      expect(days.every((d) => d.date >= today)).toBe(true);
      for (const day of days) {
        expect(day.replanned).toBe(true);
        expect(day.done).toBe(false);
      }
      expect(plan.weeks.map((w) => w.days.map((d) => d.date))).toEqual(
        originalDates,
      );
      expect(days[0].items).not.toEqual(originalFirstItems);
    });

    it('rebuildAll 按新资料和分数重建整份 12 周计划', async () => {
      const original = storeWithPlan();
      const originalPlan = original.plan;
      expect.assert(originalPlan, '夹具应带 plan');

      saveProfile(
        { minutes: 35, trainingDays: [0, 1, 2, 3, 4, 5, 6] },
        'rebuildAll',
      );

      const plan = vtStore.state.plan;
      expect.assert(plan, 'plan 应已建立');
      expect(plan.weeks).toHaveLength(12);
      expect(plan.weeks[0].days).toHaveLength(7);
      expect(plan.minutes).toBe(35);
      expect(plan.trainingDays).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(plan.scores).toEqual(SCORES);
      expect(plan.replannedAt).toBeUndefined();
      expect(plan.weeks.flatMap((w) => w.days).some((d) => d.replanned)).toBe(
        false,
      );
      expect(plan.weeks).not.toEqual(originalPlan.weeks);
    });

    it('无 plan 时三种 mode 都只更新 profile 且不崩', () => {
      const modes: RebuildMode[] = ['keep', 'rebuildUpcoming', 'rebuildAll'];
      for (const mode of modes) {
        expect(() => saveProfile({ minutes: 30 }, mode)).not.toThrow();
        expect(vtStore.state.plan).toBeNull();
        expect(vtStore.state.profile.minutes).toBe(30);
      }
    });
  });

  describe('resetAllData', () => {
    it('调用 data.resetAll 后恢复默认状态并落盘一次', async () => {
      storeWithPlan();
      toggleItem(DAY, 'x', true);
      save.mockClear();

      await resetAllData();

      expect(resetAll).toHaveBeenCalledTimes(1);
      expect(vtStore.state).toMatchObject({
        v: 1,
        plan: null,
        checkins: {},
        assessments: [],
        scores: null,
      });
      expect(vtStore.state.profile).toEqual(defaultState().profile);
      expect(save).toHaveBeenCalledTimes(1);
      expect(savedSnapshot(0)).toEqual(vtStore.state);
    });

    it('取消 400ms 防抖，不把旧备注写盘', async () => {
      setNote(DAY, 'x');

      await resetAllData();
      await vi.advanceTimersByTimeAsync(400);

      expect(save).toHaveBeenCalledTimes(1);
      expect(savedSnapshot(0).checkins).toEqual({});
    });

    it('data.resetAll 失败时抛错且不改 vtStore', async () => {
      storeWithPlan();
      resetAll.mockResolvedValueOnce({ ok: false, error: '只读' });

      await expect(resetAllData()).rejects.toThrow('只读');

      expect(vtStore.state.plan).not.toBeNull();
      expect(save).not.toHaveBeenCalled();
    });
  });
});

describe('initFromDisk 启动（模块重置）', () => {
  type LoadResult = Awaited<ReturnType<VTApi['state']['load']>>;
  type SaveResult = Awaited<ReturnType<VTApi['state']['save']>>;

  const DAY = '2026-02-02';

  const load = vi.fn<() => Promise<LoadResult>>();
  const save = vi.fn<(snapshot: VTState) => Promise<SaveResult>>();
  const addEventListener = vi.fn();

  const fakeWindow = {
    addEventListener,
    vt: { state: { load, save } },
    __vtFlush: undefined as (() => Promise<void>) | undefined,
  };

  function loadedState(): VTState {
    return {
      v: 1,
      createdAt: 123456,
      profile: {
        startDate: '2026-02-02',
        trainingDays: [1, 3, 5],
        minutes: 25,
        goals: ['日常对话'],
      },
      plan: null,
      checkins: { [DAY]: { done: ['w1d1-1'], note: '已读到磁盘', at: 1 } },
      assessments: [],
      scores: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
    };
  }

  beforeEach(() => {
    vi.resetModules();
    load.mockReset();
    load.mockResolvedValue({ ok: true, state: null });
    save.mockReset();
    save.mockResolvedValue({ ok: true, savedAt: 1 });
    addEventListener.mockReset();
    fakeWindow.__vtFlush = undefined;
    vi.stubGlobal('window', fakeWindow);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('成功加载磁盘状态并结束 loading', async () => {
    const loaded = loadedState();
    load.mockResolvedValue({ ok: true, state: loaded });
    const store = await import('@/lib/store');

    await store.initFromDisk();

    expect(load).toHaveBeenCalledTimes(1);
    expect(store.vtStore.state).toEqual(loaded);
    expect(store.vtMeta.state).toEqual({ loading: false, error: null });
  });

  it('加载失败把 error 写入 vtMeta 并结束 loading', async () => {
    load.mockResolvedValue({ ok: false, error: '读取 state.json 失败' });
    const store = await import('@/lib/store');

    await store.initFromDisk();

    expect(store.vtMeta.state).toEqual({
      loading: false,
      error: '读取 state.json 失败',
    });
    expect(store.vtStore.state.plan).toBeNull();
    expect(store.vtStore.state.v).toBe(1);
  });

  it('重复调用只加载一次并只注册一次 beforeunload', async () => {
    const store = await import('@/lib/store');

    await Promise.all([
      store.initFromDisk(),
      store.initFromDisk(),
      store.initFromDisk(),
    ]);
    await store.initFromDisk();

    expect(load).toHaveBeenCalledTimes(1);
    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(addEventListener).toHaveBeenCalledWith(
      'beforeunload',
      expect.any(Function),
    );
  });

  it('注册 beforeunload 与 window.__vtFlush，两者都会立即落盘', async () => {
    const store = await import('@/lib/store');
    await store.initFromDisk();

    expect(addEventListener).toHaveBeenCalledWith(
      'beforeunload',
      expect.any(Function),
    );
    expect(fakeWindow.__vtFlush).toBeTypeOf('function');

    const handler = addEventListener.mock.calls[0]?.[1] as () => void;
    store.vtStore.setState((s) => ({
      ...s,
      checkins: { [DAY]: { done: [], note: '关窗前待落盘' } },
    }));
    handler();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].checkins[DAY].note).toBe('关窗前待落盘');

    store.vtStore.setState((s) => ({
      ...s,
      checkins: { [DAY]: { done: [], note: '手动 flush' } },
    }));
    await fakeWindow.__vtFlush?.();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].checkins[DAY].note).toBe('手动 flush');
  });
});
