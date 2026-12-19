/**
 * 测试替身：模拟静态托管的 onnxruntime-web 入口（ort.wasm.bundle.min.mjs）。
 * 只保留 loadVfpRuntime 用到的 env / Tensor / InferenceSession.create。
 */
const makeSession = (file) => ({
  file,
  run: async () => ({}),
});

const ort = {
  env: { wasm: {} },
  Tensor: class {},
  InferenceSession: {
    create: async (path) => makeSession(path),
  },
};

export default ort;
