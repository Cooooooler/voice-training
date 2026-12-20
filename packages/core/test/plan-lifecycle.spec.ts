import type { Plan, Scores, VTState } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  allDays,
  buildDayItems,
  buildPlan,
  completeDay,
  recordingMeta,
  refreshPendingDay,
} from '../src/curriculum';

const BASE_SCORES: Scores = {
  size: 50,
  pitch: 50,
  melody: 50,
  artic: 50,
  comfort: 60,
};

const FIXED_NOW = new Date(2024, 0, 10, 9, 0, 0);

function freezeClock(): void {
  vi.useFakeTimers();
  vi.setSystemTime(FIXED_NOW);
}

function fullScores(n: number): Scores {
  return { size: n, pitch: n, melody: n, artic: n, comfort: n };
}

function makePlan(over: Partial<Plan> = {}): Plan {
  return { ...buildPlan({ startDate: '2026-01-05', minutes: 20 }), ...over };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('refreshPendingDay：只重排当前待完成日', () => {
  it('已锁定历史日不动，待完成日按新分数与时长重排，并把新时长写回 plan.minutes', () => {
    freezeClock();
    const plan = makePlan();
    completeDay(plan, BASE_SCORES, '2026-01-05');
    const lockedSnapshot = structuredClone(plan.weeks[0].days[0]);
    const weak = fullScores(30);
    const out = refreshPendingDay(plan, weak, 30);
    expect(out).toBe(plan);
    expect(plan.weeks[0].days[0]).toEqual(lockedSnapshot);
    expect(plan.weeks[0].days[1].items).toEqual(buildDayItems(1, 2, 30, weak));
    expect(plan.minutes).toBe(30);
    expect(plan.weeks[0].days[1].locked).toBeUndefined();
    expect(plan.scores).toBe(weak);
    expect(plan.replannedAt).toBe(FIXED_NOW.getTime());
  });

  it('不给 minutes 时沿用 plan.minutes 且不改动它', () => {
    freezeClock();
    const plan = makePlan({ minutes: 25 });
    refreshPendingDay(plan, BASE_SCORES);
    expect(plan.minutes).toBe(25);
    expect(plan.weeks[0].days[0].items).toEqual(
      buildDayItems(0, 1, 25, BASE_SCORES),
    );
  });

  it('新时长夹在 10..40 后再写回 plan.minutes', () => {
    freezeClock();
    const low = makePlan({ minutes: 25 });
    refreshPendingDay(low, BASE_SCORES, 5);
    expect(low.minutes).toBe(10);
    expect(low.weeks[0].days[0].items).toEqual(
      buildDayItems(0, 1, 10, BASE_SCORES),
    );
    const high = makePlan({ minutes: 25 });
    refreshPendingDay(high, BASE_SCORES, 99);
    expect(high.minutes).toBe(40);
    const zero = makePlan({ minutes: 25 });
    refreshPendingDay(zero, BASE_SCORES, 0);
    expect(zero.minutes).toBe(10);
  });

  it('本轮已完成（无待完成日）时原样返回', () => {
    const plan = makePlan();
    plan.weeks[0].days[0].locked = true;
    plan.finishedAt = 1;
    const snap = JSON.stringify(plan);
    expect(refreshPendingDay(plan, BASE_SCORES, 30)).toBe(plan);
    expect(JSON.stringify(plan)).toBe(snap);
    expect(plan.minutes).toBe(20);
  });
});

describe('recordingMeta：Rxx 轮目录、Wxx 周目录与 Dxxx 训练日编号', () => {
  const plan = buildPlan({
    startDate: '2026-01-05',
    restDays: 2,
  });

  it('round 取本轮轮次、补零两位；week 取本轮日历周、补零两位；tag 取训练日编号、补零三位', () => {
    expect(recordingMeta(plan, '2026-01-05', 1)).toEqual({
      round: 'R01',
      week: 'W01',
      tag: 'D001',
    });
    expect(recordingMeta(plan, '2026-01-12', 5)).toEqual({
      round: 'R01',
      week: 'W02',
      tag: 'D005',
    });
    expect(recordingMeta(plan, '2026-01-18', 100)).toEqual({
      round: 'R01',
      week: 'W02',
      tag: 'D100',
    });
    expect(recordingMeta(plan, '2026-02-02', 12)).toEqual({
      round: 'R01',
      week: 'W05',
      tag: 'D012',
    });
  });

  it('没有 plan 时回落到 R01 与 W01，日期只影响 week 计算不抛异常', () => {
    expect(recordingMeta(null, '2026-03-04', 100)).toEqual({
      round: 'R01',
      week: 'W01',
      tag: 'D100',
    });
  });

  it('round 跟随 plan.round；两位数以上按至少两位补零', () => {
    expect(recordingMeta({ ...plan, round: 2 }, '2026-01-05', 1)).toEqual({
      round: 'R02',
      week: 'W01',
      tag: 'D001',
    });
    expect(recordingMeta({ ...plan, round: 12 }, '2026-01-05', 1)).toEqual({
      round: 'R12',
      week: 'W01',
      tag: 'D001',
    });
  });
});
describe('selectors：dayDone 等状态派生（完整 VTState）', () => {
  it('buildPlan + completeDay 产出的 plan 能直接挂到 VTState（含 history/round）', () => {
    freezeClock();
    const plan = makePlan();
    completeDay(plan, BASE_SCORES, '2026-01-05');
    const state: VTState = {
      v: 1,
      createdAt: 0,
      profile: {
        startDate: '2026-01-05',
        restDays: 2,
        minutes: 20,
        goals: [],
      },
      plan,
      history: [],
      round: 1,
      checkins: {},
      assessments: [],
      scores: null,
    };
    expect(state.plan?.practiced).toEqual(['2026-01-05']);
    expect(allDays(state.plan)).toHaveLength(2);
    expect(state.plan?.weeks[0].days[0].locked).toBe(true);
    expect(state.history).toEqual([]);
  });
});
