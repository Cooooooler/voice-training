import type { Dirent } from 'node:fs';
import { existsSync, promises as fsp } from 'node:fs';
import { join, parse, resolve } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import {
  ensureDirs,
  legacyDataRoots,
  listRecordings,
  migrateLegacyData,
  paths,
  removeRecording,
} from '../../src/main/storage';
import { test as it } from './main-fixture';

// 主进程 electron 只有 app；用可变闭包让每个用例切换 appPath / userData。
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

let work = '';

async function fileExists(target: string): Promise<boolean> {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

/** 迁移用例：关掉 VT_DATA_ROOT，appPath 为老根，userDataPath 为新根 */
function setupMigrationRoots(appPath: string, userDataPath: string): void {
  vi.stubEnv('VT_DATA_ROOT', undefined);
  electronMock.appPath = appPath;
  electronMock.userDataPath = userDataPath;
}

async function seedLegacy(
  root: string,
  opts: { backup?: boolean } = {},
): Promise<void> {
  await fsp.mkdir(join(root, 'data'), { recursive: true });
  await fsp.writeFile(join(root, 'data', 'state.json'), '{"v":1}', 'utf8');
  if (opts.backup) {
    await fsp.writeFile(
      join(root, 'data', 'state.backup.json'),
      '{"v":0}',
      'utf8',
    );
  }
}

it.beforeEach(({ dataRoot }) => {
  work = dataRoot;
  electronMock.appPath = join(work, 'app-path');
  electronMock.userDataPath = join(work, 'user-data');
});

afterEach(() => {
  electronMock.appPath = '';
  electronMock.userDataPath = '';
});

describe('legacyDataRoots', () => {
  it('候选根解析后相同则去重（appPath 为文件系统根）', () => {
    const fsRoot = parse(work).root;
    electronMock.appPath = fsRoot;
    expect(legacyDataRoots()).toEqual([resolve(fsRoot)]);
  });
});

describe('migrateLegacyData 容错', () => {
  it('跳过与目标重合的候选根，改从上一级旧根迁移', async () => {
    const legacy = join(work, 'legacy');
    const appPath = join(legacy, 'apps', 'desktop');
    await seedLegacy(legacy);
    const rec = join(legacy, 'recordings', 'W01');
    await fsp.mkdir(rec, { recursive: true });
    await fsp.writeFile(join(rec, 'a.webm'), new Uint8Array([1, 2]));
    // appPath 与数据根重合：候选 1 的 data 目录就是目标，必须跳过
    setupMigrationRoots(appPath, appPath);

    const done = await migrateLegacyData();
    expect(done).toEqual({ migrated: true, copied: 2 });
    expect(
      await fsp.readFile(join(appPath, 'data', 'state.json'), 'utf8'),
    ).toBe('{"v":1}');
    expect(await fileExists(join(appPath, 'recordings', 'W01', 'a.webm'))).toBe(
      true,
    );
  });

  it('copyTree 单个文件失败只告警，其余文件照常迁移', async () => {
    const legacy = join(work, 'legacy-app');
    const userData = join(work, 'user-data');
    await seedLegacy(legacy);
    const rec = join(legacy, 'recordings', 'W01');
    await fsp.mkdir(rec, { recursive: true });
    await fsp.writeFile(join(rec, 'good.webm'), new Uint8Array([1]));
    await fsp.writeFile(join(rec, 'bad.webm'), new Uint8Array([2]));
    setupMigrationRoots(legacy, userData);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const realCopyFile = fsp.copyFile.bind(fsp);
    vi.spyOn(fsp, 'copyFile').mockImplementation(async (src, dest, mode) => {
      if (String(src).endsWith('bad.webm')) throw new Error('io failed');
      await realCopyFile(src, dest, mode);
    });

    const done = await migrateLegacyData();
    expect(done).toEqual({ migrated: true, copied: 2 });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[storage] 迁移文件失败：'),
      expect.any(Error),
    );
    expect(
      await fileExists(join(userData, 'recordings', 'W01', 'good.webm')),
    ).toBe(true);
    expect(
      await fileExists(join(userData, 'recordings', 'W01', 'bad.webm')),
    ).toBe(false);
  });

  it('copyTree 跳过非文件条目，不把它搬进新根', async () => {
    const legacy = join(work, 'legacy-app');
    const userData = join(work, 'user-data');
    await seedLegacy(legacy);
    const rec = join(legacy, 'recordings', 'W01');
    await fsp.mkdir(rec, { recursive: true });
    await fsp.writeFile(join(rec, 'real.webm'), new Uint8Array([1]));
    setupMigrationRoots(legacy, userData);

    const realReaddir = fsp.readdir.bind(fsp);
    vi.spyOn(fsp, 'readdir').mockImplementation((async (dir: string) => {
      const entries = (await realReaddir(dir, {
        withFileTypes: true,
      })) as unknown as Dirent[];
      if (resolve(dir) !== resolve(rec)) return entries;
      const link = {
        name: 'link.webm',
        isDirectory: () => false,
        isFile: () => false,
      } as unknown as Dirent;
      return [...entries, link];
    }) as unknown as typeof fsp.readdir);

    const done = await migrateLegacyData();
    expect(done).toEqual({ migrated: true, copied: 2 });
    expect(
      await fileExists(join(userData, 'recordings', 'W01', 'link.webm')),
    ).toBe(false);
    expect(
      await fileExists(join(userData, 'recordings', 'W01', 'real.webm')),
    ).toBe(true);
  });

  it('备份迁移失败告警并清理半成品，state.json 仍落地', async () => {
    const legacy = join(work, 'legacy-app');
    const userData = join(work, 'user-data');
    await seedLegacy(legacy, { backup: true });
    setupMigrationRoots(legacy, userData);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const realRename = fsp.rename.bind(fsp);
    vi.spyOn(fsp, 'rename').mockImplementation(async (from, to) => {
      if (String(to).endsWith('state.backup.json')) {
        throw new Error('rename failed');
      }
      await realRename(from, to);
    });

    const done = await migrateLegacyData();
    expect(done).toEqual({ migrated: true, copied: 1 });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[storage] 迁移 state.backup.json 失败：'),
      expect.any(Error),
    );
    expect(existsSync(paths().backupFile)).toBe(false);
    expect(existsSync(paths().backupFile + '.tmp')).toBe(false);
    expect(existsSync(paths().stateFile)).toBe(true);
  });

  it('state.json 迁移失败且清理 tmp 也失败时仍返回未迁移', async () => {
    const legacy = join(work, 'legacy-app');
    const userData = join(work, 'user-data');
    await seedLegacy(legacy);
    setupMigrationRoots(legacy, userData);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(fsp, 'copyFile').mockRejectedValue(new Error('disk full'));
    vi.spyOn(fsp, 'rm').mockRejectedValue(new Error('rm denied'));

    const done = await migrateLegacyData();
    expect(done).toEqual({ migrated: false, copied: 0 });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[storage] 迁移 state.json 失败：'),
      expect.any(Error),
    );
    expect((warn.mock.calls[0]?.[1] as Error).message).toBe('disk full');
    expect(existsSync(paths().stateFile)).toBe(false);
  });

  it('迁移时创建目标目录失败则告警并中止', async () => {
    const legacy = join(work, 'legacy-app');
    const userData = join(work, 'user-data');
    await seedLegacy(legacy);
    setupMigrationRoots(legacy, userData);

    const targetDataDir = paths().dataDir;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const realMkdir = fsp.mkdir.bind(fsp);
    vi.spyOn(fsp, 'mkdir').mockImplementation((async (dir: string) => {
      if (resolve(dir) === resolve(targetDataDir)) {
        throw new Error('mkdir denied');
      }
      await realMkdir(dir, { recursive: true });
    }) as unknown as typeof fsp.mkdir);

    const done = await migrateLegacyData();
    expect(done).toEqual({ migrated: false, copied: 0 });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[storage] 迁移失败：无法创建数据目录：'),
      expect.any(Error),
    );
    expect(existsSync(paths().stateFile)).toBe(false);
  });
});

describe('ensureDirs 容错', () => {
  it('清理孤儿 tmp 失败时仍完成目录准备', async () => {
    const p = paths();
    await fsp.mkdir(p.dataDir, { recursive: true });
    const orphan = p.stateFile + '.tmp';
    await fsp.writeFile(orphan, 'half', 'utf8');
    vi.spyOn(fsp, 'rm').mockRejectedValueOnce(new Error('locked'));

    await expect(ensureDirs()).resolves.toBeUndefined();
    expect(existsSync(p.recDir)).toBe(true);
    expect(existsSync(orphan)).toBe(true);
  });
});

describe('listRecordings 容错', () => {
  it('跳过周目录下的非文件条目', async () => {
    const week = join(paths().recDir, 'W01');
    await fsp.mkdir(join(week, 'nested'), { recursive: true });
    await fsp.writeFile(join(week, 'a.webm'), new Uint8Array([1, 2]));
    await fsp.writeFile(
      join(week, 'nested', 'hidden.webm'),
      new Uint8Array([3]),
    );

    const items = await listRecordings();
    expect(items.map((i) => i.rel)).toEqual(['W01/a.webm']);
  });

  it('单个文件 stat 失败时只跳过那一条', async () => {
    const week = join(paths().recDir, 'W01');
    await fsp.mkdir(week, { recursive: true });
    await fsp.writeFile(join(week, 'good.webm'), new Uint8Array([1]));
    await fsp.writeFile(join(week, 'locked.webm'), new Uint8Array([2]));

    const realStat = fsp.stat.bind(fsp);
    vi.spyOn(fsp, 'stat').mockImplementation((async (target: string) => {
      if (String(target).endsWith('locked.webm')) {
        throw new Error('locked');
      }
      return realStat(target);
    }) as unknown as typeof fsp.stat);

    const items = await listRecordings();
    expect(items.map((i) => i.rel)).toEqual(['W01/good.webm']);
  });
});

describe('recordingPath 校验', () => {
  it('拒绝含驱动器前缀或需清洗字符的 rel，合法 rel 仍可删除', async () => {
    await expect(removeRecording('C:W01/a.webm')).rejects.toThrow('bad path');
    await expect(removeRecording('W01/a:b.webm')).rejects.toThrow('bad path');
    await expect(removeRecording('no-week/file.webm/extra')).rejects.toThrow(
      'bad path',
    );

    const week = join(paths().recDir, 'W01');
    await fsp.mkdir(week, { recursive: true });
    const good = join(week, 'ok.webm');
    await fsp.writeFile(good, new Uint8Array([1]));
    await removeRecording('W01/ok.webm');
    expect(await fileExists(good)).toBe(false);
  });
});
