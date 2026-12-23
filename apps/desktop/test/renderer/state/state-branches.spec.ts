import {
  acceptFailure,
  clearDay,
  defaultState,
  flushNow,
  markAll,
  saveProfile,
  submitAssessment,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { allDays, buildPlan, todayISO } from '@vt/core';
import type { VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SCORES = { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 };
const DAY = '2026-01-05';

describe('store 边界与分支', () => {
  const save = vi.fn<(s: VTState) => Promise<{ ok: true }>>(async () => ({
    ok: true,
  }));

  beforeEach(() => {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: { state: { save, load: vi.fn() } },
    });
    vi.useFakeTimers();
    save.mockReset();
    save.mockResolvedValue({ ok: true });
    vtStore.setState(() => defaultState());
    vtMeta.setState(() => ({ loading: false, error: null }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('initFromDisk 未就绪时 normalize 返回默认值', async () => {
    vi.resetModules();
    const load = vi.fn(async () => ({ ok: true as const, state: null }));
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: { state: { load, save } },
    });
    const mod = await import('@/lib/store');
    await mod.initFromDisk();
    expect(mod.vtStore.state.history).toEqual([]);
    expect(mod.vtStore.state.round).toBe(1);
  });

  it('flushNow 在没有待防抖 timer 时也落盘', async () => {
    await flushNow();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('initFromDisk 注册的 beforeunload 处理器触发 flushNow', async () => {
    vi.resetModules();
    const add = vi.fn();
    const load = vi.fn(async () => ({ ok: true as const, state: null }));
    vi.stubGlobal('window', {
      addEventListener: add,
      vt: { state: { load, save } },
    });
    const mod = await import('@/lib/store');
    await mod.initFromDisk();
    const handler = add.mock.calls[0]?.[1] as () => void;
    handler();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('markAll 与 clearDay 在当天无 checkin 时也被拒绝，且不凭空建记录', () => {
    expect(() =>
      markAll({
        date: DAY,
        dayIndex: 1,
        items: [{ id: 'a', min: 5 }],
      }),
    ).toThrow(Error);
    expect(vtStore.state.checkins[DAY]).toBeUndefined();
    expect(() => clearDay(DAY)).toThrow(Error);
    expect(vtStore.state.checkins[DAY]).toBeUndefined();
  });

  it('submitAssessment 在 f0 为 0 时按无测量处理', () => {
    const res = submitAssessment({ ...INPUT, f0: 0 });
    expect(res.first).toBe(true);
    expect(vtStore.state.scores?.pitchMeasured).toBeUndefined();
  });

  it('基线提交在 round 为 0 或缺省时回退到 1', () => {
    vtStore.setState(() => ({ ...defaultState(), round: 0 }));
    submitAssessment(INPUT);
    expect(vtStore.state.round).toBe(1);
    expect(vtStore.state.plan?.round).toBe(1);
  });

  it('saveProfile 到生效日后刷新待完成日时 scores 为空用默认分数', () => {
    vi.setSystemTime(new Date(2026, 0, 12, 10, 0, 0));
    const plan = buildPlan({
      startDate: '2026-01-12',
      restDays: 2,
      minutes: 20,
    });
    vtStore.setState(() => ({
      ...defaultState(),
      plan,
      scores: null,
      profile: {
        ...defaultState().profile,
        pendingMinutes: 30,
        pendingRestDays: 4,
        pendingFrom: '2026-01-12',
      },
    }));
    saveProfile({});
    expect(vtStore.state.plan?.minutes).toBe(30);
    expect(vtStore.state.plan?.restDays).toBe(4);
    expect(vtStore.state.plan?.replannedAt).toBeTypeOf('number');
    expect(vtStore.state.plan?.scores).toEqual({
      size: 50,
      pitch: 50,
      melody: 50,
      artic: 50,
      comfort: 60,
    });
  });

  it('acceptFailure 在 plan 无 days 且 checkin 无 round 时按日期区间清理', async () => {
    const remove = vi.fn(async () => ({ ok: true as const }));
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: { state: { save, load: vi.fn() }, rec: { remove } },
    });
    const plan = buildPlan({
      startDate: todayISO(),
      restDays: 2,
      minutes: 20,
    });
    plan.weeks = [];
    vtStore.setState(() => ({
      ...defaultState(),
      plan,
      assessments: [
        {
          kind: 'review',
          at: 1,
          date: todayISO(),
          round: 1,
          dayIndex: 1,
          week: 1,
          self: SCORES,
          f0: 210,
          goals: [],
          note: '',
          recording: '',
        },
      ],
      checkins: {
        [todayISO()]: { done: ['a'], note: '' },
        '2025-01-01': { done: ['b'], note: '' },
      },
    }));
    await acceptFailure();
    expect(remove).not.toHaveBeenCalled();
    expect(vtStore.state.checkins['2025-01-01']).toBeDefined();
    expect(vtStore.state.plan).toBeNull();
  });

  it('acceptFailure 在 scores 缺省时仍清空本轮并保留未带轮次的旧记录', async () => {
    const plan = buildPlan({
      startDate: todayISO(),
      restDays: 2,
      minutes: 20,
    });
    allDays(plan)[0].date = todayISO();
    vtStore.setState(() => ({
      ...defaultState(),
      plan,
      scores: null,
      checkins: {
        [todayISO()]: { done: ['a'], note: '', round: 1 },
        '2025-06-01': { done: ['b'], note: '' },
      },
    }));
    await acceptFailure();
    expect(vtStore.state.checkins[DAY]?.done).toBeUndefined();
    expect(vtStore.state.checkins['2025-06-01'].done).toEqual(['b']);
    expect(vtStore.state.scores).toBeNull();
  });
});

const INPUT = {
  self: SCORES,
  f0: 210,
  goals: ['日常对话'],
  note: '',
  recording: 'R01/W01/D001-b.webm',
};
