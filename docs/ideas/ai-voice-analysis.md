# 想法 · AI 声音分析（女性化程度）

- 状态：**已实现**（2026-12-20）；WASM 管线与上游基准的对照验证见 §3.5
- 相关：`docs/design-system.md`、`docs/components.md`、`训练手册.md`、`apps/desktop/src/renderer/src/lib/analysis-engine.ts`、`apps/desktop/src/renderer/src/components/analysis/AnalysisReport.tsx`

## 1 目标

在现有的本地声音分析（essentia.js：音高 / 谐波 / 音量 / 声谱）之上，增加一个针对跨性别男声训练女声的「女性化参考分」：

- 用**本地神经网络模型**给出一段录音的听感参考（0–100 连续分），并给出自然度参考；
- 用**公开声学研究的参考区间**给声学分项（音高、共鸣平衡、气声/亮度等）打分，作为可解释的辅助；
- 结果放进现有 `AnalysisReport` / `AudioAnalysisDrawer`，不新增页面。

红线不变：运行期全本地、无上传、不联网；文案不得宣称医疗效果，固定标注「训练参考，非医学评估」。

## 2 已定决策

| # | 决策 | 结论 | 备注 |
| --- | --- | --- | --- |
| 1 | 女性化程度怎么算 | 本地神经网络模型为主 | 用户明确「不在乎资源大小，只在乎效果准确性」 |
| 2 | 评分基准 | 公开声学研究的参考区间做启发式基准 | 分数是训练参考，不是诊断 |
| 3 | 分析对象 | 固定朗读文本录音为主，自由说话可选 | 基线沿用 `AssessRecorder` 与 `BASELINE_SCRIPT`；任何已有录音都可点开分析 |
| 4 | 呈现位置 | 扩展现有分析报告 `AnalysisReport` | 新增分项与综合分面板，不新增页面 |
| 5 | 主模型 | **Pitchee VFP** | 中文 + 跨性别听感校准 + 连续音色分 |
| 6 | 后续可选 | `danhcao/dkvideo-voice-gender`（wav2vec2 int8）作为辅助对照 | 许可证宽松，单模型，二分类 P(female) |
| 7 | 综合分 | **原样复刻**上游 feminization 规则（含 165 Hz 门槛与上限） | 已验证 JS 复刻与上游 C++ 输出一致；任一子分缺失时按上游 `f0_unavailable` 回退到 VFP 分 |
| 8 | 逐窗分数 | 结果里保留 `vfp` / 自然度逐窗数据；首版界面只显示聚合分与分项 | 时间轴图作为后续增强 |
| 9 | 推理运行时 | `onnxruntime-web`（WASM，MIT） | 已验证 6 个模型全部可加载并在 JS 里跑通全管线 |
| 10 | 许可证 | 先做 Pitchee（GPL-3.0-only） | 用户已选「先做 Pitchee VFP」；仅自用/本地运行无碍；**对外分发前**需按 GPL v3 处理分发物，或届时换 wav2vec2 |

## 3 主模型：Pitchee VFP

来源：GitHub `Project-Pitchee/Core`（`models/` 下 6 个 ONNX，`src/analyzer.cpp` 为管线，版本 `0.5.0`，模型清单 `models/manifest.json` 版本 `2026-10-ncnn-fp16`），
移动端应用 `Project-Pitchee/Pitchee-Android`。论文背景：Voice Passing（Doukhan 等，Interspeech 2023，VFP）。

### 3.1 为什么是它

- 训练数据是**中文普通话**（AISHELL-3）：84 位说话人（42 女 / 42 男）、33,382 条朗读语音，按说话人划分。
- 在 45 段跨性别女性录音上做了听感校准（31 位听众、每段 31 份评分、共 1,395 份），等渗回归后输出 0–100 的连续**音色分**（VFP）。
- 公开指标：开发集女/男准确率各 100%；样本内校准 R² 0.8039，留一录音校准 R² 0.7082；校准输出范围 0–96.875（有上限）。
- 另有**自然度模型**（真实跨性别录音 121 段训练，识别挤压声 / 假声），可以提示「频高但听起来像装的 / 挤的」。
- 对比：其余候选（`JaesungHuh/voice-gender-classifier` ECAPA-TDNN、`danhcao/dkvideo-voice-gender` wav2vec2、`Xenova/wav2vec2-large-xlsr-53-gender-recognition` 等）本质都是英文为主的「听感男/女」二分类，跨性别中文嗓音属于分布外，不能直接当女性化程度。

### 3.2 许可证

- `Project-Pitchee/Core` 的 README：「PitcheeCore 和项目训练的模型 = **GNU GPL v3.0（GPL-3.0-only）**」。
- SwiftF0 模型与算法 MIT；Silero VAD MIT；SpeechBrain Apache-2.0；ONNX Runtime MIT；`onnxruntime-web` MIT。
- 本仓库目前没有 LICENSE 文件。**只自用或本地运行没有分发义务**；对外分发前必须满足 GPL v3，或换用 Apache-2.0 的 wav2vec2。
- 模型来源与哈希写进上游 `manifest.json`：引入时校验 sha256（见 §3.5 表）。

### 3.3 模型文件与输入输出（已用 onnxruntime 1.26 与 onnxruntime-web 1.31.1 检查）

| 文件 | 大小 | sha256（上游 manifest） | 输入 | 输出 |
| --- | --- | --- | --- | --- |
| `ECAPAFrontend.onnx` | 0.7 MB | `76fad551…` | `waveforms` float32 `[8, samples]`（16 kHz 单声道） | `features` `[8, frames, 80]` |
| `ECAPA.onnx` | 42.1 MB | `37779fcd…` | `features` `[8, frames, 80]` | `embeddings` `[8, 192]` |
| `VFPHead.onnx` | 3.6 MB | `0a127dd7…` | `embeddings` `[8, 192]` | `probabilities` `[8]`（女性化概率 0–1） |
| `Naturalness.onnx` | 5 KB | `57bdf4fb…` | `features` `[N, 384]` | `naturalness_score` `[N, 1]` |
| `SileroVAD.onnx` | 2.3 MB | `1a153a22…` | `input` `[1, 576]`、`state` `[2, 1, 128]`、`sr` int64 标量 | `output`、`stateN` |
| `SwiftF0.onnx` | 0.4 MB | `7e2390db…` | `input_audio` `[1, samples]` | `pitch_hz`、`confidence` |

算子集：ECAPA 系为 opset 18（Conv / BatchNormalization / If / Range 等，无自定义算子）；SileroVAD opset 16；SwiftF0 opset 20（含 `STFT`）。全部能同时在原生 ORT 与 `onnxruntime-web` WASM 上加载。

### 3.4 上游分析管线（`Project-Pitchee/Core/src/analyzer.cpp`，JS 复刻已跑通）

1. 输入 PCM 重采样到 16 kHz 单声道，并量化成 PCM16 再还原成 float（自然度模型对浮点差异敏感）。重采样是 FFmpeg swresample 风格的多相滤波器：Kaiser β=9、cutoff 0.97、32 抽头基准、最多 1024 相位、`quantize_pcm16`。**JS 移植与上游 `tests/resample_test.cpp` 的 48k→16k 样例逐位一致**。
2. Silero VAD：512 样本窗 + 64 样本上下文，state `[2,1,128]`，`sr=16000`；起止概率 0.6 / 0.3，最短语音与静音各 80 ms；然后在 400 样本窗 / 160 采样步上做周期性滤波，去掉呼吸样片段（阈值 0.50、浊音占比 ≥ 0.12，裁剪留 80 样本边）。
3. 语音窗：每段语音按 24,240 样本（= 1.515 s）切窗，步长 1,600 样本（100 ms）；不足 24,240 的段整段送入。
4. ECAPA 前端 + ECAPA：按 8 条一批推理；特征帧数统一到 150（长的裁、短的补零）；得到每条 192 维嵌入。
5. VFP：`VFPHead` 输出每条窗的女性化概率；`vfp_standard_score = 均值 × 100`；同时保留逐窗分数（时间轴）。
6. 自然度：每条嵌入先 L2 归一化，取「均值向量（再 L2 归一化）+ 逐维标准差」拼成 384 维，送入 `Naturalness.onnx`；聚合分用全局统计，逐窗分用窗嵌入 + 全局标准差。
7. 综合分（feminization 档，`src/scoring.cpp`）：
   - 无 F0：直接返回 VFP 标准分，规则 `f0_unavailable`；
   - 有 F0：`base = 100·(0.50·v + 0.20·n + 0.15·f + 0.15·v·n·f)`，其中 `v = VFP/100`，`n = clamp((自然度−40)/50, 0, 1)`，`f = clamp((F0−110)/90, 0, 1)`；
   - 命中 Pass：F0 > 165 且自然度 > 80 且 VFP > 50 时，`score = max(score, 60 + 40·min((F0−165)/25, (自然度−80)/20, (VFP−50)/30, 1))`；
   - 否则按条件套上限：F0>165 且自然度<50 → 30；F0≤165 且自然度≥50 → 59；F0≤165 且自然度<50 → 20；F0>165、自然度≥50、VFP<50 → 59。
8. F0 由 SwiftF0 给出（f0 范围 75–600 Hz、置信度 > 0.9），均值/标准差只统计浊音帧（时间戳 `(i·256+127.5)/16000`）。

### 3.5 已完成的验证（2026-12-20）

验证方式：用 zig 0.17.1 交叉编译上游 C++ Core（链接 ONNX Runtime C++ 1.24.2 Windows x64）得到原生 CLI，跑上游仓库自带的 10 条测试 WAV（全部 16 kHz PCM16，来自 `platform/android/benchmark/app/src/main/assets/test_audio/`）作为基准；再把同一套管线用 JS 在 `onnxruntime-web@1.31.1`（WASM，Node 22 下运行）复刻，逐项对比：

- **6 个模型全部能在 onnxruntime-web 加载并推理**（输入名与原生一致）；
- **句段与窗数完全一致**：10 条音频的 VAD 原始段数、保留段数、丢弃数、VFP 窗数（1 / 1 / 1 / 1 / 1 / 1 / 1 / 1 / 12 / 10）与窗起止时间全部对齐；
- **分数误差**（WASM 相对原生）：VFP 标准分最大 0.048（满分 100，其中 07 号 15.087 vs 15.039、09 号 55.891 vs 55.910；其余 < 0.001）；自然度最大 0.025（01 号 84.71 vs 84.73）；综合分最大 0.030；综合分规则 10/10 相同（`high_f0_male_cap` / `pass_boost` / `high_f0_stylized_cap` 等）。误差量级对分数展示无影响，来自 WASM 与原生浮点/线程实现的细微差别。
- **重采样移植**：JS 版对上游 `tests/resample_test.cpp` 的 48k→16k 样例输出 `[0.01287841796875, 0.321319580078125, 0.55743408203125, 0.991058349609375]`，逐位一致；立体声 16k 直通一致。注：10 条基准 WAV 都是 16 kHz，重采样路径只在单测样例上验证。
- 耗时观察：Node 下的 WASM（单线程）处理 3–9.5 秒音频，01 号 1.3 s、03/04 约 4.7 s、10 号（10 个窗）24 s；Electron 渲染进程的 WASM 多线程/WebGPU 下性能需在接入后实测。

## 4 声学分项（启发式，辅助解释）

直接复用现有 `VoiceAnalysisResult`（`apps/desktop/src/renderer/src/lib/analysis-engine.ts`）：

- 音高中位数 / P10 / P90：手册参考区间 165–220 Hz 舒适，P10 不低于 140 Hz（不是硬标准，中文女声平均低于英文）。
- 谐波：H1-H2（气声 vs 按压）、H1-H5 倾斜、1 kHz 上下能量平衡。
- 频谱形态：centroid / rolloff / flatness。
- 后续可加：句子语调跨度、句尾下降、语速/停顿（需要额外的逐帧逻辑）。

口径：分项分是**可解释的启发式参考**，与模型分并列展示、不混成一个数；综合分以模型分为主，分项用来说明「为什么低、可以练什么」。不宣称医疗效果。

## 5 接入方案（未实现）

- 依赖：新增 `onnxruntime-web`（WASM，MIT；`ort.wasm` 约 14.8 MB 的 `ort-wasm-simd-threaded.wasm`，另有 jsep/asyncify 变体按需取舍）；模型资产（约 49 MB）与 wasm 按现有 `essentiaRuntimePlugin` 的模式在构建期拷到 `out/renderer/`，开发期由中间件直出。CSP 已有 `wasm-unsafe-eval`，不需要放开网络域名或 `connect-src`；若用多线程 WASM，需确认 Electron 下 `SharedArrayBuffer` 的跨源隔离条件（`file://` 下可能只能单线程）。
- 线程：新增一个推理 Worker（或扩展现有 `audio-analysis.worker.ts` 的协议），PCM 不进主线程；报告结果是纯数据，便于缓存。解码后 AudioContext 的采样率（常见 44.1k/48k）必须走上文重采样到 16 kHz。
- 数据契约：结果类型放 `@vt/core`（纯函数），前端 `AnalysisReport` 增加「女性化参考分」区块；不碰 `VTState` / `VTApi` / IPC。
- 文案：明确「本地模型参考，非医学评估」；模型训练数据为中文朗读语料，自由说话可能有偏差。模型只输出听感倾向，不代表性别认同。
- 测试：纯逻辑（重采样、VAD 段与切窗、聚合、综合分规则）进 `@vt/core` 单测；Worker 与 UI 用 fixture 结果测；真实推理做一条手动/集成烟测（可用上游 10 条测试音频的基准值做回归，注意它们来自上游仓库、不入库或按 GPL 说明来源）。

## 6 后续可选：wav2vec2 辅助对照

- 模型：`danhcao/dkvideo-voice-gender`（Apache-2.0，122 MB int8，单文件 `onnx/model.onnx`），是 `prithivMLmods/Common-Voice-Gender-Detection-IND-En-ONNX`（Apache-2.0）的 int8 量化版。
- 输入 16 kHz 单声道 float32，标签 `0 = Female`、`1 = Male`，softmax 后给 P(female)；`preprocessor_config.json` 为 wav2vec2 特征提取（`do_normalize: true`）。
- 证据：作者在 FLEURS 中文 2 秒片段上测得干净 100%、5 dB 噪声 98–100%；但不是连续女性化分，跨性别声线无验证。
- 定位：只作为「二分类听感概率」的交叉参考；等 Pitchee VFP 接入稳定后再评估是否加入。

## 7 已确定与仍待验证

已确定：见 §2 决策表（模型、综合分口径、逐窗数据保留、运行时、许可证取舍、分析对象与呈现位置）。

仍待验证（实现期处理，不阻塞开工）：

- 在 Electron 渲染进程 Worker 里 `onnxruntime-web` WASM 的实际耗时与是否启用多线程（Node 单线程的计时见 §3.5）；必要时评估 WebGPU（jsep）或预加载模型会话。
- 长录音的窗数上限与推理时间提示（10 秒音频 10 个窗在 Node 单线程约 24 s，界面需要进度/耗时说明或限制分析时长）。
- 44.1k/48k 录音的解码重采样在真实录音上的数值与耗时（单测样例已验证）。

