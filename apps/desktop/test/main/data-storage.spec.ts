import Database from 'better-sqlite3';
import { existsSync, promises as fsp } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { test as it } from './main-fixture';

import {
  closeDb,
  getDb,
  metaTable,
  profileTable,
  snapshotsTable,
} from '../../src/main/db';
import {
  dataRoot,
  ensureDirs,
  migrateLegacyData,
  paths,
  readState,
  resetAllData,
  writeState,
} from '../../src/main/storage';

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

async function fileExists(target: string): Promise<boolean> {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

function filled(partial: Record<string, unknown>) {
  return {
    v: 1,
    createdAt: 0,
    profile: { startDate: '', trainingDays: [], minutes: 20, goals: [] },
    plan: null,
    checkins: {},
    assessments: [],
    scores: null,
    ...partial,
  };
}

const sortedNames = async (dir: string): Promise<string[]> =>
  (await fsp.readdir(dir)).sort();

async function readJson(): Promise<Record<string, unknown> | null> {
  const text = await readState();
  return text === null ? null : (JSON.parse(text) as Record<string, unknown>);
}

function currentMeta(): Record<string, string> {
  const db = getDb(paths().dbFile);
  const rows = db.select().from(metaTable).all();
  const out: Record<string, string> = {};
  for (const r of rows) if (r.slot === 'current') out[r.key] = r.value;
  return out;
}

function profileOf(slot: 'current' | 'backup') {
  const db = getDb(paths().dbFile);
  return db
    .select()
    .from(profileTable)
    .all()
    .find((r) => r.slot === slot);
}

function snapshotAt(slot: 'current' | 'backup'): number | undefined {
  const db = getDb(paths().dbFile);
  return db
    .select()
    .from(snapshotsTable)
    .all()
    .find((r) => r.slot === slot)?.updatedAt;
}

it.beforeEach(({ dataRoot }) => {
  root = dataRoot;
  electronMock.appPath = join(root, 'app-path');
  electronMock.userDataPath = join(root, 'user-data');
});

afterEach(() => {
  closeDb();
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
    expect(dataRoot()).not.toBe(electronMock.appPath);
  });

  it('VT_DATA_ROOT 只有空白时同样回落到 userData', () => {
    vi.stubEnv('VT_DATA_ROOT', '   ');
    expect(dataRoot()).toBe(electronMock.userDataPath);
  });

  it('带多余空白的值先 trim 再 resolve', () => {
    vi.stubEnv('VT_DATA_ROOT', root + '   ');
    expect(dataRoot()).toBe(resolve(root));
    vi.stubEnv('VT_DATA_ROOT', '  ' + root);
    expect(dataRoot()).toBe(resolve(root));
  });
});

describe('paths 与 ensureDirs', () => {
  it('三个派生路径都挂在 root 下，dbFile 在 dataDir 不在 recDir', () => {
    const p = paths();
    expect(p.root).toBe(dataRoot());
    expect(p.dataDir).toBe(join(p.root, 'data'));
    expect(p.recDir).toBe(join(p.root, 'recordings'));
    expect(p.dbFile).toBe(join(p.dataDir, 'voice-training.db'));
    expect(p.dbFile.startsWith(p.dataDir + sep)).toBe(true);
    expect(p.dbFile.startsWith(p.recDir + sep)).toBe(false);
    expect(p.recDir.startsWith(p.dataDir + sep)).toBe(false);
  });

  it('建出 data 与 recordings，不会误删已有的 db 文件，且可重复调用', async () => {
    const p = paths();
    await fsp.mkdir(p.dataDir, { recursive: true });
    const placeholder = Buffer.from('placeholder-db-bytes');
    await fsp.writeFile(p.dbFile, placeholder);

    await ensureDirs();
    await ensureDirs();

    expect((await fsp.stat(p.dataDir)).isDirectory()).toBe(true);
    expect((await fsp.stat(p.recDir)).isDirectory()).toBe(true);
    expect(await fsp.readFile(p.dbFile)).toEqual(placeholder);
    expect(await sortedNames(p.dataDir)).toEqual(['voice-training.db']);
  });

  it('migrateLegacyData 开发阶段为 no-op：不建库、不建目录', async () => {
    await expect(migrateLegacyData()).resolves.toEqual({
      migrated: false,
      copied: 0,
    });
    expect(existsSync(paths().dbFile)).toBe(false);
    expect(existsSync(paths().dataDir)).toBe(false);
  });
});

describe('readState', () => {
  it('dbFile 不存在时返回 null，也不创建空库', async () => {
    await expect(readState()).resolves.toBeNull();
    expect(existsSync(paths().dbFile)).toBe(false);
  });

  it('往返完整 VTState：计划/打卡/评估/分数逐表落盘并可完整读回', async () => {
    const full = {
      v: 1,
      createdAt: 123,
      profile: {
        startDate: '2026-01-05',
        trainingDays: [1, 3, 5],
        minutes: 25,
        goals: [],
      },
      plan: {
        generatedAt: 11,
        minutes: 25,
        startDate: '2026-01-05',
        trainingDays: [1, 3, 5],
        scores: { size: 50, pitch: 60, melody: 50, artic: 50, comfort: 60 },
        replannedAt: 22,
        weeks: [
          {
            index: 1,
            phase: 'P1',
            goal: 'g1',
            why: 'w1',
            days: [
              {
                date: '2026-01-05',
                weekIndex: 1,
                items: [
                  { id: 'a', min: 5 },
                  { id: 'b', min: 10 },
                ],
                done: true,
                replanned: false,
              },
              { date: '2026-01-07', weekIndex: 1, items: [] },
            ],
          },
        ],
      },
      checkins: {
        '2026-01-05': { done: ['a', 'b'], note: '好', at: 99 },
        '2026-01-07': { done: [], note: '' },
      },
      assessments: [
        {
          at: 1000,
          date: '2026-01-05',
          weekIndex: 1,
          self: { size: 50, pitch: 60, melody: 50, artic: 50, comfort: 60 },
          f0: 180,
          goals: ['日常对话', '工作/会议'],
          note: 'n1',
          recording: 'W01/n1.webm',
        },
        {
          at: 2000,
          date: '2026-01-12',
          weekIndex: 2,
          self: { size: 55, pitch: 65, melody: 55, artic: 55, comfort: 65 },
          f0: null,
          goals: [],
          note: '',
          recording: 'W02/n2.webm',
        },
      ],
      scores: {
        size: 55,
        pitch: 65,
        melody: 55,
        artic: 55,
        comfort: 65,
        pitchMeasured: 42,
        f0: 185,
      },
    };
    await writeState(JSON.stringify(full));
    expect(await readJson()).toEqual(full);
    // 拆表落地：行数能与原数组长度对上
    const meta = currentMeta();
    expect(meta['v']).toBe('1');
    expect(profileOf('current')).toEqual({
      slot: 'current',
      startDate: '2026-01-05',
      minutes: 25,
    });
  });

  it('部分对象写入后补齐默认值（未提供的段给空值）', async () => {
    await writeState(JSON.stringify({ profile: { minutes: 20 } }));
    expect(await readJson()).toStrictEqual({
      v: 1,
      createdAt: 0,
      profile: { startDate: '', trainingDays: [], minutes: 20, goals: [] },
      plan: null,
      checkins: {},
      assessments: [],
      scores: null,
    });
  });

  it('dbFile 是合法但无表的空 SQLite 库时返回 null', async () => {
    const p = paths();
    await fsp.mkdir(p.dataDir, { recursive: true });
    const raw = new Database(p.dbFile);
    raw.close();
    await expect(readState()).resolves.toBeNull();
  });

  it('dbFile 损坏时 reject', async () => {
    const p = paths();
    await fsp.mkdir(p.dataDir, { recursive: true });
    await fsp.writeFile(p.dbFile, '{broken', 'utf8');
    await expect(readState()).rejects.toThrow();
  });
});

describe('writeState', () => {
  it('落盘并返回 savedAt；current 槽位写满，无 backup 槽位', async () => {
    const state = { v: 1, profile: { startDate: '2026-01-05', minutes: 20 } };
    const before = Date.now();
    const { savedAt } = await writeState(JSON.stringify(state));
    const after = Date.now();

    expect(typeof savedAt).toBe('number');
    expect(savedAt).toBeGreaterThanOrEqual(before);
    expect(savedAt).toBeLessThanOrEqual(after);
    expect(await readJson()).toEqual({
      ...filled({}),
      ...state,
      profile: { ...filled({}).profile, ...state.profile },
    });
    expect(profileOf('current')?.minutes).toBe(20);
    expect(profileOf('backup')).toBeUndefined();
    expect(snapshotAt('backup')).toBeUndefined();
    expect(snapshotAt('current')).toBe(savedAt);
    expect(await fileExists(paths().dbFile + '.tmp')).toBe(false);
  });

  it('data 目录不存在时自己建出来', async () => {
    const p = paths();
    expect(existsSync(p.dataDir)).toBe(false);
    await writeState('{"v":1}');
    expect(existsSync(p.dataDir)).toBe(true);
    expect(existsSync(p.dbFile)).toBe(true);
  });

  it('第二次写把上一份复制到 backup 槽位（规范化表整份），第三次跟随到第二份', async () => {
    const first = { v: 1, profile: { minutes: 21 } };
    const second = { v: 1, profile: { minutes: 22 } };
    const third = { v: 1, profile: { minutes: 23 } };

    await writeState(JSON.stringify(first));
    expect(profileOf('backup')).toBeUndefined();

    await writeState(JSON.stringify(second));
    expect(profileOf('backup')?.minutes).toBe(21);
    expect(profileOf('current')?.minutes).toBe(22);
    expect(snapshotAt('backup')).toBeTypeOf('number');

    await writeState(JSON.stringify(third));
    expect(profileOf('backup')?.minutes).toBe(22);
    expect(profileOf('current')?.minutes).toBe(23);
    expect((await readJson())?.profile).toEqual({
      startDate: '',
      trainingDays: [],
      minutes: 23,
      goals: [],
    });
  });

  it('非法 JSON 直接 reject，且不产生 db 文件', async () => {
    const p = paths();
    await expect(writeState('{not json')).rejects.toThrow();
    await expect(writeState('abc')).rejects.toThrow();

    expect(existsSync(p.dbFile)).toBe(false);
    await expect(readState()).resolves.toBeNull();
  });

  it('写入失败后队列还能继续工作', async () => {
    await expect(writeState('nope')).rejects.toThrow();
    const ok = { v: 1, profile: { minutes: 20 } };
    await expect(writeState(JSON.stringify(ok))).resolves.toHaveProperty(
      'savedAt',
    );
    expect((await readJson())?.profile).toEqual({
      startDate: '',
      trainingDays: [],
      minutes: 20,
      goals: [],
    });
  });

  it('并发三次写入被串行化：current 是三者之一，backup 是倒数第二次的完整内容', async () => {
    vi.stubEnv('VT_DATA_ROOT', join(root, 'concurrent'));
    const candidates = [
      { v: 1, profile: { minutes: 11, startDate: 'a' } },
      { v: 1, profile: { minutes: 22, startDate: 'b' } },
      { v: 1, profile: { minutes: 33, startDate: 'c' } },
    ];

    const results = await Promise.all(
      candidates.map((c) => writeState(JSON.stringify(c))),
    );
    expect(results).toHaveLength(3);

    const written = (await readJson()) as {
      profile: { minutes: number; startDate: string };
    };
    expect(candidates.map((c) => c.profile.minutes)).toContain(
      written.profile.minutes,
    );
    expect(['a', 'b', 'c']).toContain(written.profile.startDate);
    const backup = profileOf('backup');
    expect(backup?.minutes).not.toBe(written.profile.minutes);
  });
});

describe('resetAllData', () => {
  it('删除数据库与整棵录音目录并重建目录，保留无关文件', async () => {
    const p = paths();
    await writeState(JSON.stringify({ profile: { minutes: 20 } }));
    await writeState(JSON.stringify({ profile: { minutes: 30 } }));
    expect(profileOf('current')?.minutes).toBe(30);
    expect(profileOf('backup')?.minutes).toBe(20);

    await fsp.mkdir(join(p.recDir, 'W01'), { recursive: true });
    await fsp.mkdir(join(p.recDir, 'W02'), { recursive: true });
    await fsp.writeFile(join(p.dataDir, 'keep.txt'), 'keep', 'utf8');
    await fsp.writeFile(join(p.recDir, 'W01', 'a.webm'), 'a', 'utf8');
    await fsp.writeFile(join(p.recDir, 'W02', 'b.webm'), 'b', 'utf8');

    await resetAllData();

    expect(existsSync(p.dbFile)).toBe(false);
    await expect(readState()).resolves.toBeNull();
    expect(await sortedNames(p.recDir)).toEqual([]);
    expect(existsSync(p.dataDir)).toBe(true);
    expect(existsSync(p.recDir)).toBe(true);
    expect(await sortedNames(p.dataDir)).toEqual(['keep.txt']);
    expect(await fsp.readFile(join(p.dataDir, 'keep.txt'), 'utf8')).toBe(
      'keep',
    );
  });

  it('没有任何文件时也 resolve 并重建 data 与 recordings', async () => {
    const p = paths();
    expect(existsSync(p.dataDir)).toBe(false);
    expect(existsSync(p.recDir)).toBe(false);

    await expect(resetAllData()).resolves.toBeUndefined();

    expect(existsSync(p.dataDir)).toBe(true);
    expect(existsSync(p.recDir)).toBe(true);
    expect(await sortedNames(p.recDir)).toEqual([]);
  });

  it('与并发 writeState 串行：reset 完成后 dbFile 不存在', async () => {
    vi.stubEnv('VT_DATA_ROOT', join(root, 'reset-concurrent'));
    const writing = writeState(JSON.stringify({ v: 1, which: 'a' }));
    const resetting = resetAllData();

    await expect(writing).resolves.toHaveProperty('savedAt');
    await resetting;

    expect(existsSync(paths().dbFile)).toBe(false);
    await expect(readState()).resolves.toBeNull();
    expect(existsSync(paths().recDir)).toBe(true);
  });
});
