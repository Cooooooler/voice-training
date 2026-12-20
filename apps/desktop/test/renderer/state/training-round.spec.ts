import {
  defaultState,
  newRound,
  submitAssessment,
  vtMeta,
  vtStore,
} from '@/lib/store';
import {
  allDays,
  buildPlan,
  isDayDone,
  parseISO,
  pendingDay,
  toISO,
  todayISO,
} from '@vt/core';
import type { Assessment, Plan, PlanDay, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { weekOfDate } from '../plan-fixtures';

const SCORES = { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 };
const INPUT = {
  self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  f0: 210,
  goals: ['日常对话'],
  note: '第一次',
  recording: 'R01/W01/D001-take.webm',
};

function planWith(opts: Partial<Parameters<typeof buildPlan>[0]> = {}): Plan {
  return buildPlan({
    startDate: todayISO(),
    restDays: 2,
    minutes: 20,
    scores: SCORES,
    ...opts,
  });
}

function doneCheckin(day: PlanDay, round: number) {
  return { done: day.items.map((i) => i.id), note: '', round };
}

function stateWith(plan: Plan | null, extra: Partial<VTState> = {}): VTState {
  return { ...defaultState(), plan, scores: SCORES, ...extra };
}

describe('store 的轮次流程', () => {
  const save = vi.fn<(snapshot: VTState) => Promise<{ ok: true }>>(
    async () => ({ ok: true }),
  );
  const remove = vi.fn<(rel: string) => Promise<{ ok: true }>>(async () => ({
    ok: true,
  }));

  function reset(state: VTState = defaultState()): void {
    vtStore.setState(() => state);
    vtMeta.setState(() => ({ loading: false, error: null }));
  }

  beforeEach(() => {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      vt: {
        state: { save, load: vi.fn() },
        rec: { remove },
      },
    });
    vi.useFakeTimers();
    save.mockReset();
    save.mockResolvedValue({ ok: true });
    remove.mockReset();
    remove.mockResolvedValue({ ok: true });
    reset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('submitAssessment', () => {
    it('缺录音或音高时拒绝', () => {
      expect(() => submitAssessment({ ...INPUT, recording: '' })).toThrow(
        '没有录音不能提交评估',
      );
      expect(() => submitAssessment({ ...INPUT, f0: null })).toThrow(
        '没有测到有效音高，不能提交评估',
      );
    });

    it('首次基线：建第 1 天计划并写一条 kind=baseline 的评估（无 dayIndex）', () => {
      const res = submitAssessment(INPUT);
      expect(res.first).toBe(true);
      const plan = vtStore.state.plan;
      expect.assert(plan, 'plan 应已建立');
      expect(plan.round).toBe(1);
      expect(allDays(plan)).toHaveLength(1);
      expect(allDays(plan)[0].dayIndex).toBe(1);
      expect(vtStore.state.scores).not.toBeNull();
      expect(vtStore.state.assessments).toHaveLength(1);
      expect(vtStore.state.assessments[0]).toMatchObject({
        kind: 'baseline',
        round: 1,
        week: 1,
        date: todayISO(),
        recording: INPUT.recording,
      });
      expect(vtStore.state.assessments[0]).not.toHaveProperty('dayIndex');
      expect(vtStore.state.profile.startDate).toBe(todayISO());
    });

    it('当天已有复评记录但练习没勾完：不算已复评，不能覆盖提交，store 拒绝', () => {
      const plan = planWith();
      const day = allDays(plan)[0];
      const prior: Assessment = {
        kind: 'review',
        at: 1,
        date: day.date,
        round: 1,
        dayIndex: 1,
        week: 1,
        self: INPUT.self,
        f0: 200,
        goals: [],
        note: '上次',
        recording: 'R01/W01/D001-old.webm',
      };
      // 有评估记录，但 checkins 为空（练习没勾完）
      reset(stateWith(plan, { assessments: [prior], checkins: {} }));
      expect(() =>
        submitAssessment({
          ...INPUT,
          note: '想覆盖',
          recording: 'R01/W01/D001-new.webm',
        }),
      ).toThrow('当天练习还没全部完成，完成后再提交复评');
      expect(vtStore.state.assessments).toHaveLength(1);
      expect(vtStore.state.assessments[0].note).toBe('上次');
      expect(save).not.toHaveBeenCalled();

      // 勾完之后才允许覆盖
      vtStore.setState((v) => ({
        ...v,
        checkins: { [day.date]: doneCheckin(day, 1) },
      }));
      submitAssessment({
        ...INPUT,
        note: '覆盖成功',
        recording: 'R01/W01/D001-new.webm',
      });
      expect(vtStore.state.assessments).toHaveLength(1);
      expect(vtStore.state.assessments[0]).toMatchObject({
        note: '覆盖成功',
        recording: 'R01/W01/D001-new.webm',
        dayIndex: 1,
      });
    });

    it('待完成日未全部勾完时抛错且不改状态', () => {
      reset(stateWith(planWith()));
      expect(() => submitAssessment(INPUT)).toThrow(
        '当天练习还没全部完成，完成后再提交复评',
      );
      expect(vtStore.state.assessments).toHaveLength(0);
      expect(save).not.toHaveBeenCalled();
    });

    it('已锁定或无待完成日时拒绝', () => {
      const plan = planWith();
      allDays(plan)[0].locked = true;
      reset(stateWith(plan));
      expect(() => submitAssessment(INPUT)).toThrow(
        '当天练习还没全部完成，完成后再提交复评',
      );
    });

    it('当日全部勾完：锁定当天、排下一天并写 dayIndex=1 评估', () => {
      const plan = planWith();
      const day = allDays(plan)[0];
      expect(isDayDone(day, doneCheckin(day, 1))).toBe(true);
      reset(stateWith(plan, { checkins: { [day.date]: doneCheckin(day, 1) } }));
      const res = submitAssessment({ ...INPUT, note: '复评' });
      expect(res.first).toBe(false);
      const next = vtStore.state.plan;
      expect.assert(next, 'plan 应存在');
      expect(allDays(next)).toHaveLength(2);
      expect(allDays(next)[0].locked).toBe(true);
      expect(allDays(next)[1].dayIndex).toBe(2);
      expect(allDays(next)[1].date).toBe(allDays(next)[1].date);
      expect(allDays(next)[1].date > day.date).toBe(true);
      expect(pendingDay(next)?.date).toBe(allDays(next)[1].date);
      expect(vtStore.state.assessments[0]).toMatchObject({
        round: 1,
        dayIndex: 1,
        week: weekOfDate(plan, day.date),
        note: '复评',
      });
    });

    it('同一天再次提交：覆盖当天评估、重排下一天且不新增计划日', () => {
      const plan = planWith();
      const day = allDays(plan)[0];
      reset(stateWith(plan, { checkins: { [day.date]: doneCheckin(day, 1) } }));
      submitAssessment(INPUT);
      const firstPlan = vtStore.state.plan;
      expect.assert(firstPlan, 'plan 应存在');
      const nextDayBefore = structuredClone(allDays(firstPlan)[1]);
      const oldRel = vtStore.state.assessments[0].recording;
      expect(vtStore.state.assessments).toHaveLength(1);

      const res = submitAssessment({
        ...INPUT,
        self: {
          ...SCORES,
          pitch: 20,
          comfort: 20,
          size: 20,
          melody: 20,
          artic: 20,
        },
        f0: 90,
        goals: ['工作汇报'],
        note: '第二次',
        recording: 'R01/W01/D001-second.webm',
      });

      expect(res.first).toBe(false);
      expect(vtStore.state.assessments).toHaveLength(1);
      expect(vtStore.state.assessments[0]).toMatchObject({
        round: 1,
        dayIndex: 1,
        week: weekOfDate(plan, day.date),
        note: '第二次',
        goals: ['工作汇报'],
        f0: 90,
        recording: 'R01/W01/D001-second.webm',
      });
      const next = vtStore.state.plan;
      expect.assert(next, 'plan 应存在');
      expect(allDays(next)).toHaveLength(2);
      expect(allDays(next)[1].dayIndex).toBe(2);
      expect(allDays(next)[1].items).not.toEqual(nextDayBefore.items);
      expect(allDays(next)[1].items).toHaveLength(nextDayBefore.items.length);
      expect(next.scores).toEqual(vtStore.state.scores);
      expect(vtStore.state.profile.goals).toEqual(['工作汇报']);
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith(oldRel);
    });

    it('同轮同 dayIndex 已有评估时替换而不新增', () => {
      const plan = planWith({ round: 2 });
      const day = allDays(plan)[0];
      const old: Assessment = {
        kind: 'review',
        at: 1,
        date: day.date,
        round: 2,
        dayIndex: 1,
        week: weekOfDate(plan, day.date),
        self: INPUT.self,
        f0: 200,
        goals: [],
        note: '旧',
        recording: 'R01/W01/D001-old.webm',
      };
      reset(
        stateWith(plan, {
          round: 2,
          assessments: [old],
          checkins: { [day.date]: doneCheckin(day, 2) },
        }),
      );
      submitAssessment({
        ...INPUT,
        note: '新',
        recording: 'R01/W01/D001-new.webm',
      });
      expect(vtStore.state.assessments).toHaveLength(1);
      expect(vtStore.state.assessments[0]).toMatchObject({
        note: '新',
        recording: 'R01/W01/D001-new.webm',
        round: 2,
        dayIndex: 1,
      });
    });

    it('第 100 天复评后写 finishedAt 且不再排新一天', () => {
      const plan = planWith();
      plan.weeks[0].days[0] = { ...plan.weeks[0].days[0], dayIndex: 100 };
      const day = allDays(plan)[0];
      reset(stateWith(plan, { checkins: { [day.date]: doneCheckin(day, 1) } }));
      submitAssessment(INPUT);
      const next = vtStore.state.plan;
      expect.assert(next, 'plan 应存在');
      expect(next.finishedAt).toBeTypeOf('number');
      expect(allDays(next)).toHaveLength(1);
      expect(allDays(next)[0].locked).toBe(true);
      const recorded = vtStore.state.assessments[0];
      expect.assert(recorded?.kind === 'review', '复评记录应带 kind=review');
      expect(recorded.dayIndex).toBe(100);
    });

    it('保留先前轮次的评估与打卡', () => {
      const plan = planWith({ round: 2 });
      const day = allDays(plan)[0];
      const prior: Assessment = {
        kind: 'review',
        at: 1,
        date: '2026-01-05',
        round: 1,
        dayIndex: 100,
        week: 1,
        self: INPUT.self,
        f0: 200,
        goals: [],
        note: '上一轮',
        recording: 'R01/W01/D100-old.webm',
      };
      reset(
        stateWith(plan, {
          round: 2,
          assessments: [prior],
          checkins: { [day.date]: doneCheckin(day, 2) },
        }),
      );
      submitAssessment(INPUT);
      expect(vtStore.state.assessments.map((a) => a.round)).toEqual([1, 2]);
      expect(vtStore.state.round).toBe(2);
    });
  });

  describe('newRound', () => {
    it('未完成时不做任何事', () => {
      reset(stateWith(planWith()));
      newRound();
      expect(vtStore.state.round).toBe(1);
      expect(vtStore.state.history).toEqual([]);
      expect(save).not.toHaveBeenCalled();
    });

    it('本轮完成时归档 plan、轮次 +1 并从明天起排，休息天数与分数沿用', () => {
      const plan = planWith({ restDays: 2 });
      plan.practiced = ['2025-12-30', '2025-12-31'];
      plan.finishedAt = 123;
      const prior: Assessment = {
        kind: 'review',
        at: 1,
        date: '2026-01-05',
        round: 1,
        dayIndex: 100,
        week: 1,
        self: INPUT.self,
        f0: 210,
        goals: [],
        note: '旧轮',
        recording: 'R01/W01/D100-x.webm',
      };
      reset(
        stateWith(plan, {
          profile: { ...defaultState().profile, restDays: 3 },
          assessments: [prior],
          checkins: { '2026-01-05': { done: ['a'], note: '', round: 1 } },
        }),
      );
      newRound();
      expect(vtStore.state.round).toBe(2);
      expect(vtStore.state.history).toHaveLength(1);
      expect(vtStore.state.history[0]).toEqual(plan);
      const next = vtStore.state.plan;
      expect.assert(next, 'plan 应存在');
      expect(next.round).toBe(2);
      expect(allDays(next)).toHaveLength(1);
      const tomorrow = (() => {
        const d = parseISO(todayISO());
        d.setDate(d.getDate() + 1);
        return toISO(d);
      })();
      expect(next.startDate).toBe(tomorrow);
      expect(allDays(next)[0].date).toBe(tomorrow);
      expect(allDays(next)[0].date > todayISO()).toBe(true);
      expect(next.restDays).toBe(3);
      expect(next.practiced).toEqual([]);
      expect(vtStore.state.history[0].practiced).toEqual([
        '2025-12-30',
        '2025-12-31',
      ]);
      expect(next.scores).toEqual(SCORES);
      expect(vtStore.state.assessments).toHaveLength(1);
      expect(vtStore.state.checkins['2026-01-05'].round).toBe(1);
    });
  });
});
