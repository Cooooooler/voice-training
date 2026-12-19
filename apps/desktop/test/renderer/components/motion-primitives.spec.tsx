import {
  SpringPop,
  SpringProgress,
  SpringStagger,
} from '@/components/ui/SpringMotion';
import { Globals } from '@react-spring/web';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

function stubReducedMotion(matches: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function fillOf(container: HTMLElement): HTMLElement {
  const fill = container.querySelector<HTMLElement>(
    '[data-slot="spring-progress-fill"]',
  );
  if (!fill) {
    throw new Error('未找到进度条填充');
  }
  return fill;
}

afterEach(() => {
  Globals.assign({ skipAnimation: false });
  vi.unstubAllGlobals();
});

describe('SpringStagger 按序入场', () => {
  it('渲染子节点并过滤 null/false，spring 收敛到终态', async () => {
    const { container } = render(
      <SpringStagger className="flex flex-col gap-4" delay={10} y={8}>
        <span>第一块</span>
        {null}
        <span>第二块</span>
        {[false, null, <span key="嵌套">嵌套块</span>]}
        {undefined}
      </SpringStagger>,
    );
    expect(container.firstElementChild).toHaveClass('flex', 'flex-col');
    expect(screen.getByText('第一块')).toBeInTheDocument();
    expect(screen.getByText('第二块')).toBeInTheDocument();
    const items = container.querySelectorAll<HTMLElement>(
      '[data-slot="spring-stagger-item"]',
    );
    expect(items).toHaveLength(3);
    expect(screen.getByText('嵌套块')).toBeInTheDocument();
    await waitFor(
      () => {
        for (const item of items) {
          expect(item.style.opacity).toBe('1');
          expect(item.style.transform).toBe('none');
        }
      },
      { timeout: 4000 },
    );
  });

  it('条件子项插入时已有子项保持 key 与终态，不重播入场', async () => {
    const { container, rerender } = render(
      <SpringStagger delay={10}>
        <span key="first">第一块</span>
        <span key="second">第二块</span>
      </SpringStagger>,
    );
    const items = () =>
      container.querySelectorAll<HTMLElement>(
        '[data-slot="spring-stagger-item"]',
      );
    await waitFor(
      () => {
        for (const item of items()) {
          expect(item.style.opacity).toBe('1');
          expect(item.style.transform).toBe('none');
        }
      },
      { timeout: 4000 },
    );
    const secondBefore = items()[1];

    rerender(
      <SpringStagger delay={10}>
        <span key="first">第一块</span>
        <span key="alert">条件提示</span>
        <span key="second">第二块</span>
      </SpringStagger>,
    );
    const after = items();
    expect(after).toHaveLength(3);
    expect(after[2].textContent).toBe('第二块');
    expect(after[2]).toBe(secondBefore);
    expect(after[2].style.opacity).toBe('1');
    expect(after[2].style.transform).toBe('none');
  });

  it('各项错峰并行：5 项在 32*(n-1)+180ms 量级内全部落定（不串成一条链）', async () => {
    const { container } = render(
      <SpringStagger delay={32}>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i}>并行块 {i}</span>
        ))}
      </SpringStagger>,
    );
    const items = container.querySelectorAll<HTMLElement>(
      '[data-slot="spring-stagger-item"]',
    );
    expect(items).toHaveLength(5);
    await waitFor(
      () => {
        for (const item of items) {
          expect(item.style.opacity).toBe('1');
          expect(item.style.transform).toBe('none');
        }
      },
      // 旧 useTrail 串联时第 5 项约 1500ms 才落定；并行后约 308ms
      { timeout: 900 },
    );
  });

  it('无显式 key 的子项退回按索引生成 key', () => {
    stubReducedMotion(true);
    const { container } = render(
      <SpringStagger>
        <span>无 key 一</span>
        {'纯文本'}
        <span>无 key 二</span>
      </SpringStagger>,
    );
    const items = container.querySelectorAll<HTMLElement>(
      '[data-slot="spring-stagger-item"]',
    );
    expect(items).toHaveLength(3);
    expect(screen.getByText('无 key 一')).toBeInTheDocument();
    expect(screen.getByText('纯文本')).toBeInTheDocument();
    expect(screen.getByText('无 key 二')).toBeInTheDocument();
  });

  it('reduced motion 下静态渲染终态且不隐藏内容', () => {
    stubReducedMotion(true);
    const { container } = render(
      <SpringStagger className="gap-2">
        <span>静默一</span>
        {null}
        <span>静默二</span>
      </SpringStagger>,
    );
    expect(screen.getByText('静默一')).toBeInTheDocument();
    const items = container.querySelectorAll<HTMLElement>(
      '[data-slot="spring-stagger-item"]',
    );
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.style.opacity).toBe('');
      expect(item.style.transform).toBe('');
      expect(item).not.toHaveAttribute('style');
    }
  });
});

describe('SpringPop 按压/落定弹出', () => {
  it('active 从 false 切到 true 时从 0.92 放大到 1', async () => {
    const { container, rerender } = render(
      <SpringPop active={false} className="inline-flex">
        <span>落定按钮</span>
      </SpringPop>,
    );
    const pop = container.querySelector<HTMLElement>(
      '[data-slot="spring-pop"]',
    );
    expect(pop).not.toBeNull();
    await waitFor(
      () => {
        expect(pop?.style.transform).toBe('scale(0.92)');
      },
      { timeout: 4000 },
    );
    expect(pop?.style.width).toBe('');
    expect(pop?.style.height).toBe('');

    rerender(
      <SpringPop active className="inline-flex">
        <span>落定按钮</span>
      </SpringPop>,
    );
    expect(screen.getByText('落定按钮')).toBeInTheDocument();
    await waitFor(
      () => {
        expect(pop?.style.transform).toBe('none');
      },
      { timeout: 4000 },
    );
  });

  it('reduced motion 下直接给出缩放终态', () => {
    stubReducedMotion(true);
    const { container, rerender } = render(
      <SpringPop active={false}>
        <span>静默按钮</span>
      </SpringPop>,
    );
    const pop = container.querySelector<HTMLElement>(
      '[data-slot="spring-pop"]',
    );
    expect(pop?.style.transform).toBe('scale(0.92)');

    rerender(
      <SpringPop active>
        <span>静默按钮</span>
      </SpringPop>,
    );
    expect(pop?.style.transform).toBe('scale(1)');
    expect(screen.getByText('静默按钮')).toBeInTheDocument();
  });
});

describe('SpringProgress 进度条填充', () => {
  it('挂载从 0 长到 value，value 变化时补间到新比例', async () => {
    const { container, rerender } = render(<SpringProgress value={25} />);
    const fill = fillOf(container);
    expect(fill.style.transformOrigin).toBe('left');
    await waitFor(
      () => {
        expect(fill.style.transform).toBe('scaleX(0.25)');
      },
      { timeout: 4000 },
    );

    rerender(<SpringProgress value={75} />);
    await waitFor(
      () => {
        expect(fill.style.transform).toBe('scaleX(0.75)');
      },
      { timeout: 4000 },
    );
  });

  it('reduced motion 下直接落到终态并支持 className/style 透传', () => {
    stubReducedMotion(true);
    const { container, rerender } = render(
      <SpringProgress value={30} className="h-2" style={{ maxWidth: 240 }} />,
    );
    const track = container.querySelector<HTMLElement>(
      '[data-slot="spring-progress"]',
    );
    expect(track).toHaveClass('h-2');
    expect(track?.style.maxWidth).toBe('240px');
    const fill = fillOf(container);
    expect(fill.style.transform).toBe('scaleX(0.3)');
    expect(fill.style.transformOrigin).toBe('left');

    rerender(<SpringProgress value={150} />);
    expect(fillOf(container).style.transform).toBe('scaleX(1)');

    rerender(<SpringProgress value={-5} />);
    expect(fillOf(container).style.transform).toBe('scaleX(0)');

    rerender(<SpringProgress value={Number.NaN} />);
    expect(fillOf(container).style.transform).toBe('scaleX(0)');

    rerender(<SpringProgress value={0} />);
    expect(fillOf(container).style.transform).toBe('scaleX(0)');
  });
});
