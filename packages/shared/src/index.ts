/** 数据模型与 IPC 契约（main / preload / renderer 共用，改动需同步两端） */

export type CatKey =
  'relax' | 'size' | 'pitch' | 'melody' | 'artic' | 'carry' | 'nonverb';

export interface Category {
  name: string;
  color: string;
  note: string;
}

export interface Dim {
  key: ScoreKey;
  label: string;
  cat: CatKey;
}

export interface Exercise {
  id: string;
  cat: CatKey;
  lvl: number;
  min: number;
  title: string;
  why: string;
  steps: string[];
  check: string;
  caution?: string;
}

export interface Phase {
  name: string;
  goal: string;
  weights: Partial<Record<CatKey, number>>;
  /** 该阶段覆盖的周次（闭区间，如 [3, 5]） */
  weeks: number[];
}

export type ScoreKey = 'size' | 'pitch' | 'melody' | 'artic' | 'comfort';

export interface Scores {
  size: number;
  pitch: number;
  melody: number;
  artic: number;
  comfort: number;
  /** deriveScores 在有测量音高时附带 */
  pitchMeasured?: number;
  f0?: number;
}

export type SelfRatings = Scores;

export interface Profile {
  startDate: string;
  trainingDays: number[];
  minutes: number;
  goals: string[];
}

export interface DayItem {
  id: string;
  min: number;
}

export interface PlanDay {
  date: string;
  weekIndex: number;
  items: DayItem[];
  done?: boolean;
  replanned?: boolean;
  replannedFromDone?: boolean;
}

export interface PlanWeek {
  index: number;
  phase: string;
  goal: string;
  why: string;
  days: PlanDay[];
}

export interface Plan {
  generatedAt: number;
  minutes: number;
  trainingDays: number[];
  startDate: string;
  scores: Scores;
  weeks: PlanWeek[];
  replannedAt?: number;
}

export interface Checkin {
  done: string[];
  note: string;
  at?: number;
}

export interface Assessment {
  at: number;
  date: string;
  weekIndex: number;
  self: SelfRatings;
  f0: number | null;
  goals: string[];
  note: string;
  /** 绑定的录音库相对路径（'Wxx/文件名.webm'）；评估必须绑定录音 */
  recording: string;
}

export interface VTState {
  v: number;
  createdAt: number;
  profile: Profile;
  plan: Plan | null;
  checkins: Record<string, Checkin>;
  assessments: Assessment[];
  scores: Scores | null;
}

export interface RecordingItem {
  rel: string;
  week: string;
  size: number;
  mtime: number;
}

export type Done = { ok: true };
export type Fail = { ok: false; error: string };
/** 统一返回信封：成功携带 T 的字段，失败带 error 字符串（IPC 不抛异常跨进程） */
export type Res<T = Done> = (T & { ok: true }) | Fail;

/** preload 暴露到 window.vt 的接口 */
export interface VTApi {
  info(): Promise<Res<{ root: string; version: string }>>;
  state: {
    load(): Promise<Res<{ state: VTState | null }>>;
    save(state: VTState): Promise<Res<{ savedAt: number }>>;
  };
  rec: {
    list(): Promise<Res<{ items: RecordingItem[] }>>;
    save(input: {
      week: string;
      name: string;
      data: Uint8Array;
    }): Promise<Res<{ rel: string; bytes: number }>>;
    remove(rel: string): Promise<Res>;
    read(rel: string): Promise<Res<{ data: Uint8Array; mime: string }>>;
    openFolder(): Promise<Res<{ dir: string }>>;
  };
  data: {
    openFolder(): Promise<Res<{ dir: string }>>;
    exportJson(
      text: string,
      suggestedName: string,
    ): Promise<Res<{ path: string }>>;
    resetAll(): Promise<Res>;
  };
  window: {
    setTitleBarTheme(mode: 'light' | 'dark'): Promise<Res>;
  };
}
