import type { VfpAnalysisReply } from '@/workers/vfp-analysis-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pipeline = vi.hoisted(() => ({
  loadVfpRuntime: vi.fn(),
  analyzeWithVfpRuntime: vi.fn(),
}));

vi.mock('@/workers/vfp-pipeline', () => ({
  loadVfpRuntime: pipeline.loadVfpRuntime,
  analyzeWithVfpRuntime: pipeline.analyzeWithVfpRuntime,
}));

interface Scope {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage: (message: VfpAnalysisReply) => void;
  location: { href: string };
}

const runtime = { sessions: {} };
const result = {
  vfp: { standardScore: 42 },
} as never;

async function loadWorker(dev: boolean): Promise<Scope> {
  const scope: Scope = {
    onmessage: null,
    postMessage: vi.fn(),
    location: { href: 'file:///app/out/renderer/assets/worker.js' },
  };
  vi.stubGlobal('self', scope);
  if (dev) vi.stubEnv('DEV', true);
  else vi.stubEnv('DEV', false);
  vi.resetModules();
  await import('@/workers/vfp-analysis.worker');
  expect(scope.onmessage).not.toBeNull();
  return scope;
}

function send(scope: Scope, data: unknown): Promise<void> {
  scope.onmessage?.({ data } as MessageEvent<unknown>);
  return Promise.resolve()
    .then(() => Promise.resolve())
    .then(() => Promise.resolve())
    .then(() => Promise.resolve())
    .then(() => Promise.resolve())
    .then(() => Promise.resolve())
    .then(() => Promise.resolve());
}

beforeEach(() => {
  pipeline.loadVfpRuntime.mockReset();
  pipeline.analyzeWithVfpRuntime.mockReset();
  pipeline.loadVfpRuntime.mockResolvedValue(runtime);
  pipeline.analyzeWithVfpRuntime.mockResolvedValue(result);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('VFP 分析 worker', () => {
  it('处理 analyze 请求并回传 result；忽略其它类型消息', async () => {
    const scope = await loadWorker(false);
    await send(scope, { type: 'noop' });
    await send(scope, null);
    expect(pipeline.loadVfpRuntime).not.toHaveBeenCalled();
    expect(scope.postMessage).not.toHaveBeenCalled();

    const pcm = new Float32Array([0.1]);
    await send(scope, { type: 'analyze', pcm, sampleRate: 16000 });
    expect(pipeline.loadVfpRuntime).toHaveBeenCalledTimes(1);
    expect(pipeline.analyzeWithVfpRuntime).toHaveBeenCalledWith(
      runtime,
      pcm,
      16000,
    );
    expect(scope.postMessage).toHaveBeenCalledWith({
      type: 'result',
      result,
    });
    expect(pipeline.loadVfpRuntime.mock.calls[0][0]).toBe(
      'file:///app/out/renderer/vfp/',
    );
  });

  it('复用已加载的 runtime；开发模式 baseUrl 为 /vfp/', async () => {
    const scope = await loadWorker(true);
    await send(scope, {
      type: 'analyze',
      pcm: new Float32Array([0.1]),
      sampleRate: 16000,
    });
    await send(scope, {
      type: 'analyze',
      pcm: new Float32Array([0.2]),
      sampleRate: 16000,
    });
    expect(pipeline.loadVfpRuntime).toHaveBeenCalledTimes(1);
    expect(pipeline.loadVfpRuntime.mock.calls[0][0]).toBe('/vfp/');
    expect(scope.postMessage).toHaveBeenCalledTimes(2);
  });

  it('加载失败后置空缓存以便重试，并回传 error 消息（Error 与字符串）', async () => {
    const scope = await loadWorker(false);
    pipeline.loadVfpRuntime
      .mockRejectedValueOnce(new Error('模型加载失败'))
      .mockResolvedValueOnce(runtime);
    await send(scope, {
      type: 'analyze',
      pcm: new Float32Array([0.1]),
      sampleRate: 16000,
    });
    expect(scope.postMessage).toHaveBeenLastCalledWith({
      type: 'error',
      message: '模型加载失败',
    });

    pipeline.analyzeWithVfpRuntime.mockRejectedValueOnce('未知错误');
    await send(scope, {
      type: 'analyze',
      pcm: new Float32Array([0.1]),
      sampleRate: 16000,
    });
    expect(scope.postMessage).toHaveBeenLastCalledWith({
      type: 'error',
      message: '未知错误',
    });
    // 第一次失败后缓存已清空，第二次重新加载
    expect(pipeline.loadVfpRuntime).toHaveBeenCalledTimes(2);
  });
});
