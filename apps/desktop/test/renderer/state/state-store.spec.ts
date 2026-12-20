import {
  clearDay,
  defaultState,
  flushNow,
  markAll,
  resetAllData,
  saveProfile,
  setNote,
  settleFailure,
  submitAssessment,
  toggleItem,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { allDays, buildPlan, todayISO } from '@vt/core';
import type { Plan, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withDays } from '../plan-fixtures';

const SCORES = { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 };
const DAY = '2026-01-05';

describe('store 持久化与动作', () => {
  type SaveResult =
    { ok: true; savedAt?: number } | { ok: false; error: string };
  const save = vi.fn<(snapshot: VTState) => Promise<SaveResult>>(async () => ({
    ok: true,
  }));
  const resetAll = vi.fn<
    () => Promise<{ ok: true } | { ok: false; error: string }>
  >(async () => ({ ok: true }));

  function savedSnapshot(index: number): VTState {
    const call = save.mock.calls[index] as unknown as [VTState];
    return call[0];
  }

  function reset(state: VTState = defaultState()): void {
    vtStore.setState(() => state);
    vtMeta.setState(() => ({ loading: false, error: null }));
  }

  function planWith(opts: Partial<Parameters<typeof buildPlan>[0]> = {}): Plan {
    return buildPlan({
      startDate: todayISO(),
      restDays: 2,
      minutes: 20,
      scores: SCORES,
      ...opts,
    });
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
    reset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('默认状态与 normalize', () => {
    it('defaultState 带 history: []、round: 1 与 restDays: 2', () => {
      const state = defaultState();
      expect(state.history).toEqual([]);
      expect(state.round).toBe(1);
      expect(state.plan).toBeNull();
      expect(state.profile.restDays).toBe(2);
      expect(state.profile.pendingFrom).toBeUndefined();
    });

    it('存储缺 history/round/restDays 时由 initFromDisk 补默认值', async () => {
      vi.resetModules();
      const old = {
        v: 1,
        createdAt: 1,
        profile: {
          startDate: '2026-01-05',
          minutes: 20,
          goals: [],
        },
        plan: null,
        checkins: {},
        assessments: [],
        scores: null,
      } as unknown as VTState;
      const load = vi.fn(async () => ({ ok: true as const, state: old }));
      vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        vt: { state: { load, save } },
      });
      const mod = await import('@/lib/store');
      await mod.initFromDisk();
      expect(mod.vtStore.state.history).toEqual([]);
      expect(mod.vtStore.state.round).toBe(1);
      expect(mod.vtStore.state.profile.restDays).toBe(2);
    });

    it('加载失败时写入 vtMeta.error 且结束 loading', async () => {
      vi.resetModules();
      const load = vi.fn(async () => ({
        ok: false as const,
        error: '读取失败',
      }));
      vi.stubGlobal('window', {
        addEventListener: vi.fn(),
        vt: { state: { load, save } },
      });
      const mod = await import('@/lib/store');
      await mod.initFromDisk();
      expect(mod.vtMeta.state).toEqual({ loading: false, error: '读取失败' });
      expect(mod.vtStore.state.plan).toBeNull();
    });
  });

  describe('打卡动作', () => {
    it('勾选写入 checkins 带当前轮次并立即落盘', async () => {
      toggleItem(DAY, 'w1d1-1', true);
      expect(vtStore.state.checkins[DAY]).toMatchObject({
        done: ['w1d1-1'],
        round: 1,
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(save).toHaveBeenCalledTimes(1);
      expect(savedSnapshot(0).checkins[DAY].done).toEqual(['w1d1-1']);
    });

    it('有 plan 时 round 取 plan.round；取消勾选只摘对应项', () => {
      reset({ ...defaultState(), plan: planWith({ round: 2 }) });
      toggleItem(DAY, 'a', true);
      toggleItem(DAY, 'b', true);
      toggleItem(DAY, 'a', false);
      expect(vtStore.state.checkins[DAY]).toMatchObject({
        done: ['b'],
        round: 2,
      });
    });

    it('markAll 与已有勾选去重并带 round 字段', () => {
      toggleItem(DAY, 'x', true);
      markAll({
        date: DAY,
        dayIndex: 1,
        items: [
          { id: 'x', min: 5 },
          { id: 'y', min: 5 },
        ],
      });
      expect(vtStore.state.checkins[DAY]).toMatchObject({
        done: ['x', 'y'],
        round: 1,
      });
    });

    it('clearDay 清空勾选保留备注并写 round', () => {
      toggleItem(DAY, 'x', true);
      setNote(DAY, '今天嗓子有点干');
      clearDay(DAY);
      expect(vtStore.state.checkins[DAY]).toMatchObject({
        done: [],
        note: '今天嗓子有点干',
        round: 1,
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

    it('flushNow 跳过防抖立即落盘', async () => {
      setNote(DAY, '疼');
      await flushNow();
      expect(save).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(400);
      expect(save).toHaveBeenCalledTimes(1);
    });
  });

  describe('saveProfile', () => {
    it('无 plan 时休息天数与时长直接生效，不产生 pending', () => {
      vtStore.setState(() => ({
        ...defaultState(),
        profile: {
          ...defaultState().profile,
          pendingRestDays: 5,
          pendingMinutes: 40,
          pendingFrom: '2026-01-12',
        },
      }));
      saveProfile({ restDays: 4, minutes: 30 });
      expect(vtStore.state.plan).toBeNull();
      expect(vtStore.state.profile).toMatchObject({
        restDays: 4,
        minutes: 30,
      });
      expect(vtStore.state.profile.pendingRestDays).toBeUndefined();
      expect(vtStore.state.profile.pendingMinutes).toBeUndefined();
      expect(vtStore.state.profile.pendingFrom).toBeUndefined();
    });

    it('本轮进行中：保存后 plan 不变，待生效设置记到下周一', () => {
      reset({ ...defaultState(), plan: planWith(), scores: SCORES });
      saveProfile({ restDays: 4, minutes: 35 });
      const plan = vtStore.state.plan;
      expect.assert(plan, 'plan 应存在');
      expect(plan.restDays).toBe(2);
      expect(plan.minutes).toBe(20);
      expect(plan.replannedAt).toBeUndefined();
      expect(allDays(plan)).toHaveLength(1);
      expect(vtStore.state.profile).toMatchObject({
        restDays: 2,
        minutes: 20,
        pendingRestDays: 4,
        pendingMinutes: 35,
        pendingFrom: '2026-01-12',
      });
    });

    it('多次保存只保留最新待生效值，并挪到最新的下周一', () => {
      reset({ ...defaultState(), plan: planWith(), scores: SCORES });
      saveProfile({ restDays: 4, minutes: 35 });
      vi.setSystemTime(new Date(2026, 0, 8, 10, 0, 0));
      saveProfile({ minutes: 40 });
      expect(vtStore.state.profile.pendingRestDays).toBe(4);
      expect(vtStore.state.profile.pendingMinutes).toBe(40);
      expect(vtStore.state.profile.pendingFrom).toBe('2026-01-12');
      expect(vtStore.state.plan?.restDays).toBe(2);
      expect(vtStore.state.plan?.minutes).toBe(20);
    });

    it('到达 pendingFrom 后再次保存（applyDue）才应用到 plan 并刷新当前日', () => {
      reset({ ...defaultState(), plan: planWith(), scores: SCORES });
      saveProfile({ restDays: 4, minutes: 35 });
      vi.setSystemTime(new Date(2026, 0, 12, 10, 0, 0));
      vtStore.setState((s) => ({
        ...s,
        plan: s.plan
          ? withDays(s.plan, [{ ...allDays(s.plan)[0], date: '2026-01-12' }])
          : s.plan,
      }));
      saveProfile({});
      const plan = vtStore.state.plan;
      expect.assert(plan, 'plan 应存在');
      expect(plan.restDays).toBe(4);
      expect(plan.minutes).toBe(35);
      expect(plan.replannedAt).toBeTypeOf('number');
      expect(allDays(plan)[0].items.length).toBeGreaterThan(0);
      expect(vtStore.state.profile.restDays).toBe(4);
      expect(vtStore.state.profile.minutes).toBe(35);
      // 到点后清掉 pending；值与生效值一致时不再排下一个批次
      expect(vtStore.state.profile.pendingFrom).toBeUndefined();
      expect(vtStore.state.profile.pendingRestDays).toBeUndefined();
      // 再次改成别的值才排下一批（下下周一）
      saveProfile({ restDays: 3 });
      expect(vtStore.state.profile.pendingFrom).toBe('2026-01-19');
      expect(vtStore.state.profile.pendingRestDays).toBe(3);
    });

    it('submitAssessment 在到期日先应用 pending 设置，再锁定当天', () => {
      reset({ ...defaultState(), plan: planWith(), scores: SCORES });
      saveProfile({ restDays: 4, minutes: 35 });
      const day = allDays(vtStore.state.plan ?? null)[0];
      expect.assert(day, 'day 应存在');
      vtStore.setState((s) => ({
        ...s,
        checkins: {
          [day.date]: {
            done: day.items.map((i) => i.id),
            note: '',
            round: 1,
          },
        },
      }));
      vi.setSystemTime(new Date(2026, 0, 12, 10, 0, 0));
      submitAssessment({
        self: SCORES,
        f0: 210,
        goals: ['日常对话'],
        note: '到期复评',
        recording: 'R01/W02/D001-take.webm',
      });
      const plan = vtStore.state.plan;
      expect.assert(plan, 'plan 应存在');
      expect(plan.restDays).toBe(4);
      expect(plan.minutes).toBe(35);
      expect(vtStore.state.profile.restDays).toBe(4);
      expect(vtStore.state.profile.minutes).toBe(35);
      expect(vtStore.state.profile.pendingRestDays).toBeUndefined();
      expect(vtStore.state.profile.pendingFrom).toBeUndefined();
      expect(allDays(plan)[0].locked).toBe(true);
      expect(vtStore.state.assessments).toHaveLength(1);
    });

    it('settleFailure 在到期日先应用 pending 设置再结算', () => {
      reset({ ...defaultState(), plan: planWith(), scores: SCORES });
      saveProfile({ restDays: 4, minutes: 35 });
      vi.setSystemTime(new Date(2026, 0, 12, 10, 0, 0));
      settleFailure();
      expect(vtStore.state.plan?.restDays).toBe(4);
      expect(vtStore.state.plan?.minutes).toBe(35);
      expect(vtStore.state.profile.restDays).toBe(4);
      expect(vtStore.state.profile.pendingFrom).toBeUndefined();
    });
  });

  describe('resetAllData 与持久化错误', () => {
    it('resetAllData 恢复默认状态并落盘一次', async () => {
      reset({ ...defaultState(), plan: planWith() });
      toggleItem(DAY, 'x', true);
      save.mockClear();
      await resetAllData();
      expect(resetAll).toHaveBeenCalledTimes(1);
      expect(vtStore.state).toMatchObject({
        v: 1,
        plan: null,
        history: [],
        round: 1,
        checkins: {},
        assessments: [],
        scores: null,
      });
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('resetAllData 会取消防抖窗口里的旧改动', async () => {
      setNote(DAY, '旧备注');
      await resetAllData();
      await vi.advanceTimersByTimeAsync(400);
      expect(save).toHaveBeenCalledTimes(1);
      expect(savedSnapshot(0).checkins).toEqual({});
    });

    it('resetAllData 失败时抛错且不改 vtStore', async () => {
      reset({ ...defaultState(), plan: planWith() });
      resetAll.mockResolvedValueOnce({ ok: false, error: '只读' });
      await expect(resetAllData()).rejects.toThrow('只读');
      expect(vtStore.state.plan).not.toBeNull();
      expect(save).not.toHaveBeenCalled();
    });

    it('落盘失败写 vtMeta，后续成功清除', async () => {
      save.mockResolvedValueOnce({ ok: false, error: '磁盘已满' });
      setNote(DAY, '写不进去');
      await vi.advanceTimersByTimeAsync(400);
      expect(vtMeta.state.error).toBe('磁盘已满');
      save.mockResolvedValueOnce({ ok: true });
      await flushNow();
      expect(vtMeta.state.error).toBeNull();
    });
  });
});
