import type { FemininityAnalysisResult } from '@vt/core/femininity';

export interface VfpAnalyzeRequest {
  type: 'analyze';
  pcm: Float32Array;
  sampleRate: number;
}

export type VfpAnalysisReply =
  | { type: 'result'; result: FemininityAnalysisResult }
  | { type: 'error'; message: string };
