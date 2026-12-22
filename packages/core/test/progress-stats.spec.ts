import type { Checkin, Plan, PlanDay, VTState } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  allDays,
  buildPlan,
  completeDay,
  DEFAULT_SCORES,
  findDay,
  parseISO,
} from '../src/curriculum';
import {
  currentDay,
  dayDone,
  dayOf,
  dayRatio,
  doneIds,
  DOW,
  globalStats,
  isDone,
  pad2,
  roundFinished,
  streak,
  todayISO,
} from '../src/selectors';

/** 夹具：起点固定 2026-01-05（周一），每天都排课，滚动完成 12 天（到 2026-01-16） */
const PLAN: Plan = (() => {
  const p = buildPlan({ startDate: '2026-01-05', minutes: 20 });
  for (let i = 1; i < 12; i += 1) {
    const cur = allDays(p).at(-1)!;
    completeDay(p, DEFAULT_SCORES, cur.date);
  }
  return p;
})();

const ALL_DAYS: PlanDay[] = allDays(PLAN);

const fullCheckin = (date: string): Checkin => {
  const day = findDay(PLAN, date);
  expect.assert(day, '夹具里没有这一天：' + date);
  return { done: day.items.map((it) => it.id), note: '' };
};

const makeState = (over: Partial<VTState> = {}): VTState => ({
  v: 1,
  createdAt: 0,
  profile: {
    startDate: '2026-01-05',
    restDays: 2,
    minutes: 20,
    goals: [],
  },
  plan: PLAN,
  history: [],
  round: 1,
  checkins: {},
  assessments: [],
  scores: null,
  ...over,
});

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

const emptyDay = (date: string, extra: Partial<PlanDay> = {}): PlanDay => ({
  date,
  dayIndex: 1,
  items: [],
  ...extra,
});

afterEach(() => {
  vi.useRealTimers();
});

describe('夹具（buildPlan + completeDay 真实滚动 12 天）', () => {
  it('12 个训练日按日期升序、dayIndex 连续 1..12，按自然周归入两周', () => {
    expect(ALL_DAYS).toHaveLength(12);
    expect(ALL_DAYS.map((d) => d.dayIndex)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(PLAN.weeks.map((w) => w.week)).toEqual([1, 2]);
    expect(PLAN.weeks[0].days.map((d) => d.dayIndex)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(PLAN.weeks[1].days.map((d) => d.dayIndex)).toEqual([
      8, 9, 10, 11, 12,
    ]);
    // 每天都排课：周一至周日连续滚动，周末也照样有课
    expect(ALL_DAYS.map((d) => d.date)).toEqual([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-01-09',
      '2026-01-10',
      '2026-01-11',
      '2026-01-12',
      '2026-01-13',
      '2026-01-14',
      '2026-01-15',
      '2026-01-16',
    ]);
    expect(ALL_DAYS.slice(0, 11).every((d) => d.locked === true)).toBe(true);
    expect(ALL_DAYS[11].locked).toBeUndefined();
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
    const day = ALL_DAYS[0];
    const other = ALL_DAYS[1];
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
    expect(dayRatio(state, emptyDay('2026-01-05'))).toBe(0);
  });

  it('0、部分、1 三端的比例正确', () => {
    const day = ALL_DAYS[0];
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
    const day = ALL_DAYS[0];
    const other = ALL_DAYS[1];
    const state = makeState({
      checkins: { [other.date]: fullCheckin(other.date) },
    });
    expect(dayRatio(state, day)).toBe(0);
    expect(dayRatio(state, other)).toBe(1);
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

  it('只统计到今天的训练日：复评后预生成的明天任务不计入 total/done/minutes', () => {
    setTodayISO('2026-01-07');
    const checkins = Object.fromEntries(
      ALL_DAYS.map((d) => [d.date, fullCheckin(d.date)]),
    );
    const items = ALL_DAYS.filter((d) => d.date <= '2026-01-07').flatMap(
      (d) => d.items,
    );
    const stats = globalStats(makeState({ checkins }));
    expect(stats.total).toBe(items.length);
    expect(stats.done).toBe(items.length);
    expect(stats.minutes).toBe(items.reduce((a, b) => a + b.min, 0));
  });

  it('total 等于所有 day.items 数之和，未勾选时 done/minutes 为 0', () => {
    const total = ALL_DAYS.reduce((sum, d) => sum + d.items.length, 0);
    const stats = globalStats(makeState());
    expect(stats.total).toBe(total);
    expect(stats.total).toBeGreaterThan(0);
    expect(stats.done).toBe(0);
    expect(stats.minutes).toBe(0);
  });

  it('done 与 minutes 只统计被勾掉的 item，total 不受勾选影响', () => {
    const day = ALL_DAYS[6];
    const first = day.items[0];
    const state = makeState({
      checkins: { [day.date]: { done: [first.id], note: '' } },
    });
    const stats = globalStats(state);
    expect(stats.total).toBe(
      ALL_DAYS.reduce((sum, d) => sum + d.items.length, 0),
    );
    expect(stats.done).toBe(1);
    expect(stats.minutes).toBe(first.min);
    const wholeDay = globalStats(
      makeState({ checkins: { [day.date]: fullCheckin(day.date) } }),
    );
    expect(wholeDay.done).toBe(day.items.length);
    expect(wholeDay.minutes).toBe(day.items.reduce((a, b) => a + b.min, 0));
  });

  it('计划之外的日期即使有 checkin 也不计入', () => {
    const state = makeState({
      checkins: { '1999-01-01': { done: ['R1', 'S1'], note: '' } },
    });
    const stats = globalStats(state);
    expect(stats.done).toBe(0);
    expect(stats.minutes).toBe(0);
    expect(stats.total).toBe(
      ALL_DAYS.reduce((sum, d) => sum + d.items.length, 0),
    );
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
    expect(stats.done).toBe(
      ALL_DAYS.reduce((sum, d) => sum + d.items.length, 0),
    );
    expect(stats.minutes).toBe(allMinutes);
    expect(stats.minutes).toBeGreaterThan(0);
  });

  it('checkin 里有计划外 id 时只按交集计数，done 不会超过 total', () => {
    const day = ALL_DAYS[0];
    const ghost = makeState({
      checkins: { [day.date]: { done: ['GHOST-1', 'GHOST-2'], note: '' } },
    });
    expect(globalStats(ghost).done).toBe(0);
    const mixed = makeState({
      checkins: {
        [day.date]: {
          done: [...day.items.map((it) => it.id), 'GHOST-1'],
          note: '',
        },
      },
    });
    const stats = globalStats(mixed);
    expect(stats.done).toBe(day.items.length);
    expect(stats.done).toBeLessThanOrEqual(stats.total);
  });

  it('items 被换掉后，checkin 里的旧 id 只按交集计数', () => {
    const plan = structuredClone(PLAN);
    const flat = allDays(plan);
    const day = flat[0];
    const staleIds = day.items.map((it) => it.id);
    const replacement = flat[6].items.map((it) => ({ ...it }));
    day.items = replacement;
    const stats = globalStats(
      makeState({
        plan,
        checkins: { [day.date]: { done: staleIds, note: '' } },
      }),
    );
    expect(stats.done).toBe(
      replacement.filter((it) => staleIds.includes(it.id)).length,
    );
    expect(stats.done).toBeLessThanOrEqual(stats.total);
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
    expect(dayRatio(state, ALL_DAYS[4])).toBe(0);
    expect(streak(state)).toBe(3);
  });

  it('只做了一部分的那天也算断点', () => {
    setTodayISO('2026-01-09');
    const fri = ALL_DAYS[4];
    const thu = ALL_DAYS[3];
    const state = makeState({
      checkins: {
        [fri.date]: fullCheckin(fri.date),
        [thu.date]: { done: [thu.items[0].id], note: '' },
      },
    });
    expect(dayRatio(state, thu)).toBeLessThan(1);
    expect(streak(state)).toBe(1);
  });

  it('每天都排课：周末也计入连续（不再有休息日跳过）', () => {
    setTodayISO('2026-01-12');
    const state = withFullDays(['2026-01-10', '2026-01-11', '2026-01-12']);
    expect(streak(state)).toBe(3);
    const gap = withFullDays(['2026-01-09', '2026-01-10', '2026-01-12']);
    expect(streak(gap)).toBe(1);
  });

  it('plan 为 null → 0；还没有到期日（今天早于第一天）→ 0', () => {
    setTodayISO('2026-01-09');
    expect(streak(makeState({ plan: null }))).toBe(0);
    setTodayISO('2026-01-04');
    expect(streak(withFullDays(['2026-01-05']))).toBe(0);
  });

  it('计划结束超过一周后 streak 回到 0', () => {
    setTodayISO('2026-01-24');
    const tail = ['2026-01-14', '2026-01-15', '2026-01-16'];
    expect(streak(withFullDays(tail))).toBe(0);
  });

  it('计划结束一周内仍然承认连击（最后 3 天全部完成 → 3）', () => {
    setTodayISO('2026-01-23');
    const tail = ['2026-01-14', '2026-01-15', '2026-01-16'];
    expect(streak(withFullDays(tail))).toBe(3);
  });

  it('checkin 里有幽灵 id 不影响全勤判定（按交集算）', () => {
    setTodayISO('2026-01-07');
    const day = ALL_DAYS[2];
    const state = makeState({
      checkins: {
        '2026-01-05': fullCheckin('2026-01-05'),
        '2026-01-06': fullCheckin('2026-01-06'),
        [day.date]: {
          done: [...day.items.map((it) => it.id), 'GHOST'],
          note: '',
        },
      },
    });
    expect(streak(state)).toBe(3);
  });
});

describe('dayOf / currentDay / roundFinished / dayDone', () => {
  it('dayOf 命中计划里的日期，否则 null', () => {
    expect(dayOf(makeState(), '2026-01-05')?.date).toBe('2026-01-05');
    expect(dayOf(makeState(), '2026-01-10')?.dayIndex).toBe(6);
    expect(dayOf(makeState(), '2026-01-17')).toBeNull();
    expect(dayOf(makeState({ plan: null }), '2026-01-05')).toBeNull();
  });

  it('currentDay 取最后一条未锁定的计划日；全锁定或没有 plan 为 null', () => {
    expect(currentDay(makeState())?.dayIndex).toBe(12);
    expect(currentDay(makeState())?.date).toBe('2026-01-16');
    expect(currentDay(makeState({ plan: null }))).toBeNull();
    const allLocked = structuredClone(PLAN);
    allDays(allLocked).forEach((d) => (d.locked = true));
    expect(currentDay(makeState({ plan: allLocked }))).toBeNull();
    expect(currentDay(makeState({ plan: { ...PLAN, weeks: [] } }))).toBeNull();
  });

  it('roundFinished：进行中/空计划为 false，finishedAt 或全部锁定为 true', () => {
    const withPlan = (over: Partial<Plan>) =>
      makeState({ plan: { ...PLAN, ...over } });
    expect(roundFinished(makeState())).toBe(false);
    expect(roundFinished(makeState({ plan: null }))).toBe(false);
    const emptyWeek = [{ week: 1, days: [] }];
    expect(roundFinished(withPlan({ weeks: [] }))).toBe(false);
    expect(roundFinished(withPlan({ weeks: emptyWeek }))).toBe(false);
    expect(roundFinished(withPlan({ finishedAt: 1 }))).toBe(true);
    const allLocked = structuredClone(PLAN);
    allDays(allLocked).forEach((d) => (d.locked = true));
    expect(roundFinished(makeState({ plan: allLocked }))).toBe(true);
  });

  it('dayDone：null 为 false；只有当天全部项勾完才为 true', () => {
    const day = ALL_DAYS[1];
    expect(dayDone(makeState(), null)).toBe(false);
    expect(dayDone(makeState(), day)).toBe(false);
    const partial = makeState({
      checkins: { [day.date]: { done: [day.items[0].id], note: '' } },
    });
    expect(dayDone(partial, day)).toBe(false);
    const full = makeState({ checkins: { [day.date]: fullCheckin(day.date) } });
    expect(dayDone(full, day)).toBe(true);
  });
});

describe('pad2 / DOW / todayISO', () => {
  it('pad2 个位数补零，两位数原样返回', () => {
    expect([0, 5, 9, 10, 12].map(pad2)).toEqual(['00', '05', '09', '10', '12']);
  });

  it('DOW 下标 0 是周日，共 7 项', () => {
    expect(DOW).toHaveLength(7);
    expect([DOW[0], DOW[6]]).toEqual(['周日', '周六']);
    expect(DOW[parseISO('2026-01-05').getDay()]).toBe('周一');
  });

  it('todayISO 跟随系统时间，11 月不补零、9 日补零', () => {
    setTodayISO('2026-11-09');
    expect(todayISO()).toBe('2026-11-09');
  });
});
