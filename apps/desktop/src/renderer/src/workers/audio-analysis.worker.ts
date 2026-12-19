import { analyzePcm } from '@/lib/analysis-engine';
import type {
  AnalysisReply,
  AnalyzeRequest,
} from '@/workers/analysis-protocol';
import { getEssentiaEngine } from '@/workers/essentia-runtime';

interface WorkerScope {
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null;
  postMessage(message: AnalysisReply): void;
}

const scope = self as unknown as WorkerScope;

async function handleMessage(
  event: MessageEvent<AnalyzeRequest>,
): Promise<void> {
  const request = event.data;
  if (request?.type !== 'analyze') return;
  try {
    const instance = await getEssentiaEngine();
    scope.postMessage({
      type: 'result',
      result: analyzePcm(instance, request.pcm, request.sampleRate),
    });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

scope.onmessage = (event: MessageEvent<AnalyzeRequest>): void => {
  void handleMessage(event);
};
