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
  roundSvgPathData,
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
  it('把 path 坐标四舍五入到一位小数，保留命令与分隔符', () => {
    expect(
      roundSvgPathData(
        'M12.3456 7.891 C1.234 5.678, 9.012 3.456, 7.89 1.23 L-2.36 0.04 Z',
      ),
    ).toBe('M12.3 7.9 C1.2 5.7, 9 3.5, 7.9 1.2 L-2.4 0 Z');
  });

  it('科学计数法按整体数字解析，不破坏命令', () => {
    expect(roundSvgPathData('M1.234e-7 2.5E+1 L-3.45e0 6.66e-1 Z')).toBe(
      'M0 25 L-3.5 0.7 Z',
    );
  });

  it('只改 data-wrapgroup 内的 rough path，不碰文本与普通节点', () => {
    let roughD = 'M1.234 5.678 C2.345 6.789, 7.891 8.912, 3.456 4.567';
    const roughPath = {
      nodeName: 'path',
      getAttribute: (name: string) => (name === 'd' ? roughD : null),
      setAttribute: (name: string, value: string) => {
        if (name === 'd') roughD = value;
      },
    };
    let textD = 'M1.234 5.678';
    const textNode = {
      nodeName: 'text',
      getAttribute: (name: string) => (name === 'd' ? textD : null),
      setAttribute: (name: string, value: string) => {
        if (name === 'd') textD = value;
      },
    };
    let plainD = 'M1.234 5.678';
    const plainPath = {
      nodeName: 'path',
      getAttribute: (name: string) => (name === 'd' ? plainD : null),
      setAttribute: (name: string, value: string) => {
        if (name === 'd') plainD = value;
      },
    };
    const roughRoot = {
      getAttribute: (name: string) => (name === 'data-wrapgroup' ? '1' : null),
      children: [roughPath, textNode],
    };
    const plainRoot = {
      getAttribute: () => null,
      children: [plainPath],
    };
    const rough = fakeNode({
      elementSVG: { $el: roughRoot },
    } as unknown as NodeInit);
    const plain = fakeNode({
      elementSVG: { $el: plainRoot },
    } as unknown as NodeInit);
    const root = fakeNode({ children: [rough, plain] } as unknown as NodeInit);
    enableRoughStyles(fakeChart({ document: { documentElement: root } }));
    expect(roughD).toBe('M1.2 5.7 C2.3 6.8, 7.9 8.9, 3.5 4.6');
    expect(textD).toBe('M1.234 5.678');
    expect(plainD).toBe('M1.234 5.678');
  });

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

  it('跳过无子节点、非 path 与缺少 d 的 rough 节点，并保留非有限数字', () => {
    expect(roundSvgPathData('M1e999 2.345 Z')).toBe('M1e999 2.3 Z');
    let mixedD = 'M1.234 2.345';
    const noChildren = {
      getAttribute: (name: string) => (name === 'data-wrapgroup' ? '1' : null),
    };
    const mixedPath = {
      nodeName: 'path',
      getAttribute: (name: string) => (name === 'd' ? mixedD : null),
      setAttribute: (name: string, value: string) => {
        if (name === 'd') mixedD = value;
      },
    };
    const missingD = {
      nodeName: 'path',
      getAttribute: () => null,
      setAttribute: () => undefined,
    };
    const mixedRoot = {
      getAttribute: (name: string) => (name === 'data-wrapgroup' ? '1' : null),
      children: [{}, missingD, mixedPath],
    };
    const root = fakeNode({
      children: [
        fakeNode({ elementSVG: { $el: noChildren } } as unknown as NodeInit),
        fakeNode({ elementSVG: { $el: mixedRoot } } as unknown as NodeInit),
      ],
    } as unknown as NodeInit);
    enableRoughStyles(fakeChart({ document: { documentElement: root } }));
    expect(mixedD).toBe('M1.2 2.3');
  });

  it('无 rAF 时安全返回；重复调度取消旧帧；回调时根节点缺失安全返回', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    expect(() =>
      enableRoughStyles(
        fakeChart({
          document: {
            documentElement: fakeNode({} as unknown as NodeInit),
          },
        }),
      ),
    ).not.toThrow();

    const callbacks = new Map<number, (time: number) => void>();
    let nextId = 1;
    const raf = vi.fn((cb: (time: number) => void) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    });
    const caf = vi.fn((id: number) => {
      callbacks.delete(id);
    });
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);
    const doc: { documentElement?: FakeNode } = {
      documentElement: fakeNode({} as unknown as NodeInit),
    };
    const chart = fakeChart({ document: doc });
    enableRoughStyles(chart);
    enableRoughStyles(chart);
    expect(caf).toHaveBeenCalledTimes(1);
    const pending = [...callbacks.entries()].at(-1);
    expect(pending).toBeDefined();
    doc.documentElement = undefined;
    expect(() => pending?.[1](16)).not.toThrow();
  });
});
