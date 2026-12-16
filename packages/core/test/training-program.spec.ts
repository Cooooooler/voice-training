import type { CatKey, Plan, Scores } from '@vt/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CATS,
  EX,
  EX_BY_ID,
  PHASES,
  buildPlan,
  deriveScores,
  parseISO,
  phaseOf,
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
