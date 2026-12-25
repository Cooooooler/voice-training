import type {
  FemininityAnalysisResult,
  SampleWindow,
} from '@vt/core/femininity';
import {
  VFP_BATCH_SIZE,
  VFP_EMBEDDING_DIM,
  VFP_FEATURE_FRAMES,
  VFP_SAMPLE_RATE,
  buildFemininityResult,
  buildNaturalnessFeatures,
  buildNaturalnessWindowFeatures,
  buildSpeechWindows,
  clampNaturalnessScore,
  finalizeVad,
  resampleMonoTo16k,
  summarizeSwiftF0,
} from '@vt/core/femininity';

/** 与 /vfp/models 下的文件一一对应（vfpRuntimePlugin 白名单） */
export const VFP_MODEL_FILES = [
  'ECAPAFrontend.onnx',
  'ECAPA.onnx',
  'VFPHead.onnx',
  'Naturalness.onnx',
  'SileroVAD.onnx',
  'SwiftF0.onnx',
] as const;

const SILERO_WINDOW = 512;
const SILERO_CONTEXT = 64;
const SILERO_STATE_SIZE = 2 * 128;

type OrTensors = Record<
  string,
  { data: Float32Array; dims: readonly number[] }
>;

interface OrtSessionLike {
  run(feeds: Record<string, unknown>): Promise<OrTensors>;
}

interface OrtModuleLike {
  env: { wasm: { wasmPaths?: string; numThreads?: number; proxy?: boolean } };
  Tensor: new (
    type: 'float32' | 'int64',
    data: Float32Array | BigInt64Array,
    dims: readonly number[],
  ) => unknown;
  InferenceSession: {
    create(
      path: string,
      options?: { executionProviders?: string[] },
    ): Promise<OrtSessionLike>;
  };
}

export interface VfpRuntime {
  ort: OrtModuleLike;
  sessions: {
    silero: OrtSessionLike;
    frontend: OrtSessionLike;
    ecapa: OrtSessionLike;
    vfpHead: OrtSessionLike;
    naturalness: OrtSessionLike;
    swiftF0: OrtSessionLike;
  };
}

/**
 * 加载静态托管的 onnxruntime-web（不进打包，模型与 wasm 由 vfpRuntimePlugin 提供）。
 * baseUrl 形如 /vfp/（dev）或 file://.../renderer/vfp/（打包后）。
 */
export async function loadVfpRuntime(baseUrl: string): Promise<VfpRuntime> {
  const ortModule = (await import(
    /* @vite-ignore */ baseUrl + 'ort/ort.wasm.bundle.min.mjs'
  )) as { default?: OrtModuleLike } & OrtModuleLike;
  const ort: OrtModuleLike = ortModule.default ?? ortModule;
  ort.env.wasm.wasmPaths = baseUrl + 'ort/';
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  const create = (file: string): Promise<OrtSessionLike> =>
    ort.InferenceSession.create(baseUrl + 'models/' + file, {
      executionProviders: ['wasm'],
    });
  const [ecapaFrontend, ecapa, vfpHead, naturalness, silero, swiftF0] =
    await Promise.all([
      create('ECAPAFrontend.onnx'),
      create('ECAPA.onnx'),
      create('VFPHead.onnx'),
      create('Naturalness.onnx'),
      create('SileroVAD.onnx'),
      create('SwiftF0.onnx'),
    ]);
  return {
    ort,
    sessions: {
      silero,
      frontend: ecapaFrontend,
      ecapa,
      vfpHead,
      naturalness,
      swiftF0,
    },
  };
}

function floatTensor(
  ort: OrtModuleLike,
  data: Float32Array,
  dims: readonly number[],
): unknown {
  return new ort.Tensor('float32', data, dims);
}

/** Silero VAD 逐窗概率（512 窗 + 64 上下文，状态 2×1×128） */
async function sileroProbabilities(
  runtime: VfpRuntime,
  signal: Float32Array,
): Promise<number[]> {
  const { ort, sessions } = runtime;
  let state = new Float32Array(SILERO_STATE_SIZE);
  let context = new Float32Array(SILERO_CONTEXT);
  const probabilities: number[] = [];
  for (let start = 0; start < signal.length; start += SILERO_WINDOW) {
    const input = new Float32Array(SILERO_WINDOW + SILERO_CONTEXT);
    input.set(context, 0);
    for (let i = 0; i < SILERO_WINDOW; i++) {
      const source = start + i;
      input[SILERO_CONTEXT + i] = source < signal.length ? signal[source] : 0;
    }
    const nextContext = input.slice(input.length - SILERO_CONTEXT);
    const outputs = await sessions.silero.run({
      input: floatTensor(ort, input, [1, SILERO_WINDOW + SILERO_CONTEXT]),
      state: floatTensor(ort, state, [2, 1, 128]),
      sr: new ort.Tensor(
        'int64',
        BigInt64Array.from([BigInt(VFP_SAMPLE_RATE)]),
        [],
      ),
    });
    probabilities.push(outputs.output.data[0]);
    state = new Float32Array(outputs.stateN.data);
    context = nextContext;
  }
  return probabilities;
}

/** ECAPA 前端 + 编码器：同一长度的窗按 8 条一批，帧数统一到 150（长裁短补零） */
async function embedWindows(
  runtime: VfpRuntime,
  signal: Float32Array,
  windows: readonly SampleWindow[],
): Promise<Float32Array[]> {
  const { ort, sessions } = runtime;
  const embeddings = new Array<Float32Array>(windows.length);
  const groups = new Map<number, number[]>();
  windows.forEach((window, index) => {
    const list = groups.get(window.length) ?? [];
    list.push(index);
    groups.set(window.length, list);
  });
  for (const [length, indices] of groups) {
    for (let batch = 0; batch < indices.length; batch += VFP_BATCH_SIZE) {
      const real = Math.min(VFP_BATCH_SIZE, indices.length - batch);
      const waveforms = new Float32Array(VFP_BATCH_SIZE * length);
      for (let j = 0; j < real; j++) {
        const window = windows[indices[batch + j]];
        const end = Math.min(window.start + length, signal.length);
        waveforms.set(signal.subarray(window.start, end), j * length);
      }
      const frontend = await sessions.frontend.run({
        waveforms: floatTensor(ort, waveforms, [VFP_BATCH_SIZE, length]),
      });
      const frames = frontend.features.dims[1];
      const featureCount = frontend.features.dims[2];
      const canonical = new Float32Array(
        VFP_BATCH_SIZE * VFP_FEATURE_FRAMES * featureCount,
      );
      const copyFrames = Math.min(frames, VFP_FEATURE_FRAMES);
      for (let j = 0; j < VFP_BATCH_SIZE; j++) {
        const sourceOffset = j * frames * featureCount;
        const targetOffset = j * VFP_FEATURE_FRAMES * featureCount;
        canonical.set(
          frontend.features.data.subarray(
            sourceOffset,
            sourceOffset + copyFrames * featureCount,
          ),
          targetOffset,
        );
      }
      const encoded = await sessions.ecapa.run({
        features: floatTensor(ort, canonical, [
          VFP_BATCH_SIZE,
          VFP_FEATURE_FRAMES,
          featureCount,
        ]),
      });
      const dim = encoded.embeddings.dims[1];
      for (let j = 0; j < real; j++) {
        embeddings[indices[batch + j]] = encoded.embeddings.data.slice(
          j * dim,
          (j + 1) * dim,
        );
      }
    }
  }
  return embeddings;
}

async function vfpProbabilities(
  runtime: VfpRuntime,
  embeddings: readonly Float32Array[],
): Promise<number[]> {
  const { ort, sessions } = runtime;
  const probabilities: number[] = [];
  for (let batch = 0; batch < embeddings.length; batch += VFP_BATCH_SIZE) {
    const real = Math.min(VFP_BATCH_SIZE, embeddings.length - batch);
    const input = new Float32Array(VFP_BATCH_SIZE * VFP_EMBEDDING_DIM);
    for (let j = 0; j < real; j++) {
      input.set(
        embeddings[batch + j].subarray(0, VFP_EMBEDDING_DIM),
        j * VFP_EMBEDDING_DIM,
      );
    }
    const out = await sessions.vfpHead.run({
      embeddings: floatTensor(ort, input, [VFP_BATCH_SIZE, VFP_EMBEDDING_DIM]),
    });
    for (let j = 0; j < real; j++)
      probabilities.push(out.probabilities.data[j]);
  }
  return probabilities;
}

async function naturalnessScores(
  runtime: VfpRuntime,
  embeddings: readonly Float32Array[],
): Promise<{ score: number; windows: number[] }> {
  const { ort, sessions } = runtime;
  const { features, standardDeviation } = buildNaturalnessFeatures(embeddings);
  const globalOut = await sessions.naturalness.run({
    features: floatTensor(ort, features, [1, VFP_EMBEDDING_DIM * 2]),
  });
  const score = clampNaturalnessScore(globalOut.naturalness_score.data[0]);
  if (embeddings.length === 0) return { score, windows: [] };
  const batch = new Float32Array(embeddings.length * VFP_EMBEDDING_DIM * 2);
  embeddings.forEach((embedding, index) => {
    batch.set(
      buildNaturalnessWindowFeatures(embedding, standardDeviation),
      index * VFP_EMBEDDING_DIM * 2,
    );
  });
  const windowOut = await sessions.naturalness.run({
    features: floatTensor(ort, batch, [
      embeddings.length,
      VFP_EMBEDDING_DIM * 2,
    ]),
  });
  const windows: number[] = [];
  for (let i = 0; i < embeddings.length; i++) {
    windows.push(clampNaturalnessScore(windowOut.naturalness_score.data[i]));
  }
  return { score, windows };
}

/** 跑完整的本地女性化分析：16k 重采样 → VAD → SwiftF0 → VFP → 自然度 → 综合分 */
export async function analyzeWithVfpRuntime(
  runtime: VfpRuntime,
  pcm: Float32Array,
  sampleRate: number,
): Promise<FemininityAnalysisResult> {
  const signal = resampleMonoTo16k(pcm, sampleRate);
  if (signal.length === 0) throw new Error('录音为空');
  const probabilities = await sileroProbabilities(runtime, signal);
  const vad = finalizeVad(signal, probabilities);
  const windows = buildSpeechWindows(signal.length, vad.segments);
  if (windows.length === 0) throw new Error('没有检测到可用的语音');
  const { ort, sessions } = runtime;

  const f0Input = signal.length < 256 ? new Float32Array(256) : signal;
  if (signal.length < 256) f0Input.set(signal);
  const f0Out = await sessions.swiftF0.run({
    input_audio: floatTensor(ort, f0Input, [1, f0Input.length]),
  });
  const f0 = summarizeSwiftF0(
    f0Out.pitch_hz.data,
    f0Out.confidence.data,
    signal.length,
  );

  const embeddings = await embedWindows(runtime, signal, windows);
  const vfp = await vfpProbabilities(runtime, embeddings);
  const naturalness = await naturalnessScores(runtime, embeddings);
  return buildFemininityResult({
    vad,
    f0,
    windows,
    vfpProbabilities: vfp,
    naturalnessWindows: naturalness.windows,
    naturalnessScore: naturalness.score,
  });
}
