import { SketchLayer } from '@/components/ui/sketch';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

export interface ChartTooltipRow {
  readonly label: string;
  readonly value: string;
}

/** 绘图区相对图表容器的内边距（px），与各图 G2 spec 的 padding 保持一致 */
export interface ChartPlotInsets {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface ChartHover {
  /** 指针相对图表容器的位置（px） */
  readonly x: number;
  readonly y: number;
  /** 指针在绘图区横轴上的 0–1 位置 */
  readonly ratioX: number;
}

export interface ChartHoverBinding {
  readonly hostRef: RefObject<HTMLDivElement | null>;
  readonly hover: ChartHover | null;
  readonly onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly onPointerLeave: () => void;
  readonly onPointerCancel: () => void;
  readonly onMouseLeave: () => void;
}

/**
 * 实时图表的悬停跟踪：只在绘图区内输出局部坐标与横轴比例，
 * 供各面板按 ratioX 找最近的采样点并渲染手绘 tooltip。
 */
export function useChartHover(insets: ChartPlotInsets): ChartHoverBinding {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<ChartHover | null>(null);
  useEffect(() => {
    const hide = (): void => setHover(null);
    window.addEventListener('blur', hide);
    return () => window.removeEventListener('blur', hide);
  }, []);
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const host = hostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const plotWidth = rect.width - insets.left - insets.right;
    const plotHeight = rect.height - insets.top - insets.bottom;
    if (plotWidth < 1 || plotHeight < 1) return;
    const plotX = x - insets.left;
    const plotY = y - insets.top;
    if (plotX < 0 || plotX > plotWidth || plotY < 0 || plotY > plotHeight) {
      setHover(null);
      return;
    }
    setHover({ x, y, ratioX: plotX / plotWidth });
  };
  const hide = (): void => setHover(null);
  return {
    hostRef,
    hover,
    onPointerMove,
    onPointerLeave: hide,
    onPointerCancel: hide,
    onMouseLeave: hide,
  };
}

/** 手绘风格 tooltip：与 RadarScores 共用 vt-sketch-tooltip / SketchLayer 样式。 */
export function ChartTooltip({
  x,
  y,
  title,
  rows,
}: Readonly<{
  x: number;
  y: number;
  title: string;
  rows: readonly ChartTooltipRow[];
}>): ReactNode {
  return (
    <div
      role="tooltip"
      data-slot="chart-tooltip"
      className="vt-sketch-host vt-sketch-ink-border vt-sketch-tooltip pointer-events-none absolute z-10 min-w-[104px] rounded-lg px-2.5 py-1.5 text-[calc(12px*var(--vt-font-scale,1))] whitespace-nowrap text-popover-foreground"
      style={{
        left: x,
        top: y,
        transform:
          y < 64
            ? 'translate(-50%, 12px)'
            : 'translate(-50%, calc(-100% - 12px))',
      }}
    >
      <SketchLayer shape="rect" radius={8} roughness={1} inset={1.5} wash />
      <div className="mb-0.5 font-medium">{title}</div>
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex items-center justify-between gap-3"
        >
          <span className="text-muted-foreground">{row.label}</span>
          <span className="vt-num">{row.value}</span>
        </div>
      ))}
    </div>
  );
}
