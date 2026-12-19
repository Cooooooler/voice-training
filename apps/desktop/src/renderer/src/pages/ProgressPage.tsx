import RadarScores from '@/components/charts/RadarScores';
import DimBars from '@/components/DimBars';
import Heatmap, { type HeatCell, type HeatColumn } from '@/components/Heatmap';
import { PaginationBar } from '@/components/PaginationBar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { PageHeader } from '@/components/ui/PageHeader';
import { Progress } from '@/components/ui/progress';
import { SketchLayer } from '@/components/ui/sketch';
import { SpringStagger } from '@/components/ui/SpringMotion';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { vtStore } from '@/lib/store';
import { useTheme } from '@/theme';
import { useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import {
  dayRatio,
  deriveScores,
  globalStats,
  streak,
  todayISO,
} from '@vt/core';
import type { Scores, VTState } from '@vt/shared';
import { useState, type ReactNode } from 'react';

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

const PAGE_SIZE = 15;

function previousScores(state: VTState): Scores | null {
  if (state.assessments.length < 2) return null;
  const prev = state.assessments.at(-2) ?? null;
  if (!prev) return null;
  return deriveScores(prev.self, prev.f0 ? { f0Median: prev.f0 } : null);
}

export default function ProgressPage(): ReactNode {
  // 本页要读 plan / checkins / assessments / scores 四张切片，并且整体喂给 dayRatio/globalStats/streak，
  // 整体订阅比逐字段选择更直接；本页不展示加载态与落盘错误，故不订阅 vtMeta。
  const state = useSelector(vtStore);
  const today = todayISO();
  const navigate = useNavigate();
  const { resolvedTheme: mode } = useTheme();
  const [page, setPage] = useState(1);
  const plan = state.plan;

  if (!plan) {
    return (
      <div>
        <PageHeader title="进度" subTitle="还没有训练路线" />
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
              还没有路线，先去「复评」做基线。
            </p>
            <Button onClick={() => void navigate({ to: '/assess' })}>
              去做基线
            </Button>
          </CardContent>
        </Card>
      </div>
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

  const pageCount = Math.max(1, Math.ceil(dayRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = dayRows.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  return (
    <div>
      <PageHeader
        title="进度"
        subTitle={'12 周 · ' + doneDays + '/' + totalDays + ' 天完整打卡'}
      />
      <SpringStagger className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {totals.map((t) => (
            <Card
              key={t.label}
              className="gap-0 py-3"
              data-testid={'stat-' + t.label}
            >
              <CardContent className="flex flex-col gap-1 px-4">
                <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                  {t.label}
                </span>
                <span className="vt-num text-[calc(20px*var(--vt-font-scale,1))] leading-tight font-semibold text-foreground">
                  {t.value}
                </span>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              12 周打卡热力图
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Heatmap columns={columns} mode={mode} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              五维变化
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-[10px]">
              <div className="grid items-center gap-6 md:grid-cols-[minmax(240px,320px)_1fr]">
                <RadarScores
                  scores={state.scores ?? {}}
                  prev={prevScores}
                  mode={mode}
                />
                <DimBars
                  scores={state.scores ?? {}}
                  prev={prevScores}
                  mode={mode}
                />
              </div>
              <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
                {state.assessments.length
                  ? '来自 ' +
                    state.assessments.length +
                    ' 次评估；分数越低，未来两周该维度的练习权重越高。'
                  : null}
              </p>
              {state.assessments.length ? null : (
                <Empty className="border-0 p-0 md:p-0">
                  <EmptyHeader>
                    <EmptyDescription className="text-[calc(12px*var(--vt-font-scale,1))] leading-relaxed">
                      还没有评估记录。
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              逐日明细
            </CardTitle>
          </CardHeader>
          <CardContent>
            {dayRows.length === 0 ? (
              <Empty className="border-0 p-0 md:p-0">
                <EmptyHeader>
                  <EmptyDescription className="text-[calc(13px*var(--vt-font-scale,1))]">
                    还没有排期。
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-3">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        日期
                      </TableHead>
                      <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        周次
                      </TableHead>
                      <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        阶段
                      </TableHead>
                      <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        完成项
                      </TableHead>
                      <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        进度
                      </TableHead>
                      <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        分钟
                      </TableHead>
                      <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                        备注
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageRows.map((r) => (
                      <TableRow key={r.date}>
                        <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
                          {r.date === today ? r.date + ' · 今天' : r.date}
                        </TableCell>
                        <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
                          {'W' + r.week}
                        </TableCell>
                        <TableCell className="text-[calc(13px*var(--vt-font-scale,1))]">
                          {r.phase || '—'}
                        </TableCell>
                        <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
                          {r.total ? r.done + '/' + r.total : '—'}
                        </TableCell>
                        <TableCell>
                          {r.total ? (
                            <Progress
                              value={Math.round(r.ratio * 100)}
                              aria-label="进度"
                              aria-valuenow={Math.round(r.ratio * 100)}
                              className="w-24"
                            />
                          ) : (
                            <span className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
                          {r.minutes ? r.minutes + '′' : '—'}
                        </TableCell>
                        <TableCell className="text-[calc(13px*var(--vt-font-scale,1))] whitespace-normal">
                          {r.note || '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <PaginationBar
                  page={currentPage}
                  pageCount={pageCount}
                  onPageChange={setPage}
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              每周为什么这样排
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3">
              {plan.weeks.map((w) => (
                <div
                  key={w.index}
                  className="vt-sketch-host vt-sketch-ink-border relative border-0 pl-3"
                >
                  <SketchLayer
                    shape="line"
                    vertical
                    at={0}
                    inset={0}
                    roughness={0.85}
                  />
                  <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] font-semibold text-foreground">
                    W{w.index} · {w.phase}
                  </p>
                  <p className="m-0 mt-0.5 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
                    {w.why}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </SpringStagger>
    </div>
  );
}
