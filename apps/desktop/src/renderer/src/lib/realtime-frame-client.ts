import type { RealtimeFrameResult } from '@/lib/realtime-frame-analysis';
import type {
  RealtimeFrameReply,
  RealtimeFrameRequest,
} from '@/workers/realtime-analysis-protocol';

export interface RealtimeFrameAnalyzer {
  analyze(pcm: Float32Array, sampleRate: number): Promise<RealtimeFrameResult>;
  dispose(): void;
}

interface PendingRequest {
  resolve: (result: RealtimeFrameResult) => void;
  reject: (error: Error) => void;
}

/** 每次分析一帧都由 worker 里的 essentia.js 计算，主线程只做采集与展示。 */
export function createRealtimeFrameAnalyzer(): RealtimeFrameAnalyzer {
  let worker: Worker | null = null;
  let disposed = false;
  let nextId = 0;
  const pending = new Map<number, PendingRequest>();

  const rejectAll = (message: string): void => {
    for (const request of pending.values()) request.reject(new Error(message));
    pending.clear();
  };

  const ensureWorker = (): Worker => {
    if (worker !== null) return worker;
    const next = new Worker(
      new URL('../workers/realtime-analysis.worker.ts', import.meta.url),
      { type: 'module' },
    );
    next.onmessage = (event: MessageEvent<RealtimeFrameReply>): void => {
      const reply = event.data;
      const request = pending.get(reply.id);
      if (!request) return;
      pending.delete(reply.id);
      if (reply.type === 'result') request.resolve(reply.result);
      else request.reject(new Error(reply.message));
    };
    next.onerror = (event: ErrorEvent): void => {
      next.terminate();
      if (worker === next) worker = null;
      rejectAll(event.message || '分析线程出错');
    };
    worker = next;
    return next;
  };

  return {
    analyze(pcm, sampleRate) {
      if (disposed) return Promise.reject(new Error('分析器已释放'));
      const target = ensureWorker();
      const id = ++nextId;
      const copy = pcm.slice();
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        const request: RealtimeFrameRequest = {
          type: 'analyze-frame',
          id,
          pcm: copy,
          sampleRate,
        };
        target.postMessage(request, [copy.buffer as ArrayBuffer]);
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const target = worker;
      worker = null;
      if (target) target.terminate();
      rejectAll('分析器已释放');
    },
  };
}
