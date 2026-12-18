import { usePitchMeter, type PitchMeter } from '@/hooks/usePitchMeter';
import { REALTIME_FRAME_SIZE } from '@/lib/audio-analysis-config';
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

function pitchFrame(pitchHz: number | null): RealtimeFrameResult {
  return {
    pitchHz,
    rmsDb: pitchHz === null ? null : -14,
    peakDb: pitchHz === null ? null : -6,
    harmonicsDb: [null, null, null, null, null],
    balanceDb: null,
    spectrumDb: [],
  };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

interface FakeAnalyser {
  fftSize: number;
  smoothingTimeConstant: number;
  getFloatTimeDomainData: (buf: Float32Array) => void;
  buffers: Float32Array[];
}

interface FakeCtx {
  sampleRate: number;
  state: 'running' | 'suspended';
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  createAnalyser: () => FakeAnalyser;
  createMediaStreamSource: () => { connect: () => void };
}

const raf: { id: number; cb: FrameRequestCallback }[] = [];
let rafSeq = 0;
let ctxs: FakeCtx[] = [];
let analyser: FakeAnalyser;
let tracks: { stop: ReturnType<typeof vi.fn> }[] = [];
const getUserMedia = vi.fn();

function frame(ts: number): void {
  const batch = raf.splice(0, raf.length);
  for (const f of batch) f.cb(ts);
}

async function drive(ts: number): Promise<void> {
  await act(async () => {
    frame(ts);
    await flush();
  });
}

class FakeAudioContext implements FakeCtx {
  sampleRate = 48000;
  state: 'running' | 'suspended' = 'running';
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
  createMediaStreamSource(): { connect: () => void } {
    return { connect: () => undefined };
  }
}

let meter: PitchMeter | null = null;
function Harness(): null {
  meter = usePitchMeter();
  return null;
}
function getMeter(): PitchMeter {
  expect.assert(meter, 'hook 还没渲染');
  return meter;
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
  meter = null;
  tracks = [{ stop: vi.fn() }];
  analyser = {
    fftSize: 2048,
    smoothingTimeConstant: 0,
    buffers: [],
    getFloatTimeDomainData(buf: Float32Array): void {
      this.buffers.push(buf);
      buf.fill(0.2);
    },
  };
  frameClient.analyze.mockReset();
  frameClient.dispose.mockReset();
  frameClient.factory.mockReset();
  frameClient.factory.mockReturnValue({
    analyze: frameClient.analyze,
    dispose: frameClient.dispose,
  });
  frameClient.analyze.mockResolvedValue(pitchFrame(200));
  Object.defineProperty(window, 'AudioContext', {
    value: FakeAudioContext,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
  getUserMedia.mockReset();
  getUserMedia.mockResolvedValue({ getTracks: () => tracks });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = ++rafSeq;
    raf.push({ id, cb });
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    const i = raf.findIndex((f) => f.id === id);
    if (i >= 0) raf.splice(i, 1);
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

describe('usePitchMeter', () => {
  it('ensureMic 只申请一次麦克风并配置 essentia 帧长', async () => {
    expect(getMeter().micOpened).toBe(false);
    await act(async () => {
      await getMeter().ensureMic();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getMeter().micOpened).toBe(true);
    expect(ctxs).toHaveLength(1);
    expect(analyser.fftSize).toBe(REALTIME_FRAME_SIZE);
    expect(analyser.smoothingTimeConstant).toBe(0);
    await act(async () => {
      await getMeter().ensureMic();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('每 70ms 把时域帧交给分析器，统计按 400ms 节流', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    expect(raf).toHaveLength(1);
    await drive(100);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    expect(getMeter().hz).toBe(200);
    expect(getMeter().stats).toBeNull();
    await drive(200);
    await drive(300);
    expect(getMeter().stats).toBeNull();
    await drive(400);
    const stats = getMeter().stats;
    expect(stats?.count).toBe(4);
    expect(stats?.median).toBe(200);
    expect(stats?.p10).toBe(200);
    expect(stats?.p90).toBe(200);
  });

  it('采样缓冲跨帧复用，不是每帧新分配', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await drive(100);
    await drive(200);
    await drive(300);
    expect(analyser.buffers).toHaveLength(3);
    expect(analyser.buffers[1]).toBe(analyser.buffers[0]);
    expect(analyser.buffers[2]).toBe(analyser.buffers[0]);
  });

  it('skip 在途请求，不堆积 70ms 帧', async () => {
    let resolveFrame: (result: RealtimeFrameResult) => void = () => undefined;
    frameClient.analyze.mockImplementationOnce(
      () =>
        new Promise<RealtimeFrameResult>((resolve) => {
          resolveFrame = resolve;
        }),
    );
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await drive(100);
    await drive(200);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFrame(pitchFrame(200));
      await flush();
    });
    expect(getMeter().hz).toBe(200);
    await drive(300);
    expect(frameClient.analyze).toHaveBeenCalledTimes(2);
  });

  it('分析器创建或分析失败都不致命，下一帧可恢复', async () => {
    frameClient.factory.mockImplementationOnce(() => {
      throw new Error('worker unavailable');
    });
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await drive(100);
    expect(frameClient.analyze).not.toHaveBeenCalled();
    expect(getMeter().hz).toBeNull();
    await drive(200);
    expect(frameClient.analyze).toHaveBeenCalledTimes(1);
    expect(getMeter().hz).toBe(200);

    frameClient.analyze.mockRejectedValueOnce(new Error('engine failed'));
    await drive(900);
    await drive(1000);
    expect(frameClient.analyze).toHaveBeenCalledTimes(3);
    expect(getMeter().hz).toBe(200);
  });

  it('stopMeter 停掉 rAF 并清空 hz；resetStats 清空统计', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await drive(100);
    act(() => {
      getMeter().stopMeter();
    });
    expect(raf).toHaveLength(0);
    expect(getMeter().hz).toBeNull();
    act(() => {
      getMeter().resetStats();
    });
    expect(getMeter().stats).toBeNull();
  });

  it('resume 只在 AudioContext 挂起时恢复', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    await act(async () => {
      await getMeter().resume();
    });
    expect(ctxs[0].resume).not.toHaveBeenCalled();
    ctxs[0].state = 'suspended';
    await act(async () => {
      await getMeter().resume();
    });
    expect(ctxs[0].resume).toHaveBeenCalledTimes(1);
  });

  it('卸载时停掉音轨、关闭 AudioContext 并释放分析器', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await drive(100);
    await act(async () => {
      root?.unmount();
    });
    root = null;
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
    expect(frameClient.dispose).toHaveBeenCalledTimes(1);
  });

  it('ensureMic 创建 AudioContext 失败时释放音轨并抛错，重试可恢复', async () => {
    Object.defineProperty(window, 'AudioContext', {
      value: class {
        constructor() {
          throw new Error('audio unavailable');
        }
      },
      configurable: true,
      writable: true,
    });
    await expect(getMeter().ensureMic()).rejects.toThrow('audio unavailable');
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(getMeter().micOpened).toBe(false);
    expect(ctxs).toHaveLength(0);
    Object.defineProperty(window, 'AudioContext', {
      value: FakeAudioContext,
      configurable: true,
      writable: true,
    });
    await act(async () => {
      await getMeter().ensureMic();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getMeter().micOpened).toBe(true);
    expect(ctxs).toHaveLength(1);
  });

  it('AudioContext 缺失时回落到 webkitAudioContext', async () => {
    Object.defineProperty(window, 'AudioContext', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, 'webkitAudioContext', {
      value: FakeAudioContext,
      configurable: true,
      writable: true,
    });
    await act(async () => {
      await getMeter().ensureMic();
    });
    expect(ctxs).toHaveLength(1);
    expect(getMeter().micOpened).toBe(true);
    delete (window as unknown as { webkitAudioContext?: unknown })
      .webkitAudioContext;
  });

  it('重复 startMeter 不叠加循环；未开麦时的循环在开麦后开始采样', async () => {
    act(() => {
      getMeter().startMeter();
      getMeter().startMeter();
    });
    expect(raf).toHaveLength(1);
    await drive(100);
    expect(analyser.buffers).toHaveLength(0);
    expect(getMeter().hz).toBeNull();
    expect(getMeter().stats).toBeNull();
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    expect(raf).toHaveLength(1);
    await drive(200);
    expect(analyser.buffers).toHaveLength(1);
    expect(getMeter().hz).toBe(200);
  });

  it('采样按 70ms 节流：间隔不足的帧直接跳过', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await drive(100);
    await drive(169);
    expect(analyser.buffers).toHaveLength(1);
    await drive(170);
    expect(analyser.buffers).toHaveLength(2);
  });

  it('静音时不出 hz；无帧时统计保持 null', async () => {
    frameClient.analyze.mockResolvedValue(pitchFrame(null));
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await drive(100);
    expect(getMeter().hz).toBeNull();
    await drive(400);
    expect(getMeter().stats).toBeNull();
  });

  it('统计在 400ms 更新；静音窗口帧数不变时统计保持不变', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    for (const ts of [100, 200, 300, 400]) await drive(ts);
    const snapshot = getMeter().stats;
    expect(snapshot?.count).toBe(4);
    frameClient.analyze.mockResolvedValue(pitchFrame(null));
    await drive(500);
    expect(getMeter().stats).toBe(snapshot);
    await drive(800);
    expect(getMeter().stats).toBe(snapshot);
  });

  it('未开麦时 stopMeter 与卸载都不触碰音轨和 AudioContext', async () => {
    act(() => {
      getMeter().stopMeter();
    });
    expect(raf).toHaveLength(0);
    await act(async () => {
      root?.unmount();
    });
    root = null;
    expect(tracks[0].stop).not.toHaveBeenCalled();
    expect(ctxs).toHaveLength(0);
  });
});
