import { existsSync, promises as fsp } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { test as it } from './main-fixture';

import {
  legacyDataRoots,
  migrateLegacyData,
  paths,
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
  function setupBothRoots(): void {
    vi.stubEnv('VT_DATA_ROOT', undefined);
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
    setupBothRoots();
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
    setupBothRoots();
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
    setupBothRoots();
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
    setupBothRoots();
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
    vi.stubEnv('VT_DATA_ROOT', undefined);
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
    vi.stubEnv('VT_DATA_ROOT', undefined);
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
    setupBothRoots();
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
