import type { VTApi, VTState } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type LoadResult = Awaited<ReturnType<VTApi['state']['load']>>;
type SaveResult = Awaited<ReturnType<VTApi['state']['save']>>;

const DAY = '2026-02-02';

const load = vi.fn<() => Promise<LoadResult>>();
const save = vi.fn<(snapshot: VTState) => Promise<SaveResult>>();
const addEventListener = vi.fn();

const fakeWindow = {
  addEventListener,
  vt: { state: { load, save } },
  __vtFlush: undefined as (() => Promise<void>) | undefined,
};

function loadedState(): VTState {
  return {
    v: 1,
    createdAt: 123456,
    profile: {
      startDate: '2026-02-02',
      trainingDays: [1, 3, 5],
      minutes: 25,
      goals: ['日常对话'],
    },
    plan: null,
    checkins: { [DAY]: { done: ['w1d1-1'], note: '已读到磁盘', at: 1 } },
    assessments: [],
    scores: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  };
}

beforeEach(() => {
  vi.resetModules();
  load.mockReset();
  load.mockResolvedValue({ ok: true, state: null });
  save.mockReset();
  save.mockResolvedValue({ ok: true, savedAt: 1 });
  addEventListener.mockReset();
  fakeWindow.__vtFlush = undefined;
  vi.stubGlobal('window', fakeWindow);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('initFromDisk', () => {
  it('成功加载磁盘状态并结束 loading', async () => {
    const loaded = loadedState();
    load.mockResolvedValue({ ok: true, state: loaded });
    const store = await import('./store');

    await store.initFromDisk();

    expect(load).toHaveBeenCalledTimes(1);
    expect(store.vtStore.state).toEqual(loaded);
    expect(store.vtMeta.state).toEqual({ loading: false, error: null });
  });

  it('加载失败把 error 写入 vtMeta 并结束 loading', async () => {
    load.mockResolvedValue({ ok: false, error: '读取 state.json 失败' });
    const store = await import('./store');

    await store.initFromDisk();

    expect(store.vtMeta.state).toEqual({
      loading: false,
      error: '读取 state.json 失败',
    });
    expect(store.vtStore.state.plan).toBeNull();
    expect(store.vtStore.state.v).toBe(1);
  });

  it('重复调用只加载一次并只注册一次 beforeunload', async () => {
    const store = await import('./store');

    await Promise.all([
      store.initFromDisk(),
      store.initFromDisk(),
      store.initFromDisk(),
    ]);
    await store.initFromDisk();

    expect(load).toHaveBeenCalledTimes(1);
    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(addEventListener).toHaveBeenCalledWith(
      'beforeunload',
      expect.any(Function),
    );
  });

  it('注册 beforeunload 与 window.__vtFlush，两者都会立即落盘', async () => {
    const store = await import('./store');
    await store.initFromDisk();

    expect(addEventListener).toHaveBeenCalledWith(
      'beforeunload',
      expect.any(Function),
    );
    expect(fakeWindow.__vtFlush).toBeTypeOf('function');

    const handler = addEventListener.mock.calls[0]?.[1] as () => void;
    store.vtStore.setState((s) => ({
      ...s,
      checkins: { [DAY]: { done: [], note: '关窗前待落盘' } },
    }));
    handler();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].checkins[DAY].note).toBe('关窗前待落盘');

    store.vtStore.setState((s) => ({
      ...s,
      checkins: { [DAY]: { done: [], note: '手动 flush' } },
    }));
    await fakeWindow.__vtFlush?.();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].checkins[DAY].note).toBe('手动 flush');
  });
});
