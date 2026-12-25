import type {
  AnalysisReply,
  AnalyzeRequest,
} from '@/workers/analysis-protocol';
import type { VoiceAnalysisResult } from '@vt/core/harmonics';

export interface DecodedAudio {
  pcm: Float32Array;
  sampleRate: number;
}

/** 把录音字节解码成单声道 PCM（Chromium 的 AudioContext 支持 webm/opus） */
export async function decodeRecordingBytes(
  data: Uint8Array,
  mime: string,
): Promise<DecodedAudio> {
  const context = new AudioContext();
  try {
    const buffer = await new Blob([new Uint8Array(data)], {
      type: mime,
    }).arrayBuffer();
    const audio = await context.decodeAudioData(buffer);
    const channels = audio.numberOfChannels;
    const length = audio.length;
    let pcm: Float32Array;
    if (channels <= 1) {
      pcm = new Float32Array(audio.getChannelData(0));
    } else {
      pcm = new Float32Array(length);
      for (let ch = 0; ch < channels; ch++) {
        const source = audio.getChannelData(ch);
        for (let i = 0; i < length; i++) pcm[i] += source[i] / channels;
      }
    }
    return { pcm, sampleRate: audio.sampleRate };
  } finally {
    await context.close();
  }
}

/** 把 PCM 交给 Web Worker 里的 essentia.js 跑完整分析 */
export function analyzePcm(
  pcm: Float32Array,
  sampleRate: number,
): Promise<VoiceAnalysisResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL('../workers/audio-analysis.worker.ts', import.meta.url),
      { type: 'module' },
    );
    worker.onmessage = (event: MessageEvent<AnalysisReply>): void => {
      worker.terminate();
      const reply = event.data;
      if (reply.type === 'result') resolve(reply.result);
      else reject(new Error(reply.message));
    };
    worker.onerror = (event: ErrorEvent): void => {
      worker.terminate();
      reject(new Error(event.message || '分析线程出错'));
    };
    const request: AnalyzeRequest = { type: 'analyze', pcm, sampleRate };
    worker.postMessage(request, [pcm.buffer as ArrayBuffer]);
  });
}

export async function analyzeRecording(
  rel: string,
): Promise<VoiceAnalysisResult> {
  const res = await window.vt.rec.read(rel);
  if (!res.ok) throw new Error(res.error);
  const decoded = await decodeRecordingBytes(res.data, res.mime);
  return analyzePcm(decoded.pcm, decoded.sampleRate);
}
