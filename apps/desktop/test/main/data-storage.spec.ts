import { existsSync, promises as fsp } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dataRoot,
  ensureDirs,
  legacyDataRoots,
  listRecordings,
  migrateLegacyData,
  mimeOf,
  paths,
  readRecording,
  readState,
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

const ORIGINAL_DATA_ROOT = process.env.VT_DATA_ROOT;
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

beforeEach(async () => {
  root = await fsp.mkdtemp(join(tmpdir(), 'vt-storage-'));
  process.env.VT_DATA_ROOT = root;
  electronMock.appPath = join(root, 'app-path');
  electronMock.userDataPath = join(root, 'user-data');
});

afterEach(async () => {
  if (ORIGINAL_DATA_ROOT === undefined) delete process.env.VT_DATA_ROOT;
  else process.env.VT_DATA_ROOT = ORIGINAL_DATA_ROOT;
  electronMock.appPath = '';
  electronMock.userDataPath = '';
  await fsp.rm(root, { recursive: true, force: true });
});

describe('dataRoot', () => {
  it('有 VT_DATA_ROOT 时返回 resolve 后的路径', () => {
    expect(dataRoot()).toBe(resolve(root));
  });

  it('每次调用都重新读取环境变量', () => {
    const nested = join(root, 'nested-root');
    expect(dataRoot()).toBe(resolve(root));
    process.env.VT_DATA_ROOT = nested;
    expect(dataRoot()).toBe(resolve(nested));
  });

  it('没有 VT_DATA_ROOT 时回落到 app.getPath("userData")', () => {
    delete process.env.VT_DATA_ROOT;
    expect(dataRoot()).toBe(electronMock.userDataPath);
    // 应用目录只作为迁移来源，不再是数据根
    expect(dataRoot()).not.toBe(electronMock.appPath);
    expect(legacyDataRoots()[0]).toBe(resolve(electronMock.appPath));
  });

  it('VT_DATA_ROOT 只有空白时同样回落到 userData', () => {
    process.env.VT_DATA_ROOT = '   ';
    expect(dataRoot()).toBe(electronMock.userDataPath);
  });

  // 判空与取值必须用同一个值：早先只用 trim() 判空、却把带空格的原值交给 resolve，
  // 前导空格会让它在 win32 上被当成相对路径拼到 cwd 上。
  it('带多余空白的值先 trim 再 resolve', () => {
    process.env.VT_DATA_ROOT = root + '   ';
    expect(dataRoot()).toBe(resolve(root));
    process.env.VT_DATA_ROOT = '  ' + root;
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
    process.env.VT_DATA_ROOT = join(root, 'concurrent');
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

describe('migrateLegacyData', () => {
  const stateText = JSON.stringify({
    v: 1,
    profile: { nickname: '小音' },
    checkins: { '2024-05-06': { done: [1, 2] } },
  });
  const backupText = JSON.stringify({ v: 1, older: true });
  const take1 = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01]);
  const take2 = new Uint8Array([0x00, 0xff, 0x10, 0x7f, 0x02, 0x03]);

  let legacyRoot = '';

  /** 新根 = userData、老根 = appPath，且 VT_DATA_ROOT 不生效（否则不迁移） */
  function useBothRoots(): void {
    delete process.env.VT_DATA_ROOT;
    // 多包一层：候选根的「上两级」仍落在 root 里，不会跑到共享 tmpdir 去
    // （那里万一真有 data/state.json，用例就会随机迁错源）
    legacyRoot = join(root, 'repo', 'app-path');
    electronMock.appPath = legacyRoot;
    electronMock.userDataPath = join(root, 'user-data');
  }

  /** 指定根里造出 state / backup / 两周录音（默认就是 legacyRoot） */
  async function seedLegacy(at: string = legacyRoot): Promise<void> {
    const legacyData = join(at, 'data');
    await fsp.mkdir(legacyData, { recursive: true });
    await fsp.writeFile(join(legacyData, 'state.json'), stateText, 'utf8');
    await fsp.writeFile(
      join(legacyData, 'state.backup.json'),
      backupText,
      'utf8',
    );
    await fsp.mkdir(join(at, 'recordings', 'W01'), { recursive: true });
    await fsp.mkdir(join(at, 'recordings', 'W02'), { recursive: true });
    await fsp.writeFile(join(at, 'recordings', 'W01', 'take1.webm'), take1);
    await fsp.writeFile(join(at, 'recordings', 'W02', 'take2.webm'), take2);
  }

  it('新根为空、老根有数据：整棵拷过去，内容逐字节一致', async () => {
    useBothRoots();
    await seedLegacy();

    const res = await migrateLegacyData();

    expect(res.migrated).toBe(true);
    // state + backup + 两个 webm
    expect(res.copied).toBe(4);

    const p = paths();
    expect(p.root).toBe(electronMock.userDataPath);
    expect(await fsp.readFile(p.stateFile, 'utf8')).toBe(stateText);
    expect(await fsp.readFile(p.backupFile, 'utf8')).toBe(backupText);

    // recordings 整棵树：保留 Wxx/ 层级与文件名，字节一致
    expect(await sortedNames(p.recDir)).toEqual(['W01', 'W02']);
    expect(await sortedNames(join(p.recDir, 'W01'))).toEqual(['take1.webm']);
    expect(await sortedNames(join(p.recDir, 'W02'))).toEqual(['take2.webm']);
    expect(
      bytesOf(await fsp.readFile(join(p.recDir, 'W01', 'take1.webm'))),
    ).toEqual(bytesOf(take1));
    expect(
      bytesOf(await fsp.readFile(join(p.recDir, 'W02', 'take2.webm'))),
    ).toEqual(bytesOf(take2));

    // copy 不是 move：老数据原地保留，删不删由用户决定
    expect(
      await fsp.readFile(join(legacyRoot, 'data', 'state.json'), 'utf8'),
    ).toBe(stateText);
    expect(await sortedNames(join(legacyRoot, 'recordings', 'W01'))).toEqual([
      'take1.webm',
    ]);

    // 原子落地：新根 data 目录里只有完整文件，没有半截 tmp
    expect(await sortedNames(p.dataDir)).toEqual([
      'state.backup.json',
      'state.json',
    ]);
  });

  it('新根已有 state.json 时跳过，且老根一个字节都不动', async () => {
    useBothRoots();
    await seedLegacy();
    const mine = JSON.stringify({ v: 1, mine: true });
    await fsp.mkdir(paths().dataDir, { recursive: true });
    await fsp.writeFile(paths().stateFile, mine, 'utf8');

    const res = await migrateLegacyData();

    expect(res).toEqual({ migrated: false, copied: 0 });
    expect(await fsp.readFile(paths().stateFile, 'utf8')).toBe(mine);
    // 连 backup 与录音都不该被写进来
    expect(existsSync(paths().backupFile)).toBe(false);
    expect(existsSync(paths().recDir)).toBe(false);

    expect(
      await fsp.readFile(join(legacyRoot, 'data', 'state.json'), 'utf8'),
    ).toBe(stateText);
    expect(
      await fsp.readFile(join(legacyRoot, 'data', 'state.backup.json'), 'utf8'),
    ).toBe(backupText);
    expect(await sortedNames(join(legacyRoot, 'recordings'))).toEqual([
      'W01',
      'W02',
    ]);
  });

  it('VT_DATA_ROOT 生效时不迁移（测试与临时目录隔离）', async () => {
    legacyRoot = join(root, 'app-path');
    electronMock.appPath = legacyRoot;
    await seedLegacy();
    // beforeEach 已把 VT_DATA_ROOT 指向 root，这里不删
    expect(process.env.VT_DATA_ROOT).toBe(root);

    const res = await migrateLegacyData();

    expect(res).toEqual({ migrated: false, copied: 0 });
    expect(existsSync(join(root, 'data'))).toBe(false);
    expect(existsSync(join(root, 'recordings'))).toBe(false);
    // 老根照旧
    expect(
      await fsp.readFile(join(legacyRoot, 'data', 'state.json'), 'utf8'),
    ).toBe(stateText);
  });

  it('老根没有 state.json 时什么都不做，也不建新目录', async () => {
    useBothRoots();
    await fsp.mkdir(join(legacyRoot, 'recordings', 'W01'), { recursive: true });
    await fsp.writeFile(
      join(legacyRoot, 'recordings', 'W01', 'take1.webm'),
      take1,
    );

    const res = await migrateLegacyData();

    expect(res).toEqual({ migrated: false, copied: 0 });
    expect(existsSync(paths().dataDir)).toBe(false);
    expect(existsSync(paths().recDir)).toBe(false);
  });

  it('重复调用是幂等的：第二次直接跳过，迁移来的内容不被覆盖', async () => {
    useBothRoots();
    await seedLegacy();

    expect((await migrateLegacyData()).migrated).toBe(true);
    const second = await migrateLegacyData();

    expect(second).toEqual({ migrated: false, copied: 0 });
    expect(await fsp.readFile(paths().stateFile, 'utf8')).toBe(stateText);
    expect(await sortedNames(paths().recDir)).toEqual(['W01', 'W02']);
  });

  // 重构前是单包仓库，appPath 就是仓库根；重构后 appPath 变成 apps/desktop，
  // 那批老数据落在 apps/desktop 之外。只探 app.getAppPath() 会让它们永远迁不过来。
  it('appPath 下没有 data 时回落到上两级的仓库根（重构前的老根）', async () => {
    delete process.env.VT_DATA_ROOT;
    electronMock.userDataPath = join(root, 'user-data');
    electronMock.appPath = join(root, 'apps', 'desktop');
    await fsp.mkdir(electronMock.appPath, { recursive: true });
    legacyRoot = root; // 老数据在仓库根，不在 apps/desktop
    await seedLegacy();

    expect(existsSync(join(electronMock.appPath, 'data'))).toBe(false);
    expect(legacyDataRoots()).toEqual([
      resolve(electronMock.appPath),
      resolve(root),
    ]);

    const res = await migrateLegacyData();

    expect(res.migrated).toBe(true);
    expect(res.copied).toBe(4);
    expect(await fsp.readFile(paths().stateFile, 'utf8')).toBe(stateText);
    expect(await fsp.readFile(paths().backupFile, 'utf8')).toBe(backupText);
    expect(await sortedNames(paths().recDir)).toEqual(['W01', 'W02']);
    expect(
      bytesOf(await fsp.readFile(join(paths().recDir, 'W01', 'take1.webm'))),
    ).toEqual(bytesOf(take1));
    // 老数据原地保留，一处都没被删
    expect(await fsp.readFile(join(root, 'data', 'state.json'), 'utf8')).toBe(
      stateText,
    );
    expect(await sortedNames(join(root, 'recordings'))).toEqual(['W01', 'W02']);
  });

  it('两个候选根都有 data/state.json 时优先 appPath 那个', async () => {
    delete process.env.VT_DATA_ROOT;
    const appPath = join(root, 'apps', 'desktop');
    electronMock.userDataPath = join(root, 'user-data');
    electronMock.appPath = appPath;

    // 第一优先：appPath 自己有老数据
    await seedLegacy(appPath);
    const inner = JSON.stringify({ v: 1, which: 'app-path' });
    await fsp.writeFile(join(appPath, 'data', 'state.json'), inner, 'utf8');

    // 第二优先（仓库根）也有，且比 appPath 多一周录音：不能被它顶掉
    await seedLegacy(root);
    const outer = JSON.stringify({ v: 1, which: 'repo-root' });
    await fsp.writeFile(join(root, 'data', 'state.json'), outer, 'utf8');
    await fsp.mkdir(join(root, 'recordings', 'W09'), { recursive: true });
    await fsp.writeFile(join(root, 'recordings', 'W09', 'outer.webm'), take2);

    const res = await migrateLegacyData();

    expect(res.migrated).toBe(true);
    expect(await fsp.readFile(paths().stateFile, 'utf8')).toBe(inner);
    // 只从 appPath 那棵搬：外层独有的 W09 不该出现
    expect(await sortedNames(paths().recDir)).toEqual(['W01', 'W02']);
    expect(existsSync(join(paths().recDir, 'W09'))).toBe(false);
    // 外层老数据一个字节都没动
    expect(await fsp.readFile(join(root, 'data', 'state.json'), 'utf8')).toBe(
      outer,
    );
  });

  it('录音拷不动时只 warn、不抛错，state.json 照常迁移', async () => {
    useBothRoots();
    await fsp.mkdir(join(legacyRoot, 'data'), { recursive: true });
    await fsp.writeFile(
      join(legacyRoot, 'data', 'state.json'),
      stateText,
      'utf8',
    );
    // recordings 是个文件而不是目录：readdir 会抛 ENOTDIR
    await fsp.writeFile(
      join(legacyRoot, 'recordings'),
      'not a directory',
      'utf8',
    );

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const res = await migrateLegacyData();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();

    expect(res.migrated).toBe(true);
    expect(await fsp.readFile(paths().stateFile, 'utf8')).toBe(stateText);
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
