import type { CatKey, Scores } from '@vt/shared';
import { describe, expect, it } from 'vitest';
import {
  CATS,
  EX,
  EX_BY_ID,
  PHASES,
  ROUND_DAYS,
  buildDayItems,
  deriveScores,
  levelCap,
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

function fullScores(n: number): Scores {
  return { size: n, pitch: n, melody: n, artic: n, comfort: n };
}

describe('toISO / parseISO', () => {
  it('月和日补零到两位，年原样输出', () => {
    expect(toISO(new Date(2024, 0, 5))).toBe('2024-01-05');
    expect(toISO(new Date(2024, 8, 9))).toBe('2024-09-09');
    expect(toISO(new Date(2024, 9, 10))).toBe('2024-10-10');
    expect(toISO(new Date(2024, 11, 31))).toBe('2024-12-31');
  });

  it('往返一致：parseISO(toISO(d)) 回到同一个本地日期', () => {
    const samples = [
      new Date(2024, 1, 29, 23, 30), // 闰日深夜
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
    expect(d.getMonth()).toBe(2);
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

describe('phaseOf：六个阶段只按训练日编号切分', () => {
  it('每轮 100 个训练日，阶段区间覆盖 1..100 且连续无空洞', () => {
    expect(ROUND_DAYS).toBe(100);
    expect(PHASES).toHaveLength(6);
    expect(PHASES[0].days[0]).toBe(1);
    expect(PHASES[PHASES.length - 1].days[1]).toBe(ROUND_DAYS);
    PHASES.forEach((p, i) => {
      expect(p.days).toHaveLength(2);
      expect(p.days[0]).toBeLessThanOrEqual(p.days[1]);
      if (i > 0) expect(p.days[0]).toBe(PHASES[i - 1].days[1] + 1);
    });
  });

  it('各阶段边界日命中声明的区间，六段都能走到', () => {
    const expected: [number, number[]][] = [
      [1, [1, 10]],
      [10, [1, 10]],
      [11, [11, 35]],
      [35, [11, 35]],
      [36, [36, 57]],
      [57, [36, 57]],
      [58, [58, 75]],
      [75, [58, 75]],
      [76, [76, 90]],
      [90, [76, 90]],
      [91, [91, 100]],
      [100, [91, 100]],
    ];
    expected.forEach(([day, days]) => {
      expect(phaseOf(day).days).toEqual(days);
    });
    const hit = new Set(
      Array.from({ length: ROUND_DAYS }, (_, i) => phaseOf(i + 1).name),
    );
    expect(hit.size).toBe(PHASES.length);
  });

  it('返回的阶段自身声明包含该训练日（没有空洞或错位）', () => {
    for (let day = 1; day <= ROUND_DAYS; day += 1) {
      const p = phaseOf(day);
      expect(PHASES).toContain(p);
      expect(p.days[0]).toBeLessThanOrEqual(day);
      expect(p.days[1]).toBeGreaterThanOrEqual(day);
    }
  });

  it('越界训练日（0、101 及更大/负数）落到最后一个阶段', () => {
    const last = PHASES[PHASES.length - 1];
    expect(phaseOf(0)).toBe(last);
    expect(phaseOf(101)).toBe(last);
    expect(phaseOf(999)).toBe(last);
    expect(phaseOf(-3)).toBe(last);
  });

  it('阶段名与目标固定，权重表包含阶段声明的所有分类', () => {
    PHASES.forEach((p) => {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.goal.length).toBeGreaterThan(0);
      Object.values(p.weights).forEach((v) => expect(v).toBeGreaterThan(0));
    });
    expect(PHASES[0].name).toContain('放松与感知');
    expect(PHASES[5].name).toContain('整合巩固');
  });
});

describe('levelCap：难度 epoch 按训练日编号', () => {
  it('1-20 天 lvl1，21-75 天 lvl2，76-100 天 lvl3', () => {
    expect([1, 10, 20].map(levelCap)).toEqual([1, 1, 1]);
    expect([21, 35, 57, 75].map(levelCap)).toEqual([2, 2, 2, 2]);
    expect([76, 90, 100].map(levelCap)).toEqual([3, 3, 3]);
  });

  it('越界编号也给出合法档位（不返回 0 或 undefined）', () => {
    expect([levelCap(0), levelCap(-5), levelCap(101)]).toEqual([1, 1, 3]);
  });
});

describe('deriveScores', () => {
  it('没有测量音高时用默认自评，且不带测量字段', () => {
    const s = deriveScores({});
    expect(s).toEqual(BASE_SCORES);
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
    expect(s.pitchMeasured).toBe(53);
    expect(s.f0).toBe(180);
    expect(s.pitch).toBe(52);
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
    const low = deriveScores({ pitch: 50 }, { f0Median: 60 });
    expect(low.pitchMeasured).toBe(0);
    expect(low.f0).toBe(60);
    const high = deriveScores({ pitch: 50 }, { f0Median: 400 });
    expect(high.pitchMeasured).toBe(100);
    expect(high.f0).toBe(400);
    [59, 401, 20, 500, 0].forEach((f0) => {
      const s = deriveScores({ pitch: 50 }, { f0Median: f0 });
      expect(s.pitch).toBe(50);
      expect(s.pitchMeasured).toBeUndefined();
      expect(s.f0).toBeUndefined();
    });
  });

  it('f0 逼近下界时 pitchMeasured 被夹到 0，混合后仍偏向自评', () => {
    const s = deriveScores({ pitch: 50 }, { f0Median: 61 });
    expect(s.pitchMeasured).toBe(0);
    expect(s.pitch).toBe(28);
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
      ['relax', 'size', 'pitch', 'melody', 'artic'].forEach((k) =>
        expect(keys).toContain(k),
      );
    });
  });

  it('未声明权重的分类靠兜底值进表：第一阶段 pitch/melody/artic 相等且为正', () => {
    const first = weekWeights(PHASES[0], BASE_SCORES);
    expect(first.carry).toBeUndefined();
    expect(first.nonverb).toBeUndefined();
    expect(first.pitch).toBe(first.melody);
    expect(first.pitch).toBe(first.artic);
    expect(first.pitch).toBeGreaterThan(0);
    expect(first.relax).toBeGreaterThan(first.size);
  });

  it('舒适分 < 40 时 relax 额外 +1.5：39 分档比 60 分档多 3.0', () => {
    const phase = PHASES[0];
    const normal = weekWeights(phase, { ...BASE_SCORES, comfort: 60 });
    const low = weekWeights(phase, { ...BASE_SCORES, comfort: 39 });
    expect(low.relax).toBeGreaterThan(normal.relax);
    expect(normal.relax).toBeCloseTo(4 + 0.3, 10);
    expect(low.relax).toBeCloseTo(4 + 1.8 + 1.5, 10);
    expect(low.size).toBe(normal.size);
    expect(low.pitch).toBe(normal.pitch);
    expect(low.artic).toBe(normal.artic);
  });

  it('同一阶段下弱项获得更高权重，强项被扣权但有 0.2 下限', () => {
    const phase = PHASES[1]; // { size: 5, relax: 1.5, artic: 0.5 }
    const strong = weekWeights(phase, fullScores(85));
    const weak = weekWeights(phase, fullScores(30));
    expect(weak.size).toBeGreaterThan(strong.size);
    expect(weak.pitch).toBeGreaterThan(strong.pitch);
    expect(weak.artic).toBeGreaterThan(strong.artic);
    expect(strong.size).toBeLessThan(5);
    Object.values(strong).forEach((v) => expect(v).toBeGreaterThanOrEqual(0.2));
  });

  it('分档阈值：<45 加 1.8、<60 加 1.0、<75 加 0.3、>=75 减 0.4', () => {
    const phase = PHASES[3]; // { melody: 4.5, pitch: 1.5, artic: 1.5 }
    const w = (size: number) =>
      weekWeights(phase, { ...BASE_SCORES, size }).size;
    // 该阶段没声明 size，按兜底 0.5 起步；>=75 扣 0.4 后触到 0.2 下限
    expect(w(44)).toBeCloseTo(0.5 + 1.8, 10);
    expect(w(45)).toBeCloseTo(0.5 + 1.0, 10);
    expect(w(60)).toBeCloseTo(0.5 + 0.3, 10);
    expect(w(75)).toBeCloseTo(0.2, 10);
    const p = (pitch: number) =>
      weekWeights(phase, { ...BASE_SCORES, pitch }).pitch;
    expect(p(44)).toBeCloseTo(1.5 + 1.8, 10);
    expect(p(75)).toBeCloseTo(1.5 - 0.4, 10);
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

  it('权重表覆盖阶段声明的分类，carry 仅在声明了 carry 的阶段出现', () => {
    const cats = Object.keys(CATS) as CatKey[];
    PHASES.forEach((phase, i) => {
      const w = weekWeights(phase, BASE_SCORES);
      Object.keys(w).forEach((k) => expect(cats).toContain(k));
      Object.keys(phase.weights).forEach((k) =>
        expect(w[k as CatKey]).toBeGreaterThan(0),
      );
      expect(w.nonverb).toBeUndefined();
      if (i >= 4) expect(w.carry).toBeGreaterThan(0);
      else expect(w.carry).toBeUndefined();
    });
  });
});

describe('buildDayItems：按训练日编号生成当天练习', () => {
  it('时长夹到 10..40，0/NaN 也给出合法结果', () => {
    const at = (m: number, idx = 1) =>
      buildDayItems(idx - 1, idx, m, BASE_SCORES);
    expect(at(5)).toEqual(at(10));
    expect(at(100)).toEqual(at(40));
    expect(at(0)).toEqual(at(10));
    expect(Number.isNaN(at(Number.NaN).length)).toBe(false);
    expect(at(Number.NaN).length).toBeGreaterThan(0);
  });

  it('每日 items 来自 EX_BY_ID、不重复，总时长不超过目标 + 3', () => {
    [10, 20, 30, 40].forEach((minutes) => {
      [1, 10, 11, 21, 36, 58, 76, 91, 100].forEach((idx) => {
        const items = buildDayItems(idx - 1, idx, minutes, BASE_SCORES);
        expect(items.length).toBeGreaterThan(0);
        const ids = items.map((it) => it.id);
        expect(new Set(ids).size).toBe(ids.length);
        ids.forEach((id) => expect(EX_BY_ID[id]).toBeDefined());
        items.forEach((it) => expect(it.min).toBe(EX_BY_ID[it.id].min));
        const total = items.reduce((a, b) => a + b.min, 0);
        expect(total).toBeGreaterThan(0);
        expect(total).toBeLessThanOrEqual(minutes + 3);
      });
    });
  });

  it('难度上限按训练日 epoch：1-20 只出 lvl 1，21-75 lvl<=2，76 起出现 lvl 3', () => {
    const maxLvl = (idx: number): number =>
      Math.max(
        ...buildDayItems(idx - 1, idx, 30, BASE_SCORES).map(
          (it) => EX_BY_ID[it.id].lvl,
        ),
      );
    expect(maxLvl(1)).toBe(1);
    expect(maxLvl(20)).toBe(1);
    expect(maxLvl(21)).toBe(2);
    expect(maxLvl(75)).toBe(2);
    expect(maxLvl(76)).toBe(3);
    expect(maxLvl(90)).toBe(3);
  });

  it('难度上限与日历周无关：同一天无论 sessionIndex 奇偶都不越档', () => {
    [0, 1, 2, 3].forEach((session) => {
      const items = buildDayItems(session, 20, 40, BASE_SCORES);
      items.forEach((it) => expect(EX_BY_ID[it.id].lvl).toBeLessThanOrEqual(1));
    });
  });

  it('同一天不同 sessionIndex 轮换出不同的练习组合', () => {
    const a = buildDayItems(0, 1, 20, BASE_SCORES);
    const b = buildDayItems(1, 1, 20, BASE_SCORES);
    expect(a).not.toEqual(b);
    expect(a.map((it) => it.id)).not.toEqual(b.map((it) => it.id));
  });

  it('第 11 天起加入 carry 练习，之前是 nonverb，且第一天只出 lvl1', () => {
    const d1 = buildDayItems(0, 1, 30, BASE_SCORES).map(
      (it) => EX_BY_ID[it.id].cat,
    );
    expect(d1).toContain('nonverb');
    expect(d1).not.toContain('carry');
    const d11 = buildDayItems(0, 11, 40, BASE_SCORES).map(
      (it) => EX_BY_ID[it.id].cat,
    );
    expect(d11).toContain('carry');
    expect(d11).not.toContain('nonverb');
  });

  it('弱项（comfort < 40）时 relax 权重升高，练习组合随分数变化', () => {
    const weak = fullScores(30);
    const strong = fullScores(90);
    const a = buildDayItems(0, 1, 30, weak);
    const b = buildDayItems(0, 1, 30, strong);
    expect(a).not.toEqual(b);
    const relaxCount = (items: typeof a): number =>
      items.filter((it) => EX_BY_ID[it.id].cat === 'relax').length;
    expect(relaxCount(a)).toBeGreaterThanOrEqual(relaxCount(b));
  });

  it('固定输入可复现：同样参数重复调用结果完全一致', () => {
    const first = buildDayItems(4, 77, 25, BASE_SCORES);
    const second = buildDayItems(4, 77, 25, BASE_SCORES);
    expect(second).toEqual(first);
    expect(first.reduce((a, b) => a + b.min, 0)).toBeLessThanOrEqual(28);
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
