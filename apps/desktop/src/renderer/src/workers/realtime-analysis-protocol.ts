import type { RealtimeFrameResult } from '../lib/realtime-frame-analysis';

export interface RealtimeFrameRequest {
  type: 'analyze-frame';
  id: number;
  pcm: Float32Array;
  sampleRate: number;
}

export type RealtimeFrameReply =
  | { type: 'result'; id: number; result: RealtimeFrameResult }
  | { type: 'error'; id: number; message: string };
