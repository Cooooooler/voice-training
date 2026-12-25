import {
  DirectionalTransition,
  startDirectionalTransition,
} from '@/components/ui/Motion';
import { PageHeader } from '@/components/ui/PageHeader';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { toast } from '@/components/ui/toast';
import { useCourseRecorder } from '@/hooks/useCourseRecorder';
import {
  courseRecordingNaming,
  errorText,
  type CourseSession,
} from '@/lib/course-recording';
import { setPendingRecordFocus } from '@/lib/record-focus';
import {
  completeCourseRecording,
  courseRecordingsStore,
  newRound,
  refreshCourseRecordings,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { DateNav } from '@/pages/today/DateNav';
import { DayExercises } from '@/pages/today/DayExercises';
import { ErrorBar } from '@/pages/today/ErrorBar';
import { ForcedRestCard } from '@/pages/today/ForcedRestCard';
import { LoadingView } from '@/pages/today/LoadingView';
import { LockedDayList } from '@/pages/today/LockedDayList';
import { NoPlanView } from '@/pages/today/NoPlanView';
import { NoTaskCard } from '@/pages/today/NoTaskCard';
import { NoteCard } from '@/pages/today/NoteCard';
import { ReviewEntry } from '@/pages/today/ReviewEntry';
import { RoundCompleteCard } from '@/pages/today/RoundCompleteCard';
import { SafetyPanel } from '@/pages/today/SafetyPanel';
import {
  daySubTitle,
  neighborDates,
  reviewedToday,
  visibleDays,
} from '@/pages/today/plan';
import { useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { EX_BY_ID } from '@vt/core/curriculum';
import {
  currentDay,
  dayDone,
  forcedRest,
  restReminder,
  roundFinished,
  todayISO,
  weeklyAllowance,
} from '@vt/core/selectors';
import type { Plan, PlanDay, VTState } from '@vt/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface DayBodyProps {
  state: VTState;
  day: PlanDay | null;
  locked: boolean;
  forcedView: boolean;
  session: CourseSession | null;
  onTimerToggle: (id: string) => void;
  onTimerFinish: (id: string) => void;
  onViewRecording: (itemId: string) => void;
  next?: { dayIndex: number; date: string };
}

/** 主体练习区：锁定日只读、强制休息卡、可练习卡或没有课时的空态 */
function DayBody({
  state,
  day,
  locked,
  forcedView,
  session,
  onTimerToggle,
  onTimerFinish,
  onViewRecording,
  next,
}: Readonly<DayBodyProps>): ReactNode {
  if (!day) return <NoTaskCard next={next} />;
  if (locked) return <LockedDayList state={state} day={day} />;
  if (forcedView) return <ForcedRestCard />;
  return (
    <DayExercises
      state={state}
      day={day}
      session={session}
      onTimerToggle={onTimerToggle}
      onTimerFinish={onTimerFinish}
      onViewRecording={onViewRecording}
    />
  );
}

/** 当前查看的训练日：优先用户翻到的可见日，其次是今天待完成日 / 今天已复评日 */
function pickDay(
  state: VTState,
  plan: Plan | null,
  picked: string | null,
  today: string,
): {
  day: PlanDay | null;
  future: boolean;
  pending: PlanDay | null;
  todayReviewed: PlanDay | null;
} {
  const pending = currentDay(state);
  // pending 落在将来 = 今天没有课：不能提前查看/勾选/完成未来的训练日
  const future = pending !== null && pending.date > today;
  // 今天已全部练完并提交过复评：默认回到今天这一天继续练习/再次复评
  const todayReviewed = plan
    ? reviewedToday(plan, state.assessments, today)
    : null;
  const current = pending && !future ? pending : todayReviewed;
  const visible = plan ? visibleDays(plan, today) : [];
  const pickedDay = picked
    ? (visible.find((d) => d.date === picked) ?? null)
    : null;
  return { day: pickedDay ?? current, future, pending, todayReviewed };
}

/** 今日页派生展示态：可操作/只读、强制休息、休息提醒与副标题集中算好 */
function todayView(
  state: VTState,
  plan: Plan,
  day: PlanDay | null,
  today: string,
  todayReviewed: PlanDay | null,
  future: boolean,
) {
  // 今天已复评日以可操作模式展示；其他已锁定日（历史回看）仍只读
  const operableToday =
    todayReviewed !== null && day?.date === today && day?.locked === true;
  const locked = day?.locked === true && !operableToday;
  const backlog = day !== null && !locked && day.date < today;
  const neighbors = day
    ? neighborDates(plan, day.date, today)
    : { prev: null, next: null };
  const note = day ? (state.checkins[day.date]?.note ?? '') : '';
  const restToday = day === null && future;
  // 连续练习已满 6 天：今天强制休息，不展示练习内容，也不允许打卡/复评
  const forcedView =
    day !== null && !locked && !operableToday && forcedRest(state, today);
  // 本周已经练满「7 - 休息天数」天：只提醒可以休息，不阻断继续练
  const reminder =
    day !== null &&
    !locked &&
    !operableToday &&
    !forcedView &&
    restReminder(state, today);
  const weekQuota = 7 - weeklyAllowance(plan);
  // 强制休息日不展示当天的打卡/练习，只留强制休息卡；历史只读回看不受影响
  const showDay = day !== null && !forcedView;
  let subTitle = '暂无待完成的训练日';
  if (day) subTitle = forcedView ? '今天强制休息' : daySubTitle(day);
  else if (restToday) subTitle = '今天没有安排练习';
  return {
    locked,
    backlog,
    neighbors,
    note,
    forcedView,
    reminder,
    weekQuota,
    showDay,
    subTitle,
  };
}

/** 今日：可操作的当天训练日（或历史只读回看）+ 复评入口 + 备注 + 安全红线。 */
export default function TodayPage(): ReactNode {
  // 本页要读 plan / checkins 里的多张切片，整体订阅比逐字段选择更省心；
  // 加载态与错误单独放在 vtMeta 里，写盘失败不会让整页重渲染。
  const state = useSelector(vtStore);
  const loading = useSelector(vtMeta, (m) => m.loading);
  const error = useSelector(vtMeta, (m) => m.error);
  const navigate = useNavigate();
  const today = todayISO();
  // null 表示跟随「今天该做的那一天」；非 null 表示用户翻到了某个可见的历史/当前日
  const [picked, setPicked] = useState<string | null>(null);
  // 今日页唯一计时会话：同一时刻只允许一项处于 starting / recording / saving
  const [session, setSession] = useState<CourseSession | null>(null);
  // 同步镜像：异步回调与防重入判断读它，避免闭包里的旧 state
  const sessionRef = useRef<CourseSession | null>(null);
  const finishHandledRef = useRef(false);
  const unmountedRef = useRef(false);
  const startedRef = useRef<{
    date: string;
    dayIndex: number;
    itemId: string;
    title: string;
    plan: Plan;
  } | null>(null);
  const recorder = useCourseRecorder({
    onError: (error) => {
      // 录音器异常：与提前结束同样丢弃，不能留着倒计时空跑
      sessionRef.current = null;
      startedRef.current = null;
      finishHandledRef.current = false;
      setSession(null);
      toast.error('录音器出错：' + errorText(error) + '，本次录音未保存');
    },
  });
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  const plan = state.plan;
  const { day, future, pending, todayReviewed } = pickDay(
    state,
    plan,
    picked,
    today,
  );

  const readSession = (): CourseSession | null => sessionRef.current;
  const updateSession = (next: CourseSession | null): void => {
    sessionRef.current = next;
    setSession(next);
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      // 离开今日页按提前结束处理：停 recorder、丢弃切片与麦克风（不弹确认、不落盘）
      recorderRef.current.discard();
      sessionRef.current = null;
      finishHandledRef.current = false;
    };
  }, []);

  // 窗口关闭 / 刷新同样丢弃正在录的音频，不产生保存请求
  useEffect(() => {
    const onUnload = (): void => {
      recorderRef.current.discard();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  /** 自然结束：等 recorder 交齐 Blob → 落盘 → 课程录音账本确认后打勾 */
  const finishSave = async (itemId: string, blob: Blob): Promise<void> => {
    const info = startedRef.current;
    try {
      if (!info) throw new Error('缺少本次计时的训练日信息');
      if (blob.size === 0) {
        toast.error('没有录到声音，本次未保存');
        return;
      }
      const data = new Uint8Array(await blob.arrayBuffer());
      if (data.byteLength === 0) {
        toast.error('没有录到声音，本次未保存');
        return;
      }
      if (unmountedRef.current) return;
      const naming = courseRecordingNaming(
        info.plan,
        info.date,
        info.dayIndex,
        itemId,
        info.title,
        new Date(),
      );
      const saved = await window.vt.rec.courseSave({
        round: naming.round,
        week: naming.week,
        date: info.date,
        dayIndex: info.dayIndex,
        itemId,
        name: naming.name,
        data,
      });
      if (!saved.ok) {
        toast.error('录音保存失败：' + saved.error + '，这一项未打勾');
        return;
      }
      if (unmountedRef.current) return;
      await completeCourseRecording(info.date, itemId, saved.rel);
      if (unmountedRef.current) return;
      toast.success('计时结束，录音已保存，并已自动打勾');
    } catch (error) {
      if (!unmountedRef.current) {
        toast.error('录音保存失败：' + errorText(error) + '，这一项未打勾');
      }
    } finally {
      finishHandledRef.current = false;
      startedRef.current = null;
      if (!unmountedRef.current) updateSession(null);
      else sessionRef.current = null;
    }
  };

  /** 开始一项：先申请麦克风并启动 recorder，成功后才让倒计时开始 */
  const startSession = async (
    itemId: string,
    target: PlanDay,
  ): Promise<void> => {
    if (sessionRef.current || !plan) return;
    finishHandledRef.current = false;
    updateSession({ itemId, phase: 'starting' });
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const cur = readSession();
      if (unmountedRef.current || cur?.itemId !== itemId) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      recorderRef.current.start(stream);
      startedRef.current = {
        date: target.date,
        dayIndex: target.dayIndex,
        itemId,
        title: EX_BY_ID[itemId]?.title ?? itemId,
        plan,
      };
      updateSession({ itemId, phase: 'recording' });
    } catch (error) {
      if (stream) for (const track of stream.getTracks()) track.stop();
      recorderRef.current.discard();
      updateSession(null);
      if (!unmountedRef.current) {
        toast.error('拿不到麦克风：' + errorText(error) + '，无法开始计时');
      }
    }
  };

  /** 提前结束：丢弃全部切片与 Blob、释放麦克风，不落盘、不勾选 */
  const endEarly = (): void => {
    recorderRef.current.discard();
    startedRef.current = null;
    finishHandledRef.current = false;
    updateSession(null);
    toast.info('已提前结束，本次录音未保存');
  };

  const onTimerToggle = (itemId: string): void => {
    const cur = readSession();
    if (cur) {
      if (cur.itemId === itemId && cur.phase === 'recording') endEarly();
      return;
    }
    if (day) void startSession(itemId, day);
  };

  /** 已完成项：找对应课程录音后去录音页筛选并高亮 */
  const goViewRecording = async (itemId: string): Promise<void> => {
    if (!day || !plan) return;
    const findRel = (): string | undefined =>
      courseRecordingsStore.state.find(
        (r) =>
          r.date === day.date &&
          r.itemId === itemId &&
          r.roundNo === plan.round,
      )?.rel;
    let rel = findRel();
    if (!rel) {
      await refreshCourseRecordings();
      rel = findRel();
    }
    if (!rel) {
      toast.error('没有找到对应的课程录音');
      return;
    }
    setPendingRecordFocus(rel);
    void navigate({ to: '/record', search: { focusRel: rel } });
  };

  /** 倒计时自然归零：只处理一次，进入 saving 并等待 recorder 的最后一片数据 */
  const onTimerFinish = (itemId: string): void => {
    const cur = readSession();
    if (!cur || cur.itemId !== itemId || cur.phase !== 'recording') return;
    if (finishHandledRef.current) return;
    finishHandledRef.current = true;
    updateSession({ itemId, phase: 'saving' });
    recorderRef.current.save((blob) => {
      void finishSave(itemId, blob);
    });
  };

  const goDate = (d: string): void => {
    if (readSession()) return;
    const direction = day && d < day.date ? 'nav-back' : 'nav-forward';
    startDirectionalTransition(direction, () => {
      setPicked(d);
    });
  };

  if (loading) return <LoadingView error={error} />;
  if (!plan) return <NoPlanView error={error} />;

  if (roundFinished(state)) {
    return (
      <div>
        <PageHeader title="今日" subTitle="本轮 100 天已完成" />
        <SpringStagger className="flex flex-col gap-4">
          <ErrorBar error={error} />
          <RoundCompleteCard round={plan.round} onNext={newRound} />
          <SafetyPanel />
        </SpringStagger>
      </div>
    );
  }

  const view = todayView(state, plan, day, today, todayReviewed, future);
  const { locked, backlog, neighbors, note, forcedView } = view;
  const { reminder, weekQuota, showDay, subTitle } = view;

  return (
    <div>
      <PageHeader title="今日" subTitle={subTitle} />
      <SpringStagger className="flex flex-col gap-4">
        <ErrorBar error={error} />
        {backlog ? (
          <Alert>
            <AlertTitle>今天补第 {day!.dayIndex} 天</AlertTitle>
            <AlertDescription>
              这一天排在了过去的日期，今天先把这份练习补上，补完再做复评。
            </AlertDescription>
          </Alert>
        ) : null}
        {reminder ? (
          <Alert>
            <AlertTitle>可以休息一天</AlertTitle>
            <AlertDescription>
              {`本周已经练满 ${weekQuota} 天了，可以休息一天；想继续练也行，今天练了照样计入 100 天。`}
            </AlertDescription>
          </Alert>
        ) : null}
        {showDay && day ? (
          <DateNav
            state={state}
            day={day}
            today={today}
            prevDate={neighbors.prev}
            nextDate={neighbors.next}
            disabled={session !== null}
            onDate={goDate}
          />
        ) : null}
        <DirectionalTransition key={day?.date ?? 'none'}>
          <div className="flex flex-col gap-4">
            <DayBody
              state={state}
              day={day}
              locked={locked}
              forcedView={forcedView}
              session={session}
              onTimerToggle={onTimerToggle}
              onTimerFinish={onTimerFinish}
              onViewRecording={(itemId) => {
                void goViewRecording(itemId);
              }}
              next={
                future && pending
                  ? { dayIndex: pending.dayIndex, date: pending.date }
                  : undefined
              }
            />
            {showDay && day ? (
              <NoteCard viewDate={day.date} note={note} readOnly={locked} />
            ) : null}
            {showDay && day && !locked ? (
              <ReviewEntry allDone={dayDone(state, day)} />
            ) : null}
          </div>
        </DirectionalTransition>
        <SafetyPanel />
      </SpringStagger>
    </div>
  );
}
