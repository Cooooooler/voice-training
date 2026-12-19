import { Store } from '@tanstack/store';
import {
  buildPlan,
  deriveScores,
  regenerate,
  todayISO,
  weekIndexForDate,
} from '@vt/core';
import type { Assessment, PlanDay, Profile, Scores, VTState } from '@vt/shared';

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
      trainingDays: [1, 2, 3, 4, 5],
      minutes: 20,
      goals: ['日常对话'],
    },
    plan: null,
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

export type RebuildMode = 'keep' | 'rebuildUpcoming' | 'rebuildAll';

export interface AssessInput {
  self: Scores;
  f0: number | null;
  goals: string[];
  note: string;
  /** 本次评估绑定的录音库路径；没有录音不能提交 */
  recording: string;
}

let timer: ReturnType<typeof setTimeout> | null = null;

async function persist(snapshot: VTState): Promise<void> {
  const res = await window.vt.state.save(snapshot);
  vtMeta.setState((m) => ({ ...m, error: res.ok ? null : res.error }));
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

  const res = await window.vt.state.load();
  if (res.ok) vtStore.setState(() => normalize(res.state));
  else vtMeta.setState((m) => ({ ...m, error: res.error }));
  vtMeta.setState((m) => ({ ...m, loading: false }));
}

export function toggleItem(date: string, id: string, done: boolean): void {
  update(
    (draft) => {
      const ck = draft.checkins[date] ?? { done: [], note: '' };
      const set = new Set(ck.done);
      if (done) set.add(id);
      else set.delete(id);
      draft.checkins[date] = { ...ck, done: [...set], at: Date.now() };
    },
    { saveNow: true },
  );
}

export function markAll(day: PlanDay): void {
  update(
    (draft) => {
      const ck = draft.checkins[day.date] ?? { done: [], note: '' };
      draft.checkins[day.date] = {
        ...ck,
        done: [...new Set([...ck.done, ...day.items.map((i) => i.id)])],
        at: Date.now(),
      };
    },
    { saveNow: true },
  );
}

export function clearDay(date: string): void {
  update(
    (draft) => {
      draft.checkins[date] = {
        done: [],
        note: draft.checkins[date]?.note ?? '',
      };
    },
    { saveNow: true },
  );
}

export function setNote(date: string, note: string): void {
  update((draft) => {
    const ck = draft.checkins[date] ?? { done: [], note: '' };
    draft.checkins[date] = { ...ck, note };
  });
}

export function submitAssessment(input: AssessInput): { first: boolean } {
  if (!input.recording) throw new Error('没有录音不能提交评估');
  if (input.f0 === null) throw new Error('没有测到有效音高，不能提交评估');
  const scores = deriveScores(
    input.self,
    input.f0 ? { f0Median: input.f0 } : null,
  );
  const date = todayISO();
  const first = vtStore.state.plan === null;
  update(
    (draft) => {
      const item: Assessment = {
        at: Date.now(),
        date,
        weekIndex: draft.plan ? weekIndexForDate(draft.plan, date) : 1,
        self: input.self,
        f0: input.f0,
        goals: input.goals.slice(),
        note: input.note,
        recording: input.recording,
      };
      draft.assessments.push(item);
      draft.scores = scores;
      draft.profile.goals = input.goals.slice();
      if (!draft.profile.startDate) draft.profile.startDate = date;
      if (!draft.plan) {
        draft.plan = buildPlan({
          startDate: draft.profile.startDate,
          trainingDays: draft.profile.trainingDays,
          minutes: draft.profile.minutes,
          scores,
        });
      } else {
        regenerate(draft.plan, scores, date);
      }
    },
    { saveNow: true },
  );
  return { first };
}

export function saveProfile(patch: Partial<Profile>, mode: RebuildMode): void {
  update(
    (draft) => {
      draft.profile = { ...draft.profile, ...patch };
      const scores = draft.scores ?? FALLBACK_SCORES;
      if (!draft.plan) return;
      draft.plan.minutes = draft.profile.minutes;
      draft.plan.trainingDays = draft.profile.trainingDays.slice();
      if (mode === 'rebuildAll') {
        draft.plan = buildPlan({
          startDate: draft.profile.startDate,
          trainingDays: draft.profile.trainingDays,
          minutes: draft.profile.minutes,
          scores,
        });
      } else if (mode === 'rebuildUpcoming') {
        regenerate(draft.plan, scores, todayISO());
      }
    },
    { saveNow: true },
  );
}
