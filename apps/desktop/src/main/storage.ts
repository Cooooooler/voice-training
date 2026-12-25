import { calendarWeek } from '@vt/core/curriculum';
import type {
  Assessment,
  Checkin,
  CourseRecordingItem,
  FemininityAnalysisResult,
  Plan,
  PlanDay,
  PlanWeek,
  Profile,
  RecordingAiAnalysis,
  RecordingItem,
  Scores,
  VTState,
} from '@vt/shared';
import { and, eq } from 'drizzle-orm';
import { app } from 'electron';
import type { Dirent } from 'node:fs';
import { existsSync, promises as fsp } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import {
  assessmentGoalsTable,
  assessmentsTable,
  checkinDoneTable,
  checkinsTable,
  closeDb,
  courseRecordingsTable,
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
  recordingAiTable,
  scoresTable,
  snapshotsTable,
  type AppDb,
  type Slot,
} from './db';

export interface StoragePaths {
  root: string;
  dataDir: string;
  recDir: string;
  dbFile: string;
}

export function dataRoot(): string {
  // 判空与使用必须是同一个值：只用 trim() 判空、却把原值交给 resolve，
  // 会让带前导空格的值在 win32 上被当成相对路径拼到 cwd 上，数据写到意想不到的地方。
  const override = process.env.VT_DATA_ROOT?.trim();
  // 用户数据根：应用目录在打包后位于只读的 app.asar 内，开发时又是仓库根（会被 git 忽略清单跳过），
  // 都不是数据的正确落点。VT_DATA_ROOT 仍是最高优先（单测与临时目录用）。
  return override ? resolve(override) : app.getPath('userData');
}

export function paths(): StoragePaths {
  const root = dataRoot();
  const dataDir = join(root, 'data');
  const recDir = join(root, 'recordings');
  return {
    root,
    dataDir,
    recDir,
    dbFile: join(dataDir, 'voice-training.db'),
  };
}

export async function ensureDirs(): Promise<void> {
  const p = paths();
  await fsp.mkdir(p.dataDir, { recursive: true });
  await fsp.mkdir(p.recDir, { recursive: true });
}

/** 开发阶段不做旧格式兼容：保留入口供启动流程调用，直接什么也不迁 */
export function migrateLegacyData(): Promise<{
  migrated: boolean;
  copied: number;
}> {
  return Promise.resolve({ migrated: false, copied: 0 });
}

function safeName(name: string): string {
  return (
    String(name)
      // 控制字符是故意要剥掉的目标，不是误写
      // eslint-disable-next-line no-control-regex
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\.\.+/g, '_')
      .trim()
      .slice(0, 120) || 'recording'
  );
}

const DEFAULT_PROFILE: Profile = {
  startDate: '',
  restDays: 2,
  minutes: 20,
  goals: [],
};

/** 补齐缺省字段：渲染端总是保存完整 VTState，这里也容忍部分对象（v/profile 等缺失时给默认值） */
function withDefaults(raw: Partial<VTState>): VTState {
  return {
    v: raw.v ?? 1,
    createdAt: raw.createdAt ?? 0,
    profile: { ...DEFAULT_PROFILE, ...raw.profile },
    plan: raw.plan ?? null,
    history: raw.history ?? [],
    round: raw.round ?? 1,
    checkins: raw.checkins ?? {},
    assessments: raw.assessments ?? [],
    scores: raw.scores ?? null,
  };
}

function deleteSlot(db: AppDb, slot: Slot): void {
  db.delete(metaTable).where(eq(metaTable.slot, slot)).run();
  db.delete(profileTable).where(eq(profileTable.slot, slot)).run();
  db.delete(profileGoalsTable).where(eq(profileGoalsTable.slot, slot)).run();
  db.delete(planTable).where(eq(planTable.slot, slot)).run();
  db.delete(planWeeksTable).where(eq(planWeeksTable.slot, slot)).run();
  db.delete(planDaysTable).where(eq(planDaysTable.slot, slot)).run();
  db.delete(planDayItemsTable).where(eq(planDayItemsTable.slot, slot)).run();
  db.delete(planMissedTable).where(eq(planMissedTable.slot, slot)).run();
  db.delete(planPracticedTable).where(eq(planPracticedTable.slot, slot)).run();
  db.delete(planHistoryTable).where(eq(planHistoryTable.slot, slot)).run();
  db.delete(planHistoryWeeksTable)
    .where(eq(planHistoryWeeksTable.slot, slot))
    .run();
  db.delete(planHistoryDaysTable)
    .where(eq(planHistoryDaysTable.slot, slot))
    .run();
  db.delete(planHistoryItemsTable)
    .where(eq(planHistoryItemsTable.slot, slot))
    .run();
  db.delete(planHistoryMissedTable)
    .where(eq(planHistoryMissedTable.slot, slot))
    .run();
  db.delete(planHistoryPracticedTable)
    .where(eq(planHistoryPracticedTable.slot, slot))
    .run();
  db.delete(checkinsTable).where(eq(checkinsTable.slot, slot)).run();
  db.delete(checkinDoneTable).where(eq(checkinDoneTable.slot, slot)).run();
  db.delete(assessmentsTable).where(eq(assessmentsTable.slot, slot)).run();
  db.delete(assessmentGoalsTable)
    .where(eq(assessmentGoalsTable.slot, slot))
    .run();
  db.delete(scoresTable).where(eq(scoresTable.slot, slot)).run();
  db.delete(snapshotsTable).where(eq(snapshotsTable.slot, slot)).run();
}

function metaSet(db: AppDb, slot: Slot, key: string, value: string): void {
  db.insert(metaTable)
    .values({ slot, key, value })
    .onConflictDoUpdate({
      target: [metaTable.slot, metaTable.key],
      set: { value },
    })
    .run();
}

function writeProfileSlot(db: AppDb, slot: Slot, profile: Profile): void {
  db.insert(profileTable)
    .values({
      slot,
      startDate: profile.startDate,
      restDays: profile.restDays,
      pendingRestDays: profile.pendingRestDays ?? null,
      pendingMinutes: profile.pendingMinutes ?? null,
      pendingFrom: profile.pendingFrom ?? null,
      minutes: profile.minutes,
    })
    .run();
  profile.goals.forEach((goal, position) => {
    db.insert(profileGoalsTable).values({ slot, position, goal }).run();
  });
}

function writePlanDaySlot(db: AppDb, slot: Slot, d: PlanDay): void {
  db.insert(planDaysTable)
    .values({
      slot,
      date: d.date,
      dayIndex: d.dayIndex,
      locked: d.locked === undefined ? null : Number(d.locked),
    })
    .run();
  d.items.forEach((it, position) => {
    db.insert(planDayItemsTable)
      .values({
        slot,
        date: d.date,
        position,
        itemId: it.id,
        min: it.min,
      })
      .run();
  });
}

function writePlanSlot(db: AppDb, slot: Slot, plan: Plan): void {
  const sc = plan.scores;
  db.insert(planTable)
    .values({
      slot,
      round: plan.round,
      generatedAt: plan.generatedAt,
      minutes: plan.minutes,
      restDays: plan.restDays,
      startDate: plan.startDate,
      finishedAt: plan.finishedAt ?? null,
      replannedAt: plan.replannedAt,
      scoresSize: sc.size,
      scoresPitch: sc.pitch,
      scoresMelody: sc.melody,
      scoresArtic: sc.artic,
      scoresComfort: sc.comfort,
      scoresPitchMeasured: sc.pitchMeasured ?? null,
      scoresF0: sc.f0 ?? null,
      pendingRecordings: plan.pendingRecordings?.length
        ? JSON.stringify(plan.pendingRecordings)
        : null,
    })
    .run();
  for (const w of plan.weeks) {
    db.insert(planWeeksTable).values({ slot, week: w.week }).run();
    for (const d of w.days) writePlanDaySlot(db, slot, d);
  }
  for (const date of plan.missed) {
    db.insert(planMissedTable).values({ slot, date }).run();
  }
  for (const date of plan.practiced) {
    db.insert(planPracticedTable).values({ slot, date }).run();
  }
}

/** 历史轮次按 round 作用域整份存一份快照（表结构与当前轮平行） */
function writeHistoryPlanSlot(db: AppDb, slot: Slot, plan: Plan): void {
  const sc = plan.scores;
  const round = plan.round;
  db.insert(planHistoryTable)
    .values({
      slot,
      round,
      generatedAt: plan.generatedAt,
      minutes: plan.minutes,
      restDays: plan.restDays,
      startDate: plan.startDate,
      finishedAt: plan.finishedAt ?? null,
      replannedAt: plan.replannedAt,
      scoresSize: sc.size,
      scoresPitch: sc.pitch,
      scoresMelody: sc.melody,
      scoresArtic: sc.artic,
      scoresComfort: sc.comfort,
      scoresPitchMeasured: sc.pitchMeasured ?? null,
      scoresF0: sc.f0 ?? null,
    })
    .run();
  for (const w of plan.weeks) {
    db.insert(planHistoryWeeksTable)
      .values({ slot, round, week: w.week })
      .run();
    for (const d of w.days) {
      db.insert(planHistoryDaysTable)
        .values({
          slot,
          round,
          date: d.date,
          dayIndex: d.dayIndex,
          locked: d.locked === undefined ? null : Number(d.locked),
        })
        .run();
      d.items.forEach((it, position) => {
        db.insert(planHistoryItemsTable)
          .values({
            slot,
            round,
            date: d.date,
            position,
            itemId: it.id,
            min: it.min,
          })
          .run();
      });
    }
  }
  for (const date of plan.missed) {
    db.insert(planHistoryMissedTable).values({ slot, round, date }).run();
  }
  for (const date of plan.practiced) {
    db.insert(planHistoryPracticedTable).values({ slot, round, date }).run();
  }
}

function writeCheckinsSlot(
  db: AppDb,
  slot: Slot,
  checkins: Record<string, Checkin>,
): void {
  for (const [date, ck] of Object.entries(checkins)) {
    db.insert(checkinsTable)
      .values({
        slot,
        date,
        note: ck.note,
        at: ck.at ?? null,
        round: ck.round ?? null,
      })
      .run();
    ck.done.forEach((itemId, position) => {
      db.insert(checkinDoneTable)
        .values({ slot, date, position, itemId })
        .run();
    });
  }
}

function writeAssessmentsSlot(
  db: AppDb,
  slot: Slot,
  assessments: Assessment[],
): void {
  for (const a of assessments) {
    db.insert(assessmentsTable)
      .values({
        slot,
        at: a.at,
        date: a.date,
        round: a.round,
        kind: a.kind,
        dayIndex: a.kind === 'review' ? a.dayIndex : null,
        week: a.week,
        f0: a.f0,
        note: a.note,
        recording: a.recording,
        selfSize: a.self.size,
        selfPitch: a.self.pitch,
        selfMelody: a.self.melody,
        selfArtic: a.self.artic,
        selfComfort: a.self.comfort,
        selfF0: a.self.f0 ?? null,
        selfPitchMeasured: a.self.pitchMeasured ?? null,
      })
      .run();
    a.goals.forEach((goal, position) => {
      db.insert(assessmentGoalsTable)
        .values({ slot, at: a.at, position, goal })
        .run();
    });
  }
}

function writeScoresSlot(db: AppDb, slot: Slot, scores: Scores | null): void {
  metaSet(db, slot, 'has.scores', scores === null ? 'null' : '1');
  if (!scores) return;
  db.insert(scoresTable)
    .values({
      slot,
      size: scores.size,
      pitch: scores.pitch,
      melody: scores.melody,
      artic: scores.artic,
      comfort: scores.comfort,
      pitchMeasured: scores.pitchMeasured,
      f0: scores.f0,
    })
    .run();
}

/** 把一个 VTState 按表写进指定槽位（调用方负责事务与先清旧行） */
function writeSlot(db: AppDb, slot: Slot, state: VTState): void {
  metaSet(db, slot, 'v', String(state.v));
  metaSet(db, slot, 'createdAt', String(state.createdAt));

  writeProfileSlot(db, slot, state.profile);

  metaSet(db, slot, 'plan', state.plan === null ? 'null' : '1');
  if (state.plan) writePlanSlot(db, slot, state.plan);

  metaSet(db, slot, 'has.history', state.history.length ? '1' : 'null');
  for (const h of state.history) writeHistoryPlanSlot(db, slot, h);

  metaSet(db, slot, 'round', String(state.round));

  writeCheckinsSlot(db, slot, state.checkins);
  writeAssessmentsSlot(db, slot, state.assessments);
  writeScoresSlot(db, slot, state.scores);
}

function scoreFromRow(row: Record<string, number | null>): Scores {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v !== null) out[k] = v;
  }
  return out as unknown as Scores;
}

function rowToScores(row: {
  size: number | null;
  pitch: number | null;
  melody: number | null;
  artic: number | null;
  comfort: number | null;
  pitchMeasured: number | null;
  f0: number | null;
}): Scores {
  return scoreFromRow({
    size: row.size,
    pitch: row.pitch,
    melody: row.melody,
    artic: row.artic,
    comfort: row.comfort,
    pitchMeasured: row.pitchMeasured,
    f0: row.f0,
  });
}

type PlanDayRow = {
  date: string;
  dayIndex: number | null;
  locked: number | null;
};
type PlanItemRow = {
  date: string;
  position: number;
  itemId: string;
  min: number | null;
};

/** 把 plan_days / plan_day_items 行还原成按日期升序的 PlanDay[]（当前轮与历史轮共用） */
function buildPlanDays(days: PlanDayRow[], items: PlanItemRow[]): PlanDay[] {
  return [...days]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => {
      const day: PlanDay = {
        date: d.date,
        dayIndex: d.dayIndex!,
        items: items
          .filter((it) => it.date === d.date)
          .sort((a, b) => a.position - b.position)
          .map((it) => ({ id: it.itemId, min: it.min! })),
      };
      if (d.locked !== null) day.locked = d.locked === 1;
      return day;
    });
}

/**
 * 把 plan_weeks / plan_days 行还原成 PlanWeek[]：以表里记录的周号为准建周（含没有训练日的空周），
 * 再把训练日按 calendarWeek(startDate, date) 归入所属周；表里缺该周时补建。
 */
function buildPlanWeeks(
  startDate: string,
  weekRows: { week: number }[],
  days: PlanDay[],
): PlanWeek[] {
  const byWeek = new Map<number, PlanWeek>();
  for (const r of weekRows) {
    byWeek.set(r.week, { week: r.week, days: [] });
  }
  for (const d of days) {
    const week = calendarWeek(startDate, d.date);
    let entry = byWeek.get(week);
    if (!entry) {
      entry = { week, days: [] };
      byWeek.set(week, entry);
    }
    entry.days.push(d);
  }
  return [...byWeek.values()]
    .sort((a, b) => a.week - b.week)
    .map((w) => ({
      week: w.week,
      days: [...w.days].sort((a, b) => a.date.localeCompare(b.date)),
    }));
}

/** 读 profile 及其 goals（含待生效设置） */
function readProfile(db: AppDb, slot: Slot): Profile {
  const profileRow = db
    .select()
    .from(profileTable)
    .where(eq(profileTable.slot, slot))
    .get()!;
  const profile: Profile = {
    startDate: profileRow.startDate!,
    restDays: profileRow.restDays!,
    minutes: profileRow.minutes!,
    goals: db
      .select()
      .from(profileGoalsTable)
      .where(eq(profileGoalsTable.slot, slot))
      .all()
      .sort((a, b) => a.position - b.position)
      .map((r) => r.goal),
  };
  if (profileRow.pendingRestDays !== null) {
    profile.pendingRestDays = profileRow.pendingRestDays;
  }
  if (profileRow.pendingMinutes !== null) {
    profile.pendingMinutes = profileRow.pendingMinutes;
  }
  if (profileRow.pendingFrom !== null)
    profile.pendingFrom = profileRow.pendingFrom;

  return profile;
}

/** 读当前轮的 plan（含 weeks/days/items 与账本）；该槽位没有 plan 行时返回 null */
function readPlan(db: AppDb, slot: Slot): Plan | null {
  const row = db.select().from(planTable).where(eq(planTable.slot, slot)).get();
  if (!row) return null;
  const plan: Plan = {
    round: row.round!,
    generatedAt: row.generatedAt!,
    minutes: row.minutes!,
    restDays: row.restDays!,
    startDate: row.startDate!,
    scores: rowToScores({
      size: row.scoresSize,
      pitch: row.scoresPitch,
      melody: row.scoresMelody,
      artic: row.scoresArtic,
      comfort: row.scoresComfort,
      pitchMeasured: row.scoresPitchMeasured,
      f0: row.scoresF0,
    }),
    weeks: buildPlanWeeks(
      row.startDate!,
      db
        .select()
        .from(planWeeksTable)
        .where(eq(planWeeksTable.slot, slot))
        .all(),
      buildPlanDays(
        db
          .select()
          .from(planDaysTable)
          .where(eq(planDaysTable.slot, slot))
          .all(),
        db
          .select()
          .from(planDayItemsTable)
          .where(eq(planDayItemsTable.slot, slot))
          .all(),
      ),
    ),
    missed: db
      .select()
      .from(planMissedTable)
      .where(eq(planMissedTable.slot, slot))
      .all()
      .map((r) => r.date)
      .sort((a, b) => a.localeCompare(b)),
    practiced: db
      .select()
      .from(planPracticedTable)
      .where(eq(planPracticedTable.slot, slot))
      .all()
      .map((r) => r.date)
      .sort((a, b) => a.localeCompare(b)),
  };
  applyPlanOptionals(plan, row);
  return plan;
}

/** 把 plan 行的可空列挂回 Plan（finishedAt / replannedAt / 账本） */
function applyPlanOptionals(
  plan: Plan,
  row: {
    finishedAt: number | null;
    replannedAt: number | null;
    pendingRecordings: string | null;
  },
): void {
  if (row.finishedAt !== null) plan.finishedAt = row.finishedAt;
  if (row.replannedAt !== null) plan.replannedAt = row.replannedAt;
  if (!row.pendingRecordings) return;
  try {
    const parsed: unknown = JSON.parse(row.pendingRecordings);
    if (Array.isArray(parsed)) {
      plan.pendingRecordings = parsed.filter(
        (r): r is string => typeof r === 'string',
      );
    }
  } catch {
    // 坏账本按没有处理
  }
}

/** 读历史轮次的 Plan[]（按 round 升序） */
function readHistory(db: AppDb, slot: Slot): Plan[] {
  const historyRows = db
    .select()
    .from(planHistoryTable)
    .where(eq(planHistoryTable.slot, slot))
    .all()
    .sort((a, b) => a.round - b.round);
  const historyDays = db
    .select()
    .from(planHistoryDaysTable)
    .where(eq(planHistoryDaysTable.slot, slot))
    .all();
  const historyWeeks = db
    .select()
    .from(planHistoryWeeksTable)
    .where(eq(planHistoryWeeksTable.slot, slot))
    .all();
  const historyItems = db
    .select()
    .from(planHistoryItemsTable)
    .where(eq(planHistoryItemsTable.slot, slot))
    .all();
  const historyMissed = db
    .select()
    .from(planHistoryMissedTable)
    .where(eq(planHistoryMissedTable.slot, slot))
    .all();
  const historyPracticed = db
    .select()
    .from(planHistoryPracticedTable)
    .where(eq(planHistoryPracticedTable.slot, slot))
    .all();
  const history: Plan[] = historyRows.map((h) => {
    const entry: Plan = {
      round: h.round,
      generatedAt: h.generatedAt!,
      minutes: h.minutes!,
      restDays: h.restDays!,
      startDate: h.startDate!,
      scores: rowToScores({
        size: h.scoresSize,
        pitch: h.scoresPitch,
        melody: h.scoresMelody,
        artic: h.scoresArtic,
        comfort: h.scoresComfort,
        pitchMeasured: h.scoresPitchMeasured,
        f0: h.scoresF0,
      }),
      weeks: buildPlanWeeks(
        h.startDate!,
        historyWeeks.filter((w) => w.round === h.round),
        buildPlanDays(
          historyDays.filter((d) => d.round === h.round),
          historyItems.filter((it) => it.round === h.round),
        ),
      ),
      missed: historyMissed
        .filter((m) => m.round === h.round)
        .map((m) => m.date)
        .sort((a, b) => a.localeCompare(b)),
      practiced: historyPracticed
        .filter((p) => p.round === h.round)
        .map((p) => p.date)
        .sort((a, b) => a.localeCompare(b)),
    };
    if (h.finishedAt !== null) entry.finishedAt = h.finishedAt;
    if (h.replannedAt !== null) entry.replannedAt = h.replannedAt;
    return entry;
  });

  return history;
}

/** 读全部打卡记录（含勾选明细） */
function readCheckins(db: AppDb, slot: Slot): Record<string, Checkin> {
  const checkRows = db
    .select()
    .from(checkinsTable)
    .where(eq(checkinsTable.slot, slot))
    .all();
  const doneRows = db
    .select()
    .from(checkinDoneTable)
    .where(eq(checkinDoneTable.slot, slot))
    .all();
  const checkins: Record<string, Checkin> = {};
  for (const r of checkRows) {
    const ck: Checkin = {
      done: doneRows
        .filter((d) => d.date === r.date)
        .sort((a, b) => a.position - b.position)
        .map((d) => d.itemId),
      note: r.note!,
    };
    if (r.at !== null) ck.at = r.at;
    if (r.round !== null) ck.round = r.round;
    checkins[r.date] = ck;
  }

  return checkins;
}

/** 读评估记录：按 kind 还原 baseline / review 两种形状（缺 kind 的脏数据兜底为 review） */
function readAssessments(db: AppDb, slot: Slot): Assessment[] {
  const aRows = db
    .select()
    .from(assessmentsTable)
    .where(eq(assessmentsTable.slot, slot))
    .all()
    .sort((a, b) => a.at - b.at);
  const goalRows = db
    .select()
    .from(assessmentGoalsTable)
    .where(eq(assessmentGoalsTable.slot, slot))
    .all();
  const assessments: Assessment[] = aRows.map((row) => {
    const base = {
      at: row.at,
      date: row.date!,
      round: row.round!,
      week: row.week!,
      self: rowToScores({
        size: row.selfSize,
        pitch: row.selfPitch,
        melody: row.selfMelody,
        artic: row.selfArtic,
        comfort: row.selfComfort,
        pitchMeasured: row.selfPitchMeasured,
        f0: row.selfF0,
      }),
      f0: row.f0,
      recording: row.recording,
      goals: goalRows
        .filter((g) => g.at === row.at)
        .sort((x, y) => x.position - y.position)
        .map((g) => g.goal),
      note: row.note!,
    };
    // 老库在 ensureAssessmentKind 里已经回填过 kind；这里只兜底缺失的脏数据
    if (row.kind === 'baseline') return { ...base, kind: 'baseline' };
    return { ...base, kind: 'review', dayIndex: row.dayIndex ?? 0 };
  });

  return assessments;
}

/** 读当前分数；没有时为 null */
function readScores(db: AppDb, slot: Slot, has: boolean): Scores | null {
  if (!has) return null;
  const row = db
    .select()
    .from(scoresTable)
    .where(eq(scoresTable.slot, slot))
    .get()!;
  const { slot: _slot, ...rest } = row;
  return scoreFromRow(rest);
}

/** 从指定槽位的各表重组出一个完整 VTState；该槽位没有任何行时返回 null */
function readSlot(db: AppDb, slot: Slot): VTState | null {
  const meta = new Map(
    db
      .select()
      .from(metaTable)
      .where(eq(metaTable.slot, slot))
      .all()
      .map((r) => [r.key, r.value] as const),
  );
  if (!meta.size) return null;
  return {
    v: Number(meta.get('v')),
    createdAt: Number(meta.get('createdAt')),
    profile: readProfile(db, slot),
    plan: meta.get('plan') === '1' ? readPlan(db, slot) : null,
    history: readHistory(db, slot),
    round: Number(meta.get('round')),
    checkins: readCheckins(db, slot),
    assessments: readAssessments(db, slot),
    scores: readScores(db, slot, meta.get('has.scores') === '1'),
  };
}

export function readState(): Promise<string | null> {
  try {
    const p = paths();
    if (!existsSync(p.dbFile)) return Promise.resolve(null);
    const state = readSlot(getDb(p.dbFile), 'current');
    return Promise.resolve(state === null ? null : JSON.stringify(state));
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }
}

let saveQueue: Promise<unknown> = Promise.resolve();

/** 串行化保存：并发写入会互相覆盖，备份槽位也会错乱 */
export function writeState(text: string): Promise<{ savedAt: number }> {
  const run = async (): Promise<{ savedAt: number }> => {
    const p = paths();
    // 落盘前先拒绝非法载荷：语法非法要抛，语法合法但不是对象同样要抛
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid state payload');
    }
    await fsp.mkdir(p.dataDir, { recursive: true });
    const now = Date.now();
    const db = getDb(p.dbFile);
    // 主状态与上一次写入的备份放进同一个事务：current → backup 的整份拷贝后再写新 current
    db.transaction((tx) => {
      const prev = readSlot(tx as unknown as AppDb, 'current');
      deleteSlot(tx as unknown as AppDb, 'backup');
      if (prev !== null) {
        writeSlot(tx as unknown as AppDb, 'backup', prev);
        const prevAt = tx
          .select()
          .from(snapshotsTable)
          .where(eq(snapshotsTable.slot, 'current'))
          .get()!.updatedAt;
        tx.insert(snapshotsTable)
          .values({ slot: 'backup', updatedAt: prevAt })
          .onConflictDoUpdate({
            target: snapshotsTable.slot,
            set: { updatedAt: prevAt },
          })
          .run();
      } else {
        tx.delete(snapshotsTable)
          .where(eq(snapshotsTable.slot, 'backup'))
          .run();
      }
      deleteSlot(tx as unknown as AppDb, 'current');
      writeSlot(
        tx as unknown as AppDb,
        'current',
        withDefaults(parsed as Partial<VTState>),
      );
      tx.insert(snapshotsTable)
        .values({ slot: 'current', updatedAt: now })
        .onConflictDoUpdate({
          target: snapshotsTable.slot,
          set: { updatedAt: now },
        })
        .run();
    });
    return { savedAt: now };
  };
  const next = saveQueue.then(run, run);
  saveQueue = next.catch(() => undefined);
  return next;
}

/**
 * 清空全部训练数据：挂在 saveQueue 之后串行执行，避免与进行中的写盘竞争
 * （否则一次延迟落盘可能在删除之后把旧 state 又写回来）。
 */
export async function resetAllData(): Promise<void> {
  const run = async (): Promise<void> => {
    const p = paths();
    // Windows 上打开着的数据库文件删不掉：先释放缓存连接再删库与附属文件
    closeDb();
    await fsp.rm(p.dbFile, { force: true });
    await fsp.rm(p.dbFile + '-wal', { force: true });
    await fsp.rm(p.dbFile + '-shm', { force: true });
    await fsp.rm(p.dbFile + '-journal', { force: true });
    await fsp.rm(p.recDir, { recursive: true, force: true });
    await fsp.mkdir(p.dataDir, { recursive: true });
    await fsp.mkdir(p.recDir, { recursive: true });
  };
  const next = saveQueue.then(run, run);
  saveQueue = next.catch(() => undefined);
  await next;
}

export async function readWeekDir(dir: string): Promise<Dirent[]> {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** 把一个周目录里的录音文件读进 out；stat 失败的单个文件跳过 */
async function collectWeekRecordings(
  weekDir: string,
  round: string,
  week: string,
  out: RecordingItem[],
): Promise<void> {
  for (const f of await readWeekDir(weekDir)) {
    if (!f.isFile()) continue;
    try {
      const st = await fsp.stat(join(weekDir, f.name));
      out.push({
        rel: round + '/' + week + '/' + f.name,
        round,
        week,
        size: st.size,
        mtime: st.mtimeMs,
      });
    } catch {
      continue;
    }
  }
}

/** 列出一个轮目录下所有周的录音 */
async function collectRoundRecordings(
  roundDir: string,
  round: string,
  out: RecordingItem[],
): Promise<void> {
  for (const w of await readWeekDir(roundDir)) {
    if (!w.isDirectory()) continue;
    await collectWeekRecordings(join(roundDir, w.name), round, w.name, out);
  }
}

/** 列出一个顶层目录下的直属文件（基线录音目录用：不再分周） */
async function collectFlatFiles(
  dir: string,
  round: string,
  out: RecordingItem[],
): Promise<void> {
  for (const f of await readWeekDir(dir)) {
    if (!f.isFile()) continue;
    try {
      const st = await fsp.stat(join(dir, f.name));
      out.push({
        rel: round + '/' + f.name,
        round,
        week: '',
        size: st.size,
        mtime: st.mtimeMs,
      });
    } catch {
      continue;
    }
  }
}

export async function listRecordings(): Promise<RecordingItem[]> {
  const out: RecordingItem[] = [];
  const { recDir } = paths();
  // .staging 是待提交录音的暂存区；轮/周目录可能被删或不可读，读不出来当空
  for (const r of await readWeekDir(recDir)) {
    if (!r.isDirectory() || r.name === STAGING_DIR) continue;
    if (r.name === BASELINE_DIR) {
      await collectFlatFiles(join(recDir, r.name), r.name, out);
      continue;
    }
    await collectRoundRecordings(join(recDir, r.name), r.name, out);
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

/** 待提交录音的暂存目录名（位于 recordings 根下，录音库列表会跳过它） */
const STAGING_DIR = '.staging';

/** 基线录音的专属目录名与文件名：rel 恒为「基线录音/基线录音.webm」 */
const BASELINE_DIR = '基线录音';
const BASELINE_FILE = '基线录音.webm';
const BASELINE_REL = BASELINE_DIR + '/' + BASELINE_FILE;

/** 正式录音的相对路径（'Rxx/Wyy/文件名' 或 '基线录音/文件名'）→ 磁盘绝对路径；同时校验白名单 */
function recordingPath(rel: string): string {
  const [round, week, file] = splitRel(rel);
  return join(paths().recDir, round, week, file);
}

/** 暂存区里的绝对路径：与正式路径同一套校验，只是根换到 .staging */
function stagingPath(rel: string): string {
  const [round, week, file] = splitRel(rel);
  return join(paths().recDir, STAGING_DIR, round, week, file);
}

/** 保存基线录音：两阶段写入，先落到 .staging/基线录音/基线录音.webm */
export async function saveBaselineRecording(
  data: Uint8Array,
): Promise<{ rel: string; bytes: number }> {
  if (!data.length) throw new Error('empty body');
  const { recDir } = paths();
  const dir = join(recDir, STAGING_DIR, BASELINE_DIR);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(join(dir, BASELINE_FILE), data);
  return { rel: BASELINE_REL, bytes: data.length };
}

export async function saveRecording(
  round: string,
  week: string,
  name: string,
  data: Uint8Array,
): Promise<{ rel: string; bytes: number }> {
  if (!data.length) throw new Error('empty body');
  const { recDir } = paths();
  const r = safeName(round);
  const w = safeName(week);
  const file = safeName(name) + '.webm';
  // 两阶段写入：先落到 .staging，评估落盘后再 commit 归档；评估没写成则 discard。
  // 这样任何一步失败/崩溃，录音库里都不会出现没被评估引用的正式文件。
  const dir = join(recDir, STAGING_DIR, r, w);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(join(dir, file), data);
  return { rel: r + '/' + w + '/' + file, bytes: data.length };
}

/** 把暂存文件归档到正式路径；幂等：暂存已不在而正式文件在时也算成功 */
export async function commitRecording(rel: string): Promise<void> {
  const staged = stagingPath(rel);
  const final = recordingPath(rel);
  const [round, week] = splitRel(rel);
  await fsp.mkdir(join(paths().recDir, round, week), { recursive: true });
  try {
    await fsp.rename(staged, final);
  } catch (err) {
    if (errnoCode(err) === 'ENOENT') {
      if (existsSync(final)) return;
      throw new Error('文件不存在：' + rel, { cause: err });
    }
    throw err;
  }
}

/** 取 fs 错误的 errno 码；不是 fs 错误时返回 undefined */
function errnoCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/** 丢弃暂存文件（评估没写进去时）；文件已不在也算成功 */
export async function discardRecording(rel: string): Promise<void> {
  try {
    await fsp.unlink(stagingPath(rel));
  } catch (err) {
    if (errnoCode(err) !== 'ENOENT') throw err;
  }
}

/**
 * 录音读写路径的唯一入口：把 '轮目录/周目录/文件名' 拆成三段，逐段校验后自己拼。
 *
 * 不用「resolve 之后比较前缀」的做法：那是**后置**检查，静态污点分析不认
 * （SonarCloud 的 tssecurity:S2083 会把 unlink/readFile 的参数直接判成 Path Traversal，
 * BLOCKER）。改成把输入拆成三段、每段先过 basename 掐掉目录成分，再用 safeName 的
 * 反向校验确认没有「会被清洗」的残留字符——任一段对不上就是坏路径。
 *
 * 语义上比原来更严：只接受恰好三段的相对路径（saveRecording 产出的形状），
 * 绝对路径、多余层级、上跳、控制字符一律 bad path。
 */
function splitRel(rel: string): [string, string, string] {
  const text = String(rel);
  // 绝对路径（含 Windows 盘符 C: 与 UNC 前缀）一律拒绝
  if (/^(?:[\\/]|[A-Za-z]:)/.test(text)) throw new Error('bad path');
  const parts = text.split(/[\\/]+/).filter((p) => p.length > 0);
  // 只接受两种形状：三段「轮/周/文件」或两段「基线录音/文件」
  if (parts.length === 2 && parts[0] === BASELINE_DIR) {
    const [, file] = parts as [string, string];
    if (basename(file) !== file || safeName(file) !== file) {
      throw new Error('bad path');
    }
    return [BASELINE_DIR, '', file];
  }
  if (parts.length !== 3) throw new Error('bad path');
  const [round, week, file] = parts as [string, string, string];
  // basename 掐掉目录成分；对不上说明这一段本身带路径结构
  if (
    basename(round) !== round ||
    basename(week) !== week ||
    basename(file) !== file
  )
    throw new Error('bad path');
  // safeName 是写入侧的白名单清洗；反向校验对不上说明这段带着要清理的字符
  if (
    safeName(round) !== round ||
    safeName(week) !== week ||
    safeName(file) !== file
  )
    throw new Error('bad path');
  return [round, week, file];
}

/**
 * 孤儿清扫 + 暂存区收口（启动时 / 失败重置后调用）：
 * - 暂存区里的文件：被引用 → 归档到正式路径；没被引用 → 删除。
 * - 正式目录里的文件：没有任何引用 → 删除（历史残留的孤儿录音）。
 * used 是调用方传入的保留集合：评估引用 ∪ 课程录音 rel（本函数不查表）。
 */
export async function sweepRecordings(
  used: string[],
): Promise<{ removed: number; committed: number }> {
  const keep = new Set(used);
  const { recDir } = paths();
  const staged = await sweepStaging(join(recDir, STAGING_DIR), recDir, keep);
  const removed = await removeOrphans(recDir, keep);
  return { removed: removed + staged.removed, committed: staged.committed };
}

/** 逐层遍历 轮→周→文件，对每个文件调用 visit(rel) */
async function walkRecordings(
  root: string,
  visit: (rel: string, full: string) => Promise<void>,
): Promise<void> {
  for (const r of await readWeekDir(root)) {
    if (!r.isDirectory() || r.name === STAGING_DIR) continue;
    const roundDir = join(root, r.name);
    if (r.name === BASELINE_DIR) {
      for (const f of await readWeekDir(roundDir)) {
        if (!f.isFile()) continue;
        await visit(r.name + '/' + f.name, join(roundDir, f.name));
      }
      continue;
    }
    for (const w of await readWeekDir(roundDir)) {
      if (!w.isDirectory()) continue;
      const weekDir = join(roundDir, w.name);
      for (const f of await readWeekDir(weekDir)) {
        if (!f.isFile()) continue;
        await visit(
          r.name + '/' + w.name + '/' + f.name,
          join(weekDir, f.name),
        );
      }
    }
  }
}

/** 收口暂存区：被引用的补一次归档，其余删除；单个文件失败不影响其余 */
async function sweepStaging(
  stagingRoot: string,
  recDir: string,
  keep: Set<string>,
): Promise<{ removed: number; committed: number }> {
  const out = { removed: 0, committed: 0 };
  await walkRecordings(stagingRoot, async (rel, full) => {
    try {
      if (keep.has(rel)) {
        const final = join(recDir, rel);
        await fsp.mkdir(join(final, '..'), { recursive: true });
        await fsp.rename(full, final);
        out.committed += 1;
      } else {
        await fsp.unlink(full);
        out.removed += 1;
      }
    } catch {
      // 单个文件收口失败不影响其余清扫
    }
  });
  return out;
}

/** 删除正式目录里没有任何评估引用的文件 */
async function removeOrphans(
  recDir: string,
  keep: Set<string>,
): Promise<number> {
  let removed = 0;
  await walkRecordings(recDir, async (rel, full) => {
    if (keep.has(rel)) return;
    try {
      await fsp.unlink(full);
      removed += 1;
    } catch {
      // 单个文件删除失败忽略
    }
  });
  return removed;
}

export async function removeRecording(rel: string): Promise<void> {
  await fsp.unlink(recordingPath(rel));
  // 录音文件删掉后，对应的分析结果与课程录音行一并作废；没有库文件时绝不顺手建库
  const { dbFile } = paths();
  if (!existsSync(dbFile)) return;
  const key = splitRel(rel)
    .filter((p) => p.length > 0)
    .join('/');
  const db = getDb(dbFile);
  db.delete(recordingAiTable)
    .where(
      and(eq(recordingAiTable.slot, 'current'), eq(recordingAiTable.rel, key)),
    )
    .run();
  db.delete(courseRecordingsTable)
    .where(
      and(
        eq(courseRecordingsTable.slot, 'current'),
        eq(courseRecordingsTable.rel, key),
      ),
    )
    .run();
}

/** 一条课程录音的保存入参（IPC 与渲染端共用同一形状） */
export interface CourseRecordingInput {
  round: string;
  week: string;
  date: string;
  dayIndex: number;
  itemId: string;
  name: string;
  data: Uint8Array;
}

/** 单条课程录音的体积上限，与 IPC 层一致 */
const MAX_COURSE_RECORDING_BYTES = 128 * 1024 * 1024;

/** 从轮目录名（'R01'）解析轮次号（1） */
function parseRoundNo(round: string): number {
  const m = /^R(\d+)$/.exec(round);
  const n = m ? Number(m[1]) : NaN;
  if (!Number.isInteger(n) || n < 1) {
    throw new Error('round 必须是 Rxx 目录名');
  }
  return n;
}

/** 校验日期是真实存在的 YYYY-MM-DD 日历日 */
function assertCourseDate(date: string): void {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('date 必须是 YYYY-MM-DD');
  }
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new Error('date 必须是 YYYY-MM-DD');
  }
}

/** 列出 course_recordings 中 current 槽位的课程录音；磁盘文件不存在的行不返回 */
export async function listCourseRecordings(): Promise<CourseRecordingItem[]> {
  const { dbFile } = paths();
  if (!existsSync(dbFile)) return [];
  const rows = getDb(dbFile)
    .select()
    .from(courseRecordingsTable)
    .where(eq(courseRecordingsTable.slot, 'current'))
    .all();
  const out: CourseRecordingItem[] = [];
  for (const row of rows) {
    try {
      const [round, week] = splitRel(row.rel);
      const st = await fsp.stat(recordingPath(row.rel));
      if (!st.isFile()) continue;
      out.push({
        rel: row.rel,
        round,
        week,
        size: st.size,
        mtime: st.mtimeMs,
        roundNo: row.round,
        date: row.date,
        dayIndex: row.dayIndex,
        itemId: row.itemId,
        savedAt: row.savedAt,
      });
    } catch {
      // 非法路径或文件已经不在磁盘上的行不返回
    }
  }
  return out;
}

/**
 * 保存一条课程录音：直接写正式路径（不是 .staging），再 upsert course_recordings。
 * 同一 (slot, round, date, itemId) 的旧行被覆盖；若旧 rel 与新 rel 不同，
 * 写表成功后删除旧文件与旧 recording_ai 行。写表失败则回滚刚写的新文件。
 */
export async function saveCourseRecording(
  input: CourseRecordingInput,
): Promise<{ rel: string; bytes: number }> {
  const { round, week, date, dayIndex, itemId, name, data } = input;
  if (!data || !data.length) throw new Error('empty body');
  if (data.length > MAX_COURSE_RECORDING_BYTES) throw new Error('录音体积超限');
  if (typeof round !== 'string' || !round) {
    throw new Error('round 必须是非空字符串');
  }
  if (typeof week !== 'string' || !week) {
    throw new Error('week 必须是非空字符串');
  }
  if (typeof itemId !== 'string' || !itemId) {
    throw new Error('itemId 必须是非空字符串');
  }
  if (typeof name !== 'string' || !name) {
    throw new Error('name 必须是非空字符串');
  }
  assertCourseDate(date);
  if (!Number.isInteger(dayIndex) || dayIndex < 0) {
    throw new Error('dayIndex 必须是非负整数');
  }

  const r = safeName(round);
  const w = safeName(week);
  const file = safeName(name) + '.webm';
  const rel = r + '/' + w + '/' + file;
  const roundNo = parseRoundNo(r);
  const [rDir, wDir] = splitRel(rel);
  const final = recordingPath(rel);

  const { recDir } = paths();
  await fsp.mkdir(join(recDir, rDir, wDir), { recursive: true });
  await fsp.writeFile(final, data);

  const p = paths();
  let oldRel: string | null = null;
  let db: AppDb;
  try {
    await fsp.mkdir(p.dataDir, { recursive: true });
    db = getDb(p.dbFile);
    const old = db
      .select()
      .from(courseRecordingsTable)
      .where(
        and(
          eq(courseRecordingsTable.slot, 'current'),
          eq(courseRecordingsTable.round, roundNo),
          eq(courseRecordingsTable.date, date),
          eq(courseRecordingsTable.itemId, itemId),
        ),
      )
      .get();
    oldRel = old ? old.rel : null;
    const savedAt = Date.now();
    db.insert(courseRecordingsTable)
      .values({
        slot: 'current',
        round: roundNo,
        date,
        dayIndex,
        itemId,
        rel,
        savedAt,
      })
      .onConflictDoUpdate({
        target: [
          courseRecordingsTable.slot,
          courseRecordingsTable.round,
          courseRecordingsTable.date,
          courseRecordingsTable.itemId,
        ],
        set: { dayIndex, rel, savedAt },
      })
      .run();
  } catch (err) {
    // 写表失败回滚刚写的新文件；新旧 rel 相同说明文件本就由旧行引用，不能删
    if (oldRel !== rel) {
      try {
        await fsp.unlink(final);
      } catch {
        // 回滚删除失败不覆盖原始错误
      }
    }
    throw err;
  }

  if (oldRel !== null) {
    if (oldRel !== rel) {
      // 新 rel 不同：删旧文件（失败留给启动清扫兜底）
      try {
        await fsp.unlink(recordingPath(oldRel));
      } catch {
        // 旧文件已不在或被占用：清扫兜底，不影响本次保存成功
      }
    }
    // 替换发生时旧 AI 结果一律作废：即使 rel 相同，音频内容也已变
    try {
      db.delete(recordingAiTable)
        .where(
          and(
            eq(recordingAiTable.slot, 'current'),
            eq(recordingAiTable.rel, oldRel),
          ),
        )
        .run();
    } catch {
      // 旧 AI 结果清理失败不影响本次保存：旧 rel 已无引用
    }
  }
  return { rel, bytes: data.length };
}

/** 列出 current 槽位全部录音的 AI 分析结果；库文件不存在时返回空数组且不建库 */
export function listRecordingAi(): RecordingAiAnalysis[] {
  const { dbFile } = paths();
  if (!existsSync(dbFile)) return [];
  const rows = getDb(dbFile)
    .select()
    .from(recordingAiTable)
    .where(eq(recordingAiTable.slot, 'current'))
    .all();
  return rows.map((row) => ({
    rel: row.rel,
    analyzedAt: row.analyzedAt,
    result: JSON.parse(row.result) as FemininityAnalysisResult,
  }));
}

/** 写入/覆盖一条录音的 AI 分析结果，返回落盘的 analyzedAt */
export async function saveRecordingAi(
  rel: string,
  result: FemininityAnalysisResult,
): Promise<number> {
  const [round, week, file] = splitRel(rel);
  const key = [round, week, file].filter((p) => p.length > 0).join('/');
  const analyzedAt = Date.now();
  const text = JSON.stringify(result);
  const p = paths();
  await fsp.mkdir(p.dataDir, { recursive: true });
  getDb(p.dbFile)
    .insert(recordingAiTable)
    .values({
      slot: 'current',
      rel: key,
      analyzedAt,
      result: text,
    })
    .onConflictDoUpdate({
      target: [recordingAiTable.slot, recordingAiTable.rel],
      set: { analyzedAt, result: text },
    })
    .run();
  return analyzedAt;
}

export async function readRecording(rel: string): Promise<Uint8Array | null> {
  // 路径校验在 try 之外：bad path 必须原样抛出，不能吞成 null
  const final = recordingPath(rel);
  const staged = stagingPath(rel);
  try {
    return new Uint8Array(await fsp.readFile(final));
  } catch {
    // 正式路径读不到：评估已提交但 rec:commit 还没把暂存文件 rename 过来
  }
  try {
    return new Uint8Array(await fsp.readFile(staged));
  } catch {
    // 暂存也读不到：可能是检查正式路径之后、读暂存之前 commit 刚好完成
  }
  try {
    return new Uint8Array(await fsp.readFile(final));
  } catch {
    return null;
  }
}

export function mimeOf(rel: string): string {
  const ext = extname(rel).toLowerCase();
  if (ext === '.webm') return 'audio/webm';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.mp3') return 'audio/mpeg';
  return 'application/octet-stream';
}
