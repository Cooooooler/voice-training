import type { VTApi, VTState } from '@vt/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  expose: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: h.expose },
  ipcRenderer: { invoke: h.invoke },
}));

let api: VTApi;
let exposeCalls = 0;
let exposedKey: unknown;
let exposedValue: unknown;

beforeAll(async () => {
  await import('../../src/preload/index');
  exposeCalls = h.expose.mock.calls.length;
  exposedKey = h.expose.mock.calls[0]?.[0];
  exposedValue = h.expose.mock.calls[0]?.[1];
  api = exposedValue as VTApi;
});

beforeEach(() => {
  h.invoke.mockReset();
});

const state: VTState = {
  v: 1,
  createdAt: 1,
  profile: {
    startDate: '2026-01-01',
    trainingDays: [1, 3, 5],
    minutes: 20,
    goals: [],
  },
  plan: null,
  checkins: {},
  assessments: [],
  scores: null,
};

const recInput: Parameters<VTApi['rec']['save']>[0] = {
  week: 'W01',
  name: 'take.webm',
  data: new Uint8Array([1, 2, 3]),
};

interface Invocation {
  name: string;
  run: () => Promise<unknown>;
  channel: string;
  args: unknown[];
}

const invocations: Invocation[] = [
  {
    name: 'info',
    run: () => api.info(),
    channel: 'app:info',
    args: [],
  },
  {
    name: 'state.load',
    run: () => api.state.load(),
    channel: 'state:load',
    args: [],
  },
  {
    name: 'state.save',
    run: () => api.state.save(state),
    channel: 'state:save',
    args: [state],
  },
  {
    name: 'rec.list',
    run: () => api.rec.list(),
    channel: 'rec:list',
    args: [],
  },
  {
    name: 'rec.save',
    run: () => api.rec.save(recInput),
    channel: 'rec:save',
    args: [recInput],
  },
  {
    name: 'rec.remove',
    run: () => api.rec.remove('W01/a.webm'),
    channel: 'rec:remove',
    args: ['W01/a.webm'],
  },
  {
    name: 'rec.read',
    run: () => api.rec.read('W01/a.webm'),
    channel: 'rec:read',
    args: ['W01/a.webm'],
  },
  {
    name: 'rec.openFolder',
    run: () => api.rec.openFolder(),
    channel: 'rec:openFolder',
    args: [],
  },
  {
    name: 'data.openFolder',
    run: () => api.data.openFolder(),
    channel: 'data:openFolder',
    args: [],
  },
  {
    name: 'data.exportJson',
    run: () => api.data.exportJson('{"a":1}', 'vt-state.json'),
    channel: 'data:export',
    args: ['{"a":1}', 'vt-state.json'],
  },
];

describe('preload 桥', () => {
  it("暴露且只暴露一次 'vt'，值为 VTApi 对象", () => {
    expect(exposeCalls).toBe(1);
    expect(exposedKey).toBe('vt');
    expect(exposedValue).toBe(api);
  });

  it('VTApi 恰好 10 个方法', () => {
    expect(typeof api.info).toBe('function');
    expect(Object.keys(api.state).sort()).toEqual(['load', 'save']);
    expect(Object.keys(api.rec).sort()).toEqual([
      'list',
      'openFolder',
      'read',
      'remove',
      'save',
    ]);
    expect(Object.keys(api.data).sort()).toEqual(['exportJson', 'openFolder']);
  });

  it.each(invocations)(
    '$name 调用 $channel 并透传 invoke 的返回值',
    async ({ run, channel, args }) => {
      const payload = { ok: true, channel };
      const pending = Promise.resolve(payload);
      h.invoke.mockReturnValueOnce(pending);

      const returned = run();

      expect(returned).toBe(pending);
      expect(h.invoke).toHaveBeenCalledTimes(1);
      expect(h.invoke).toHaveBeenCalledWith(channel, ...args);
      await expect(returned).resolves.toBe(payload);
    },
  );
});
