import type {
  VfpAnalysisReply,
  VfpAnalyzeRequest,
} from '@/workers/vfp-analysis-protocol';
import {
  analyzeWithVfpRuntime,
  loadVfpRuntime,
  type VfpRuntime,
} from '@/workers/vfp-pipeline';

interface WorkerScope {
  onmessage: ((event: MessageEvent<VfpAnalyzeRequest>) => void) | null;
  postMessage(message: VfpAnalysisReply): void;
}

const scope = self as unknown as WorkerScope;

function vfpBaseUrl(): string {
  return import.meta.env.DEV
    ? '/vfp/'
    : new URL('../vfp/', self.location.href).href;
}

let runtimePromise: Promise<VfpRuntime> | null = null;

function getRuntime(): Promise<VfpRuntime> {
  runtimePromise ??= loadVfpRuntime(vfpBaseUrl()).catch((error: unknown) => {
    runtimePromise = null;
    throw error;
  });
  return runtimePromise;
}

async function handleMessage(
  event: MessageEvent<VfpAnalyzeRequest>,
): Promise<void> {
  const request = event.data;
  if (request?.type !== 'analyze') return;
  try {
    const runtime = await getRuntime();
    const result = await analyzeWithVfpRuntime(
      runtime,
      request.pcm,
      request.sampleRate,
    );
    scope.postMessage({ type: 'result', result });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

scope.onmessage = (event: MessageEvent<VfpAnalyzeRequest>): void => {
  void handleMessage(event);
};
