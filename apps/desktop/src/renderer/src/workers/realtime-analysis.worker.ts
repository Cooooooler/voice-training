import { analyzeRealtimeFrame } from '@/lib/realtime-frame-analysis';
import { getEssentiaEngine } from '@/workers/essentia-runtime';
import type {
  RealtimeFrameReply,
  RealtimeFrameRequest,
} from '@/workers/realtime-analysis-protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent<RealtimeFrameRequest>) => void) | null;
  postMessage(message: RealtimeFrameReply): void;
}

const scope = self as unknown as WorkerScope;

async function handleMessage(
  event: MessageEvent<RealtimeFrameRequest>,
): Promise<void> {
  const request = event.data;
  if (request?.type !== 'analyze-frame') return;
  try {
    const engine = await getEssentiaEngine();
    scope.postMessage({
      type: 'result',
      id: request.id,
      result: analyzeRealtimeFrame(engine, request.pcm, request.sampleRate),
    });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      id: request.id,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

scope.onmessage = (event: MessageEvent<RealtimeFrameRequest>): void => {
  void handleMessage(event);
};
