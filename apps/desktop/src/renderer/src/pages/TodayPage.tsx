import {
  DirectionalTransition,
  startDirectionalTransition,
} from '@/components/ui/Motion';
import { PageHeader } from '@/components/ui/PageHeader';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { vtMeta, vtStore } from '@/lib/store';
import { DateNav } from '@/pages/today/DateNav';
import { DayActions } from '@/pages/today/DayActions';
import { DayContent } from '@/pages/today/DayContent';
import { ErrorBar } from '@/pages/today/ErrorBar';
import { LoadingView } from '@/pages/today/LoadingView';
import { NoPlanView } from '@/pages/today/NoPlanView';
import { NoteCard } from '@/pages/today/NoteCard';
import { RestDayCard } from '@/pages/today/RestDayCard';
import { SafetyPanel } from '@/pages/today/SafetyPanel';
import { daySubTitle, findNextAfter } from '@/pages/today/plan';
import { useSelector } from '@tanstack/react-store';
import { findDay, nextTrainingDate, todayISO } from '@vt/core';
import { useState, type ReactNode } from 'react';

/** 今日：日期头 + 周横幅 + 练习卡 + 本日操作 + 备注 + 安全红线（对齐旧 public/app.js 的 renderToday） */
export default function TodayPage(): ReactNode {
  // 本页要读 plan / checkins / scores 里的多张切片，整体订阅比逐字段选择更省心；
  // 加载态与错误单独放在 vtMeta 里，写盘失败不会让整页重渲染。
  const state = useSelector(vtStore);
  const loading = useSelector(vtMeta, (m) => m.loading);
  const error = useSelector(vtMeta, (m) => m.error);
  const today = todayISO();
  const [viewDate, setViewDate] = useState(today);
  const [timingId, setTimingId] = useState<string | null>(null);

  const plan = state.plan;
  const day = findDay(plan, viewDate);
  const note = state.checkins[viewDate]?.note ?? '';

  /** 换日期时顺手收掉正在走的计时，避免离开后还挂着一张「完成」的卡 */
  const goDate = (d: string): void => {
    const direction = d > viewDate ? 'nav-forward' : 'nav-back';
    startDirectionalTransition(direction, () => {
      setTimingId(null);
      setViewDate(d);
    });
  };

  if (loading) return <LoadingView error={error} />;
  if (!plan) return <NoPlanView error={error} />;

  const prevDate = nextTrainingDate(plan, viewDate, -1);
  const nextDate = nextTrainingDate(plan, viewDate, 1);
  const firstDate = plan.weeks[0]?.days[0]?.date ?? '';
  const nextAfter = findNextAfter(plan, viewDate);
  const week = day ? plan.weeks[day.weekIndex - 1] : null;

  return (
    <div>
      <PageHeader
        title="今日"
        subTitle={
          day ? daySubTitle(day, week) : '今天不安排练习，给声音留一点空白'
        }
        extra={day ? <DayActions day={day} /> : undefined}
      />
      <SpringStagger className="flex flex-col gap-4">
        <ErrorBar error={error} />
        <DateNav
          state={state}
          viewDate={viewDate}
          today={today}
          day={day}
          prevDate={prevDate}
          nextDate={nextDate}
          onDate={goDate}
        />
        <DirectionalTransition key={viewDate}>
          <div className="flex flex-col gap-4">
            {day ? (
              <DayContent
                state={state}
                day={day}
                week={week}
                timingId={timingId}
                onToggleTimer={(id) =>
                  setTimingId((cur) => (cur === id ? null : id))
                }
              />
            ) : (
              <RestDayCard
                viewDate={viewDate}
                firstDate={firstDate}
                nextAfter={nextAfter}
                onDate={goDate}
              />
            )}
            <NoteCard viewDate={viewDate} note={note} />
          </div>
        </DirectionalTransition>
        <SafetyPanel />
      </SpringStagger>
    </div>
  );
}
