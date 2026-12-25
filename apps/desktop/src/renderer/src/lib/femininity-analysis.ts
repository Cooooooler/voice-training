import { decodeRecordingBytes } from '@/lib/audio-analysis';
import type {
  VfpAnalysisReply,
  VfpAnalyzeRequest,
} from '@/workers/vfp-analysis-protocol';
import type { FemininityAnalysisResult } from '@vt/core/femininity';

/** 把 PCM 交给 VFP 推理 Worker（onnxruntime-web + Pitchee 模型，全部本地） */
export function analyzeFemininityPcm(
  pcm: Float32Array,
  sampleRate: number,
): Promise<FemininityAnalysisResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL('../workers/vfp-analysis.worker.ts', import.meta.url),
      { type: 'module' },
    );
    worker.onmessage = (event: MessageEvent<VfpAnalysisReply>): void => {
      worker.terminate();
      const reply = event.data;
      if (reply.type === 'result') resolve(reply.result);
      else reject(new Error(reply.message));
    };
    worker.onerror = (event: ErrorEvent): void => {
      worker.terminate();
      reject(new Error(event.message || 'VFP 分析线程出错'));
    };
    const request: VfpAnalyzeRequest = { type: 'analyze', pcm, sampleRate };
    worker.postMessage(request, [pcm.buffer as ArrayBuffer]);
  });
}

export async function analyzeFemininityRecording(
  rel: string,
): Promise<FemininityAnalysisResult> {
  const res = await window.vt.rec.read(rel);
  if (!res.ok) throw new Error(res.error);
  const decoded = await decodeRecordingBytes(res.data, res.mime);
  return analyzeFemininityPcm(decoded.pcm, decoded.sampleRate);
}
