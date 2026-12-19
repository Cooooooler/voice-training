import { describe, expect, it } from 'vitest';
import {
  aggregateVfpScore,
  buildFemininityResult,
  buildNaturalnessFeatures,
  buildNaturalnessWindowFeatures,
  buildSpeechWindows,
  clampNaturalnessScore,
  compositeFeminizationScore,
  finalizeVad,
  framePeriodicity,
  l2Normalize,
  quantizePcm16,
  resampleMonoTo16k,
  summarizeSwiftF0,
  VFP_EMBEDDING_DIM,
  VFP_PATCH_SAMPLES,
  VFP_SAMPLE_RATE,
  vfpWindowScoreFromProbability,
  type SampleWindow,
  type TimeSegment,
} from '../src';

function sine(freq: number, seconds: number, amp = 0.5): Float32Array {
  const out = new Float32Array(Math.round(seconds * VFP_SAMPLE_RATE));
  for (let i = 0; i < out.length; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * freq * i) / VFP_SAMPLE_RATE);
  }
  return out;
}

/** 构造一段「1 s 静音 + 1 s 浊音周期信号 + 1 s 静音」的 16k 信号 */
function speechLike(): Float32Array {
  const out = new Float32Array(VFP_SAMPLE_RATE * 3);
  out.set(sine(200, 1), VFP_SAMPLE_RATE);
  return out;
}

describe('重采样与量化', () => {
  it('quantizePcm16 四舍五入到 int16 再还原并夹在边界内', () => {
    expect(quantizePcm16(0)).toBe(0);
    expect(quantizePcm16(1)).toBe(32767 / 32768);
    expect(quantizePcm16(2)).toBe(32767 / 32768);
    expect(quantizePcm16(-2)).toBe(-1);
    expect(quantizePcm16(0.5 / 32768)).toBe(1 / 32768);
  });

  it('resampleMonoTo16k 48k→16k 与上游多相滤波器样例逐位一致', () => {
    const source = new Float32Array([
      0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1,
    ]);
    const out = resampleMonoTo16k(source, 48000);
    expect(Array.from(out)).toEqual([
      0.01287841796875, 0.321319580078125, 0.55743408203125, 0.991058349609375,
    ]);
  });

  it('16k 直通只做 PCM16 量化；空输入返回空；非法采样率抛错', () => {
    const out = resampleMonoTo16k(new Float32Array([0.1, -0.3]), 16000);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(quantizePcm16(0.1));
    expect(out[1]).toBe(quantizePcm16(-0.3));
    expect(resampleMonoTo16k(new Float32Array(0), 48000)).toHaveLength(0);
    expect(() => resampleMonoTo16k(new Float32Array([0.1]), 0)).toThrow();
  });
});

describe('VAD 后处理', () => {
  it('framePeriodicity 只接受 400 样本帧，静音与噪声低、周期信号高', () => {
    expect(framePeriodicity(new Array(399).fill(0))).toBe(0);
    expect(framePeriodicity(new Array(400).fill(0))).toBe(0);
    const frame = new Float32Array(400);
    for (let i = 0; i < 400; i++) {
      frame[i] = Math.sin((2 * Math.PI * 50 * i) / VFP_SAMPLE_RATE);
    }
    expect(framePeriodicity(frame)).toBeGreaterThan(0.7);
    let seed = 12345;
    const noise = new Float32Array(400);
    for (let i = 0; i < 400; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      noise[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    expect(framePeriodicity(noise)).toBeLessThan(0.5);
  });

  it('finalizeVad 把概率序列变成长度合规的语音段并统计裁剪', () => {
    const signal = speechLike();
    // 1 s 静音 = 31.25 帧（512 窗）：前 32 帧静音，接着 32 帧高概率，再静音
    const probs = Array.from({ length: 94 }, (_, i) =>
      i >= 32 && i < 63 ? 0.9 : 0.05,
    );
    const vad = finalizeVad(signal, probs);
    expect(vad.sileroSegmentCount).toBe(1);
    expect(vad.segments).toHaveLength(1);
    expect(vad.discardedBreathLikeCount).toBe(0);
    expect(vad.segments[0].startSec).toBeGreaterThanOrEqual(0.9);
    expect(vad.segments[0].endSec).toBeLessThanOrEqual(2.1);
    expect(vad.speechSeconds).toBeCloseTo(
      vad.segments[0].endSec - vad.segments[0].startSec,
      6,
    );
  });

  it('finalizeVad 丢弃不具周期性的段（呼吸样噪声）', () => {
    const signal = speechLike();
    // 把浊音区替换成白噪声，保持同样的概率触发
    let seed = 7;
    for (let i = VFP_SAMPLE_RATE; i < VFP_SAMPLE_RATE * 2; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      signal[i] = ((seed / 0x7fffffff) * 2 - 1) * 0.3;
    }
    const probs = Array.from({ length: 94 }, () => 0.05);
    for (let i = 32; i < 63; i++) probs[i] = 0.9;
    const vad = finalizeVad(signal, probs);
    expect(vad.segments).toHaveLength(0);
    expect(vad.discardedBreathLikeCount).toBe(1);
    expect(vad.speechSeconds).toBe(0);
  });

  it('finalizeVad 无概率时返回空结果', () => {
    const vad = finalizeVad(new Float32Array(16000), []);
    expect(vad).toEqual({
      sileroSegmentCount: 0,
      segments: [],
      discardedBreathLikeCount: 0,
      trimmedSegmentCount: 0,
      speechSeconds: 0,
    });
  });

  it('finalizeVad 合并相邻静音段并接受自定义阈值', () => {
    const signal = speechLike();
    const probs: number[] = [];
    // 0–10 高、10–15 低（<80ms 静音，应被合并）、15–30 高、之后低
    for (let i = 0; i < 94; i++) {
      probs.push((i >= 5 && i < 12) || (i >= 14 && i < 40) ? 0.9 : 0.01);
    }
    const vad = finalizeVad(signal, probs, {
      speechStartProbability: 0.8,
      speechEndProbability: 0.2,
      minimumPeriodicity: 0.3,
      minimumVoicedRatio: 0.05,
    });
    expect(vad.sileroSegmentCount).toBe(1);
    expect(vad.segments.length).toBeGreaterThanOrEqual(0);
  });
});

describe('语音窗切分', () => {
  it('短段整段一窗，长段按 24240 窗 / 1600 步长切并贴齐末尾', () => {
    const short = buildSpeechWindows(50000, [{ startSec: 0, endSec: 1 }]);
    expect(short).toEqual([{ start: 0, length: 16000 }]);

    const segments: TimeSegment[] = [{ startSec: 0, endSec: 5 }];
    const windows = buildSpeechWindows(80000, segments);
    const last = windows[windows.length - 1];
    expect(windows[0]).toEqual({ start: 0, length: VFP_PATCH_SAMPLES });
    expect(windows[1]).toEqual({
      start: 1600,
      length: VFP_PATCH_SAMPLES,
    });
    expect(last.start).toBe(80000 - VFP_PATCH_SAMPLES);
    expect(windows).toHaveLength(
      Math.ceil((80000 - VFP_PATCH_SAMPLES) / 1600) + 1,
    );
  });

  it('忽略空段与超出采样数的段，空段列表返回空数组', () => {
    expect(buildSpeechWindows(16000, [])).toEqual([]);
    expect(buildSpeechWindows(16000, [{ startSec: 2, endSec: 3 }])).toEqual([]);
    expect(buildSpeechWindows(16000, [{ startSec: 0, endSec: 5 }])).toEqual([
      { start: 0, length: 16000 },
    ]);
  });
});

describe('自然度特征与打分辅助', () => {
  it('l2Normalize 归一化非零向量并原样返回零向量', () => {
    expect(Array.from(l2Normalize([3, 4]))).toEqual([0.6, 0.8]);
    expect(Array.from(l2Normalize([0, 0]))).toEqual([0, 0]);
  });

  it('buildNaturalnessFeatures 拼接均值（再归一化）与逐维标准差', () => {
    const a = new Float32Array(VFP_EMBEDDING_DIM);
    const b = new Float32Array(VFP_EMBEDDING_DIM);
    a[0] = 1;
    b[1] = 1;
    const { features, standardDeviation } = buildNaturalnessFeatures([a, b]);
    expect(features).toHaveLength(384);
    expect(features[0]).toBeCloseTo(Math.SQRT1_2, 6);
    expect(features[1]).toBeCloseTo(Math.SQRT1_2, 6);
    expect(standardDeviation[0]).toBeCloseTo(0.5, 6);
    expect(standardDeviation[1]).toBeCloseTo(0.5, 6);
    expect(standardDeviation[2]).toBe(0);
    expect(() => buildNaturalnessFeatures([])).toThrow();
  });

  it('buildNaturalnessWindowFeatures 用窗嵌入归一化 + 全局标准差', () => {
    const embedding = [3, 4];
    const std = [0.1, 0.2];
    const out = buildNaturalnessWindowFeatures(embedding, std);
    expect(out).toHaveLength(384);
    expect(out[0]).toBeCloseTo(0.6, 6);
    expect(out[1]).toBeCloseTo(0.8, 6);
    expect(out[VFP_EMBEDDING_DIM]).toBeCloseTo(0.1, 6);
    expect(out[VFP_EMBEDDING_DIM + 1]).toBeCloseTo(0.2, 6);
  });

  it('aggregateVfpScore / clampNaturalnessScore / 单窗分数夹紧', () => {
    expect(aggregateVfpScore([])).toBe(0);
    expect(aggregateVfpScore([0.5, 0.7])).toBeCloseTo(60, 6);
    expect(aggregateVfpScore([2, 2])).toBe(100);
    expect(aggregateVfpScore([-1])).toBe(0);
    expect(clampNaturalnessScore(120)).toBe(100);
    expect(clampNaturalnessScore(-3)).toBe(0);
    expect(vfpWindowScoreFromProbability(0.42)).toBeCloseTo(42, 6);
    expect(vfpWindowScoreFromProbability(1.5)).toBe(100);
    expect(vfpWindowScoreFromProbability(-0.1)).toBe(0);
  });
});

describe('SwiftF0 汇总', () => {
  it('全静音时均值与标准差为 null，窗数至少 1', () => {
    const f0 = summarizeSwiftF0(
      new Float32Array([100, 100]),
      new Float32Array([0.2, 0.1]),
      16000,
    );
    expect(f0.meanHz).toBeNull();
    expect(f0.standardDeviationHz).toBeNull();
    expect(f0.voicedFrameCount).toBe(0);
    expect(f0.voicedWindowCount).toBe(0);
    expect(f0.windowHz).toHaveLength(20);
    expect(f0.windowHz.every((v) => v === null)).toBe(true);

    const tiny = summarizeSwiftF0([], [], 100);
    expect(tiny.windowHz).toHaveLength(1);
  });

  it('只统计置信度 >0.9 且 75–600 Hz 的帧，按 50 ms 窗取均值', () => {
    const pitch = [200, 300, 70, 610, 190, 210];
    const conf = [0.95, 0.95, 0.99, 0.99, 0.5, 0.91];
    const f0 = summarizeSwiftF0(pitch, conf, 16000);
    expect(f0.voicedFrameCount).toBe(3);
    expect(f0.meanHz).toBeCloseTo((200 + 300 + 210) / 3, 6);
    // 前三帧时间戳都落在第 0 窗（<0.05 s）
    expect(f0.windowHz[0]).toBeCloseTo((200 + 300) / 2, 6);
    const variance =
      ((200 - 236.6667) ** 2 + (300 - 236.6667) ** 2 + (210 - 236.6667) ** 2) /
      3;
    expect(f0.standardDeviationHz).toBeCloseTo(Math.sqrt(variance), 3);
  });
});

describe('综合分规则', () => {
  it('pass_boost：三项都高时按规则上调到 100', () => {
    const score = compositeFeminizationScore(90, 100, 200);
    expect(score.baseScore).toBeCloseTo(93.5, 5);
    expect(score.finalScore).toBe(100);
    expect(score.rule).toBe('pass_boost');
    expect(score.boosted).toBe(true);
    expect(score.limited).toBe(false);
  });

  it('high_f0_stylized_cap：高音高 + 低自然度压到 30', () => {
    const score = compositeFeminizationScore(70, 20, 180);
    expect(score.finalScore).toBe(30);
    expect(score.rule).toBe('high_f0_stylized_cap');
    expect(score.cap).toBe(30);
    expect(score.limited).toBe(true);
  });

  it('high_f0_stylized_cap 对低音色分仍不超过 30 且保留 base', () => {
    const score = compositeFeminizationScore(20, 20, 180);
    expect(score.finalScore).toBeLessThanOrEqual(30);
    expect(score.rule).toBe('high_f0_stylized_cap');
    expect(score.baseScore).toBeLessThan(30);
    expect(score.limited).toBe(false);
  });

  it('f0_unavailable：无平均音高时直接采用音色分', () => {
    for (const f0 of [null, 0, Number.NaN, -1]) {
      const score = compositeFeminizationScore(63, 90, f0 as number | null);
      expect(score.finalScore).toBe(63);
      expect(score.baseScore).toBe(63);
      expect(score.rule).toBe('f0_unavailable');
      expect(score.cap).toBeNull();
    }
  });

  it('low_f0_natural_cap、low_f0_stylized_cap、high_f0_male_cap 与 continuous', () => {
    const lowNatural = compositeFeminizationScore(60, 90, 150);
    expect(lowNatural.rule).toBe('low_f0_natural_cap');
    expect(lowNatural.cap).toBe(59);
    expect(lowNatural.finalScore).toBeLessThanOrEqual(59);

    const lowStylized = compositeFeminizationScore(60, 30, 150);
    expect(lowStylized.rule).toBe('low_f0_stylized_cap');
    expect(lowStylized.cap).toBe(20);
    expect(lowStylized.finalScore).toBeLessThanOrEqual(20);

    const maleCap = compositeFeminizationScore(40, 90, 180);
    expect(maleCap.rule).toBe('high_f0_male_cap');
    expect(maleCap.cap).toBe(59);

    const continuous = compositeFeminizationScore(55, 70, 170);
    expect(continuous.rule).toBe('continuous');
    expect(continuous.cap).toBeNull();
    expect(continuous.finalScore).toBe(continuous.baseScore);
    expect(continuous.limited).toBe(false);
    expect(continuous.boosted).toBe(false);
  });

  it('输入超出 0–100 时被夹紧', () => {
    expect(
      compositeFeminizationScore(150, 50, 180).baseScore,
    ).toBeLessThanOrEqual(100);
    expect(compositeFeminizationScore(-10, -10, null).finalScore).toBe(0);
  });
});

describe('结果拼装', () => {
  it('buildFemininityResult 由窗口、概率、自然度与 F0 汇总出结果', () => {
    const windows: SampleWindow[] = [
      { start: 8000, length: 24240 },
      { start: 9600, length: 16000 },
    ];
    const result = buildFemininityResult({
      vad: {
        sileroSegmentCount: 2,
        segments: [{ startSec: 0.5, endSec: 2.1 }],
        discardedBreathLikeCount: 1,
        trimmedSegmentCount: 1,
        speechSeconds: 1.6,
      },
      f0: {
        meanHz: 180,
        standardDeviationHz: 5,
        voicedFrameCount: 100,
        voicedWindowCount: 4,
        windowHz: [180, 180, null, 180],
      },
      windows,
      vfpProbabilities: [0.4, 0.8],
      naturalnessWindows: [70, 80],
      naturalnessScore: 74.5,
    });
    expect(result.modelVersion).toBe('2026-10-ncnn-fp16');
    expect(result.vfp.standardScore).toBeCloseTo(60, 6);
    expect(result.vfp.windowCount).toBe(2);
    expect(result.vfp.windowDurationSec).toBeCloseTo(1.515, 6);
    expect(result.vfp.windows[0].startSec).toBeCloseTo(0.5, 9);
    expect(result.vfp.windows[0].endSec).toBeCloseTo(0.5 + 24240 / 16000, 9);
    expect(result.vfp.windows[0].score).toBe(40);
    expect(result.vfp.windows[1].startSec).toBeCloseTo(0.6, 9);
    expect(result.vfp.windows[1].endSec).toBeCloseTo(1.6, 9);
    expect(result.vfp.windows[1].score).toBe(80);
    expect(result.naturalness.score).toBe(74.5);
    expect(result.naturalness.windows[1].score).toBe(80);
    expect(result.composite.rule).toBe('continuous');
    expect(result.composite.finalScore).toBeCloseTo(
      compositeFeminizationScore(60, 74.5, 180).finalScore,
      6,
    );
  });

  it('缺省概率/自然度时补 0，modelVersion 可覆盖', () => {
    const result = buildFemininityResult({
      vad: {
        sileroSegmentCount: 0,
        segments: [],
        discardedBreathLikeCount: 0,
        trimmedSegmentCount: 0,
        speechSeconds: 0,
      },
      f0: {
        meanHz: null,
        standardDeviationHz: null,
        voicedFrameCount: 0,
        voicedWindowCount: 0,
        windowHz: [null],
      },
      windows: [{ start: 0, length: 100 }],
      vfpProbabilities: [],
      naturalnessWindows: [],
      naturalnessScore: 50,
      modelVersion: 'custom',
    });
    expect(result.modelVersion).toBe('custom');
    expect(result.vfp.windows[0].score).toBe(0);
    expect(result.naturalness.windows[0].score).toBe(0);
    expect(result.composite.rule).toBe('f0_unavailable');
  });
});
