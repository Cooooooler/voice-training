import { promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect } from 'vitest';
import { closeDb, getDb, profileTable } from '../../src/main/db';
import { test as it } from './main-fixture';

// db.ts 不碰 electron；临时目录由主进程公共夹具提供，每例结束前必须释放连接，
// 否则 Windows 上临时目录删不掉。
let root = '';

it.beforeEach(({ dataRoot }) => {
  root = dataRoot;
});

afterEach(() => {
  closeDb();
});

describe('getDb 连接缓存', () => {
  it('同一路径复用同一个连接对象', () => {
    const file = join(root, 'same.db');
    expect(getDb(file)).toBe(getDb(file));
  });

  it('换另一个文件路径时关闭旧连接，各自写入的数据互不干扰', () => {
    const a = join(root, 'a.db');
    const b = join(root, 'b.db');
    const dbA = getDb(a);
    dbA
      .insert(profileTable)
      .values({ slot: 'current', startDate: '2026-01-05', minutes: 20 })
      .run();

    // 同一进程换文件：先关掉 a 的连接，再为 b 建新连接
    const dbB = getDb(b);
    expect(dbB).not.toBe(dbA);
    dbB
      .insert(profileTable)
      .values({ slot: 'current', startDate: '2026-01-01', minutes: 30 })
      .run();
    expect(
      dbB
        .select()
        .from(profileTable)
        .all()
        .map((r) => r.minutes),
    ).toEqual([30]);

    // 再切回 a：旧连接已关闭，重新打开后原有数据仍在
    const reopened = getDb(a);
    expect(reopened).not.toBe(dbA);
    expect(
      reopened
        .select()
        .from(profileTable)
        .all()
        .map((r) => r.minutes),
    ).toEqual([20]);
  });

  it('打开损坏文件抛错且不缓存坏连接，随后打开合法路径仍可用', async () => {
    const bad = join(root, 'bad.db');
    await fsp.writeFile(bad, '{broken', 'utf8');
    expect(() => getDb(bad)).toThrow();

    const good = join(root, 'good.db');
    const db = getDb(good);
    db.insert(profileTable).values({ slot: 'current', minutes: 20 }).run();
    expect(db.select().from(profileTable).all()).toHaveLength(1);

    // closeDb 可重复调用：第二次已无连接也安全
    closeDb();
    closeDb();
  });
});
