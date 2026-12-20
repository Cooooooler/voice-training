import {
  DirectionalTransition,
  startDirectionalTransition,
} from '@/components/ui/Motion';
import { PageHeader } from '@/components/ui/PageHeader';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { newRound, vtMeta, vtStore } from '@/lib/store';
import { DateNav } from '@/pages/today/DateNav';
import { DayActions } from '@/pages/today/DayActions';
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
import { useSelector } from '@tanstack/react-store';
import {
  currentDay,
  dayDone,
  forcedRest,
  restReminder,
  roundFinished,
  todayISO,
  weeklyAllowance,
} from '@vt/core';
import type { Plan, PlanDay, VTState } from '@vt/shared';
import {
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';

interface DayBodyProps {
  state: VTState;
  day: PlanDay | null;
  locked: boolean;
  forcedView: boolean;
  timingId: string | null;
  setTimingId: Dispatch<SetStateAction<string | null>>;
  next?: { dayIndex: number; date: string };
}

/** 主体练习区：锁定日只读、强制休息卡、可练习卡或没有课时的空态 */
function DayBody({
  state,
  day,
  locked,
  forcedView,
  timingId,
  setTimingId,
  next,
}: Readonly<DayBodyProps>): ReactNode {
  if (!day) return <NoTaskCard next={next} />;
  if (locked) return <LockedDayList state={state} day={day} />;
  if (forcedView) return <ForcedRestCard />;
  return (
    <DayExercises
      state={state}
      day={day}
      timingId={timingId}
      onToggleTimer={(id) => setTimingId((cur) => (cur === id ? null : id))}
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
  const today = todayISO();
  // null 表示跟随「今天该做的那一天」；非 null 表示用户翻到了某个可见的历史/当前日
  const [picked, setPicked] = useState<string | null>(null);
  const [timingId, setTimingId] = useState<string | null>(null);

  const plan = state.plan;
  const { day, future, pending, todayReviewed } = pickDay(
    state,
    plan,
    picked,
    today,
  );

  const goDate = (d: string): void => {
    const direction = day && d < day.date ? 'nav-back' : 'nav-forward';
    startDirectionalTransition(direction, () => {
      setTimingId(null);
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
      <PageHeader
        title="今日"
        subTitle={subTitle}
        extra={
          day && !locked && !forcedView ? <DayActions day={day} /> : undefined
        }
      />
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
              timingId={timingId}
              setTimingId={setTimingId}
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
