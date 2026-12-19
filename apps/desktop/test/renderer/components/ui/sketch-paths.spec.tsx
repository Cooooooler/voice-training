import {
  SketchLayer,
  sketchCurvePath,
  sketchEllipsePath,
  sketchLinePath,
  sketchRectPath,
  sketchScribblePath,
} from '@/components/ui/sketch';
import { renderPage } from '@test/support/utils';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

describe('图表手绘路径函数', () => {
  it('传入显式 seed 与 roughness 时与默认笔触不同', () => {
    const fallback = sketchRectPath(4, 4, 60, 24);
    const tuned = sketchRectPath(4, 4, 60, 24, 10, {
      seed: 777,
      roughness: 0.5,
    });
    expect(fallback.length).toBeGreaterThan(0);
    expect(tuned.length).toBeGreaterThan(0);
    expect(tuned).not.toBe(fallback);
    expect(sketchLinePath(0, 0, 40, 10, { seed: 9 })).not.toBe(
      sketchLinePath(0, 0, 40, 10),
    );
    expect(sketchEllipsePath(20, 20, 10, 6, { roughness: 2 })).not.toBe(
      sketchEllipsePath(20, 20, 10, 6),
    );
  });

  it('宽高非正时矩形与排线返回空路径，椭圆至少保留 1px 半径', () => {
    expect(sketchRectPath(0, 0, 0, 10)).toBe('');
    expect(sketchRectPath(0, 0, 10, -1)).toBe('');
    expect(sketchScribblePath(0, 0, -5, 10)).toBe('');
    expect(sketchScribblePath(0, 0, 10, 0)).toBe('');
    expect(sketchScribblePath(0, 0, 30, 12).length).toBeGreaterThan(0);
    expect(sketchEllipsePath(5, 5, 0, 0).length).toBeGreaterThan(0);
  });

  it('曲线至少需要两个有效点，缺失终点时不抛出且返回空串', () => {
    expect(sketchCurvePath([])).toBe('');
    expect(sketchCurvePath([{ x: 1, y: 1 }])).toBe('');
    const sparse: { x: number; y: number }[] = [{ x: 1, y: 1 }];
    sparse.length = 2;
    expect(sketchCurvePath(sparse)).toBe('');
    const curve = sketchCurvePath(
      [
        { x: 0, y: 10 },
        { x: 10, y: 0 },
        { x: 20, y: 10 },
      ],
      { seed: 3, roughness: 0.4 },
    );
    expect(curve.length).toBeGreaterThan(0);
    expect(curve).not.toBe(
      sketchCurvePath(
        [
          { x: 0, y: 10 },
          { x: 10, y: 0 },
          { x: 20, y: 10 },
        ],
        { seed: 3 },
      ),
    );
  });
});

describe('SketchLayer 环境降级', () => {
  it('ResizeObserver 缺失时仍以宿主或兜底尺寸绘制', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    renderPage(
      <div className="vt-sketch-host" data-testid="host">
        <SketchLayer seed={11} wash />
      </div>,
    );
    const svg = screen.getByTestId('host').querySelector('svg.vt-sketch-svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 120 36');
    expect(svg?.querySelector('.vt-sketch-stroke')?.getAttribute('d')).toBe(
      svg?.querySelector('.vt-sketch-wash')?.getAttribute('d'),
    );
  });
});
