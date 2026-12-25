import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingPlayer,
  useRecordingSeekHandlers,
  type RecordingPlayerController,
} from '@/pages/record/RecordingPlayer';
import { useRecordingSources } from '@/pages/record/useRecordingSources';
import type { BaselineAssessment, RecordingItem } from '@vt/shared';
import dayjs from 'dayjs';
import { LineChart, LoaderCircle, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

const NO_SOURCE_ITEMS: readonly RecordingItem[] = [];
const NO_LOADING_RELS: ReadonlySet<string> = new Set();

export interface BaselineRecordingCardProps {
  title?: string;
  emptyText: string;
  /** 基线录音（当前只有一条；多条时全部列出） */
  items: RecordingItem[];
  /** rel → 对应的基线评估（提供轮次、周次、音高、自评与备注） */
  assessmentsByRel?: Record<string, BaselineAssessment>;
  /** 可选：直接注入 rel → objectURL；省略时卡片按 items 自行读取 */
  sources?: Record<string, string>;
  loading: boolean;
  error: string | null;
  onAnalyze: (item: RecordingItem) => void;
  aiAnalyzingRel: string | null;
  aiAnalyzedRels: ReadonlySet<string>;
  onAiAnalyze: (item: RecordingItem) => void;
  highlightRel?: string | null;
}

function aiLabel(analyzing: boolean, analyzed: boolean): string {
  if (analyzing) return '正在ai分析';
  return analyzed ? '查看ai分析' : '进行ai分析';
}

function BaselineRow({
  it,
  assessment,
  player,
  available,
  sourceLoading,
  aiAnalyzing,
  aiAnalyzed,
  onAnalyze,
  onAiAnalyze,
}: Readonly<{
  it: RecordingItem;
  assessment: BaselineAssessment | undefined;
  player: RecordingPlayerController;
  available: boolean;
  sourceLoading: boolean;
  aiAnalyzing: boolean;
  aiAnalyzed: boolean;
  onAnalyze: (item: RecordingItem) => void;
  onAiAnalyze: (item: RecordingItem) => void;
}>): ReactNode {
  const active = player.state.rel === it.rel;
  const seek = useRecordingSeekHandlers(it.rel, player);
  return (
    <li
      className={
        (active ? 'vt-rec-progress ' : '') +
        'flex flex-col gap-1.5 rounded-lg px-2 py-2 text-[calc(13px*var(--vt-font-scale,1))]'
      }
      style={active ? recordingProgressStyle(player.state) : undefined}
      {...(active ? seek : {})}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {assessment ? (
          <span className="vt-num text-muted-foreground">
            {'第 ' + assessment.round + ' 轮'}
          </span>
        ) : null}
        <span className="vt-num">
          {dayjs(it.mtime).format('YYYY-MM-DD HH:mm')}
        </span>
        {assessment?.f0 ? (
          <span className="vt-num">{assessment.f0 + ' Hz'}</span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => onAnalyze(it)}>
            <LineChart
              data-icon="inline-start"
              aria-hidden="true"
              className="size-4"
            />
            分析
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-busy={aiAnalyzing || undefined}
            onClick={() => onAiAnalyze(it)}
          >
            {aiAnalyzing ? (
              <span className="inline-flex size-4 shrink-0 animate-spin">
                <LoaderCircle
                  data-icon="inline-start"
                  aria-hidden="true"
                  className="size-4"
                />
              </span>
            ) : (
              <Sparkles
                data-icon="inline-start"
                aria-hidden="true"
                className="size-4"
              />
            )}
            {aiLabel(aiAnalyzing, aiAnalyzed)}
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <RecordingPlayerCell
            rel={it.rel}
            player={player}
            available={available}
            loading={sourceLoading}
          />
        </div>
      </div>
      {active ? <RecordingSeekSlider rel={it.rel} player={player} /> : null}
    </li>
  );
}

/** 活动基线录音的进度条：紧贴卡片底边、可拖动 seek（与评估页基线卡片同一套） */
function BaselineProgress({
  rel,
  player,
}: Readonly<{ rel: string; player: RecordingPlayerController }>): ReactNode {
  const seek = useRecordingSeekHandlers(rel, player);
  return (
    <div
      data-slot="baseline-progress"
      className="vt-rec-progress vt-rec-progress-bar absolute inset-x-0 bottom-0 z-10 h-[6px]"
      style={recordingProgressStyle(player.state)}
      {...seek}
    />
  );
}

/** 基线录音：以卡片形式展示（不再使用表格） */
export function BaselineRecordingCard({
  title = '基线录音',
  emptyText,
  items,
  assessmentsByRel = {},
  sources,
  loading,
  error,
  onAnalyze,
  aiAnalyzingRel,
  aiAnalyzedRels,
  onAiAnalyze,
  highlightRel = null,
}: Readonly<BaselineRecordingCardProps>): ReactNode {
  const autoSources = useRecordingSources(
    sources === undefined ? items : NO_SOURCE_ITEMS,
  );
  const resolvedSources = sources ?? autoSources.sources;
  const loadingRels =
    sources === undefined ? autoSources.loadingRels : NO_LOADING_RELS;
  const player = useRecordingPlayer(items, resolvedSources);
  const highlighted = highlightRel !== null;
  const activeItem = items.find((it) => it.rel === player.state.rel);

  let body: ReactNode;
  if (error) {
    body = (
      <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] text-destructive">
        {error}
      </p>
    );
  } else if (loading && items.length === 0) {
    body = (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
          读取中…
        </p>
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <Empty className="border-0 p-6 md:p-8">
        <EmptyHeader>
          <EmptyDescription className="text-[calc(13px*var(--vt-font-scale,1))]">
            {emptyText}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else {
    body = (
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {items.map((it) => (
          <BaselineRow
            key={it.rel}
            it={it}
            assessment={assessmentsByRel[it.rel]}
            player={player}
            available={Boolean(resolvedSources[it.rel])}
            sourceLoading={loadingRels.has(it.rel)}
            aiAnalyzing={aiAnalyzingRel === it.rel}
            aiAnalyzed={aiAnalyzedRels.has(it.rel)}
            onAnalyze={onAnalyze}
            onAiAnalyze={onAiAnalyze}
          />
        ))}
      </ul>
    );
  }

  return (
    <Card
      className="gap-4 py-5"
      data-highlighted={highlighted ? 'true' : undefined}
    >
      <CardHeader>
        <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {body}
        {/* 纯音频试听、无视频画面；S4084 误报，NOSONAR 须与元素首行同行 */}
        {/* prettier-ignore */}
        <audio // NOSONAR: 纯音频试听，无视频画面，字幕轨不适用
          ref={player.audioRef}
          preload="none"
          className="hidden"
        />
      </CardContent>
      {activeItem ? (
        <BaselineProgress rel={activeItem.rel} player={player} />
      ) : null}
    </Card>
  );
}
