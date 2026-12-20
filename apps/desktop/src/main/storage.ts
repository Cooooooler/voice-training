import type {
  Assessment,
  Checkin,
  Plan,
  PlanDay,
  Profile,
  RecordingItem,
  Scores,
  VTState,
} from '@vt/shared';
import { eq } from 'drizzle-orm';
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
  getDb,
  metaTable,
  planDayItemsTable,
  planDaysTable,
  planTable,
  planTrainingDaysTable,
  planWeeksTable,
  profileDaysTable,
  profileGoalsTable,
  profileTable,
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
  trainingDays: [],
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
    checkins: raw.checkins ?? {},
    assessments: raw.assessments ?? [],
    scores: raw.scores ?? null,
  };
}

function deleteSlot(db: AppDb, slot: Slot): void {
  db.delete(metaTable).where(eq(metaTable.slot, slot)).run();
  db.delete(profileTable).where(eq(profileTable.slot, slot)).run();
  db.delete(profileDaysTable).where(eq(profileDaysTable.slot, slot)).run();
  db.delete(profileGoalsTable).where(eq(profileGoalsTable.slot, slot)).run();
  db.delete(planTable).where(eq(planTable.slot, slot)).run();
  db.delete(planTrainingDaysTable)
    .where(eq(planTrainingDaysTable.slot, slot))
    .run();
  db.delete(planWeeksTable).where(eq(planWeeksTable.slot, slot)).run();
  db.delete(planDaysTable).where(eq(planDaysTable.slot, slot)).run();
  db.delete(planDayItemsTable).where(eq(planDayItemsTable.slot, slot)).run();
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
    .values({ slot, startDate: profile.startDate, minutes: profile.minutes })
    .run();
  profile.trainingDays.forEach((weekday, position) => {
    db.insert(profileDaysTable).values({ slot, position, weekday }).run();
  });
  profile.goals.forEach((goal, position) => {
    db.insert(profileGoalsTable).values({ slot, position, goal }).run();
  });
}

function writePlanDaySlot(db: AppDb, slot: Slot, d: PlanDay): void {
  db.insert(planDaysTable)
    .values({
      slot,
      date: d.date,
      weekIndex: d.weekIndex,
      done: d.done === undefined ? null : Number(d.done),
      replanned: d.replanned === undefined ? null : Number(d.replanned),
      replannedFromDone:
        d.replannedFromDone === undefined ? null : Number(d.replannedFromDone),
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

function writePlanWeekSlot(
  db: AppDb,
  slot: Slot,
  w: Plan['weeks'][number],
): void {
  db.insert(planWeeksTable)
    .values({
      slot,
      weekIndex: w.index,
      phase: w.phase,
      goal: w.goal,
      why: w.why,
    })
    .run();
  for (const d of w.days) writePlanDaySlot(db, slot, d);
}

function writePlanSlot(db: AppDb, slot: Slot, plan: Plan): void {
  const sc = plan.scores;
  db.insert(planTable)
    .values({
      slot,
      generatedAt: plan.generatedAt,
      minutes: plan.minutes,
      startDate: plan.startDate,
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
  plan.trainingDays.forEach((weekday, position) => {
    db.insert(planTrainingDaysTable).values({ slot, position, weekday }).run();
  });
  for (const w of plan.weeks) writePlanWeekSlot(db, slot, w);
}

function writeCheckinsSlot(
  db: AppDb,
  slot: Slot,
  checkins: Record<string, Checkin>,
): void {
  for (const [date, ck] of Object.entries(checkins)) {
    db.insert(checkinsTable)
      .values({ slot, date, note: ck.note, at: ck.at ?? null })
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
        weekIndex: a.weekIndex,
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

  const profileRow = db
    .select()
    .from(profileTable)
    .where(eq(profileTable.slot, slot))
    .get()!;
  const profile: Profile = {
    startDate: profileRow.startDate!,
    trainingDays: db
      .select()
      .from(profileDaysTable)
      .where(eq(profileDaysTable.slot, slot))
      .all()
      .sort((a, b) => a.position - b.position)
      .map((r) => r.weekday),
    minutes: profileRow.minutes!,
    goals: db
      .select()
      .from(profileGoalsTable)
      .where(eq(profileGoalsTable.slot, slot))
      .all()
      .sort((a, b) => a.position - b.position)
      .map((r) => r.goal),
  };

  let plan: Plan | null = null;
  if (meta.get('plan') === '1') {
    const row = db
      .select()
      .from(planTable)
      .where(eq(planTable.slot, slot))
      .get()!;
    const days = db
      .select()
      .from(planDaysTable)
      .where(eq(planDaysTable.slot, slot))
      .all();
    const items = db
      .select()
      .from(planDayItemsTable)
      .where(eq(planDayItemsTable.slot, slot))
      .all();
    const weekRows = db
      .select()
      .from(planWeeksTable)
      .where(eq(planWeeksTable.slot, slot))
      .all()
      .sort((a, b) => a.weekIndex - b.weekIndex);
    plan = {
      generatedAt: row.generatedAt!,
      minutes: row.minutes!,
      trainingDays: db
        .select()
        .from(planTrainingDaysTable)
        .where(eq(planTrainingDaysTable.slot, slot))
        .all()
        .sort((a, b) => a.position - b.position)
        .map((r) => r.weekday),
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
      replannedAt: row.replannedAt ?? undefined,
      weeks: weekRows.map((w) => ({
        index: w.weekIndex,
        phase: w.phase!,
        goal: w.goal!,
        why: w.why!,
        days: days
          .filter((d) => d.weekIndex === w.weekIndex)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((d) => {
            const day: PlanDay = {
              date: d.date,
              weekIndex: d.weekIndex!,
              items: items
                .filter((it) => it.date === d.date)
                .sort((a, b) => a.position - b.position)
                .map((it) => ({ id: it.itemId, min: it.min! })),
            };
            if (d.done !== null) day.done = d.done === 1;
            if (d.replanned !== null) day.replanned = d.replanned === 1;
            if (d.replannedFromDone !== null) {
              day.replannedFromDone = d.replannedFromDone === 1;
            }
            return day;
          }),
      })),
    };
  }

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
    checkins[r.date] = ck;
  }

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
  const assessments: Assessment[] = aRows.map((row) => ({
    at: row.at,
    date: row.date!,
    weekIndex: row.weekIndex!,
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
  }));

  let scores: Scores | null = null;
  if (meta.get('has.scores') === '1') {
    const row = db
      .select()
      .from(scoresTable)
      .where(eq(scoresTable.slot, slot))
      .get()!;
    const { slot: _slot, ...rest } = row;
    scores = scoreFromRow(rest);
  }

  return {
    v: Number(meta.get('v')),
    createdAt: Number(meta.get('createdAt')),
    profile,
    plan,
    checkins,
    assessments,
    scores,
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

export async function listRecordings(): Promise<RecordingItem[]> {
  const out: RecordingItem[] = [];
  const { recDir } = paths();
  let dirs;
  try {
    dirs = await fsp.readdir(recDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const sub = join(recDir, d.name);
    // 周目录可能在列举期间被删或不可读（用户手动清理、杀毒软件锁文件）。
    // 跳过坏掉的那一条，不要让整次列举 reject —— 界面上少一条录音远好过整个列表打不开。
    const files = await readWeekDir(sub);
    if (!files.length) continue;
    for (const f of files) {
      if (!f.isFile()) continue;
      try {
        const st = await fsp.stat(join(sub, f.name));
        out.push({
          rel: d.name + '/' + f.name,
          week: d.name,
          size: st.size,
          mtime: st.mtimeMs,
        });
      } catch {
        continue;
      }
    }
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

export async function saveRecording(
  week: string,
  name: string,
  data: Uint8Array,
): Promise<{ rel: string; bytes: number }> {
  if (!data.length) throw new Error('empty body');
  const { recDir } = paths();
  const w = safeName(week);
  const file = safeName(name) + '.webm';
  const dir = join(recDir, w);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(join(dir, file), data);
  return { rel: w + '/' + file, bytes: data.length };
}

/**
 * 录音读写路径的唯一入口：把 '周目录/文件名' 拆成两段，逐段校验后自己拼。
 *
 * 不用「resolve 之后比较前缀」的做法：那是**后置**检查，静态污点分析不认
 * （SonarCloud 的 tssecurity:S2083 会把 unlink/readFile 的参数直接判成 Path Traversal，
 * BLOCKER）。改成把输入拆成两段、每段先过 basename 掐掉目录成分，再用 safeName 的
 * 反向校验确认没有「会被清洗」的残留字符——任一段对不上就是坏路径。
 *
 * 语义上比原来更严：只接受恰好两段的相对路径（saveRecording 产出的形状），
 * 绝对路径、多余层级、上跳、控制字符一律 bad path。
 */
function recordingPath(rel: string): string {
  const parts = String(rel)
    .split(/[\\/]+/)
    .filter((p) => p.length > 0);
  if (parts.length !== 2) throw new Error('bad path');
  const [week, file] = parts;
  // basename 掐掉目录成分；对不上说明这一段本身带路径结构
  if (basename(week) !== week || basename(file) !== file)
    throw new Error('bad path');
  // safeName 是写入侧的白名单清洗；反向校验对不上说明这段带着要清理的字符
  if (safeName(week) !== week || safeName(file) !== file)
    throw new Error('bad path');
  return join(paths().recDir, week, file);
}

export async function removeRecording(rel: string): Promise<void> {
  await fsp.unlink(recordingPath(rel));
}

export async function readRecording(rel: string): Promise<Uint8Array | null> {
  const full = recordingPath(rel);
  try {
    const buf = await fsp.readFile(full);
    return new Uint8Array(buf);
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
