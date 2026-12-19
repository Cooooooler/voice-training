import { cn } from '@/lib/cn';
import {
  mulberry32,
  roughCheckmark,
  roughEllipse,
  roughLine,
  roughRoundedRect,
  scribbleFill,
  variants,
  type RoughOptions,
} from 'drawably';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

/** 手绘笔触形状：矩形轮廓、横线、椭圆、对勾与排线填充 */
export type SketchShape = 'rect' | 'line' | 'ellipse' | 'check' | 'scribble';

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash = Math.imul(hash ^ (input.codePointAt(i) as number), 16777619);
  }
  return ((hash >>> 0) % 100003) + 1;
}

/** 对勾路径：复选标记直接内联在按钮里，随 currentColor 走主题 */

/** 图表内嵌 SVG 的手绘路径参数（固定 seed，避免实时更新时逐帧抖动） */
export interface SketchPathOptions {
  readonly seed?: number;
  readonly roughness?: number;
}

export interface SketchPoint {
  readonly x: number;
  readonly y: number;
}

const CHART_SKETCH_SEED = 20260105;
const CHART_SKETCH_ROUGHNESS = 1.4;

function chartPen(options: SketchPathOptions): {
  seed: number;
  roughness: number;
} {
  return {
    seed: options.seed ?? CHART_SKETCH_SEED,
    roughness: options.roughness ?? CHART_SKETCH_ROUGHNESS,
  };
}

/** 图表内嵌 SVG 用：圆角矩形手绘路径（闭合，可直接作 <path d> 填色/描边） */
export function sketchRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 10,
  options: SketchPathOptions = {},
): string {
  if (width <= 0 || height <= 0) return '';
  return roughRoundedRect(x, y, width, height, radius, chartPen(options));
}

/** 图表内嵌 SVG 用：直线手绘路径 */
export function sketchLinePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options: SketchPathOptions = {},
): string {
  return roughLine(x1, y1, x2, y2, chartPen(options));
}

/** 图表内嵌 SVG 用：椭圆手绘路径 */
export function sketchEllipsePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  options: SketchPathOptions = {},
): string {
  return roughEllipse(
    cx,
    cy,
    Math.max(1, rx),
    Math.max(1, ry),
    chartPen(options),
  );
}

/** 图表内嵌 SVG 用：排线填充手绘路径（用 stroke 上色，不要 fill） */
export function sketchScribblePath(
  x: number,
  y: number,
  width: number,
  height: number,
  options: SketchPathOptions = {},
): string {
  if (width <= 0 || height <= 0) return '';
  return scribbleFill(x, y, width, height, chartPen(options));
}

function smoothCurve(points: readonly SketchPoint[]): string {
  if (points.length < 2) return '';
  const first = points[0];
  const last = points.at(-1);
  if (!last) return '';
  let d = 'M ' + first.x.toFixed(1) + ' ' + first.y.toFixed(1);
  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i];
    const next = points[i + 1];
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    d +=
      ' Q ' +
      current.x.toFixed(1) +
      ' ' +
      current.y.toFixed(1) +
      ' ' +
      midX.toFixed(1) +
      ' ' +
      midY.toFixed(1);
  }
  return d + ' L ' + last.x.toFixed(1) + ' ' + last.y.toFixed(1);
}

function jitterPoints(
  points: readonly SketchPoint[],
  rand: () => number,
  amplitude: number,
): SketchPoint[] {
  return points.map((point) => ({
    x: point.x + (rand() * 2 - 1) * amplitude,
    y: point.y + (rand() * 2 - 1) * amplitude,
  }));
}

/** 图表内嵌 SVG 用：手绘平滑曲线（两遍轻微抖动描边，路径点数固定） */
export function sketchCurvePath(
  points: readonly SketchPoint[],
  options: SketchPathOptions = {},
): string {
  if (points.length < 2) return '';
  const { seed, roughness } = chartPen(options);
  const rand = mulberry32(seed);
  const stroke = (): string =>
    smoothCurve(jitterPoints(points, rand, roughness));
  return stroke() + stroke();
}

export function sketchCheckPath(
  width: number,
  height: number,
  seed = 7,
): string {
  return roughCheckmark(0.5, 0.5, width - 1, height - 1, {
    seed,
    roughness: 0.7,
  });
}

export interface SketchLayerProps {
  /** 形状，默认矩形 */
  readonly shape?: SketchShape;
  /** 矩形圆角（px） */
  readonly radius?: number;
  /** 固定种子；不传则按 useId 派生，挂载后线条稳定不逐帧抖动 */
  readonly seed?: number;
  readonly roughness?: number;
  /** 距宿主边缘的内缩（px） */
  readonly inset?: number;
  /** 是否叠一层淡色水洗填充（配合 data-state 选中态） */
  readonly wash?: boolean;
  /** shape='line' 时线在高度上的位置：0 顶 / 0.5 中 / 1 底，默认 0.5 */
  readonly at?: number;
  /** shape='line' 时画竖线（位于宽度 at 处） */
  readonly vertical?: boolean;
  /** 悬停/按压时重新速写（遵循 prefers-reduced-motion） */
  readonly interactive?: boolean;
  readonly className?: string;
}

const FALLBACK = { width: 120, height: 36 };

/**
 * 手绘层：绝对铺满宿主（宿主需带 vt-sketch-host），z-index:-1 落在宿主底色之上、文字之下。
 * 静态线条用固定 seed，不循环抖动；只有 interactive 控件在指针悬停/按下时换一笔。
 */
export function SketchLayer({
  shape = 'rect',
  radius = 10,
  seed,
  roughness = 1,
  inset = 1.25,
  wash = false,
  at = 0.5,
  vertical = false,
  interactive = false,
  className,
}: SketchLayerProps): ReactNode {
  const svgRef = useRef<SVGSVGElement>(null);
  const autoId = useId();
  const autoSeed = useMemo(() => hashSeed(autoId), [autoId]);
  const baseSeed = seed ?? autoSeed;
  const [nonce, setNonce] = useState(0);
  const [size, setSize] = useState(FALLBACK);

  useEffect(() => {
    const host = svgRef.current?.parentElement;
    if (!host) return;
    const measure = (): void => {
      const rect = host.getBoundingClientRect();
      const width = rect.width || host.offsetWidth || FALLBACK.width;
      const height = rect.height || host.offsetHeight || FALLBACK.height;
      setSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    };
    measure();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(host);
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const resketch = (): void => setNonce((n) => n + 1);
    if (interactive && !reduced) {
      host.addEventListener('pointerenter', resketch);
      host.addEventListener('pointerdown', resketch);
    }
    return () => {
      observer?.disconnect();
      host.removeEventListener('pointerenter', resketch);
      host.removeEventListener('pointerdown', resketch);
    };
  }, [interactive]);

  const { width, height } = size;
  const d = useMemo(() => {
    const opts: RoughOptions = {
      seed: baseSeed + nonce,
      roughness: shape === 'check' ? roughness * 0.7 : roughness,
    };
    const draw = (): string => {
      switch (shape) {
        case 'line': {
          if (vertical) {
            const x = Math.max(inset, Math.min(width - inset, width * at));
            return roughLine(x, inset, x, height - inset, opts);
          }
          const y = Math.max(inset, Math.min(height - inset, height * at));
          return roughLine(inset, y, width - inset, y, opts);
        }
        case 'ellipse':
          return roughEllipse(
            width / 2,
            height / 2,
            Math.max(1, width / 2 - inset),
            Math.max(1, height / 2 - inset),
            opts,
          );
        case 'check':
          return roughCheckmark(
            inset,
            inset,
            Math.max(1, width - inset * 2),
            Math.max(1, height - inset * 2),
            opts,
          );
        case 'scribble':
          return scribbleFill(
            inset,
            inset,
            Math.max(1, width - inset * 2),
            Math.max(1, height - inset * 2),
            opts,
          );
        default:
          return roughRoundedRect(
            inset,
            inset,
            Math.max(1, width - inset * 2),
            Math.max(1, height - inset * 2),
            radius,
            opts,
          );
      }
    };
    return variants(draw, { ...opts, boil: 0 }, 1)[0];
  }, [
    shape,
    width,
    height,
    radius,
    inset,
    at,
    vertical,
    baseSeed,
    nonce,
    roughness,
  ]);

  return (
    <svg
      ref={svgRef}
      aria-hidden="true"
      focusable="false"
      className={cn('vt-sketch-svg', className)}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      {wash ? <path className="vt-sketch-wash" d={d} /> : null}
      <path className="vt-sketch-stroke" d={d} />
    </svg>
  );
}

/**
 * 把调用方传入的宽度工具类（w-[140px] / w-24 / w-full…）从输入控件挪到外层宿主，
 * 内层控件保持 w-full，这样手绘边框与输入框始终同宽。
 */
export function splitWidthClass(className: string): {
  host: string;
  field: string;
} {
  const width =
    /(?:^|\s)((?:min-|max-)?w-(?:\[[^\]]+\]|[0-9.]+|full|auto))/.exec(
      className,
    );
  if (!width) return { host: '', field: className };
  const token = width[1];
  const rest = className.replace(token, '').replace(/\s+/g, ' ').trim();
  return { host: token, field: rest };
}
