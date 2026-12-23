import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { promises as fsp } from 'node:fs';
import { afterEach, describe, expect } from 'vitest';
import {
  assessmentGoalsTable,
  assessmentsTable,
  checkinDoneTable,
  checkinsTable,
  closeDb,
  getDb,
  metaTable,
  planDayItemsTable,
  planDaysTable,
  planHistoryDaysTable,
  planHistoryItemsTable,
  planHistoryMissedTable,
  planHistoryPracticedTable,
  planHistoryTable,
  planHistoryWeeksTable,
  planMissedTable,
  planPracticedTable,
  planTable,
  planWeeksTable,
  profileGoalsTable,
  profileTable,
  scoresTable,
  snapshotsTable,
} from '../../src/main/db';
import { mimeOf, paths, readState, writeState } from '../../src/main/storage';
import { test as it } from './main-fixture';

const EXPECTED_TABLES = [
  'app_meta',
  'assessment_goals',
  'assessments',
  'checkin_done',
  'checkins',
  'course_recordings',
  'plan',
  'plan_day_items',
  'plan_days',
  'plan_history',
  'plan_history_days',
  'plan_history_items',
  'plan_history_missed',
  'plan_history_practiced',
  'plan_history_weeks',
  'plan_missed',
  'plan_practiced',
  'plan_weeks',
  'profile',
  'profile_goals',
  'recording_ai',
  'scores',
  'snapshots',
];

afterEach(() => {
  closeDb();
});

const SCORES = { size: 50, pitch: 60, melody: 50, artic: 50, comfort: 60 };

function samplePlan(round: number, prefix: string) {
  return {
    round,
    generatedAt: 100 + round,
    minutes: 20,
    restDays: 2,
    startDate: '2026-01-05',
    scores: SCORES,
    weeks: [
      {
        week: 1,
        days: [1, 2].map((dayIndex) => ({
          date: '2026-01-0' + (dayIndex + 4),
          dayIndex,
          items: [
            { id: prefix + '-' + dayIndex + '-a', min: 5 },
            { id: prefix + '-' + dayIndex + '-b', min: 10 },
          ],
          locked: dayIndex === 1,
        })),
      },
      // 没有训练日的周也要落行，读回时原样保留
      { week: 2, days: [] },
      {
        week: 3,
        days: [
          {
            date: '2026-01-19',
            dayIndex: 3,
            items: [{ id: prefix + '-3-a', min: 5 }],
          },
        ],
      },
    ],
    missed: ['2026-01-03', '2026-01-04'],
    practiced: ['2026-01-0' + round, '2026-01-0' + (round + 1)],
    finishedAt: 300 + round,
    replannedAt: 200 + round,
  };
}

function sampleState() {
  return {
    v: 1,
    createdAt: 42,
    profile: {
      startDate: '2026-01-05',
      restDays: 2,
      pendingRestDays: 3,
      pendingMinutes: 25,
      pendingFrom: '2026-01-12',
      minutes: 20,
      goals: ['日常对话', '工作/会议'],
    },
    plan: samplePlan(3, 'cur'),
    history: [samplePlan(1, 'old'), samplePlan(2, 'mid')],
    round: 3,
    checkins: {
      '2026-01-05': { done: ['a', 'b'], note: 'n', at: 9, round: 3 },
      '2026-01-06': { done: [], note: '' },
    },
    assessments: [
      {
        kind: 'baseline',
        at: 1000,
        date: '2026-01-05',
        round: 1,
        week: 1,
        self: SCORES,
        f0: 180,
        goals: ['日常对话'],
        note: 'first',
        recording: 'R01/W01/first.webm',
      },
      {
        kind: 'review',
        at: 2000,
        date: '2026-01-12',
        round: 2,
        dayIndex: 1,
        week: 2,
        self: {
          ...SCORES,
          size: 55,
          pitch: 65,
          melody: 55,
          artic: 55,
          comfort: 65,
        },
        f0: null,
        goals: ['日常对话', '工作/会议'],
        note: '',
        recording: 'R02/W02/second.webm',
      },
    ],
    scores: {
      size: 55,
      pitch: 65,
      melody: 55,
      artic: 55,
      comfort: 65,
      pitchMeasured: 44,
      f0: 185,
    },
  };
}

describe('规范化拆表', () => {
  it('完整 VTState 写入后拆到各表，读回逐键相等且顺序由自然键重建', async ({
    dataRoot,
  }) => {
    void dataRoot;
    const state = sampleState();
    await writeState(JSON.stringify(state));
    const back = JSON.parse((await readState()) as string);
    expect(back).toEqual(state);

    const db = getDb(paths().dbFile);
    expect(db.select().from(profileTable).all()).toHaveLength(1);
    expect(db.select().from(profileGoalsTable).all()).toHaveLength(2);
    expect(db.select().from(planTable).all()).toHaveLength(1);
    expect(db.select().from(planWeeksTable).all()).toHaveLength(3);
    expect(db.select().from(planDaysTable).all()).toHaveLength(3);
    expect(db.select().from(planDayItemsTable).all()).toHaveLength(5);
    expect(db.select().from(planMissedTable).all()).toHaveLength(2);
    expect(db.select().from(planPracticedTable).all()).toHaveLength(2);
    expect(db.select().from(planHistoryTable).all()).toHaveLength(2);
    expect(db.select().from(planHistoryWeeksTable).all()).toHaveLength(6);
    expect(db.select().from(planHistoryDaysTable).all()).toHaveLength(6);
    expect(db.select().from(planHistoryItemsTable).all()).toHaveLength(10);
    expect(db.select().from(planHistoryMissedTable).all()).toHaveLength(4);
    expect(db.select().from(planHistoryPracticedTable).all()).toHaveLength(4);
    expect(db.select().from(checkinsTable).all()).toHaveLength(2);
    expect(db.select().from(checkinDoneTable).all()).toHaveLength(2);
    expect(db.select().from(assessmentsTable).all()).toHaveLength(2);
    expect(db.select().from(assessmentGoalsTable).all()).toHaveLength(3);
    expect(db.select().from(scoresTable).all()).toHaveLength(1);
    expect(db.select().from(snapshotsTable).all()).toHaveLength(1);
  });

  it('plan/plan_days/checkins/assessments 列随新类型对齐且主键是自然键', async ({
    dataRoot,
  }) => {
    void dataRoot;
    await writeState(JSON.stringify(sampleState()));
    const db = getDb(paths().dbFile);
    const planRow = db.select().from(planTable).all()[0];
    expect(planRow?.round).toBe(3);
    expect(planRow?.restDays).toBe(2);
    expect(planRow?.finishedAt).toBe(303);
    const profileRow = db.select().from(profileTable).all()[0];
    expect(Object.keys(profileRow ?? {}).sort()).toEqual(
      [
        'slot',
        'startDate',
        'restDays',
        'pendingRestDays',
        'pendingMinutes',
        'pendingFrom',
        'minutes',
      ].sort(),
    );
    expect(profileRow?.restDays).toBe(2);
    expect(profileRow?.pendingRestDays).toBe(3);
    const dayRow = db.select().from(planDaysTable).all()[0];
    expect(Object.keys(dayRow ?? {}).sort()).toEqual(
      ['date', 'dayIndex', 'locked', 'slot'].sort(),
    );
    const weekRows = db.select().from(planWeeksTable).all();
    expect(weekRows.map((w) => w.week).sort((a, b) => a - b)).toEqual([
      1, 2, 3,
    ]);
    expect(weekRows.every((w) => w.slot === 'current')).toBe(true);
    expect(Object.keys(weekRows[0] ?? {}).sort()).toEqual(['slot', 'week']);
    const historyWeekRows = db.select().from(planHistoryWeeksTable).all();
    expect(historyWeekRows.map((w) => w.week).sort((a, b) => a - b)).toEqual([
      1, 1, 2, 2, 3, 3,
    ]);
    expect(historyWeekRows.every((w) => w.slot === 'current')).toBe(true);
    const ckRow = db.select().from(checkinsTable).all()[0];
    expect(ckRow && 'round' in ckRow).toBe(true);
    const aRow = db.select().from(assessmentsTable).all()[0];
    expect(aRow?.round).toBe(1);
    expect(aRow?.kind).toBe('baseline');
    expect(aRow?.dayIndex).toBeNull();
    expect(aRow?.week).toBe(1);
    expect(aRow && 'weekIndex' in aRow).toBe(false);
  });

  it('显式 null 与空数组可往返', async ({ dataRoot }) => {
    void dataRoot;
    const state = {
      v: 1,
      createdAt: 0,
      profile: { startDate: '', restDays: 2, minutes: 20, goals: [] },
      plan: null,
      history: [],
      round: 1,
      checkins: { '2026-01-05': { done: [], note: '' } },
      assessments: [
        {
          kind: 'baseline',
          at: 1,
          date: '',
          round: 1,
          week: 0,
          self: { size: 1, pitch: 2, melody: 3, artic: 4, comfort: 5 },
          f0: null,
          goals: [],
          note: '',
          recording: 'R01/W01/roundtrip.webm',
        },
      ],
      scores: null,
    };
    await writeState(JSON.stringify(state));
    expect(JSON.parse((await readState()) as string)).toStrictEqual(state);
  });

  it('部分对象写入时补齐默认值（含 history: [] 与 round: 1）', async ({
    dataRoot,
  }) => {
    void dataRoot;
    await writeState(JSON.stringify({ profile: { minutes: 25 } }));
    expect(JSON.parse((await readState()) as string)).toStrictEqual({
      v: 1,
      createdAt: 0,
      profile: { startDate: '', restDays: 2, minutes: 25, goals: [] },
      plan: null,
      history: [],
      round: 1,
      checkins: {},
      assessments: [],
      scores: null,
    });
  });

  it('没有自增 id：表集合固定，建表 SQL 无 AUTOINCREMENT，主键不含单列 INTEGER 主键', async ({
    dataRoot,
  }) => {
    void dataRoot;
    await writeState(JSON.stringify({ v: 1 }));
    const file = paths().dbFile;
    closeDb();
    const raw = new Database(file, { readonly: true });
    try {
      const tables = raw
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all() as { name: string; sql: string }[];
      expect(tables.map((t) => t.name)).toEqual(EXPECTED_TABLES);
      // course_recordings 的主键是四列自然复合键
      const coursePk = (
        raw.prepare('PRAGMA table_info(course_recordings)').all() as {
          name: string;
          pk: number;
        }[]
      )
        .filter((c) => c.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((c) => c.name);
      expect(coursePk).toEqual(['slot', 'round', 'date', 'item_id']);
      for (const t of tables) {
        expect(t.sql.toUpperCase()).not.toContain('AUTOINCREMENT');
        expect(t.sql).not.toContain('app_state');
        const cols = raw.prepare('PRAGMA table_info(' + t.name + ')').all() as {
          name: string;
          type: string;
          pk: number;
        }[];
        const pk = cols.filter((c) => c.pk > 0);
        expect(pk.length).toBeGreaterThanOrEqual(1);
        // 不存在「单列 INTEGER 主键」的 rowid 自增别名
        const rowidAlias =
          pk.length === 1 && pk[0] && pk[0].type.toUpperCase() === 'INTEGER';
        expect(rowidAlias).toBe(false);
        // 所有表都带 slot 列
        expect(cols.some((c) => c.name === 'slot')).toBe(true);
      }
      expect(await fsp.readdir(paths().dataDir)).toContain('voice-training.db');
    } finally {
      raw.close();
    }
  });
});

describe('readSlot 兜底', () => {
  it('plan 标记为存在但 plan 行缺失时读回 plan: null，其余照常还原', async () => {
    await writeState(JSON.stringify(sampleState()));
    const db = getDb(paths().dbFile);
    const rawMeta = new Map(
      db
        .select()
        .from(metaTable)
        .all()
        .map((r) => [r.slot + '/' + r.key, r.value]),
    );
    expect(rawMeta.get('current/plan')).toBe('1');
    // 删掉当前轮的 plan 行：标记还在、行没了 → readPlan 返回 null 而不是抛错
    db.delete(planTable).where(eq(planTable.slot, 'current')).run();
    const back = JSON.parse((await readState()) as string);
    expect(back.plan).toBeNull();
    expect(back.profile.minutes).toBe(20);
  });
});

describe('mimeOf', () => {
  it('已知扩展名映射到对应音频类型', () => {
    expect(mimeOf('R01/W01/a.webm')).toBe('audio/webm');
    expect(mimeOf('R01/W01/a.ogg')).toBe('audio/ogg');
    expect(mimeOf('R01/W01/a.wav')).toBe('audio/wav');
    expect(mimeOf('R01/W01/a.m4a')).toBe('audio/mp4');
    expect(mimeOf('R01/W01/a.mp3')).toBe('audio/mpeg');
  });

  it('大写扩展名同样识别', () => {
    expect(mimeOf('R01/W01/A.WEBM')).toBe('audio/webm');
    expect(mimeOf('R01/W01/A.Mp3')).toBe('audio/mpeg');
  });

  it('未知或缺失扩展名回落到 application/octet-stream', () => {
    expect(mimeOf('R01/W01/a.flac')).toBe('application/octet-stream');
    expect(mimeOf('R01/W01/noext')).toBe('application/octet-stream');
    expect(mimeOf('')).toBe('application/octet-stream');
    expect(mimeOf('webm/R01/W01/a')).toBe('application/octet-stream');
  });
});

describe('老库迁移：assessments 缺 kind 列时回填', () => {
  it('旧表结构打开后补上 kind，day_index=0 记为 baseline 并清空 dayIndex', () => {
    const p = paths();
    fsp.mkdir(p.dataDir, { recursive: true });
    return fsp.mkdir(p.dataDir, { recursive: true }).then(() => {
      const raw = new Database(p.dbFile);
      raw.exec(
        'CREATE TABLE assessments (slot TEXT NOT NULL, at INTEGER NOT NULL, date TEXT, round INTEGER, day_index INTEGER, week INTEGER, f0 INTEGER, note TEXT, recording TEXT, self_size INTEGER, self_pitch INTEGER, self_melody INTEGER, self_artic INTEGER, self_comfort INTEGER, self_f0 INTEGER, self_pitch_measured INTEGER, PRIMARY KEY (slot, at))',
      );
      raw.exec(
        "INSERT INTO assessments (slot, at, date, round, day_index, week, recording) VALUES ('current', 1, '2026-01-05', 1, 0, 1, 'R01/W01/a.webm'), ('current', 2, '2026-01-06', 1, 1, 1, 'R01/W01/b.webm')",
      );
      raw.close();
      const db = getDb(p.dbFile);
      const rows = db
        .select()
        .from(assessmentsTable)
        .all()
        .sort((a, b) => a.at - b.at);
      expect(rows.map((r) => [r.kind, r.dayIndex])).toEqual([
        ['baseline', null],
        ['review', 1],
      ]);
    });
  });
});
