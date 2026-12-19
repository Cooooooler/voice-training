/// <reference types="node" />
import {
  EASE_CSS,
  EASE_IN_OUT_POINTS,
  EASE_IN_POINTS,
  EASE_OUT_POINTS,
  MOTION_MS,
  MOTION_SEC,
  cubicBezier,
  durationCss,
  easeIn,
  easeInOut,
  easeOut,
  linear,
  transitionOf,
} from '@/theme/motion';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';

// vitest 的根目录固定为 apps/desktop，直接按相对仓库布局解析源样式表
const cssText = readFileSync(
  resolve(cwd(), 'src/renderer/src/styles.css'),
  'utf8',
);

function cssVar(name: string): string {
  const match = cssText.match(new RegExp('--' + name + ':\\s*([^;]+);'));
  if (!match) {
    throw new Error('styles.css 缺少 token --' + name);
  }
  return match[1].trim();
}

describe('动效 token 与 styles.css 不漂移', () => {
  it('TS 侧缓动文本与 CSS --vt-ease-* 逐字一致', () => {
    expect(cssVar('vt-ease-out')).toBe(EASE_CSS.out);
    expect(cssVar('vt-ease-in')).toBe(EASE_CSS.in);
    expect(cssVar('vt-ease-in-out')).toBe(EASE_CSS.inOut);
    expect(cssVar('vt-ease-linear')).toBe(EASE_CSS.linear);
    expect(EASE_CSS.out).toBe('cubic-bezier(0.16, 1, 0.3, 1)');
  });

  it('TS 侧时长与 CSS --vt-dur-* 同值，秒制只在这一处换算', () => {
    expect(cssVar('vt-dur-press')).toBe(durationCss('press'));
    expect(cssVar('vt-dur-state')).toBe(durationCss('state'));
    expect(cssVar('vt-dur-enter')).toBe(durationCss('enter'));
    expect(cssVar('vt-dur-exit')).toBe(durationCss('exit'));
    expect(cssVar('vt-dur-move')).toBe(durationCss('move'));
    expect(cssVar('vt-dur-meter')).toBe(durationCss('meter'));
    expect(cssVar('vt-dur-fill')).toBe(durationCss('fill'));
    for (const [name, ms] of Object.entries(MOTION_MS)) {
      expect(MOTION_SEC[name as keyof typeof MOTION_MS]).toBe(ms / 1000);
    }
  });

  it('styles.css 内不再残留字面量缓动关键字或数值时长', () => {
    // 去掉注释与 token 定义行本身，剩下的规则体里不得再出现字面量
    const rules = cssText
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/--vt-(?:ease|dur)-[a-z-]+:\s*[^;]+;/g, '');
    expect(rules).not.toMatch(
      /(?<![\w-])(ease-in-out|ease-in|ease-out)(?![\w-])/,
    );
    expect(rules).not.toMatch(/\d+(?:\.\d+)?ms/);
  });
});

describe('cubicBezier 与 CSS cubic-bezier 数学一致', () => {
  it('端点与线性曲线精确', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(linear(0.37)).toBe(0.37);
    for (const points of [
      EASE_OUT_POINTS,
      EASE_IN_POINTS,
      EASE_IN_OUT_POINTS,
    ]) {
      const fn = cubicBezier(...points);
      expect(fn(0)).toBe(0);
      expect(fn(1)).toBe(1);
      expect(fn(-1)).toBe(0);
      expect(fn(2)).toBe(1);
    }
  });

  it('ease-out 在 0.5 处进度符合 0.16,1,0.3,1 曲线且单调递增', () => {
    // 用 x(t)/y(t) 对参数 t 独立求值，再反解 x 找到与求解器对照的期望值
    const bez = (t: number, a: number, b: number): number => {
      const u = 1 - t;
      return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
    };
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i += 1) {
      const mid = (lo + hi) / 2;
      if (bez(mid, 0.16, 0.3) < 0.5) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const expected = bez((lo + hi) / 2, 1, 1);
    expect(easeOut(0.5)).toBeCloseTo(expected, 4);
    let previous = 0;
    for (let i = 1; i <= 20; i += 1) {
      const current = easeOut(i / 20);
      expect(current).toBeGreaterThanOrEqual(previous);
      previous = current;
    }
  });

  it('ease-in 前段慢、ease-in-out 中段最陡且都在 0..1 内', () => {
    expect(easeIn(0.5)).toBeLessThan(0.5);
    expect(easeInOut(0.2)).toBeLessThan(0.2);
    expect(easeInOut(0.8)).toBeGreaterThan(0.8);
    expect(easeInOut(0.5) - easeInOut(0.4)).toBeGreaterThan(
      easeInOut(0.2) - easeInOut(0.1),
    );
    expect(easeInOut(0.5) - easeInOut(0.4)).toBeGreaterThan(
      easeInOut(0.9) - easeInOut(0.8),
    );
  });

  it('退化斜率端点走二分回退且结果仍落在 0..1', () => {
    const slowStart = cubicBezier(0, 0, 0, 0);
    const slowEnd = cubicBezier(1, 0.5, 1, 0.5);
    expect(slowStart(0.5)).toBeGreaterThanOrEqual(0);
    expect(slowStart(0.5)).toBeLessThan(0.5);
    // cubic-bezier(1, .5, 1, .5) 在 x≈1 处 y≈0.864（独立按参数方程可核）
    expect(slowEnd(0.999)).toBeCloseTo(0.864, 2);
    expect(slowEnd(0.999)).toBeLessThanOrEqual(1);
  });

  it('transitionOf 拼装出内联 transition 文本', () => {
    expect(transitionOf('transform', 'meter', 'linear')).toBe(
      'transform 120ms linear',
    );
    expect(transitionOf('height', 'move')).toBe(
      'height 300ms cubic-bezier(0.16, 1, 0.3, 1)',
    );
  });
});
