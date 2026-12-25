import {
  cancelRoughRounding,
  createRoughRenderer,
  enableRoughStyles,
} from '@/components/charts/rough';
import { Chart, type G2Spec } from '@antv/g2';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';

export type LiveG2ChartProps = Omit<ComponentProps<'figure'>, 'children'> & {
  /** 实时数据的 G2 v5 spec；引用变化时复用同一个 Chart 实例重渲染 */
  spec: G2Spec;
  /** 图表容器的可访问名称 */
  ariaLabel: string;
  /** 固定高度（px）；不传时由容器样式决定（例如 aspect-ratio） */
  height?: number;
};

/**
 * AntV G2 v5 的实时图表挂载点：只创建一个 Chart 实例，spec 变化时更新 options 并重渲染；
 * 静态图仍用 G2Chart。SVG 渲染保持文字可读，autoFit 跟随容器尺寸。
 */
export function LiveG2Chart({
  spec,
  ariaLabel,
  height,
  style,
  className,
  ...props
}: Readonly<LiveG2ChartProps>): ReactNode {
  const hostRef = useRef<HTMLElement | null>(null);
  const chartRef = useRef<InstanceType<typeof Chart> | null>(null);

  useEffect(() => {
    const host = hostRef.current as HTMLElement;
    const chart = new Chart({
      container: host,
      renderer: createRoughRenderer(),
      autoFit: true,
      ...(height === undefined ? {} : { height }),
    });
    chartRef.current = chart;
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
      chartRef.current = null;
      chart.destroy();
    };
  }, [height]);

  useEffect(() => {
    const chart = chartRef.current;
    if (chart === null) return;
    chart.options(spec);
    void chart.render().then(() => {
      if (chartRef.current !== chart) return;
      // 幂等：首次登记 rough 选项，之后只给新出现的轴线 / 网格线 / 刻度补 rough 参数
      enableRoughStyles(chart);
    });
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
