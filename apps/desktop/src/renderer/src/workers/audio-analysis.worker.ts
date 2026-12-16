import { analyzePcm, type EssentiaInstance } from '../lib/analysis-engine';
import type { AnalysisReply, AnalyzeRequest } from './analysis-protocol';

let engine: EssentiaInstance | null = null;

/**
 * essentia.js 必须按原始 ESM 文件从同源静态路径加载：直接被打包进 worker 后，
 * Rolldown 处理过的 Emscripten 产物会在 HarmonicPeaks 等调用上抛异常。
 * 文件由 electron.vite.config.ts 的 essentiaRuntimePlugin 提供（dev 中间件 / build 拷贝）。
 */
async function getEngine(): Promise<EssentiaInstance> {
  if (engine !== null) return engine;
  const base = import.meta.env.DEV
    ? '/essentia/'
    : new URL('../essentia/', self.location.href).href;
  const core = (await import(
    /* @vite-ignore */ base + 'essentia.js-core.es.js'
  )) as { default: new (wasm: unknown) => EssentiaInstance };
  const wasm = (await import(
    /* @vite-ignore */ base + 'essentia-wasm.es.js'
  )) as { EssentiaWASM: unknown };
  engine = new core.default(wasm.EssentiaWASM);
  return engine;
}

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
    const instance = await getEngine();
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
