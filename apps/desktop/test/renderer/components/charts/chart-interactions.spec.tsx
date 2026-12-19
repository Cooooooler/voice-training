import {
  ChartTooltip,
  useChartHover,
  type ChartPlotInsets,
} from '@/components/charts/ChartTooltip';
import { LiveG2Chart } from '@/components/charts/LiveG2Chart';
import RadarScores from '@/components/charts/RadarScores';
import {
  enableRoughStyles,
  ROUGH_AXIS_STYLE,
  ROUGH_STYLE,
  ROUGH_STYLE_KEYS,
} from '@/components/charts/rough';
import { Chart, type G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

const INSETS: ChartPlotInsets = { left: 8, right: 8, top: 8, bottom: 8 };

function domRect(width: number, height: number): DOMRect {
  return {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect;
}

function HoverProbe({
  insets,
  attach = true,
}: Readonly<{ insets: ChartPlotInsets; attach?: boolean }>): ReactNode {
  const { hostRef, hover, onPointerMove } = useChartHover(insets);
  return (
    <div>
      <div
        data-testid="host"
        ref={attach ? hostRef : undefined}
        onPointerMove={onPointerMove}
      />
      <span data-testid="hover">
        {hover ? `${hover.x},${hover.y},${hover.ratioX}` : 'none'}
      </span>
    </div>
  );
}

function barSpec(text: string): G2Spec {
  return {
    type: 'view',
    children: [
      {
        type: 'interval',
        data: [{ x: text, y: -10 }],
        encode: { x: 'x', y: 'y' },
        style: { fill: '#8f8ff0', stroke: '#8f8ff0', ...ROUGH_STYLE },
      },
    ],
  };
}

describe('ChartTooltip 与 useChartHover', () => {
  it('宿主缺失、容器或绘图区过小时忽略移动，离开绘图区与失焦清空悬停', () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(domRect(0, 0));
    try {
      const { rerender } = renderPage(
        <HoverProbe insets={INSETS} attach={false} />,
      );
      const current = (): HTMLElement => screen.getByTestId('host');
      const read = (): string => screen.getByTestId('hover').textContent ?? '';
      const move = (x: number, y: number): void => {
        fireEvent.pointerMove(current(), { clientX: x, clientY: y });
      };
      move(40, 40);
      expect(read()).toBe('none');
      rerender(<HoverProbe insets={INSETS} />);
      move(40, 40);
      expect(read()).toBe('none');
      spy.mockReturnValue(domRect(100, 100));
      rerender(
        <HoverProbe insets={{ left: 60, right: 60, top: 0, bottom: 0 }} />,
      );
      move(40, 40);
      expect(read()).toBe('none');
      rerender(<HoverProbe insets={INSETS} />);
      move(50, 30);
      expect(read()).toBe('50,30,0.5');
      move(2, 2);
      expect(read()).toBe('none');
      move(50, 30);
      expect(read()).toBe('50,30,0.5');
      fireEvent.blur(window);
      expect(read()).toBe('none');
    } finally {
      spy.mockRestore();
    }
  });

  it('ChartTooltip 在顶部向下展开，其余位置向上展开并列出数据行', () => {
    renderPage(
      <>
        <ChartTooltip
          x={20}
          y={12}
          title="低处"
          rows={[{ label: '音高', value: '220 Hz' }]}
        />
        <ChartTooltip
          x={20}
          y={120}
          title="高处"
          rows={[{ label: '音量', value: '-12 dB' }]}
        />
      </>,
    );
    const [top, below] = screen.getAllByRole('tooltip');
    expect(top.style.transform).toBe('translate(-50%, 12px)');
    expect(below.style.transform).toContain('calc(-100% - 12px)');
    expect(top).toHaveTextContent('音高220 Hz');
    expect(below).toHaveTextContent('音量-12 dB');
    expect(top).toHaveClass('whitespace-nowrap');
    expect(below).toHaveClass('whitespace-nowrap');
  });
});

describe('RadarScores tooltip 不换行', () => {
  it('悬停右边缘维度的 tooltip 带 whitespace-nowrap，标签不拆行', async () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(domRect(320, 260));
    try {
      renderPage(
        <RadarScores
          scores={{ size: 70, pitch: 60, melody: 45, artic: 55, comfort: 65 }}
          prev={null}
          mode="light"
        />,
      );
      const figure = screen.getByRole('figure');
      await screen.findByText('共鸣/音色');
      fireEvent.pointerMove(figure, { clientX: 310, clientY: 130 });
      const tip = screen.getByRole('tooltip');
      expect(tip).toHaveClass('whitespace-nowrap');
      expect(tip).toHaveTextContent('音高');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('LiveG2Chart 尺寸校正', () => {
  it('容器尺寸有效时校正尺寸并在仍挂载时继续应用手绘样式', async () => {
    const callbacks: ResizeObserverCallback[] = [];
    class CapturingResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', CapturingResizeObserver);
    let proto = Chart.prototype as object | null;
    while (
      proto &&
      !Object.prototype.hasOwnProperty.call(proto, 'changeSize')
    ) {
      proto = Object.getPrototypeOf(proto) as object | null;
    }
    const changeSize = vi
      .spyOn(
        proto as { changeSize: (w: number, h: number) => Promise<unknown> },
        'changeSize',
      )
      .mockResolvedValue(undefined);
    try {
      const view = renderPage(
        <LiveG2Chart
          spec={barSpec('L9')}
          ariaLabel="实时手绘图"
          height={160}
        />,
      );
      const host = screen.getByRole('figure', { name: '实时手绘图' });
      await screen.findByText('L9');
      for (const cb of [...callbacks]) {
        cb(
          [
            { contentRect: { width: 300, height: 160 } },
          ] as unknown as ResizeObserverEntry[],
          {} as ResizeObserver,
        );
      }
      expect(changeSize).toHaveBeenCalledWith(300, 160);
      await waitFor(() => {
        expect(host.querySelector('svg')).not.toBeNull();
      });
      expect(host.querySelectorAll('path').length).toBeGreaterThan(0);
      view.unmount();
    } finally {
      changeSize.mockRestore();
    }
  });
});

interface FakeNode {
  constructor?: { PARSED_STYLE_LIST?: Set<string> };
  className?: string;
  attributes?: Record<string, unknown>;
  parsedStyle?: Record<string, unknown>;
  children?: FakeNode[];
  setAttribute(name: string, value: unknown, force?: boolean): void;
}
type SetCall = { name: string; value: unknown; force?: boolean };
type NodeInit = Omit<FakeNode, 'setAttribute'>;

function fakeNode(init: NodeInit): FakeNode & { sets: SetCall[] } {
  const sets: SetCall[] = [];
  return {
    ...init,
    sets,
    setAttribute(name, value, force) {
      sets.push({ name, value, force });
    },
  };
}

function fakeChart(canvas: unknown): Chart {
  return {
    getContext: () => ({ canvas }),
  } as unknown as Chart;
}

describe('enableRoughStyles', () => {
  it('缺少画布或文档根节点时安全返回', () => {
    expect(() => enableRoughStyles(fakeChart(undefined))).not.toThrow();
    expect(() => enableRoughStyles(fakeChart({ document: {} }))).not.toThrow();
  });

  it('登记 rough 选项并只给坐标轴节点补写轴笔触', () => {
    const list = new Set<string>();
    const axis = fakeNode({
      constructor: { PARSED_STYLE_LIST: list },
      className: 'grid-line',
      attributes: { roughness: 1.7 },
      parsedStyle: {},
    });
    const bare = fakeNode({} as unknown as NodeInit);
    const styled = fakeNode({
      constructor: { PARSED_STYLE_LIST: list },
      attributes: { bowing: 2 },
      parsedStyle: {},
    });
    const root = fakeNode({
      children: [axis, bare, styled],
    } as unknown as NodeInit);
    enableRoughStyles(fakeChart({ document: { documentElement: root } }));
    for (const key of ROUGH_STYLE_KEYS) {
      expect(list.has(key)).toBe(true);
    }
    expect(axis.sets).toContainEqual({
      name: 'bowing',
      value: ROUGH_AXIS_STYLE.bowing,
      force: true,
    });
    expect(styled.sets).toContainEqual({
      name: 'bowing',
      value: 2,
      force: true,
    });
    expect(bare.sets).toEqual([]);
  });
});
