import Database from 'better-sqlite3';
import {
  drizzle,
  type BetterSQLite3Database,
} from 'drizzle-orm/better-sqlite3';
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

/** 状态槽位：current 为当前状态，backup 为上一次写入（每张表都带 slot 列） */
export type Slot = 'current' | 'backup';

const slot = () => text('slot').notNull();

/** 标量/存在性标记：v、createdAt、可空字段与数组是否存在 */
export const metaTable = sqliteTable(
  'app_meta',
  { slot: slot(), key: text('key').notNull(), value: text('value').notNull() },
  (t) => [primaryKey({ columns: [t.slot, t.key] })],
);

export const profileTable = sqliteTable('profile', {
  slot: slot().primaryKey(),
  startDate: text('start_date'),
  minutes: integer('minutes'),
});

export const profileDaysTable = sqliteTable(
  'profile_training_days',
  {
    slot: slot(),
    position: integer('position').notNull(),
    weekday: integer('weekday').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.position] })],
);

export const profileGoalsTable = sqliteTable(
  'profile_goals',
  {
    slot: slot(),
    position: integer('position').notNull(),
    goal: text('goal').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.position] })],
);

export const planTable = sqliteTable('plan', {
  slot: slot().primaryKey(),
  generatedAt: integer('generated_at'),
  minutes: integer('minutes'),
  startDate: text('start_date'),
  replannedAt: integer('replanned_at'),
  scoresSize: integer('scores_size'),
  scoresPitch: integer('scores_pitch'),
  scoresMelody: integer('scores_melody'),
  scoresArtic: integer('scores_artic'),
  scoresComfort: integer('scores_comfort'),
  scoresPitchMeasured: integer('scores_pitch_measured'),
  scoresF0: integer('scores_f0'),
});

export const planTrainingDaysTable = sqliteTable(
  'plan_training_days',
  {
    slot: slot(),
    position: integer('position').notNull(),
    weekday: integer('weekday').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.position] })],
);

export const planWeeksTable = sqliteTable(
  'plan_weeks',
  {
    slot: slot(),
    weekIndex: integer('week_index').notNull(),
    phase: text('phase'),
    goal: text('goal'),
    why: text('why'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.weekIndex] })],
);

export const planDaysTable = sqliteTable(
  'plan_days',
  {
    slot: slot(),
    date: text('date').notNull(),
    weekIndex: integer('week_index'),
    done: integer('done'),
    replanned: integer('replanned'),
    replannedFromDone: integer('replanned_from_done'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.date] })],
);

export const planDayItemsTable = sqliteTable(
  'plan_day_items',
  {
    slot: slot(),
    date: text('date').notNull(),
    position: integer('position').notNull(),
    itemId: text('item_id').notNull(),
    min: integer('min'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.date, t.position] })],
);

export const checkinsTable = sqliteTable(
  'checkins',
  {
    slot: slot(),
    date: text('date').notNull(),
    note: text('note'),
    at: integer('at'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.date] })],
);

export const checkinDoneTable = sqliteTable(
  'checkin_done',
  {
    slot: slot(),
    date: text('date').notNull(),
    position: integer('position').notNull(),
    itemId: text('item_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.date, t.position] })],
);

export const assessmentsTable = sqliteTable(
  'assessments',
  {
    slot: slot(),
    at: integer('at').notNull(),
    date: text('date'),
    weekIndex: integer('week_index'),
    f0: integer('f0'),
    note: text('note'),
    recording: text('recording').notNull(),
    selfSize: integer('self_size'),
    selfPitch: integer('self_pitch'),
    selfMelody: integer('self_melody'),
    selfArtic: integer('self_artic'),
    selfComfort: integer('self_comfort'),
    selfF0: integer('self_f0'),
    selfPitchMeasured: integer('self_pitch_measured'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.at] })],
);

export const assessmentGoalsTable = sqliteTable(
  'assessment_goals',
  {
    slot: slot(),
    at: integer('at').notNull(),
    position: integer('position').notNull(),
    goal: text('goal').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.at, t.position] })],
);

export const scoresTable = sqliteTable('scores', {
  slot: slot().primaryKey(),
  size: integer('size'),
  pitch: integer('pitch'),
  melody: integer('melody'),
  artic: integer('artic'),
  comfort: integer('comfort'),
  pitchMeasured: integer('pitch_measured'),
  f0: integer('f0'),
});

export const snapshotsTable = sqliteTable('snapshots', {
  slot: slot().primaryKey(),
  updatedAt: integer('updated_at').notNull(),
});

export type AppDb = BetterSQLite3Database<{
  metaTable: typeof metaTable;
  profileTable: typeof profileTable;
  profileDaysTable: typeof profileDaysTable;
  profileGoalsTable: typeof profileGoalsTable;
  planTable: typeof planTable;
  planTrainingDaysTable: typeof planTrainingDaysTable;
  planWeeksTable: typeof planWeeksTable;
  planDaysTable: typeof planDaysTable;
  planDayItemsTable: typeof planDayItemsTable;
  checkinsTable: typeof checkinsTable;
  checkinDoneTable: typeof checkinDoneTable;
  assessmentsTable: typeof assessmentsTable;
  assessmentGoalsTable: typeof assessmentGoalsTable;
  scoresTable: typeof scoresTable;
  snapshotsTable: typeof snapshotsTable;
}>;

let current: { file: string; raw: Database.Database; db: AppDb } | null = null;

function createTables(raw: Database.Database): void {
  raw.exec(
    [
      'CREATE TABLE IF NOT EXISTS app_meta (slot TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (slot, key))',
      'CREATE TABLE IF NOT EXISTS profile (slot TEXT PRIMARY KEY, start_date TEXT, minutes INTEGER)',
      'CREATE TABLE IF NOT EXISTS profile_training_days (slot TEXT NOT NULL, position INTEGER NOT NULL, weekday INTEGER NOT NULL, PRIMARY KEY (slot, position))',
      'CREATE TABLE IF NOT EXISTS profile_goals (slot TEXT NOT NULL, position INTEGER NOT NULL, goal TEXT NOT NULL, PRIMARY KEY (slot, position))',
      'CREATE TABLE IF NOT EXISTS plan (slot TEXT PRIMARY KEY, generated_at INTEGER, minutes INTEGER, start_date TEXT, replanned_at INTEGER, scores_size INTEGER, scores_pitch INTEGER, scores_melody INTEGER, scores_artic INTEGER, scores_comfort INTEGER, scores_pitch_measured INTEGER, scores_f0 INTEGER)',
      'CREATE TABLE IF NOT EXISTS plan_training_days (slot TEXT NOT NULL, position INTEGER NOT NULL, weekday INTEGER NOT NULL, PRIMARY KEY (slot, position))',
      'CREATE TABLE IF NOT EXISTS plan_weeks (slot TEXT NOT NULL, week_index INTEGER NOT NULL, phase TEXT, goal TEXT, why TEXT, PRIMARY KEY (slot, week_index))',
      'CREATE TABLE IF NOT EXISTS plan_days (slot TEXT NOT NULL, date TEXT NOT NULL, week_index INTEGER, done INTEGER, replanned INTEGER, replanned_from_done INTEGER, PRIMARY KEY (slot, date))',
      'CREATE TABLE IF NOT EXISTS plan_day_items (slot TEXT NOT NULL, date TEXT NOT NULL, position INTEGER NOT NULL, item_id TEXT NOT NULL, min INTEGER, PRIMARY KEY (slot, date, position))',
      'CREATE TABLE IF NOT EXISTS checkins (slot TEXT NOT NULL, date TEXT NOT NULL, note TEXT, at INTEGER, PRIMARY KEY (slot, date))',
      'CREATE TABLE IF NOT EXISTS checkin_done (slot TEXT NOT NULL, date TEXT NOT NULL, position INTEGER NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (slot, date, position))',
      'CREATE TABLE IF NOT EXISTS assessments (slot TEXT NOT NULL, at INTEGER NOT NULL, date TEXT, week_index INTEGER, f0 INTEGER, note TEXT, recording TEXT, self_size INTEGER, self_pitch INTEGER, self_melody INTEGER, self_artic INTEGER, self_comfort INTEGER, self_f0 INTEGER, self_pitch_measured INTEGER, PRIMARY KEY (slot, at))',
      'CREATE TABLE IF NOT EXISTS assessment_goals (slot TEXT NOT NULL, at INTEGER NOT NULL, position INTEGER NOT NULL, goal TEXT NOT NULL, PRIMARY KEY (slot, at, position))',
      'CREATE TABLE IF NOT EXISTS scores (slot TEXT PRIMARY KEY, size INTEGER, pitch INTEGER, melody INTEGER, artic INTEGER, comfort INTEGER, pitch_measured INTEGER, f0 INTEGER)',
      'CREATE TABLE IF NOT EXISTS snapshots (slot TEXT PRIMARY KEY, updated_at INTEGER NOT NULL)',
    ].join(';'),
  );
}

/**
 * 取当前数据库连接。测试 fixture 每个用例会换 VT_DATA_ROOT，文件路径变了就换连接，
 * 所以按 file 比较而不是只建一次。
 */
export function getDb(file: string): AppDb {
  if (current?.file === file) return current.db;
  if (current) closeDb();
  const raw = new Database(file);
  try {
    // 用默认的回滚日志模式：主进程内写入本就串行，也不留常驻的 -wal/-shm 旁文件
    createTables(raw);
  } catch (e) {
    // 打不开或不是 SQLite 文件时别把半开的句柄留在缓存里
    try {
      raw.close();
    } catch {
      // 关闭失败不覆盖原始错误
    }
    throw e;
  }
  const db: AppDb = drizzle(raw, {
    schema: {
      metaTable,
      profileTable,
      profileDaysTable,
      profileGoalsTable,
      planTable,
      planTrainingDaysTable,
      planWeeksTable,
      planDaysTable,
      planDayItemsTable,
      checkinsTable,
      checkinDoneTable,
      assessmentsTable,
      assessmentGoalsTable,
      scoresTable,
      snapshotsTable,
    },
  });
  current = { file, raw, db };
  return db;
}

export function closeDb(): void {
  if (!current) return;
  const { raw } = current;
  current = null;
  try {
    raw.close();
  } catch {
    // 关闭失败（已关闭/半开）不影响后续：连接引用已经丢掉
  }
}
