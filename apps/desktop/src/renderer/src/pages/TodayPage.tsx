import {
  clearDay,
  markAll,
  setNote,
  toggleItem,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { PageContainer } from '@ant-design/pro-components';
import { useNavigate } from '@tanstack/react-router';
import { useStore } from '@tanstack/react-store';
import {
  DOW,
  EX_BY_ID,
  SAFETY,
  findDay,
  isDone,
  nextTrainingDate,
  parseISO,
  todayISO,
} from '@vt/core';
import type { Plan, PlanDay, PlanWeek, VTState } from '@vt/shared';
import {
  Alert,
  App,
  Button,
  Card,
  Collapse,
  Input,
  Skeleton,
  Typography,
  theme,
} from 'antd';
import { useState, type ReactNode } from 'react';
import ExerciseCard from '../components/ExerciseCard';

function ErrorBar({ error }: Readonly<{ error: string | null }>): ReactNode {
  return error ? <Alert type="error" showIcon message={error} /> : null;
}

function LoadingView({ error }: Readonly<{ error: string | null }>): ReactNode {
  return (
    <PageContainer title="今日">
      <div className="flex flex-col gap-3">
        <ErrorBar error={error} />
        <output className="block" aria-label="加载中">
          <Skeleton active paragraph={{ rows: 6 }} />
        </output>
      </div>
    </PageContainer>
  );
}

function SafetyPanel(): ReactNode {
  const { token } = theme.useToken();
  return (
    <Collapse
      items={[
        {
          key: 'safety',
          label: '安全红线 · 每次开练前扫一眼',
          children: (
            <ul
              className="m-0 pl-5"
              style={{ color: token.colorTextSecondary }}
            >
              {SAFETY.map((s) => (
                <li key={s} className="mb-[6px]">
                  {s}
                </li>
              ))}
            </ul>
          ),
        },
      ]}
    />
  );
}

function NoPlanView({ error }: Readonly<{ error: string | null }>): ReactNode {
  const navigate = useNavigate();
  return (
    <PageContainer title="今日" subTitle="还没有训练路线">
      <div className="flex flex-col gap-3">
        <ErrorBar error={error} />
        <Card>
          <Typography.Title level={4} style={{ marginTop: 0 }}>
            先花 10 分钟做基线
          </Typography.Title>
          <Typography.Paragraph type="secondary">
            没有基线就没法定制路线。去「复评」页：照着固定文本录一段 → 填 5
            个自评 → 提交，马上生成 12 周训练表。
          </Typography.Paragraph>
          <Button
            type="primary"
            onClick={() => void navigate({ to: '/assess' })}
          >
            去做基线
          </Button>
        </Card>
        <Card>
          <Typography.Text type="secondary">
            基线完成后这里会出现每天的练习。
          </Typography.Text>
        </Card>
        <SafetyPanel />
      </div>
    </PageContainer>
  );
}

function DayActions({ day }: Readonly<{ day: PlanDay }>): ReactNode {
  const { modal } = App.useApp();
  return (
    <div className="flex gap-2">
      <Button onClick={() => markAll(day)}>全部完成</Button>
      <Button
        danger
        onClick={() =>
          modal.confirm({
            title: '清空本日打卡',
            content: '清空 ' + day.date + ' 的打卡？',
            okText: '清空',
            cancelText: '取消',
            okButtonProps: { danger: true },
            onOk: () => clearDay(day.date),
          })
        }
      >
        清空本日
      </Button>
    </div>
  );
}

interface DateNavProps {
  state: VTState;
  viewDate: string;
  today: string;
  day: PlanDay | null;
  prevDate: string | null;
  nextDate: string | null;
  onDate: (d: string) => void;
}

function DateNav({
  state,
  viewDate,
  today,
  day,
  prevDate,
  nextDate,
  onDate,
}: Readonly<DateNavProps>): ReactNode {
  const { token } = theme.useToken();
  const doneN = day
    ? day.items.filter((it) => isDone(state, day.date, it.id)).length
    : 0;
  const totalMin = day ? day.items.reduce((a, b) => a + b.min, 0) : 0;
  return (
    <div className="flex items-center gap-[10px]">
      <Button
        title="前一天"
        disabled={!prevDate}
        onClick={() => {
          if (prevDate) onDate(prevDate);
        }}
      >
        ‹
      </Button>
      <div className="flex-1 text-center">
        <Typography.Text strong style={{ fontSize: 16 }}>
          {viewDate} {DOW[parseISO(viewDate).getDay()]}
          {viewDate === today ? ' · 今天' : ''}
        </Typography.Text>
        <div style={{ fontSize: 12, color: token.colorTextSecondary }}>
          {day
            ? doneN + '/' + day.items.length + ' 项 · 约 ' + totalMin + ' 分钟'
            : '休息日'}
        </div>
      </div>
      <Button
        title="后一天"
        disabled={!nextDate}
        onClick={() => {
          if (nextDate) onDate(nextDate);
        }}
      >
        ›
      </Button>
    </div>
  );
}

function WeekBanner({
  day,
  week,
}: Readonly<{
  day: PlanDay;
  week: PlanWeek;
}>): ReactNode {
  const { token } = theme.useToken();
  return (
    <Card
      variant="outlined"
      style={{ borderLeft: '3px solid ' + token.colorPrimary }}
    >
      <Typography.Text strong>
        第 {day.weekIndex} 周 · {week.phase}
      </Typography.Text>
      <div
        className="mt-1"
        style={{ fontSize: 13, color: token.colorTextSecondary }}
      >
        {week.why}
      </div>
      {day.replanned ? (
        <div
          className="mt-1"
          style={{ fontSize: 12, color: token.colorTextTertiary }}
        >
          （本日练习在你最近一次复评后按新分数重排过）
        </div>
      ) : null}
    </Card>
  );
}

interface DayExercisesProps {
  state: VTState;
  day: PlanDay;
  timingId: string | null;
  onToggleTimer: (id: string) => void;
}

function DayExercises({
  state,
  day,
  timingId,
  onToggleTimer,
}: Readonly<DayExercisesProps>): ReactNode {
  const { message } = App.useApp();
  return (
    <>
      {day.items.map((it) => {
        const ex = EX_BY_ID[it.id];
        if (!ex) return null;
        return (
          <ExerciseCard
            key={it.id}
            ex={ex}
            minutes={it.min}
            done={isDone(state, day.date, it.id)}
            timing={timingId === it.id}
            onDoneChange={(v) => toggleItem(day.date, it.id, v)}
            onTimerToggle={() => onToggleTimer(it.id)}
            onTimerFinish={() => {
              toggleItem(day.date, it.id, true);
              message.success('这一项时间到，自动打了勾');
            }}
          />
        );
      })}
    </>
  );
}

interface DayContentProps {
  state: VTState;
  day: PlanDay;
  week: PlanWeek | null;
  timingId: string | null;
  onToggleTimer: (id: string) => void;
}

function DayContent({
  state,
  day,
  week,
  timingId,
  onToggleTimer,
}: Readonly<DayContentProps>): ReactNode {
  return (
    <>
      {week ? <WeekBanner day={day} week={week} /> : null}
      <DayExercises
        state={state}
        day={day}
        timingId={timingId}
        onToggleTimer={onToggleTimer}
      />
    </>
  );
}

interface RestDayCardProps {
  viewDate: string;
  firstDate: string;
  nextAfter: string | null;
  onDate: (d: string) => void;
}

function RestDayCard({
  viewDate,
  firstDate,
  nextAfter,
  onDate,
}: Readonly<RestDayCardProps>): ReactNode {
  return (
    <Card>
      <Typography.Text type="secondary">
        {viewDate < firstDate ? (
          <>
            计划从 <b>{firstDate}</b> 开始（第一个训练日）。
          </>
        ) : (
          '这一天不是训练日。'
        )}
      </Typography.Text>
      {nextAfter ? (
        <div className="mt-[10px]">
          <Button
            type="primary"
            onClick={() => {
              if (nextAfter) onDate(nextAfter);
            }}
          >
            跳到 {nextAfter} 的安排
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function NoteCard({
  viewDate,
  note,
}: Readonly<{
  viewDate: string;
  note: string;
}>): ReactNode {
  return (
    <Card>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        今日备注：闷 / 挤 / 疼 / 气短 / 感觉不错
      </Typography.Text>
      <Input.TextArea
        rows={3}
        style={{ marginTop: 6 }}
        value={note}
        onChange={(e) => setNote(viewDate, e.target.value)}
        placeholder="疼或哑一定要写下来，下次训练前先看这行。"
      />
    </Card>
  );
}

function findNextAfter(plan: Plan, viewDate: string): string | null {
  for (const w of plan.weeks) {
    for (const d of w.days) {
      if (d.date > viewDate) return d.date;
    }
  }
  return null;
}

function daySubTitle(day: PlanDay | null, week: PlanWeek | null): string {
  return day && week ? '第 ' + day.weekIndex + ' 周 · ' + week.phase : '休息日';
}

/** 今日：日期头 + 周横幅 + 练习卡 + 本日操作 + 备注 + 安全红线（对齐旧 public/app.js 的 renderToday） */
export default function TodayPage(): ReactNode {
  // 本页要读 plan / checkins / scores 里的多张切片，整体订阅比逐字段选择更省心；
  // 加载态与错误单独放在 vtMeta 里，写盘失败不会让整页重渲染。
  const state = useStore(vtStore);
  const loading = useStore(vtMeta, (m) => m.loading);
  const error = useStore(vtMeta, (m) => m.error);
  const today = todayISO();
  const [viewDate, setViewDate] = useState(today);
  const [timingId, setTimingId] = useState<string | null>(null);

  const plan = state.plan;
  const day = findDay(plan, viewDate);
  const note = state.checkins[viewDate]?.note ?? '';

  /** 换日期时顺手收掉正在走的计时，避免离开后还挂着一张「完成」的卡 */
  const goDate = (d: string): void => {
    setTimingId(null);
    setViewDate(d);
  };

  if (loading) return <LoadingView error={error} />;
  if (!plan) return <NoPlanView error={error} />;

  const prevDate = nextTrainingDate(plan, viewDate, -1);
  const nextDate = nextTrainingDate(plan, viewDate, 1);
  const firstDate = plan.weeks[0]?.days[0]?.date ?? '';
  const nextAfter = findNextAfter(plan, viewDate);
  const week = day ? plan.weeks[day.weekIndex - 1] : null;

  return (
    <PageContainer
      title="今日"
      subTitle={daySubTitle(day, week)}
      extra={day ? <DayActions day={day} /> : undefined}
    >
      <div className="flex flex-col gap-3">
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
        <SafetyPanel />
      </div>
    </PageContainer>
  );
}
