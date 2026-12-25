import type { VTApi, VTState } from '@vt/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  expose: vi.fn(),
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
}));

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: h.expose },
  ipcRenderer: {
    invoke: h.invoke,
    on: h.on,
    removeListener: h.removeListener,
  },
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
    restDays: 2,
    minutes: 20,
    goals: [],
  },
  plan: null,
  history: [],
  round: 1,
  checkins: {},
  assessments: [],
  scores: null,
};

const recInput: Parameters<VTApi['rec']['save']>[0] = {
  round: 'R01',
  week: 'W01',
  name: 'take.webm',
  data: new Uint8Array([1, 2, 3]),
};

const baselineInput: Parameters<VTApi['rec']['saveBaseline']>[0] = {
  data: new Uint8Array([1, 2, 3]),
};

const aiResult: Parameters<VTApi['rec']['aiSave']>[0]['result'] = {
  modelVersion: 'm',
  vad: {
    sileroSegmentCount: 0,
    segments: [],
    discardedBreathLikeCount: 0,
    trimmedSegmentCount: 0,
    speechSeconds: 0,
  },
  vfp: { standardScore: 0, windowCount: 0, windowDurationSec: 0, windows: [] },
  naturalness: {
    score: 0,
    windowCount: 0,
    windowDurationSec: 0,
    windows: [],
  },
  f0: {
    meanHz: null,
    standardDeviationHz: null,
    voicedFrameCount: 0,
    voicedWindowCount: 0,
    windowHz: [],
  },
  composite: {
    baseScore: 0,
    finalScore: 0,
    cap: null,
    rule: 'continuous',
    limited: false,
    boosted: false,
  },
};

const courseInput: Parameters<VTApi['rec']['courseSave']>[0] = {
  round: 'R01',
  week: 'W01',
  date: '2026-01-05',
  dayIndex: 1,
  itemId: 'R1',
  name: 'D001-课程-R1-take',
  data: new Uint8Array([1, 2, 3]),
};

const aiInput: Parameters<VTApi['rec']['aiSave']>[0] = {
  rel: 'R01/W01/take.webm',
  result: aiResult,
};

const notifyInput: Parameters<VTApi['notify']['aiDone']>[0] = {
  rel: 'R01/W01/take.webm',
  title: 'AI 分析完成',
  body: 'R01/W01/take.webm 已ai分析完成，请前往录音库查看。',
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
    name: 'rec.saveBaseline',
    run: () => api.rec.saveBaseline(baselineInput),
    channel: 'rec:saveBaseline',
    args: [baselineInput],
  },
  {
    name: 'rec.remove',
    run: () => api.rec.remove('R01/W01/a.webm'),
    channel: 'rec:remove',
    args: ['R01/W01/a.webm'],
  },
  {
    name: 'rec.commit',
    run: () => api.rec.commit('R01/W01/a.webm'),
    channel: 'rec:commit',
    args: ['R01/W01/a.webm'],
  },
  {
    name: 'rec.discard',
    run: () => api.rec.discard('R01/W01/a.webm'),
    channel: 'rec:discard',
    args: ['R01/W01/a.webm'],
  },
  {
    name: 'rec.sweep',
    run: () => api.rec.sweep(['R01/W01/a.webm']),
    channel: 'rec:sweep',
    args: [['R01/W01/a.webm']],
  },
  {
    name: 'rec.read',
    run: () => api.rec.read('R01/W01/a.webm'),
    channel: 'rec:read',
    args: ['R01/W01/a.webm'],
  },
  {
    name: 'rec.openFolder',
    run: () => api.rec.openFolder(),
    channel: 'rec:openFolder',
    args: [],
  },
  {
    name: 'rec.aiList',
    run: () => api.rec.aiList(),
    channel: 'rec:aiList',
    args: [],
  },
  {
    name: 'rec.aiSave',
    run: () => api.rec.aiSave(aiInput),
    channel: 'rec:aiSave',
    args: [aiInput],
  },
  {
    name: 'rec.courseList',
    run: () => api.rec.courseList(),
    channel: 'rec:courseList',
    args: [],
  },
  {
    name: 'rec.courseSave',
    run: () => api.rec.courseSave(courseInput),
    channel: 'rec:courseSave',
    args: [courseInput],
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
  {
    name: 'data.resetAll',
    run: () => api.data.resetAll(),
    channel: 'data:reset',
    args: [],
  },
  {
    name: 'window.minimize',
    run: () => api.window.minimize(),
    channel: 'window:minimize',
    args: [],
  },
  {
    name: 'window.toggleMaximize',
    run: () => api.window.toggleMaximize(),
    channel: 'window:toggle-maximize',
    args: [],
  },
  {
    name: 'window.close',
    run: () => api.window.close(),
    channel: 'window:close',
    args: [],
  },
  {
    name: 'window.isMaximized',
    run: () => api.window.isMaximized(),
    channel: 'window:is-maximized',
    args: [],
  },
  {
    name: 'notify.aiDone',
    run: () => api.notify.aiDone(notifyInput),
    channel: 'app:notify-ai-done',
    args: [notifyInput],
  },
];

describe('preload 桥', () => {
  it("暴露且只暴露一次 'vt'，值为 VTApi 对象", () => {
    expect(exposeCalls).toBe(1);
    expect(exposedKey).toBe('vt');
    expect(exposedValue).toBe(api);
  });

  it.each(invocations)(
    '$name 调用 $channel 并透传 invoke 的返回值',
    ({ run, channel, args }) => {
      const payload = { ok: true, channel };
      const pending = Promise.resolve(payload);
      h.invoke.mockReturnValueOnce(pending);

      const returned = run();

      expect(returned).toBe(pending);
      expect(h.invoke).toHaveBeenCalledExactlyOnceWith(channel, ...args);
    },
  );

  it('onMaximizedChange 订阅 window:maximized-changed 并把载荷转成布尔，返回取消订阅', () => {
    const listener = vi.fn();
    const off = api.window.onMaximizedChange(listener);
    expect(h.on).toHaveBeenCalledTimes(1);
    expect(h.on.mock.calls[0]?.[0]).toBe('window:maximized-changed');
    const handler = h.on.mock.calls[0]?.[1] as (
      event: unknown,
      maximized: unknown,
    ) => void;

    handler({}, true);
    handler({}, false);
    expect(listener.mock.calls).toEqual([[true], [false]]);

    expect(typeof off).toBe('function');
    off?.();
    expect(h.removeListener).toHaveBeenCalledExactlyOnceWith(
      'window:maximized-changed',
      handler,
    );
  });

  it('invoke 失败时异常原样冒泡，不在 preload 里吞掉或伪造信封', () => {
    h.invoke.mockImplementationOnce(() => {
      throw new Error('ipc unavailable');
    });

    expect(() => api.info()).toThrow('ipc unavailable');
  });
});
