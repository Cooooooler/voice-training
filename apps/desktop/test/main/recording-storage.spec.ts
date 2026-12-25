import { existsSync, promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import {
  commitRecording,
  discardRecording,
  listRecordings,
  paths,
  readRecording,
  readWeekDir,
  removeRecording,
  saveBaselineRecording,
  saveRecording,
  sweepRecordings,
  writeState,
} from '../../src/main/storage';
import { test as it } from './main-fixture';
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
/** 正式区/暂存区的绝对路径，省掉每处重复拼 .staging 与轮/周目录 */
const finalPath = (...parts: string[]): string =>
  join(paths().recDir, ...parts);
const staged = (...parts: string[]): string =>
  join(paths().recDir, '.staging', ...parts);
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
      saveRecording('R01', 'W01', 'take1', new Uint8Array(0)),
    ).rejects.toThrow('empty body');
    // 连轮目录都不该建
    expect(existsSync(paths().recDir)).toBe(false);
  });
  it('两阶段写入：save 只落 .staging，commit 前录音库列举不到但能从暂存读出，commit 后归档到正式路径；commit 幂等', async () => {
    const { rel, bytes } = await saveRecording('R01', 'W01', 'take1', sample);
    expect(rel).toBe('R01/W01/take1.webm');
    expect(bytes).toBe(sample.length);
    // 暂存区有文件，正式目录没有，录音库里列举不到；但读取会回退到暂存区
    expect(await fileExists(staged('R01', 'W01', 'take1.webm'))).toBe(true);
    expect(await fileExists(finalPath('R01', 'W01', 'take1.webm'))).toBe(false);
    expect(await listRecordings()).toEqual([]);
    const pending = await readRecording(rel);
    expect(pending).toBeInstanceOf(Uint8Array);
    expect(bytesOf(pending as Uint8Array)).toEqual(bytesOf(sample));
    await commitRecording(rel);
    expect(await fileExists(finalPath('R01', 'W01', 'take1.webm'))).toBe(true);
    expect(await fileExists(staged('R01', 'W01', 'take1.webm'))).toBe(false);
    const back = await readRecording(rel);
    expect(back).toBeInstanceOf(Uint8Array);
    expect(bytesOf(back as Uint8Array)).toEqual(bytesOf(sample));
    // 幂等：暂存已不在、正式文件已存在时再次 commit 不报错
    await expect(commitRecording(rel)).resolves.toBeUndefined();
  });
  it('commit 一个不存在的暂存文件会失败；discard 删暂存且对已丢弃的文件幂等', async () => {
    await expect(commitRecording('R01/W01/missing.webm')).rejects.toThrow(
      '文件不存在',
    );
    const { rel } = await saveRecording('R01', 'W02', 'drop', sample);
    await discardRecording(rel);
    expect(await fileExists(staged('R01', 'W02', 'drop.webm'))).toBe(false);
    await expect(discardRecording(rel)).resolves.toBeUndefined();
  });
  it('文件名里的分隔符、控制字符与 .. 被清洗，落盘仍在 recordings/.staging/<round>/<week>/ 下', async () => {
    const dirty = '../e' + String.fromCharCode(0) + 'vil';
    const { rel } = await saveRecording('R01', 'W01', dirty, sample);
    const dataRootPath = paths().root;
    expect(rel.startsWith('R01/W01/')).toBe(true);
    expect(rel).not.toContain('..');
    const file = rel.slice('R01/W01/'.length);
    expect(file.endsWith('.webm')).toBe(true);
    expect(file).not.toContain('/');
    expect(file).not.toContain('\\');
    // eslint-disable-next-line no-control-regex
    expect(/[\u0000-\u001f]/.test(file)).toBe(false);
    // 磁盘上的实际位置就在 recordings/.staging/R01/W01 下，且该周只有这一个文件
    expect(await sortedNames(staged('R01', 'W01'))).toEqual([file]);
    // recordings 下只有 .staging，data 根目录下只有 recordings：没有任何逃逸文件
    expect(await sortedNames(paths().recDir)).toEqual(['.staging']);
    expect(await sortedNames(dataRootPath)).toEqual(['recordings']);
  });
  it('round 里的穿越字符同样被清洗，不会把目录建到 recDir 之外', async () => {
    const { rel } = await saveRecording('../../etc', 'W01', 'take', sample);
    const dataRootPath = paths().root;
    const round = rel.split('/')[0];
    expect(round).not.toContain('..');
    expect(round).not.toContain('/');
    expect(round).not.toContain('\\');
    expect(await sortedNames(paths().recDir)).toEqual(['.staging']);
    expect(await sortedNames(dataRootPath)).toEqual(['recordings']);
    expect(await sortedNames(staged(round, 'W01'))).toEqual(['take.webm']);
  });
  it('名字被清洗成空时回落到 recording', async () => {
    const { rel } = await saveRecording('R01', 'W01', '   ', sample);
    expect(rel).toBe('R01/W01/recording.webm');
    expect(await sortedNames(staged('R01', 'W01'))).toEqual(['recording.webm']);
  });
  it('超过 120 字符的名字被截断（文件名不再无限增长）', async () => {
    const { rel } = await saveRecording('R01', 'W01', 'n'.repeat(300), sample);
    const file = rel.slice('R01/W01/'.length);
    expect(file).toBe('n'.repeat(120) + '.webm');
  });
  it('readRecording 对 ../ 穿越输入与少一段的旧形状抛 bad path', async () => {
    await expect(readRecording('../evil.webm')).rejects.toThrow('bad path');
    await expect(readRecording('R01/W01/../../evil.webm')).rejects.toThrow(
      'bad path',
    );
    await expect(readRecording('R01/W01')).rejects.toThrow('bad path');
    await expect(readRecording('W01/a.webm')).rejects.toThrow('bad path');
  });
  it('readRecording 对绝对路径与空字符串抛 bad path', async () => {
    const outside = join(root, 'evil.webm');
    await fsp.writeFile(outside, sample);
    await expect(readRecording(outside)).rejects.toThrow('bad path');
    await expect(readRecording('')).rejects.toThrow('bad path');
  });
  it('连 recordings 的兄弟目录也不能读（前缀相同但不同目录）', async () => {
    const sibling = paths().recDir + '-other';
    await fsp.mkdir(join(sibling, 'W01'), { recursive: true });
    await fsp.writeFile(join(sibling, 'W01', 'a.webm'), sample);
    await expect(
      readRecording('R01/W01/../../recordings-other/W01/a.webm'),
    ).rejects.toThrow('bad path');
  });
  it('合法路径但文件不存在时返回 null（不抛错）', async () => {
    await expect(readRecording('R01/W01/missing.webm')).resolves.toBeNull();
  });
  it('仅暂存存在时可读；正式路径首读失败后 commit 恰好完成时重试正式路径', async () => {
    const { rel } = await saveRecording('R01', 'W01', 'race', sample);
    expect(await fileExists(finalPath('R01', 'W01', 'race.webm'))).toBe(false);
    expect(bytesOf((await readRecording(rel)) as Uint8Array)).toEqual(
      bytesOf(sample),
    );
    // 竞态窗口：首读正式路径 ENOENT；读暂存前 commit 完成；重试正式路径成功
    const notFound = Object.assign(new Error('not found'), { code: 'ENOENT' });
    const spy = vi.spyOn(fsp, 'readFile').mockRejectedValueOnce(notFound);
    spy.mockImplementationOnce(async () => {
      await commitRecording(rel);
      throw notFound;
    });
    const back = await readRecording(rel);
    spy.mockRestore();
    expect(bytesOf(back as Uint8Array)).toEqual(bytesOf(sample));
    expect(await fileExists(finalPath('R01', 'W01', 'race.webm'))).toBe(true);
    expect(await fileExists(staged('R01', 'W01', 'race.webm'))).toBe(false);
  });
  it('removeRecording 对穿越输入抛 bad path', async () => {
    const outside = join(root, 'keep.webm');
    await fsp.writeFile(outside, sample);
    await expect(removeRecording('../keep.webm')).rejects.toThrow('bad path');
    expect(await fileExists(outside)).toBe(true);
  });
  it('提交后删除再读返回 null', async () => {
    const { rel } = await saveRecording('R01', 'W02', 'take9', sample);
    await commitRecording(rel);
    await expect(readRecording(rel)).resolves.not.toBeNull();
    await removeRecording(rel);
    await expect(readRecording(rel)).resolves.toBeNull();
    expect(await fileExists(finalPath('R01', 'W02', 'take9.webm'))).toBe(false);
  });
});
describe('listRecordings', () => {
  it('目录不存在时返回空数组', async () => {
    await expect(listRecordings()).resolves.toEqual([]);
  });
  it('跨轮跨周汇总、按 mtime 倒序、跳过 recordings 根下的散文件', async () => {
    await fsp.mkdir(finalPath('R01', 'W01'), { recursive: true });
    await fsp.mkdir(finalPath('R01', 'W02'), { recursive: true });
    await fsp.mkdir(finalPath('R02', 'W01'), { recursive: true });
    const files: Array<[string, number, number]> = [
      [finalPath('R01', 'W01', 'a.webm'), 10, 1000],
      [finalPath('R01', 'W02', 'b.webm'), 20, 2000],
      [finalPath('R01', 'W01', 'c.webm'), 30, 3000],
      [finalPath('R02', 'W01', 'd.webm'), 40, 2500],
      [finalPath('stray.webm'), 40, 9000],
    ];
    for (const [file, size, mtime] of files) {
      await fsp.writeFile(file, new Uint8Array(size));
      await fsp.utimes(file, mtime, mtime);
    }
    const list = await listRecordings();
    expect(list.map((item) => item.rel)).toEqual([
      'R01/W01/c.webm',
      'R02/W01/d.webm',
      'R01/W02/b.webm',
      'R01/W01/a.webm',
    ]);
    expect(list.map((item) => item.round)).toEqual([
      'R01',
      'R02',
      'R01',
      'R01',
    ]);
    expect(list.map((item) => item.week)).toEqual(['W01', 'W01', 'W02', 'W01']);
    expect(list.map((item) => item.size)).toEqual([30, 40, 20, 10]);
    expect(list.some((item) => item.rel === 'stray.webm')).toBe(false);
    // mtime 必须严格倒序
    expect(list[0].mtime).toBeGreaterThan(list[1].mtime);
    expect(list[1].mtime).toBeGreaterThan(list[2].mtime);
    expect(list[2].mtime).toBeGreaterThan(list[3].mtime);
  });
  it('空轮/空周目录、周目录里的子目录与散文件都不产生条目', async () => {
    await fsp.mkdir(finalPath('R01', 'W03'), { recursive: true });
    await fsp.mkdir(finalPath('R01', 'W01', 'nested'), { recursive: true });
    await fsp.writeFile(finalPath('R01', 'loose.webm'), new Uint8Array([1]));
    await fsp.writeFile(
      finalPath('R01', 'W01', 'nested', 'hidden.webm'),
      new Uint8Array([2]),
    );
    await expect(listRecordings()).resolves.toEqual([]);
  });
  it('与 saveRecording+commit 写出的条目对得上；.staging 不出现在列表里', async () => {
    const data = new Uint8Array([1, 2, 3, 4]);
    const pending = await saveRecording('R01', 'W05', 'pending', data);
    expect(await listRecordings()).toEqual([]);
    const { rel } = await saveRecording('R01', 'W05', 'take', data);
    await commitRecording(rel);
    const list = await listRecordings();
    expect(list).toHaveLength(1);
    expect(list[0].rel).toBe(rel);
    expect(list[0].round).toBe('R01');
    expect(list[0].week).toBe('W05');
    expect(list[0].size).toBe(data.length);
    // 未提交的暂存文件仍在 .staging 里，不进录音库，但 readRecording 能回退读到
    expect(pending.rel).toBe('R01/W05/pending.webm');
    expect(bytesOf((await readRecording(pending.rel)) as Uint8Array)).toEqual(
      bytesOf(data),
    );
  });
});
describe('回归：落盘与列举的容错', () => {
  it('writeState 拒绝语法合法但不是对象的载荷', async () => {
    await expect(writeState('"abc"')).rejects.toThrow('invalid state payload');
    await expect(writeState('123')).rejects.toThrow('invalid state payload');
    await expect(writeState('[1,2]')).rejects.toThrow('invalid state payload');
    const p = paths();
    expect(await fileExists(p.dbFile)).toBe(false);
  });
  it('readWeekDir 对不存在的目录、以及对「其实是文件」的路径都返回空数组', async () => {
    const recDir = join(root, 'recordings');
    await fsp.mkdir(recDir, { recursive: true });
    expect(await readWeekDir(finalPath('R01', 'W99'))).toEqual([]);
    const asFile = finalPath('R01');
    await fsp.writeFile(asFile, 'x');
    expect(await readWeekDir(asFile)).toEqual([]);
  });
  // 路径入口改成「拆三段 + 逐段校验」之后，绝对路径不再靠 resolve 前缀比较放行：
  // 哪怕这个绝对路径真的在 recordings 里，也只收 saveRecording 产出的三段相对形状。
  // 这条比原来更严，也是为了不让静态污点分析把 readFile/unlink 判成 Path Traversal。
  it('绝对路径一律 bad path，即使它确实指向 recordings 里的文件', async () => {
    await fsp.mkdir(finalPath('R01', 'W01'), { recursive: true });
    await fsp.writeFile(finalPath('R01', 'W01', 'a.webm'), Buffer.from([7, 8]));
    const absolute = finalPath('R01', 'W01', 'a.webm');
    const lowerDrive = absolute.charAt(0).toLowerCase() + absolute.slice(1);
    await expect(readRecording(absolute)).rejects.toThrow('bad path');
    await expect(readRecording(lowerDrive)).rejects.toThrow('bad path');
    // 同样的文件用三段相对路径仍然读得到
    expect(Array.from((await readRecording('R01/W01/a.webm')) ?? [])).toEqual([
      7, 8,
    ]);
  });
});
describe('sweepRecordings：启动/失败重置后的孤儿清扫与暂存区收口', () => {
  const data = new Uint8Array([1, 2, 3]);
  it('被评估引用的暂存文件补归档；没被引用的暂存与正式孤儿都删掉', async () => {
    // 已提交且被引用的正式文件
    const kept = await saveRecording('R01', 'W01', 'kept', data);
    await commitRecording(kept.rel);
    // 被引用但还在暂存区的（崩溃在 save 与 commit 之间）
    const pending = await saveRecording('R01', 'W01', 'pending', data);
    // 没被引用的暂存文件与正式孤儿
    const stale = await saveRecording('R01', 'W01', 'stale', data);
    await fsp.mkdir(finalPath('R01', 'W02'), { recursive: true });
    await fsp.writeFile(finalPath('R01', 'W02', 'orphan.webm'), data);
    await fsp.mkdir(finalPath('R02', 'W01'), { recursive: true });
    await fsp.writeFile(finalPath('R02', 'W01', 'orphan2.webm'), data);
    await fsp.writeFile(finalPath('stray.webm'), data);
    const res = await sweepRecordings([kept.rel, pending.rel]);
    // stale 暂存 + 两处正式孤儿被清；根下散文件不在范围
    expect(res).toEqual({ removed: 3, committed: 1 });
    expect(await fileExists(finalPath('R01', 'W01', 'kept.webm'))).toBe(true);
    expect(await fileExists(finalPath('R01', 'W01', 'pending.webm'))).toBe(
      true,
    );
    expect(await fileExists(staged('R01', 'W01', 'pending.webm'))).toBe(false);
    expect(await fileExists(staged('R01', 'W01', 'stale.webm'))).toBe(false);
    expect(await fileExists(finalPath('R01', 'W02', 'orphan.webm'))).toBe(
      false,
    );
    expect(await fileExists(finalPath('R02', 'W01', 'orphan2.webm'))).toBe(
      false,
    );
    // 根下的散文件不在扫描范围，原样留着
    expect(await fileExists(finalPath('stray.webm'))).toBe(true);
    expect(stale.rel).toBe('R01/W01/stale.webm');
    expect((await listRecordings()).map((r) => r.rel).sort()).toEqual([
      'R01/W01/kept.webm',
      'R01/W01/pending.webm',
    ]);
  });
  it('没有目录、.staging 是空目录：返回 0/0；used 为空时清空全部正式录音', async () => {
    await expect(sweepRecordings([])).resolves.toEqual({
      removed: 0,
      committed: 0,
    });
    await fsp.mkdir(finalPath('.staging'), { recursive: true });
    await expect(sweepRecordings([])).resolves.toEqual({
      removed: 0,
      committed: 0,
    });
    const a = await saveRecording('R01', 'W03', 'a', data);
    await commitRecording(a.rel);
    const res = await sweepRecordings([]);
    expect(res).toEqual({ removed: 1, committed: 0 });
    expect(await listRecordings()).toEqual([]);
  });
});
describe('两阶段写入与清扫的异常分支', () => {
  const data = new Uint8Array([1, 2, 3]);
  it('commit 遇到非 ENOENT 的 rename 失败时原样抛出', async () => {
    const { rel } = await saveRecording('R01', 'W01', 'busy', data);
    const err = Object.assign(new Error('文件被占用'), { code: 'EBUSY' });
    const spy = vi.spyOn(fsp, 'rename').mockRejectedValueOnce(err);
    await expect(commitRecording(rel)).rejects.toThrow('文件被占用');
    spy.mockRestore();
    await expect(commitRecording(rel)).resolves.toBeUndefined();
  });
  it('discard 遇到非 ENOENT 的 unlink 失败时抛出', async () => {
    const { rel } = await saveRecording('R01', 'W01', 'locked', data);
    const err = Object.assign(new Error('拒绝访问'), { code: 'EACCES' });
    const spy = vi.spyOn(fsp, 'unlink').mockRejectedValueOnce(err);
    await expect(discardRecording(rel)).rejects.toThrow('拒绝访问');
    spy.mockRestore();
    await expect(discardRecording(rel)).resolves.toBeUndefined();
  });
  it('sweep 跳过 .staging 根下的散文件、轮目录里的散文件与周目录里的子目录，只处理普通文件', async () => {
    await fsp.mkdir(staged('R01', 'W01', 'sub'), {
      recursive: true,
    });
    await fsp.writeFile(staged('stray.webm'), data);
    await fsp.writeFile(staged('R01', 'W01', 'sub', 'x'), data);
    await fsp.mkdir(finalPath('R01', 'W02', 'sub'), { recursive: true });
    await fsp.writeFile(finalPath('R01', 'W02', 'sub', 'y'), data);
    await fsp.writeFile(finalPath('R01', 'W02', 'stray.webm'), data);
    await fsp.writeFile(finalPath('R01', 'loose.webm'), data);
    const kept = await saveRecording('R01', 'W01', 'kept', data);
    const res = await sweepRecordings([kept.rel]);
    // 只删了 R01/W02/stray.webm（正式孤儿）；.staging 散文件、子目录、轮目录散文件、sub 都不动
    // kept 还在暂存区 → 补归档一次
    expect(res).toEqual({ removed: 1, committed: 1 });
    expect(await fileExists(staged('stray.webm'))).toBe(true);
    expect(await fileExists(staged('R01', 'W01', 'sub', 'x'))).toBe(true);
    expect(await fileExists(finalPath('R01', 'loose.webm'))).toBe(true);
    expect(await fileExists(finalPath('R01', 'W02', 'sub', 'y'))).toBe(true);
    // 暂存区里的 kept 补归档
    expect(await fileExists(finalPath('R01', 'W01', 'kept.webm'))).toBe(true);
  });
});
describe('基线录音专属目录', () => {
  const data = new Uint8Array([4, 5, 6]);
  const rel = '基线录音/基线录音.webm';
  // 懒求值：模块加载时还没有测试临时目录，必须在用例内取 paths()
  const finalFile = (): string => finalPath('基线录音', '基线录音.webm');
  const stagedFile = (): string => staged('基线录音', '基线录音.webm');
  it('saveBaselineRecording 两阶段：空数据拒绝、只落暂存、可回退读', async () => {
    await expect(saveBaselineRecording(new Uint8Array(0))).rejects.toThrow(
      'empty body',
    );
    expect(await fileExists(paths().recDir)).toBe(false);
    expect(await saveBaselineRecording(data)).toEqual({ rel, bytes: 3 });
    expect(await fileExists(stagedFile())).toBe(true);
    expect(await fileExists(finalFile())).toBe(false);
    expect(await listRecordings()).toEqual([]);
    expect(Array.from((await readRecording(rel)) ?? [])).toEqual([4, 5, 6]);
  });
  it('commit 归档后列表返回基线条目；read/remove 按两段路径工作', async () => {
    await saveBaselineRecording(data);
    await commitRecording(rel);
    expect(await fileExists(finalFile())).toBe(true);
    expect(await fileExists(stagedFile())).toBe(false);
    const list = await listRecordings();
    expect(list).toMatchObject([{ rel, round: '基线录音', week: '', size: 3 }]);
    expect(typeof list[0].mtime).toBe('number');
    await expect(commitRecording(rel)).resolves.toBeUndefined();
    await expect(discardRecording(rel)).resolves.toBeUndefined();
    expect(Array.from((await readRecording(rel)) ?? [])).toEqual([4, 5, 6]);
    await removeRecording(rel);
    await expect(readRecording(rel)).resolves.toBeNull();
  });
  it('sweep 收口暂存基线：被引用归档、未引用暂存与孤儿正式文件清除', async () => {
    await saveBaselineRecording(data);
    expect(await sweepRecordings([rel])).toEqual({ removed: 0, committed: 1 });
    expect(await fileExists(finalFile())).toBe(true);
    expect(await sweepRecordings([])).toEqual({ removed: 1, committed: 0 });
    await saveBaselineRecording(data);
    expect(await sweepRecordings([])).toEqual({ removed: 1, committed: 0 });
    expect(await fileExists(stagedFile())).toBe(false);
  });
  it('基线目录非法变体仍 bad path，子目录不列出', async () => {
    for (const bad of [
      '基线录音',
      '基线录音/a/b/c.webm',
      '基线录音/../基线录音.webm',
      '基线录音/基线:录音.webm',
      '其他/基线录音.webm',
      'C:基线录音/x.webm',
      '基线录音/x*y.webm',
    ]) {
      await expect(readRecording(bad)).rejects.toThrow('bad path');
    }
    const nested = join(paths().recDir, '基线录音', 'nested');
    await fsp.mkdir(nested, { recursive: true });
    await fsp.writeFile(join(nested, 'x.webm'), data);
    await expect(listRecordings()).resolves.toEqual([]);
  });
});
