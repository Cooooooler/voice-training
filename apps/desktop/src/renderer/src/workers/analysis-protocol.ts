import type { VoiceAnalysisResult } from '@vt/core/harmonics';

export interface AnalyzeRequest {
  type: 'analyze';
  pcm: Float32Array;
  sampleRate: number;
}

export type AnalysisReply =
  | { type: 'result'; result: VoiceAnalysisResult }
  | { type: 'error'; message: string };
