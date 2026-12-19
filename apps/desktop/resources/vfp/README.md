# VFP 模型资产（Pitchee VFP）

随安装包分发的本地推理模型，运行期只读本地文件、不联网。

- 来源：GitHub `Project-Pitchee/Core`（`models/`，commit `cbee33f`，0.5.0；清单版本 `2026-10-ncnn-fp16`）。
- 许可证：PitcheeCore 及项目训练的模型为 **GNU GPL v3.0（GPL-3.0-only）**，见 `LICENSE-PitcheeCore-GPL-3.0.txt`；SwiftF0 为 MIT（`models/SWIFT_F0_LICENSE`）。对外分发前须满足 GPL v3。
- 校验：`models/manifest.json` 记录 sha256；[`docs/ideas/ai-voice-analysis.md`](../../../../docs/ideas/ai-voice-analysis.md) 记录了验证方法与已知误差。
- 用途：女性化参考分（音色分 VFP、自然度、F0 与综合分）；分数只是训练参考，不是医学评估。
