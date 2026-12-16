import {
  analyzePcm,
  analyzeRecording,
  decodeRecordingBytes,
} from '@/lib/audio-analysis';
import type { AnalysisReply } from '@/workers/analysis-protocol';
import { installVt } from '@test/support/utils';
import { waitFor } from '@testing-library/react';
import type { VoiceAnalysisResult } from '@vt/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeWorker {
  static instances: FakeWorker[] = [];
  readonly url: URL | string;
  readonly options?: WorkerOptions;
  onmessage: ((event: MessageEvent<AnalysisReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor(url: URL | string, options?: WorkerOptions) {
    this.url = url;
    this.options = options;
    FakeWorker.instances.push(this);
  }
  emitMessage(data: AnalysisReply): void {
    this.onmessage?.({ data } as MessageEvent<AnalysisReply>);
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

let decodeImpl: () => Promise<FakeBuffer>;

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  decodeAudioData = vi.fn(async (_buffer: ArrayBuffer) => decodeImpl());
  close = vi.fn(async () => undefined);
  constructor() {
    FakeAudioContext.instances.push(this);
  }
}

function bufferOf(channels: Float32Array[], sampleRate = 16000): FakeBuffer {
  return {
    numberOfChannels: channels.length,
    length: channels[0]?.length ?? 0,
    sampleRate,
    getChannelData: (channel: number) => channels[channel],
  };
}

const result = {
  durationSec: 1,
  sampleRate: 16000,
} as unknown as VoiceAnalysisResult;

beforeEach(() => {
  FakeWorker.instances = [];
  FakeAudioContext.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  decodeImpl = async () => bufferOf([new Float32Array([0.1, 0.2, 0.3])]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('voice analysis pipeline', () => {
  it('decodeRecordingBytes 解码单声道并把字节交给 decodeAudioData', async () => {
    const decoded = await decodeRecordingBytes(
      new Uint8Array([1, 2, 3]),
      'audio/webm',
    );
    expect(decoded.sampleRate).toBe(16000);
    expect(Array.from(decoded.pcm)).toEqual([
      Math.fround(0.1),
      Math.fround(0.2),
      Math.fround(0.3),
    ]);
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].close).toHaveBeenCalledTimes(1);
  });

  it('decodeRecordingBytes 对多声道取平均', async () => {
    decodeImpl = async () =>
      bufferOf([new Float32Array([1, 0.5, -1]), new Float32Array([0, 0.5, 1])]);
    const decoded = await decodeRecordingBytes(
      new Uint8Array([1]),
      'audio/webm',
    );
    expect(Array.from(decoded.pcm)).toEqual([0.5, 0.5, 0]);
  });

  it('decodeRecordingBytes 解码失败也会关闭 AudioContext', async () => {
    decodeImpl = () => Promise.reject(new Error('坏音频'));
    await expect(
      decodeRecordingBytes(new Uint8Array([1]), 'audio/webm'),
    ).rejects.toThrow('坏音频');
    expect(FakeAudioContext.instances[0].close).toHaveBeenCalledTimes(1);
  });

  it('analyzePcm 把 PCM 转交给 worker 并解析结果', async () => {
    const pcm = new Float32Array([0.1, 0.2]);
    const pending = analyzePcm(pcm, 48000);
    expect(FakeWorker.instances).toHaveLength(1);
    const worker = FakeWorker.instances[0];
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.postMessage).toHaveBeenCalledWith(
      { type: 'analyze', pcm, sampleRate: 48000 },
      [pcm.buffer],
    );
    worker.emitMessage({ type: 'result', result });
    await expect(pending).resolves.toBe(result);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('analyzePcm 把 worker 的 error 回复转成 rejection', async () => {
    const pending = analyzePcm(new Float32Array(2), 48000);
    const worker = FakeWorker.instances[0];
    worker.emitMessage({ type: 'error', message: '内存不足' });
    await expect(pending).rejects.toThrow('内存不足');
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('analyzePcm 处理 worker 运行错误（含空 message 兜底）', async () => {
    const first = analyzePcm(new Float32Array(2), 48000);
    FakeWorker.instances[0].emitError('加载失败');
    await expect(first).rejects.toThrow('加载失败');
    expect(FakeWorker.instances[0].terminate).toHaveBeenCalledTimes(1);

    const second = analyzePcm(new Float32Array(2), 48000);
    FakeWorker.instances[1].emitError('');
    await expect(second).rejects.toThrow('分析线程出错');
  });

  it('analyzeRecording 读取失败时抛出 IPC 错误', async () => {
    const read = vi.fn(async () => ({
      ok: false as const,
      error: '文件不存在',
    }));
    installVt({ rec: { read } });
    await expect(analyzeRecording('W01/a.webm')).rejects.toThrow('文件不存在');
    expect(read).toHaveBeenCalledWith('W01/a.webm');
  });

  it('analyzeRecording 串起读取、解码与 worker 分析', async () => {
    const read = vi.fn(async () => ({
      ok: true as const,
      data: new Uint8Array([1, 2, 3]),
      mime: 'audio/webm',
    }));
    installVt({ rec: { read } });
    const pending = analyzeRecording('W01/a.webm');
    await waitFor(() => {
      expect(FakeWorker.instances).toHaveLength(1);
    });
    const worker = FakeWorker.instances[0];
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'analyze', sampleRate: 16000 }),
      expect.any(Array),
    );
    worker.emitMessage({ type: 'result', result });
    await expect(pending).resolves.toBe(result);
  });
});
