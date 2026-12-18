import { useRealtimeAudio, type RealtimeAudio } from '@/hooks/useRealtimeAudio';
import {
  PITCH_HISTORY_POINTS,
  REALTIME_FFT_SIZE,
  SPECTROGRAM_BINS,
  VOLUME_HISTORY_POINTS,
} from '@/lib/realtime-analysis';
import type { RealtimeFrameResult } from '@/lib/realtime-frame-analysis';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const frameClient = vi.hoisted(() => ({
  analyze: vi.fn(),
  dispose: vi.fn(),
  factory: vi.fn(),
}));

vi.mock('@/lib/realtime-frame-client', () => ({
  createRealtimeFrameAnalyzer: () => frameClient.factory(),
}));

const EMPTY_HARMONICS = [null, null, null, null, null];

function spectrum(level: number): number[] {
  return new Array(REALTIME_FFT_SIZE / 2 + 1).fill(level);
}

function voicedFrame(
  harmonics: (number | null)[] = [-20, -25, -30, -40, -50],
  frequency = 200,
): RealtimeFrameResult {
  return {
    pitchHz: frequency,
    rmsDb: -14,
    peakDb: -6,
    harmonicsDb: harmonics,
    balanceDb: -6,
    spectrumDb: spectrum(-40),
  };
}

function silentFrame(): RealtimeFrameResult {
  return {
    pitchHz: null,
    rmsDb: null,
    peakDb: null,
    harmonicsDb: EMPTY_HARMONICS,
    balanceDb: null,
    spectrumDb: spectrum(-200),
  };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

class FakeAnalyser {
  fftSize = 2048;
  smoothingTimeConstant = 0;
  timeBuffers: Float32Array[] = [];
  get frequencyBinCount(): number {
    return this.fftSize / 2;
  }
  getFloatTimeDomainData(buf: Float32Array): void {
    this.timeBuffers.push(buf);
    buf.fill(0.1);
  }
}

interface FakeCtx {
  sampleRate: number;
  state: 'running' | 'suspended';
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

const raf: { id: number; cb: FrameRequestCallback }[] = [];
let rafSeq = 0;
let ctxs: FakeCtx[] = [];
let analyser: FakeAnalyser;
let tracks: { stop: ReturnType<typeof vi.fn> }[] = [];
const getUserMedia = vi.fn();
const connect = vi.fn();

class FakeAudioContext implements FakeCtx {
  static initialState: 'running' | 'suspended' = 'suspended';
  sampleRate = 48000;
  state: 'running' | 'suspended' = FakeAudioContext.initialState;
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  close = vi.fn(async () => undefined);
  constructor() {
    ctxs.push(this);
  }
  createAnalyser(): FakeAnalyser {
    return analyser;
  }
  createMediaStreamSource(): { connect: typeof connect } {
    return { connect };
  }
}

function frame(ts: number): void {
  const batch = raf.splice(0, raf.length);
  for (const item of batch) item.cb(ts);
}

async function drive(ts: number): Promise<void> {
  await act(async () => {
    frame(ts);
    await flush();
  });
}

async function startAudio(): Promise<void> {
  await act(async () => {
    await getAudio().start();
  });
}

let audio: RealtimeAudio | null = null;
function Harness(): null {
  audio = useRealtimeAudio();
  return null;
}
function getAudio(): RealtimeAudio {
  expect.assert(audio, 'hook 还没渲染');
  return audio;
}

let root: Root | null = null;
let container: HTMLDivElement;

beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  raf.length = 0;
  rafSeq = 0;
  ctxs = [];
  audio = null;
  tracks = [{ stop: vi.fn() }];
  analyser = new FakeAnalyser();
  FakeAudioContext.initialState = 'suspended';
  connect.mockReset();
  getUserMedia.mockReset();
  getUserMedia.mockResolvedValue({ getTracks: () => tracks });
  frameClient.analyze.mockReset();
  frameClient.dispose.mockReset();
  frameClient.factory.mockReset();
  frameClient.factory.mockReturnValue({
    analyze: frameClient.analyze,
    dispose: frameClient.dispose,
  });
  frameClient.analyze.mockResolvedValue(voicedFrame());

  vi.stubGlobal('AudioContext', FakeAudioContext);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = ++rafSeq;
    raf.push({ id, cb });
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    const index = raf.findIndex((item) => item.id === id);
    if (index >= 0) raf.splice(index, 1);
  });

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(createElement(Harness));
  });
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useRealtimeAudio', () => {
  it('opens the mic and publishes essentia frame metrics', async () => {
    expect(getAudio().running).toBe(false);
    await startAudio();
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    expect(ctxs[0].resume).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith(analyser);
    expect(analyser.fftSize).toBe(REALTIME_FFT_SIZE);
    expect(analyser.smoothingTimeConstant).toBe(0);
    expect(getAudio().running).toBe(true);
    expect(raf).toHaveLength(1);
    await startAudio();
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    await drive(50);
    expect(frameClient.analyze).not.toHaveBeenCalled();
    expect(getAudio().spectrumDb).toEqual([]);

    await drive(100);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    expect(frameClient.analyze.mock.calls[0][1]).toBe(48000);
    expect(getAudio().hz).toBe(200);
    expect(getAudio().rmsDb).toBe(-14);
    expect(getAudio().peakDb).toBe(-6);
    expect(getAudio().harmonicsDb).toEqual([-20, -25, -30, -40, -50]);
    const summary = getAudio().harmonicsSummary;
    expect(summary?.count).toBe(1);
    expect(summary?.h1h2).toBe(5);
    expect(summary?.h1h5).toBe(30);
    expect(summary?.quadrant).toEqual({
      quality: 'soft',
      brightness: 'dark',
      label: '轻柔且深色',
    });
    expect(getAudio().spectrumDb).toHaveLength(REALTIME_FFT_SIZE / 2 + 1);
    expect(getAudio().spectrumPeakDb).toHaveLength(REALTIME_FFT_SIZE / 2 + 1);
    expect(getAudio().spectrumPeakDb[0]).toBe(-40);
    expect(getAudio().sampleRate).toBe(48000);
    expect(getAudio().fftSize).toBe(REALTIME_FFT_SIZE);
    expect(getAudio().history).toHaveLength(1);
    expect(getAudio().history[0]).toHaveLength(SPECTROGRAM_BINS);
    expect(getAudio().pitchHistory).toEqual([200]);
    expect(getAudio().volumeHistory).toEqual([-14]);

    await drive(120);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    await drive(180);
    expect(frameClient.analyze).toHaveBeenCalledTimes(2);
    expect(getAudio().history).toHaveLength(2);
    expect(getAudio().pitchHistory).toHaveLength(2);
    expect(getAudio().harmonicsSummary?.count).toBe(1);

    act(() => {
      getAudio().stop();
    });
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
    expect(getAudio().running).toBe(false);
    expect(getAudio().hz).toBeNull();
    expect(getAudio().spectrumDb).toEqual([]);
    expect(getAudio().spectrumPeakDb).toEqual([]);
    expect(raf).toHaveLength(0);
  });

  it('skips sampling while a frame request is still in flight', async () => {
    let resolveFrame: (result: RealtimeFrameResult) => void = () => undefined;
    frameClient.analyze.mockImplementationOnce(
      () =>
        new Promise<RealtimeFrameResult>((resolve) => {
          resolveFrame = resolve;
        }),
    );
    await startAudio();
    await drive(100);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    expect(getAudio().hz).toBeNull();
    await drive(200);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFrame(voicedFrame());
      await flush();
    });
    expect(getAudio().hz).toBe(200);
    await drive(300);
    expect(frameClient.analyze).toHaveBeenCalledTimes(2);
  });

  it('clears readings for silence while holding the last voiced harmonics', async () => {
    await startAudio();
    await drive(100);
    const first = getAudio().harmonicsSummary;
    expect(first?.count).toBe(1);

    frameClient.analyze.mockResolvedValue(silentFrame());
    await drive(170);
    expect(getAudio().hz).toBeNull();
    expect(getAudio().rmsDb).toBeNull();
    expect(getAudio().peakDb).toBeNull();
    expect(getAudio().harmonicsDb).toEqual(EMPTY_HARMONICS);
    expect(getAudio().harmonicsSummary).toEqual(first);
    expect(getAudio().pitchHistory).toEqual([200, null]);
    expect(getAudio().volumeHistory).toEqual([-14, null]);
    expect(getAudio().spectrumPeakDb[0]).toBeCloseTo(-40.5, 6);

    frameClient.analyze.mockResolvedValue(
      voicedFrame([-10, -18, -26, -34, -42]),
    );
    await drive(240);
    const second = getAudio().harmonicsSummary;
    expect(second?.count).toBe(1);
    expect(second?.harmonicsDb).toEqual([-10, -18, -26, -34, -42]);
    expect(second?.h1h2).toBe(8);
    expect(second).not.toEqual(first);
    expect(getAudio().pitchHistory).toEqual([200, null, 200]);
  });

  it('keeps bounded rolling histories and resets them on restart', async () => {
    await startAudio();
    let ts = 0;
    for (let i = 0; i < PITCH_HISTORY_POINTS + 3; i++) {
      ts += 70;
      await drive(ts);
    }
    expect(getAudio().pitchHistory).toHaveLength(PITCH_HISTORY_POINTS);
    expect(getAudio().volumeHistory).toHaveLength(VOLUME_HISTORY_POINTS);
    expect(getAudio().history).toHaveLength(96);
    act(() => {
      getAudio().stop();
    });
    await startAudio();
    await drive(100);
    expect(getAudio().pitchHistory).toHaveLength(1);
    expect(getAudio().volumeHistory).toHaveLength(1);
    expect(getAudio().history).toHaveLength(1);
  });

  it('stops and reports an error when frame analysis fails', async () => {
    frameClient.analyze.mockRejectedValue(new Error('engine failed'));
    await startAudio();
    await drive(100);
    expect(getAudio().error).toBe('engine failed');
    expect(getAudio().running).toBe(false);
    expect(getAudio().pitchHistory).toEqual([]);
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
    expect(raf).toHaveLength(0);
  });

  it('falls back to webkitAudioContext and reports setup failures', async () => {
    act(() => getAudio().stop());
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', FakeAudioContext);
    await startAudio();
    expect(ctxs).toHaveLength(1);
    expect(getAudio().running).toBe(true);
    act(() => getAudio().stop());
    tracks[0].stop.mockClear();

    getUserMedia.mockRejectedValueOnce(new Error('Permission denied'));
    await startAudio();
    expect(getAudio().error).toBe('Permission denied');
    expect(getAudio().running).toBe(false);
    expect(raf).toHaveLength(0);

    const createAnalyser = vi
      .spyOn(FakeAudioContext.prototype, 'createAnalyser')
      .mockImplementationOnce(() => {
        throw new Error('audio init failed');
      });
    await startAudio();
    expect(getAudio().error).toBe('audio init failed');
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    createAnalyser.mockRestore();
    getUserMedia.mockRejectedValueOnce('no mic');
    await startAudio();
    expect(getAudio().error).toBe('no mic');
  });

  it('reports analyzer construction failure and non-Error rejections', async () => {
    frameClient.factory.mockImplementationOnce(() => {
      throw new Error('worker unavailable');
    });
    await startAudio();
    await drive(100);
    expect(getAudio().error).toBe('worker unavailable');
    expect(getAudio().running).toBe(false);
    expect(raf).toHaveLength(0);
    tracks[0].stop.mockClear();
    frameClient.analyze.mockRejectedValue('no engine');
    await startAudio();
    await drive(100);
    expect(getAudio().error).toBe('no engine');
    expect(getAudio().running).toBe(false);
  });

  it('ignores a frame that resolves after stop and keeps a running context', async () => {
    FakeAudioContext.initialState = 'running';
    let resolveFrame: (result: RealtimeFrameResult) => void = () => undefined;
    frameClient.analyze.mockImplementationOnce(
      () =>
        new Promise<RealtimeFrameResult>((resolve) => {
          resolveFrame = resolve;
        }),
    );
    await startAudio();
    expect(ctxs[0].resume).not.toHaveBeenCalled();
    await drive(100);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    act(() => {
      getAudio().stop();
    });
    await act(async () => {
      resolveFrame(voicedFrame());
      await flush();
    });
    expect(getAudio().running).toBe(false);
    expect(getAudio().hz).toBeNull();
    expect(getAudio().pitchHistory).toEqual([]);
  });

  it('releases the microphone and disposes the analyzer on unmount', async () => {
    await startAudio();
    await drive(100);
    await act(async () => {
      root?.unmount();
    });
    root = null;
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
    expect(raf).toHaveLength(0);
    expect(frameClient.dispose).toHaveBeenCalledTimes(1);
  });
});
