/**
 * react-spring 动效原语（@react-spring/web v10）。只驱动 transform / opacity，
 * 并且尊重 prefers-reduced-motion：系统开启减弱动态时不做动画、直接呈现终态。
 *
 * 用法：
 *   <SpringStagger delay={32} y={6} className="flex flex-col gap-4">
 *     <Card /> <Card />
 *   </SpringStagger>
 *   // 子块各自并行、按 delay 错峰淡入并上移（不用 useTrail 的链式串联）；null / false / undefined 自动忽略；
 *   // reduced motion 时静态渲染，内容默认可见。
 *
 *   <SpringPop active={done} className="inline-flex">
 *     <Button>落定</Button>
 *   </SpringPop>
 *   // active 变化时在 0.92 ↔ 1 之间缩放回弹（clamp，不回弹过冲），不改变布局。
 *
 *   <SpringProgress value={pct} className="h-1.5" style={{ maxWidth: 240 }} />
 *   // 轨道 + 填充；填充用 scaleX 从左侧生长，挂载时从 0 长到 value，值变化补间。
 *
 * data-slot：spring-stagger / spring-stagger-item / spring-pop /
 *            spring-progress / spring-progress-fill。
 */
import { cn } from '@/lib/cn';
import {
  ENTER_DISTANCE,
  POP_REST_SCALE,
  SPRING_CONFIG,
  STAGGER_STEP_MS,
} from '@/theme/motion';
import {
  animated,
  useReducedMotion,
  useSpring,
  useSprings,
} from '@react-spring/web';
import type { CSSProperties, ReactNode } from 'react';
import { isValidElement } from 'react';

const PROGRESS_TRACK =
  'relative h-1.5 w-full overflow-hidden rounded-full bg-muted';
const PROGRESS_FILL = 'h-full w-full rounded-full bg-primary';

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(100, Math.max(0, value));
}

export interface SpringStaggerProps {
  readonly children: ReactNode;
  readonly className?: string;
  /** 相邻子块之间的入场步进毫秒数，默认 32 */
  readonly delay?: number;
  /** 入场起始纵向位移（px），默认 6 */
  readonly y?: number;
}

function flattenChildren(node: ReactNode): ReactNode[] {
  if (node == null || typeof node === 'boolean') {
    return [];
  }
  if (Array.isArray(node)) {
    return node.flatMap(flattenChildren);
  }
  return [node];
}

export function SpringStagger({
  children,
  className,
  delay = STAGGER_STEP_MS,
  y = ENTER_DISTANCE,
}: SpringStaggerProps): ReactNode {
  const reduced = useReducedMotion();
  const items = flattenChildren(children).map((child, index) => ({
    id:
      isValidElement(child) && child.key != null
        ? String(child.key)
        : `spring-stagger-${index}`,
    child,
  }));
  // useTrail 会把 i>0 的项链到前一项的 springs 上（串行），改用 useSprings 让各项独立并行、仅错开 delay。
  const [springs] = useSprings(items.length, (i) => ({
    from: { opacity: 0, y },
    to: { opacity: 1, y: 0 },
    delay: i * delay,
    config: SPRING_CONFIG.enter,
    immediate: reduced === true,
  }));

  if (reduced) {
    return (
      <div className={className} data-slot="spring-stagger">
        {items.map((item) => (
          <div key={item.id} data-slot="spring-stagger-item">
            {item.child}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={className} data-slot="spring-stagger">
      {items.map((item, i) => (
        <animated.div
          key={item.id}
          data-slot="spring-stagger-item"
          style={springs[i]}
        >
          {item.child}
        </animated.div>
      ))}
    </div>
  );
}

export interface SpringPopProps {
  readonly children: ReactNode;
  readonly active: boolean;
  readonly className?: string;
}

export function SpringPop({
  children,
  active,
  className,
}: SpringPopProps): ReactNode {
  const reduced = useReducedMotion();
  const scale = active ? 1 : POP_REST_SCALE;
  const spring = useSpring({
    from: { scale: POP_REST_SCALE },
    scale,
    config: SPRING_CONFIG.pop,
    immediate: reduced === true,
  });

  if (reduced) {
    return (
      <div
        className={className}
        data-slot="spring-pop"
        style={{ transform: `scale(${scale})` }}
      >
        {children}
      </div>
    );
  }

  return (
    <animated.div className={className} data-slot="spring-pop" style={spring}>
      {children}
    </animated.div>
  );
}

export interface SpringProgressProps {
  /** 0–100 的百分比，越界值会被钳制，非法数值按 0 处理 */
  readonly value: number;
  readonly className?: string;
  readonly style?: CSSProperties;
}

export function SpringProgress({
  value,
  className,
  style,
}: SpringProgressProps): ReactNode {
  const reduced = useReducedMotion();
  const scaleX = clampPercent(value) / 100;
  const spring = useSpring({
    from: { scaleX: 0 },
    scaleX,
    config: SPRING_CONFIG.progress,
    immediate: reduced === true,
  });

  return (
    <div
      className={cn(PROGRESS_TRACK, className)}
      style={style}
      data-slot="spring-progress"
    >
      {reduced ? (
        <div
          data-slot="spring-progress-fill"
          className={PROGRESS_FILL}
          style={{ transformOrigin: 'left', transform: `scaleX(${scaleX})` }}
        />
      ) : (
        <animated.div
          data-slot="spring-progress-fill"
          className={PROGRESS_FILL}
          style={{ transformOrigin: 'left', ...spring }}
        />
      )}
    </div>
  );
}
