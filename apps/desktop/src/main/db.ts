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
  restDays: integer('rest_days'),
  pendingRestDays: integer('pending_rest_days'),
  pendingMinutes: integer('pending_minutes'),
  pendingFrom: text('pending_from'),
  minutes: integer('minutes'),
});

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
  round: integer('round'),
  generatedAt: integer('generated_at'),
  minutes: integer('minutes'),
  restDays: integer('rest_days'),
  startDate: text('start_date'),
  finishedAt: integer('finished_at'),
  replannedAt: integer('replanned_at'),
  scoresSize: integer('scores_size'),
  scoresPitch: integer('scores_pitch'),
  scoresMelody: integer('scores_melody'),
  scoresArtic: integer('scores_artic'),
  scoresComfort: integer('scores_comfort'),
  scoresPitchMeasured: integer('scores_pitch_measured'),
  scoresF0: integer('scores_f0'),
  pendingRecordings: text('pending_recordings'),
});

export const planDaysTable = sqliteTable(
  'plan_days',
  {
    slot: slot(),
    date: text('date').notNull(),
    dayIndex: integer('day_index'),
    locked: integer('locked'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.date] })],
);

export const planWeeksTable = sqliteTable(
  'plan_weeks',
  {
    slot: slot(),
    week: integer('week').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.week] })],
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

export const planMissedTable = sqliteTable(
  'plan_missed',
  {
    slot: slot(),
    date: text('date').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.date] })],
);

/** 实际完成当天练习的日历日（含休息日加练），用于连续练习/强制休息/休息提醒 */
export const planPracticedTable = sqliteTable(
  'plan_practiced',
  {
    slot: slot(),
    date: text('date').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.date] })],
);

/** 历史轮次：每个已走完（或失败后重置）的 Plan 按 round 存一份完整快照 */
export const planHistoryTable = sqliteTable(
  'plan_history',
  {
    slot: slot(),
    round: integer('round').notNull(),
    generatedAt: integer('generated_at'),
    minutes: integer('minutes'),
    restDays: integer('rest_days'),
    startDate: text('start_date'),
    finishedAt: integer('finished_at'),
    replannedAt: integer('replanned_at'),
    scoresSize: integer('scores_size'),
    scoresPitch: integer('scores_pitch'),
    scoresMelody: integer('scores_melody'),
    scoresArtic: integer('scores_artic'),
    scoresComfort: integer('scores_comfort'),
    scoresPitchMeasured: integer('scores_pitch_measured'),
    scoresF0: integer('scores_f0'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.round] })],
);

export const planHistoryDaysTable = sqliteTable(
  'plan_history_days',
  {
    slot: slot(),
    round: integer('round').notNull(),
    date: text('date').notNull(),
    dayIndex: integer('day_index'),
    locked: integer('locked'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.round, t.date] })],
);

export const planHistoryWeeksTable = sqliteTable(
  'plan_history_weeks',
  {
    slot: slot(),
    round: integer('round').notNull(),
    week: integer('week').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.round, t.week] })],
);

export const planHistoryItemsTable = sqliteTable(
  'plan_history_items',
  {
    slot: slot(),
    round: integer('round').notNull(),
    date: text('date').notNull(),
    position: integer('position').notNull(),
    itemId: text('item_id').notNull(),
    min: integer('min'),
  },
  (t) => [primaryKey({ columns: [t.slot, t.round, t.date, t.position] })],
);

export const planHistoryMissedTable = sqliteTable(
  'plan_history_missed',
  {
    slot: slot(),
    round: integer('round').notNull(),
    date: text('date').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.round, t.date] })],
);

export const planHistoryPracticedTable = sqliteTable(
  'plan_history_practiced',
  {
    slot: slot(),
    round: integer('round').notNull(),
    date: text('date').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.round, t.date] })],
);

export const checkinsTable = sqliteTable(
  'checkins',
  {
    slot: slot(),
    date: text('date').notNull(),
    note: text('note'),
    at: integer('at'),
    round: integer('round'),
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
    round: integer('round'),
    /** 'baseline' | 'review'：基线不对应训练日，复评绑定 dayIndex */
    kind: text('kind'),
    dayIndex: integer('day_index'),
    week: integer('week'),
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

/** 录音的本地 AI 分析结果：按 (slot='current', rel) 唯一，重分析覆盖写；不随状态备份槽位搬动 */
export const recordingAiTable = sqliteTable(
  'recording_ai',
  {
    slot: slot(),
    rel: text('rel').notNull(),
    analyzedAt: integer('analyzed_at').notNull(),
    result: text('result').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.rel] })],
);

/**
 * 课程录音：今日页完整计时后保存的录音，与 recording_ai 同为旁表。
 * slot 固定 'current'，不随状态备份槽位搬运；同一轮同一天同一练习只保留一条当前有效录音。
 */
export const courseRecordingsTable = sqliteTable(
  'course_recordings',
  {
    slot: slot(),
    round: integer('round').notNull(),
    date: text('date').notNull(),
    dayIndex: integer('day_index').notNull(),
    itemId: text('item_id').notNull(),
    rel: text('rel').notNull().unique(),
    savedAt: integer('saved_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.slot, t.round, t.date, t.itemId] })],
);

export const schema = {
  metaTable,
  profileTable,
  profileGoalsTable,
  planTable,
  planDaysTable,
  planWeeksTable,
  planDayItemsTable,
  planMissedTable,
  planPracticedTable,
  planHistoryTable,
  planHistoryDaysTable,
  planHistoryWeeksTable,
  planHistoryItemsTable,
  planHistoryMissedTable,
  planHistoryPracticedTable,
  checkinsTable,
  checkinDoneTable,
  assessmentsTable,
  assessmentGoalsTable,
  scoresTable,
  snapshotsTable,
  recordingAiTable,
  courseRecordingsTable,
};

export type AppDb = BetterSQLite3Database<typeof schema>;

let current: { file: string; raw: Database.Database; db: AppDb } | null = null;

/**
 * 开发阶段的小步迁移：老库的 assessments 还没有 kind 列时补上，
 * 并按老规则（day_index = 0 即基线）回填，避免已有数据在升级后读不出来。
 */
function ensureAssessmentKind(raw: Database.Database): void {
  const cols = raw.prepare('PRAGMA table_info(assessments)').all() as {
    name: string;
  }[];
  if (cols.some((c) => c.name === 'kind')) return;
  raw.exec('ALTER TABLE assessments ADD COLUMN kind TEXT');
  raw.exec(
    "UPDATE assessments SET kind = CASE WHEN day_index = 0 THEN 'baseline' ELSE 'review' END",
  );
  raw.exec("UPDATE assessments SET day_index = NULL WHERE kind = 'baseline'");
}

function createTables(raw: Database.Database): void {
  raw.exec(
    [
      'CREATE TABLE IF NOT EXISTS app_meta (slot TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (slot, key))',
      'CREATE TABLE IF NOT EXISTS profile (slot TEXT PRIMARY KEY, start_date TEXT, rest_days INTEGER, pending_rest_days INTEGER, pending_minutes INTEGER, pending_from TEXT, minutes INTEGER)',
      'CREATE TABLE IF NOT EXISTS profile_goals (slot TEXT NOT NULL, position INTEGER NOT NULL, goal TEXT NOT NULL, PRIMARY KEY (slot, position))',
      'CREATE TABLE IF NOT EXISTS plan (slot TEXT PRIMARY KEY, round INTEGER, generated_at INTEGER, minutes INTEGER, rest_days INTEGER, start_date TEXT, finished_at INTEGER, replanned_at INTEGER, scores_size INTEGER, scores_pitch INTEGER, scores_melody INTEGER, scores_artic INTEGER, scores_comfort INTEGER, scores_pitch_measured INTEGER, scores_f0 INTEGER, pending_recordings TEXT)',
      'CREATE TABLE IF NOT EXISTS plan_days (slot TEXT NOT NULL, date TEXT NOT NULL, day_index INTEGER, locked INTEGER, PRIMARY KEY (slot, date))',
      'CREATE TABLE IF NOT EXISTS plan_weeks (slot TEXT NOT NULL, week INTEGER NOT NULL, PRIMARY KEY (slot, week))',
      'CREATE TABLE IF NOT EXISTS plan_day_items (slot TEXT NOT NULL, date TEXT NOT NULL, position INTEGER NOT NULL, item_id TEXT NOT NULL, min INTEGER, PRIMARY KEY (slot, date, position))',
      'CREATE TABLE IF NOT EXISTS plan_missed (slot TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (slot, date))',
      'CREATE TABLE IF NOT EXISTS plan_practiced (slot TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (slot, date))',
      'CREATE TABLE IF NOT EXISTS plan_history (slot TEXT NOT NULL, round INTEGER NOT NULL, generated_at INTEGER, minutes INTEGER, rest_days INTEGER, start_date TEXT, finished_at INTEGER, replanned_at INTEGER, scores_size INTEGER, scores_pitch INTEGER, scores_melody INTEGER, scores_artic INTEGER, scores_comfort INTEGER, scores_pitch_measured INTEGER, scores_f0 INTEGER, PRIMARY KEY (slot, round))',
      'CREATE TABLE IF NOT EXISTS plan_history_days (slot TEXT NOT NULL, round INTEGER NOT NULL, date TEXT NOT NULL, day_index INTEGER, locked INTEGER, PRIMARY KEY (slot, round, date))',
      'CREATE TABLE IF NOT EXISTS plan_history_weeks (slot TEXT NOT NULL, round INTEGER NOT NULL, week INTEGER NOT NULL, PRIMARY KEY (slot, round, week))',
      'CREATE TABLE IF NOT EXISTS plan_history_items (slot TEXT NOT NULL, round INTEGER NOT NULL, date TEXT NOT NULL, position INTEGER NOT NULL, item_id TEXT NOT NULL, min INTEGER, PRIMARY KEY (slot, round, date, position))',
      'CREATE TABLE IF NOT EXISTS plan_history_missed (slot TEXT NOT NULL, round INTEGER NOT NULL, date TEXT NOT NULL, PRIMARY KEY (slot, round, date))',
      'CREATE TABLE IF NOT EXISTS plan_history_practiced (slot TEXT NOT NULL, round INTEGER NOT NULL, date TEXT NOT NULL, PRIMARY KEY (slot, round, date))',
      'CREATE TABLE IF NOT EXISTS checkins (slot TEXT NOT NULL, date TEXT NOT NULL, note TEXT, at INTEGER, round INTEGER, PRIMARY KEY (slot, date))',
      'CREATE TABLE IF NOT EXISTS checkin_done (slot TEXT NOT NULL, date TEXT NOT NULL, position INTEGER NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (slot, date, position))',
      'CREATE TABLE IF NOT EXISTS assessments (slot TEXT NOT NULL, at INTEGER NOT NULL, date TEXT, round INTEGER, kind TEXT, day_index INTEGER, week INTEGER, f0 INTEGER, note TEXT, recording TEXT, self_size INTEGER, self_pitch INTEGER, self_melody INTEGER, self_artic INTEGER, self_comfort INTEGER, self_f0 INTEGER, self_pitch_measured INTEGER, PRIMARY KEY (slot, at))',
      'CREATE TABLE IF NOT EXISTS assessment_goals (slot TEXT NOT NULL, at INTEGER NOT NULL, position INTEGER NOT NULL, goal TEXT NOT NULL, PRIMARY KEY (slot, at, position))',
      'CREATE TABLE IF NOT EXISTS scores (slot TEXT PRIMARY KEY, size INTEGER, pitch INTEGER, melody INTEGER, artic INTEGER, comfort INTEGER, pitch_measured INTEGER, f0 INTEGER)',
      'CREATE TABLE IF NOT EXISTS snapshots (slot TEXT PRIMARY KEY, updated_at INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS recording_ai (slot TEXT NOT NULL, rel TEXT NOT NULL, analyzed_at INTEGER NOT NULL, result TEXT NOT NULL, PRIMARY KEY (slot, rel))',
      'CREATE TABLE IF NOT EXISTS course_recordings (slot TEXT NOT NULL, round INTEGER NOT NULL, date TEXT NOT NULL, day_index INTEGER NOT NULL, item_id TEXT NOT NULL, rel TEXT NOT NULL UNIQUE, saved_at INTEGER NOT NULL, PRIMARY KEY (slot, round, date, item_id))',
    ].join(';'),
  );
  ensureAssessmentKind(raw);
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
  const db: AppDb = drizzle(raw, { schema });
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
