import {
  useCountdown,
  type Countdown,
  type UseCountdownOptions,
} from '@/hooks/useCountdown';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let latest: Countdown | null = null;

function Harness(props: UseCountdownOptions): null {
  latest = useCountdown(props);
  return null;
}

function getCountdown(): Countdown {
  if (!latest) throw new Error('hook 还没渲染');
  return latest;
}

let root: Root | null = null;
let container: HTMLDivElement;

async function render(props: UseCountdownOptions): Promise<void> {
  await act(async () => {
    root?.render(createElement(Harness, props));
  });
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  latest = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useCountdown', () => {
  it('初值等于总秒数，display 按 mm:ss 显示', async () => {
    await render({ minutes: 2, active: false, onFinish: vi.fn() });

    expect(getCountdown().left).toBe(120);
    expect(getCountdown().display).toBe('02:00');
    expect(getCountdown().finished).toBe(false);
  });

  it('active 时每秒递减并更新 display', async () => {
    await render({ minutes: 2, active: true, onFinish: vi.fn() });

    await advance(1000);
    expect(getCountdown().left).toBe(119);
    expect(getCountdown().display).toBe('01:59');

    await advance(1000);
    expect(getCountdown().left).toBe(118);
    expect(getCountdown().display).toBe('01:58');
    expect(getCountdown().finished).toBe(false);
  });

  it('inactive 时不计时', async () => {
    await render({ minutes: 2, active: false, onFinish: vi.fn() });

    await advance(5000);
    expect(getCountdown().left).toBe(120);
    expect(getCountdown().display).toBe('02:00');
    expect(getCountdown().finished).toBe(false);
  });

  it('归零后 finished=true，onFinish 只调用一次', async () => {
    const onFinish = vi.fn();
    await render({ minutes: 1, active: true, onFinish });

    await advance(59000);
    expect(getCountdown().left).toBe(1);
    expect(getCountdown().display).toBe('00:01');
    expect(getCountdown().finished).toBe(false);
    expect(onFinish).not.toHaveBeenCalled();

    await advance(1000);
    expect(getCountdown().left).toBe(0);
    expect(getCountdown().display).toBe('00:00');
    expect(getCountdown().finished).toBe(true);
    expect(onFinish).toHaveBeenCalledTimes(1);

    await advance(5000);
    expect(getCountdown().left).toBe(0);
    expect(getCountdown().finished).toBe(true);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('更换 minutes 重置剩余时间，归零后可重新开始', async () => {
    const onFinish = vi.fn();
    await render({ minutes: 2, active: true, onFinish });

    await advance(3000);
    expect(getCountdown().left).toBe(117);

    await render({ minutes: 1, active: true, onFinish });
    expect(getCountdown().left).toBe(60);
    expect(getCountdown().display).toBe('01:00');
    expect(getCountdown().finished).toBe(false);

    await advance(1000);
    expect(getCountdown().left).toBe(59);

    await advance(59000);
    expect(getCountdown().finished).toBe(true);
    expect(onFinish).toHaveBeenCalledTimes(1);

    await render({ minutes: 0.5, active: true, onFinish });
    expect(getCountdown().left).toBe(30);
    expect(getCountdown().finished).toBe(false);

    await advance(30000);
    expect(getCountdown().left).toBe(0);
    expect(getCountdown().finished).toBe(true);
    expect(onFinish).toHaveBeenCalledTimes(2);
  });

  it('切换 active 会重置，重新激活后从总时长开始计时', async () => {
    await render({ minutes: 2, active: true, onFinish: vi.fn() });

    await advance(2000);
    expect(getCountdown().left).toBe(118);

    await render({ minutes: 2, active: false, onFinish: vi.fn() });
    expect(getCountdown().left).toBe(120);
    expect(getCountdown().finished).toBe(false);

    await advance(5000);
    expect(getCountdown().left).toBe(120);

    await render({ minutes: 2, active: true, onFinish: vi.fn() });
    await advance(1000);
    expect(getCountdown().left).toBe(119);
  });
});
