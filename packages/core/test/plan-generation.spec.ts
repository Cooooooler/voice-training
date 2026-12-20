import type { Plan, Scores } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SCORES,
  EX_BY_ID,
  ROUND_DAYS,
  allDays,
  buildDayItems,
  buildPlan,
  calendarWeek,
  completeDay,
  findDay,
  findDayByIndex,
  isDayDone,
  nextDayDate,
  normalizeRestDays,
  parseISO,
  pendingDay,
  toISO,
} from '../src/curriculum';
import { weeksOf } from './plan-weeks-fixture';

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

describe('buildPlan：100 天滚动路线只排第 1 个训练日', () => {
  it('提交基线当天就是第 1 天：weeks=[{week:1, days:[day]}]，date=startDate、dayIndex=1、未锁定', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      restDays: 2,
      minutes: 20,
    });
    expect(plan.round).toBe(1);
    expect(plan.weeks).toHaveLength(1);
    expect(plan.weeks[0].week).toBe(1);
    expect(plan.weeks[0].days).toHaveLength(1);
    const day = plan.weeks[0].days[0];
    expect(day.date).toBe('2024-01-01');
    expect(day.dayIndex).toBe(1);
    expect(day.locked).toBeUndefined();
    expect(allDays(plan)).toEqual([day]);
    expect(day.items.length).toBeGreaterThan(0);
    expect(plan.restDays).toBe(2);
    expect(plan.missed).toEqual([]);
    expect(plan.practiced).toEqual([]);
    expect(plan.finishedAt).toBeUndefined();
    expect(plan.replannedAt).toBeUndefined();
    expect(plan.minutes).toBe(20);
    expect(plan.generatedAt).toBe(FIXED_NOW.getTime());
  });

  it('开始日就是第 1 天，与星期几无关（周三/周日都一样）', () => {
    freezeClock();
    const wed = buildPlan({ startDate: '2026-01-07' });
    expect(wed.startDate).toBe('2026-01-07');
    expect(wed.weeks.map((w) => w.week)).toEqual([1]);
    expect(wed.weeks[0].days[0].date).toBe('2026-01-07');
    const sun = buildPlan({ startDate: '2026-01-11' });
    expect(sun.weeks.map((w) => w.week)).toEqual([1]);
    expect(sun.weeks[0].days[0].date).toBe('2026-01-11');
    expect(parseISO(sun.weeks[0].days[0].date).getDay()).toBe(0);
  });

  it('不传 startDate 时以今天为起点；非法 startDate 也退回今天', () => {
    freezeClock();
    expect(buildPlan({}).startDate).toBe(toISO(FIXED_NOW));
    expect(buildPlan({ startDate: '2024/01/01' }).startDate).toBe(
      toISO(FIXED_NOW),
    );
    expect(buildPlan({ startDate: '2024-1-1' }).startDate).toBe(
      toISO(FIXED_NOW),
    );
  });

  it('round 只接受正整数，否则回到 1', () => {
    expect(buildPlan({ startDate: '2024-01-01', round: 3 }).round).toBe(3);
    expect(buildPlan({ startDate: '2024-01-01', round: 0 }).round).toBe(1);
    expect(buildPlan({ startDate: '2024-01-01', round: -2 }).round).toBe(1);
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
    expect(buildPlan({ startDate: '2024-01-01' }).scores).toEqual(BASE_SCORES);
    const custom = fullScores(30);
    expect(buildPlan({ startDate: '2024-01-01', scores: custom }).scores).toBe(
      custom,
    );
  });

  it('第 1 天的 items 来自 EX_BY_ID、不重复、总时长不超目标 + 3，并与 buildDayItems 一致', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      minutes: 20,
      scores: BASE_SCORES,
    });
    const items = plan.weeks[0].days[0].items;
    const ids = items.map((it) => it.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(EX_BY_ID[id]).toBeDefined());
    items.forEach((it) => expect(it.min).toBe(EX_BY_ID[it.id].min));
    const total = items.reduce((a, b) => a + b.min, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(plan.minutes + 3);
    expect(items).toEqual(buildDayItems(0, 1, 20, BASE_SCORES));
  });
});

describe('normalizeRestDays：休息天数夹到 1..6，默认 2', () => {
  it('合法值原样（四舍五入），0 与负数夹到 1，7 以上夹到 6', () => {
    expect(normalizeRestDays(1)).toBe(1);
    expect(normalizeRestDays(2)).toBe(2);
    expect(normalizeRestDays(3)).toBe(3);
    expect(normalizeRestDays(6)).toBe(6);
    expect(normalizeRestDays(0)).toBe(1);
    expect(normalizeRestDays(-3)).toBe(1);
    expect(normalizeRestDays(7)).toBe(6);
    expect(normalizeRestDays(99)).toBe(6);
  });

  it('小数四舍五入，NaN/Infinity/缺省回落到默认 2', () => {
    expect(normalizeRestDays(3.4)).toBe(3);
    expect(normalizeRestDays(3.5)).toBe(4);
    expect(normalizeRestDays()).toBe(2);
    expect(normalizeRestDays(Number.NaN)).toBe(2);
    expect(normalizeRestDays(Number.POSITIVE_INFINITY)).toBe(2);
  });

  it('buildPlan 的 restDays 走同一归一化', () => {
    freezeClock();
    expect(buildPlan({ startDate: '2024-01-01' }).restDays).toBe(2);
    expect(buildPlan({ startDate: '2024-01-01', restDays: 0 }).restDays).toBe(
      1,
    );
    expect(buildPlan({ startDate: '2024-01-01', restDays: 99 }).restDays).toBe(
      6,
    );
    expect(buildPlan({ startDate: '2024-01-01', restDays: 4 }).restDays).toBe(
      4,
    );
  });
});

describe('calendarWeek：日历周分组键', () => {
  it('本轮开始所在自然周为 1，每个周一 +1', () => {
    expect(calendarWeek('2026-01-05', '2026-01-05')).toBe(1);
    expect(calendarWeek('2026-01-05', '2026-01-11')).toBe(1);
    expect(calendarWeek('2026-01-05', '2026-01-12')).toBe(2);
    expect(calendarWeek('2026-01-05', '2026-01-18')).toBe(2);
    expect(calendarWeek('2026-01-05', '2026-01-19')).toBe(3);
  });

  it('按周一对齐：周三开始与同一周的周一都算第 1 周', () => {
    expect(calendarWeek('2026-01-07', '2026-01-05')).toBe(1);
    expect(calendarWeek('2026-01-07', '2026-01-11')).toBe(1);
    expect(calendarWeek('2026-01-07', '2026-01-12')).toBe(2);
  });

  it('开始日之前的日期得到 0 或负数（本轮内不用于展示）', () => {
    expect(calendarWeek('2026-01-05', '2025-12-29')).toBe(0);
    expect(calendarWeek('2026-01-05', '2025-12-22')).toBe(-1);
  });
});

describe('nextDayDate = max(prevDate+1, submitISO+1)', () => {
  it('按时当天提交：下一天就是紧接着的日历日', () => {
    expect(nextDayDate('2026-01-05', '2026-01-05')).toBe('2026-01-06');
    expect(nextDayDate('2026-01-07', '2026-01-07')).toBe('2026-01-08');
  });

  it('提交得比完成日晚：取提交日 + 1，不把下一天排到今天或过去', () => {
    expect(nextDayDate('2026-01-05', '2026-01-08')).toBe('2026-01-09');
    expect(nextDayDate('2026-01-05', '2026-02-01')).toBe('2026-02-02');
  });

  it('提交日早于完成日（补录）：取完成日 + 1，不会被提交日往回拉', () => {
    expect(nextDayDate('2026-01-10', '2026-01-05')).toBe('2026-01-11');
    expect(nextDayDate('2026-01-31', '2026-01-31')).toBe('2026-02-01');
  });

  it('prevDate 为 null 时直接用提交日 + 1', () => {
    expect(nextDayDate(null, '2026-01-05')).toBe('2026-01-06');
    expect(nextDayDate(null, '2026-12-31')).toBe('2027-01-01');
  });
});

describe('completeDay：锁日并排下一天', () => {
  it('原地修改 plan，当前日 locked，下一天 dayIndex+1、日期=今天+1，写回分数与 replannedAt', () => {
    freezeClock();
    const plan = makePlan();
    const next = fullScores(80);
    const out = completeDay(plan, next, '2026-01-05');
    expect(out).toBe(plan);
    expect(plan.weeks).toHaveLength(1);
    expect(plan.weeks[0].week).toBe(1);
    expect(plan.weeks[0].days).toHaveLength(2);
    expect(plan.weeks[0].days[0].locked).toBe(true);
    const day2 = plan.weeks[0].days[1];
    expect(day2.date).toBe('2026-01-06');
    expect(day2.dayIndex).toBe(2);
    expect(day2.locked).toBeUndefined();
    expect(day2.items).toEqual(buildDayItems(1, 2, 20, next));
    expect(plan.scores).toBe(next);
    expect(plan.replannedAt).toBe(FIXED_NOW.getTime());
    expect(pendingDay(plan)).toBe(day2);
  });

  it('每天都排课：连续完成跨过周末与周一时新的一天挂进新的一周（week +1）', () => {
    freezeClock();
    const plan = makePlan();
    const dates = [plan.weeks[0].days[0].date];
    for (let i = 1; i < 8; i += 1) {
      const cur = pendingDay(plan)!;
      completeDay(plan, BASE_SCORES, cur.date);
      dates.push(pendingDay(plan)!.date);
    }
    // 2026-01-05（周一）起连续 8 天：01-05..01-12，周日也有课
    expect(dates).toEqual([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-01-09',
      '2026-01-10',
      '2026-01-11',
      '2026-01-12',
    ]);
    expect(plan.weeks.map((w) => w.week)).toEqual([1, 2]);
    expect(plan.weeks[0].days.map((d) => d.date)).toEqual(dates.slice(0, 7));
    expect(plan.weeks[1].days.map((d) => d.date)).toEqual(['2026-01-12']);
    expect(allDays(plan).every((d) => d.locked || d === pendingDay(plan))).toBe(
      true,
    );
  });

  it('跨天才提交复评：下一天排在提交日次日，中间的日历日不补排', () => {
    freezeClock();
    const plan = makePlan();
    completeDay(plan, BASE_SCORES, '2026-01-10');
    expect(allDays(plan).map((d) => d.date)).toEqual([
      '2026-01-05',
      '2026-01-11',
    ]);
    expect(plan.weeks.map((w) => w.week)).toEqual([1]);
    completeDay(plan, BASE_SCORES, '2026-01-12');
    expect(allDays(plan).map((d) => d.date)).toEqual([
      '2026-01-05',
      '2026-01-11',
      '2026-01-13',
    ]);
    expect(plan.weeks.map((w) => w.week)).toEqual([1, 2]);
    expect(plan.weeks[1].days.map((d) => d.date)).toEqual(['2026-01-13']);
  });

  it('第 100 天完成并复评：锁定第 100 天、写 finishedAt、不再生成新的一天', () => {
    freezeClock();
    const plan = makePlan();
    for (let i = 1; i < ROUND_DAYS; i += 1) {
      const cur = pendingDay(plan)!;
      completeDay(plan, BASE_SCORES, cur.date);
    }
    const days = allDays(plan);
    expect(days).toHaveLength(ROUND_DAYS);
    expect(days[99].dayIndex).toBe(100);
    expect(days[99].date).toBe('2026-04-14');
    expect(days[99].locked).toBeUndefined();
    expect(plan.finishedAt).toBeUndefined();

    const last = fullScores(90);
    completeDay(plan, last, days[99].date);
    expect(allDays(plan)).toHaveLength(ROUND_DAYS);
    expect(allDays(plan)[99].locked).toBe(true);
    expect(plan.finishedAt).toBe(FIXED_NOW.getTime());
    expect(plan.scores).toBe(last);
    expect(pendingDay(plan)).toBeNull();
  });

  it('没有待完成日（已完成或空计划）时原样返回', () => {
    const finished = makePlan({ finishedAt: 1 });
    finished.weeks[0].days[0].locked = true;
    expect(completeDay(finished, BASE_SCORES, '2026-02-01')).toBe(finished);
    expect(allDays(finished)).toHaveLength(1);
    const empty = makePlan({ weeks: [] });
    expect(completeDay(empty, BASE_SCORES, '2026-02-01')).toBe(empty);
    expect(allDays(empty)).toHaveLength(0);
    const emptyWeek = makePlan({ weeks: [{ week: 1, days: [] }] });
    expect(completeDay(emptyWeek, BASE_SCORES, '2026-02-01')).toBe(emptyWeek);
    expect(allDays(emptyWeek)).toHaveLength(0);
  });
});

describe('待完成日查询：pendingDay / isDayDone / findDay / findDayByIndex', () => {
  it('pendingDay 取最后一条未锁定的计划日（跨周遍历）；全锁或空返回 null', () => {
    const days = [
      { date: '2026-01-05', dayIndex: 1, items: [], locked: true },
      { date: '2026-01-06', dayIndex: 2, items: [] },
      { date: '2026-01-12', dayIndex: 3, items: [], locked: true },
    ];
    const plan = makePlan({ weeks: weeksOf('2026-01-05', days) });
    expect(plan.weeks.map((w) => w.week)).toEqual([1, 2]);
    expect(pendingDay(plan)?.dayIndex).toBe(2);
    expect(pendingDay(null)).toBeNull();
    expect(pendingDay(makePlan({ weeks: [] }))).toBeNull();
    expect(
      pendingDay({
        ...plan,
        weeks: plan.weeks.map((w) => ({
          ...w,
          days: w.days.map((d) => ({ ...d, locked: true })),
        })),
      }),
    ).toBeNull();
  });

  it('isDayDone 要求当天每一项都被勾到，缺项/空项/无打卡都不算完成', () => {
    const day = {
      date: '2026-01-05',
      dayIndex: 1,
      items: [
        { id: 'R1', min: 3 },
        { id: 'S1', min: 4 },
      ],
    };
    expect(isDayDone(day, undefined)).toBe(false);
    expect(isDayDone(day, { done: [], note: '' })).toBe(false);
    expect(isDayDone(day, { done: ['R1'], note: '' })).toBe(false);
    expect(isDayDone(day, { done: ['R1', 'S1', 'GHOST'], note: '' })).toBe(
      true,
    );
    expect(
      isDayDone(
        { date: '2026-01-05', dayIndex: 1, items: [] },
        { done: ['R1'], note: '' },
      ),
    ).toBe(false);
  });

  it('findDay 跨周命中返回同一对象引用，未命中/空/null/缺 weeks 都返回 null', () => {
    const plan = makePlan();
    expect(findDay(plan, '2026-01-05')).toBe(plan.weeks[0].days[0]);
    expect(findDay(plan, '2026-01-06')).toBeNull();
    expect(findDay(plan, '')).toBeNull();
    expect(findDay(null, '2026-01-05')).toBeNull();
    expect(findDay({} as Plan, '2026-01-05')).toBeNull();
    expect(findDay({ weeks: [] } as unknown as Plan, '2026-01-05')).toBeNull();
    completeDay(plan, BASE_SCORES, '2026-01-05');
    completeDay(plan, BASE_SCORES, '2026-01-06');
    completeDay(plan, BASE_SCORES, '2026-01-07');
    completeDay(plan, BASE_SCORES, '2026-01-08');
    completeDay(plan, BASE_SCORES, '2026-01-09');
    completeDay(plan, BASE_SCORES, '2026-01-10');
    completeDay(plan, BASE_SCORES, '2026-01-11');
    expect(findDay(plan, '2026-01-12')).toBe(plan.weeks[1].days[0]);
  });

  it('findDayByIndex 按训练日编号命中，不存在或空 plan 返回 null', () => {
    const plan = makePlan();
    completeDay(plan, BASE_SCORES, '2026-01-05');
    completeDay(plan, BASE_SCORES, '2026-01-06');
    expect(findDayByIndex(plan, 2)).toBe(plan.weeks[0].days[1]);
    expect(findDayByIndex(plan, 3)).toBe(plan.weeks[0].days[2]);
    expect(findDayByIndex(plan, 4)).toBeNull();
    expect(findDayByIndex(null, 1)).toBeNull();
    expect(findDayByIndex({} as Plan, 1)).toBeNull();
  });

  it('DEFAULT_SCORES 保持中性自评', () => {
    expect(DEFAULT_SCORES).toEqual(BASE_SCORES);
    expect(DEFAULT_SCORES).not.toBe(BASE_SCORES);
  });
});
