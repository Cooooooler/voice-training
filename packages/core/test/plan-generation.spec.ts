import type { Plan, Scores } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EX_BY_ID,
  buildPlan,
  findDay,
  parseISO,
  phaseOf,
  regenerate,
  toISO,
} from '../src/curriculum';

/** 五个维度的中性自评：comfort 用实现里的默认 60，其它四项 50 */
const BASE_SCORES: Scores = {
  size: 50,
  pitch: 50,
  melody: 50,
  artic: 50,
  comfort: 60,
};

/** 2024-01-10 是周三；之后最近的周一是 2024-01-15 */
const FIXED_NOW = new Date(2024, 0, 10, 9, 0, 0);

/** buildPlan / regenerate 内部直接读 new Date() 与 Date.now()，统一钉住系统时间 */
function freezeClock(): void {
  vi.useFakeTimers();
  vi.setSystemTime(FIXED_NOW);
}

function allDays(plan: Plan): Plan['weeks'][number]['days'] {
  return plan.weeks.flatMap((wk) => wk.days);
}

function fullScores(n: number): Scores {
  return { size: n, pitch: n, melody: n, artic: n, comfort: n };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('buildPlan', () => {
  it('恰好 12 周，每周至少 1 天，generatedAt 取当前时间', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      trainingDays: [1, 2, 3, 4, 5],
      minutes: 20,
    });
    expect(plan.weeks).toHaveLength(12);
    plan.weeks.forEach((wk, i) => {
      expect(wk.index).toBe(i + 1);
      expect(wk.days.length).toBeGreaterThanOrEqual(1);
      wk.days.forEach((d) => expect(d.weekIndex).toBe(wk.index));
    });
    expect(plan.trainingDays).toEqual([1, 2, 3, 4, 5]);
    expect(plan.minutes).toBe(20);
    expect(plan.generatedAt).toBe(FIXED_NOW.getTime());
  });

  it('只排在传入的 trainingDays 上，日期唯一且严格递增', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      trainingDays: [1, 3, 6],
    });
    const days = allDays(plan);
    expect(days.length).toBeGreaterThan(12);
    days.forEach((d) => {
      expect([1, 3, 6]).toContain(parseISO(d.date).getDay());
    });
    const dates = days.map((d) => d.date);
    expect(new Set(dates).size).toBe(dates.length);
    expect(dates).toEqual([...dates].sort());
    dates.slice(1).forEach((d, i) => expect(d > dates[i]).toBe(true));
  });

  it('每周只排一天时，相邻训练日正好相差 7 天', () => {
    freezeClock();
    const plan = buildPlan({ startDate: '2024-01-03', trainingDays: [3] });
    const dates = allDays(plan).map((d) => d.date);
    expect(dates).toHaveLength(12);
    dates.slice(1).forEach((d, i) => {
      const diff =
        (parseISO(d).getTime() - parseISO(dates[i]).getTime()) / 86400000;
      expect(Math.round(diff)).toBe(7);
    });
  });

  it('startDate 与 trainingDays[0] 对齐：不传 startDate 时从今天起最近的训练日算起', () => {
    freezeClock(); // 2024-01-10 周三
    const plan = buildPlan({ trainingDays: [1] });
    expect(plan.startDate).toBe('2024-01-15');
    expect(plan.weeks[0].days[0].date).toBe('2024-01-15');
    expect(parseISO(plan.startDate).getDay()).toBe(1);
    expect(plan.startDate >= toISO(FIXED_NOW)).toBe(true);
  });

  it('传入的 startDate 不是训练日时顺延到下一个训练日；trainingDays 会被排序', () => {
    freezeClock();
    expect(
      buildPlan({ startDate: '2024-01-10', trainingDays: [1] }).startDate,
    ).toBe('2024-01-15');

    const plan = buildPlan({
      startDate: '2024-01-10',
      trainingDays: [5, 1, 3],
    });
    expect(plan.trainingDays).toEqual([1, 3, 5]);
    expect(plan.startDate).toBe('2024-01-15');
  });

  it('每天的 items 都来自 EX_BY_ID、单日内不重复，总时长不超过目标 + 3', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      trainingDays: [1, 2, 3, 4, 5],
      minutes: 20,
    });
    allDays(plan).forEach((d) => {
      expect(d.items.length).toBeGreaterThan(0);
      const ids = d.items.map((it) => it.id);
      expect(new Set(ids).size).toBe(ids.length);
      ids.forEach((id) => expect(EX_BY_ID[id]).toBeDefined());
      d.items.forEach((it) => expect(it.min).toBe(EX_BY_ID[it.id].min));
      const total = d.items.reduce((a, b) => a + b.min, 0);
      expect(total).toBeGreaterThan(0);
      expect(total).toBeLessThanOrEqual(plan.minutes + 3);
      expect(d.done).toBe(false);
    });
  });

  it('难度上限按周分档：1-4 周只出 lvl 1，5-8 周 lvl<=2，9-12 周全开', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      trainingDays: [1, 2, 3, 4, 5],
      minutes: 30,
    });
    plan.weeks.forEach((wk) => {
      const cap = wk.index <= 4 ? 1 : wk.index <= 8 ? 2 : 3;
      wk.days.forEach((d) => {
        d.items.forEach((it) =>
          expect(EX_BY_ID[it.id].lvl).toBeLessThanOrEqual(cap),
        );
      });
    });
  });

  it('minutes 没给用 20，给了就夹在 10..40（0 是「给了」→ 夹到下界 10）', () => {
    freezeClock();
    expect(buildPlan({ startDate: '2024-01-01', minutes: 5 }).minutes).toBe(10);
    expect(buildPlan({ startDate: '2024-01-01', minutes: 100 }).minutes).toBe(
      40,
    );
    expect(buildPlan({ startDate: '2024-01-01', minutes: 0 }).minutes).toBe(10);
    expect(buildPlan({ startDate: '2024-01-01' }).minutes).toBe(20);
    expect(buildPlan({ startDate: '2024-01-01', minutes: 25 }).minutes).toBe(
      25,
    );
  });

  it('scores 缺省时用中性自评，传入时按引用写回 plan', () => {
    freezeClock();
    expect(buildPlan({ startDate: '2024-01-01' }).scores).toEqual({
      size: 50,
      pitch: 50,
      melody: 50,
      artic: 50,
      comfort: 60,
    });
    const custom: Scores = {
      size: 10,
      pitch: 20,
      melody: 30,
      artic: 40,
      comfort: 30,
    };
    expect(buildPlan({ startDate: '2024-01-01', scores: custom }).scores).toBe(
      custom,
    );
  });

  it('每周的 phase/why 跟着阶段走，第 1 周与复评周有额外说明', () => {
    freezeClock();
    const plan = buildPlan({ startDate: '2024-01-01', trainingDays: [1] });
    plan.weeks.forEach((wk) => {
      const phase = phaseOf(wk.index);
      expect(wk.phase).toBe(phase.name);
      expect(wk.goal).toBe(phase.goal);
      expect(wk.why).toContain(phase.goal);
    });
    expect(plan.weeks[0].why).toContain('第一周只要求');
    expect(plan.weeks[4].why).toContain('复评节点');
    expect(plan.weeks[8].why).toContain('复评节点');
    expect(plan.weeks[10].why).toContain('复评节点');
    expect(plan.weeks[1].why).not.toContain('复评节点');
  });
});

describe('regenerate', () => {
  function plannedPlan(): Plan {
    freezeClock();
    return buildPlan({
      startDate: '2024-01-01',
      trainingDays: [1, 2, 3, 4, 5],
      minutes: 20,
      scores: BASE_SCORES,
    });
  }

  it('过去的日子整日不动，今天及以后重排为未完成并标记 replanned', () => {
    const plan = plannedPlan();
    const past = plan.weeks[0].days[0];
    const todayDay = plan.weeks[2].days[0];
    const future = plan.weeks[2].days[1];
    past.done = true;
    todayDay.done = true;
    future.done = false;
    const pastSnapshot = structuredClone(past);
    const todayISO = todayDay.date;
    const next = fullScores(80);

    const out = regenerate(plan, next, todayISO);

    // 原地修改并返回同一个 plan 对象
    expect(out).toBe(plan);
    // 过去的日子原封不动（含 items、done、没有 replanned 标记）
    expect(past).toEqual(pastSnapshot);
    expect(past.replanned).toBeUndefined();
    // 今天与之后都重排
    [todayDay, future].forEach((d) => {
      expect(d.date >= todayISO).toBe(true);
      expect(d.done).toBe(false);
      expect(d.replanned).toBe(true);
      expect(d.items.length).toBeGreaterThan(0);
    });
    // 原本已完成的今天，额外留下 replannedFromDone
    expect(todayDay.replannedFromDone).toBe(true);
    expect(future.replannedFromDone).toBeUndefined();
  });

  it('按新分数改写 scores / why / replannedAt', () => {
    const plan = plannedPlan();
    const weak = fullScores(30);
    regenerate(plan, weak, plan.weeks[0].days[0].date);

    expect(plan.scores).toBe(weak);
    expect(plan.replannedAt).toBe(FIXED_NOW.getTime());
    plan.weeks.forEach((wk) => {
      expect(wk.why).toContain('自评偏弱的项');
      expect(wk.why).toContain('舒适分偏低');
    });
  });

  it('没有 weeks 的 plan（含 null）原样返回，不抛异常', () => {
    const broken = { minutes: 20 } as Plan;
    expect(regenerate(broken, BASE_SCORES, '2024-01-01')).toBe(broken);
    expect(
      regenerate(null as unknown as Plan, BASE_SCORES, '2024-01-01'),
    ).toBeNull();
  });
});

describe('findDay', () => {
  it('命中时返回那一日（同一个对象引用）', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      trainingDays: [1, 2, 3, 4, 5],
    });
    const target = plan.weeks[3].days[2];
    expect(findDay(plan, target.date)).toBe(target);
    expect(findDay(plan, plan.weeks[0].days[0].date)).toBe(
      plan.weeks[0].days[0],
    );
  });

  it('未命中、空 plan、null 都返回 null', () => {
    freezeClock();
    const plan = buildPlan({ startDate: '2024-01-01', trainingDays: [1] });
    expect(findDay(plan, '2000-01-01')).toBeNull();
    expect(findDay(plan, '')).toBeNull();
    expect(findDay(plan, '2024-01-02')).toBeNull(); // 非训练日
    expect(findDay(null, '2024-01-01')).toBeNull();
    expect(findDay({} as Plan, '2024-01-01')).toBeNull();
    expect(findDay({ weeks: [] } as unknown as Plan, '2024-01-01')).toBeNull();
  });
});
