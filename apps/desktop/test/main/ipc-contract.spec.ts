import { existsSync, promises as fsp } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { closeDb } from '../../src/main/db';
import { registerIpc } from '../../src/main/ipc';
import { test as it } from './main-fixture';

// 主进程才有的 electron 对象：只打桩 ipc.ts 真正碰到的入口
const electronMock = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
  saveDialog: vi.fn(),
  openPath: vi.fn(async (_dir: string) => ''),
  overlay: vi.fn(),
  fromWebContents: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) =>
      name === 'downloads' ? 'downloads-dir' : 'user-data-dir',
    getAppPath: () => 'app-path-dir',
    getVersion: () => '9.9.9',
  },
  BrowserWindow: {
    fromWebContents: electronMock.fromWebContents,
  },
  dialog: { showSaveDialog: electronMock.saveDialog },
  ipcMain: {
    handle: (
      channel: string,
      fn: (event: unknown, ...args: unknown[]) => unknown,
    ) => {
      electronMock.handlers.set(channel, fn);
    },
  },
  shell: { openPath: electronMock.openPath },
}));

let root = '';

function call<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
  const handler = electronMock.handlers.get(channel);
  expect.assert(handler, '未注册的通道：' + channel);
  return Promise.resolve(handler({}, ...args) as T);
}

function callFrom<T = unknown>(
  channel: string,
  sender: unknown,
  ...args: unknown[]
): Promise<T> {
  const handler = electronMock.handlers.get(channel);
  expect.assert(handler, '未注册的通道：' + channel);
  return Promise.resolve(handler({ sender }, ...args) as T);
}

it.beforeEach(({ dataRoot }) => {
  root = dataRoot;
  electronMock.handlers.clear();
  electronMock.saveDialog.mockReset();
  electronMock.openPath.mockClear();
  electronMock.overlay.mockReset();
  electronMock.fromWebContents.mockReset();
  electronMock.fromWebContents.mockReturnValue({
    setTitleBarOverlay: electronMock.overlay,
  });
  registerIpc();
});

afterEach(() => {
  closeDb();
});

describe('registerIpc', () => {
  it('注册全部 12 条通道', () => {
    expect([...electronMock.handlers.keys()].sort()).toEqual([
      'app:info',
      'data:export',
      'data:openFolder',
      'data:reset',
      'rec:list',
      'rec:openFolder',
      'rec:read',
      'rec:remove',
      'rec:save',
      'state:load',
      'state:save',
      'window:titlebar-theme',
    ]);
  });

  it('state:save 拒绝非对象载荷且不碰磁盘', async () => {
    expect(await call('state:save', 'abc')).toEqual({
      ok: false,
      error: 'state 必须是对象',
    });
    expect(await call('state:save', [1, 2])).toEqual({
      ok: false,
      error: 'state 必须是对象',
    });
    await expect(
      fsp.access(join(root, 'data', 'voice-training.db')),
    ).rejects.toThrow();
  });

  it('state:save 落盘后 state:load 读回同一份', async () => {
    const state = {
      v: 1,
      createdAt: 0,
      profile: { startDate: '', trainingDays: [], minutes: 20, goals: [] },
      plan: null,
      checkins: {},
      assessments: [],
      scores: null,
    };
    const saved = await call<{ ok: boolean; savedAt: number }>(
      'state:save',
      state,
    );
    expect(saved.ok).toBe(true);
    expect(typeof saved.savedAt).toBe('number');
    expect(await call('state:load')).toEqual({ ok: true, state });
  });

  it('rec:save 校验入参形状', async () => {
    expect(await call('rec:save', 'oops')).toEqual({
      ok: false,
      error: 'rec:save 入参 必须是对象',
    });
    expect(
      await call('rec:save', {
        week: 'W01',
        name: 'a',
        data: 'notbytes',
      }),
    ).toEqual({ ok: false, error: 'data 必须是 Uint8Array' });
    expect(
      await call('rec:save', {
        week: 123,
        name: 'a',
        data: new Uint8Array([1]),
      }),
    ).toEqual({ ok: false, error: 'week 必须是非空字符串' });
    expect(
      await call('rec:save', {
        week: 'W01',
        name: '',
        data: new Uint8Array([1]),
      }),
    ).toEqual({ ok: false, error: 'name 必须是非空字符串' });
  });

  it('rec:save 拒绝超限体积', async () => {
    const huge = new Uint8Array(4);
    // 不真分配 128MB：只把实例上的 length 影子盖掉，让长度检查看到超限值
    Object.defineProperty(huge, 'length', {
      value: 128 * 1024 * 1024 + 1,
    });
    expect(
      await call('rec:save', { week: 'W01', name: 'a', data: huge }),
    ).toEqual({ ok: false, error: '录音体积超限' });
  });

  it('录音的保存 / 列举 / 读取 / 删除走同一套路径口径', async () => {
    const saved = await call<{ ok: boolean; rel: string; bytes: number }>(
      'rec:save',
      { week: 'W01', name: 'probe', data: new Uint8Array([1, 2, 3]) },
    );
    expect(saved).toEqual({
      ok: true,
      rel: 'W01/probe.webm',
      bytes: 3,
    });

    const list = await call<{ ok: boolean; items: { rel: string }[] }>(
      'rec:list',
    );
    expect(list.ok).toBe(true);
    expect(list.items.map((i) => i.rel)).toEqual(['W01/probe.webm']);

    const read = await call<{
      ok: boolean;
      data: Uint8Array;
      mime: string;
    }>('rec:read', 'W01/probe.webm');
    expect(read.ok).toBe(true);
    expect(Array.from(read.data)).toEqual([1, 2, 3]);
    expect(read.mime).toBe('audio/webm');

    expect(await call('rec:remove', 'W01/probe.webm')).toEqual({ ok: true });
    expect(await call('rec:read', 'W01/probe.webm')).toEqual({
      ok: false,
      error: '文件不存在：W01/probe.webm',
    });
  });

  it('两个 openFolder 通道都调 shell.openPath', async () => {
    expect(await call('rec:openFolder')).toMatchObject({ ok: true });
    expect(await call('data:openFolder')).toMatchObject({ ok: true });
    expect(electronMock.openPath).toHaveBeenCalledTimes(2);
  });

  it('data:export 校验 text、掐掉建议名里的目录成分、取消走失败信封', async () => {
    expect(await call('data:export', 123, 'x.json')).toEqual({
      ok: false,
      error: 'text 必须是字符串',
    });

    const outFile = join(root, 'export.json');
    electronMock.saveDialog.mockResolvedValueOnce({
      canceled: false,
      filePath: outFile,
    });
    expect(await call('data:export', '{"v":1}', '../../evil.json')).toEqual({
      ok: true,
      path: outFile,
    });
    const options = electronMock.saveDialog.mock.calls.at(-1)?.[0] as {
      defaultPath: string;
    };
    expect(options.defaultPath.endsWith('evil.json')).toBe(true);
    expect(options.defaultPath).not.toContain('..');
    expect(await fsp.readFile(outFile, 'utf8')).toBe('{"v":1}');

    electronMock.saveDialog.mockResolvedValueOnce({ canceled: true });
    expect(await call('data:export', '{}', 'x.json')).toEqual({
      ok: false,
      error: '已取消',
    });
  });

  it('app:info 返回数据根与版本', async () => {
    expect(await call('app:info')).toEqual({
      ok: true,
      root: resolve(root),
      version: '9.9.9',
    });
  });

  it('state:load 无状态返回 null，损坏 JSON 返回失败信封', async () => {
    expect(await call('state:load')).toEqual({ ok: true, state: null });

    await fsp.mkdir(join(root, 'data'), { recursive: true });
    await fsp.writeFile(
      join(root, 'data', 'voice-training.db'),
      '{broken',
      'utf8',
    );
    const res = await call<{ ok: boolean; error?: string }>('state:load');
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('rec:remove 拒绝非法相对路径并返回失败信封', async () => {
    for (const bad of ['W01/../../evil.webm', 'W01/..', 'a:b.webm']) {
      expect(await call('rec:remove', bad)).toEqual({
        ok: false,
        error: 'bad path',
      });
    }
  });

  it('rec:list 在数据目录无法创建时返回失败信封', async () => {
    const blocker = join(root, 'not-a-dir');
    await fsp.writeFile(blocker, 'x', 'utf8');
    vi.stubEnv('VT_DATA_ROOT', blocker);

    const res = await call<{ ok: boolean; error?: string }>('rec:list');
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('data:reset 清除状态与录音并重建目录，保留无关文件', async () => {
    const dbFile = join(root, 'data', 'voice-training.db');
    const keepFile = join(root, 'data', 'keep.txt');
    const recFile = join(root, 'recordings', 'W01', 'a.webm');
    expect(await call('state:save', { v: 1 })).toMatchObject({ ok: true });
    await fsp.mkdir(join(root, 'recordings', 'W01'), { recursive: true });
    await fsp.writeFile(keepFile, 'keep', 'utf8');
    await fsp.writeFile(recFile, 'x', 'utf8');
    expect(existsSync(dbFile)).toBe(true);

    expect(await call('data:reset')).toEqual({ ok: true });

    expect(existsSync(dbFile)).toBe(false);
    expect(await call('state:load')).toEqual({ ok: true, state: null });
    expect(existsSync(recFile)).toBe(false);
    expect(existsSync(join(root, 'data'))).toBe(true);
    expect(existsSync(join(root, 'recordings'))).toBe(true);
    expect(existsSync(keepFile)).toBe(true);
  });

  it('data:reset 在数据根不是目录时返回失败信封', async () => {
    const blocker = join(root, 'not-a-dir');
    await fsp.writeFile(blocker, 'x', 'utf8');
    vi.stubEnv('VT_DATA_ROOT', blocker);

    const res = await call<{ ok: boolean; error?: string }>('data:reset');
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('openFolder 在 shell.openPath 失败时返回失败信封，非 Error 也折叠为文本', async () => {
    electronMock.openPath.mockRejectedValueOnce(new Error('rec open failed'));
    expect(await call('rec:openFolder')).toEqual({
      ok: false,
      error: 'rec open failed',
    });

    electronMock.openPath.mockRejectedValueOnce(new Error('data open failed'));
    expect(await call('data:openFolder')).toEqual({
      ok: false,
      error: 'data open failed',
    });

    electronMock.openPath.mockRejectedValueOnce('磁盘不可用');
    expect(await call('rec:openFolder')).toEqual({
      ok: false,
      error: '磁盘不可用',
    });
  });

  it('window:titlebar-theme 按明暗主题调用 setTitleBarOverlay', async () => {
    const sender = { id: 1 };
    expect(await callFrom('window:titlebar-theme', sender, 'light')).toEqual({
      ok: true,
    });
    expect(electronMock.fromWebContents).toHaveBeenLastCalledWith(sender);
    expect(electronMock.overlay).toHaveBeenLastCalledWith({
      color: '#F8F3EA',
      symbolColor: '#5C5449',
      height: 40,
    });

    expect(await callFrom('window:titlebar-theme', sender, 'dark')).toEqual({
      ok: true,
    });
    expect(electronMock.overlay).toHaveBeenLastCalledWith({
      color: '#201D19',
      symbolColor: '#B3A898',
      height: 40,
    });
  });

  it('window:titlebar-theme 拒绝非法 mode，返回失败信封且不碰窗口', async () => {
    for (const bad of ['system', 'Light', '', null, undefined, 1]) {
      const res = await callFrom<{ ok: boolean; error?: string }>(
        'window:titlebar-theme',
        {},
        bad,
      );
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
    }
    expect(electronMock.fromWebContents).not.toHaveBeenCalled();
    expect(electronMock.overlay).not.toHaveBeenCalled();
  });

  it('window:titlebar-theme 找不到窗口仍返回 ok，不抛错', async () => {
    electronMock.fromWebContents.mockReturnValueOnce(null);
    expect(await callFrom('window:titlebar-theme', {}, 'dark')).toEqual({
      ok: true,
    });
    expect(electronMock.overlay).not.toHaveBeenCalled();
  });

  it('window:titlebar-theme 窗口不支持 overlay 时静默成功', async () => {
    electronMock.fromWebContents.mockReturnValueOnce({});
    expect(await callFrom('window:titlebar-theme', {}, 'light')).toEqual({
      ok: true,
    });
  });

  it('window:titlebar-theme 在 overlay 抛错时返回失败信封', async () => {
    electronMock.overlay.mockImplementationOnce(() => {
      throw new Error('overlay unavailable');
    });
    expect(await callFrom('window:titlebar-theme', {}, 'dark')).toEqual({
      ok: false,
      error: 'overlay unavailable',
    });
  });
});
