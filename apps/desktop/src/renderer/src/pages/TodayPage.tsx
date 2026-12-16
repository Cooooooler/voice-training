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

/** 今日：日期头 + 周横幅 + 练习卡 + 本日操作 + 备注 + 安全红线（对齐旧 public/app.js 的 renderToday） */
export default function TodayPage(): ReactNode {
  // 本页要读 plan / checkins / scores 里的多张切片，整体订阅比逐字段选择更省心；
  // 加载态与错误单独放在 vtMeta 里，写盘失败不会让整页重渲染。
  const state = useStore(vtStore);
  const loading = useStore(vtMeta, (m) => m.loading);
  const error = useStore(vtMeta, (m) => m.error);
  const today = todayISO();
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const { token } = theme.useToken();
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

  const safetyPanel = (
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

  const errorBar = error ? (
    <Alert type="error" showIcon message={error} />
  ) : null;

  if (loading) {
    return (
      <PageContainer title="今日">
        <div className="flex flex-col gap-3">
          {errorBar}
          <div role="status" aria-label="加载中">
            <Skeleton active paragraph={{ rows: 6 }} />
          </div>
        </div>
      </PageContainer>
    );
  }

  if (!plan) {
    return (
      <PageContainer title="今日" subTitle="还没有训练路线">
        <div className="flex flex-col gap-3">
          {errorBar}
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
          {safetyPanel}
        </div>
      </PageContainer>
    );
  }

  const prevDate = nextTrainingDate(plan, viewDate, -1);
  const nextDate = nextTrainingDate(plan, viewDate, 1);
  const firstDate = plan.weeks[0]?.days[0]?.date ?? '';
  let nextAfter: string | null = null;
  for (const w of plan.weeks) {
    for (const d of w.days) {
      if (d.date > viewDate) {
        nextAfter = d.date;
        break;
      }
    }
    if (nextAfter) break;
  }

  const week = day ? plan.weeks[day.weekIndex - 1] : null;
  const doneN = day
    ? day.items.filter((it) => isDone(state, day.date, it.id)).length
    : 0;
  const totalMin = day ? day.items.reduce((a, b) => a + b.min, 0) : 0;

  return (
    <PageContainer
      title="今日"
      subTitle={
        day && week ? '第 ' + day.weekIndex + ' 周 · ' + week.phase : '休息日'
      }
      extra={
        day ? (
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
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {errorBar}

        <div className="flex items-center gap-[10px]">
          <Button
            title="前一天"
            disabled={!prevDate}
            onClick={() => {
              if (prevDate) goDate(prevDate);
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
                ? doneN +
                  '/' +
                  day.items.length +
                  ' 项 · 约 ' +
                  totalMin +
                  ' 分钟'
                : '休息日'}
            </div>
          </div>
          <Button
            title="后一天"
            disabled={!nextDate}
            onClick={() => {
              if (nextDate) goDate(nextDate);
            }}
          >
            ›
          </Button>
        </div>

        {day ? (
          <>
            {week ? (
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
            ) : null}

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
                  onTimerToggle={() =>
                    setTimingId((cur) => (cur === it.id ? null : it.id))
                  }
                  onTimerFinish={() => {
                    toggleItem(day.date, it.id, true);
                    message.success('这一项时间到，自动打了勾');
                  }}
                />
              );
            })}
          </>
        ) : (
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
                    if (nextAfter) goDate(nextAfter);
                  }}
                >
                  跳到 {nextAfter} 的安排
                </Button>
              </div>
            ) : null}
          </Card>
        )}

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

        {safetyPanel}
      </div>
    </PageContainer>
  );
}
