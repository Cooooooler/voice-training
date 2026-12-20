import { existsSync, promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { closeDb } from '../../src/main/db';
import {
  ensureDirs,
  listRecordings,
  paths,
  removeRecording,
} from '../../src/main/storage';
import { test as it } from './main-fixture';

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

it.beforeEach(({ dataRoot }) => {
  work = dataRoot;
  electronMock.appPath = join(work, 'app-path');
  electronMock.userDataPath = join(work, 'user-data');
});

afterEach(() => {
  closeDb();
  electronMock.appPath = '';
  electronMock.userDataPath = '';
});

describe('ensureDirs 容错', () => {
  it('目录已存在时重复调用仍 resolve', async () => {
    const p = paths();
    await ensureDirs();
    await expect(ensureDirs()).resolves.toBeUndefined();
    expect(existsSync(p.dataDir)).toBe(true);
    expect(existsSync(p.recDir)).toBe(true);
  });

  it('mkdir 失败时 reject（由调用方返回失败信封）', async () => {
    vi.spyOn(fsp, 'mkdir').mockRejectedValueOnce(new Error('denied'));
    await expect(ensureDirs()).rejects.toThrow('denied');
  });
});

describe('listRecordings 容错', () => {
  it('跳过周目录下的非文件条目', async () => {
    const week = join(paths().recDir, 'R01', 'W01');
    await fsp.mkdir(join(week, 'nested'), { recursive: true });
    await fsp.writeFile(join(week, 'a.webm'), new Uint8Array([1, 2]));
    await fsp.writeFile(
      join(week, 'nested', 'hidden.webm'),
      new Uint8Array([3]),
    );

    const items = await listRecordings();
    expect(items.map((i) => i.rel)).toEqual(['R01/W01/a.webm']);
  });

  it('单个文件 stat 失败时只跳过那一条', async () => {
    const week = join(paths().recDir, 'R01', 'W01');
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
    expect(items.map((i) => i.rel)).toEqual(['R01/W01/good.webm']);
  });

  it('跳过读不出来的轮目录与周目录，其余照常返回', async () => {
    const recDir = paths().recDir;
    await fsp.mkdir(join(recDir, 'R01', 'W01'), { recursive: true });
    await fsp.writeFile(
      join(recDir, 'R01', 'W01', 'a.webm'),
      new Uint8Array([1]),
    );
    // 轮目录是文件、周目录是文件：都不是目录，跳过即可
    await fsp.writeFile(join(recDir, 'R99'), 'x');
    await fsp.writeFile(join(recDir, 'R01', 'W99'), 'x');
    // 轮目录里的散文件不是周目录，跳过
    await fsp.writeFile(join(recDir, 'R01', 'loose.webm'), 'x');

    const items = await listRecordings();
    expect(items.map((i) => i.rel)).toEqual(['R01/W01/a.webm']);
  });

  it('录音根目录不存在时返回空数组', async () => {
    await expect(listRecordings()).resolves.toEqual([]);
  });
});

describe('recordingPath 校验', () => {
  it('拒绝含驱动器前缀或需清洗字符的 rel，合法 rel 仍可删除', async () => {
    await expect(removeRecording('C:R01/W01/a.webm')).rejects.toThrow(
      'bad path',
    );
    await expect(removeRecording('R01/W01/a:b.webm')).rejects.toThrow(
      'bad path',
    );
    // 旧的两段形状与多余的层级都不再接受
    await expect(removeRecording('W01/a.webm')).rejects.toThrow('bad path');
    await expect(removeRecording('R01/W01/a.webm/extra')).rejects.toThrow(
      'bad path',
    );
    // 轮或周里出现需要清洗的字符同样拒绝
    await expect(removeRecording('R:1/W01/a.webm')).rejects.toThrow('bad path');
    await expect(removeRecording('R01/W01/sub/a.webm')).rejects.toThrow(
      'bad path',
    );

    const week = join(paths().recDir, 'R01', 'W01');
    await fsp.mkdir(week, { recursive: true });
    const good = join(week, 'ok.webm');
    await fsp.writeFile(good, new Uint8Array([1]));
    await removeRecording('R01/W01/ok.webm');
    expect(await fileExists(good)).toBe(false);
  });
});
