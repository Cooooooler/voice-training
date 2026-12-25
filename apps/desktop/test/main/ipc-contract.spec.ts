import { existsSync, promises as fsp } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { closeDb } from '../../src/main/db';
import { registerIpc } from '../../src/main/ipc';
import { test as it } from './main-fixture';
import { fullState } from './state-fixtures';
// 主进程才有的 electron 对象：只打桩 ipc.ts 真正碰到的入口
const electronMock = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
  saveDialog: vi.fn(),
  openPath: vi.fn(async (_dir: string) => ''),
  fromWebContents: vi.fn(),
  minimize: vi.fn(),
  maximize: vi.fn(),
  unmaximize: vi.fn(),
  close: vi.fn(),
  isMaximized: vi.fn(),
  notif: vi.fn(),
  notifShow: vi.fn(),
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
  Notification: Object.assign(
    class {
      show = electronMock.notifShow;
      constructor(options: unknown) {
        electronMock.notif(options);
      }
    },
    { isSupported: () => true },
  ),
  shell: { openPath: electronMock.openPath },
}));
let root = '';
/** 发送方所在窗口的完整假件：控制方法与 isMaximized 全走同一个 mock */
function fakeWin(): Record<string, unknown> {
  return {
    minimize: electronMock.minimize,
    maximize: electronMock.maximize,
    unmaximize: electronMock.unmaximize,
    close: electronMock.close,
    isMaximized: electronMock.isMaximized,
  };
}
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
const failWith = (error: string) => ({ ok: false, error });
it.beforeEach(({ dataRoot }) => {
  root = dataRoot;
  electronMock.handlers.clear();
  electronMock.saveDialog.mockReset();
  electronMock.openPath.mockClear();
  for (const fn of [
    electronMock.minimize,
    electronMock.maximize,
    electronMock.unmaximize,
    electronMock.close,
    electronMock.isMaximized,
    electronMock.notif,
    electronMock.notifShow,
  ]) {
    fn.mockReset();
  }
  electronMock.isMaximized.mockReturnValue(false);
  electronMock.fromWebContents.mockReset();
  electronMock.fromWebContents.mockReturnValue(fakeWin());
  registerIpc();
});
afterEach(() => {
  closeDb();
});
describe('registerIpc', () => {
  it('注册全部 24 条通道', () => {
    const channels =
      'app:info app:notify-ai-done data:export data:openFolder data:reset ' +
      'rec:aiList rec:aiSave rec:commit rec:courseList rec:courseSave ' +
      'rec:discard rec:list rec:openFolder rec:read rec:remove rec:save ' +
      'rec:saveBaseline rec:sweep state:load state:save window:minimize ' +
      'window:toggle-maximize window:close window:is-maximized';
    expect([...electronMock.handlers.keys()].sort()).toEqual(
      channels.split(' ').sort(),
    );
  });
  it('state:save 拒绝非对象载荷且不碰磁盘', async () => {
    for (const bad of ['abc', [1, 2]]) {
      expect(await call('state:save', bad)).toEqual(
        failWith('state 必须是对象'),
      );
    }
    await expect(
      fsp.access(join(root, 'data', 'voice-training.db')),
    ).rejects.toThrow();
  });
  it('state:save 落盘后 state:load 读回同一份', async () => {
    const state = fullState();
    const saved = await call<{ ok: boolean; savedAt: number }>(
      'state:save',
      state,
    );
    expect(saved.ok).toBe(true);
    expect(typeof saved.savedAt).toBe('number');
    expect(await call('state:load')).toEqual({ ok: true, state });
  });
  it('rec:save 校验入参形状', async () => {
    const base = {
      round: 'R01',
      week: 'W01',
      name: 'a',
      data: new Uint8Array([1]),
    };
    const save = (patch: Record<string, unknown>) =>
      call('rec:save', { ...base, ...patch });
    const bad = (what: string) => failWith(what + ' 必须是非空字符串');
    expect(await call('rec:save', 'oops')).toEqual(
      failWith('rec:save 入参 必须是对象'),
    );
    expect(await save({ data: 'notbytes' })).toEqual(
      failWith('data 必须是 Uint8Array'),
    );
    expect(await save({ week: 123 })).toEqual(bad('week'));
    expect(await save({ round: 123 })).toEqual(bad('round'));
    expect(await save({ name: '' })).toEqual(bad('name'));
    for (const [v, e] of [
      ['oops', 'rec:saveBaseline 入参 必须是对象'],
      [[], 'rec:saveBaseline 入参 必须是对象'],
      [{}, 'data 必须是 Uint8Array'],
      [{ data: 'x' }, 'data 必须是 Uint8Array'],
      [{ data: new Uint8Array(0) }, 'empty body'],
    ] as const)
      expect(await call('rec:saveBaseline', v)).toEqual(failWith(e));
  });
  it('rec:save 拒绝超限体积', async () => {
    const huge = new Uint8Array(4);
    // 不真分配 128MB：只把实例上的 length 影子盖掉，让长度检查看到超限值
    Object.defineProperty(huge, 'length', { value: 128 * 1024 * 1024 + 1 });
    const input = { round: 'R01', week: 'W01', name: 'a', data: huge };
    expect(await call('rec:save', input)).toEqual(failWith('录音体积超限'));
    expect(await call('rec:saveBaseline', { data: huge })).toEqual(
      failWith('录音体积超限'),
    );
  });
  it('录音的保存 / 列举 / 读取 / 删除走同一套路径口径（两阶段：save 暂存，commit 归档）', async () => {
    const relPath = 'R01/W01/probe.webm';
    const input = {
      round: 'R01',
      week: 'W01',
      data: new Uint8Array([1, 2, 3]),
    };
    const saved = await call<{ ok: boolean; rel: string; bytes: number }>(
      'rec:save',
      { ...input, name: 'probe' },
    );
    expect(saved).toEqual({ ok: true, rel: relPath, bytes: 3 });
    // save 之后只在暂存区：录音库列举不到
    type List = { ok: boolean; items: { rel: string }[] };
    const before = await call<List>('rec:list');
    expect(before.ok).toBe(true);
    expect(before.items).toEqual([]);
    expect(await call('rec:commit', relPath)).toEqual({ ok: true });
    const list = await call<List>('rec:list');
    expect(list.ok).toBe(true);
    expect(list.items.map((i) => i.rel)).toEqual([relPath]);
    const read = await call<{
      ok: boolean;
      data: Uint8Array;
      mime: string;
    }>('rec:read', relPath);
    expect(read.ok).toBe(true);
    expect(Array.from(read.data)).toEqual([1, 2, 3]);
    expect(read.mime).toBe('audio/webm');
    expect(await call('rec:remove', relPath)).toEqual({ ok: true });
    expect(await call('rec:read', relPath)).toEqual(
      failWith('文件不存在：' + relPath),
    );
    // 基线录音走同一条两阶段口径，rel 为两段「基线录音/基线录音.webm」
    const base = '基线录音/基线录音.webm';
    const bdata = new Uint8Array([9, 8, 7]);
    expect(await call('rec:saveBaseline', { data: bdata })).toEqual({
      ok: true,
      rel: base,
      bytes: 3,
    });
    expect(await call('rec:read', base)).toMatchObject({
      ok: true,
      data: bdata,
    });
    expect(await call('rec:commit', base)).toEqual({ ok: true });
    const baseList = await call<List>('rec:list');
    expect(baseList.items).toMatchObject([
      { rel: base, round: '基线录音', week: '', size: 3 },
    ]);
    expect(await call('rec:remove', base)).toEqual({ ok: true });
    expect(await call('rec:read', base)).toEqual(
      failWith('文件不存在：' + base),
    );
  });
  it('rec:commit / rec:discard / rec:sweep 的入参校验与返回', async () => {
    const save = (name: string) =>
      call('rec:save', {
        round: 'R01',
        week: 'W01',
        name,
        data: new Uint8Array([1]),
      });
    const relErr = failWith('rel 必须是非空字符串');
    const usedErr = failWith('used 必须是字符串数组');
    expect(await call('rec:commit', '')).toEqual(relErr);
    expect(await call('rec:discard', 123)).toEqual(relErr);
    expect(await call('rec:sweep', 'nope')).toEqual(usedErr);
    expect(await call('rec:sweep', ['R01/W01/a.webm', 2])).toEqual(usedErr);
    // 暂存后 discard：不产生正式文件，录音库为空
    await save('tmp');
    expect(await call('rec:discard', 'R01/W01/tmp.webm')).toEqual({ ok: true });
    expect(await call('rec:commit', 'R01/W01/tmp.webm')).toEqual(
      failWith('文件不存在：R01/W01/tmp.webm'),
    );
    // 暂存区里被引用的一条补归档、没引用的一条被删，正式孤儿也被清
    await save('used');
    await save('stale');
    expect(await call('rec:sweep', ['R01/W01/used.webm'])).toEqual({
      ok: true,
      removed: 1,
      committed: 1,
    });
    const list = await call<{ ok: boolean; items: { rel: string }[] }>(
      'rec:list',
    );
    expect(list.items.map((i) => i.rel)).toEqual(['R01/W01/used.webm']);
  });
  it('两个 openFolder 通道都调 shell.openPath', async () => {
    expect(await call('rec:openFolder')).toMatchObject({ ok: true });
    expect(await call('data:openFolder')).toMatchObject({ ok: true });
    expect(electronMock.openPath).toHaveBeenCalledTimes(2);
  });
  it('data:export 校验 text、掐掉建议名里的目录成分、取消走失败信封', async () => {
    expect(await call('data:export', 123, 'x.json')).toEqual(
      failWith('text 必须是字符串'),
    );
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
    expect(await call('data:export', '{}', 'x.json')).toEqual(
      failWith('已取消'),
    );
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
    for (const bad of [
      'R01/W01/../../evil.webm',
      'R01/W01/..',
      'W01/a.webm',
      'a:b.webm',
    ]) {
      expect(await call('rec:remove', bad)).toEqual(failWith('bad path'));
    }
  });
  it('rec:aiSave 校验入参形状并拒绝非对象 result', async () => {
    const base = { rel: 'R01/W01/a.webm', result: { modelVersion: 'm' } };
    const resultErr = failWith('result 必须是对象');
    expect(await call('rec:aiSave', 'oops')).toEqual(
      failWith('rec:aiSave 入参 必须是对象'),
    );
    expect(await call('rec:aiSave', { ...base, rel: 123 })).toEqual(
      failWith('rel 必须是非空字符串'),
    );
    for (const bad of [null, [], 'x', 1]) {
      expect(await call('rec:aiSave', { ...base, result: bad })).toEqual(
        resultErr,
      );
    }
  });
  it('app:notify-ai-done 校验入参并走系统通知', async () => {
    const ok = { rel: 'r', title: 't', body: 'b' };
    for (const [input, error] of [
      ['x', 'app:notify-ai-done 入参 必须是对象'],
      [{ ...ok, rel: 1 }, 'rel 必须是非空字符串'],
      [{ ...ok, title: '' }, 'title 必须是非空字符串'],
      [{ ...ok, body: '' }, 'body 必须是非空字符串'],
    ] as const) {
      expect(await call('app:notify-ai-done', input)).toEqual(failWith(error));
    }
    expect(electronMock.notif).not.toHaveBeenCalled();
    expect(await call('app:notify-ai-done', ok)).toEqual({ ok: true });
    const icon = expect.stringMatching(/[\\/]resources[\\/]icon\.png$/);
    const opts = { title: 't', body: 'b', icon, silent: true };
    expect(electronMock.notif).toHaveBeenCalledExactlyOnceWith(opts);
    expect(electronMock.notifShow).toHaveBeenCalledTimes(1);
  });
  it('rec:aiSave 落盘后 rec:aiList 原样读回', async () => {
    const rel = 'R01/W01/ai.webm';
    const result = { modelVersion: 'm' };
    expect(await call('rec:aiList')).toEqual({ ok: true, items: [] });
    const saved = await call<{ ok: boolean; analyzedAt: number }>(
      'rec:aiSave',
      { rel, result },
    );
    expect(saved.ok).toBe(true);
    expect(typeof saved.analyzedAt).toBe('number');
    expect(await call('rec:aiList')).toEqual({
      ok: true,
      items: [{ rel, analyzedAt: saved.analyzedAt, result }],
    });
  });
  it('rec:list / data:reset 在数据根不是目录时返回失败信封', async () => {
    const blocker = join(root, 'not-a-dir');
    await fsp.writeFile(blocker, 'x', 'utf8');
    vi.stubEnv('VT_DATA_ROOT', blocker);
    for (const ch of ['rec:list', 'data:reset']) {
      const res = await call<{ ok: boolean; error?: string }>(ch);
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
    }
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
  it('openFolder 在 shell.openPath 失败时返回失败信封，非 Error 也折叠为文本', async () => {
    electronMock.openPath.mockRejectedValueOnce(new Error('rec open failed'));
    expect(await call('rec:openFolder')).toEqual(failWith('rec open failed'));
    electronMock.openPath.mockRejectedValueOnce(new Error('data open failed'));
    expect(await call('data:openFolder')).toEqual(failWith('data open failed'));
    electronMock.openPath.mockRejectedValueOnce('磁盘不可用');
    expect(await call('rec:openFolder')).toEqual(failWith('磁盘不可用'));
  });
  it('window:minimize / window:close 作用于发送方所在窗口', async () => {
    const sender = { id: 1 };
    expect(await callFrom('window:minimize', sender)).toEqual({ ok: true });
    expect(electronMock.fromWebContents).toHaveBeenLastCalledWith(sender);
    expect(electronMock.minimize).toHaveBeenCalledTimes(1);
    expect(await callFrom('window:close', sender)).toEqual({ ok: true });
    expect(electronMock.close).toHaveBeenCalledTimes(1);
  });
  it('window:toggle-maximize 按当前状态在 maximize / unmaximize 间切换', async () => {
    electronMock.isMaximized.mockReturnValue(false);
    expect(await callFrom('window:toggle-maximize', {})).toEqual({ ok: true });
    expect(electronMock.maximize).toHaveBeenCalledTimes(1);
    expect(electronMock.unmaximize).not.toHaveBeenCalled();
    electronMock.isMaximized.mockReturnValue(true);
    expect(await callFrom('window:toggle-maximize', {})).toEqual({ ok: true });
    expect(electronMock.maximize).toHaveBeenCalledTimes(1);
    expect(electronMock.unmaximize).toHaveBeenCalledTimes(1);
    expect(await callFrom('window:is-maximized', {})).toEqual({
      ok: true,
      maximized: true,
    });
  });
  it('窗口控制：窗口缺失/不支持方法静默成功，底层抛错返回失败信封', async () => {
    for (const win of [null, {}, { isMaximized: () => true }]) {
      electronMock.fromWebContents.mockReturnValue(win);
      for (const ch of ['minimize', 'toggle-maximize', 'close']) {
        expect(await callFrom('window:' + ch, {})).toEqual({ ok: true });
      }
    }
    expect(electronMock.minimize).not.toHaveBeenCalled();
    electronMock.fromWebContents.mockReturnValue(fakeWin());
    for (const [channel, fn] of [
      ['window:minimize', electronMock.minimize],
      ['window:toggle-maximize', electronMock.maximize],
      ['window:close', electronMock.close],
      ['window:is-maximized', electronMock.isMaximized],
    ] as const) {
      fn.mockImplementationOnce(() => {
        throw new Error(channel);
      });
      const res = await callFrom(channel, {});
      expect(res).toEqual({ ok: false, error: channel });
    }
  });
});
