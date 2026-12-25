import { Store } from '@tanstack/store';
import {
  allDays,
  applyPendingSettings,
  buildPlan,
  completeDay,
  deriveScores,
  isDayDone,
  nextMonday,
  normalizeRestDays,
  parseISO,
  pendingDay,
  refreshPendingDay,
  settleMissed,
  toISO,
} from '@vt/core/curriculum';
import {
  reviewedOn,
  roundFinished,
  todayISO,
  weekOf,
} from '@vt/core/selectors';
import type {
  Assessment,
  Checkin,
  CourseRecordingItem,
  Plan,
  PlanDay,
  Profile,
  ReviewAssessment,
  Scores,
  VTState,
} from '@vt/shared';

const FALLBACK_SCORES: Scores = {
  size: 50,
  pitch: 50,
  melody: 50,
  artic: 50,
  comfort: 60,
};

export function defaultState(): VTState {
  return {
    v: 1,
    createdAt: Date.now(),
    profile: {
      startDate: todayISO(),
      restDays: 2,
      minutes: 20,
      goals: ['日常对话'],
    },
    plan: null,
    history: [],
    round: 1,
    checkins: {},
    assessments: [],
    scores: null,
  };
}

function normalize(raw: VTState | null): VTState {
  const base = defaultState();
  if (!raw || typeof raw !== 'object' || !raw.v) return base;
  return {
    ...base,
    ...raw,
    profile: { ...base.profile, ...raw.profile },
    history: raw.history ?? [],
    round: raw.round ?? 1,
    checkins: raw.checkins ?? {},
    assessments: raw.assessments ?? [],
  };
}

/**
 * 唯一真源。放在模块级（而不是 React state）：动作函数因此能在组件外调用，
 * 页面也就能用 useSelector(vtStore, selector) 精确订阅自己需要的切片。
 */
export const vtStore = new Store<VTState>(defaultState());

/** 加载态与落盘错误跟业务数据分开，避免写盘失败重渲染整棵树 */
export const vtMeta = new Store<{ loading: boolean; error: string | null }>({
  loading: true,
  error: null,
});

/** 课程录音账本（旁表 course_recordings 的镜像，不进 VTState 备份槽位） */
export const courseRecordingsStore = new Store<CourseRecordingItem[]>([]);

/** 读课程录音列表；失败（含旧 preload 缺方法）返回 null，由调用方决定回退 */
async function fetchCourseRecordings(): Promise<CourseRecordingItem[] | null> {
  try {
    const res = await window.vt.rec?.courseList?.();
    if (res?.ok) return res.items;
  } catch {
    // 读取失败时退回已有账本，不打断调用方
  }
  return null;
}

/** 刷新课程录音账本；失败时保持当前值并返回它，调用方无需 try/catch */
export async function refreshCourseRecordings(): Promise<
  CourseRecordingItem[]
> {
  const items = await fetchCourseRecordings();
  if (!items) return courseRecordingsStore.state;
  courseRecordingsStore.setState(() => items);
  return items;
}

export interface AssessInput {
  self: Scores;
  f0: number | null;
  goals: string[];
  note: string;
  /** 本次评估绑定的录音库路径；没有录音不能提交 */
  recording: string;
}

let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * 状态落盘成功后，把账本里还在暂存区的录音归档到正式路径。
 * 归档成功的那几条从内存中的账本移除（下一次落盘会带上移除后的账本）；
 * 归档失败的留着，下一次落盘或启动清扫会重试（commit 幂等）。
 */
async function settlePendingRecordings(snapshot: VTState): Promise<void> {
  const pending = snapshot.plan?.pendingRecordings ?? [];
  if (!pending.length) return;
  // 并行归档；逐条吞掉失败，成功项才从账本移除，失败项留待下次重试
  const settled = await Promise.all(
    pending.map(async (rel) => {
      try {
        const res = await window.vt.rec?.commit?.(rel);
        return res?.ok ? rel : null;
      } catch {
        return null;
      }
    }),
  );
  const done = new Set(settled.filter((rel): rel is string => rel !== null));
  if (!done.size) return;
  vtStore.setState((s) => {
    const plan = s.plan;
    if (!plan?.pendingRecordings?.length) return s;
    const left = plan.pendingRecordings.filter((r) => !done.has(r));
    if (left.length === plan.pendingRecordings.length) return s;
    const next: Plan = { ...plan };
    if (left.length) next.pendingRecordings = left;
    else delete next.pendingRecordings;
    return { ...s, plan: next };
  });
}

async function persist(snapshot: VTState): Promise<void> {
  const res = await window.vt.state.save(snapshot);
  vtMeta.setState((m) => ({ ...m, error: res.ok ? null : res.error }));
  if (res.ok) await settlePendingRecordings(snapshot);
}

/** 启动/失败重置后的孤儿清扫：先把被引用却还在暂存区的录音归档，再删掉没人引用的 */
async function sweepOrphans(
  course: readonly CourseRecordingItem[],
): Promise<void> {
  const used = new Set(vtStore.state.assessments.map((a) => a.recording));
  // 课程录音同样是正式文件，必须进保留集合；调用方传入已知账本，避免重复 courseList
  for (const item of course) used.add(item.rel);
  try {
    await window.vt.rec?.sweep?.([...used]);
  } catch {
    // 清扫失败不影响启动与使用
  }
}

/** 400ms 防抖：连续输入（备注、滑杆）不逐字落盘；破坏性动作走 immediate */
function queue(snapshot: VTState, immediate?: boolean): void {
  if (timer) clearTimeout(timer);
  if (immediate) {
    void persist(snapshot);
    return;
  }
  timer = setTimeout(() => void persist(snapshot), 400);
}

function update(
  fn: (draft: VTState) => void,
  opts?: { saveNow?: boolean },
): void {
  const draft = structuredClone(vtStore.state);
  fn(draft);
  vtStore.setState(() => draft);
  queue(draft, opts?.saveNow);
}

function roundOf(state: VTState): number {
  return state.plan?.round ?? state.round;
}

function addDay(iso: string): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + 1);
  return toISO(d);
}

/** 把还在防抖窗口里的改动立刻落盘（关窗前主进程会调 window.__vtFlush） */
export async function flushNow(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  await persist(vtStore.state);
}

/** 清空全部训练数据并回到初始状态；失败时不动 store */
export async function resetAllData(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const res = await window.vt.data.resetAll();
  if (!res.ok) throw new Error(res.error);
  vtStore.setState(() => defaultState());
  vtMeta.setState((m) => ({ ...m, error: null }));
  // 把默认状态写回磁盘，避免留下空的 state.json
  await persist(vtStore.state);
}

let booted = false;

/** 启动时读盘；重复调用无副作用（StrictMode 双挂载也安全） */
export async function initFromDisk(): Promise<void> {
  if (booted) return;
  booted = true;

  const flush = (): void => {
    void flushNow();
  };
  window.addEventListener('beforeunload', flush);
  const holder = window as unknown as { __vtFlush?: () => Promise<void> };
  holder.__vtFlush = flushNow;

  // 读盘与读课程账本互不依赖，并行取；清扫直接用这次取到的账本
  const [res, loadedCourse] = await Promise.all([
    window.vt.state.load(),
    fetchCourseRecordings(),
  ]);
  if (res.ok) vtStore.setState(() => normalize(res.state));
  else vtMeta.setState((m) => ({ ...m, error: res.error }));
  vtMeta.setState((m) => ({ ...m, loading: false }));
  if (loadedCourse) courseRecordingsStore.setState(() => loadedCourse);
  await sweepOrphans(loadedCourse ?? courseRecordingsStore.state);
}

/** 勾选状态只能由完整计时保存与重新开始确认改变；保留导出以免旧 import 崩 */
export function toggleItem(_date: string, _id: string, _done: boolean): void {
  throw new Error('勾选状态只能由完整计时保存与重新开始确认改变');
}

export function markAll(_day: PlanDay): void {
  throw new Error('勾选状态只能由完整计时保存与重新开始确认改变');
}

export function clearDay(_date: string): void {
  throw new Error('勾选状态只能由完整计时保存与重新开始确认改变');
}

/** 把训练项写入 checkins[date].done（去重）并立即落盘 */
function markDone(date: string, id: string): void {
  update(
    (draft) => {
      const ck: Checkin = draft.checkins[date] ?? { done: [], note: '' };
      const set = new Set(ck.done);
      set.add(id);
      draft.checkins[date] = {
        ...ck,
        done: [...set],
        at: Date.now(),
        round: roundOf(draft),
      };
    },
    { saveNow: true },
  );
}

/** 完成课程录音后的唯一勾选入口：账本里没有这条录音就拒绝 */
export async function completeCourseRecording(
  date: string,
  id: string,
  rel: string,
): Promise<void> {
  const has = (): boolean =>
    courseRecordingsStore.state.some((r) => r.rel === rel);
  if (!has()) await refreshCourseRecordings();
  if (!has()) throw new Error('没有找到对应的课程录音，不能打勾');
  markDone(date, id);
}

/** 重新开始：先删该训练项的课程录音（失败则状态不动），再取消勾选并刷新账本 */
export async function restartCourseItem(
  date: string,
  id: string,
): Promise<void> {
  const rel = courseRecordingsStore.state.find(
    (r) => r.date === date && r.itemId === id,
  )?.rel;
  if (rel) {
    const res = await window.vt.rec.remove(rel).catch(() => null);
    if (!res) throw new Error('删除课程录音失败');
    if (!res.ok) throw new Error(res.error);
  }
  update(
    (draft) => {
      const ck = draft.checkins[date] ?? { done: [], note: '' };
      draft.checkins[date] = {
        ...ck,
        done: ck.done.filter((x) => x !== id),
        at: Date.now(),
        round: roundOf(draft),
      };
    },
    { saveNow: true },
  );
  if (rel) await refreshCourseRecordings();
}

export function setNote(date: string, note: string): void {
  update((draft) => {
    const ck = draft.checkins[date] ?? { done: [], note: '' };
    draft.checkins[date] = { ...ck, note };
  });
}

type AssessmentBase = Omit<Assessment, 'kind' | 'dayIndex' | 'round' | 'week'>;

/** 首次基线：建第 1 天路线并写入 baseline 评估（不挂训练日） */
function writeBaseline(
  draft: VTState,
  date: string,
  scores: Scores,
  base: AssessmentBase,
): void {
  const round = draft.round || 1;
  draft.plan = buildPlan({
    startDate: date,
    restDays: draft.profile.restDays,
    minutes: draft.profile.minutes,
    scores,
    round,
  });
  draft.round = round;
  draft.assessments.push({ ...base, kind: 'baseline', round, week: 1 });
  draft.profile.startDate = date;
}

/** 同一轮同一天已有的复评（只认 kind=review） */
function existingReview(
  draft: VTState,
  date: string,
): ReviewAssessment | undefined {
  const plan = draft.plan;
  if (!plan || !reviewedOn(draft, date)) return undefined;
  return draft.assessments.find(
    (a): a is ReviewAssessment =>
      a.kind === 'review' && a.date === date && a.round === plan.round,
  );
}

/** 覆盖当天已有复评：必要时重排下一天、清理旧录音账本，返回应删除的旧录音 */
function overwriteReview(
  draft: VTState,
  input: AssessInput,
  date: string,
  scores: Scores,
  base: AssessmentBase,
  existing: ReviewAssessment,
): string | null {
  const plan = draft.plan!;
  const pending = pendingDay(plan);
  if (!plan.finishedAt && pending && !pending.locked && pending.date > date) {
    refreshPendingDay(plan, scores, plan.minutes);
  }
  const idx = draft.assessments.indexOf(existing);
  const oldRel = existing.recording;
  if (oldRel && oldRel !== input.recording && plan.pendingRecordings) {
    plan.pendingRecordings = plan.pendingRecordings.filter((r) => r !== oldRel);
  }
  const stale =
    oldRel &&
    oldRel !== input.recording &&
    !draft.assessments.some((a, i) => i !== idx && a.recording === oldRel)
      ? oldRel
      : null;
  draft.assessments[idx] = {
    ...base,
    kind: 'review',
    round: existing.round,
    dayIndex: existing.dayIndex,
    week: existing.week,
  };
  return stale;
}

/** 新复评：要求当天练习全部勾完，锁定当天并排下一天 */
function appendReview(
  draft: VTState,
  date: string,
  scores: Scores,
  base: AssessmentBase,
): void {
  const plan = draft.plan!;
  const day = pendingDay(plan);
  if (
    plan.finishedAt ||
    !day ||
    day.locked ||
    day.date > date ||
    !isDayDone(day, draft.checkins[day.date])
  ) {
    throw new Error('当天练习还没全部完成，完成后再提交复评');
  }
  const dayIndex = day.dayIndex;
  const week = weekOf(plan, day.date);
  completeDay(plan, scores, date);
  draft.assessments.push({
    ...base,
    kind: 'review',
    round: plan.round,
    dayIndex,
    week,
  });
}

export function submitAssessment(input: AssessInput): { first: boolean } {
  if (!input.recording) throw new Error('没有录音不能提交评估');
  if (input.f0 === null) throw new Error('没有测到有效音高，不能提交评估');
  if (input.goals.length === 0) throw new Error('至少选择一个使用场景');
  const scores = deriveScores(
    input.self,
    input.f0 ? { f0Median: input.f0 } : null,
  );
  const date = todayISO();
  const first = vtStore.state.plan === null;
  let staleRecording: string | null = null;
  update(
    (draft) => {
      applyDue(draft);
      const goals = input.goals.slice();
      const base = {
        at: Date.now(),
        date,
        self: input.self,
        f0: input.f0,
        goals,
        note: input.note,
        recording: input.recording,
      };
      if (!draft.plan) {
        writeBaseline(draft, date, scores, base);
      } else {
        const existing = existingReview(draft, date);
        const stale = existing
          ? overwriteReview(draft, input, date, scores, base, existing)
          : appendReview(draft, date, scores, base);
        staleRecording = stale ?? null;
      }

      draft.scores = scores;
      draft.profile.goals = goals;
      if (draft.plan) {
        const ledger = new Set(draft.plan.pendingRecordings ?? []);
        ledger.add(input.recording);
        draft.plan.pendingRecordings = [...ledger];
      }
    },
    { saveNow: true },
  );
  if (staleRecording) {
    void window.vt.rec.remove(staleRecording).catch(() => {
      // 旧录音删除失败忽略：新评估已替换，残留文件由录音库后续清理
    });
  }
  return { first };
}

/** 到了生效日（下周一）才把待生效设置换进 plan，并刷新尚未完成的当前日 */
function applyDue(draft: VTState): void {
  const plan = draft.plan;
  const profile = draft.profile;
  if (!plan || !profile.pendingFrom) return;
  const today = todayISO();
  if (today < profile.pendingFrom) return;
  applyPendingSettings(plan, profile, today);
  if (typeof profile.pendingRestDays === 'number') {
    profile.restDays = plan.restDays;
  }
  if (typeof profile.pendingMinutes === 'number') {
    profile.minutes = plan.minutes;
  }
  delete profile.pendingRestDays;
  delete profile.pendingMinutes;
  delete profile.pendingFrom;
  const cur = pendingDay(plan);
  if (cur && !cur.locked && cur.date >= today) {
    refreshPendingDay(plan, draft.scores ?? FALLBACK_SCORES, plan.minutes);
  }
}

/**
 * 保存训练设置：本轮进行中时，新设置从下周一起生效（提示用户生效日期），
 * 已生成/已完成的训练日与当周余量不变；还没有路线（未做基线）时直接生效。
 */
/** 与设置页输入框同一口径：时长夹到 10..40 的整数，缺省回落 20 */
function normalizeProfileMinutes(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 20;
  return Math.max(10, Math.min(40, Math.round(n)));
}

export function saveProfile(patch: Partial<Profile>): void {
  // 校验放在 store：外部调用（设置页之外的入口、测试）也拿不到越界值
  const nextRest =
    patch.restDays === undefined
      ? undefined
      : normalizeRestDays(patch.restDays);
  const nextMinutes =
    patch.minutes === undefined
      ? undefined
      : normalizeProfileMinutes(patch.minutes);
  update(
    (draft) => {
      const profile = draft.profile;
      if (!draft.plan) {
        profile.restDays = nextRest ?? profile.restDays;
        profile.minutes = nextMinutes ?? profile.minutes;
        delete profile.pendingRestDays;
        delete profile.pendingMinutes;
        delete profile.pendingFrom;
        return;
      }
      applyDue(draft);
      const rest = nextRest ?? profile.pendingRestDays ?? profile.restDays;
      const minutes = nextMinutes ?? profile.pendingMinutes ?? profile.minutes;
      // 与当前生效值相同：不产生「待生效」，清掉可能残留的 pending
      if (rest === profile.restDays && minutes === profile.minutes) {
        delete profile.pendingRestDays;
        delete profile.pendingMinutes;
        delete profile.pendingFrom;
        return;
      }
      profile.pendingRestDays = rest;
      profile.pendingMinutes = minutes;
      profile.pendingFrom = nextMonday(todayISO());
    },
    { saveNow: true },
  );
}

/** 第 100 天完成并复评后进入新一轮；未完成时什么都不做 */
export function newRound(): void {
  const plan = vtStore.state.plan;
  if (!plan || !roundFinished(vtStore.state)) return;
  update(
    (draft) => {
      const scores = draft.scores ?? plan.scores ?? FALLBACK_SCORES;
      const nextRound = draft.round + 1;
      draft.history.push(plan);
      draft.round = nextRound;
      draft.plan = buildPlan({
        // 从明天起排：避免新轮第 1 天与旧轮同日，复用旧轮当天的打卡记录
        startDate: addDay(todayISO()),
        restDays: draft.profile.restDays,
        minutes: draft.profile.minutes,
        scores,
        round: nextRound,
      });
    },
    { saveNow: true },
  );
}

/** 结算到昨天：写回 plan.missed 并报告是否达到失败阈值（弹窗由调用方决定） */
export function settleFailure(): { failed: boolean } {
  if (!vtStore.state.plan) return { failed: false };
  const draft = structuredClone(vtStore.state);
  applyDue(draft);
  const res = settleMissed(draft.plan as Plan, draft.checkins, todayISO());
  vtStore.setState(() => draft);
  queue(draft, true);
  return { failed: res.failed };
}

/** 失败后清空本轮数据与录音，保留历史轮次；轮次号不变，回到基线流程 */
export async function acceptFailure(): Promise<void> {
  const state = vtStore.state;
  const plan = state.plan;
  if (!plan) return;
  const round = plan.round;
  // 本轮课程录音随本轮数据一起删除，其它轮次保留
  const course = (await fetchCourseRecordings()) ?? courseRecordingsStore.state;
  // 课程录音与评估录音合并成一批并发删除，rel 去重、逐条容错
  const rels = new Set<string>();
  for (const r of course) {
    if (r.roundNo === round) rels.add(r.rel);
  }
  for (const a of state.assessments) {
    if (a.round === round && a.recording) rels.add(a.recording);
  }
  await Promise.all(
    [...rels].map(async (rel) => {
      try {
        await window.vt.rec.remove(rel);
      } catch {
        // 删除失败忽略：状态清空优先，残留文件由后续清扫兜底
      }
    }),
  );

  const start = plan.startDate;
  const last = allDays(plan).at(-1)?.date;
  const end = last ? addDay(last) : start;

  update(
    (draft) => {
      const checkins: Record<string, Checkin> = {};
      for (const [date, ck] of Object.entries(draft.checkins)) {
        const inRange = date >= start && date <= end;
        const owned = ck.round === round || (ck.round === undefined && inRange);
        if (!owned) checkins[date] = ck;
      }
      draft.checkins = checkins;
      draft.assessments = draft.assessments.filter((a) => a.round !== round);
      draft.plan = null;
      draft.scores = null;
      draft.profile = { ...draft.profile, startDate: todayISO() };
    },
    { saveNow: true },
  );
  // 本轮清空后，暂存区与正式目录里不再被引用（包括本轮账本里没认领）的录音一并清掉
  await sweepOrphans(course.filter((r) => r.roundNo !== round));
  // 结束时仍刷新一次账本，保证 UI 与磁盘一致
  await refreshCourseRecordings();
}
