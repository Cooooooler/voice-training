import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// RTL 在 jsdom 下不自动卸载；显式 cleanup，避免上一个用例的 DOM 漏进下一个。
afterEach(() => {
  cleanup();
});

// renderer 页面以「今天」为基准生成 12 周计划与打卡视图。固定系统日期（只伪造 Date，
// 不接管 setTimeout 等真实计时器，waitFor/user-event 不受影响），避免跨午夜或月末/年末
// 运行测试时断言翻转。2026-01-05 是周一。
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

// jsdom 缺 matchMedia；ThemeProvider 的 system 模式与 Radix 的响应式都要用。
// 默认「不匹配深色」，需要深色的用例自行覆盖 window.matchMedia。
if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

// Radix（Popper / Select / Tooltip）与 AntV G2 依赖 ResizeObserver；jsdom 没有。
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(globalThis, 'ResizeObserver', {
    writable: true,
    configurable: true,
    value: ResizeObserverStub,
  });
}

// AntV G2（SVG 渲染）仍要用离屏 canvas 量文字宽度；jsdom 没有 2D 上下文。
// 只提供量字/取像素所需的最小替身，真实渲染仍走 g-svg。
HTMLCanvasElement.prototype.getContext = function getContextStub(
  this: HTMLCanvasElement,
  contextId: string,
) {
  if (contextId !== '2d') {
    return null;
  }
  const noop = (): undefined => undefined;
  const values: Record<string, unknown> = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    measureText: (text: string) => ({ width: text.length * 7 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  return new Proxy(values, {
    get: (target, key) => (key in target ? target[key as string] : noop),
  });
} as unknown as typeof HTMLCanvasElement.prototype.getContext;

// jsdom 的滚动 API 只报 not implemented；测试里统一替换成空实现。
Object.defineProperty(window, 'scrollTo', {
  writable: true,
  configurable: true,
  value: vi.fn(),
});
Object.defineProperty(Element.prototype, 'scrollIntoView', {
  writable: true,
  configurable: true,
  value: vi.fn(),
});
