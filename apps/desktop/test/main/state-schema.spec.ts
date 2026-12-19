import Database from 'better-sqlite3';
import { promises as fsp } from 'node:fs';
import { afterEach, describe, expect } from 'vitest';
import {
  assessmentGoalsTable,
  assessmentsTable,
  checkinDoneTable,
  checkinsTable,
  closeDb,
  getDb,
  planDayItemsTable,
  planDaysTable,
  planTable,
  planWeeksTable,
  profileDaysTable,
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
  'plan',
  'plan_day_items',
  'plan_days',
  'plan_training_days',
  'plan_weeks',
  'profile',
  'profile_goals',
  'profile_training_days',
  'scores',
  'snapshots',
];

afterEach(() => {
  closeDb();
});

function sampleState() {
  return {
    v: 1,
    createdAt: 42,
    profile: {
      startDate: '2026-01-05',
      trainingDays: [1, 2, 3, 4, 5],
      minutes: 20,
      goals: ['日常对话', '工作/会议'],
    },
    plan: {
      generatedAt: 100,
      minutes: 20,
      trainingDays: [1, 2, 3, 4, 5],
      startDate: '2026-01-05',
      scores: { size: 50, pitch: 60, melody: 50, artic: 50, comfort: 60 },
      replannedAt: 200,
      weeks: [1, 2].map((index) => ({
        index,
        phase: 'P' + index,
        goal: 'g' + index,
        why: 'w' + index,
        days: [0, 1].map((offset) => ({
          date: '2026-01-' + String(index * 2 + offset + 5).padStart(2, '0'),
          weekIndex: index,
          items: [
            { id: 'i' + index + '-' + offset + '-a', min: 5 },
            { id: 'i' + index + '-' + offset + '-b', min: 10 },
          ],
          done: offset === 0,
          replanned: false,
          replannedFromDone: true,
        })),
      })),
    },
    checkins: {
      '2026-01-05': { done: ['a', 'b'], note: 'n', at: 9 },
      '2026-01-06': { done: [], note: '' },
    },
    assessments: [
      {
        at: 1000,
        date: '2026-01-05',
        weekIndex: 1,
        self: { size: 50, pitch: 60, melody: 50, artic: 50, comfort: 60 },
        f0: 180,
        goals: ['日常对话'],
        note: 'first',
        recording: 'W01/first.webm',
      },
      {
        at: 2000,
        date: '2026-01-12',
        weekIndex: 2,
        self: { size: 55, pitch: 65, melody: 55, artic: 55, comfort: 65 },
        f0: null,
        goals: ['日常对话', '工作/会议'],
        note: '',
        recording: 'W02/second.webm',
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
    expect(db.select().from(profileDaysTable).all()).toHaveLength(5);
    expect(db.select().from(profileGoalsTable).all()).toHaveLength(2);
    expect(db.select().from(planTable).all()).toHaveLength(1);
    expect(db.select().from(planWeeksTable).all()).toHaveLength(2);
    expect(db.select().from(planDaysTable).all()).toHaveLength(4);
    expect(db.select().from(planDayItemsTable).all()).toHaveLength(8);
    expect(db.select().from(checkinsTable).all()).toHaveLength(2);
    expect(db.select().from(checkinDoneTable).all()).toHaveLength(2);
    expect(db.select().from(assessmentsTable).all()).toHaveLength(2);
    expect(db.select().from(assessmentGoalsTable).all()).toHaveLength(3);
    expect(db.select().from(scoresTable).all()).toHaveLength(1);
    expect(db.select().from(snapshotsTable).all()).toHaveLength(1);
  });

  it('显式 null 与空数组可往返', async ({ dataRoot }) => {
    void dataRoot;
    const state = {
      v: 1,
      createdAt: 0,
      profile: { startDate: '', trainingDays: [], minutes: 20, goals: [] },
      plan: null,
      checkins: { '2026-01-05': { done: [], note: '' } },
      assessments: [
        {
          at: 1,
          date: '',
          weekIndex: 0,
          self: { size: 1, pitch: 2, melody: 3, artic: 4, comfort: 5 },
          f0: null,
          goals: [],
          note: '',
          recording: 'W01/roundtrip.webm',
        },
      ],
      scores: null,
    };
    await writeState(JSON.stringify(state));
    expect(JSON.parse((await readState()) as string)).toStrictEqual(state);
  });

  it('部分对象写入时补齐默认值（v/createdAt/profile/plan/checkins/assessments/scores）', async ({
    dataRoot,
  }) => {
    void dataRoot;
    await writeState(JSON.stringify({ profile: { minutes: 25 } }));
    expect(JSON.parse((await readState()) as string)).toStrictEqual({
      v: 1,
      createdAt: 0,
      profile: { startDate: '', trainingDays: [], minutes: 25, goals: [] },
      plan: null,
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
      }
      expect(await fsp.readdir(paths().dataDir)).toContain('voice-training.db');
    } finally {
      raw.close();
    }
  });
});

describe('mimeOf', () => {
  it('已知扩展名映射到对应音频类型', () => {
    expect(mimeOf('W01/a.webm')).toBe('audio/webm');
    expect(mimeOf('W01/a.ogg')).toBe('audio/ogg');
    expect(mimeOf('W01/a.wav')).toBe('audio/wav');
    expect(mimeOf('W01/a.m4a')).toBe('audio/mp4');
    expect(mimeOf('W01/a.mp3')).toBe('audio/mpeg');
  });

  it('大写扩展名同样识别', () => {
    expect(mimeOf('W01/A.WEBM')).toBe('audio/webm');
    expect(mimeOf('W01/A.Mp3')).toBe('audio/mpeg');
  });

  it('未知或缺失扩展名回落到 application/octet-stream', () => {
    expect(mimeOf('W01/a.flac')).toBe('application/octet-stream');
    expect(mimeOf('W01/noext')).toBe('application/octet-stream');
    expect(mimeOf('')).toBe('application/octet-stream');
    expect(mimeOf('webm/W01/a')).toBe('application/octet-stream');
  });
});
