import type { Plan, PlanDay } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allDays, settleMissed } from '../src/curriculum';
import { planWithFlatDays } from './plan-weeks-fixture';

const FIXED_NOW = new Date(2024, 0, 10, 9, 0, 0).getTime();

const makePlan = planWithFlatDays;

function dayOf(date: string, dayIndex: number, locked = false): PlanDay {
  return { date, dayIndex, items: [{ id: 'R1', min: 3 }], locked };
}

function doneFor(
  day: PlanDay,
): Record<string, { done: string[]; note: string }> {
  return { [day.date]: { done: day.items.map((it) => it.id), note: '' } };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('settleMissed：一周未完成天数超过 restDays 才失败', () => {
  /** 本周一到周五的 5 个排定日，01-06 起跨到下一周 */
  function weekPlan(restDays: number, over: Partial<Plan> = {}): Plan {
    return makePlan({
      startDate: '2026-01-05',
      restDays,
      days: [
        dayOf('2026-01-05', 1),
        dayOf('2026-01-06', 2),
        dayOf('2026-01-07', 3),
        dayOf('2026-01-08', 4),
        dayOf('2026-01-09', 5),
        dayOf('2026-01-12', 6),
      ],
      ...over,
    });
  }

  it('restDays=2 → 阈值 3：本周 2 天未完成不失败，第 3 天才失败', () => {
    const two = weekPlan(2);
    // 01-05、01-06、01-07 都已到期未完成 → 3 次，达到阈值
    const r = settleMissed(two, {}, '2026-01-08');
    expect(r.plan.missed).toEqual(['2026-01-05', '2026-01-06', '2026-01-07']);
    expect(r.failed).toBe(true);

    const below = weekPlan(2);
    const belowDays = allDays(below);
    const checkins = {
      ...doneFor(belowDays[0]),
      ...doneFor(belowDays[1]),
    };
    const r2 = settleMissed(below, checkins, '2026-01-08');
    expect(r2.plan.missed).toEqual(['2026-01-07']);
    expect(r2.failed).toBe(false);
  });

  it('阈值随 restDays 变化：restDays=1 阈值 2、restDays=3 阈值 4、restDays=6 阈值 7', () => {
    const counts: [number, boolean][] = [
      [1, true], // 2 个未完成，阈值 2
      [2, false], // 阈值 3
      [3, false], // 阈值 4
      [6, false], // 阈值 7
    ];
    counts.forEach(([restDays, expected]) => {
      const plan = weekPlan(restDays);
      const r = settleMissed(plan, {}, '2026-01-07'); // 01-05、01-06 两天未完成
      expect(r.plan.missed).toHaveLength(2);
      expect(r.failed).toBe(expected);
    });
  });

  it('第一个顺延的待完成日：从原定日到昨天逐日计未完成，跨过自然周分别累加', () => {
    const plan = makePlan({
      startDate: '2026-01-05',
      restDays: 3,
      days: [dayOf('2026-01-05', 1)],
    });
    const r = settleMissed(plan, {}, '2026-01-12');
    expect(r.plan.missed).toEqual([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-01-09',
      '2026-01-10',
      '2026-01-11',
    ]);
    expect(r.failed).toBe(true); // 第 1 周 6 次 >= 4
  });

  it('尚未到期（今天及以后）的日期不结算', () => {
    const plan = makePlan({
      startDate: '2026-01-05',
      restDays: 2,
      days: [dayOf('2026-01-05', 1)],
    });
    const r = settleMissed(plan, {}, '2026-01-05');
    expect(r.plan.missed).toEqual([]);
    expect(r.failed).toBe(false);
    const r2 = settleMissed(plan, {}, '2026-01-06');
    expect(r2.plan.missed).toEqual(['2026-01-05']);
  });

  it('已勾完当天全部项的日期不计未完成；只勾了部分项仍计一次', () => {
    const plan = makePlan({
      startDate: '2026-01-05',
      restDays: 2,
      days: [
        dayOf('2026-01-05', 1, true),
        {
          ...dayOf('2026-01-06', 2, true),
          items: [
            { id: 'R1', min: 3 },
            { id: 'S1', min: 4 },
          ],
        },
      ],
    });
    const checkins = {
      '2026-01-05': { done: ['R1'], note: '' },
      '2026-01-06': { done: ['R1', 'GHOST'], note: '' },
    };
    const r = settleMissed(plan, checkins, '2026-01-07');
    expect(r.plan.missed).toEqual(['2026-01-06']);
    expect(r.failed).toBe(false);
    const fresh = makePlan({
      startDate: '2026-01-05',
      restDays: 2,
      days: [
        dayOf('2026-01-05', 1, true),
        {
          ...dayOf('2026-01-06', 2, true),
          items: [
            { id: 'R1', min: 3 },
            { id: 'S1', min: 4 },
          ],
        },
      ],
    });
    const full = settleMissed(
      fresh,
      {
        '2026-01-05': { done: ['R1'], note: '' },
        '2026-01-06': { done: ['R1', 'S1'], note: '' },
      },
      '2026-01-07',
    );
    expect(full.plan.missed).toEqual([]);
    expect(full.failed).toBe(false);
  });

  it('连续练满 6 天后的强制休息日不算未完成', () => {
    const plan = makePlan({
      startDate: '2026-01-05',
      restDays: 2,
      days: [dayOf('2026-01-05', 1)],
      practiced: [
        '2026-01-05',
        '2026-01-06',
        '2026-01-07',
        '2026-01-08',
        '2026-01-09',
        '2026-01-10',
      ],
    });
    // 01-05..01-10 连续 6 天已练，01-11 强制休息，01-12 尚未到期
    const r = settleMissed(plan, {}, '2026-01-12');
    expect(r.plan.missed).toEqual([]);
    expect(r.failed).toBe(false);
  });

  it('强制休息后重新练习（01-12 打卡）→ 只按实际练习日计，无未完成', () => {
    const plan = makePlan({
      startDate: '2026-01-05',
      restDays: 2,
      days: [dayOf('2026-01-05', 1)],
    });
    const checkins: Record<string, { done: string[]; note: string }> = {};
    ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08'].forEach((d) => {
      checkins[d] = { done: ['R1'], note: '' };
    });
    // 01-09、01-10 没练（未满 6 天，不豁免），01-11 也没练
    const r = settleMissed(plan, checkins, '2026-01-12');
    expect(r.plan.missed).toEqual(['2026-01-09', '2026-01-10', '2026-01-11']);
    expect(r.failed).toBe(true);
  });

  it('已锁定的历史日只按自己的日期结算；本轮完成的轮次不再追责', () => {
    const plan = weekPlan(2);
    const days = allDays(plan);
    const checkins = { ...doneFor(days[0]), ...doneFor(days[1]) };
    // 01-05、01-06 已锁定且已完成，01-07 起仍未锁定
    days[0].locked = true;
    days[1].locked = true;
    const r = settleMissed(plan, checkins, '2026-01-08');
    expect(r.plan.missed).toEqual(['2026-01-07']);
    expect(r.failed).toBe(false);

    const finished = makePlan({
      startDate: '2026-01-05',
      restDays: 2,
      days: [dayOf('2026-01-05', 1, true), dayOf('2026-01-06', 2, true)],
      finishedAt: FIXED_NOW,
    });
    const rf = settleMissed(finished, {}, '2026-02-01');
    expect(rf.plan.missed).toEqual([]);
    expect(rf.failed).toBe(false);
  });

  it('轮开始前的已结算日期不参与失败判定；每周独立累加', () => {
    const plan = weekPlan(2, {
      missed: ['2025-12-29', '2025-12-30', '2025-12-31'],
    });
    const r = settleMissed(plan, {}, '2026-01-06');
    expect(r.plan.missed).toEqual([
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-05',
    ]);
    expect(r.failed).toBe(false);
  });

  it('只增不减、不重复、结果按日期升序；并返回同一个 plan 对象', () => {
    const plan = weekPlan(2, { missed: ['2026-01-06', '2026-01-05'] });
    const r = settleMissed(plan, {}, '2026-01-07');
    expect(r.plan).toBe(plan);
    expect(r.plan.missed).toEqual(['2026-01-05', '2026-01-06']);
    const again = settleMissed(plan, {}, '2026-01-07');
    expect(again.plan.missed).toEqual(['2026-01-05', '2026-01-06']);
  });

  it('settleMissed 只改 missed，不改 practiced 与 weeks 的锁定状态', () => {
    const plan = weekPlan(2, { practiced: ['2026-01-05'] });
    const before = structuredClone(plan);
    settleMissed(plan, {}, '2026-01-08');
    expect(plan.practiced).toEqual(before.practiced);
    expect(plan.weeks).toEqual(before.weeks);
    expect(allDays(plan).every((d) => !d.locked)).toBe(true);
  });
});
