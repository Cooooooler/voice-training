import type { Plan, PlanDay, Profile, Scores, VTState } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  allDays,
  completeDay,
  consecutivePracticedDays,
  forcedRestOnDate,
  pendingDay,
  practicedDates,
} from '../src/curriculum';
import {
  baselineAssessments,
  consecutivePractice,
  forcedRest,
  practicedOn,
  practicedThisWeek,
  restReminder,
  reviewAssessments,
  reviewedOn,
} from '../src/selectors';
import { planWithFlatDays } from './plan-weeks-fixture';

const BASE_SCORES: Scores = {
  size: 50,
  pitch: 50,
  melody: 50,
  artic: 50,
  comfort: 60,
};

const makePlan = planWithFlatDays;

function dayOf(date: string, dayIndex: number, locked = false): PlanDay {
  return { date, dayIndex, items: [{ id: 'R1', min: 3 }], locked };
}

const doneFor = (day: PlanDay): VTState['checkins'] => ({
  [day.date]: { done: day.items.map((it) => it.id), note: '' },
});

function profileOf(over: Partial<Profile> = {}): Profile {
  return {
    startDate: '2026-01-05',
    restDays: 2,
    minutes: 20,
    goals: [],
    ...over,
  };
}

const FIXED_NOW = new Date(2024, 0, 10, 9, 0, 0).getTime();

function freezeClock(): void {
  vi.useFakeTimers();
  vi.setSystemTime(FIXED_NOW);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('practicedDates：实际完成练习的日期集合', () => {
  it('包含 plan.practiced 里记录的日期，没有 plan 时为空集', () => {
    expect([...practicedDates(null, {})]).toEqual([]);
    const plan = makePlan({ practiced: ['2026-01-05', '2026-01-10'] });
    expect([...practicedDates(plan, {})].sort()).toEqual([
      '2026-01-05',
      '2026-01-10',
    ]);
  });

  it('已锁定日按自己的日期算完成；顺延中的待完成日可在之后的任一日期完成', () => {
    const plan = makePlan({
      days: [
        dayOf('2026-01-05', 1, true),
        dayOf('2026-01-06', 2, true),
        dayOf('2026-01-07', 3),
      ],
    });
    const flat = allDays(plan);
    expect(plan.weeks.map((w) => w.week)).toEqual([1]);
    expect(flat).toHaveLength(3);
    const pending = flat[2];
    const checkins = {
      ...doneFor(flat[0]),
      ...doneFor(flat[1]),
      '2026-01-09': { done: pending.items.map((it) => it.id), note: '' },
    };
    expect([...practicedDates(plan, checkins)].sort()).toEqual([
      '2026-01-05',
      '2026-01-06',
      '2026-01-09',
    ]);
  });

  it('顺延中的待完成日在原定日之前或只勾了部分项时不算练习', () => {
    const plan = makePlan({
      days: [dayOf('2026-01-05', 1, true), dayOf('2026-01-07', 2)],
    });
    const checkins = {
      '2026-01-05': { done: ['R1'], note: '' },
      '2026-01-06': { done: ['R1'], note: '' },
      '2026-01-07': { done: [], note: '' },
    };
    expect(practicedDates(plan, checkins).has('2026-01-05')).toBe(true);
    expect(practicedDates(plan, checkins).has('2026-01-06')).toBe(false);
    expect(practicedDates(plan, checkins).has('2026-01-07')).toBe(false);
  });

  it('休息日加练（在计划日之外完成当前待完成日的全部项）也计入 practiced', () => {
    const plan = makePlan({ days: [dayOf('2026-01-05', 1)] });
    const pending = allDays(plan)[0];
    const p = practicedDates(plan, {
      '2026-01-08': { done: pending.items.map((it) => it.id), note: '' },
    });
    expect(p.has('2026-01-08')).toBe(true);
  });
});

describe('consecutivePracticedDays / forcedRestOnDate', () => {
  const SIX = new Set([
    '2026-01-05',
    '2026-01-06',
    '2026-01-07',
    '2026-01-08',
    '2026-01-09',
    '2026-01-10',
  ]);

  it('从截止日往前数连续练习天数，遇到缺口或空集停止', () => {
    expect(consecutivePracticedDays(SIX, '2026-01-10')).toBe(6);
    expect(consecutivePracticedDays(SIX, '2026-01-07')).toBe(3);
    expect(consecutivePracticedDays(SIX, '2026-01-05')).toBe(1);
    expect(consecutivePracticedDays(new Set(), '2026-01-10')).toBe(0);
    expect(consecutivePracticedDays(SIX, '2026-01-12')).toBe(0);
    const gap = new Set(['2026-01-05', '2026-01-07', '2026-01-08']);
    expect(consecutivePracticedDays(gap, '2026-01-08')).toBe(2);
  });

  it('昨天为止已连续练满 6 天 → 今天是强制休息日；不到 6 天不是', () => {
    expect(forcedRestOnDate(SIX, '2026-01-11')).toBe(true);
    expect(forcedRestOnDate(SIX, '2026-01-10')).toBe(false);
    expect(forcedRestOnDate(SIX, '2026-01-12')).toBe(false);
    expect(forcedRestOnDate(new Set(), '2026-01-01')).toBe(false);
    const five = new Set([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-01-09',
    ]);
    expect(forcedRestOnDate(five, '2026-01-10')).toBe(false);
  });

  it('连续 8 天时只有第 7 天是强制休息（看的是昨天为止）', () => {
    const eight = new Set([
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
      '2026-01-09',
      '2026-01-10',
      '2026-01-11',
      '2026-01-12',
    ]);
    expect(consecutivePracticedDays(eight, '2026-01-12')).toBe(8);
    expect(forcedRestOnDate(SIX, '2026-01-11')).toBe(true);
    expect(forcedRestOnDate(eight, '2026-01-13')).toBe(true);
  });
});

describe('completeDay 与 practiced：新流程的日期记录', () => {
  it('completeDay 把 submitISO 写进 plan.practiced（完成复评即当天练过）', () => {
    freezeClock();
    const plan = makePlan();
    completeDay(plan, BASE_SCORES, '2026-01-05');
    expect(plan.practiced).toEqual(['2026-01-05']);
    expect(allDays(plan).map((d) => d.date)).toEqual([
      '2026-01-05',
      '2026-01-06',
    ]);
    completeDay(plan, BASE_SCORES, '2026-01-06');
    expect(plan.practiced).toEqual(['2026-01-05', '2026-01-06']);
  });

  it('同日重复提交不产生重复项；跨天补交也按 submitISO 记录', () => {
    freezeClock();
    const plan = makePlan();
    completeDay(plan, BASE_SCORES, '2026-01-05');
    expect(plan.practiced).toEqual(['2026-01-05']);
    const again = makePlan();
    completeDay(again, BASE_SCORES, '2026-01-05');
    completeDay(again, BASE_SCORES, '2026-01-05');
    expect(again.practiced).toEqual(['2026-01-05']);
    expect(again.practiced).toEqual([...new Set(again.practiced)]);
    const late = makePlan();
    completeDay(late, BASE_SCORES, '2026-01-08');
    expect(late.practiced).toEqual(['2026-01-08']);
    const lateDays = allDays(late);
    expect(lateDays[1].date).toBe('2026-01-09');
  });

  it('buildPlan 产出完整的 VTState 可挂载的 Plan', () => {
    const plan = makePlan();
    const state: VTState = {
      v: 1,
      createdAt: 0,
      profile: profileOf(),
      plan,
      history: [],
      round: 1,
      checkins: {},
      assessments: [],
      scores: null,
    };
    expect(state.plan?.practiced).toEqual([]);
    expect(state.plan?.restDays).toBe(2);
    expect(pendingDay(state.plan)?.dayIndex).toBe(1);
  });
});
describe('selectors：practicedOn / consecutivePractice / forcedRest / practicedThisWeek / restReminder', () => {
  function stateOf(plan: Plan, checkins: VTState['checkins'] = {}): VTState {
    return {
      v: 1,
      createdAt: 0,
      profile: profileOf(),
      plan,
      history: [],
      round: 1,
      checkins,
      assessments: [],
      scores: null,
    };
  }

  /** 2026-01-05（周一）起连续 n 天都完成了当前待完成日的全部项 */
  function practicedState(restDays: number, from: string, n: number): VTState {
    const plan = makePlan({
      restDays,
      days: [dayOf(from, 1)],
    });
    const checkins: VTState['checkins'] = {};
    const cursor = new Date(
      Number(from.slice(0, 4)),
      Number(from.slice(5, 7)) - 1,
      Number(from.slice(8, 10)),
    );
    for (let i = 0; i < n; i += 1) {
      const iso =
        cursor.getFullYear() +
        '-' +
        String(cursor.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(cursor.getDate()).padStart(2, '0');
      checkins[iso] = { done: ['R1'], note: '' };
      cursor.setDate(cursor.getDate() + 1);
    }
    return stateOf(plan, checkins);
  }

  it('practicedOn 认 checkin 完成日、顺延加练日与 plan.practiced；无 plan 为 false', () => {
    const plan = makePlan({
      days: [dayOf('2026-01-05', 1, true), dayOf('2026-01-06', 2)],
      practiced: ['2026-01-09'],
    });
    const state = stateOf(plan, {
      '2026-01-05': { done: ['R1'], note: '' },
      '2026-01-10': { done: ['R1'], note: '' },
    });
    expect(practicedOn(state, '2026-01-05')).toBe(true);
    expect(practicedOn(state, '2026-01-09')).toBe(true);
    expect(practicedOn(state, '2026-01-10')).toBe(true); // 待完成日顺延到 01-10 完成
    expect(practicedOn(state, '2026-01-07')).toBe(false);
    expect(practicedOn(stateOf(makePlan({ days: [] })), '2026-01-05')).toBe(
      false,
    );
    expect(practicedOn({ ...state, plan: null }, '2026-01-05')).toBe(false);
  });

  it('consecutivePractice 从指定日期往前数连续练习天数', () => {
    const state = practicedState(2, '2026-01-05', 3);
    expect(consecutivePractice(state, '2026-01-07')).toBe(3);
    expect(consecutivePractice(state, '2026-01-06')).toBe(2);
    expect(consecutivePractice(state, '2026-01-08')).toBe(0);
    expect(
      consecutivePractice(stateOf(makePlan({ days: [] })), '2026-01-07'),
    ).toBe(0);
  });

  it('连续练满 6 天后第 7 天 forcedRest 为 true，前一天不是', () => {
    const state = practicedState(2, '2026-01-05', 6);
    expect(consecutivePractice(state, '2026-01-10')).toBe(6);
    expect(forcedRest(state, '2026-01-11')).toBe(true);
    expect(forcedRest(state, '2026-01-10')).toBe(false);
    expect(forcedRest(state, '2026-01-12')).toBe(false);
    expect(forcedRest(stateOf(makePlan({ days: [] })), '2026-01-11')).toBe(
      false,
    );
  });

  it('practicedThisWeek 只数本周一到今天之前已练的天数（今天不算）', () => {
    // 从 2026-01-05（周一）起连练 3 天
    const state = practicedState(2, '2026-01-05', 3);
    expect(practicedThisWeek(state, '2026-01-08')).toBe(3);
    expect(practicedThisWeek(state, '2026-01-07')).toBe(2);
    expect(practicedThisWeek(state, '2026-01-05')).toBe(0);
    // 跨到下一周后重新计数
    expect(practicedThisWeek(state, '2026-01-12')).toBe(0);
    expect(
      practicedThisWeek(stateOf(makePlan({ days: [] })), '2026-01-08'),
    ).toBe(0);
  });

  it('本周练满 7 - restDays 天后 restReminder 为 true；未练满或没有 plan 为 false', () => {
    // restDays=2 → 需要练满 5 天；01-05..01-09 共 5 天，到 01-10 提醒
    const enough = practicedState(2, '2026-01-05', 5);
    expect(practicedThisWeek(enough, '2026-01-10')).toBe(5);
    expect(restReminder(enough, '2026-01-10')).toBe(true);
    expect(restReminder(enough, '2026-01-09')).toBe(false); // 今天之前只有 4 天
    // restDays=4 → 只需 3 天
    const relaxed = practicedState(4, '2026-01-05', 3);
    expect(restReminder(relaxed, '2026-01-08')).toBe(true);
    expect(restReminder(relaxed, '2026-01-07')).toBe(false);
    // restDays=1 → 需要练满 6 天
    const strict = practicedState(1, '2026-01-05', 6);
    expect(restReminder(strict, '2026-01-10')).toBe(false);
    expect(restReminder(strict, '2026-01-11')).toBe(true);
    expect(restReminder(stateOf(makePlan({ days: [] })), '2026-01-10')).toBe(
      false,
    );
  });

  it('休息日加练（在计划日之外完成待完成日）也计入 practicedThisWeek', () => {
    const plan = makePlan({ days: [dayOf('2026-01-05', 1)] });
    const checkins: VTState['checkins'] = {};
    ['2026-01-07', '2026-01-08', '2026-01-09'].forEach((d) => {
      checkins[d] = { done: ['R1'], note: '' };
    });
    const state = stateOf(plan, checkins);
    expect(practicedOn(state, '2026-01-08')).toBe(true);
    expect(practicedThisWeek(state, '2026-01-10')).toBe(3);
    expect(consecutivePractice(state, '2026-01-09')).toBe(3);
  });
});
describe('reviewedOn：当天是否已完成一次有效复评（练习必须真的勾完）', () => {
  const SCORES = BASE_SCORES;
  function review(
    dayIndex: number,
    date = '2026-01-05',
    round = 1,
  ): VTState['assessments'][number] {
    return {
      kind: 'review',
      at: 1,
      date,
      round,
      dayIndex,
      week: 1,
      self: SCORES,
      f0: 200,
      goals: [],
      note: '',
      recording: 'W01/x.webm',
    };
  }
  function baseline(date = '2026-01-05'): VTState['assessments'][number] {
    return {
      kind: 'baseline',
      at: 1,
      date,
      round: 1,
      week: 1,
      self: SCORES,
      f0: 200,
      goals: [],
      note: '',
      recording: 'W01/x.webm',
    };
  }
  function stateOf(
    days: PlanDay[],
    assessments: VTState['assessments'],
    checkins: VTState['checkins'] = {},
  ): VTState {
    return {
      v: 1,
      createdAt: 0,
      profile: profileOf(),
      plan: makePlan({ days }),
      history: [],
      round: 1,
      checkins,
      assessments,
      scores: null,
    };
  }
  const day1 = dayOf('2026-01-05', 1, true);
  const day2 = dayOf('2026-01-06', 2);
  const done = (d: PlanDay) => ({ [d.date]: { done: ['R1'], note: '' } });
  it('当天有复评记录且对应训练日全部勾完才算 reviewedOn', () => {
    const state = stateOf([day1, day2], [review(1)], done(day1));
    expect(reviewedOn(state, '2026-01-05')).toBe(true);
    // 其他日期没有评估
    expect(reviewedOn(state, '2026-01-06')).toBe(false);
  });
  it('只有评估记录但训练日没勾完（或部分勾完）不算已复评', () => {
    const noCheckin = stateOf([day1, day2], [review(1)]);
    expect(reviewedOn(noCheckin, '2026-01-05')).toBe(false);
    const partial = stateOf([day1, day2], [review(1)], {
      '2026-01-05': { done: [], note: '' },
    });
    expect(reviewedOn(partial, '2026-01-05')).toBe(false);
  });
  it('基线评估不算已复评；对应训练日不存在也不算', () => {
    expect(
      reviewedOn(stateOf([day1], [baseline()], done(day1)), '2026-01-05'),
    ).toBe(false);
    // 评估指向已归档/不存在的训练日
    expect(
      reviewedOn(stateOf([day2], [review(1)], done(day2)), '2026-01-05'),
    ).toBe(false);
  });

  it('别的轮次或别的日期的评估不算；没有 plan 为 false', () => {
    expect(
      reviewedOn(
        stateOf([day1, day2], [review(1, '2026-01-05', 2)], done(day1)),
        '2026-01-05',
      ),
    ).toBe(false);
    expect(
      reviewedOn(
        stateOf([day1, day2], [review(1, '2026-01-04')], done(day1)),
        '2026-01-05',
      ),
    ).toBe(false);
    const noPlan: VTState = {
      ...stateOf([day1], [review(1)], done(day1)),
      plan: null,
    };
    expect(reviewedOn(noPlan, '2026-01-05')).toBe(false);
  });

  it('baselineAssessments / reviewAssessments 按 kind 拆分且保持顺序', () => {
    const all = [review(1), baseline('2026-01-04'), review(2)];
    expect(baselineAssessments(all)).toEqual([all[1]]);
    expect(reviewAssessments(all)).toEqual([all[0], all[2]]);
  });
});
