import type { Checkin, PlanDay, VTState } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPlan, findDay, parseISO, toISO } from '../src/curriculum';
import {
  DOW,
  dayOf,
  dayRatio,
  doneIds,
  globalStats,
  isDone,
  nextTrainingDate,
  pad2,
  streak,
  todayISO,
  weekIndexForDate,
} from '../src/selectors';

/** 夹具：用 buildPlan 真实生成 12 周计划，起点固定 2026-01-05（周一），训练日为周一至周五 */
const PLAN = buildPlan({ startDate: '2026-01-05', minutes: 20 });

/** 按周序展开的全部训练日 */
const ALL_DAYS: PlanDay[] = PLAN.weeks.flatMap((w) => w.days);

/** 计划里练习项总数，用来校验 globalStats */
const TOTAL_ITEMS = ALL_DAYS.reduce((sum, d) => sum + d.items.length, 0);

/** 某天把所有项都勾掉的 checkin；日期不在计划里说明夹具假设被破坏 */
const fullCheckin = (date: string): Checkin => {
  const day = findDay(PLAN, date);
  if (!day) throw new Error('夹具里没有这一天：' + date);
  return { done: day.items.map((it) => it.id), note: '' };
};

const makeState = (over: Partial<VTState> = {}): VTState => ({
  v: 1,
  createdAt: 0,
  profile: {
    startDate: '2026-01-05',
    trainingDays: [1, 2, 3, 4, 5],
    minutes: 20,
    goals: [],
  },
  plan: PLAN,
  checkins: {},
  assessments: [],
  scores: null,
  ...over,
});

/** 只把给出的这些天写成「全部做完」的 checkins */
const withFullDays = (dates: string[]): VTState =>
  makeState({
    checkins: Object.fromEntries(
      dates.map((d) => [d, fullCheckin(d)] as const),
    ),
  });

/** 把假时钟拨到某个 ISO 日期的本地中午，避免时区把日期推前推后 */
const setTodayISO = (date: string): void => {
  const t = parseISO(date);
  vi.useFakeTimers();
  vi.setSystemTime(
    new Date(t.getFullYear(), t.getMonth(), t.getDate(), 12, 0, 0),
  );
};

afterEach(() => {
  vi.useRealTimers();
});

describe('夹具（buildPlan 真实生成）', () => {
  it('12 周、每周 5 个训练日、起点为 2026-01-05 周一', () => {
    expect(PLAN.weeks).toHaveLength(12);
    expect(PLAN.startDate).toBe('2026-01-05');
    expect(ALL_DAYS).toHaveLength(60);
    expect(PLAN.weeks.every((w) => w.days.length === 5)).toBe(true);
    expect(parseISO('2026-01-05').getDay()).toBe(1);
    expect(PLAN.weeks[0].days.map((d) => d.date)).toEqual([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-01-09',
    ]);
  });

  it('每天的 items 至少两项，才有「部分完成」可测', () => {
    expect(ALL_DAYS.every((d) => d.items.length > 1)).toBe(true);
  });
});

describe('doneIds / isDone', () => {
  it('没有 checkin 记录时返回空数组与 false', () => {
    const state = makeState();
    expect(doneIds(state, '2026-01-05')).toEqual([]);
    expect(isDone(state, '2026-01-05', 'R1')).toBe(false);
  });

  it('按 date + id 命中，换日期或换 id 就不命中', () => {
    const day = PLAN.weeks[0].days[0];
    const other = PLAN.weeks[0].days[1];
    const ids = day.items.map((it) => it.id);
    const state = makeState({
      checkins: { [day.date]: { done: ids, note: '有点累' } },
    });
    expect(doneIds(state, day.date)).toEqual(ids);
    expect(isDone(state, day.date, ids[0])).toBe(true);
    expect(isDone(state, other.date, ids[0])).toBe(false);
    expect(isDone(state, day.date, 'NOT-AN-EXERCISE')).toBe(false);
  });
});

describe('dayRatio', () => {
  it('day 为 null 或当天没有练习时返回 0', () => {
    const state = makeState();
    expect(dayRatio(state, null)).toBe(0);
    expect(
      dayRatio(state, { date: '2026-01-05', weekIndex: 1, items: [] }),
    ).toBe(0);
  });

  it('0、部分、1 三端的比例正确', () => {
    const day = PLAN.weeks[0].days[0];
    const n = day.items.length;
    expect(dayRatio(makeState(), day)).toBe(0);

    const one = makeState({
      checkins: { [day.date]: { done: [day.items[0].id], note: '' } },
    });
    expect(dayRatio(one, day)).toBeCloseTo(1 / n);

    const most = makeState({
      checkins: {
        [day.date]: {
          done: day.items.slice(0, n - 1).map((it) => it.id),
          note: '',
        },
      },
    });
    expect(dayRatio(most, day)).toBeCloseTo((n - 1) / n);

    const all = makeState({ checkins: { [day.date]: fullCheckin(day.date) } });
    expect(dayRatio(all, day)).toBe(1);
  });

  it('checkin 挂在别的日期上不参与计算', () => {
    const day = PLAN.weeks[0].days[0];
    const other = PLAN.weeks[0].days[1];
    const state = makeState({
      checkins: { [other.date]: fullCheckin(other.date) },
    });
    expect(dayRatio(state, day)).toBe(0);
    expect(dayRatio(state, other)).toBe(1);
  });
});

describe('weekIndexForDate', () => {
  it('plan 为 null 或没有周数据时返回 1', () => {
    expect(weekIndexForDate(null, '2026-01-05')).toBe(1);
    expect(weekIndexForDate({ ...PLAN, weeks: [] }, '2026-01-05')).toBe(1);
  });

  it('早于第一天返回 1，晚于最后一天返回 12', () => {
    const last = PLAN.weeks[11].days;
    expect(weekIndexForDate(PLAN, '2000-01-01')).toBe(1);
    expect(weekIndexForDate(PLAN, PLAN.startDate)).toBe(1);
    expect(weekIndexForDate(PLAN, '2099-12-31')).toBe(12);
    expect(weekIndexForDate(PLAN, last[last.length - 1].date)).toBe(12);
  });

  it('落在某一周内返回该周 index', () => {
    expect(weekIndexForDate(PLAN, PLAN.weeks[0].days[2].date)).toBe(1);
    expect(weekIndexForDate(PLAN, PLAN.weeks[4].days[2].date)).toBe(5);
    expect(weekIndexForDate(PLAN, PLAN.weeks[8].days[0].date)).toBe(9);
  });
});

describe('globalStats', () => {
  it('plan 为 null 时三项都是 0', () => {
    expect(globalStats(makeState({ plan: null }))).toEqual({
      total: 0,
      done: 0,
      minutes: 0,
    });
  });

  it('total 等于所有 day.items 数之和，未勾选时 done/minutes 为 0', () => {
    const stats = globalStats(makeState());
    expect(stats.total).toBe(TOTAL_ITEMS);
    expect(stats.total).toBeGreaterThan(0);
    expect(stats.done).toBe(0);
    expect(stats.minutes).toBe(0);
  });

  it('done 与 minutes 只统计被勾掉的 item，total 不受勾选影响', () => {
    const day = PLAN.weeks[2].days[1];
    const first = day.items[0];
    const state = makeState({
      checkins: { [day.date]: { done: [first.id], note: '' } },
    });
    const stats = globalStats(state);
    expect(stats.total).toBe(TOTAL_ITEMS);
    expect(stats.done).toBe(1);
    expect(stats.minutes).toBe(first.min);

    const wholeDay = globalStats(
      makeState({ checkins: { [day.date]: fullCheckin(day.date) } }),
    );
    expect(wholeDay.done).toBe(day.items.length);
    expect(wholeDay.minutes).toBe(
      day.items.reduce((sum, it) => sum + it.min, 0),
    );
  });

  it('计划之外的日期即使有 checkin 也不计入', () => {
    const state = makeState({
      checkins: { '1999-01-01': { done: ['R1', 'S1'], note: '' } },
    });
    const stats = globalStats(state);
    expect(stats.done).toBe(0);
    expect(stats.minutes).toBe(0);
    expect(stats.total).toBe(TOTAL_ITEMS);
  });

  it('全部勾满时 done 等于 total，minutes 等于全部 min 之和', () => {
    const checkins: Record<string, Checkin> = {};
    let allMinutes = 0;
    for (const d of ALL_DAYS) {
      checkins[d.date] = fullCheckin(d.date);
      allMinutes += d.items.reduce((sum, it) => sum + it.min, 0);
    }
    const stats = globalStats(makeState({ checkins }));
    expect(stats.done).toBe(stats.total);
    expect(stats.done).toBe(TOTAL_ITEMS);
    expect(stats.minutes).toBe(allMinutes);
    expect(stats.minutes).toBeGreaterThan(0);
  });
});

describe('streak', () => {
  it('连续三天全做完 → 3', () => {
    setTodayISO('2026-01-07');
    expect(todayISO()).toBe('2026-01-07');
    expect(
      streak(withFullDays(['2026-01-05', '2026-01-06', '2026-01-07'])),
    ).toBe(3);
  });

  it('中间断一天时从今天往前数到断点为止', () => {
    setTodayISO('2026-01-09');
    // 01-07 没做，01-05/01-06 虽早已做完也不再连上
    const state = withFullDays([
      '2026-01-05',
      '2026-01-06',
      '2026-01-08',
      '2026-01-09',
    ]);
    expect(streak(state)).toBe(2);
  });

  it('今天还没做、之前连续时仍把之前的天数算进去', () => {
    setTodayISO('2026-01-09');
    const state = withFullDays(['2026-01-06', '2026-01-07', '2026-01-08']);
    expect(dayRatio(state, PLAN.weeks[0].days[4])).toBe(0);
    expect(streak(state)).toBe(3);
  });

  it('只做了一部分的那天也算断点', () => {
    setTodayISO('2026-01-09');
    const fri = PLAN.weeks[0].days[4];
    const thu = PLAN.weeks[0].days[3];
    const state = makeState({
      checkins: {
        [fri.date]: fullCheckin(fri.date),
        [thu.date]: { done: [thu.items[0].id], note: '' },
      },
    });
    expect(dayRatio(state, thu)).toBeLessThan(1);
    expect(streak(state)).toBe(1);
  });

  it('非训练日（周末）不打断连续', () => {
    setTodayISO('2026-01-12');
    // 01-10/01-11 是周末，计划里没有这两天，不该让连续断掉
    const state = withFullDays(['2026-01-08', '2026-01-09', '2026-01-12']);
    expect(streak(state)).toBe(3);
  });

  it('plan 为 null → 0', () => {
    setTodayISO('2026-01-09');
    expect(streak(makeState({ plan: null }))).toBe(0);
  });
});

describe('nextTrainingDate', () => {
  it('plan 为 null → null', () => {
    expect(nextTrainingDate(null, '2026-01-09', 1)).toBeNull();
    expect(nextTrainingDate(null, '2026-01-09', -1)).toBeNull();
  });

  it('从周五往后越过周末落到下周一，往回落到周四', () => {
    const fri = PLAN.weeks[0].days[4].date;
    const mon = PLAN.weeks[1].days[0].date;
    const thu = PLAN.weeks[0].days[3].date;
    expect(fri).toBe('2026-01-09');
    expect(parseISO(fri).getDay()).toBe(5);
    expect(parseISO(mon).getDay()).toBe(1);
    expect(nextTrainingDate(PLAN, fri, 1)).toBe(mon);
    expect(nextTrainingDate(PLAN, fri, -1)).toBe(thu);
  });

  it('从非训练日出发也能找到下一个训练日', () => {
    // 2026-01-10 是周六，不在计划里
    expect(nextTrainingDate(PLAN, '2026-01-10', 1)).toBe('2026-01-12');
    expect(nextTrainingDate(PLAN, '2026-01-11', -1)).toBe('2026-01-09');
  });

  it('计划边界之外找不到训练日时返回 null', () => {
    expect(nextTrainingDate(PLAN, PLAN.startDate, -1)).toBeNull();
    expect(nextTrainingDate(PLAN, '2099-12-31', 1)).toBeNull();
  });
});

describe('回归：派生口径修正', () => {
  it('globalStats 不把计划里不存在的 id 算成完成', () => {
    const day = PLAN.weeks[0].days[0];
    const state = makeState({
      checkins: { [day.date]: { done: ['GHOST-1', 'GHOST-2'], note: '' } },
    });
    const stats = globalStats(state);
    expect(stats.done).toBe(0);
    expect(stats.minutes).toBe(0);
    expect(stats.done).toBeLessThanOrEqual(stats.total);
  });

  it('items 被换掉后，checkin 里的旧 id 只按交集计数（done 不会超过 total）', () => {
    const plan = structuredClone(PLAN);
    const day = plan.weeks[0].days[0];
    const staleIds = day.items.map((it) => it.id);
    const replacement = plan.weeks[6].days[0].items.map((it) => ({ ...it }));
    day.items = replacement;
    const state = makeState({
      plan,
      checkins: { [day.date]: { done: staleIds, note: '' } },
    });
    const stats = globalStats(state);
    expect(stats.done).toBe(
      replacement.filter((it) => staleIds.includes(it.id)).length,
    );
    expect(stats.done).toBeLessThanOrEqual(stats.total);
  });

  it('计划结束超过一周后 streak 回到 0', () => {
    const lastDay = ALL_DAYS[ALL_DAYS.length - 1].date;
    const after = parseISO(lastDay);
    after.setDate(after.getDate() + 10);
    setTodayISO(toISO(after));
    const lastWeek = PLAN.weeks[11].days.map((d) => d.date);
    expect(streak(withFullDays(lastWeek))).toBe(0);
  });

  it('计划结束一周内仍然承认连击', () => {
    const lastDay = ALL_DAYS[ALL_DAYS.length - 1].date;
    const shortly = parseISO(lastDay);
    shortly.setDate(shortly.getDate() + 3);
    setTodayISO(toISO(shortly));
    const lastWeek = PLAN.weeks[11].days.map((d) => d.date);
    expect(streak(withFullDays(lastWeek))).toBe(lastWeek.length);
  });

  it('nextTrainingDate 对非严格 ISO 输入返回 null，而不是静默算出 NaN 日期', () => {
    expect(nextTrainingDate(PLAN, '2026-1-9', 1)).toBeNull();
    expect(nextTrainingDate(PLAN, '20260109', 1)).toBeNull();
    expect(nextTrainingDate(PLAN, '', 1)).toBeNull();
  });
});

describe('dayOf', () => {
  it('命中计划里的日期，否则 null', () => {
    expect(dayOf(makeState(), '2026-01-05')?.date).toBe('2026-01-05');
    expect(dayOf(makeState(), '2026-01-10')).toBeNull();
    expect(dayOf(makeState({ plan: null }), '2026-01-05')).toBeNull();
  });
});

describe('pad2 / DOW', () => {
  it('个位数补零，两位数原样返回', () => {
    expect(pad2(0)).toBe('00');
    expect(pad2(5)).toBe('05');
    expect(pad2(9)).toBe('09');
    expect(pad2(10)).toBe('10');
    expect(pad2(11)).toBe('11');
    expect(pad2(12)).toBe('12');
  });

  it('DOW 下标 0 是周日，共 7 项', () => {
    expect(DOW).toHaveLength(7);
    expect(DOW[0]).toBe('周日');
    expect(DOW[6]).toBe('周六');
    const sunday = new Date(2026, 0, 4);
    expect(sunday.getDay()).toBe(0);
    expect(DOW[sunday.getDay()]).toBe('周日');
    expect(DOW[parseISO('2026-01-05').getDay()]).toBe('周一');
  });
});

describe('todayISO', () => {
  it('跟随系统时间，11 月不补零、9 日补零', () => {
    setTodayISO('2026-11-09');
    expect(todayISO()).toBe('2026-11-09');
    setTodayISO('2026-01-05');
    expect(todayISO()).toBe('2026-01-05');
  });
});
