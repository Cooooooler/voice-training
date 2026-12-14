import type { VTApi } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadRecordingSources } from './recordings';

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
