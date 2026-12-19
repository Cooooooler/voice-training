/**
 * 动效唯一事实源（TS 侧）：与 styles.css :root 的 --vt-ease-* / --vt-dur-* 一一对应。
 * CSS 用 var(--vt-*)；内联样式与 react-spring 用这里的 easing/时长/spring 配置。
 * 两侧不漂移由 test/renderer/theme/motion.spec.ts 读取 styles.css 源文本锁定。
 */

/** cubic-bezier 控制点 [x1, y1, x2, y2]，与 CSS token 同值 */
export type BezierPoints = readonly [number, number, number, number];

export const EASE_OUT_POINTS: BezierPoints = [0.16, 1, 0.3, 1];
export const EASE_IN_POINTS: BezierPoints = [0.4, 0, 1, 1];
export const EASE_IN_OUT_POINTS: BezierPoints = [0.4, 0, 0.2, 1];

const NEWTON_ITERATIONS = 4;
const NEWTON_MIN_SLOPE = 0.001;
const BISECTION_ITERATIONS = 24;

function coefficients(a: number, b: number): readonly [number, number, number] {
  const c = 3 * a;
  const d = 3 * (b - a) - c;
  return [1 - c - d, d, c];
}

function sample(t: number, a: number, b: number): number {
  const [p, q, r] = coefficients(a, b);
  return ((p * t + q) * t + r) * t;
}

function slope(t: number, a: number, b: number): number {
  const [p, q, r] = coefficients(a, b);
  return (3 * p * t + 2 * q) * t + r;
}

function solveT(x: number, x1: number, x2: number): number {
  let t = x;
  for (let i = 0; i < NEWTON_ITERATIONS; i += 1) {
    const s = slope(t, x1, x2);
    if (Math.abs(s) < NEWTON_MIN_SLOPE) {
      break;
    }
    t -= (sample(t, x1, x2) - x) / s;
  }
  let lo = 0;
  let hi = 1;
  let current = t;
  if (current < lo || current > hi || Number.isNaN(current)) {
    current = x;
  }
  for (let i = 0; i < BISECTION_ITERATIONS; i += 1) {
    const value = sample(current, x1, x2);
    if (Math.abs(value - x) < 1e-6) {
      break;
    }
    if (value > x) {
      hi = current;
    } else {
      lo = current;
    }
    current = (lo + hi) / 2;
  }
  return current;
}

/** 通用 cubic-bezier 求解器：返回 (t: 0..1) => 0..1，与 CSS cubic-bezier() 数学一致 */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): (t: number) => number {
  return (t: number): number => {
    if (t <= 0) {
      return 0;
    }
    if (t >= 1) {
      return 1;
    }
    return sample(solveT(t, x1, x2), y1, y2);
  };
}

export function bezierCss(points: BezierPoints): string {
  return 'cubic-bezier(' + points.join(', ') + ')';
}

/** 与 --vt-ease-out 等价的缓动函数 */
export const easeOut = cubicBezier(...EASE_OUT_POINTS);
/** 与 --vt-ease-in 等价的缓动函数 */
export const easeIn = cubicBezier(...EASE_IN_POINTS);
/** 与 --vt-ease-in-out 等价的缓动函数 */
export const easeInOut = cubicBezier(...EASE_IN_OUT_POINTS);
/** 与 --vt-ease-linear 等价 */
export const linear = (t: number): number => t;

/** CSS 文本形式（内联 transition 用），与 styles.css 的 token 值逐字一致 */
export const EASE_CSS = {
  out: bezierCss(EASE_OUT_POINTS),
  in: bezierCss(EASE_IN_POINTS),
  inOut: bezierCss(EASE_IN_OUT_POINTS),
  linear: 'linear',
} as const;

/** 时长（毫秒）：与 --vt-dur-* 同值，唯一数字来源 */
export const MOTION_MS = {
  press: 150,
  state: 150,
  enter: 180,
  exit: 110,
  move: 300,
  meter: 120,
  fill: 220,
} as const;

export type MotionDurationName = keyof typeof MOTION_MS;

/** 时长（秒）：供 react-spring 的 duration 使用 */
export const MOTION_SEC = Object.fromEntries(
  Object.entries(MOTION_MS).map(([key, ms]) => [key, ms / 1000]),
) as Record<MotionDurationName, number>;

/** CSS 时长文本，例如 durationCss('enter') === '180ms' */
export function durationCss(name: MotionDurationName): string {
  return MOTION_MS[name] + 'ms';
}

/** 拼装内联 transition 片段，例如 transitionOf('height', 'move', 'out') */
export function transitionOf(
  property: string,
  name: MotionDurationName,
  ease: keyof typeof EASE_CSS = 'out',
): string {
  return property + ' ' + durationCss(name) + ' ' + EASE_CSS[ease];
}

/** 入场错峰步进（毫秒）：各项并行，仅起始时间依次后移 */
export const STAGGER_STEP_MS = 32;
/** 入场起始纵向位移（px） */
export const ENTER_DISTANCE = 6;
/** 落定回弹的静止缩放 */
export const POP_REST_SCALE = 0.92;

/** react-spring 配置：显式时长 + 统一缓动，不再用欠阻尼弹簧长尾 */
export const SPRING_CONFIG = {
  enter: { duration: MOTION_MS.enter, easing: easeOut },
  progress: { duration: MOTION_MS.fill, easing: easeOut },
  pop: { duration: MOTION_MS.press, easing: easeOut },
} as const;
