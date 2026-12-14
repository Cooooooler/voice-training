import type { CatKey, Plan, Scores } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CATS,
  EX,
  EX_BY_ID,
  PHASES,
  buildPlan,
  deriveScores,
  findDay,
  parseISO,
  phaseOf,
  regenerate,
  toISO,
  weekWeights,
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

describe('toISO / parseISO', () => {
  it('月和日补零到两位，年原样输出', () => {
    expect(toISO(new Date(2024, 0, 5))).toBe('2024-01-05');
    expect(toISO(new Date(2024, 8, 9))).toBe('2024-09-09');
    expect(toISO(new Date(2024, 9, 10))).toBe('2024-10-10');
    expect(toISO(new Date(2024, 11, 31))).toBe('2024-12-31');
  });

  it('往返一致：parseISO(toISO(d)) 回到同一个本地日期', () => {
    const samples = [
      new Date(2024, 1, 29, 23, 30), // 闰日深夜，换个实现就会漂到 03-01
      new Date(2025, 0, 1, 0, 0),
      new Date(2023, 11, 31, 18, 45),
      new Date(2024, 6, 15, 12, 0),
    ];
    samples.forEach((d) => {
      const back = parseISO(toISO(d));
      expect(back.getFullYear()).toBe(d.getFullYear());
      expect(back.getMonth()).toBe(d.getMonth());
      expect(back.getDate()).toBe(d.getDate());
      expect(toISO(back)).toBe(toISO(d));
    });
  });

  it('parseISO 按本地时区构造零点，不按 UTC 解释字符串', () => {
    const d = parseISO('2024-03-01');
    expect(d.getFullYear()).toBe(2024);
    expect(d.getMonth()).toBe(2); // 月份 0 起算，字符串里的 03 对应 2
    expect(d.getDate()).toBe(1);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
  });

  it('月末边界：闰年 02-29 加一天进位到 03-01，回程可往返', () => {
    const d = parseISO('2024-02-29');
    expect(toISO(d)).toBe('2024-02-29');
    d.setDate(d.getDate() + 1);
    expect(toISO(d)).toBe('2024-03-01');
  });

  it('年末边界：12-31 加一天落到次年 01-01', () => {
    const d = parseISO('2023-12-31');
    d.setDate(d.getDate() + 1);
    expect(toISO(d)).toBe('2024-01-01');
    expect(parseISO('2024-01-01').getFullYear()).toBe(2024);
  });
});

describe('phaseOf', () => {
  it('1..12 周各自命中声明的区间，五个阶段都有覆盖', () => {
    const expected: [number, number[]][] = [
      [1, [1, 2]],
      [2, [1, 2]],
      [3, [3, 5]],
      [4, [3, 5]],
      [5, [3, 5]],
      [6, [6, 8]],
      [7, [6, 8]],
      [8, [6, 8]],
      [9, [9, 10]],
      [10, [9, 10]],
      [11, [11, 12]],
      [12, [11, 12]],
    ];
    expected.forEach(([week, weeks]) => {
      expect(phaseOf(week).weeks).toEqual(weeks);
    });
    // 五个阶段都被走到过
    const hit = new Set(
      Array.from({ length: 12 }, (_, i) => phaseOf(i + 1).name),
    );
    expect(hit.size).toBe(PHASES.length);
  });

  it('返回的阶段自身声明包含该周（没有空洞或错位）', () => {
    for (let w = 1; w <= 12; w++) {
      const p = phaseOf(w);
      expect(PHASES).toContain(p);
      expect(p.weeks[0]).toBeLessThanOrEqual(w);
      expect(p.weeks[1]).toBeGreaterThanOrEqual(w);
    }
  });

  it('越界周（0、13 及更大）落到最后一个阶段', () => {
    const last = PHASES[PHASES.length - 1];
    expect(phaseOf(0)).toBe(last);
    expect(phaseOf(13)).toBe(last);
    expect(phaseOf(99)).toBe(last);
    expect(phaseOf(-3)).toBe(last);
    expect(phaseOf(12)).toBe(last);
  });
});

describe('deriveScores', () => {
  it('没有测量音高时用默认自评，且不带测量字段', () => {
    const s = deriveScores({});
    expect(s).toEqual({
      size: 50,
      pitch: 50,
      melody: 50,
      artic: 50,
      comfort: 60,
    });
    expect(s.pitchMeasured).toBeUndefined();
    expect(s.f0).toBeUndefined();
    expect(deriveScores({}, null).pitch).toBe(50);
    expect(deriveScores({}, {}).pitchMeasured).toBeUndefined();
  });

  it('自评值全部夹在 0..100', () => {
    const s = deriveScores({
      size: -30,
      pitch: 320,
      melody: 0,
      artic: 100,
      comfort: 140,
    });
    expect(s).toEqual({
      size: 0,
      pitch: 100,
      melody: 0,
      artic: 100,
      comfort: 100,
    });
    const dims = [s.size, s.pitch, s.melody, s.artic, s.comfort];
    dims.forEach((v) => {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    });
  });

  it('给 measured.f0Median 时按 0.45/0.55 混合，并回填 pitchMeasured 与 f0', () => {
    const s = deriveScores({ pitch: 50 }, { f0Median: 180 });
    // pitchMeasured = (180 - 100) / (250 - 100) * 100 = 53.33
    expect(s.pitchMeasured).toBe(53);
    expect(s.f0).toBe(180);
    // 0.45 * 53.33 + 0.55 * 50 = 51.5 -> 52
    expect(s.pitch).toBe(52);
    // 其它维度不受测量影响
    expect(s.size).toBe(50);
    expect(s.melody).toBe(50);
    expect(s.artic).toBe(50);
    expect(s.comfort).toBe(60);
  });

  it('f0 更高时 pitch 分更高（其余输入相同）', () => {
    const measured = (f0: number): number =>
      deriveScores({ pitch: 50 }, { f0Median: f0 }).pitchMeasured ?? -1;
    const low = deriveScores({ pitch: 50 }, { f0Median: 110 });
    const mid = deriveScores({ pitch: 50 }, { f0Median: 180 });
    const high = deriveScores({ pitch: 50 }, { f0Median: 240 });
    expect(measured(110)).toBeLessThan(measured(180));
    expect(measured(180)).toBeLessThan(measured(240));
    expect(low.pitch).toBeLessThan(mid.pitch);
    expect(mid.pitch).toBeLessThan(high.pitch);
  });

  it('f0 是闭区间 60..400：端点参与计算，区间外忽略', () => {
    // 端点：60 让 pitchMeasured 夹到 0，400 夹到 100，两者都必须留痕（f0 与 pitchMeasured 都写）
    const low = deriveScores({ pitch: 50 }, { f0Median: 60 });
    expect(low.pitchMeasured).toBe(0);
    expect(low.f0).toBe(60);
    const high = deriveScores({ pitch: 50 }, { f0Median: 400 });
    expect(high.pitchMeasured).toBe(100);
    expect(high.f0).toBe(400);
    // 区间外：整段忽略，pitch 保持自评原值
    [59, 401, 20, 500, 0].forEach((f0) => {
      const s = deriveScores({ pitch: 50 }, { f0Median: f0 });
      expect(s.pitch).toBe(50);
      expect(s.pitchMeasured).toBeUndefined();
      expect(s.f0).toBeUndefined();
    });
  });

  it('f0 逼近下界时 pitchMeasured 被夹到 0，混合后仍偏向自评', () => {
    const s = deriveScores({ pitch: 50 }, { f0Median: 61 });
    expect(s.pitchMeasured).toBe(0); // (61 - 100) / 150 * 100 为负，clamp 到 0
    expect(s.pitch).toBe(28); // round(0.45 * 0 + 0.55 * 50) = 28
  });
});

describe('weekWeights', () => {
  it('出现的权重都是正的有限数，且覆盖五个评分维度对应的分类', () => {
    PHASES.forEach((phase) => {
      const w = weekWeights(phase, BASE_SCORES);
      const keys = Object.keys(w) as CatKey[];
      expect(keys.length).toBeGreaterThan(0);
      keys.forEach((k) => {
        expect(Number.isFinite(w[k])).toBe(true);
        expect(w[k]).toBeGreaterThan(0);
      });
      expect(keys).toContain('relax');
      expect(keys).toContain('size');
      expect(keys).toContain('pitch');
      expect(keys).toContain('melody');
      expect(keys).toContain('artic');
    });
  });

  it('未声明权重的分类靠兜底值进表：第一阶段 pitch/melody/artic 相等且为正', () => {
    const first = weekWeights(PHASES[0], BASE_SCORES);
    expect(first.carry).toBeUndefined();
    expect(first.nonverb).toBeUndefined();
    expect(first.pitch).toBe(first.melody);
    expect(first.pitch).toBe(first.artic);
    expect(first.pitch).toBeGreaterThan(0);
    // 第一阶段 relax 是主项，权重明显高于 size
    expect(first.relax).toBeGreaterThan(first.size);
    // 第五阶段声明了 carry
    expect(weekWeights(PHASES[4], BASE_SCORES).carry).toBeGreaterThan(0);
  });

  it('comfort < 40 时 relax 权重变大（其余分类不变）', () => {
    const phase = PHASES[1];
    const normal = weekWeights(phase, { ...BASE_SCORES, comfort: 60 });
    const low = weekWeights(phase, { ...BASE_SCORES, comfort: 39 });
    expect(low.relax).toBeGreaterThan(normal.relax);
    expect(normal.relax).toBeCloseTo(1.8, 10); // 1.5 基础 + 0.3（60 分档）
    expect(low.relax).toBeCloseTo(4.8, 10); // 1.5 基础 + 1.8（<45）+ 1.5（comfort < 40）
    expect(low.size).toBe(normal.size);
    expect(low.pitch).toBe(normal.pitch);
    expect(low.artic).toBe(normal.artic);
  });

  it('同一阶段下不同 scores 会改变权重分配', () => {
    const phase = PHASES[1]; // { size: 5, relax: 1.5, artic: 0.5 }
    const strong = weekWeights(phase, fullScores(85));
    const weak = weekWeights(phase, fullScores(30));
    expect(weak.size).toBeGreaterThan(strong.size);
    expect(weak.pitch).toBeGreaterThan(strong.pitch);
    expect(weak.artic).toBeGreaterThan(strong.artic);
    // 高分项被扣权但有下限 0.2，不会被扣成 0 或负数
    expect(strong.size).toBeLessThan(5);
    expect(strong.size).toBeGreaterThanOrEqual(0.2);
    expect(strong.pitch).toBeGreaterThanOrEqual(0.2);
  });

  it('scores 里混进 NaN 也不会把权重污染成 NaN', () => {
    const w = weekWeights(PHASES[2], {
      size: Number.NaN,
      pitch: Number.NaN,
      melody: Number.NaN,
      artic: Number.NaN,
      comfort: Number.NaN,
    });
    const values = Object.values(w);
    expect(values.length).toBeGreaterThan(0);
    values.forEach((v) => expect(Number.isFinite(v)).toBe(true));
  });

  // 权重表只负责「阶段声明的分类」+「五个评分维度对应的分类」；
  // carry / nonverb 由 buildDay 按周单独追加（curriculum.ts:940-948）：
  // 前三周补 nonverb，之后补 carry。它们在权重表里缺席是设计，不是遗漏。
  it('权重表覆盖阶段声明的分类，carry/nonverb 留给 buildDay 按周追加', () => {
    const cats = Object.keys(CATS) as CatKey[];
    PHASES.forEach((phase, i) => {
      const w = weekWeights(phase, BASE_SCORES);
      Object.keys(w).forEach((k) => expect(cats).toContain(k));
      Object.values(w).forEach((v) => expect(v).toBeGreaterThan(0));
      Object.keys(phase.weights).forEach((k) =>
        expect(w[k as CatKey]).toBeGreaterThan(0),
      );
      expect(w.nonverb).toBeUndefined();
      if (i === PHASES.length - 1) expect(w.carry).toBeGreaterThan(0);
      else expect(w.carry).toBeUndefined();
    });
  });
});

describe('EX 练习数据集不变量', () => {
  it('共 47 个练习，id 唯一且与 EX_BY_ID 一一对应', () => {
    expect(EX).toHaveLength(47);
    const ids = EX.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(EX_BY_ID)).toHaveLength(EX.length);
    EX.forEach((e) => expect(EX_BY_ID[e.id]).toBe(e));
  });

  it('每个练习的 cat 都在 CATS 里，且每个分类都至少有一个练习', () => {
    const catKeys = Object.keys(CATS) as CatKey[];
    EX.forEach((e) => expect(catKeys).toContain(e.cat));
    catKeys.forEach((c) => {
      expect(EX.some((e) => e.cat === c)).toBe(true);
    });
  });

  it('min 是正整数，lvl 是 1..3 的整数', () => {
    EX.forEach((e) => {
      expect(e.min).toBeGreaterThan(0);
      expect(Number.isInteger(e.min)).toBe(true);
      expect(e.lvl).toBeGreaterThanOrEqual(1);
      expect(e.lvl).toBeLessThanOrEqual(3);
      expect(Number.isInteger(e.lvl)).toBe(true);
    });
  });

  it('标题、why、steps、check 都不为空（搬运内容不能丢）', () => {
    EX.forEach((e) => {
      expect(e.title.trim().length).toBeGreaterThan(0);
      expect(e.why.trim().length).toBeGreaterThan(0);
      expect(e.check.trim().length).toBeGreaterThan(0);
      expect(e.steps.length).toBeGreaterThan(0);
      e.steps.forEach((s) => expect(s.trim().length).toBeGreaterThan(0));
    });
  });
});

describe('回归：trainingDays 清洗', () => {
  // 早先 buildPlan 会「推进到下一个 trainingDays[0]」，传进 0..6 之外的值
  // （例如从被改坏的 state.json 里读到的 [7]）会让那个 while 永远等不到 —— 直接卡死应用。
  it('越界值被过滤掉，退回默认周一至周五且照常排出 12 周', () => {
    freezeClock();
    const plan = buildPlan({ startDate: '2024-01-01', trainingDays: [7] });
    expect(plan.weeks).toHaveLength(12);
    expect(plan.trainingDays).toEqual([1, 2, 3, 4, 5]);
    const weekdays = allDays(plan).map((d) => parseISO(d.date).getDay());
    expect(weekdays.every((d) => d >= 1 && d <= 5)).toBe(true);
  });

  it('只保留 0..6 的整数、去重排序后再排程', () => {
    freezeClock();
    const plan = buildPlan({
      startDate: '2024-01-01',
      trainingDays: [9, 2, 1, -1, 2.5, 1],
    });
    expect(plan.trainingDays).toEqual([1, 2]);
  });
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
