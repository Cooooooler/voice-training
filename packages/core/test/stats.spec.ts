import { describe, expect, it } from 'vitest';
import { median, pct } from '../src/pitch';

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
