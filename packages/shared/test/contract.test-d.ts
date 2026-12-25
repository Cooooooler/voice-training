import { describe, expectTypeOf, it } from 'vitest';
import type {
  Assessment,
  BaselineAssessment,
  CatKey,
  Checkin,
  CompositeRule,
  CompositeScore,
  CourseRecordingItem,
  DayItem,
  Done,
  F0Summary,
  Fail,
  FemininityAnalysisResult,
  NaturalnessWindowScore,
  Phase,
  Plan,
  PlanDay,
  PlanWeek,
  Profile,
  RecordingAiAnalysis,
  RecordingItem,
  Res,
  ReviewAssessment,
  SampleWindow,
  ScoreKey,
  Scores,
  TimeSegment,
  VadResult,
  VfpWindowScore,
  VTApi,
  VTState,
} from '../src/index';

type Saved = Res<{ savedAt: number }>;
type SavedOk = Extract<Saved, { ok: true }>;
type SavedFail = Extract<Saved, { ok: false }>;

declare const api: VTApi;
declare function takeSuccess(value: SavedOk): void;
declare function takeFail(value: SavedFail): void;

describe('Res<T> 可判别联合', () => {
  it('按 ok 判别并携带成功数据 / 失败 error', () => {
    expectTypeOf<Saved>().toEqualTypeOf<
      ({ ok: true } & { savedAt: number }) | { ok: false; error: string }
    >();
    expectTypeOf<SavedOk>().toEqualTypeOf<{ ok: true } & { savedAt: number }>();
    expectTypeOf<SavedFail>().toEqualTypeOf<{ ok: false; error: string }>();
    expectTypeOf<Res>().toEqualTypeOf<
      { ok: true } | { ok: false; error: string }
    >();
  });

  it('成功分支不含 error，也不能收窄成带 error 的形状', () => {
    expectTypeOf<SavedOk>().not.toHaveProperty('error');
    expectTypeOf<Extract<SavedOk, { error: string }>>().toBeNever();
    expectTypeOf<SavedFail>().not.toHaveProperty('savedAt');
  });

  it('成功/失败分支不可互相赋值', () => {
    // @ts-expect-error 失败分支缺 savedAt 且 ok 为 false，不能赋给成功分支
    takeSuccess({ ok: false, error: '磁盘已满' });

    // @ts-expect-error 成功分支 ok 为 true 且无 error，不能赋给失败分支
    takeFail({ ok: true, savedAt: 1 });
  });
});

describe('Done / Fail 形状', () => {
  it('分别锁定 ok 字面量与 error 字段', () => {
    expectTypeOf<Done>().toEqualTypeOf<{ ok: true }>();
    expectTypeOf<Fail>().toEqualTypeOf<{ ok: false; error: string }>();
  });
});

describe('VTApi IPC 方法签名', () => {
  it('info', () => {
    expectTypeOf(api.info).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.info).returns.toEqualTypeOf<
      Promise<Res<{ root: string; version: string }>>
    >();
  });

  it('state.load / state.save', () => {
    expectTypeOf(api.state.load).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.state.load).returns.toEqualTypeOf<
      Promise<Res<{ state: VTState | null }>>
    >();

    expectTypeOf(api.state.save).parameter(0).toEqualTypeOf<VTState>();
    expectTypeOf(api.state.save).parameters.toEqualTypeOf<[VTState]>();
    expectTypeOf(api.state.save).returns.toEqualTypeOf<
      Promise<Res<{ savedAt: number }>>
    >();
  });

  it('rec.list / rec.save / rec.remove', () => {
    expectTypeOf(api.rec.list).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.rec.list).returns.toEqualTypeOf<
      Promise<Res<{ items: RecordingItem[] }>>
    >();

    expectTypeOf(api.rec.save).parameter(0).toEqualTypeOf<{
      round: string;
      week: string;
      name: string;
      data: Uint8Array;
    }>();
    expectTypeOf(api.rec.save).returns.toEqualTypeOf<
      Promise<Res<{ rel: string; bytes: number }>>
    >();

    expectTypeOf(api.rec.saveBaseline).parameter(0).toEqualTypeOf<{
      data: Uint8Array;
    }>();
    expectTypeOf(api.rec.saveBaseline).returns.toEqualTypeOf<
      Promise<Res<{ rel: string; bytes: number }>>
    >();

    expectTypeOf(api.rec.remove).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(api.rec.remove).returns.toEqualTypeOf<Promise<Res>>();

    expectTypeOf(api.rec.commit).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(api.rec.commit).returns.toEqualTypeOf<Promise<Res>>();
    expectTypeOf(api.rec.discard).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(api.rec.discard).returns.toEqualTypeOf<Promise<Res>>();
    expectTypeOf(api.rec.sweep).parameter(0).toEqualTypeOf<string[]>();
    expectTypeOf(api.rec.sweep).returns.toEqualTypeOf<
      Promise<Res<{ removed: number; committed: number }>>
    >();
  });

  it('rec.read / rec.openFolder', () => {
    expectTypeOf(api.rec.read).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(api.rec.read).returns.toEqualTypeOf<
      Promise<Res<{ data: Uint8Array; mime: string }>>
    >();

    expectTypeOf(api.rec.openFolder).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.rec.openFolder).returns.toEqualTypeOf<
      Promise<Res<{ dir: string }>>
    >();
  });

  it('rec.aiList / rec.aiSave', () => {
    expectTypeOf(api.rec.aiList).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.rec.aiList).returns.toEqualTypeOf<
      Promise<Res<{ items: RecordingAiAnalysis[] }>>
    >();

    expectTypeOf(api.rec.aiSave).parameter(0).toEqualTypeOf<{
      rel: string;
      result: FemininityAnalysisResult;
    }>();
    expectTypeOf(api.rec.aiSave).returns.toEqualTypeOf<
      Promise<Res<{ analyzedAt: number }>>
    >();
  });

  it('rec.courseList / rec.courseSave', () => {
    expectTypeOf(api.rec.courseList).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.rec.courseList).returns.toEqualTypeOf<
      Promise<Res<{ items: CourseRecordingItem[] }>>
    >();

    expectTypeOf(api.rec.courseSave).parameter(0).toEqualTypeOf<{
      round: string;
      week: string;
      date: string;
      dayIndex: number;
      itemId: string;
      name: string;
      data: Uint8Array;
    }>();
    expectTypeOf(api.rec.courseSave).returns.toEqualTypeOf<
      Promise<Res<{ rel: string; bytes: number }>>
    >();
  });

  it('data.openFolder / data.exportJson', () => {
    expectTypeOf(api.data.openFolder).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.data.openFolder).returns.toEqualTypeOf<
      Promise<Res<{ dir: string }>>
    >();

    expectTypeOf(api.data.exportJson).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(api.data.exportJson).parameter(1).toEqualTypeOf<string>();
    expectTypeOf(api.data.exportJson).returns.toEqualTypeOf<
      Promise<Res<{ path: string }>>
    >();
  });

  it('data.resetAll', () => {
    expectTypeOf(api.data.resetAll).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.data.resetAll).returns.toEqualTypeOf<Promise<Res>>();
  });

  it('window 控制方法', () => {
    expectTypeOf(api.window.minimize).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.window.minimize).returns.toEqualTypeOf<Promise<Res>>();

    expectTypeOf(api.window.toggleMaximize).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.window.toggleMaximize).returns.toEqualTypeOf<
      Promise<Res>
    >();

    expectTypeOf(api.window.close).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.window.close).returns.toEqualTypeOf<Promise<Res>>();

    expectTypeOf(api.window.isMaximized).parameters.toEqualTypeOf<[]>();
    expectTypeOf(api.window.isMaximized).returns.toEqualTypeOf<
      Promise<Res<{ maximized: boolean }>>
    >();

    expectTypeOf(api.window.onMaximizedChange)
      .parameter(0)
      .toEqualTypeOf<(maximized: boolean) => void>();
    expectTypeOf(api.window.onMaximizedChange).returns.toEqualTypeOf<
      () => void
    >();
    expectTypeOf(api.window).not.toHaveProperty('setTitleBarTheme');
  });

  it('notify.aiDone', () => {
    expectTypeOf(api.notify.aiDone).parameter(0).toEqualTypeOf<{
      rel: string;
      title: string;
      body: string;
    }>();
    expectTypeOf(api.notify.aiDone).returns.toEqualTypeOf<Promise<Res>>();
  });
});

describe('VTState 与核心数据模型', () => {
  it('VTState 关键字段及其可空性', () => {
    expectTypeOf<VTState>().toHaveProperty('v').toEqualTypeOf<number>();
    expectTypeOf<VTState>().toHaveProperty('createdAt').toEqualTypeOf<number>();
    expectTypeOf<VTState>().toHaveProperty('profile').toEqualTypeOf<Profile>();
    expectTypeOf<VTState>().toHaveProperty('plan').toEqualTypeOf<Plan | null>();
    expectTypeOf<VTState>().toHaveProperty('history').toEqualTypeOf<Plan[]>();
    expectTypeOf<VTState>().toHaveProperty('round').toEqualTypeOf<number>();
    expectTypeOf<VTState>()
      .toHaveProperty('checkins')
      .toEqualTypeOf<Record<string, Checkin>>();
    expectTypeOf<VTState>()
      .toHaveProperty('assessments')
      .toEqualTypeOf<Assessment[]>();
    expectTypeOf<VTState>()
      .toHaveProperty('scores')
      .toEqualTypeOf<Scores | null>();
  });

  it('VTState 不持久化录音索引；轮→周→天挂在 Plan.weeks 上', () => {
    expectTypeOf<VTState>().not.toHaveProperty('recordings');
    expectTypeOf<VTState>().not.toHaveProperty('weeks');
    expectTypeOf<Plan>().toHaveProperty('weeks').toEqualTypeOf<PlanWeek[]>();
  });

  it('ScoreKey 与 Scores', () => {
    expectTypeOf<ScoreKey>().toEqualTypeOf<
      'size' | 'pitch' | 'melody' | 'artic' | 'comfort'
    >();
    expectTypeOf<'relax'>().not.toExtend<ScoreKey>();
    expectTypeOf<Scores>().toEqualTypeOf<{
      size: number;
      pitch: number;
      melody: number;
      artic: number;
      comfort: number;
      pitchMeasured?: number;
      f0?: number;
    }>();
    expectTypeOf<Scores['pitchMeasured']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Scores['f0']>().toEqualTypeOf<number | undefined>();
  });

  it('Profile 带 restDays 与待生效设置，不再有 trainingDays', () => {
    expectTypeOf<Profile>().toEqualTypeOf<{
      startDate: string;
      restDays: number;
      pendingRestDays?: number;
      pendingMinutes?: number;
      pendingFrom?: string;
      minutes: number;
      goals: string[];
    }>();
    expectTypeOf<Profile>().not.toHaveProperty('trainingDays');
    expectTypeOf<Profile['restDays']>().toEqualTypeOf<number>();
    expectTypeOf<Profile['pendingRestDays']>().toEqualTypeOf<
      number | undefined
    >();
    expectTypeOf<Profile['pendingMinutes']>().toEqualTypeOf<
      number | undefined
    >();
    expectTypeOf<Profile['pendingFrom']>().toEqualTypeOf<string | undefined>();
  });

  it('Plan 为轮→周→天三层：weeks: PlanWeek[]，不再有扁平 days/trainingDays', () => {
    expectTypeOf<Plan>().toEqualTypeOf<{
      round: number;
      generatedAt: number;
      minutes: number;
      restDays: number;
      startDate: string;
      scores: Scores;
      weeks: PlanWeek[];
      missed: string[];
      practiced: string[];
      pendingRecordings?: string[];
      finishedAt?: number;
      replannedAt?: number;
    }>();
    expectTypeOf<Plan['pendingRecordings']>().toEqualTypeOf<
      string[] | undefined
    >();
    expectTypeOf<Plan['weeks']>().toEqualTypeOf<PlanWeek[]>();
    expectTypeOf<Plan['missed']>().toEqualTypeOf<string[]>();
    expectTypeOf<Plan['practiced']>().toEqualTypeOf<string[]>();
    expectTypeOf<Plan['restDays']>().toEqualTypeOf<number>();
    expectTypeOf<Plan>().not.toHaveProperty('days');
    expectTypeOf<Plan>().not.toHaveProperty('trainingDays');
    expectTypeOf<Plan['finishedAt']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Plan['replannedAt']>().toEqualTypeOf<number | undefined>();
  });

  it('PlanWeek 是轮内的一周：week + days: PlanDay[]', () => {
    expectTypeOf<PlanWeek>().toEqualTypeOf<{
      week: number;
      days: PlanDay[];
    }>();
    expectTypeOf<PlanWeek['week']>().toEqualTypeOf<number>();
    expectTypeOf<PlanWeek['days']>().toEqualTypeOf<PlanDay[]>();
  });

  it('PlanDay 带 date/dayIndex/items/locked，不再带 week', () => {
    expectTypeOf<PlanDay>().toEqualTypeOf<{
      date: string;
      dayIndex: number;
      items: DayItem[];
      locked?: boolean;
    }>();
    expectTypeOf<PlanDay['locked']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<PlanDay>().not.toHaveProperty('week');
    expectTypeOf<PlanDay>().not.toHaveProperty('weekIndex');
    expectTypeOf<PlanDay>().not.toHaveProperty('done');
    expectTypeOf<PlanDay>().not.toHaveProperty('replanned');
    expectTypeOf<PlanDay>().not.toHaveProperty('replannedFromDone');
  });

  it('Checkin 带可选轮次归属', () => {
    expectTypeOf<Checkin>().toEqualTypeOf<{
      done: string[];
      note: string;
      at?: number;
      round?: number;
    }>();
    expectTypeOf<Checkin['round']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Checkin>().not.toHaveProperty('week');
  });

  it('Assessment 用 kind 区分基线/复评：基线没有 dayIndex，复评带 dayIndex', () => {
    expectTypeOf<Assessment>().toEqualTypeOf<
      BaselineAssessment | ReviewAssessment
    >();
    expectTypeOf<BaselineAssessment>().toEqualTypeOf<{
      at: number;
      date: string;
      round: number;
      week: number;
      self: Scores;
      f0: number | null;
      goals: string[];
      note: string;
      recording: string;
      kind: 'baseline';
    }>();
    expectTypeOf<ReviewAssessment>().toEqualTypeOf<{
      at: number;
      date: string;
      round: number;
      week: number;
      self: Scores;
      f0: number | null;
      goals: string[];
      note: string;
      recording: string;
      kind: 'review';
      dayIndex: number;
    }>();
    expectTypeOf<Assessment['kind']>().toEqualTypeOf<'baseline' | 'review'>();
    expectTypeOf<BaselineAssessment>().not.toHaveProperty('dayIndex');
    expectTypeOf<ReviewAssessment['dayIndex']>().toEqualTypeOf<number>();
    expectTypeOf<Assessment['round']>().toEqualTypeOf<number>();
    expectTypeOf<Assessment['week']>().toEqualTypeOf<number>();
    expectTypeOf<Assessment>().not.toHaveProperty('weekIndex');
    expectTypeOf<Assessment['f0']>().toEqualTypeOf<number | null>();
    expectTypeOf<Assessment['recording']>().toEqualTypeOf<string>();
  });

  it('Phase 覆盖的训练日改为闭区间 days', () => {
    expectTypeOf<Phase>().toEqualTypeOf<{
      name: string;
      goal: string;
      weights: Partial<Record<CatKey, number>>;
      days: number[];
    }>();
    expectTypeOf<Phase>().not.toHaveProperty('weeks');
  });

  it('RecordingItem 结构', () => {
    expectTypeOf<RecordingItem>().toEqualTypeOf<{
      rel: string;
      round: string;
      week: string;
      size: number;
      mtime: number;
    }>();
    expectTypeOf<RecordingItem['round']>().toEqualTypeOf<string>();
    expectTypeOf<RecordingItem['week']>().toEqualTypeOf<string>();
    expectTypeOf<RecordingItem>().not.toHaveProperty('data');
  });

  it('CourseRecordingItem 在 RecordingItem 上追加课程字段', () => {
    expectTypeOf<CourseRecordingItem>().toEqualTypeOf<{
      rel: string;
      round: string;
      week: string;
      size: number;
      mtime: number;
      roundNo: number;
      date: string;
      dayIndex: number;
      itemId: string;
      savedAt: number;
    }>();
    expectTypeOf<CourseRecordingItem>().toExtend<RecordingItem>();
    expectTypeOf<CourseRecordingItem['roundNo']>().toEqualTypeOf<number>();
    expectTypeOf<CourseRecordingItem['date']>().toEqualTypeOf<string>();
    expectTypeOf<CourseRecordingItem['dayIndex']>().toEqualTypeOf<number>();
    expectTypeOf<CourseRecordingItem['itemId']>().toEqualTypeOf<string>();
    expectTypeOf<CourseRecordingItem['savedAt']>().toEqualTypeOf<number>();
    // round 仍是目录名（string），不是数字轮次号
    expectTypeOf<CourseRecordingItem['round']>().toEqualTypeOf<string>();
    expectTypeOf<CourseRecordingItem>().not.toHaveProperty('data');
  });

  it('RecordingAiAnalysis 与 VFP 分析结果类型形状', () => {
    expectTypeOf<RecordingAiAnalysis>().toEqualTypeOf<{
      rel: string;
      analyzedAt: number;
      result: FemininityAnalysisResult;
    }>();
    expectTypeOf<TimeSegment>().toEqualTypeOf<{
      startSec: number;
      endSec: number;
    }>();
    expectTypeOf<SampleWindow>().toEqualTypeOf<{
      start: number;
      length: number;
    }>();
    expectTypeOf<VadResult>().toEqualTypeOf<{
      sileroSegmentCount: number;
      segments: TimeSegment[];
      discardedBreathLikeCount: number;
      trimmedSegmentCount: number;
      speechSeconds: number;
    }>();
    expectTypeOf<VfpWindowScore>().toEqualTypeOf<{
      startSec: number;
      endSec: number;
      score: number;
    }>();
    expectTypeOf<NaturalnessWindowScore>().toEqualTypeOf<{
      startSec: number;
      endSec: number;
      score: number;
    }>();
    expectTypeOf<CompositeRule>().toEqualTypeOf<
      | 'continuous'
      | 'f0_unavailable'
      | 'pass_boost'
      | 'high_f0_stylized_cap'
      | 'low_f0_natural_cap'
      | 'low_f0_stylized_cap'
      | 'high_f0_male_cap'
    >();
    expectTypeOf<CompositeScore>().toEqualTypeOf<{
      baseScore: number;
      finalScore: number;
      cap: number | null;
      rule: CompositeRule;
      limited: boolean;
      boosted: boolean;
    }>();
    expectTypeOf<F0Summary>().toEqualTypeOf<{
      meanHz: number | null;
      standardDeviationHz: number | null;
      voicedFrameCount: number;
      voicedWindowCount: number;
      windowHz: (number | null)[];
    }>();
    expectTypeOf<FemininityAnalysisResult>().toEqualTypeOf<{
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
    }>();
  });
});
