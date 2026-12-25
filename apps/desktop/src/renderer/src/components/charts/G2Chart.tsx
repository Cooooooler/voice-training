import {
  cancelRoughRounding,
  createRoughRenderer,
  enableRoughStyles,
} from '@/components/charts/rough';
import { Chart, type G2Spec } from '@antv/g2';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';

export type G2ChartProps = Omit<ComponentProps<'figure'>, 'children'> & {
  /** 纯函数生成的 G2 v5 spec；引用变化会重建图表，调用方用 useMemo 稳定它 */
  spec: G2Spec;
  /** 图表容器的可访问名称 */
  ariaLabel: string;
  /** 固定高度（px）；不传时由容器样式决定（例如 aspect-ratio） */
  height?: number;
};

/**
 * AntV G2 v5 的唯一 React 挂载点：SVG + rough.js 手绘渲染（文字仍是 DOM，读屏可读）+ 宽度随容器自适应。
 * 尺寸/主题/数据变化都通过传入新的 spec 重建实例。
 */
export function G2Chart({
  spec,
  ariaLabel,
  height,
  style,
  className,
  ...props
}: Readonly<G2ChartProps>): ReactNode {
  const hostRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // 组件总是渲染带 ref 的容器，effect 运行时它一定已挂载
    const host = hostRef.current as HTMLElement;
    const chart = new Chart({
      container: host,
      renderer: createRoughRenderer(),
      autoFit: true,
      ...(height === undefined ? {} : { height }),
    });
    chart.options(spec);
    void chart.render().then(() => {
      if (!disposed) enableRoughStyles(chart);
    });
    // 卡片内边距与字体加载会让容器在首帧之后变宽/变窄：图表首次 effect 可能先按未加内边距的宽度
    // 画出 canvas，内边距生效后容器变窄却不一定触发 G2 自己的 autoFit。这里跟随容器
    // ResizeObserver 再校正一次尺寸，避免图表向右溢出一条横向滚动条。
    let disposed = false;
    const fit = (width: number, chartHeight: number): void => {
      if (disposed || width < 1 || chartHeight < 1) return;
      void chart
        .changeSize(Math.round(width), Math.round(chartHeight))
        .then(() => {
          if (!disposed) enableRoughStyles(chart);
        })
        .catch(() => undefined);
    };
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) fit(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(host);
    const frame = requestAnimationFrame(() => {
      const rect = host.getBoundingClientRect();
      fit(rect.width, rect.height);
    });
    return () => {
      disposed = true;
      cancelRoughRounding(chart);
      cancelAnimationFrame(frame);
      observer.disconnect();
      chart.destroy();
    };
  }, [spec, height]);

  return (
    <figure
      {...props}
      ref={hostRef}
      aria-label={ariaLabel}
      className={className}
      style={{
        margin: 0,
        width: '100%',
        ...style,
        ...(height === undefined ? {} : { height }),
      }}
    />
  );
}
