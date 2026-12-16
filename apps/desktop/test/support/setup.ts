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

// jsdom 缺 matchMedia；antd 响应式与 ThemeProvider 的 system 模式都要用。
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

// ProTable / ProLayout 依赖 ResizeObserver；jsdom 没有。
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
