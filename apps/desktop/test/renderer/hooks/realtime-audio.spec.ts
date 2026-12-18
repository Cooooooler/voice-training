import { useRealtimeAudio, type RealtimeAudio } from '@/hooks/useRealtimeAudio';
import { REALTIME_FFT_SIZE, SPECTROGRAM_BINS } from '@/lib/realtime-analysis';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeAnalyser {
  fftSize = 2048;
  smoothingTimeConstant = 0;
  silence = false;
  timeBuffers: Float32Array[] = [];

  get frequencyBinCount(): number {
    return this.fftSize / 2;
  }

  getFloatTimeDomainData(buf: Float32Array): void {
    this.timeBuffers.push(buf);
    if (this.silence) {
      buf.fill(0);
      return;
    }
    for (let i = 0; i < buf.length; i++) {
      buf[i] = 0.5 * Math.sin((2 * Math.PI * 200 * i) / 48000);
    }
  }

  getFloatFrequencyData(buf: Float32Array): void {
    buf.fill(-90);
    buf[9] = -20;
    buf[17] = -25;
    buf[26] = -30;
    buf[34] = -40;
    buf[43] = -50;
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

/** 手动驱动一帧：rAF 回调先排下一帧，再采样（与 hook 里的顺序一致） */
function frame(ts: number): void {
  const batch = raf.splice(0, raf.length);
  for (const item of batch) item.cb(ts);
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
});

describe('useRealtimeAudio', () => {
  it('opens the mic, resumes a suspended context and publishes sampled frames', async () => {
    expect(getAudio().running).toBe(false);

    await act(async () => {
      await getAudio().start();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    expect(ctxs).toHaveLength(1);
    expect(ctxs[0].resume).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith(analyser);
    expect(analyser.fftSize).toBe(REALTIME_FFT_SIZE);
    expect(analyser.smoothingTimeConstant).toBe(0.6);
    expect(getAudio().running).toBe(true);
    expect(raf).toHaveLength(1);

    await act(async () => {
      await getAudio().start();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    await act(async () => {
      frame(50);
    });
    expect(getAudio().hz).toBeNull();
    expect(getAudio().spectrumDb).toEqual([]);

    await act(async () => {
      frame(100);
    });
    const firstHz = getAudio().hz;
    expect(firstHz).not.toBeNull();
    expect(firstHz ?? 0).toBeGreaterThan(150);
    expect(firstHz ?? 0).toBeLessThan(250);
    expect(getAudio().rmsDb).not.toBeNull();
    expect(getAudio().peakDb).not.toBeNull();
    expect(getAudio().harmonicsDb).toEqual([-20, -25, -30, -40, -50]);
    expect(getAudio().spectrumDb).toHaveLength(1024);
    expect(getAudio().sampleRate).toBe(48000);
    expect(getAudio().fftSize).toBe(REALTIME_FFT_SIZE);
    expect(getAudio().history).toHaveLength(1);
    expect(getAudio().history[0]).toHaveLength(SPECTROGRAM_BINS);

    await act(async () => {
      frame(120);
    });
    expect(getAudio().history).toHaveLength(1);
    await act(async () => {
      frame(180);
    });
    expect(getAudio().history).toHaveLength(2);

    act(() => {
      getAudio().stop();
    });
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
    expect(getAudio().running).toBe(false);
    expect(getAudio().hz).toBeNull();
    expect(getAudio().spectrumDb).toEqual([]);
    expect(raf).toHaveLength(0);

    await act(async () => {
      await getAudio().start();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(ctxs).toHaveLength(2);
  });

  it('keeps a running context untouched and clears readings for silence', async () => {
    FakeAudioContext.initialState = 'running';
    analyser.silence = true;
    await act(async () => {
      await getAudio().start();
    });
    expect(ctxs[0].resume).not.toHaveBeenCalled();

    await act(async () => {
      frame(100);
    });
    expect(getAudio().hz).toBeNull();
    expect(getAudio().rmsDb).toBeNull();
    expect(getAudio().peakDb).toBeNull();
    expect(getAudio().harmonicsDb).toEqual([null, null, null, null, null]);
    expect(getAudio().history).toHaveLength(1);
  });

  it('falls back to webkitAudioContext when AudioContext is missing', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', FakeAudioContext);
    await act(async () => {
      await getAudio().start();
    });
    expect(ctxs).toHaveLength(1);
    expect(getAudio().running).toBe(true);
  });

  it('reports microphone and audio setup failures without starting rAF', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('Permission denied'));
    await act(async () => {
      await getAudio().start();
    });
    expect(getAudio().error).toBe('Permission denied');
    expect(getAudio().running).toBe(false);
    expect(raf).toHaveLength(0);

    getUserMedia.mockRejectedValueOnce('no mic');
    await act(async () => {
      await getAudio().start();
    });
    expect(getAudio().error).toBe('no mic');

    const createAnalyser = vi
      .spyOn(FakeAudioContext.prototype, 'createAnalyser')
      .mockImplementationOnce(() => {
        throw new Error('audio init failed');
      });
    await act(async () => {
      await getAudio().start();
    });
    expect(getAudio().error).toBe('audio init failed');
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs).toHaveLength(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
    createAnalyser.mockRestore();
  });

  it('releases the microphone and closes the context on unmount', async () => {
    await act(async () => {
      await getAudio().start();
    });
    await act(async () => {
      frame(100);
    });
    await act(async () => {
      root?.unmount();
    });
    root = null;
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
    expect(raf).toHaveLength(0);
  });
});
