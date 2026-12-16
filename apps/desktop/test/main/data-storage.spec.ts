import { existsSync, promises as fsp } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { test as it } from './main-fixture';

import {
  dataRoot,
  ensureDirs,
  legacyDataRoots,
  mimeOf,
  paths,
  readState,
  writeState,
} from '../../src/main/storage';

// storage.ts 里 import { app } from 'electron'，主进程才有的对象在单测中打桩；
// 用 vi.hoisted 拿一个可变闭包，让每个用例能换 getPath('userData') / getAppPath 的返回值：
// 前者是新数据根，后者是迁移的老根。
const electronMock = vi.hoisted(() => ({ appPath: '', userDataPath: '' }));

vi.mock('electron', () => ({
  app: {
    getAppPath: () => electronMock.appPath,
    getPath: (name: string) => {
      if (name !== 'userData') throw new Error('unexpected getPath: ' + name);
      return electronMock.userDataPath;
    },
  },
}));

let root = '';

/** 文件是否真实存在（走 fs 而不是缓存的存在性判断） */
async function fileExists(target: string): Promise<boolean> {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

const sortedNames = async (dir: string): Promise<string[]> =>
  (await fsp.readdir(dir)).sort();

it.beforeEach(({ dataRoot }) => {
  root = dataRoot;
  electronMock.appPath = join(root, 'app-path');
  electronMock.userDataPath = join(root, 'user-data');
});

afterEach(() => {
  electronMock.appPath = '';
  electronMock.userDataPath = '';
});

describe('dataRoot', () => {
  it('有 VT_DATA_ROOT 时返回 resolve 后的路径', () => {
    expect(dataRoot()).toBe(resolve(root));
  });

  it('每次调用都重新读取环境变量', () => {
    const nested = join(root, 'nested-root');
    expect(dataRoot()).toBe(resolve(root));
    vi.stubEnv('VT_DATA_ROOT', nested);
    expect(dataRoot()).toBe(resolve(nested));
  });

  it('没有 VT_DATA_ROOT 时回落到 app.getPath("userData")', () => {
    vi.stubEnv('VT_DATA_ROOT', undefined);
    expect(dataRoot()).toBe(electronMock.userDataPath);
    // 应用目录只作为迁移来源，不再是数据根
    expect(dataRoot()).not.toBe(electronMock.appPath);
    expect(legacyDataRoots()[0]).toBe(resolve(electronMock.appPath));
  });

  it('VT_DATA_ROOT 只有空白时同样回落到 userData', () => {
    vi.stubEnv('VT_DATA_ROOT', '   ');
    expect(dataRoot()).toBe(electronMock.userDataPath);
  });

  // 判空与取值必须用同一个值：早先只用 trim() 判空、却把带空格的原值交给 resolve，
  // 前导空格会让它在 win32 上被当成相对路径拼到 cwd 上。
  it('带多余空白的值先 trim 再 resolve', () => {
    vi.stubEnv('VT_DATA_ROOT', root + '   ');
    expect(dataRoot()).toBe(resolve(root));
    vi.stubEnv('VT_DATA_ROOT', '  ' + root);
    expect(dataRoot()).toBe(resolve(root));
  });
});

describe('paths', () => {
  it('四个派生路径都挂在 root 下且拼接正确', () => {
    const p = paths();
    expect(p.root).toBe(dataRoot());
    expect(p.dataDir).toBe(join(p.root, 'data'));
    expect(p.recDir).toBe(join(p.root, 'recordings'));
    expect(p.stateFile).toBe(join(p.dataDir, 'state.json'));
    expect(p.backupFile).toBe(join(p.dataDir, 'state.backup.json'));
  });

  it('state 与 backup 同目录，recDir 与 dataDir 不互相包含', () => {
    const p = paths();
    expect(p.stateFile.startsWith(p.dataDir + sep)).toBe(true);
    expect(p.backupFile.startsWith(p.dataDir + sep)).toBe(true);
    expect(p.stateFile.startsWith(p.recDir + sep)).toBe(false);
    expect(p.recDir.startsWith(p.dataDir + sep)).toBe(false);
  });
});

describe('ensureDirs', () => {
  it('建出 data 与 recordings，并清掉遗留的 state.json.tmp', async () => {
    const p = paths();
    // 先造出目录与上次进程被中断留下的孤儿 tmp
    await fsp.mkdir(p.dataDir, { recursive: true });
    const orphan = p.stateFile + '.tmp';
    await fsp.writeFile(orphan, '{"v":1', 'utf8');

    await ensureDirs();

    expect((await fsp.stat(p.dataDir)).isDirectory()).toBe(true);
    expect((await fsp.stat(p.recDir)).isDirectory()).toBe(true);
    expect(existsSync(orphan)).toBe(false);
  });

  it('不会误删真正的 state.json，且可重复调用', async () => {
    const p = paths();
    await fsp.mkdir(p.dataDir, { recursive: true });
    await fsp.writeFile(p.stateFile, '{"v":1}', 'utf8');

    await ensureDirs();
    await ensureDirs();

    expect(await fsp.readFile(p.stateFile, 'utf8')).toBe('{"v":1}');
    expect(await sortedNames(p.dataDir)).toEqual(['state.json']);
  });
});

describe('readState', () => {
  it('文件不存在时返回 null 而不抛错', async () => {
    await expect(readState()).resolves.toBeNull();
  });

  it('存在时返回原文（不做 JSON 解析）', async () => {
    const text = JSON.stringify({ v: 1, note: '中文备注' });
    await writeState(text);
    await expect(readState()).resolves.toBe(text);
  });
});

describe('writeState', () => {
  it('落盘并返回 savedAt 时间戳', async () => {
    const text = JSON.stringify({
      v: 1,
      checkins: { '2024-01-01': { done: 2 } },
    });
    const before = Date.now();
    const { savedAt } = await writeState(text);
    const after = Date.now();

    expect(typeof savedAt).toBe('number');
    expect(savedAt).toBeGreaterThanOrEqual(before);
    expect(savedAt).toBeLessThanOrEqual(after);
    expect(await fsp.readFile(paths().stateFile, 'utf8')).toBe(text);
    // 原子写完成后不应留下 tmp
    expect(await fileExists(paths().stateFile + '.tmp')).toBe(false);
  });

  it('data 目录不存在时自己建出来', async () => {
    const p = paths();
    expect(existsSync(p.dataDir)).toBe(false);
    await writeState('{"v":1}');
    expect(existsSync(p.dataDir)).toBe(true);
  });

  it('第二次写会把上一次的 state.json 备份成 state.backup.json', async () => {
    const first = JSON.stringify({ v: 1, step: 'first' });
    const second = JSON.stringify({ v: 1, step: 'second' });
    const p = paths();

    await writeState(first);
    expect(existsSync(p.backupFile)).toBe(false);

    await writeState(second);
    expect(await fsp.readFile(p.backupFile, 'utf8')).toBe(first);
    expect(await fsp.readFile(p.stateFile, 'utf8')).toBe(second);

    // 第三次写：备份跟上「上一次」的内容，而不是最初的内容
    const third = JSON.stringify({ v: 1, step: 'third' });
    await writeState(third);
    expect(await fsp.readFile(p.backupFile, 'utf8')).toBe(second);
    expect(await fsp.readFile(p.stateFile, 'utf8')).toBe(third);
  });

  it('非法 JSON 直接 reject，且一个文件都不落盘', async () => {
    const p = paths();
    await expect(writeState('{not json')).rejects.toThrow();

    expect(existsSync(p.stateFile)).toBe(false);
    expect(existsSync(p.stateFile + '.tmp')).toBe(false);
    expect(existsSync(p.backupFile)).toBe(false);
    await expect(readState()).resolves.toBeNull();
  });

  it('写入失败后队列还能继续工作', async () => {
    await expect(writeState('nope')).rejects.toThrow();
    const ok = JSON.stringify({ v: 1, ok: true });
    await expect(writeState(ok)).resolves.toHaveProperty('savedAt');
    expect(await fsp.readFile(paths().stateFile, 'utf8')).toBe(ok);
  });

  it('并发三次写入会被串行化：内容是其中一次且不残留 tmp', async () => {
    // 换一个干净的 root，避免前面用例留下的 backup 干扰断言
    vi.stubEnv('VT_DATA_ROOT', join(root, 'concurrent'));
    const candidates = [
      JSON.stringify({ v: 1, which: 'a', pad: 'x'.repeat(500) }),
      JSON.stringify({ v: 1, which: 'b', pad: 'y'.repeat(500) }),
      JSON.stringify({ v: 1, which: 'c', pad: 'z'.repeat(500) }),
    ];

    const results = await Promise.all(
      candidates.map((text) => writeState(text)),
    );

    expect(results).toHaveLength(3);
    for (const r of results) expect(typeof r.savedAt).toBe('number');

    const written = await fsp.readFile(paths().stateFile, 'utf8');
    // 内容必须是某一次完整写入，不能是拼接/截断的中间态
    expect(candidates).toContain(written);
    expect(JSON.parse(written).pad.length).toBe(500);

    // 三次写入后：state.json 是最后一次完整内容，backup 是倒数第二次
    const names = await sortedNames(paths().dataDir);
    expect(names).toEqual(['state.backup.json', 'state.json']);
    expect(names.some((n) => n.endsWith('.tmp'))).toBe(false);
    expect(candidates).toContain(
      await fsp.readFile(paths().backupFile, 'utf8'),
    );
  });
});

describe('mimeOf', () => {
  it('已知扩展名映射到对应音频类型', () => {
    expect(mimeOf('W01/a.webm')).toBe('audio/webm');
    expect(mimeOf('W01/a.ogg')).toBe('audio/ogg');
    expect(mimeOf('W01/a.wav')).toBe('audio/wav');
    expect(mimeOf('W01/a.m4a')).toBe('audio/mp4');
    expect(mimeOf('W01/a.mp3')).toBe('audio/mpeg');
  });

  it('大写扩展名同样识别', () => {
    expect(mimeOf('W01/A.WEBM')).toBe('audio/webm');
    expect(mimeOf('W01/A.Mp3')).toBe('audio/mpeg');
  });

  it('未知或缺失扩展名回落到 application/octet-stream', () => {
    expect(mimeOf('W01/a.flac')).toBe('application/octet-stream');
    expect(mimeOf('W01/noext')).toBe('application/octet-stream');
    expect(mimeOf('')).toBe('application/octet-stream');
    // 只认扩展名，不看路径里的字眼
    expect(mimeOf('webm/W01/a')).toBe('application/octet-stream');
  });
});
