import {
  analyzeFemininityPcm,
  analyzeFemininityRecording,
} from '@/lib/femininity-analysis';
import type { VfpAnalysisReply } from '@/workers/vfp-analysis-protocol';
import {
  analyzeWithVfpRuntime,
  loadVfpRuntime,
  VFP_MODEL_FILES,
  type VfpRuntime,
} from '@/workers/vfp-pipeline';
import { installVt } from '@test/support/utils';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeTensor {
  readonly type: string;
  readonly data: Float32Array | BigInt64Array;
  readonly dims: readonly number[];
  constructor(
    type: string,
    data: Float32Array | BigInt64Array,
    dims: readonly number[],
  ) {
    this.type = type;
    this.data = data;
    this.dims = dims;
  }
}

type Feed = Record<string, FakeTensor>;

interface FakeSession {
  calls: Feed[];
  run: (
    feeds: Feed,
  ) => Promise<Record<string, { data: Float32Array; dims: readonly number[] }>>;
}

function makeSession(run: FakeSession['run']): FakeSession {
  const calls: Feed[] = [];
  return {
    calls,
    run: (feeds) => {
      calls.push(feeds);
      return run(feeds);
    },
  };
}

type FakeRuntime = VfpRuntime & {
  sessions: {
    silero: FakeSession;
    frontend: FakeSession;
    ecapa: FakeSession;
    vfpHead: FakeSession;
    naturalness: FakeSession;
    swiftF0: FakeSession;
  };
};

function makeRuntime(options: { silent?: boolean } = {}): FakeRuntime {
  let sileroCalls = 0;
  const silero = makeSession(async () => {
    sileroCalls += 1;
    const speech = !options.silent && sileroCalls >= 30 && sileroCalls <= 45;
    return {
      output: { data: new Float32Array([speech ? 0.9 : 0.05]), dims: [1, 1] },
      stateN: { data: new Float32Array(256), dims: [2, 1, 128] },
    };
  });
  const frontend = makeSession(async () => {
    const frames = 155;
    return {
      features: {
        data: new Float32Array(8 * frames * 80).fill(0.5),
        dims: [8, frames, 80],
      },
    };
  });
  const ecapa = makeSession(async () => ({
    embeddings: {
      data: new Float32Array(8 * 192).fill(0.25),
      dims: [8, 192],
    },
  }));
  const vfpHead = makeSession(async () => ({
    probabilities: { data: new Float32Array(8).fill(0.5), dims: [8] },
  }));
  const naturalness = makeSession(async (feeds) => {
    const batch = feeds.features.dims[0];
    return {
      naturalness_score: {
        data: new Float32Array(batch).fill(90),
        dims: [batch, 1],
      },
    };
  });
  const swiftF0 = makeSession(async () => {
    const count = 8;
    return {
      pitch_hz: { data: new Float32Array(count).fill(180), dims: [1, count] },
      confidence: {
        data: new Float32Array(count).fill(0.95),
        dims: [1, count],
      },
    };
  });
  return {
    ort: { Tensor: FakeTensor } as never,
    sessions: {
      silero,
      frontend,
      ecapa,
      vfpHead,
      naturalness,
      swiftF0,
    },
  } as unknown as FakeRuntime;
}

function sine(seconds: number, sampleRate: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < out.length; i++) {
    out[i] = 0.5 * Math.sin((2 * Math.PI * 200 * i) / sampleRate);
  }
  return out;
}

describe('VFP 推理管线（伪造 runtime）', () => {
  it('导出六个模型文件名，覆盖静音、空输入与正常流程', async () => {
    expect(VFP_MODEL_FILES).toHaveLength(6);
    const runtime = makeRuntime();
    await expect(
      analyzeWithVfpRuntime(runtime, new Float32Array(0), 16000),
    ).rejects.toThrow('录音为空');

    const silent = makeRuntime({ silent: true });
    await expect(
      analyzeWithVfpRuntime(silent, sine(2, 16000), 16000),
    ).rejects.toThrow('没有检测到可用的语音');

    const result = await analyzeWithVfpRuntime(runtime, sine(2, 16000), 16000);
    expect(result.vfp.windowCount).toBe(1);
    expect(result.vfp.standardScore).toBeCloseTo(50, 6);
    expect(result.naturalness.score).toBe(90);
    expect(result.f0.meanHz).toBe(180);
    expect(result.vad.segments.length).toBe(1);
  });

  it('批处理形状正确：ECAPA 前端 8 批、帧数对齐到 150、嵌入 192 维', async () => {
    const runtime = makeRuntime();
    await analyzeWithVfpRuntime(runtime, sine(2, 16000), 16000);
    const frontendCall = runtime.sessions.frontend.calls[0];
    expect(frontendCall.waveforms.dims[0]).toBe(8);
    expect(frontendCall.waveforms.dims[1]).toBeGreaterThan(0);
    const ecapaCall = runtime.sessions.ecapa.calls[0];
    expect(Array.from(ecapaCall.features.dims)).toEqual([8, 150, 80]);
    const vfpCall = runtime.sessions.vfpHead.calls[0];
    expect(Array.from(vfpCall.embeddings.dims)).toEqual([8, 192]);

    const sileroCall = runtime.sessions.silero.calls[0];
    expect(Array.from(sileroCall.input.dims)).toEqual([1, 576]);
    expect(Array.from(sileroCall.state.dims)).toEqual([2, 1, 128]);
    expect(sileroCall.sr.type).toBe('int64');
    expect(Array.from(sileroCall.sr.data as BigInt64Array)).toEqual([16000n]);

    const f0Call = runtime.sessions.swiftF0.calls[0];
    expect(Array.from(f0Call.input_audio.dims)).toEqual([1, 32000]);
  });

  it('48 kHz 输入走重采样后进入同一管线', async () => {
    const runtime = makeRuntime();
    const result = await analyzeWithVfpRuntime(
      runtime,
      sine(1.2, 48000),
      48000,
    );
    expect(result.vfp.windowCount).toBeGreaterThanOrEqual(1);
    const sileroCall = runtime.sessions.silero.calls[0];
    const f0Call = runtime.sessions.swiftF0.calls[0];
    // 1.2 s @ 48 kHz → 1.2 s @ 16 kHz = 19200 样本
    expect(f0Call.input_audio.dims[1]).toBe(19200);
    expect(sileroCall.input.data.length).toBe(576);
  });
});

describe('loadVfpRuntime', () => {
  it('加载静态 ORT 入口、配置 wasm 路径并创建六个会话', async () => {
    const cwd = (
      globalThis as unknown as { process: { cwd(): string } }
    ).process.cwd();
    const baseUrl =
      pathToFileURL(resolve(cwd, 'test/fixtures/vfp/')).href + '/';
    const runtime = await loadVfpRuntime(baseUrl);
    expect(runtime.ort.env.wasm.wasmPaths).toBe(baseUrl + 'ort/');
    expect(runtime.ort.env.wasm.numThreads).toBe(1);
    expect(runtime.ort.env.wasm.proxy).toBe(false);
    const files = Object.values(runtime.sessions)
      .map((session) => (session as unknown as { file: string }).file)
      .sort();
    expect(files).toEqual([
      baseUrl + 'models/ECAPA.onnx',
      baseUrl + 'models/ECAPAFrontend.onnx',
      baseUrl + 'models/Naturalness.onnx',
      baseUrl + 'models/SileroVAD.onnx',
      baseUrl + 'models/SwiftF0.onnx',
      baseUrl + 'models/VFPHead.onnx',
    ]);
  });
});

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<VfpAnalysisReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    FakeWorker.instances.push(this);
  }
  emit(data: VfpAnalysisReply): void {
    this.onmessage?.({ data } as MessageEvent<VfpAnalysisReply>);
  }
  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }
}

interface FakeBuffer {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  getChannelData: (channel: number) => Float32Array;
}

class FakeAudioContext {
  decodeAudioData = vi.fn(
    async () =>
      ({
        numberOfChannels: 1,
        length: 3,
        sampleRate: 16000,
        getChannelData: () => new Float32Array([0.1, 0.2, 0.3]),
      }) satisfies FakeBuffer,
  );
  close = vi.fn(async () => undefined);
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('AudioContext', FakeAudioContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('女性化分析客户端', () => {
  it('analyzeFemininityPcm 转发 PCM 并解析结果、错误与 worker 出错', async () => {
    const pcm = new Float32Array([0.1, 0.2, 0.3]);
    const pending = analyzeFemininityPcm(pcm, 16000);
    const worker = FakeWorker.instances[0];
    const request = worker.postMessage.mock.calls[0][0] as {
      type: string;
      pcm: Float32Array;
      sampleRate: number;
    };
    expect(request.type).toBe('analyze');
    expect(request.sampleRate).toBe(16000);
    expect(Array.from(request.pcm)).toEqual([
      Math.fround(0.1),
      Math.fround(0.2),
      Math.fround(0.3),
    ]);
    expect(worker.postMessage.mock.calls[0][1]).toEqual([request.pcm.buffer]);
    const result = { vfp: { standardScore: 10 } } as never;
    worker.emit({ type: 'result', result });
    await expect(pending).resolves.toBe(result);
    expect(worker.terminate).toHaveBeenCalledTimes(1);

    const failed = analyzeFemininityPcm(new Float32Array([0.1]), 16000);
    FakeWorker.instances[1].emit({ type: 'error', message: '模型加载失败' });
    await expect(failed).rejects.toThrow('模型加载失败');

    const crashed = analyzeFemininityPcm(new Float32Array([0.1]), 16000);
    FakeWorker.instances[2].emitError('线程崩溃');
    await expect(crashed).rejects.toThrow('线程崩溃');
    expect(FakeWorker.instances[2].terminate).toHaveBeenCalledTimes(1);
  });

  it('analyzeFemininityRecording 读取录音、解码后交给 worker', async () => {
    installVt({
      rec: {
        read: vi.fn(async () => ({
          ok: true as const,
          data: new Uint8Array([1, 2, 3]),
          mime: 'audio/webm',
        })),
      },
    });
    const pending = analyzeFemininityRecording('R01/W01/a.webm');
    await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(1));
    const worker = FakeWorker.instances[0];
    const request = worker.postMessage.mock.calls[0][0] as {
      pcm: Float32Array;
    };
    expect(Array.from(request.pcm)).toEqual([
      Math.fround(0.1),
      Math.fround(0.2),
      Math.fround(0.3),
    ]);
    worker.emit({
      type: 'result',
      result: { vfp: { standardScore: 1 } } as never,
    });
    await expect(pending).resolves.toEqual({ vfp: { standardScore: 1 } });
  });

  it('analyzeFemininityRecording 在读取失败时抛出 IPC 错误', async () => {
    installVt({
      rec: {
        read: vi.fn(async () => ({
          ok: false as const,
          error: '文件不存在',
        })),
      },
    });
    await expect(
      analyzeFemininityRecording('R01/W01/missing.webm'),
    ).rejects.toThrow('文件不存在');
  });
});
