import { Renderer } from '@antv/g-svg';
import { Chart, type G2Spec } from '@antv/g2';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

export interface G2ChartProps {
  /** 纯函数生成的 G2 v5 spec；引用变化会重建图表，调用方用 useMemo 稳定它 */
  spec: G2Spec;
  /** 图表容器的可访问名称 */
  ariaLabel: string;
  /** 固定高度（px）；不传时由容器样式决定（例如 aspect-ratio） */
  height?: number;
  /** 容器行内样式：只管布局与尺寸，颜色字号不在这里写 */
  style?: CSSProperties;
  className?: string;
}

/**
 * AntV G2 v5 的唯一 React 挂载点：SVG 渲染（文字仍是 DOM，读屏可读）+ 宽度随容器自适应。
 * 尺寸/主题/数据变化都通过传入新的 spec 重建实例。
 */
export function G2Chart({
  spec,
  ariaLabel,
  height,
  style,
  className,
}: Readonly<G2ChartProps>): ReactNode {
  const hostRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // 组件总是渲染带 ref 的容器，effect 运行时它一定已挂载
    const host = hostRef.current as HTMLElement;
    const chart = new Chart({
      container: host,
      renderer: new Renderer(),
      autoFit: true,
      ...(height === undefined ? {} : { height }),
    });
    chart.options(spec);
    void chart.render();
    return () => {
      chart.destroy();
    };
  }, [spec, height]);

  return (
    <figure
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
