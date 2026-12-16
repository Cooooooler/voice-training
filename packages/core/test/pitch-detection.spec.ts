import { describe, expect, it, vi } from 'vitest';
import { autoCorrelate, median, pct } from '../src/pitch';

/** 谐波分量：[相对基频的倍数, 幅度]。 */
type PartialSpec = readonly [multiple: number, amplitude: number];

/**
 * 合成确定性的有限长信号。
 * dc 叠加在全部谐波之后，用来验证检测前的去均值处理。
 */
function tone(
  frequency: number,
  sampleRate: number,
  length: number,
  partials: readonly PartialSpec[] = [[1, 0.5]],
  dc = 0,
): Float32Array {
  const out = new Float32Array(length);
  const base = (2 * Math.PI * frequency) / sampleRate;
  for (let i = 0; i < length; i++) {
    let value = dc;
    for (const [multiple, amplitude] of partials) {
      value += amplitude * Math.sin(base * multiple * i);
    }
    out[i] = value;
  }
  return out;
}

/** 固定种子的确定性非周期信号，避免 Math.random 导致测试不稳定。 */
function aperiodic(length: number): Float32Array {
  const out = new Float32Array(length);
  let seed = 0x12345678;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return out;
}

const expectNear = vi.defineHelper(
  (actual: number, expected: number, tolerance = 2): void => {
    expect(actual).toBeGreaterThan(expected - tolerance);
    expect(actual).toBeLessThan(expected + tolerance);
  },
);

describe('autoCorrelate', () => {
  const frequencyCases = [
    { sampleRate: 44100, frequency: 220 },
    { sampleRate: 44100, frequency: 440 },
    { sampleRate: 48000, frequency: 220 },
    { sampleRate: 48000, frequency: 440 },
  ] as const;

  it.each(frequencyCases)(
    '采样率 $sampleRate Hz 时检测到 $frequency Hz 正弦波',
    ({ sampleRate, frequency }) => {
      const hz = autoCorrelate(tone(frequency, sampleRate, 4096), sampleRate);
      expectNear(hz, frequency);
    },
  );

  it('静音与只有直流分量的缓冲返回 -1', () => {
    expect(autoCorrelate(new Float32Array(4096), 44100)).toBe(-1);
    const dcOnly = new Float32Array(4096).fill(0.25);
    expect(autoCorrelate(dcOnly, 44100)).toBe(-1);
  });

  it('缓冲过短、没有足够可比较的滞后范围时返回 -1', () => {
    const shortButLoud = tone(440, 44100, 64);
    expect(autoCorrelate(shortButLoud, 44100)).toBe(-1);
  });

  it('纯正弦波与带直流偏置的同一波形检测结果一致', () => {
    const pure = autoCorrelate(tone(220, 44100, 4096), 44100);
    const withDc = autoCorrelate(
      tone(220, 44100, 4096, [[1, 0.5]], 0.4),
      44100,
    );
    expectNear(pure, 220);
    expectNear(withDc, 220);
    expect(Math.abs(withDc - pure)).toBeLessThan(1);
  });

  it('非周期信号没有足够强的相关峰时返回 -1', () => {
    expect(autoCorrelate(aperiodic(4096), 44100)).toBe(-1);
  });

  it('基频占主导的复合波仍返回基频', () => {
    const wave = tone(220, 44100, 4096, [
      [1, 0.5],
      [2, 0.15],
    ]);
    expectNear(autoCorrelate(wave, 44100), 220, 3);
  });

  it('二次谐波远强于基频时优先选择更短周期，返回约 220 Hz', () => {
    const wave = tone(110, 44100, 4096, [
      [1, 0.03],
      [2, 0.5],
    ]);
    expectNear(autoCorrelate(wave, 44100), 220, 5);
  });
});

describe('median', () => {
  it('空数组返回 0', () => {
    expect(median([])).toBe(0);
  });

  it('奇数个元素返回排序后的中间值，且不修改入参', () => {
    const input = [30, 10, 20];
    expect(median(input)).toBe(20);
    expect(input).toEqual([30, 10, 20]);
  });

  it('偶数个元素返回中间两个值的平均，且不修改入参', () => {
    const input = [40, 10, 30, 20];
    expect(median(input)).toBe(25);
    expect(input).toEqual([40, 10, 30, 20]);
  });
});

describe('pct', () => {
  it('空数组返回 0', () => {
    expect(pct([], 0.5)).toBe(0);
  });

  it('先排序再按四舍五入的索引取分位，且不修改入参', () => {
    const input = [40, 10, 30, 20];
    expect(pct(input, 0)).toBe(10);
    expect(pct(input, 0.25)).toBe(20);
    expect(pct(input, 0.5)).toBe(30);
    expect(pct(input, 0.75)).toBe(30);
    expect(pct(input, 1)).toBe(40);
    expect(input).toEqual([40, 10, 30, 20]);
  });

  it('p 越界时夹取到首尾元素', () => {
    const input = [5, 1, 3];
    expect(pct(input, -0.5)).toBe(1);
    expect(pct(input, 1.5)).toBe(5);
  });
});
