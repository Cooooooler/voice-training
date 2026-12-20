import {
  analyzePcm as analyzePcmWithEngine,
  FRAME_SIZE,
  type EssentiaInstance,
} from '@/lib/analysis-engine';
import {
  analyzePcm,
  analyzeRecording,
  decodeRecordingBytes,
} from '@/lib/audio-analysis';
import type { AnalysisReply } from '@/workers/analysis-protocol';
import { installVt } from '@test/support/utils';
import { waitFor } from '@testing-library/react';
import { toDecibels, type VoiceAnalysisResult } from '@vt/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeWorker {
  static instances: FakeWorker[] = [];
  readonly url: URL | string;
  readonly options?: WorkerOptions;
  onmessage: ((event: MessageEvent<AnalysisReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor(url: URL | string, options?: WorkerOptions) {
    this.url = url;
    this.options = options;
    FakeWorker.instances.push(this);
  }
  emitMessage(data: AnalysisReply): void {
    this.onmessage?.({ data } as MessageEvent<AnalysisReply>);
  }
  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }
}

interface FakeBuffer {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  getChannelData: (channel: number) => Float32Array;
}

let decodeImpl: () => Promise<FakeBuffer>;

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  decodeAudioData = vi.fn(async (_buffer: ArrayBuffer) => decodeImpl());
  close = vi.fn(async () => undefined);
  constructor() {
    FakeAudioContext.instances.push(this);
  }
}

function bufferOf(channels: Float32Array[], sampleRate = 16000): FakeBuffer {
  return {
    numberOfChannels: channels.length,
    length: channels[0]?.length ?? 0,
    sampleRate,
    getChannelData: (channel: number) => channels[channel],
  };
}

const result = {
  durationSec: 1,
  sampleRate: 16000,
} as unknown as VoiceAnalysisResult;

beforeEach(() => {
  FakeWorker.instances = [];
  FakeAudioContext.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  decodeImpl = async () => bufferOf([new Float32Array([0.1, 0.2, 0.3])]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('voice analysis pipeline', () => {
  it('decodeRecordingBytes 解码单声道并把字节交给 decodeAudioData', async () => {
    const decoded = await decodeRecordingBytes(
      new Uint8Array([1, 2, 3]),
      'audio/webm',
    );
    expect(decoded.sampleRate).toBe(16000);
    expect(Array.from(decoded.pcm)).toEqual([
      Math.fround(0.1),
      Math.fround(0.2),
      Math.fround(0.3),
    ]);
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].close).toHaveBeenCalledTimes(1);
  });

  it('decodeRecordingBytes 对多声道取平均', async () => {
    decodeImpl = async () =>
      bufferOf([new Float32Array([1, 0.5, -1]), new Float32Array([0, 0.5, 1])]);
    const decoded = await decodeRecordingBytes(
      new Uint8Array([1]),
      'audio/webm',
    );
    expect(Array.from(decoded.pcm)).toEqual([0.5, 0.5, 0]);
  });

  it('decodeRecordingBytes 解码失败也会关闭 AudioContext', async () => {
    decodeImpl = () => Promise.reject(new Error('坏音频'));
    await expect(
      decodeRecordingBytes(new Uint8Array([1]), 'audio/webm'),
    ).rejects.toThrow('坏音频');
    expect(FakeAudioContext.instances[0].close).toHaveBeenCalledTimes(1);
  });

  it('analyzePcm 把 PCM 转交给 worker 并解析结果', async () => {
    const pcm = new Float32Array([0.1, 0.2]);
    const pending = analyzePcm(pcm, 48000);
    expect(FakeWorker.instances).toHaveLength(1);
    const worker = FakeWorker.instances[0];
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.postMessage).toHaveBeenCalledWith(
      { type: 'analyze', pcm, sampleRate: 48000 },
      [pcm.buffer],
    );
    worker.emitMessage({ type: 'result', result });
    await expect(pending).resolves.toBe(result);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('analyzePcm 把 worker 的 error 回复转成 rejection', async () => {
    const pending = analyzePcm(new Float32Array(2), 48000);
    const worker = FakeWorker.instances[0];
    worker.emitMessage({ type: 'error', message: '内存不足' });
    await expect(pending).rejects.toThrow('内存不足');
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('analyzePcm 处理 worker 运行错误（含空 message 兜底）', async () => {
    const first = analyzePcm(new Float32Array(2), 48000);
    FakeWorker.instances[0].emitError('加载失败');
    await expect(first).rejects.toThrow('加载失败');
    expect(FakeWorker.instances[0].terminate).toHaveBeenCalledTimes(1);

    const second = analyzePcm(new Float32Array(2), 48000);
    FakeWorker.instances[1].emitError('');
    await expect(second).rejects.toThrow('分析线程出错');
  });

  it('analyzeRecording 读取失败时抛出 IPC 错误', async () => {
    const read = vi.fn(async () => ({
      ok: false as const,
      error: '文件不存在',
    }));
    installVt({ rec: { read } });
    await expect(analyzeRecording('R01/W01/a.webm')).rejects.toThrow(
      '文件不存在',
    );
    expect(read).toHaveBeenCalledWith('R01/W01/a.webm');
  });

  it('analyzeRecording 串起读取、解码与 worker 分析', async () => {
    const read = vi.fn(async () => ({
      ok: true as const,
      data: new Uint8Array([1, 2, 3]),
      mime: 'audio/webm',
    }));
    installVt({ rec: { read } });
    const pending = analyzeRecording('R01/W01/a.webm');
    await waitFor(() => {
      expect(FakeWorker.instances).toHaveLength(1);
    });
    const worker = FakeWorker.instances[0];
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'analyze', sampleRate: 16000 }),
      expect.any(Array),
    );
    worker.emitMessage({ type: 'result', result });
    await expect(pending).resolves.toBe(result);
  });
});

const BIN_COUNT = FRAME_SIZE / 2 + 1;

class FakeVector {
  readonly data: Float32Array;
  readonly delete = vi.fn();
  constructor(data: Float32Array) {
    this.data = data;
  }
  size(): number {
    return this.data.length;
  }
  get(index: number): number {
    return this.data[index];
  }
}

interface FakeConfig {
  rms: number;
  pitch: number;
  confidence: number;
  bins: Float32Array;
  peakFreqs: number[];
  peakMags: number[];
  centroid: number;
  rolloff: number;
  flatness: number;
}

function spectrumBins(): Float32Array {
  const bins = new Float32Array(BIN_COUNT);
  bins[2] = 1;
  bins[60] = 0.5;
  bins[200] = 0.25;
  bins[1000] = 0.125;
  return bins;
}

const BASE: FakeConfig = {
  rms: 0.2,
  pitch: 200,
  confidence: 0.9,
  bins: spectrumBins(),
  peakFreqs: [200, 400, 600, 800, 1000, 333],
  peakMags: [1, 0.5, 0.25, 0.125, 0.06, 0.4],
  centroid: 0.25,
  rolloff: 0.5,
  flatness: 0.3,
};

interface Harness {
  engine: EssentiaInstance;
  vectors: FakeVector[];
}

function makeEngine(overrides: Partial<FakeConfig> = {}): Harness {
  const cfg = { ...BASE, ...overrides };
  const vectors: FakeVector[] = [];
  const track = (data: Float32Array): FakeVector => {
    const vector = new FakeVector(data);
    vectors.push(vector);
    return vector;
  };
  const engine = {
    arrayToVector: vi.fn((input: Float32Array) =>
      track(Float32Array.from(input)),
    ),
    vectorToArray: vi.fn((vector: FakeVector) => vector.data),
    RMS: vi.fn(() => ({ rms: cfg.rms })),
    Windowing: vi.fn((frame: FakeVector) => ({ frame })),
    Spectrum: vi.fn(() => ({ spectrum: track(cfg.bins) })),
    PitchYinFFT: vi.fn(() => ({
      pitch: cfg.pitch,
      pitchConfidence: cfg.confidence,
    })),
    SpectralPeaks: vi.fn(() => ({
      frequencies: track(Float32Array.from(cfg.peakFreqs)),
      magnitudes: track(Float32Array.from(cfg.peakMags)),
    })),
    Centroid: vi.fn(() => ({ centroid: cfg.centroid })),
    RollOff: vi.fn(() => ({ rollOff: cfg.rolloff })),
    Flatness: vi.fn(() => ({ flatness: cfg.flatness })),
    delete: vi.fn(),
  };
  return { engine: engine as unknown as EssentiaInstance, vectors };
}

describe('analysis engine', () => {
  function expectSpectrogramRows(rows: number[][], frameCount: number): void {
    expect(rows).toHaveLength(frameCount);
    for (const row of rows) {
      expect(row).toHaveLength(72);
      expect(row.every((value) => value >= 0 && value <= 1)).toBe(true);
    }
  }

  it('对浊音 PCM 汇总谐波、音高、音量与频谱', () => {
    const { engine } = makeEngine();
    const pcm = new Float32Array(FRAME_SIZE + 4800);
    pcm.fill(0.2);
    pcm[0] = -0.2;

    const result = analyzePcmWithEngine(engine, pcm, 48000);

    expect(result.durationSec).toBeCloseTo(pcm.length / 48000);
    expect(result.sampleRate).toBe(48000);
    expect(result.frameCount).toBe(6);
    expect(result.voicedFrameCount).toBe(6);
    expect(result.harmonics?.count).toBe(6);
    expect(result.harmonics?.harmonicsDb).toHaveLength(5);
    expect(result.harmonics?.h1h2).toBeCloseTo(20 * Math.log10(2), 5);
    expect(result.pitch).toEqual({
      median: 200,
      p10: 200,
      p90: 200,
      count: 6,
    });
    expect(result.volume?.rmsDbMedian).toBeCloseTo(toDecibels(0.2), 6);
    expect(result.volume?.peakDb).toBeCloseTo(toDecibels(0.2), 6);
    expect(result.spectrum.freqsHz).toHaveLength(128);
    expect(result.spectrum.magnitudeDb).toHaveLength(128);
    expect(result.pitchHistory).toHaveLength(result.frameCount);
    expect(result.pitchHistory).toEqual(Array(6).fill(200));
    expect(result.rmsHistory).toHaveLength(result.frameCount);
    for (const rmsDb of result.rmsHistory) {
      expect(rmsDb).toBeCloseTo(toDecibels(0.2), 6);
    }
    expectSpectrogramRows(result.spectrogram, result.frameCount);
    expect(result.spectralShape).toEqual({
      centroidHz: 0.25 * 24000,
      rolloffHz: 0.5,
      flatness: 0.3,
    });
  });

  it('全部帧低于浊音阈值时摘要为空', () => {
    const { engine } = makeEngine({ rms: 0.001 });
    const pcm = new Float32Array(FRAME_SIZE).fill(0.001);

    const result = analyzePcmWithEngine(engine, pcm, 48000);

    expect(result.frameCount).toBe(1);
    expect(result.voicedFrameCount).toBe(0);
    expect(result.harmonics).toBeNull();
    expect(result.pitch).toBeNull();
    expect(result.volume).toBeNull();
    expect(result.spectrum).toEqual({ freqsHz: [], magnitudeDb: [] });
    expect(result.pitchHistory).toEqual([null]);
    expect(result.rmsHistory).toEqual([null]);
    expectSpectrogramRows(result.spectrogram, 1);
    expect(result.spectralShape).toEqual({
      centroidHz: null,
      rolloffHz: null,
      flatness: null,
    });
  });

  it('音高为 0 的帧不计入浊音，但音量仍统计', () => {
    const { engine } = makeEngine({ pitch: 0 });
    const pcm = new Float32Array(1000).fill(0.2);

    const result = analyzePcmWithEngine(engine, pcm, 48000);

    expect(result.frameCount).toBe(1);
    expect(result.voicedFrameCount).toBe(0);
    expect(result.pitch).toBeNull();
    expect(result.harmonics).toBeNull();
    expect(result.volume?.rmsDbMedian).toBeCloseTo(toDecibels(0.2), 6);
    expect(result.pitchHistory).toEqual([null]);
    expect(result.rmsHistory).toHaveLength(1);
    expectSpectrogramRows(result.spectrogram, 1);
  });

  it('置信度不足的帧不计入浊音', () => {
    const { engine } = makeEngine({ confidence: 0.4 });
    const pcm = new Float32Array(1000).fill(0.2);

    const result = analyzePcmWithEngine(engine, pcm, 48000);

    expect(result.voicedFrameCount).toBe(0);
    expect(result.pitch).toBeNull();
    expect(result.harmonics).toBeNull();
    expect(result.volume?.rmsDbMedian).toBeCloseTo(toDecibels(0.2), 6);
  });

  it('不足一帧的 PCM 补零后按单帧分析', () => {
    const { engine } = makeEngine({ rms: 0.1 });
    const pcm = new Float32Array(800).fill(0.1);

    const result = analyzePcmWithEngine(engine, pcm, 16000);

    expect(result.durationSec).toBe(800 / 16000);
    expect(result.frameCount).toBe(1);
    expect(result.voicedFrameCount).toBe(1);
    expect(result.pitch).toEqual({
      median: 200,
      p10: 200,
      p90: 200,
      count: 1,
    });
    expect(result.spectrum.freqsHz).toHaveLength(128);
    expect(result.pitchHistory).toEqual([200]);
    expect(result.rmsHistory).toHaveLength(1);
    expect(result.rmsHistory[0]).toBeCloseTo(toDecibels(0.1), 6);
    expectSpectrogramRows(result.spectrogram, 1);
  });

  it('每帧用完即释放 essentia 向量与谱对象', () => {
    const { engine, vectors } = makeEngine();
    const pcm = new Float32Array(FRAME_SIZE).fill(0.2);

    analyzePcmWithEngine(engine, pcm, 48000);

    expect(vectors.length).toBeGreaterThan(0);
    expect(vectors.every((vector) => vector.delete.mock.calls.length > 0)).toBe(
      true,
    );
  });
});
