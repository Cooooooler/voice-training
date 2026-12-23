import type { Checkin, Plan, PlanDay, VTState } from '@vt/shared';
import { describe, expect, it } from 'vitest';
import {
  allDays,
  buildPlan,
  calendarWeek,
  completeDay,
  DEFAULT_SCORES,
  parseISO,
} from '../src/curriculum';
import {
  completedDays,
  heatYear,
  missedInWeek,
  nextTrainingDate,
  weeklyAllowance,
  weekOf,
} from '../src/selectors';
import { weeksOf } from './plan-weeks-fixture';

function makePlan(days: PlanDay[], over: Partial<Plan> = {}): Plan {
  const startDate = over.startDate ?? '2026-01-05';
  return {
    round: 1,
    generatedAt: 0,
    minutes: 20,
    restDays: 2,
    startDate,
    scores: DEFAULT_SCORES,
    weeks: weeksOf(startDate, days),
    missed: [],
    practiced: [],
    ...over,
  };
}

function day(date: string, dayIndex: number, ids = ['R1', 'R2']): PlanDay {
  return {
    date,
    dayIndex,
    items: ids.map((id) => ({ id, min: 3 })),
  };
}

function makeState(
  plan: Plan | null,
  checkins: Record<string, Checkin> = {},
): VTState {
  return {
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
    checkins,
    assessments: [],
    scores: null,
  };
}

/** 5 天计划；01-05 全做、01-06 只做一半、01-07 未做、01-08 全做、01-09 今天未做 */
const WEEK_PLAN = makePlan([
  day('2026-01-05', 1),
  day('2026-01-06', 2),
  day('2026-01-07', 3),
  day('2026-01-08', 4),
  day('2026-01-09', 5),
  day('2026-01-12', 6),
]);
const WEEK_STATE = makeState(WEEK_PLAN, {
  '2026-01-05': { done: ['R1', 'R2'], note: '' },
  '2026-01-06': { done: ['R1'], note: '' },
  '2026-01-08': { done: ['R1', 'R2'], note: '' },
});

function allCells(state: VTState, today: string) {
  return heatYear(state, today)
    .flatMap((w) => w.cells)
    .filter((d): d is NonNullable<typeof d> => d !== null);
}

describe('heatYear：截至今天的 365 天日历格', () => {
  it('53 列 × 7 行，每列从周一开始，首列起点是 365 天起点回退到的周一', () => {
    const weeks = heatYear(WEEK_STATE, '2026-01-09');
    expect(weeks).toHaveLength(53);
    expect(weeks.every((w) => w.cells.length === 7)).toBe(true);
    weeks.forEach((w) => {
      const first = w.cells.find((c) => c !== null);
      if (first) expect(parseISO(first.date).getDay()).toBe(1);
    });
    // 2026-01-09 减 364 天是 2025-01-10（周五），回退到周一 2025-01-06
    expect(weeks[0].cells[0]?.date).toBe('2025-01-06');
    expect(parseISO('2025-01-06').getDay()).toBe(1);
  });

  it('每列有唯一稳定 key（列周一 ISO 日期）；week 相对本轮基线周，本轮前列 ≤0', () => {
    const weeks = heatYear(WEEK_STATE, '2026-01-09');
    const keys = weeks.map((w) => w.key);
    expect(new Set(keys).size).toBe(weeks.length);
    expect(keys[0]).toBe('2025-01-06');
    expect(keys[52]).toBe('2026-01-05');
    weeks.forEach((w, i) => {
      expect(w.key).toBe(weeks[i].cells.find((c) => c !== null)?.date);
      expect(w.week).toBe(calendarWeek('2026-01-05', w.key));
      expect(w.label).toBe(w.week >= 1 ? 'W' + w.week : '');
    });
  });

  it('包含基线周（2026-01-05 所在列）的列 week=1、label=W1；上一列 ≤0 且 label 为空', () => {
    const weeks = heatYear(WEEK_STATE, '2026-01-09');
    const baselineCol = weeks.find((w) => w.key === '2026-01-05')!;
    expect(baselineCol.week).toBe(1);
    expect(baselineCol.label).toBe('W1');
    expect(baselineCol.cells[0]?.date).toBe('2026-01-05');
    const prev = weeks[weeks.indexOf(baselineCol) - 1];
    expect(prev.key).toBe('2025-12-29');
    expect(prev.week).toBeLessThanOrEqual(0);
    expect(prev.label).toBe('');
    const first = weeks[0];
    expect(first.week).toBeLessThan(0);
    expect(first.label).toBe('');
  });

  it('之后每个周一 +1：2026-01-12 → W2、2026-01-19 → W3、2026-02-02 → W5', () => {
    const weeks = heatYear(WEEK_STATE, '2026-02-04');
    const byKey = new Map(weeks.map((w) => [w.key, w] as const));
    expect(byKey.get('2026-01-05')).toMatchObject({ week: 1, label: 'W1' });
    expect(byKey.get('2026-01-12')).toMatchObject({ week: 2, label: 'W2' });
    expect(byKey.get('2026-01-19')).toMatchObject({ week: 3, label: 'W3' });
    expect(byKey.get('2026-01-26')).toMatchObject({ week: 4, label: 'W4' });
    expect(byKey.get('2026-02-02')).toMatchObject({ week: 5, label: 'W5' });
    expect(byKey.get('2025-12-29')).toMatchObject({ week: 0, label: '' });
  });

  it('没有 plan 时每列 week=0、label 为空串，key 仍唯一', () => {
    const weeks = heatYear(makeState(null), '2026-01-09');
    expect(weeks.every((w) => w.week === 0 && w.label === '')).toBe(true);
    expect(new Set(weeks.map((w) => w.key)).size).toBe(weeks.length);
  });

  it('每格只到 today 为止，之后的位置是 null 占位', () => {
    const weeks = heatYear(WEEK_STATE, '2026-01-09');
    const flat = weeks.flatMap((w) => w.cells);
    expect(flat.filter((c) => c === null)).toHaveLength(2);
    expect(weeks[52].cells.map((c) => c?.date ?? null)).toEqual([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-01-09',
      null,
      null,
    ]);
    const nonNull = allCells(WEEK_STATE, '2026-01-09');
    expect(nonNull).toHaveLength(369);
    expect(nonNull[nonNull.length - 1].date).toBe('2026-01-09');
  });

  it('今天落在周中候选格数：2026-01-06（周二）有 366 格有效、5 格空位', () => {
    const weeks = heatYear(WEEK_STATE, '2026-01-06');
    expect(weeks).toHaveLength(53);
    const flat = weeks.flatMap((w) => w.cells);
    expect(flat.filter((c) => c !== null)).toHaveLength(366);
    expect(flat.filter((c) => c === null)).toHaveLength(5);
    expect(allCells(WEEK_STATE, '2026-01-06')[0].date).toBe('2025-01-06');
  });

  it('kind 分类：done / partial / missed / empty / rest / idle', () => {
    const nonNull = allCells(WEEK_STATE, '2026-01-09');
    const kindOf = (date: string) => nonNull.find((d) => d.date === date)?.kind;
    expect(kindOf('2026-01-05')).toBe('done');
    expect(kindOf('2026-01-06')).toBe('partial');
    expect(kindOf('2026-01-07')).toBe('missed');
    expect(kindOf('2026-01-08')).toBe('done');
    expect(kindOf('2026-01-09')).toBe('empty');
    // 计划里没有任务的日历日：本轮开始后的算休息日，开始前的算 idle
    expect(kindOf('2026-01-10')).toBeUndefined();
    expect(kindOf('2026-01-04')).toBe('idle');
    expect(kindOf('2025-01-06')).toBe('idle');
  });

  it('有任务但当天只勾了部分项 → partial；done/total/ratio 与 items 对齐', () => {
    const cell = allCells(WEEK_STATE, '2026-01-09').find(
      (d) => d.date === '2026-01-06',
    );
    expect(cell).toMatchObject({
      done: 1,
      total: 2,
      ratio: 0.5,
      kind: 'partial',
      today: false,
    });
    const full = allCells(WEEK_STATE, '2026-01-09').find(
      (d) => d.date === '2026-01-05',
    );
    expect(full).toMatchObject({ done: 2, total: 2, ratio: 1, kind: 'done' });
    const empty = allCells(WEEK_STATE, '2026-01-09').find(
      (d) => d.date === '2026-01-09',
    );
    expect(empty).toMatchObject({
      done: 0,
      total: 2,
      ratio: 0,
      kind: 'empty',
      today: true,
    });
  });

  it('有任务且今天还有项没勾 → empty 且 today=true', () => {
    const nonNull = allCells(WEEK_STATE, '2026-01-09');
    const today = nonNull.filter((d) => d.today);
    expect(today).toHaveLength(1);
    expect(today[0].date).toBe('2026-01-09');
    expect(today[0].kind).toBe('empty');
    expect(today[0].total).toBeGreaterThan(0);
  });

  it('今天正好是休息日（无任务）→ rest 且 today=true', () => {
    const plan = makePlan(
      [day('2026-01-05', 1), day('2026-01-07', 2), day('2026-01-09', 3)],
      { restDays: 2 },
    );
    const state = makeState(plan, {
      '2026-01-05': { done: ['R1', 'R2'], note: '' },
    });
    const nonNull = allCells(state, '2026-01-10');
    const byDate = (date: string) => nonNull.find((d) => d.date === date);
    expect(byDate('2026-01-06')?.kind).toBe('rest');
    expect(byDate('2026-01-06')?.total).toBe(0);
    expect(byDate('2026-01-07')?.kind).toBe('missed');
    expect(byDate('2026-01-08')?.kind).toBe('rest');
    expect(byDate('2026-01-10')).toMatchObject({
      kind: 'rest',
      today: true,
      done: 0,
      total: 0,
      ratio: 0,
    });
  });

  it('未来排定但未到期的任务日不会标 missed，只看已过日期', () => {
    const nonNull = allCells(WEEK_STATE, '2026-01-08');
    const kinds = nonNull.filter((d) => d.date >= '2026-01-05');
    expect(kinds.map((d) => d.date + ':' + d.kind)).toEqual([
      '2026-01-05:done',
      '2026-01-06:partial',
      '2026-01-07:missed',
      '2026-01-08:done',
    ]);
    expect(nonNull.find((d) => d.date === '2026-01-09')).toBeUndefined();
  });

  it('没有 plan 时全为 idle，today 仍会标出', () => {
    const nonNull = allCells(makeState(null), '2026-01-06');
    expect(nonNull.every((d) => d.kind === 'idle')).toBe(true);
    expect(nonNull.filter((d) => d.today).map((d) => d.date)).toEqual([
      '2026-01-06',
    ]);
    expect(nonNull.length).toBe(366);
  });

  it('本轮开始前即使有 checkin 也只算 idle，不显示完成', () => {
    const state = makeState(WEEK_PLAN, {
      '2026-01-04': { done: ['R1', 'R2'], note: '' },
    });
    const cell = allCells(state, '2026-01-06').find(
      (d) => d.date === '2026-01-04',
    );
    expect(cell?.kind).toBe('idle');
    expect(cell?.done).toBe(0);
  });

  it('全勤跑满一轮后，done 的格数等于排定的训练日数', () => {
    const plan = buildPlan({
      startDate: '2026-01-05',
      restDays: 2,
      minutes: 20,
    });
    for (let i = 1; i < 20; i += 1) {
      completeDay(plan, DEFAULT_SCORES, allDays(plan).at(-1)!.date);
    }
    const checkins: Record<string, Checkin> = {};
    allDays(plan).forEach((d) => {
      checkins[d.date] = { done: d.items.map((it) => it.id), note: '' };
    });
    const nonNull = allCells(
      makeState(plan, checkins),
      allDays(plan).at(-1)!.date,
    );
    expect(nonNull.filter((d) => d.kind === 'done')).toHaveLength(20);
    expect(nonNull.filter((d) => d.kind === 'missed')).toHaveLength(0);
  });
});

describe('weeklyAllowance / missedInWeek', () => {
  it('余量 = plan.restDays（1..6）；没有 plan 为 0', () => {
    expect(weeklyAllowance(null)).toBe(0);
    expect(weeklyAllowance(WEEK_PLAN)).toBe(2);
    [1, 3, 4, 6].forEach((restDays) => {
      expect(weeklyAllowance({ ...WEEK_PLAN, restDays })).toBe(restDays);
    });
  });

  it('restDays 越界或缺失时夹到 0..6（旧数据缺省按 2）', () => {
    expect(weeklyAllowance({ ...WEEK_PLAN, restDays: 0 })).toBe(0);
    expect(weeklyAllowance({ ...WEEK_PLAN, restDays: 9 })).toBe(6);
    expect(weeklyAllowance({ ...WEEK_PLAN, restDays: -3 })).toBe(0);
    const legacy = { ...WEEK_PLAN } as Partial<Plan>;
    delete legacy.restDays;
    expect(weeklyAllowance(legacy as Plan)).toBe(2);
  });

  it('missedInWeek 按自然周统计 plan.missed；没有 plan 或没有 missed 为 0', () => {
    expect(missedInWeek(null, 1)).toBe(0);
    expect(missedInWeek(WEEK_PLAN, 1)).toBe(0);
    const plan = {
      ...WEEK_PLAN,
      missed: ['2026-01-07', '2026-01-08', '2026-01-12', '2026-02-02'],
    };
    expect(missedInWeek(plan, 1)).toBe(2);
    expect(missedInWeek(plan, 2)).toBe(1);
    expect(missedInWeek(plan, 5)).toBe(1);
    expect(missedInWeek(plan, 3)).toBe(0);
    const broken = { ...WEEK_PLAN } as Partial<Plan>;
    delete broken.missed;
    expect(missedInWeek(broken as Plan, 1)).toBe(0);
  });
});

describe('weekOf：当前轮的日历周分组键', () => {
  it('plan 为 null 时返回 1', () => {
    expect(weekOf(null, '2026-01-05')).toBe(1);
  });

  it('本轮开始所在自然周为 1，每个周一 +1', () => {
    expect(weekOf(WEEK_PLAN, WEEK_PLAN.startDate)).toBe(1);
    expect(weekOf(WEEK_PLAN, '2026-01-11')).toBe(1);
    expect(weekOf(WEEK_PLAN, '2026-01-12')).toBe(2);
    expect(weekOf(WEEK_PLAN, '2026-01-19')).toBe(3);
    expect(weekOf(WEEK_PLAN, '2026-02-02')).toBe(5);
  });

  it('开始日之前的日期给出 0 或负数', () => {
    expect(weekOf(WEEK_PLAN, '2025-12-29')).toBe(0);
    expect(weekOf(WEEK_PLAN, '2000-01-01')).toBeLessThan(0);
  });
});

describe('nextTrainingDate', () => {
  it('从周五往后越过周末落到下周一，往回落到周四', () => {
    expect(nextTrainingDate(WEEK_PLAN, '2026-01-09', 1)).toBe('2026-01-12');
    expect(nextTrainingDate(WEEK_PLAN, '2026-01-09', -1)).toBe('2026-01-08');
  });

  it('从非训练日出发也能找到下一个训练日', () => {
    expect(nextTrainingDate(WEEK_PLAN, '2026-01-10', 1)).toBe('2026-01-12');
    expect(nextTrainingDate(WEEK_PLAN, '2026-01-11', -1)).toBe('2026-01-09');
  });

  it('plan 为 null、计划边界之外、非严格 ISO 都返回 null', () => {
    expect(nextTrainingDate(null, '2026-01-09', 1)).toBeNull();
    expect(nextTrainingDate(WEEK_PLAN, WEEK_PLAN.startDate, -1)).toBeNull();
    expect(nextTrainingDate(WEEK_PLAN, '2099-12-31', 1)).toBeNull();
    expect(nextTrainingDate(WEEK_PLAN, '2026-1-9', 1)).toBeNull();
    expect(nextTrainingDate(WEEK_PLAN, '20260109', 1)).toBeNull();
    expect(nextTrainingDate(WEEK_PLAN, '', 1)).toBeNull();
  });
});

describe('completedDays', () => {
  it('只统计已完成练习并提交复评而锁定的训练日；预生成的下一日不计', () => {
    const plan = buildPlan({ startDate: '2026-01-05', minutes: 20 });
    const state = (p: Plan): VTState => ({
      v: 1,
      createdAt: 0,
      profile: { startDate: '2026-01-05', restDays: 2, minutes: 20, goals: [] },
      plan: p,
      history: [],
      round: 1,
      checkins: {},
      assessments: [],
      scores: null,
    });
    expect(completedDays(state(plan))).toBe(0);
    completeDay(plan, DEFAULT_SCORES, allDays(plan).at(-1)!.date);
    // 完成第 1 天后预生成第 2 天（未锁定）：总进度仍是 1
    expect(allDays(plan)).toHaveLength(2);
    expect(completedDays(state(plan))).toBe(1);
    completeDay(plan, DEFAULT_SCORES, allDays(plan).at(-1)!.date);
    expect(completedDays(state(plan))).toBe(2);
    expect(completedDays(state(buildPlan({ startDate: '2026-01-05' })))).toBe(
      0,
    );
  });
});
