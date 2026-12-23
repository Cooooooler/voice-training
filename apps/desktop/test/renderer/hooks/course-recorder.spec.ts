import {
  useCourseRecorder,
  type CourseRecorder,
  type CourseRecorderOptions,
} from '@/hooks/useCourseRecorder';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('useCourseRecorder 课程录音器', () => {
  class FakeBlob {
    parts: FakeChunk[];
    type: string;
    size: number;
    constructor(parts: FakeChunk[] = [], options?: BlobPropertyBag) {
      this.parts = parts;
      this.type = options?.type ?? '';
      this.size = parts.reduce((sum, p) => sum + (p?.size ?? 0), 0);
    }
  }

  type FakeChunk = { size: number } | null;

  class FakeMediaRecorder {
    static instances: FakeMediaRecorder[] = [];
    static isTypeSupported = vi.fn((_mimeType: string) => true);
    static failStart = false;
    state: 'inactive' | 'recording' = 'inactive';
    timeslice?: number;
    stream: MediaStream;
    options?: MediaRecorderOptions;
    ondataavailable: ((e: { data: FakeChunk }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    start = vi.fn((timeslice?: number) => {
      if (FakeMediaRecorder.failStart) throw new Error('start failed');
      this.state = 'recording';
      this.timeslice = timeslice;
    });
    stop = vi.fn(() => {
      if (this.state !== 'recording') return;
      this.state = 'inactive';
      this.onstop?.();
    });
    constructor(stream: MediaStream, options?: MediaRecorderOptions) {
      this.stream = stream;
      this.options = options;
      FakeMediaRecorder.instances.push(this);
    }
  }

  const trackStop = vi.fn();
  function makeStream() {
    return {
      getTracks: () => [{ stop: trackStop }, { stop: trackStop }],
    } as unknown as MediaStream;
  }
  const stream = makeStream();
  const onError = vi.fn<(error: Error) => void>();

  let recorder: CourseRecorder | null = null;
  let root: Root | null = null;
  let container: HTMLDivElement;

  function Harness(props: CourseRecorderOptions): null {
    recorder = useCourseRecorder(props);
    return null;
  }

  function getRecorder(): CourseRecorder {
    expect.assert(recorder, 'hook 还没渲染');
    return recorder;
  }

  function getRec(): FakeMediaRecorder {
    const rec = FakeMediaRecorder.instances[0];
    expect.assert(rec, '尚未创建 MediaRecorder');
    return rec;
  }

  function chunk(size: number): FakeChunk {
    return { size };
  }

  async function unmount(): Promise<void> {
    if (!root) return;
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }

  async function render(
    options: CourseRecorderOptions = { onError },
  ): Promise<void> {
    await act(async () => {
      root?.render(createElement(Harness, options));
    });
  }

  beforeEach(async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('Blob', FakeBlob);
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.failStart = false;
    FakeMediaRecorder.isTypeSupported.mockReset();
    FakeMediaRecorder.isTypeSupported.mockReturnValue(true);
    trackStop.mockReset();
    onError.mockReset();
    recorder = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await render();
  });

  afterEach(async () => {
    await unmount();
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('start 优先 opus，重复 start 被忽略，按 250ms 切片并收集非空 chunk', () => {
    act(() => {
      getRecorder().start(stream);
    });
    const rec = getRec();
    expect(FakeMediaRecorder.isTypeSupported).toHaveBeenCalledWith(
      'audio/webm;codecs=opus',
    );
    expect(rec.options?.mimeType).toBe('audio/webm;codecs=opus');
    expect(rec.start).toHaveBeenCalledWith(250);
    expect(rec.state).toBe('recording');

    act(() => {
      rec.ondataavailable?.({ data: chunk(4) });
      rec.ondataavailable?.({ data: chunk(0) });
      rec.ondataavailable?.({ data: null });
      rec.ondataavailable?.({ data: chunk(6) });
      getRecorder().start(makeStream());
    });
    expect(FakeMediaRecorder.instances).toHaveLength(1);
    expect(rec.start).toHaveBeenCalledTimes(1);

    const onBlob = vi.fn();
    act(() => {
      getRecorder().save(onBlob);
    });
    expect(onBlob).toHaveBeenCalledTimes(1);
    const blob = onBlob.mock.calls[0][0] as unknown as FakeBlob;
    expect(blob.type).toBe('audio/webm');
    expect(blob.parts).toEqual([chunk(4), chunk(6)]);
    expect(blob.size).toBe(10);
  });

  it('不支持 opus 时回退到 audio/webm', () => {
    FakeMediaRecorder.isTypeSupported.mockReturnValue(false);
    act(() => {
      getRecorder().start(stream);
    });
    expect(getRec().options?.mimeType).toBe('audio/webm');
  });

  it('rec.start 抛异常时清理麦克风并 rethrow，之后可以重新 start', () => {
    FakeMediaRecorder.failStart = true;
    expect(() => {
      act(() => {
        getRecorder().start(stream);
      });
    }).toThrow('start failed');
    expect(trackStop).toHaveBeenCalledTimes(2);

    FakeMediaRecorder.failStart = false;
    act(() => {
      getRecorder().start(stream);
    });
    expect(FakeMediaRecorder.instances).toHaveLength(2);
    expect(FakeMediaRecorder.instances[1].state).toBe('recording');
  });

  it('录音中 save：intent=save、只调一次 stop，onstop 以 audio/webm Blob 回调一次并释放 tracks', () => {
    const onBlob = vi.fn();
    act(() => {
      getRecorder().start(stream);
      getRec().ondataavailable?.({ data: chunk(9) });
    });
    const rec = getRec();
    act(() => {
      getRecorder().save(onBlob);
    });
    expect(rec.stop).toHaveBeenCalledTimes(1);
    expect(rec.state).toBe('inactive');
    expect(onBlob).toHaveBeenCalledTimes(1);
    const blob = onBlob.mock.calls[0][0] as unknown as FakeBlob;
    expect(blob.type).toBe('audio/webm');
    expect(blob.parts).toEqual([chunk(9)]);
    expect(trackStop).toHaveBeenCalledTimes(2);

    // 已 stop：再 save 走兜底分支，交空 Blob 且不再 stop
    const again = vi.fn();
    act(() => {
      getRecorder().save(again);
    });
    expect(rec.stop).toHaveBeenCalledTimes(1);
    expect(again).toHaveBeenCalledTimes(1);
    const empty = again.mock.calls[0][0] as unknown as FakeBlob;
    expect(empty.size).toBe(0);
    expect(empty.type).toBe('audio/webm');
  });

  it('未开始就 save：直接把空切片交成 0 字节 Blob，不创建 recorder', () => {
    const onBlob = vi.fn();
    act(() => {
      getRecorder().save(onBlob);
    });
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(onBlob).toHaveBeenCalledTimes(1);
    const blob = onBlob.mock.calls[0][0] as unknown as FakeBlob;
    expect(blob.size).toBe(0);
    expect(trackStop).not.toHaveBeenCalled();
  });

  it('录音中 discard：stop 但不回调 Blob，清空 chunks 并释放 tracks；随后 save 得空 Blob', () => {
    const onBlob = vi.fn();
    act(() => {
      getRecorder().start(stream);
      getRec().ondataavailable?.({ data: chunk(5) });
    });
    const rec = getRec();
    act(() => {
      getRecorder().discard();
    });
    expect(rec.stop).toHaveBeenCalledTimes(1);
    expect(rec.state).toBe('inactive');
    expect(onBlob).not.toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalledTimes(2);

    // 提前 discard 后马上 save：不会交出旧切片
    const late = vi.fn();
    act(() => {
      getRecorder().save(late);
    });
    expect(late).toHaveBeenCalledTimes(1);
    expect((late.mock.calls[0][0] as unknown as FakeBlob).size).toBe(0);
    expect(rec.stop).toHaveBeenCalledTimes(1);
  });

  it('没有 recorder 或 recorder 非 recording 时 discard 直接释放 stream 且不报错', () => {
    act(() => {
      getRecorder().discard();
    });
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(trackStop).not.toHaveBeenCalled();

    // recorder 存在但已非 recording（比如被外部停掉，onstop 还没回调）
    act(() => {
      getRecorder().start(stream);
    });
    const rec = getRec();
    rec.state = 'inactive';
    act(() => {
      getRecorder().discard();
    });
    expect(rec.stop).not.toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalledTimes(2);

    // recorder 非 recording 时 save：把现有切片直接交成 Blob 并释放 stream
    act(() => {
      getRecorder().start(stream);
    });
    const second = FakeMediaRecorder.instances[1];
    act(() => {
      second.ondataavailable?.({ data: chunk(3) });
    });
    second.state = 'inactive';
    const onBlob = vi.fn();
    act(() => {
      getRecorder().save(onBlob);
    });
    expect(second.stop).not.toHaveBeenCalled();
    expect(onBlob).toHaveBeenCalledTimes(1);
    const blob = onBlob.mock.calls[0][0] as unknown as FakeBlob;
    expect(blob.parts).toEqual([chunk(3)]);
    // 4 个 track（两次 stream 各 2 个）：start 失败时未释放，discard 释放 2 个，save 释放 2 个
    expect(trackStop).toHaveBeenCalledTimes(4);
  });

  it('rec.onerror 带 e.error：释放 tracks、清 chunks、回调 onError；之后 save 为空 Blob', () => {
    const onBlob = vi.fn();
    const cause = new Error('设备掉线');
    act(() => {
      getRecorder().start(stream);
      getRec().ondataavailable?.({ data: chunk(7) });
    });
    const rec = getRec();
    act(() => {
      rec.onerror?.({ error: cause } as unknown as Event);
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(cause);
    expect(trackStop).toHaveBeenCalledTimes(2);

    act(() => {
      getRecorder().save(onBlob);
    });
    expect(onBlob).toHaveBeenCalledTimes(1);
    expect((onBlob.mock.calls[0][0] as unknown as FakeBlob).size).toBe(0);
    expect(trackStop).toHaveBeenCalledTimes(2);
  });

  it('rec.onerror 无 e.error 时用默认 Error；未传 onError 也不抛', async () => {
    await render({});
    act(() => {
      getRecorder().start(stream);
      getRec().onerror?.({} as Event);
    });
    expect(trackStop).toHaveBeenCalledTimes(2);

    await render({ onError });
    act(() => {
      getRecorder().start(stream);
    });
    act(() => {
      getRec().onerror?.({} as Event);
    });
    expect(onError).toHaveBeenCalledTimes(1);
    const err = onError.mock.calls[0][0];
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('录音器出错');
    expect(trackStop).toHaveBeenCalledTimes(4);
  });

  it('卸载时自动 discard 正在录的音频，不回调 Blob 并释放 tracks', async () => {
    act(() => {
      getRecorder().start(stream);
      getRec().ondataavailable?.({ data: chunk(8) });
    });
    const rec = getRec();
    const onBlob = vi.fn();
    await unmount();
    expect(rec.stop).toHaveBeenCalledTimes(1);
    expect(rec.state).toBe('inactive');
    expect(onBlob).not.toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalledTimes(2);
  });
});
