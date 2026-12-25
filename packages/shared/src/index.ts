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
  /** 该阶段覆盖的训练日编号（闭区间，如 [11, 35]） */
  days: number[];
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
  /** 每周允许休息（未完成）的天数 0..6；未完成天数超过它，本轮失败 */
  restDays: number;
  /** 待生效的新设置：休息天数（下周一才生效） */
  pendingRestDays?: number;
  /** 待生效的新设置：每次时长（下周一才生效） */
  pendingMinutes?: number;
  /** 待生效设置的生效日（下周一，YYYY-MM-DD） */
  pendingFrom?: string;
  minutes: number;
  goals: string[];
}

export interface DayItem {
  id: string;
  min: number;
}

export interface PlanDay {
  /** 这一天的课落在哪个日历日（YYYY-MM-DD，同一天不会两排） */
  date: string;
  /** 训练日编号，本轮内 1..100 */
  dayIndex: number;
  items: DayItem[];
  /** 已完成并复评、定格为历史；未锁定的是当前待完成日 */
  locked?: boolean;
}

/**
 * 轮内的一个自然周（周一–周日）。第 1 周是「开始做基线的那一周」，
 * 之后每个周一 +1；训练日排进来时这一周才出现（滚动推进，不预建空周）。
 */
export interface PlanWeek {
  /** 轮内周序号，从 1 起 */
  week: number;
  /** 这一周排定的训练日，按日期升序 */
  days: PlanDay[];
}

export interface Plan {
  /** 轮次号，从 1 起；只有做满 100 天后进入下一轮才 +1，失败重来不递增 */
  round: number;
  generatedAt: number;
  minutes: number;
  /** 每周允许休息（未完成）的天数 0..6（本轮内固定） */
  restDays: number;
  /** 本轮开始日（基线提交日或上一轮结束次日）；这一周就是第 1 周 */
  startDate: string;
  scores: Scores;
  /** 轮 → 周 → 天：周按序号升序，周内训练日按日期升序 */
  weeks: PlanWeek[];
  /** 已结算为未完成的日历日（本轮内，用于自然周余量判定） */
  missed: string[];
  /** 实际完成当天练习的日历日（含休息日加练；用于连续练习/强制休息/休息提醒） */
  practiced: string[];
  /** 两阶段写入的录音账本：已落盘但还没被任何评估认领的暂存路径（崩溃后由启动清扫收口） */
  pendingRecordings?: string[];
  /** 第 100 天完成并复评的时间；未完成时不存在 */
  finishedAt?: number;
  /** 最近一次复评提交时间 */
  replannedAt?: number;
}

export interface Checkin {
  done: string[];
  note: string;
  at?: number;
  /** 属于哪一轮（用于失败清空本轮与跨轮保留） */
  round?: number;
}

/** 评估的两种类型：首次基线（还没有训练日）与训练日复评（绑定第 N 天） */
export type AssessmentKind = 'baseline' | 'review';

interface AssessmentBase {
  at: number;
  date: string;
  /** 属于哪一轮 */
  round: number;
  /** 日历周分组键（同 PlanDay.week） */
  week: number;
  self: SelfRatings;
  f0: number | null;
  goals: string[];
  note: string;
  /** 绑定的录音库相对路径（'Rxx/Wyy/文件名.webm'）；评估必须绑定录音 */
  recording: string;
}

/** 基线评估：还没有路线时做的第一次评估，不对应任何训练日 */
export interface BaselineAssessment extends AssessmentBase {
  kind: 'baseline';
}

/** 复评：完成第 dayIndex 天练习后做的评估，只影响下一天的排程 */
export interface ReviewAssessment extends AssessmentBase {
  kind: 'review';
  /** 评估时完成的训练日编号 1..100 */
  dayIndex: number;
}

/** 评估记录；用 kind 区分基线/复评，dayIndex 只存在于复评上 */
export type Assessment = BaselineAssessment | ReviewAssessment;

export interface VTState {
  v: number;
  createdAt: number;
  profile: Profile;
  /** 当前轮的路线；无路线（未做基线）时为 null */
  plan: Plan | null;
  /** 已完成（做满 100 天）的历史轮次路线，旧轮保留 */
  history: Plan[];
  /** 当前轮次号，从 1 起；失败重来不递增 */
  round: number;
  checkins: Record<string, Checkin>;
  assessments: Assessment[];
  scores: Scores | null;
}

export interface RecordingItem {
  rel: string;
  /** 轮目录名（'R01'） */
  round: string;
  /** 周目录名（'W01'） */
  week: string;
  size: number;
  mtime: number;
}

/** 一条课程录音（今日页完整计时后保存，持久化在 course_recordings 表） */
export interface CourseRecordingItem extends RecordingItem {
  /** 轮次号（由 round 目录名解析，如 R01 → 1） */
  roundNo: number;
  /** 训练日所在日历日（'YYYY-MM-DD'） */
  date: string;
  /** 训练日编号 1..100 */
  dayIndex: number;
  /** 练习 id（DayItem.id） */
  itemId: string;
  /** 保存时间（毫秒时间戳） */
  savedAt: number;
}

export interface TimeSegment {
  startSec: number;
  endSec: number;
}

export interface SampleWindow {
  start: number;
  length: number;
}

export interface VadResult {
  /** Silero VAD 触发并合并后的原始段数 */
  sileroSegmentCount: number;
  /** 经过周期性过滤后保留的段 */
  segments: TimeSegment[];
  /** 因周期性不足被丢弃的段数 */
  discardedBreathLikeCount: number;
  /** 首尾被裁剪过的段数 */
  trimmedSegmentCount: number;
  speechSeconds: number;
}

export interface VfpWindowScore {
  startSec: number;
  endSec: number;
  score: number;
}

export interface NaturalnessWindowScore {
  startSec: number;
  endSec: number;
  score: number;
}

export type CompositeRule =
  | 'continuous'
  | 'f0_unavailable'
  | 'pass_boost'
  | 'high_f0_stylized_cap'
  | 'low_f0_natural_cap'
  | 'low_f0_stylized_cap'
  | 'high_f0_male_cap';

export interface CompositeScore {
  baseScore: number;
  finalScore: number;
  cap: number | null;
  rule: CompositeRule;
  limited: boolean;
  boosted: boolean;
}

export interface F0Summary {
  meanHz: number | null;
  standardDeviationHz: number | null;
  voicedFrameCount: number;
  voicedWindowCount: number;
  /** 每 50 ms 一个窗的浊音平均 F0，无声窗为 null */
  windowHz: (number | null)[];
}

export interface FemininityAnalysisResult {
  modelVersion: string;
  vad: VadResult;
  vfp: {
    standardScore: number;
    windowCount: number;
    windowDurationSec: number;
    windows: VfpWindowScore[];
  };
  naturalness: {
    score: number;
    windowCount: number;
    windowDurationSec: number;
    windows: NaturalnessWindowScore[];
  };
  f0: F0Summary;
  composite: CompositeScore;
}

/** 一条录音对应的本地 AI 分析结果（持久化在 recording_ai 表） */
export interface RecordingAiAnalysis {
  rel: string;
  analyzedAt: number;
  result: FemininityAnalysisResult;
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
      round: string;
      week: string;
      name: string;
      data: Uint8Array;
    }): Promise<Res<{ rel: string; bytes: number }>>;
    /** 保存基线录音：rel 恒为 '基线录音/基线录音.webm'（两阶段写入，先落暂存区） */
    saveBaseline(input: {
      data: Uint8Array;
    }): Promise<Res<{ rel: string; bytes: number }>>;
    remove(rel: string): Promise<Res>;
    /** 两阶段写入：save 先落到 .staging 暂存区，状态落盘后由 commit 归档到正式路径 */
    commit(rel: string): Promise<Res>;
    /** 丢弃暂存区里的待提交录音（评估没写进去时用） */
    discard(rel: string): Promise<Res>;
    /** 清理孤儿：used 是全部评估引用的录音；暂存区里被引用的归档、其余删除；正式文件未被引用的删除 */
    sweep(used: string[]): Promise<Res<{ removed: number; committed: number }>>;
    read(rel: string): Promise<Res<{ data: Uint8Array; mime: string }>>;
    openFolder(): Promise<Res<{ dir: string }>>;
    aiList(): Promise<Res<{ items: RecordingAiAnalysis[] }>>;
    aiSave(input: {
      rel: string;
      result: FemininityAnalysisResult;
    }): Promise<Res<{ analyzedAt: number }>>;
    /** 列出 course_recordings 中有对应磁盘文件的课程录音 */
    courseList(): Promise<Res<{ items: CourseRecordingItem[] }>>;
    /** 保存一条课程录音：round/week 为目录名（'R01'/'W01'），name 为不带 .webm 的文件主名 */
    courseSave(input: {
      round: string;
      week: string;
      date: string;
      dayIndex: number;
      itemId: string;
      name: string;
      data: Uint8Array;
    }): Promise<Res<{ rel: string; bytes: number }>>;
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
    /** 最小化发送方所在窗口 */
    minimize(): Promise<Res>;
    /** 最大化 / 还原发送方所在窗口 */
    toggleMaximize(): Promise<Res>;
    /** 关闭发送方所在窗口（主进程 close 拦截会先 flush 再放行） */
    close(): Promise<Res>;
    /** 当前是否最大化（报头按钮据此决定图标与 aria-label） */
    isMaximized(): Promise<Res<{ maximized: boolean }>>;
    /** 订阅最大化状态变化；返回取消订阅函数 */
    onMaximizedChange(listener: (maximized: boolean) => void): () => void;
  };
  notify: {
    aiDone(input: { rel: string; title: string; body: string }): Promise<Res>;
  };
}
