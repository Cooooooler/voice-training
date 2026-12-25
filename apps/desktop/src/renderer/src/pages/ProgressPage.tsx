import DimBars from '@/components/DimBars';
import type { HeatCell } from '@/components/Heatmap';
import { PaginationBar } from '@/components/PaginationBar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { PageHeader } from '@/components/ui/PageHeader';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { cn } from '@/lib/cn';
import { vtStore } from '@/lib/store';
import { useTheme } from '@/theme';
import { useNavigate } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { deriveScores, phaseOf, PHASES, ROUND_DAYS } from '@vt/core/curriculum';
import {
  completedDays,
  dayRatio,
  globalStats,
  heatYear,
  missedInWeek,
  streak,
  todayISO,
  weeklyAllowance,
  weekOf,
} from '@vt/core/selectors';
import type { Scores, VTState } from '@vt/shared';
import { LoaderCircle } from 'lucide-react';
import {
  lazy,
  Suspense,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

const Heatmap = lazy(() => import('@/components/Heatmap'));
const RadarScores = lazy(() => import('@/components/charts/RadarScores'));

/** 逐日明细一行：一个训练日的完成情况与当天备注（date 做 rowKey） */
interface DayRow {
  date: string;
  dayIndex: number;
  week: number;
  phase: string;
  done: number;
  total: number;
  ratio: number;
  minutes: number;
  note: string;
}

const PAGE_SIZE = 15;

function ChartLoading({
  label,
  style,
  className,
}: Readonly<{
  label: string;
  style?: CSSProperties;
  className?: string;
}>): ReactNode {
  return (
    <div
      role="status"
      aria-live="polite"
      style={style}
      className={cn(
        'flex w-full items-center justify-center gap-2 text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground',
        className,
      )}
    >
      <span aria-hidden="true" className="inline-flex animate-spin">
        <LoaderCircle aria-hidden="true" className="size-4" />
      </span>
      {label}
    </div>
  );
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
  const state = useSelector(vtStore);
  const today = todayISO();
  const navigate = useNavigate();
  const { resolvedTheme: mode } = useTheme();
  const [page, setPage] = useState(1);
  // 逐日明细的周筛选：'all' 表示不筛选，否则为日历周分组键
  const [weekFilter, setWeekFilter] = useState<'all' | number>('all');
  const plan = state.plan;

  if (!plan) {
    return (
      <div>
        <PageHeader title="进度" subTitle="还没有训练路线" />
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
              还没有路线，先去「基线」做基线。
            </p>
            <Button onClick={() => void navigate({ to: '/assess' })}>
              去做基线
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // 最近一年的日历格：每列一个自然周（周一..周日），未来用热力图的缺格占位。
  // 列同时带 key/week/label：Heatmap 组件本任务未迁移，结构上兼容新旧两种列类型。
  const columns = heatYear(state, today).map((col) => ({
    key: col.key,
    week: col.week,
    label: col.label,
    cells: col.cells.map((cell, row): HeatCell => {
      const id = `${col.key}-${row}`;
      if (!cell) {
        return {
          id,
          date: null,
          done: 0,
          total: 0,
          ratio: 0,
          today: false,
          kind: 'idle',
        };
      }
      return {
        id,
        date: cell.date,
        done: cell.done,
        total: cell.total,
        ratio: cell.ratio,
        today: cell.today,
        kind: cell.kind,
      };
    }),
  }));
  const heatmapCols = Math.max(1, columns.length);
  const heatmapRows = Math.max(
    1,
    columns.reduce((max, col) => Math.max(max, col.cells.length), 0),
  );
  const heatmapAspectRatio = heatmapCols + ' / ' + (heatmapRows + 1.5);

  const prevScores = previousScores(state);

  const stats = globalStats(state);
  // 按轮 → 周 → 天摊平，每一行带上所属 PlanWeek 的周号
  const weekEntries = plan.weeks.flatMap((w) =>
    w.days.map((d) => ({ week: w.week, day: d })),
  );
  const dayRows: DayRow[] = weekEntries.map(({ week, day: d }) => {
    const done = state.checkins[d.date]?.done ?? [];
    return {
      date: d.date,
      dayIndex: d.dayIndex,
      week,
      phase: phaseOf(d.dayIndex).name,
      done: d.items.filter((it) => done.includes(it.id)).length,
      total: d.items.length,
      ratio: dayRatio(state, d),
      minutes: d.items.reduce((a, b) => a + b.min, 0),
      note: state.checkins[d.date]?.note ?? '',
    };
  });
  const doneDays = dayRows.filter((r) => r.ratio >= 1).length;
  const completedCount = completedDays(state);
  const allowance = weeklyAllowance(plan);
  const missed = missedInWeek(plan, weekOf(plan, today));

  const remainder = {
    label: '本轮余量',
    value: '本周可休息 ' + allowance + ' 天 · 本周未完成 ' + missed,
  };
  const totals = [
    { label: '完整打卡天数', value: doneDays + '/' + ROUND_DAYS },
    { label: '练习项完成', value: stats.done + '/' + stats.total },
    { label: '累计训练分钟', value: stats.minutes },
    { label: '当前连续天数', value: streak(state) },
  ];

  // 「为什么这样排」按阶段分组，组内再按日历周列出已排定的训练日
  const phaseGroups = PHASES.map((phase) => {
    const entries = weekEntries.filter(
      ({ day }) =>
        day.dayIndex >= phase.days[0] && day.dayIndex <= phase.days[1],
    );
    const weeks = [...new Set(entries.map((e) => e.week))].map((week) => {
      const inWeek = entries.filter((e) => e.week === week).map((e) => e.day);
      const first = inWeek[0];
      const last = inWeek.at(-1) ?? first;
      return {
        week,
        first,
        last,
      };
    });
    return { phase, weeks };
  }).filter((group) => group.weeks.length > 0);

  // 周筛选：只列出本轮已排定的日历周
  const weekOptions = [...new Set(dayRows.map((r) => r.week))];
  const rowsInWeek =
    weekFilter === 'all'
      ? dayRows
      : dayRows.filter((r) => r.week === weekFilter);
  const pageCount = Math.max(1, Math.ceil(rowsInWeek.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = rowsInWeek.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const onWeekChange = (value: string): void => {
    setWeekFilter(value === 'all' ? 'all' : Number(value));
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="进度"
        subTitle={
          // 100 天只数训练日（休息日不占 dayIndex）；只统计完成练习并提交复评的日子
          '第 ' +
          plan.round +
          ' 轮 · 已完成 ' +
          completedCount +
          ' 天，还有 ' +
          (ROUND_DAYS - completedCount) +
          ' 天课程哦'
        }
      />
      <SpringStagger className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card
            className="col-span-2 gap-0 py-3 lg:col-span-4"
            data-testid={'stat-' + remainder.label}
          >
            <CardContent className="flex flex-col gap-1 px-4">
              <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                {remainder.label}
              </span>
              <span className="vt-num text-[calc(20px*var(--vt-font-scale,1))] leading-tight font-semibold text-foreground">
                {remainder.value}
              </span>
            </CardContent>
          </Card>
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
          <CardContent>
            <Suspense
              fallback={
                <ChartLoading
                  label="正在加载热力图…"
                  style={{ aspectRatio: heatmapAspectRatio }}
                />
              }
            >
              <Heatmap columns={columns} mode={mode} />
            </Suspense>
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
                <Suspense
                  fallback={
                    <ChartLoading
                      label="正在加载五维雷达图…"
                      className="min-h-[290px]"
                    />
                  }
                >
                  <RadarScores
                    scores={state.scores ?? {}}
                    prev={prevScores}
                    mode={mode}
                  />
                </Suspense>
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
                    ' 次评估；分数越低，下一次生成的练习里该维度权重越高。'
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
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              逐日明细
            </CardTitle>
            <Select value={String(weekFilter)} onValueChange={onWeekChange}>
              <SelectTrigger
                aria-label="按周筛选"
                className="w-[160px] text-[calc(13px*var(--vt-font-scale,1))]"
              >
                <SelectValue placeholder="按周筛选" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">全部周</SelectItem>
                  {weekOptions.map((w) => (
                    <SelectItem key={w} value={String(w)}>
                      {'W' + w}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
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
                        训练日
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
                          {'第 ' + r.dayIndex + ' 天'}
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
              {phaseGroups.map(({ phase, weeks }) => (
                <div
                  key={phase.name}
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
                    {phase.name}
                  </p>
                  <p className="m-0 mt-0.5 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
                    {phase.goal}
                  </p>
                  <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                    {weeks.map(({ week, first, last }) => (
                      <li
                        key={week}
                        className="vt-num text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground"
                      >
                        {'W' +
                          week +
                          ' · 第 ' +
                          first.dayIndex +
                          (last.dayIndex === first.dayIndex
                            ? ''
                            : '–' + last.dayIndex) +
                          ' 天 · ' +
                          first.date +
                          (last.date === first.date ? '' : '–' + last.date)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </SpringStagger>
    </div>
  );
}
