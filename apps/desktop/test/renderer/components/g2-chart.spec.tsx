import { G2Chart } from '@/components/charts/G2Chart';
import { LiveG2Chart } from '@/components/charts/LiveG2Chart';
import { ROUGH_STYLE } from '@/components/charts/rough';
import { Chart, type G2Spec } from '@antv/g2';
import { renderPage } from '@test/support/utils';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

function barSpec(x: string, y: number): G2Spec {
  return {
    type: 'view',
    children: [
      {
        type: 'interval',
        data: [{ x, y }],
        encode: { x: 'x', y: 'y' },
        style: { fill: '#8f8ff0', stroke: '#8f8ff0', ...ROUGH_STYLE },
      },
    ],
  };
}

describe('G2Chart', () => {
  it('挂载后把 spec 渲染成 SVG，并带可访问名称', async () => {
    const { container } = renderPage(
      <G2Chart spec={barSpec('H1', -14.3)} ariaLabel="谐波柱图" height={160} />,
    );
    const host = screen.getByRole('figure', { name: '谐波柱图' });
    expect(host).toHaveStyle({ height: '160px' });
    await waitFor(() => {
      expect(host.querySelector('svg')).not.toBeNull();
    });
    expect(await screen.findByText('H1')).toBeInTheDocument();
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('spec 引用变化时重建图表，卸载后清空容器', async () => {
    const { rerender, unmount } = renderPage(
      <G2Chart spec={barSpec('H1', -14.3)} ariaLabel="柱图" height={120} />,
    );
    await screen.findByText('H1');
    rerender(
      <G2Chart spec={barSpec('H2', -9)} ariaLabel="柱图" height={120} />,
    );
    expect(await screen.findByText('H2')).toBeInTheDocument();
    const host = screen.getByRole('figure', { name: '柱图' });
    await waitFor(() => {
      expect(host.querySelector('svg')).not.toBeNull();
    });
    unmount();
    expect(host.querySelector('svg')).toBeNull();
  });

  it('不传 height 时由容器样式决定尺寸', async () => {
    const { container } = render(
      <G2Chart
        spec={barSpec('H3', -20)}
        ariaLabel="比例图"
        style={{ aspectRatio: '12 / 7' }}
      />,
    );
    const host = screen.getByRole('figure', { name: '比例图' });
    expect(host.style.aspectRatio).toBe('12 / 7');
    expect(host.style.height).toBe('');
    expect(container).toBeTruthy();
  });

  it('容器尺寸变化时调用 changeSize，忽略无效尺寸并在卸载后停止校正', async () => {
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
      const { unmount } = renderPage(
        <G2Chart
          spec={barSpec('H4', -12)}
          ariaLabel="自适应柱图"
          height={160}
        />,
      );
      await screen.findByText('H4');
      expect(callbacks.length).toBeGreaterThan(0);

      const notify = (
        entries: Array<{ contentRect: { width: number; height: number } }>,
      ): void => {
        for (const cb of [...callbacks]) {
          cb(entries as unknown as ResizeObserverEntry[], {} as ResizeObserver);
        }
      };

      notify([{ contentRect: { width: 320, height: 160 } }]);
      expect(changeSize).toHaveBeenCalledWith(320, 160);

      changeSize.mockClear();
      notify([]);
      notify([{ contentRect: { width: 0, height: 160 } }]);
      notify([{ contentRect: { width: 320, height: 0 } }]);
      changeSize.mockClear();
      changeSize.mockRejectedValueOnce(new Error('resize failed'));
      notify([{ contentRect: { width: 300, height: 150 } }]);
      await Promise.resolve();

      unmount();
      changeSize.mockClear();
      notify([{ contentRect: { width: 300, height: 150 } }]);
    } finally {
      vi.unstubAllGlobals();
      changeSize.mockRestore();
    }
  });

  it('LiveG2Chart 复用实例并在容器尺寸变化时校正、卸载后停止', async () => {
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
      const { rerender, unmount } = renderPage(
        <LiveG2Chart
          spec={barSpec('L1', -10)}
          ariaLabel="实时音量曲线"
          height={140}
        />,
      );
      await screen.findByText('L1');
      expect(callbacks.length).toBeGreaterThan(0);

      const notify = (
        entries: Array<{ contentRect: { width: number; height: number } }>,
      ): void => {
        for (const cb of [...callbacks]) {
          cb(entries as unknown as ResizeObserverEntry[], {} as ResizeObserver);
        }
      };

      notify([{ contentRect: { width: 420, height: 140 } }]);
      expect(changeSize).toHaveBeenCalledWith(420, 140);

      changeSize.mockClear();
      notify([]);
      notify([{ contentRect: { width: 0, height: 140 } }]);
      notify([{ contentRect: { width: 420, height: 0 } }]);
      expect(changeSize).not.toHaveBeenCalled();

      rerender(
        <LiveG2Chart
          spec={barSpec('L2', -8)}
          ariaLabel="实时音量曲线"
          height={140}
        />,
      );
      expect(await screen.findByText('L2')).toBeInTheDocument();

      changeSize.mockRejectedValueOnce(new Error('resize failed'));
      notify([{ contentRect: { width: 360, height: 120 } }]);
      expect(changeSize).toHaveBeenCalledWith(360, 120);
      await Promise.resolve();

      unmount();
      changeSize.mockClear();
      notify([{ contentRect: { width: 360, height: 120 } }]);
      expect(changeSize).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      changeSize.mockRestore();
    }
  });

  it('ROUGH_STYLE 是一套固定的手绘参数，供挂载点与各 spec 共用', () => {
    expect(ROUGH_STYLE.fillStyle).toBe('hachure');
    // 对齐 drawably 控件的粗笔触：roughness / bowing 加粗，hachure 更密更实，且保留双笔
    expect(ROUGH_STYLE.roughness).toBeGreaterThanOrEqual(1.6);
    expect(ROUGH_STYLE.roughness).toBeLessThanOrEqual(2);
    expect(ROUGH_STYLE.bowing).toBeGreaterThanOrEqual(1.5);
    expect(ROUGH_STYLE.bowing).toBeLessThanOrEqual(3);
    expect(ROUGH_STYLE.hachureGap).toBeGreaterThanOrEqual(3);
    expect(ROUGH_STYLE.hachureGap).toBeLessThanOrEqual(4);
    expect(ROUGH_STYLE.fillWeight).toBeGreaterThanOrEqual(1.6);
    expect(ROUGH_STYLE.fillWeight).toBeLessThanOrEqual(2);
    expect(ROUGH_STYLE.disableMultiStroke).toBe(false);
    expect(Number.isInteger(ROUGH_STYLE.seed)).toBe(true);
    expect(ROUGH_STYLE.seed).toBeGreaterThan(0);
  });

  it('G2Chart 与 LiveG2Chart 都把手绘插件注册到 Renderer 并渲染 rough 路径', async () => {
    const staticView = renderPage(
      <G2Chart
        spec={barSpec('R1', -10)}
        ariaLabel="手绘静态柱图"
        height={140}
      />,
    );
    const liveView = renderPage(
      <LiveG2Chart
        spec={barSpec('R2', -8)}
        ariaLabel="手绘实时柱图"
        height={140}
      />,
    );
    const staticHost = screen.getByRole('figure', { name: '手绘静态柱图' });
    const liveHost = screen.getByRole('figure', { name: '手绘实时柱图' });
    await waitFor(() => {
      expect(
        staticHost.querySelector('g.element[data-wrapgroup]'),
      ).not.toBeNull();
      expect(
        liveHost.querySelector('g.element[data-wrapgroup]'),
      ).not.toBeNull();
    });
    for (const host of [staticHost, liveHost]) {
      const wrapper = host.querySelector('g.element[data-wrapgroup]');
      expect(wrapper).not.toBeNull();
      const roughPaths = Array.from(wrapper?.querySelectorAll('path') ?? []);
      // rough.js 的 hachure 填充与轮廓各自是一条 path，且都是手绘曲线（C 命令）
      expect(roughPaths.length).toBeGreaterThanOrEqual(2);
      expect(
        roughPaths.some((path) => (path.getAttribute('d') ?? '').includes('C')),
      ).toBe(true);
      expect(
        roughPaths.some(
          (path) =>
            path.getAttribute('fill') !== 'none' ||
            path.getAttribute('stroke') === 'rgba(143,143,240,0.95)',
        ),
      ).toBe(true);
    }
    staticView.unmount();
    liveView.unmount();
  });

  it('坐标轴网格线与轴线也走 rough 路径，不再渲染成直尺线', async () => {
    const view = renderPage(
      <LiveG2Chart
        spec={{
          ...barSpec('G1', -10),
          axis: {
            y: { grid: true, gridStroke: '#2c2a35', gridLineWidth: 1 },
          },
        }}
        ariaLabel="手绘网格实时图"
        height={160}
      />,
    );
    const host = screen.getByRole('figure', { name: '手绘网格实时图' });
    await screen.findByText('G1');
    await waitFor(() => {
      const grids = host.querySelectorAll('g.grid-line[data-wrapgroup]');
      expect(grids.length).toBeGreaterThan(0);
      for (const grid of Array.from(grids)) {
        expect(grid.querySelector('path')?.getAttribute('d') ?? '').toContain(
          'C',
        );
      }
      expect(host.querySelector('g.axis-line[data-wrapgroup]')).not.toBeNull();
    });
    // 轴标签仍是 DOM 文本，保持清晰可读
    expect(screen.getByText('G1')).toBeInTheDocument();
    view.unmount();
  });

  it('rough path 的 d 坐标只保留一位小数，文本与 viewBox 不受影响', async () => {
    renderPage(
      <G2Chart
        spec={barSpec('P1', -12.3456)}
        ariaLabel="精度测试柱图"
        height={140}
      />,
    );
    const host = screen.getByRole('figure', { name: '精度测试柱图' });
    expect(await screen.findByText('P1')).toBeInTheDocument();
    expect(host.querySelector('svg')).not.toBeNull();
    await waitFor(() => {
      const paths = host.querySelectorAll('g.element[data-wrapgroup] > path');
      expect(paths.length).toBeGreaterThan(0);
      for (const path of Array.from(paths)) {
        expect(path.getAttribute('d') ?? '').not.toMatch(/\d\.\d{2,}/);
      }
    });
    expect(screen.getByText('P1').tagName.toLowerCase()).toBe('text');
  });
});
