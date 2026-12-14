import { useRecorder, type Recorder } from '@/hooks/useRecorder';
import { loadRecordingSources } from '@/lib/recordings';
import type { VTApi } from '@vt/shared';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('useRecorder 录音采集', () => {
  class FakeBlob {
    static instances: FakeBlob[] = [];
    parts: unknown[];
    type: string;

    constructor(parts: unknown[] = [], options?: BlobPropertyBag) {
      this.parts = parts;
      this.type = options?.type ?? '';
      FakeBlob.instances.push(this);
    }
  }

  class FakeMediaRecorder {
    static isTypeSupported = vi.fn((_mimeType: string) => true);
    static instances: FakeMediaRecorder[] = [];

    stream: MediaStream;
    options?: MediaRecorderOptions;
    state: 'inactive' | 'recording' = 'inactive';
    mimeType = '';
    timeslice?: number;
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;

    start = vi.fn((timeslice?: number) => {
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
      this.mimeType = options?.mimeType ?? '';
      FakeMediaRecorder.instances.push(this);
    }
  }

  const stream = {} as MediaStream;
  const onBlob = vi.fn<(blob: Blob) => void>();

  let recorder: Recorder | null = null;
  let root: Root | null = null;
  let container: HTMLDivElement;

  function Harness(): null {
    recorder = useRecorder(onBlob);
    return null;
  }

  function getRecorder(): Recorder {
    if (!recorder) throw new Error('hook 还没渲染');
    return recorder;
  }

  async function unmount(): Promise<void> {
    if (!root) return;
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }

  beforeEach(async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-01T10:00:00.000Z'));
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('Blob', FakeBlob);
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.isTypeSupported.mockReset();
    FakeMediaRecorder.isTypeSupported.mockReturnValue(true);
    FakeBlob.instances = [];
    onBlob.mockReset();
    recorder = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(createElement(Harness));
    });
  });

  afterEach(async () => {
    await unmount();
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('useRecorder', () => {
    it('start 开始录音并每 250ms 刷新 elapsedMs', () => {
      act(() => {
        getRecorder().start(stream);
      });

      expect(FakeMediaRecorder.isTypeSupported).toHaveBeenCalledWith(
        'audio/webm;codecs=opus',
      );
      expect(FakeMediaRecorder.instances).toHaveLength(1);
      const rec = FakeMediaRecorder.instances[0];
      expect(rec.stream).toBe(stream);
      expect(rec.options?.mimeType).toBe('audio/webm;codecs=opus');
      expect(rec.start).toHaveBeenCalledWith(250);
      expect(rec.state).toBe('recording');
      expect(getRecorder().recording).toBe(true);
      expect(getRecorder().elapsedMs).toBe(0);

      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(getRecorder().elapsedMs).toBe(250);

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(getRecorder().elapsedMs).toBe(750);
    });

    it('不支持 opus 时回退到 audio/webm', () => {
      FakeMediaRecorder.isTypeSupported.mockReturnValue(false);

      act(() => {
        getRecorder().start(stream);
      });

      expect(FakeMediaRecorder.isTypeSupported).toHaveBeenCalledWith(
        'audio/webm;codecs=opus',
      );
      expect(FakeMediaRecorder.instances).toHaveLength(1);
      expect(FakeMediaRecorder.instances[0].options?.mimeType).toBe(
        'audio/webm',
      );
    });

    it('收集非空 chunk，stop 交给 onBlob(Blob)，2.6 秒后重置', () => {
      act(() => {
        getRecorder().start(stream);
      });
      const rec = FakeMediaRecorder.instances[0];
      const chunk1 = { size: 4 } as unknown as Blob;
      const empty = { size: 0 } as unknown as Blob;
      const chunk2 = { size: 7 } as unknown as Blob;

      act(() => {
        rec.ondataavailable?.({ data: chunk1 });
        rec.ondataavailable?.({ data: empty });
        rec.ondataavailable?.({ data: chunk2 });
        vi.advanceTimersByTime(1000);
      });
      expect(getRecorder().elapsedMs).toBe(1000);

      act(() => {
        getRecorder().stop();
      });

      expect(rec.stop).toHaveBeenCalledTimes(1);
      expect(rec.state).toBe('inactive');
      expect(onBlob).toHaveBeenCalledTimes(1);
      const blob = onBlob.mock.calls[0][0] as unknown as FakeBlob;
      expect(blob).toBeInstanceOf(FakeBlob);
      expect(blob.type).toBe('audio/webm');
      expect(blob.parts).toEqual([chunk1, chunk2]);
      expect(getRecorder().recording).toBe(false);
      expect(getRecorder().elapsedMs).toBe(1000);
      expect(getRecorder().justSaved).toBe(true);

      act(() => {
        vi.advanceTimersByTime(2599);
      });
      expect(getRecorder().justSaved).toBe(true);
      expect(getRecorder().elapsedMs).toBe(1000);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(getRecorder().justSaved).toBe(false);
      expect(getRecorder().elapsedMs).toBe(0);
    });

    it('重复 start 被忽略，不会新建 recorder 或重置计时', () => {
      act(() => {
        getRecorder().start(stream);
      });
      const first = FakeMediaRecorder.instances[0];

      act(() => {
        vi.advanceTimersByTime(250);
      });
      act(() => {
        getRecorder().start(stream);
      });

      expect(FakeMediaRecorder.instances).toHaveLength(1);
      expect(first.start).toHaveBeenCalledTimes(1);
      expect(getRecorder().elapsedMs).toBe(250);
      expect(getRecorder().recording).toBe(true);
    });

    it('未开始就 stop 是无操作', () => {
      act(() => {
        getRecorder().stop();
      });

      expect(FakeMediaRecorder.instances).toHaveLength(0);
      expect(onBlob).not.toHaveBeenCalled();
      expect(getRecorder().recording).toBe(false);
      expect(getRecorder().elapsedMs).toBe(0);
      expect(getRecorder().justSaved).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('停止后再次 stop 不重排重置计时器、不吞掉 justSaved', () => {
      act(() => {
        getRecorder().start(stream);
      });
      const rec = FakeMediaRecorder.instances[0];
      act(() => {
        vi.advanceTimersByTime(500);
      });
      act(() => {
        getRecorder().stop();
      });
      expect(getRecorder().justSaved).toBe(true);
      expect(vi.getTimerCount()).toBe(1);

      act(() => {
        getRecorder().stop();
      });
      expect(rec.stop).toHaveBeenCalledTimes(1);
      expect(getRecorder().justSaved).toBe(true);

      act(() => {
        vi.advanceTimersByTime(2600);
      });
      expect(getRecorder().justSaved).toBe(false);
      expect(getRecorder().elapsedMs).toBe(0);
    });

    it('卸载时停止正在录音的 recorder，并清掉刷新定时器', async () => {
      act(() => {
        getRecorder().start(stream);
      });
      const rec = FakeMediaRecorder.instances[0];
      expect(vi.getTimerCount()).toBe(1);

      await unmount();

      expect(rec.stop).toHaveBeenCalledTimes(1);
      expect(rec.state).toBe('inactive');
      expect(onBlob).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('卸载时也清掉 justSaved 的 2.6 秒重置定时器', async () => {
      act(() => {
        getRecorder().start(stream);
        vi.advanceTimersByTime(500);
      });
      act(() => {
        getRecorder().stop();
      });
      expect(vi.getTimerCount()).toBe(1);

      await unmount();

      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe('loadRecordingSources 录音读取', () => {
  const ITEMS = [
    { rel: 'W01/a.webm', week: 'W01', size: 3, mtime: 1 },
    { rel: 'W02/b.webm', week: 'W02', size: 2, mtime: 2 },
  ];

  let urlSeq = 0;
  const createObjectURL = vi.fn((blob: Blob) => {
    urlSeq += 1;
    return 'blob:' + blob.type + ':' + urlSeq;
  });

  function stubRead(
    read: (rel: string) => Promise<unknown>,
  ): ReturnType<typeof vi.fn> {
    const fn = vi.fn(read);
    window.vt = {
      rec: { read: fn },
    } as unknown as VTApi;
    return fn;
  }

  beforeEach(() => {
    urlSeq = 0;
    createObjectURL.mockClear();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    // jsdom 没实现 createObjectURL，去掉后不影响别的用例
    Reflect.deleteProperty(URL, 'createObjectURL');
  });

  describe('loadRecordingSources', () => {
    it('每条录音并发读：全部 read 发出后才逐个返回', async () => {
      const pending: (() => void)[] = [];
      const read = stubRead(
        () =>
          new Promise((resolve) => {
            pending.push(() =>
              resolve({
                ok: true,
                data: new Uint8Array([1]),
                mime: 'audio/webm',
              }),
            );
          }),
      );

      const done = loadRecordingSources(ITEMS);
      // 同步段结束时两条 read 都已经发出，而一个都还没回来
      expect(read).toHaveBeenCalledTimes(2);
      expect(pending).toHaveLength(2);

      pending[0]();
      pending[1]();
      expect(await done).toEqual({
        'W01/a.webm': 'blob:audio/webm:1',
        'W02/b.webm': 'blob:audio/webm:2',
      });
    });

    it('单条读失败只跳过它，其余照常出 objectURL', async () => {
      stubRead(async (rel) =>
        rel === 'W02/b.webm'
          ? { ok: false, error: '读不出来' }
          : { ok: true, data: new Uint8Array([7, 8]), mime: 'audio/ogg' },
      );

      expect(await loadRecordingSources(ITEMS)).toEqual({
        'W01/a.webm': 'blob:audio/ogg:1',
      });
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blob = createObjectURL.mock.calls[0]?.[0] as Blob;
      expect(blob.type).toBe('audio/ogg');
      expect(blob.size).toBe(2);
    });

    it('空列表不读也不建 URL', async () => {
      const read = stubRead(async () => ({
        ok: true,
        data: new Uint8Array(),
        mime: 'audio/webm',
      }));
      expect(await loadRecordingSources([])).toEqual({});
      expect(read).not.toHaveBeenCalled();
      expect(createObjectURL).not.toHaveBeenCalled();
    });
  });
});
