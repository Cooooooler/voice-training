import { usePitchMeter, type PitchMeter } from '@/hooks/usePitchMeter';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

/** 手动驱动一帧：rAF 回调先排下一帧，再采样（与 hook 里的顺序一致） */
function frame(ts: number): void {
  const batch = raf.splice(0, raf.length);
  for (const f of batch) f.cb(ts);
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
  if (!meter) throw new Error('hook 还没渲染');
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
      for (let i = 0; i < buf.length; i++) {
        // 200Hz 正弦（采样率按 48k 写）：自相关能稳定检出基频
        buf[i] = 0.5 * Math.sin((2 * Math.PI * 200 * i) / 48000);
      }
    },
  };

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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('usePitchMeter', () => {
  it('ensureMic 只申请一次麦克风，第二次复用同一路流', async () => {
    expect(getMeter().micOpened).toBe(false);
    await act(async () => {
      await getMeter().ensureMic();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getMeter().micOpened).toBe(true);
    expect(ctxs).toHaveLength(1);

    await act(async () => {
      await getMeter().ensureMic();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(ctxs).toHaveLength(1);
  });

  it('每 70ms 采一帧，统计按 400ms 节流', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    expect(raf).toHaveLength(1);

    await act(async () => {
      frame(100);
    });
    const firstHz = getMeter().hz;
    expect(typeof firstHz).toBe('number');
    expect(firstHz ?? 0).toBeGreaterThan(60);
    expect(getMeter().stats).toBeNull();

    await act(async () => {
      frame(200);
    });
    await act(async () => {
      frame(300);
    });
    expect(getMeter().stats).toBeNull();

    await act(async () => {
      frame(400);
    });
    const stats = getMeter().stats;
    expect(stats).not.toBeNull();
    expect(stats?.count).toBe(4);
    expect(stats?.median ?? 0).toBeGreaterThan(60);
  });

  it('采样缓冲跨帧复用，不是每帧新分配', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await act(async () => {
      frame(100);
    });
    await act(async () => {
      frame(200);
    });
    await act(async () => {
      frame(300);
    });
    expect(analyser.buffers).toHaveLength(3);
    expect(analyser.buffers[1]).toBe(analyser.buffers[0]);
    expect(analyser.buffers[2]).toBe(analyser.buffers[0]);
  });

  it('stopMeter 停掉 rAF 并清空 hz；resetStats 清空统计', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    act(() => {
      getMeter().startMeter();
    });
    await act(async () => {
      frame(100);
    });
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

  it('卸载时停掉音轨并关闭 AudioContext', async () => {
    await act(async () => {
      await getMeter().ensureMic();
    });
    await act(async () => {
      root?.unmount();
    });
    root = null;
    expect(tracks[0].stop).toHaveBeenCalledTimes(1);
    expect(ctxs[0].close).toHaveBeenCalledTimes(1);
  });
});
