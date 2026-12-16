import { describe, expect, it } from 'vitest';
import {
  HARMONIC_COUNT,
  classifyVoiceQuadrant,
  harmonicDifferences,
  harmonicTilt,
  matchHarmonicLevels,
  spectralBalanceDb,
  summarizeHarmonics,
  toDecibels,
  type HarmonicFrame,
} from '../src';

/** 构造第 k 阶幅度：dBk = -slope * log2(k) */
function lineOfSlope(slopeDbPerOct: number): number[] {
  return Array.from(
    { length: HARMONIC_COUNT },
    (_, i) => slopeDbPerOct * Math.log2(i + 1),
  );
}

function frame(
  harmonicsDb: (number | null)[],
  balanceDb: number | null = null,
): HarmonicFrame {
  return { harmonicsDb, balanceDb };
}

describe('harmonic analysis', () => {
  it('toDecibels 换算幅度比并给 0/NaN 设下限', () => {
    expect(toDecibels(1)).toBeCloseTo(0, 6);
    expect(toDecibels(0.1)).toBeCloseTo(-20, 6);
    expect(toDecibels(-0.1)).toBeCloseTo(-20, 6);
    expect(toDecibels(0)).toBe(-200);
    expect(toDecibels(Number.NaN)).toBe(-200);
  });

  it('harmonicDifferences 只对成对存在的谐波给出差值', () => {
    expect(harmonicDifferences([34, 33, 31, 25, 26])).toEqual({
      h1h2: 1,
      h1h5: 8,
    });
    expect(harmonicDifferences([10, null, null, null, 4])).toEqual({
      h1h2: null,
      h1h5: 6,
    });
    expect(harmonicDifferences([null, 2, 3, 4, 5])).toEqual({
      h1h2: null,
      h1h5: null,
    });
    expect(
      harmonicDifferences([Number.NaN, 1, 2, 3, Number.POSITIVE_INFINITY]),
    ).toEqual({ h1h2: null, h1h5: null });
  });

  it('harmonicTilt 回归出已知斜率并跳过缺失阶', () => {
    expect(harmonicTilt(lineOfSlope(-3))).toBeCloseTo(-3, 6);
    expect(harmonicTilt(lineOfSlope(0))).toBeCloseTo(0, 6);
    // 只有一个有效阶：无斜率
    expect(harmonicTilt([12, null, null, null, null])).toBeNull();
    expect(harmonicTilt([])).toBeNull();
    // 跳过 null/NaN 后只剩 k=1、k=3 两点，斜率仍为 -3
    expect(harmonicTilt([0, null, -3 * Math.log2(3)])).toBeCloseTo(-3, 6);
    expect(harmonicTilt([0, Number.NaN, 1])).toBeCloseTo(1 / Math.log2(3), 6);
  });

  it('matchHarmonicLevels 取最接近 k·F0 的峰并容忍缺失/脏数据', () => {
    const freqs = [165, 330, 495, 660, 825, 337, Number.NaN];
    const mags = [0.2, 0.17, 0.12, 0.06, 0.05, 0.001, 0.5];
    const levels = matchHarmonicLevels(freqs, mags, 165);
    expect(levels).toHaveLength(5);
    expect(levels[0]).toBeCloseTo(toDecibels(0.2), 6);
    expect(levels[1]).toBeCloseTo(toDecibels(0.17), 6);
    expect(levels[4]).toBeCloseTo(toDecibels(0.05), 6);
    const tight = matchHarmonicLevels(freqs, mags, 165, 5, 0.1);
    expect(tight[1]).toBeCloseTo(toDecibels(0.17), 6);
    expect(matchHarmonicLevels([165, 330], [0.2, 0.17], 165).slice(2)).toEqual([
      null,
      null,
      null,
    ]);
    expect(matchHarmonicLevels(freqs, mags, 0)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(matchHarmonicLevels([], [], 165)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(matchHarmonicLevels([165, 330], [0.2], 165)[1]).toBeNull();
    expect(matchHarmonicLevels([165], [Number.NaN], 165)[0]).toBeNull();
  });

  it('spectralBalanceDb 计算能量比并拒绝无定义输入', () => {
    expect(spectralBalanceDb(1, 1)).toBeCloseTo(0, 6);
    expect(spectralBalanceDb(10, 1)).toBeCloseTo(10, 6);
    expect(spectralBalanceDb(1, 100)).toBeCloseTo(-20, 6);
    expect(spectralBalanceDb(0, 1)).toBeNull();
    expect(spectralBalanceDb(1, 0)).toBeNull();
    expect(spectralBalanceDb(-1, 1)).toBeNull();
    expect(spectralBalanceDb(Number.NaN, 1)).toBeNull();
  });

  it('classifyVoiceQuadrant 覆盖四个象限与阈值边界', () => {
    expect(classifyVoiceQuadrant({ h1h2: 0.2, tilt: -3.5 })).toEqual({
      quality: 'pressed',
      brightness: 'bright',
      label: '紧致且明亮',
    });
    expect(classifyVoiceQuadrant({ h1h2: 8, tilt: -6 })).toEqual({
      quality: 'soft',
      brightness: 'dark',
      label: '轻柔且深色',
    });
    expect(classifyVoiceQuadrant({ h1h2: 0.2, tilt: -6 })?.label).toBe(
      '紧致且深色',
    );
    expect(classifyVoiceQuadrant({ h1h2: 8, tilt: -3 })?.label).toBe(
      '轻柔且明亮',
    );
    // 阈值边界：H1-H2=4 归为更轻柔；tilt=-4 归为更深色
    expect(classifyVoiceQuadrant({ h1h2: 4, tilt: -4 })?.quality).toBe('soft');
    expect(classifyVoiceQuadrant({ h1h2: 4, tilt: -4 })?.brightness).toBe(
      'dark',
    );
    // 斜率缺失时退回平衡值
    expect(
      classifyVoiceQuadrant({ h1h2: 1, tilt: null, balanceDb: -5.3 }),
    ).toEqual({
      quality: 'pressed',
      brightness: 'bright',
      label: '紧致且明亮',
    });
    expect(
      classifyVoiceQuadrant({ h1h2: 1, tilt: Number.NaN, balanceDb: 0 })
        ?.brightness,
    ).toBe('dark');
    // 关键输入缺失
    expect(classifyVoiceQuadrant({ h1h2: null, tilt: -3 })).toBeNull();
    expect(
      classifyVoiceQuadrant({ h1h2: 1, tilt: null, balanceDb: null }),
    ).toBeNull();
  });

  it('summarizeHarmonics 先算每帧指标再取中位数', () => {
    // 三帧只有 H1/H2：帧级 H1-H2 为 6、8、30 → 中位数 8
    // 而柱值 H1 中位 20、H2 中位 4，差为 16：证明两层聚合不相等
    const frames: HarmonicFrame[] = [
      frame([10, 4, null, null, null], 5),
      frame([20, 12, null, null, null], -1),
      frame([30, 0, null, null, null], 3),
    ];
    const s = summarizeHarmonics(frames);
    expect(s.count).toBe(3);
    expect(s.harmonicsDb).toEqual([20, 4, null, null, null]);
    expect(s.h1h2).toBe(8);
    expect(s.h1h5).toBeNull();
    expect(s.tilt).toBeCloseTo(-8, 6);
    expect(s.balance).toBe(3);
    expect(s.quadrant).toEqual({
      quality: 'soft',
      brightness: 'dark',
      label: '轻柔且深色',
    });
  });

  it('summarizeHarmonics 汇总完整五阶并忽略无效值', () => {
    const slope = lineOfSlope(-3.5);
    const s = summarizeHarmonics([
      frame(slope, -5.3),
      frame(
        slope.map((v) => v + 1),
        -5.3,
      ),
      frame([Number.NaN, null, null, null, null], Number.NaN),
    ]);
    expect(s.count).toBe(3);
    expect(s.harmonicsDb[0]).toBeCloseTo(slope[0] + 0.5, 6);
    expect(s.harmonicsDb[4]).toBeCloseTo(slope[4] + 0.5, 6);
    expect(s.tilt).toBeCloseTo(-3.5, 6);
    expect(s.h1h2).toBeCloseTo(3.5, 6);
    expect(s.h1h5).toBeCloseTo(slope[0] - slope[4], 6);
    expect(s.balance).toBe(-5.3);
    expect(s.quadrant?.brightness).toBe('bright');
  });

  it('summarizeHarmonics 对空输入返回全空结构', () => {
    const s = summarizeHarmonics([]);
    expect(s.count).toBe(0);
    expect(s.harmonicsDb).toEqual([null, null, null, null, null]);
    expect(s.h1h2).toBeNull();
    expect(s.h1h5).toBeNull();
    expect(s.tilt).toBeNull();
    expect(s.balance).toBeNull();
    expect(s.quadrant).toBeNull();
  });

  it('summarizeHarmonics 在只有平衡值、缺少压声维度时不画象限', () => {
    const s = summarizeHarmonics([frame([10, null, null, null, null], -4)]);
    expect(s.h1h2).toBeNull();
    expect(s.balance).toBe(-4);
    expect(s.quadrant).toBeNull();
  });
});
