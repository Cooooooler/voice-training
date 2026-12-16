import { vtStore } from '@/lib/store';
import {
  PageContainer,
  ProTable,
  type ProColumns,
} from '@ant-design/pro-components';
import { useNavigate } from '@tanstack/react-router';
import { useStore } from '@tanstack/react-store';
import {
  dayRatio,
  deriveScores,
  globalStats,
  streak,
  todayISO,
} from '@vt/core';
import type { Scores, VTState } from '@vt/shared';
import { Button, Card, Progress, Statistic, theme, Typography } from 'antd';
import type { ReactNode } from 'react';
import DimBars from '../components/DimBars';
import Heatmap, { type HeatCell, type HeatColumn } from '../components/Heatmap';
import { HEAT, useTheme } from '../theme';

/** 逐日明细一行：一个训练日的完成情况与当天备注（date 做 rowKey） */
interface DayRow {
  date: string;
  week: number;
  phase: string;
  done: number;
  total: number;
  ratio: number;
  minutes: number;
  note: string;
}

function previousScores(state: VTState): Scores | null {
  if (state.assessments.length < 2) return null;
  const prev = state.assessments.at(-2) ?? null;
  if (!prev) return null;
  return deriveScores(prev.self, prev.f0 ? { f0Median: prev.f0 } : null);
}

export default function ProgressPage(): ReactNode {
  // 本页要读 plan / checkins / assessments / scores 四张切片，并且整体喂给 dayRatio/globalStats/streak，
  // 整体订阅比逐字段选择更直接；本页不展示加载态与落盘错误，故不订阅 vtMeta。
  const state = useStore(vtStore);
  const today = todayISO();
  const navigate = useNavigate();
  const { resolvedTheme: mode } = useTheme();
  const { token } = theme.useToken();
  const heat = HEAT[mode];
  const plan = state.plan;

  if (!plan) {
    return (
      <PageContainer title="进度" subTitle="还没有训练路线">
        <Card>
          <div className="flex flex-col items-start gap-3">
            <Typography.Text type="secondary">
              还没有路线，先去「复评」做基线。
            </Typography.Text>
            <Button
              type="primary"
              onClick={() => void navigate({ to: '/assess' })}
            >
              去做基线
            </Button>
          </div>
        </Card>
      </PageContainer>
    );
  }

  const columns: HeatColumn[] = plan.weeks.map((w) => {
    const cells: HeatCell[] = [];
    for (let i = 0; i < 5; i++) {
      const d = w.days[i];
      const id = `${w.index}-${i}`;
      if (!d) {
        cells.push({
          id,
          date: null,
          done: 0,
          total: 0,
          ratio: 0,
          today: false,
        });
        continue;
      }
      const done = state.checkins[d.date]?.done ?? [];
      cells.push({
        id,
        date: d.date,
        done: d.items.filter((it) => done.includes(it.id)).length,
        total: d.items.length,
        ratio: dayRatio(state, d),
        today: d.date === today,
      });
    }
    return { week: w.index, cells };
  });

  const prevScores = previousScores(state);

  const stats = globalStats(state);
  let doneDays = 0;
  let totalDays = 0;
  plan.weeks.forEach((w) => {
    w.days.forEach((d) => {
      totalDays += 1;
      if (dayRatio(state, d) >= 1) doneDays += 1;
    });
  });

  const totals = [
    { label: '完整打卡天数', value: doneDays + '/' + totalDays },
    { label: '练习项完成', value: stats.done + '/' + stats.total },
    { label: '累计训练分钟', value: stats.minutes },
    { label: '当前连续天数', value: streak(state) },
  ];

  const dayRows: DayRow[] = plan.weeks.flatMap((w) =>
    w.days.map((d) => {
      const done = state.checkins[d.date]?.done ?? [];
      return {
        date: d.date,
        week: w.index,
        phase: w.phase,
        done: d.items.filter((it) => done.includes(it.id)).length,
        total: d.items.length,
        ratio: dayRatio(state, d),
        minutes: d.items.reduce((a, b) => a + b.min, 0),
        note: state.checkins[d.date]?.note ?? '',
      };
    }),
  );

  const dayColumns: ProColumns<DayRow>[] = [
    {
      title: '日期',
      dataIndex: 'date',
      valueType: 'date',
      render: (_, r) => (r.date === today ? r.date + ' · 今天' : r.date),
    },
    {
      title: '周次',
      dataIndex: 'week',
      valueType: 'digit',
      render: (_, r) => 'W' + r.week,
    },
    {
      title: '阶段',
      dataIndex: 'phase',
      render: (_, r) => r.phase || '—',
    },
    {
      title: '完成项',
      dataIndex: 'done',
      valueType: 'digit',
      render: (_, r) => (r.total ? r.done + '/' + r.total : '—'),
    },
    {
      title: '进度',
      dataIndex: 'ratio',
      valueType: 'progress',
      render: (_, r) =>
        r.total ? (
          <Progress
            percent={Math.round(r.ratio * 100)}
            size="small"
            strokeColor={heat.full}
            railColor={heat.track}
          />
        ) : (
          '—'
        ),
    },
    {
      title: '分钟',
      dataIndex: 'minutes',
      valueType: 'digit',
      render: (_, r) => (r.minutes ? r.minutes + '′' : '—'),
    },
    {
      title: '备注',
      dataIndex: 'note',
      render: (_, r) => r.note || '—',
    },
  ];

  return (
    <PageContainer
      title="进度"
      subTitle={'12 周 · ' + doneDays + '/' + totalDays + ' 天完整打卡'}
    >
      <div className="flex flex-col gap-[14px]">
        <Card title="12 周打卡热力图">
          <Heatmap columns={columns} mode={mode} />
        </Card>

        <Card title="五维变化">
          <div className="flex flex-col gap-[10px]">
            <DimBars
              scores={state.scores ?? {}}
              prev={prevScores}
              mode={mode}
            />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {state.assessments.length
                ? '来自 ' +
                  state.assessments.length +
                  ' 次评估；分数越低，未来两周该维度的练习权重越高。'
                : '还没有评估记录。'}
            </Typography.Text>
          </div>
        </Card>

        <Card title="累计">
          <div className="flex flex-wrap gap-[10px]">
            {totals.map((t) => (
              <div
                key={t.label}
                className="min-w-[120px] flex-1 px-3 py-[10px]"
                style={{
                  borderRadius: token.borderRadiusLG,
                  background: token.colorFillQuaternary,
                }}
              >
                <Statistic
                  title={t.label}
                  value={t.value}
                  data-testid={'stat-' + t.label}
                />
              </div>
            ))}
          </div>
        </Card>

        <Card title="逐日明细">
          <ProTable<DayRow>
            ghost
            rowKey="date"
            columns={dayColumns}
            dataSource={dayRows}
            search={false}
            options={false}
            pagination={{ pageSize: 15, showSizeChanger: false }}
            locale={{ emptyText: '还没有排期。' }}
          />
        </Card>

        <Card title="每周为什么这样排">
          <div className="flex flex-col gap-3">
            {plan.weeks.map((w) => (
              <div
                key={w.index}
                className="pl-[10px]"
                style={{
                  borderLeft: '3px solid ' + token.colorBorderSecondary,
                }}
              >
                <Typography.Text strong style={{ fontSize: 12.5 }}>
                  W{w.index} · {w.phase}
                </Typography.Text>
                <Typography.Paragraph
                  type="secondary"
                  style={{ margin: '2px 0 0', fontSize: 13 }}
                >
                  {w.why}
                </Typography.Paragraph>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
