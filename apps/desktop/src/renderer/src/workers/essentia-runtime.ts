import type { EssentiaInstance } from '../lib/analysis-engine';

type EssentiaCoreModule = {
  default: new (wasm: unknown) => EssentiaInstance;
};

type EssentiaWasmModule = {
  EssentiaWASM: unknown;
};

let enginePromise: Promise<EssentiaInstance> | null = null;

async function loadEssentia(): Promise<EssentiaInstance> {
  // essentia.js 必须按原始 ESM 文件从同源静态路径加载：直接被打包进 worker 后，
  // Rolldown 处理过的 Emscripten 产物会在部分调用上抛异常。
  const base = import.meta.env.DEV
    ? '/essentia/'
    : new URL('../essentia/', self.location.href).href;
  const core = (await import(
    /* @vite-ignore */ base + 'essentia.js-core.es.js'
  )) as EssentiaCoreModule;
  const wasm = (await import(
    /* @vite-ignore */ base + 'essentia-wasm.es.js'
  )) as EssentiaWasmModule;
  return new core.default(wasm.EssentiaWASM);
}

export function getEssentiaEngine(): Promise<EssentiaInstance> {
  if (enginePromise === null) {
    enginePromise = loadEssentia().catch((error: unknown) => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}
