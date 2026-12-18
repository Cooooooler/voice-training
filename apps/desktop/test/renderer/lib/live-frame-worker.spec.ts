import {
  createRealtimeFrameAnalyzer,
  type RealtimeFrameAnalyzer,
} from '@/lib/realtime-frame-client';
import type {
  RealtimeFrameReply,
  RealtimeFrameRequest,
} from '@/workers/realtime-analysis-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const result = {
  pitchHz: 220,
  rmsDb: -20,
  peakDb: -12,
  harmonicsDb: [0, null, null, null, null],
  balanceDb: 3,
  spectrumDb: [1, 2, 3],
};

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<RealtimeFrameReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    FakeWorker.instances.push(this);
  }
  emit(reply: RealtimeFrameReply): void {
    this.onmessage?.({ data: reply } as MessageEvent<RealtimeFrameReply>);
  }
  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }
}

let analyzer: RealtimeFrameAnalyzer;

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
  analyzer = createRealtimeFrameAnalyzer();
});

afterEach(() => {
  analyzer.dispose();
  vi.unstubAllGlobals();
});

function requestOf(worker: FakeWorker, index: number): RealtimeFrameRequest {
  return worker.postMessage.mock.calls[index][0] as RealtimeFrameRequest;
}

describe('realtime frame client', () => {
  it('posts a transferred copy of the frame and resolves the matching reply', async () => {
    const pcm = new Float32Array([0.1, 0.2, 0.3]);
    const pending = analyzer.analyze(pcm, 48000);
    const worker = FakeWorker.instances[0];
    const request = requestOf(worker, 0);

    expect(worker.postMessage).toHaveBeenCalledWith(request, [
      request.pcm.buffer,
    ]);
    expect(request.pcm).not.toBe(pcm);
    expect(Array.from(request.pcm)).toEqual([
      Math.fround(0.1),
      Math.fround(0.2),
      Math.fround(0.3),
    ]);
    expect(request).toMatchObject({
      type: 'analyze-frame',
      sampleRate: 48000,
    });

    worker.emit({ type: 'result', id: request.id, result });
    await expect(pending).resolves.toBe(result);
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it('ignores replies for unknown ids and rejects a matching error reply', async () => {
    const pending = analyzer.analyze(new Float32Array(2), 16000);
    const worker = FakeWorker.instances[0];
    const request = requestOf(worker, 0);

    expect(() =>
      worker.emit({ type: 'result', id: 999, result }),
    ).not.toThrow();
    worker.emit({ type: 'error', id: request.id, message: '特征计算失败' });
    await expect(pending).rejects.toThrow('特征计算失败');
  });

  it('rejects pending work on worker errors and recreates the worker later', async () => {
    const first = analyzer.analyze(new Float32Array(2), 48000);
    const firstWorker = FakeWorker.instances[0];
    firstWorker.emitError('加载失败');
    await expect(first).rejects.toThrow('加载失败');
    expect(firstWorker.terminate).toHaveBeenCalledTimes(1);

    const second = analyzer.analyze(new Float32Array(2), 48000);
    expect(FakeWorker.instances).toHaveLength(2);
    const secondWorker = FakeWorker.instances[1];
    const request = requestOf(secondWorker, 0);
    secondWorker.emit({ type: 'result', id: request.id, result });
    await expect(second).resolves.toBe(result);
  });

  it('falls back to a non-empty message and rejects work after dispose', async () => {
    const pending = analyzer.analyze(new Float32Array(2), 48000);
    const worker = FakeWorker.instances[0];
    worker.emitError('');
    await expect(pending).rejects.toThrow('分析线程出错');

    const pendingAfter = analyzer.analyze(new Float32Array(2), 48000);
    const activeWorker = FakeWorker.instances[1];
    analyzer.dispose();
    await expect(pendingAfter).rejects.toThrow('分析器已释放');
    expect(activeWorker.terminate).toHaveBeenCalledTimes(1);
    await expect(analyzer.analyze(new Float32Array(2), 48000)).rejects.toThrow(
      '分析器已释放',
    );
  });
});
