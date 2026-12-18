import type { EssentiaInstance } from '@/lib/analysis-engine';
import { FRAME_SIZE } from '@/lib/analysis-engine';
import {
  analyzeRealtimeFrame,
  type RealtimeFrameResult,
} from '@/lib/realtime-frame-analysis';
import { HARMONIC_COUNT, toDecibels } from '@vt/core';
import { describe, expect, it, vi } from 'vitest';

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
}

function makeBins(): Float32Array {
  const bins = new Float32Array(FRAME_SIZE / 2 + 1);
  bins[2] = 2;
  bins[100] = 0.5;
  return bins;
}

const BASE: FakeConfig = {
  rms: 0.2,
  pitch: 200,
  confidence: 0.9,
  bins: makeBins(),
  peakFreqs: [200, 400, 600, 800, 1000, 333],
  peakMags: [1, 0.5, 0.25, 0.125, 0.06, 0.4],
};

function makeEngine(overrides: Partial<FakeConfig> = {}) {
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
  };
  return {
    engine: engine as unknown as EssentiaInstance,
    vectors,
    spies: engine,
  };
}

describe('realtime frame analysis', () => {
  it('uses essentia YIN, RMS, spectrum and peaks for a voiced frame', () => {
    const { engine, spies } = makeEngine();
    const pcm = new Float32Array(FRAME_SIZE).fill(0.2);
    pcm[0] = -0.4;

    const result: RealtimeFrameResult = analyzeRealtimeFrame(
      engine,
      pcm,
      48000,
    );

    expect(result.pitchHz).toBe(200);
    expect(result.rmsDb).toBeCloseTo(toDecibels(0.2), 6);
    expect(result.peakDb).toBeCloseTo(toDecibels(0.4), 6);
    expect(result.harmonicsDb[0]).toBeCloseTo(0, 6);
    expect(result.harmonicsDb[1]).toBeCloseTo(toDecibels(0.5), 6);
    expect(result.harmonicsDb[4]).toBeCloseTo(toDecibels(0.06), 6);
    expect(result.balanceDb).toBeCloseTo(
      10 * Math.log10((2 * 2) / (0.5 * 0.5)),
      6,
    );
    expect(result.spectrumDb).toHaveLength(FRAME_SIZE / 2 + 1);
    expect(result.spectrumDb[2]).toBeCloseTo(toDecibels(2), 6);
    expect(result.spectrumDb[0]).toBe(-200);
    expect(spies.PitchYinFFT).toHaveBeenCalledWith(
      expect.anything(),
      FRAME_SIZE,
      true,
      500,
      60,
      48000,
    );
    expect(spies.SpectralPeaks).toHaveBeenCalledTimes(1);
  });

  it('returns null pitch and empty harmonics for silence while keeping spectrum', () => {
    const { engine, spies } = makeEngine({ rms: 0 });
    const pcm = new Float32Array(FRAME_SIZE);

    const result = analyzeRealtimeFrame(engine, pcm, 48000);

    expect(result.pitchHz).toBeNull();
    expect(result.rmsDb).toBeNull();
    expect(result.peakDb).toBeNull();
    expect(result.balanceDb).toBeNull();
    expect(result.harmonicsDb).toEqual(Array(HARMONIC_COUNT).fill(null));
    expect(result.spectrumDb).toHaveLength(FRAME_SIZE / 2 + 1);
    expect(spies.PitchYinFFT).not.toHaveBeenCalled();
    expect(spies.SpectralPeaks).not.toHaveBeenCalled();
  });

  it('rejects low-confidence pitch while still reporting volume and spectrum', () => {
    const { engine, spies } = makeEngine({ confidence: 0.4 });
    const pcm = new Float32Array(FRAME_SIZE).fill(0.2);

    const result = analyzeRealtimeFrame(engine, pcm, 48000);

    expect(result.pitchHz).toBeNull();
    expect(result.rmsDb).not.toBeNull();
    expect(result.harmonicsDb).toEqual(Array(HARMONIC_COUNT).fill(null));
    expect(result.balanceDb).toBeNull();
    expect(spies.PitchYinFFT).toHaveBeenCalledTimes(1);
    expect(spies.SpectralPeaks).not.toHaveBeenCalled();
  });

  it('skips pitch below the voiced RMS threshold and rejects invalid input', () => {
    const { engine, spies } = makeEngine({ rms: 0.001 });
    const pcm = new Float32Array(FRAME_SIZE).fill(0.001);
    expect(analyzeRealtimeFrame(engine, pcm, 48000).pitchHz).toBeNull();
    expect(spies.PitchYinFFT).not.toHaveBeenCalled();

    const empty = analyzeRealtimeFrame(engine, new Float32Array(0), 48000);
    expect(empty.spectrumDb).toEqual([]);
    expect(empty.harmonicsDb).toEqual(Array(HARMONIC_COUNT).fill(null));
    expect(analyzeRealtimeFrame(engine, pcm, 0).spectrumDb).toEqual([]);
  });

  it('releases every essentia vector and spectrum object', () => {
    const { engine, vectors, spies } = makeEngine();
    analyzeRealtimeFrame(engine, new Float32Array(FRAME_SIZE).fill(0.2), 48000);

    expect(vectors.length).toBeGreaterThan(0);
    expect(vectors.every((vector) => vector.delete.mock.calls.length > 0)).toBe(
      true,
    );
    expect(spies.SpectralPeaks).toHaveBeenCalledTimes(1);
  });
});
