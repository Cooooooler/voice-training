import { describe, expectTypeOf, it } from 'vitest';
import type {
  Assessment,
  Checkin,
  DayItem,
  Done,
  Fail,
  Plan,
  PlanDay,
  PlanWeek,
  Profile,
  RecordingItem,
  Res,
  ScoreKey,
  Scores,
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
      week: string;
      name: string;
      data: Uint8Array;
    }>();
    expectTypeOf(api.rec.save).returns.toEqualTypeOf<
      Promise<Res<{ rel: string; bytes: number }>>
    >();

    expectTypeOf(api.rec.remove).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(api.rec.remove).returns.toEqualTypeOf<Promise<Res>>();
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

  it('window.setTitleBarTheme', () => {
    expectTypeOf(api.window.setTitleBarTheme)
      .parameter(0)
      .toEqualTypeOf<'light' | 'dark'>();
    expectTypeOf(api.window.setTitleBarTheme).parameters.toEqualTypeOf<
      ['light' | 'dark']
    >();
    expectTypeOf(api.window.setTitleBarTheme).returns.toEqualTypeOf<
      Promise<Res>
    >();
    expectTypeOf<'auto'>().not.toExtend<
      Parameters<VTApi['window']['setTitleBarTheme']>[0]
    >();
  });
});

describe('VTState 与核心数据模型', () => {
  it('VTState 关键字段及其可空性', () => {
    expectTypeOf<VTState>().toHaveProperty('v').toEqualTypeOf<number>();
    expectTypeOf<VTState>().toHaveProperty('createdAt').toEqualTypeOf<number>();
    expectTypeOf<VTState>().toHaveProperty('profile').toEqualTypeOf<Profile>();
    expectTypeOf<VTState>().toHaveProperty('plan').toEqualTypeOf<Plan | null>();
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

  it('VTState 不持久化录音索引', () => {
    expectTypeOf<VTState>().not.toHaveProperty('recordings');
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

  it('Plan / PlanWeek / PlanDay', () => {
    expectTypeOf<Plan>().toEqualTypeOf<{
      generatedAt: number;
      minutes: number;
      trainingDays: number[];
      startDate: string;
      scores: Scores;
      weeks: PlanWeek[];
      replannedAt?: number;
    }>();
    expectTypeOf<PlanWeek>().toEqualTypeOf<{
      index: number;
      phase: string;
      goal: string;
      why: string;
      days: PlanDay[];
    }>();
    expectTypeOf<PlanDay>().toEqualTypeOf<{
      date: string;
      weekIndex: number;
      items: DayItem[];
      done?: boolean;
      replanned?: boolean;
      replannedFromDone?: boolean;
    }>();
  });

  it('Assessment 结构', () => {
    expectTypeOf<Assessment>().toEqualTypeOf<{
      at: number;
      date: string;
      weekIndex: number;
      self: Scores;
      f0: number | null;
      goals: string[];
      note: string;
      recording: string;
    }>();
    expectTypeOf<Assessment['f0']>().toEqualTypeOf<number | null>();
    expectTypeOf<Assessment['recording']>().toEqualTypeOf<string>();
  });

  it('RecordingItem 结构', () => {
    expectTypeOf<RecordingItem>().toEqualTypeOf<{
      rel: string;
      week: string;
      size: number;
      mtime: number;
    }>();
    expectTypeOf<RecordingItem>().not.toHaveProperty('data');
  });
});
