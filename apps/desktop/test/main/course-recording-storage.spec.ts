import { sql } from 'drizzle-orm';
import { existsSync, promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, vi } from 'vitest';
import { rendererEntryUrl } from '../../src/main/app-url';
import {
  closeDb,
  courseRecordingsTable,
  getDb,
  recordingAiTable,
} from '../../src/main/db';
import { registerIpc } from '../../src/main/ipc';
import {
  listCourseRecordings,
  paths,
  removeRecording,
  saveCourseRecording,
  saveRecordingAi,
  sweepRecordings,
} from '../../src/main/storage';
import { test as it } from './main-fixture';
import { fakeEvent, fullState } from './state-fixtures';

// 主进程单测没有 Electron：app 提供 userData 路径，ipcMain 收集 handler 供 IPC 往返用例调用
const electronMock = vi.hoisted(() => ({
  userDataPath: '',
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
}));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name !== 'userData') throw new Error('unexpected getPath: ' + name);
      return electronMock.userDataPath;
    },
    getVersion: () => '9.9.9',
  },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showSaveDialog: vi.fn() },
  ipcMain: {
    handle: (
      channel: string,
      fn: (event: unknown, ...args: unknown[]) => unknown,
    ) => {
      electronMock.handlers.set(channel, fn);
    },
  },
  Notification: Object.assign(class {}, { isSupported: () => false }),
  shell: { openPath: vi.fn(async () => '') },
}));

const DATA = new Uint8Array([1, 2, 3, 4]);

const input = (patch: Record<string, unknown> = {}) => ({
  round: 'R01',
  week: 'W01',
  date: '2026-01-05',
  dayIndex: 1,
  itemId: 'R1',
  name: 'D001-课程-R1-take',
  data: DATA,
  ...patch,
});

const finalFile = (rel: string): string =>
  join(paths().recDir, ...rel.split('/'));

async function fileExists(target: string): Promise<boolean> {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

function call<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
  const handler = electronMock.handlers.get(channel);
  expect.assert(handler, '未注册的通道：' + channel);
  return Promise.resolve(handler(fakeEvent(), ...args) as T);
}

afterEach(() => {
  closeDb();
  electronMock.handlers.clear();
});

describe('saveCourseRecording / listCourseRecording', () => {
  it('无库文件或无行时课程录音列表为空', async () => {
    await expect(listCourseRecordings()).resolves.toEqual([]);
    await saveCourseRecording(input());
    closeDb();
    await fsp.rm(paths().dbFile, { force: true });
    await expect(listCourseRecordings()).resolves.toEqual([]);
  });

  it('写入正式路径（非 .staging）并落表；列表字段来自磁盘与表', async () => {
    const before = Date.now();
    const res = await saveCourseRecording(input({ round: 'R02', week: 'W03' }));
    const rel = 'R02/W03/D001-课程-R1-take.webm';
    expect(res).toEqual({ rel, bytes: DATA.length });
    expect(await fileExists(finalFile(rel))).toBe(true);
    expect(await fileExists(join(paths().recDir, '.staging'))).toBe(false);
    expect(Array.from(await fsp.readFile(finalFile(rel)))).toEqual([
      1, 2, 3, 4,
    ]);

    const list = await listCourseRecordings();
    expect(list).toHaveLength(1);
    const item = list[0]!;
    expect(item.rel).toBe(rel);
    expect(item.round).toBe('R02');
    expect(item.week).toBe('W03');
    expect(item.roundNo).toBe(2);
    expect(item.date).toBe('2026-01-05');
    expect(item.dayIndex).toBe(1);
    expect(item.itemId).toBe('R1');
    expect(item.size).toBe(DATA.length);
    expect(item.mtime).toBeGreaterThan(0);
    expect(item.savedAt).toBeGreaterThanOrEqual(before);
  });

  it('文件不在磁盘上的行不返回；表里的非法 rel 行也跳过', async () => {
    const { rel } = await saveCourseRecording(input());
    await saveCourseRecording(
      input({ itemId: 'R2', name: 'D001-课程-R2-second' }),
    );
    await fsp.unlink(finalFile(rel));
    const db = getDb(paths().dbFile);
    db.insert(courseRecordingsTable)
      .values({
        slot: 'current',
        round: 9,
        date: '2026-01-09',
        dayIndex: 9,
        itemId: 'R9',
        rel: 'bad.webm',
        savedAt: 1,
      })
      .run();

    const list = await listCourseRecordings();
    expect(list.map((i) => i.rel)).toEqual([
      'R01/W01/D001-课程-R2-second.webm',
    ]);
  });

  it('入参校验：空数据、超限、日期、dayIndex 与空字符串、非法轮次名都会被拒', async () => {
    await expect(
      saveCourseRecording(input({ data: new Uint8Array(0) })),
    ).rejects.toThrow('empty body');
    const huge = new Uint8Array(1);
    Object.defineProperty(huge, 'length', { value: 128 * 1024 * 1024 + 1 });
    await expect(saveCourseRecording(input({ data: huge }))).rejects.toThrow(
      '录音体积超限',
    );
    for (const date of ['2026/01/05', '2026-1-5', '2026-02-30', '']) {
      await expect(saveCourseRecording(input({ date }))).rejects.toThrow(
        'date 必须是 YYYY-MM-DD',
      );
    }
    for (const dayIndex of [1.5, -1, NaN]) {
      await expect(saveCourseRecording(input({ dayIndex }))).rejects.toThrow(
        'dayIndex 必须是非负整数',
      );
    }
    for (const key of ['round', 'week', 'itemId', 'name']) {
      await expect(saveCourseRecording(input({ [key]: '' }))).rejects.toThrow(
        key + ' 必须是非空字符串',
      );
    }
    await expect(saveCourseRecording(input({ round: 'W01' }))).rejects.toThrow(
      'round 必须是 Rxx 目录名',
    );
    // 校验失败不写任何文件
    expect(await fileExists(paths().recDir)).toBe(false);
  });

  it('名字里的非法字符经 safeName 清洗后再拼 .webm，并校验 date 为真实日历日', async () => {
    const res = await saveCourseRecording(
      input({ name: 'a/b:c', date: '2024-02-29' }),
    );
    expect(res.rel).toBe('R01/W01/a_b_c.webm');
    const list = await listCourseRecordings();
    expect(list[0]?.date).toBe('2024-02-29');
    // 2026-02-30 形态合法但不是真实日期：storage 层拒绝
    await expect(
      saveCourseRecording(input({ date: '2026-02-30' })),
    ).rejects.toThrow('date 必须是 YYYY-MM-DD');
  });
});

describe('替换旧录音：删旧文件与旧 AI 行，写表失败回滚', () => {
  it('同 (round,date,itemId) 换新 rel：只留一行新录音，旧文件与旧 AI 行被清', async () => {
    const first = await saveCourseRecording(input({ name: 'first' }));
    await saveRecordingAi(first.rel, { modelVersion: 'm' } as never);
    const second = await saveCourseRecording(input({ name: 'second' }));

    expect(second.rel).toBe('R01/W01/second.webm');
    expect(await fileExists(finalFile(first.rel))).toBe(false);
    expect(await fileExists(finalFile(second.rel))).toBe(true);
    const list = await listCourseRecordings();
    expect(list.map((i) => i.rel)).toEqual([second.rel]);

    const db = getDb(paths().dbFile);
    const rows = db.select().from(courseRecordingsTable).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.rel).toBe(second.rel);
    // 旧 rel 的 recording_ai 行一并删掉
    expect(db.select().from(recordingAiTable).all()).toEqual([]);
  });

  it('新旧 rel 相同：重写文件并更新表，旧 AI 结果被清除', async () => {
    const first = await saveCourseRecording(input());
    await saveRecordingAi(first.rel, { modelVersion: 'm' } as never);
    const db = getDb(paths().dbFile);
    expect(db.select().from(recordingAiTable).all()).toHaveLength(1);

    const again = await saveCourseRecording(
      input({ dayIndex: 5, data: new Uint8Array([9, 9]) }),
    );
    expect(again).toEqual({ rel: first.rel, bytes: 2 });
    expect(await fileExists(finalFile(first.rel))).toBe(true);
    const list = await listCourseRecordings();
    expect(list).toHaveLength(1);
    expect(list[0]?.rel).toBe(first.rel);
    expect(list[0]?.dayIndex).toBe(5);
    expect(list[0]?.size).toBe(2);
    // 旧行仍在且仍指向同一 rel，但音频内容已变：该 rel 的 AI 结果作废
    const rows = db.select().from(courseRecordingsTable).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.rel).toBe(first.rel);
    expect(db.select().from(recordingAiTable).all()).toEqual([]);
  });

  it('写表失败：删掉刚写的新文件并 rethrow，旧录音与旧文件保持不动', async () => {
    const old = await saveCourseRecording(input({ name: 'old' }));
    const db = getDb(paths().dbFile);
    const spy = vi.spyOn(db, 'insert').mockImplementationOnce(() => {
      throw new Error('db write failed');
    });
    await expect(saveCourseRecording(input({ name: 'new' }))).rejects.toThrow(
      'db write failed',
    );
    spy.mockRestore();

    expect(await fileExists(finalFile('R01/W01/new.webm'))).toBe(false);
    expect(await fileExists(finalFile(old.rel))).toBe(true);
    const list = await listCourseRecordings();
    expect(list.map((i) => i.rel)).toEqual([old.rel]);
  });

  it('新旧 rel 相同时写表失败：不删除该文件，原文件内容原样保留', async () => {
    const first = await saveCourseRecording(input());
    const db = getDb(paths().dbFile);
    const spy = vi.spyOn(db, 'insert').mockImplementationOnce(() => {
      throw new Error('db write failed');
    });
    await expect(saveCourseRecording(input())).rejects.toThrow(
      'db write failed',
    );
    spy.mockRestore();
    expect(await fileExists(finalFile(first.rel))).toBe(true);
    expect(Array.from(await fsp.readFile(finalFile(first.rel)))).toEqual([
      1, 2, 3, 4,
    ]);
  });
});

describe('removeRecording 与 sweepRecordings 的课程录音口径', () => {
  it('removeRecording 同步删课程行与该 rel 的 AI 行；库不存在时跳过', async () => {
    const first = await saveCourseRecording(input());
    await saveRecordingAi(first.rel, { modelVersion: 'm' } as never);
    const keep = await saveCourseRecording(
      input({ itemId: 'R2', name: 'keep' }),
    );
    await removeRecording(first.rel);
    expect(await fileExists(finalFile(first.rel))).toBe(false);
    const list = await listCourseRecordings();
    expect(list.map((i) => i.rel)).toEqual([keep.rel]);
    const db = getDb(paths().dbFile);
    expect(db.select().from(courseRecordingsTable).all()).toHaveLength(1);

    // 库不存在：只删文件，不顺手建库
    closeDb();
    await fsp.rm(join(paths().dataDir), { recursive: true, force: true });
    await removeRecording(keep.rel);
    expect(existsSync(paths().dbFile)).toBe(false);
  });

  it('sweepRecordings 的保留集合由调用方传入：课程 rel 在集合里就保留', async () => {
    const kept = await saveCourseRecording(input());
    const orphan = await saveCourseRecording(
      input({ itemId: 'R2', name: 'gone' }),
    );
    const removed = await saveCourseRecording(
      input({ itemId: 'R3', name: 'stale' }),
    );
    await removeRecording(removed.rel);

    const res = await sweepRecordings([kept.rel, orphan.rel]);
    expect(res).toEqual({ removed: 0, committed: 0 });
    expect(await fileExists(finalFile(kept.rel))).toBe(true);
    // 从保留集合拿掉课程 rel，正式文件就会被清掉（清扫不查表）
    const res2 = await sweepRecordings([kept.rel]);
    expect(res2).toEqual({ removed: 1, committed: 0 });
    expect(await fileExists(finalFile(orphan.rel))).toBe(false);
  });
});

describe('course_recordings 表结构', () => {
  it('主键为 (slot, round, date, item_id)，rel 唯一且列不可空', async () => {
    await saveCourseRecording(input());
    const db = getDb(paths().dbFile);
    const cols = db.all<{
      name: string;
      type: string;
      notnull: number;
      pk: number;
    }>(sql`PRAGMA table_info(course_recordings)`);
    expect(cols.map((c) => c.name)).toEqual([
      'slot',
      'round',
      'date',
      'day_index',
      'item_id',
      'rel',
      'saved_at',
    ]);
    const pk = cols
      .filter((c) => c.pk > 0)
      .sort((a, b) => a.pk - b.pk)
      .map((c) => c.name);
    expect(pk).toEqual(['slot', 'round', 'date', 'item_id']);
    expect(cols.every((c) => c.notnull === 1)).toBe(true);
    const idx = db.all<{ unique: number }>(
      sql`PRAGMA index_list(course_recordings)`,
    );
    expect(idx.some((i) => i.unique === 1)).toBe(true);

    // 同一 rel 不能插入第二行；写入行固定 slot 'current'
    const row = db.select().from(courseRecordingsTable).get();
    expect(row?.slot).toBe('current');
    expect(() =>
      db
        .insert(courseRecordingsTable)
        .values({ ...row!, itemId: 'R2', savedAt: 2 })
        .run(),
    ).toThrow();
  });
});

describe('rec:courseList / rec:courseSave IPC', () => {
  it('校验入参形状与体积，并覆盖 date / dayIndex 语义', async () => {
    registerIpc();
    const base = input();
    const save = (patch: Record<string, unknown>) =>
      call('rec:courseSave', { ...base, ...patch });
    const bad = (what: string) => ({
      ok: false,
      error: what + ' 必须是非空字符串',
    });
    expect(await call('rec:courseSave', 'oops')).toEqual({
      ok: false,
      error: 'rec:courseSave 入参 必须是对象',
    });
    expect(await save({ round: 123 })).toEqual(bad('round'));
    expect(await save({ week: '' })).toEqual(bad('week'));
    expect(await save({ date: 1 })).toEqual(bad('date'));
    expect(await save({ itemId: '' })).toEqual(bad('itemId'));
    expect(await save({ name: '' })).toEqual(bad('name'));
    for (const dayIndex of ['1', 1.5, NaN]) {
      expect(await save({ dayIndex })).toEqual({
        ok: false,
        error: 'dayIndex 必须是整数',
      });
    }
    expect(await save({ data: 'notbytes' })).toEqual({
      ok: false,
      error: 'data 必须是 Uint8Array',
    });
    const huge = new Uint8Array(1);
    Object.defineProperty(huge, 'length', { value: 128 * 1024 * 1024 + 1 });
    expect(await save({ data: huge })).toEqual({
      ok: false,
      error: '录音体积超限',
    });
    expect(await save({ date: '2026/01/05' })).toEqual({
      ok: false,
      error: 'date 必须是 YYYY-MM-DD',
    });
    expect(await call('rec:courseList')).toEqual({ ok: true, items: [] });
  });

  it('落盘 → 列表读回 → rec:remove 清课程行', async () => {
    registerIpc();
    const rel = 'R01/W02/D002-课程-R1-abc.webm';
    expect(
      await call(
        'rec:courseSave',
        input({ week: 'W02', dayIndex: 2, name: 'D002-课程-R1-abc' }),
      ),
    ).toEqual({ ok: true, rel, bytes: DATA.length });
    const list = await call<{
      ok: boolean;
      items: {
        rel: string;
        roundNo: number;
        dayIndex: number;
        itemId: string;
      }[];
    }>('rec:courseList');
    expect(list.ok).toBe(true);
    expect(list.items).toEqual([
      expect.objectContaining({
        rel,
        round: 'R01',
        week: 'W02',
        roundNo: 1,
        date: '2026-01-05',
        dayIndex: 2,
        itemId: 'R1',
        size: DATA.length,
      }),
    ]);
    expect(await call('rec:remove', rel)).toEqual({ ok: true });
    expect(await call('rec:courseList')).toEqual({ ok: true, items: [] });
  });
});
describe('IPC 发送方校验', () => {
  it('不可信发送方调 state:save 被拒且不落盘', async () => {
    registerIpc();
    const entry = rendererEntryUrl();
    const save = electronMock.handlers.get('state:save')!;
    const denied = { ok: false, error: '发送方不受信任' };
    const bad = [
      {},
      fakeEvent({ frame: null }),
      { senderFrame: { url: entry, parent: {} } },
      { senderFrame: { url: 'https://evil.example/', parent: null } },
      { senderFrame: { url: entry + '.evil', parent: null } },
    ];
    for (const ev of bad) {
      expect(await save(ev, fullState())).toEqual(denied);
    }
    expect(existsSync(paths().dbFile)).toBe(false);
  });
});
