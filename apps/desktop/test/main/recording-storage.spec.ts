import { existsSync, promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { test as it } from './main-fixture';

import {
  listRecordings,
  paths,
  readRecording,
  readWeekDir,
  removeRecording,
  saveRecording,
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

const bytesOf = (data: Uint8Array): number[] => Array.from(data);

it.beforeEach(({ dataRoot }) => {
  root = dataRoot;
  electronMock.appPath = join(root, 'app-path');
  electronMock.userDataPath = join(root, 'user-data');
});

afterEach(() => {
  electronMock.appPath = '';
  electronMock.userDataPath = '';
});

describe('saveRecording / readRecording / removeRecording', () => {
  const sample = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0xff]);

  it('空 data 抛 empty body', async () => {
    await expect(
      saveRecording('W01', 'take1', new Uint8Array(0)),
    ).rejects.toThrow('empty body');
    // 连周目录都不该建
    expect(existsSync(paths().recDir)).toBe(false);
  });

  it('正常写入返回 rel/bytes，读回内容与写入一致', async () => {
    const { rel, bytes } = await saveRecording('W01', 'take1', sample);
    const { recDir } = paths();

    expect(rel).toBe('W01/take1.webm');
    expect(bytes).toBe(sample.length);
    expect(await fileExists(join(recDir, 'W01', 'take1.webm'))).toBe(true);

    const back = await readRecording(rel);
    expect(back).toBeInstanceOf(Uint8Array);
    expect(bytesOf(back as Uint8Array)).toEqual(bytesOf(sample));
  });

  it('文件名里的分隔符、控制字符与 .. 被清洗，落盘仍在 recordings/<week>/ 下', async () => {
    const dirty = '../e' + String.fromCharCode(0) + 'vil';
    const { rel } = await saveRecording('W01', dirty, sample);
    const { recDir, root: dataRootPath } = paths();

    expect(rel.startsWith('W01/')).toBe(true);
    expect(rel).not.toContain('..');

    const file = rel.slice('W01/'.length);
    expect(file.endsWith('.webm')).toBe(true);
    expect(file).not.toContain('/');
    expect(file).not.toContain('\\');
    // eslint-disable-next-line no-control-regex
    expect(/[\u0000-\u001f]/.test(file)).toBe(false);

    // 磁盘上的实际位置就在 recordings/W01 下，且 W01 只有这一个文件
    expect(await sortedNames(join(recDir, 'W01'))).toEqual([file]);
    // recordings 下只有 W01，data 根目录下只有 recordings：没有任何逃逸文件
    expect(await sortedNames(recDir)).toEqual(['W01']);
    expect(await sortedNames(dataRootPath)).toEqual(['recordings']);
  });

  it('week 里的穿越字符同样被清洗，不会把目录建到 recDir 之外', async () => {
    const { rel } = await saveRecording('../../etc', 'take', sample);
    const { recDir, root: dataRootPath } = paths();

    const week = rel.split('/')[0];
    expect(week).not.toContain('..');
    expect(week).not.toContain('/');
    expect(week).not.toContain('\\');

    expect(await sortedNames(recDir)).toEqual([week]);
    expect(await sortedNames(dataRootPath)).toEqual(['recordings']);
    expect(await sortedNames(join(recDir, week))).toEqual(['take.webm']);
  });

  it('名字被清洗成空时回落到 recording', async () => {
    const { rel } = await saveRecording('W01', '   ', sample);
    expect(rel).toBe('W01/recording.webm');
    expect(await sortedNames(join(paths().recDir, 'W01'))).toEqual([
      'recording.webm',
    ]);
  });

  it('超过 120 字符的名字被截断（文件名不再无限增长）', async () => {
    const { rel } = await saveRecording('W01', 'n'.repeat(300), sample);
    const file = rel.slice('W01/'.length);
    expect(file).toBe('n'.repeat(120) + '.webm');
  });

  it('readRecording 对 ../ 穿越输入抛 bad path', async () => {
    await expect(readRecording('../evil.webm')).rejects.toThrow('bad path');
    await expect(readRecording('W01/../../evil.webm')).rejects.toThrow(
      'bad path',
    );
  });

  it('readRecording 对绝对路径与空字符串抛 bad path', async () => {
    const outside = join(root, 'evil.webm');
    await fsp.writeFile(outside, sample);
    await expect(readRecording(outside)).rejects.toThrow('bad path');
    await expect(readRecording('')).rejects.toThrow('bad path');
  });

  it('连 recordings 的兄弟目录也不能读（前缀相同但不同目录）', async () => {
    const sibling = paths().recDir + '-other';
    await fsp.mkdir(sibling, { recursive: true });
    await fsp.writeFile(join(sibling, 'a.webm'), sample);
    await expect(
      readRecording('W01/../../recordings-other/a.webm'),
    ).rejects.toThrow('bad path');
  });

  it('合法路径但文件不存在时返回 null（不抛错）', async () => {
    await expect(readRecording('W01/missing.webm')).resolves.toBeNull();
  });

  it('removeRecording 对穿越输入抛 bad path', async () => {
    const outside = join(root, 'keep.webm');
    await fsp.writeFile(outside, sample);
    await expect(removeRecording('../keep.webm')).rejects.toThrow('bad path');
    expect(await fileExists(outside)).toBe(true);
  });

  it('删除后再读返回 null', async () => {
    const { rel } = await saveRecording('W02', 'take9', sample);
    await expect(readRecording(rel)).resolves.not.toBeNull();

    await removeRecording(rel);

    await expect(readRecording(rel)).resolves.toBeNull();
    expect(await fileExists(join(paths().recDir, 'W02', 'take9.webm'))).toBe(
      false,
    );
  });
});

describe('listRecordings', () => {
  it('目录不存在时返回空数组', async () => {
    await expect(listRecordings()).resolves.toEqual([]);
  });

  it('跨周汇总、按 mtime 倒序、跳过 recordings 根下的散文件', async () => {
    const { recDir } = paths();
    await fsp.mkdir(join(recDir, 'W01'), { recursive: true });
    await fsp.mkdir(join(recDir, 'W02'), { recursive: true });

    const files: Array<[string, number, number]> = [
      [join(recDir, 'W01', 'a.webm'), 10, 1000],
      [join(recDir, 'W02', 'b.webm'), 20, 2000],
      [join(recDir, 'W01', 'c.webm'), 30, 3000],
      [join(recDir, 'stray.webm'), 40, 9000],
    ];
    for (const [file, size, mtime] of files) {
      await fsp.writeFile(file, new Uint8Array(size));
      await fsp.utimes(file, mtime, mtime);
    }

    const list = await listRecordings();

    expect(list.map((item) => item.rel)).toEqual([
      'W01/c.webm',
      'W02/b.webm',
      'W01/a.webm',
    ]);
    expect(list.map((item) => item.week)).toEqual(['W01', 'W02', 'W01']);
    expect(list.map((item) => item.size)).toEqual([30, 20, 10]);
    expect(list.some((item) => item.rel === 'stray.webm')).toBe(false);
    // mtime 必须严格倒序
    expect(list[0].mtime).toBeGreaterThan(list[1].mtime);
    expect(list[1].mtime).toBeGreaterThan(list[2].mtime);
  });

  it('空周目录不产生条目', async () => {
    await fsp.mkdir(join(paths().recDir, 'W03'), { recursive: true });
    await expect(listRecordings()).resolves.toEqual([]);
  });

  it('与 saveRecording 写出的条目对得上', async () => {
    const data = new Uint8Array([1, 2, 3, 4]);
    const { rel } = await saveRecording('W05', 'take', data);
    const list = await listRecordings();
    expect(list).toHaveLength(1);
    expect(list[0].rel).toBe(rel);
    expect(list[0].week).toBe('W05');
    expect(list[0].size).toBe(data.length);
  });
});

describe('回归：落盘与列举的容错', () => {
  it('writeState 拒绝语法合法但不是对象的载荷', async () => {
    await expect(writeState('"abc"')).rejects.toThrow('invalid state payload');
    await expect(writeState('123')).rejects.toThrow('invalid state payload');
    await expect(writeState('[1,2]')).rejects.toThrow('invalid state payload');
    const p = paths();
    expect(await fileExists(p.stateFile)).toBe(false);
    expect(await fileExists(p.backupFile)).toBe(false);
  });

  it('readWeekDir 对不存在的目录、以及对「其实是文件」的路径都返回空数组', async () => {
    const recDir = join(root, 'recordings');
    await fsp.mkdir(recDir, { recursive: true });
    expect(await readWeekDir(join(recDir, 'W99'))).toEqual([]);
    const asFile = join(recDir, 'W98');
    await fsp.writeFile(asFile, 'x');
    expect(await readWeekDir(asFile)).toEqual([]);
  });

  it('listRecordings 跳过读不出来的周目录，其余照常返回', async () => {
    const recDir = join(root, 'recordings');
    await fsp.mkdir(join(recDir, 'W01'), { recursive: true });
    await fsp.writeFile(join(recDir, 'W01', 'a.webm'), Buffer.from([1]));
    // 根下的散文件：不是目录，本就该跳过
    await fsp.writeFile(join(recDir, 'stray.webm'), Buffer.from([2]));
    const list = await listRecordings();
    expect(list.map((r) => r.rel)).toEqual(['W01/a.webm']);
  });

  // 路径入口改成「拆两段 + 逐段校验」之后，绝对路径不再靠 resolve 前缀比较放行：
  // 哪怕这个绝对路径真的在 recordings 里，也只收 saveRecording 产出的两段相对形状。
  // 这条比原来更严，也是为了不让静态污点分析把 readFile/unlink 判成 Path Traversal。
  it('绝对路径一律 bad path，即使它确实指向 recordings 里的文件', async () => {
    const recDir = join(root, 'recordings');
    await fsp.mkdir(join(recDir, 'W01'), { recursive: true });
    await fsp.writeFile(join(recDir, 'W01', 'a.webm'), Buffer.from([7, 8]));
    const absolute = join(recDir, 'W01', 'a.webm');
    const lowerDrive = absolute.charAt(0).toLowerCase() + absolute.slice(1);
    await expect(readRecording(absolute)).rejects.toThrow('bad path');
    await expect(readRecording(lowerDrive)).rejects.toThrow('bad path');
    // 同样的文件用两段相对路径仍然读得到
    expect(Array.from((await readRecording('W01/a.webm')) ?? [])).toEqual([
      7, 8,
    ]);
  });
});
