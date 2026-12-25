import { PaginationBar } from '@/components/PaginationBar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { groupRecordingsByWeek } from '@/pages/record/helpers';
import { RecordingActionsMenu } from '@/pages/record/RecordingActionsMenu';
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingPlayer,
  useRecordingSeekHandlers,
  type RecordingPlayerController,
} from '@/pages/record/RecordingPlayer';
import { useRecordingSources } from '@/pages/record/useRecordingSources';
import type { RecordingItem } from '@vt/shared';
import dayjs from 'dayjs';
import { useMemo, useState, type ReactNode } from 'react';

const PAGE_SIZE = 10;
const EMPTY_AI_RELS: ReadonlySet<string> = new Set();
const NO_SOURCE_ITEMS: readonly RecordingItem[] = [];
const NO_LOADING_RELS: ReadonlySet<string> = new Set();

/** 省略文本的悬停提示：truncate 会裁掉尾部，这里让完整内容在 Tooltip 里可见 */
function EllipsisCell({ text }: Readonly<{ text: string }>): ReactNode {
  const value = String(text);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="block max-w-[220px] truncate">{value}</span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[420px] break-all">
        {value}
      </TooltipContent>
    </Tooltip>
  );
}

interface RecordingRowProps {
  it: RecordingItem;
  player: RecordingPlayerController;
  available: boolean;
  /** 该行字节仍在读取中：显示「读取中…」而不是「无法读取」 */
  sourceLoading: boolean;
  /** 被评估引用时的说明；有值就禁用删除 */
  inUse: string | undefined;
  onAnalyze: (item: RecordingItem) => void;
  aiAnalyzingRel: string | null;
  aiAnalyzed: boolean;
  onAiAnalyze: (item: RecordingItem) => void;
  onDelete: (rel: string) => void;
}

function RecordingRow({
  it,
  player,
  available,
  sourceLoading,
  inUse,
  onAnalyze,
  aiAnalyzingRel,
  aiAnalyzed,
  onAiAnalyze,
  onDelete,
}: Readonly<RecordingRowProps>): ReactNode {
  const seek = useRecordingSeekHandlers(it.rel, player);
  const active = player.state.rel === it.rel;
  const aiAnalyzing = aiAnalyzingRel === it.rel;
  return (
    <TableRow
      className={active ? 'vt-rec-row-progress' : undefined}
      style={active ? recordingProgressStyle(player.state) : undefined}
      {...(active ? seek : {})}
    >
      <TableCell className="max-w-[220px] font-medium">
        <EllipsisCell text={it.rel} />
      </TableCell>
      <TableCell className="vt-num text-muted-foreground">
        {dayjs(it.mtime).format('YYYY-MM-DD HH:mm')}
      </TableCell>
      <TableCell className="vt-num text-muted-foreground">
        {Math.round(it.size / 1024) + ' KB'}
      </TableCell>
      <TableCell>
        <RecordingPlayerCell
          rel={it.rel}
          player={player}
          available={available}
          loading={sourceLoading}
        />
        {active ? <RecordingSeekSlider rel={it.rel} player={player} /> : null}
      </TableCell>
      <TableCell>
        <RecordingActionsMenu
          item={it}
          inUse={inUse}
          aiAnalyzing={aiAnalyzing}
          aiAnalyzed={aiAnalyzed}
          onAnalyze={onAnalyze}
          onAiAnalyze={onAiAnalyze}
          onDelete={onDelete}
        />
      </TableCell>
    </TableRow>
  );
}

export interface RecordingLibraryCardProps {
  /** 卡片标题（三张录音表各自注入） */
  title?: string;
  /** 无录音时的空态文案 */
  emptyText?: string;
  items: RecordingItem[];
  /** 可选：直接注入 rel → objectURL；省略时卡片按当前页可见项自行读取 */
  sources?: Record<string, string>;
  loading: boolean;
  error: string | null;
  /** 已被评估引用的录音：rel → 说明，对应行禁用删除 */
  inUse: Record<string, string>;
  onAnalyze: (item: RecordingItem) => void;
  aiAnalyzingRel: string | null;
  /** 已有 AI 分析结果的录音：对应行菜单显示「查看ai分析」 */
  aiAnalyzedRels?: ReadonlySet<string>;
  onAiAnalyze: (item: RecordingItem) => void;
  onDelete: (rel: string) => void;
  /** 被「去查看」定位到的那条录音：高亮手绘边框 */
  highlightRel?: string | null;
  /** 筛选条件指纹：变化时回到第 1 页（只重置分页，不重挂载卡片） */
  filterKey?: string;
  /** 卡片标题右侧的筛选控件 */
  toolbar?: ReactNode;
}

export function RecordingLibraryCard({
  title = '录音',
  emptyText = '还没有录音。',
  items,
  sources,
  loading,
  error,
  inUse,
  onAnalyze,
  aiAnalyzingRel,
  aiAnalyzedRels = EMPTY_AI_RELS,
  onAiAnalyze,
  onDelete,
  highlightRel = null,
  filterKey,
  toolbar,
}: Readonly<RecordingLibraryCardProps>): ReactNode {
  // 手动翻页记录（含它对应的定位目标）；定位目标变化后自动回到目标所在页
  const [manual, setManual] = useState<{
    filterKey: string | undefined;
    rel: string | null;
    page: number;
  }>({ filterKey, rel: null, page: 1 });
  // filterKey 变化的当次渲染就回到第 1 页，避免先按旧页码读取一页字节
  if (manual.filterKey !== filterKey) {
    setManual({ filterKey, rel: null, page: 1 });
  }
  const current =
    manual.filterKey === filterKey ? manual : { rel: null, page: 1 };
  // 周分组：周号升序，组内按文件名（D001、D002…）升序
  const ordered = useMemo(
    () => groupRecordingsByWeek(items).flatMap((g) => g.items),
    [items],
  );
  const totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const highlightIndex =
    highlightRel === null
      ? -1
      : ordered.findIndex((it) => it.rel === highlightRel);
  const activePage =
    highlightIndex >= 0 && current.rel !== highlightRel
      ? Math.floor(highlightIndex / PAGE_SIZE) + 1
      : Math.max(1, Math.min(current.page, totalPages));
  const pageItems = ordered.slice(
    (activePage - 1) * PAGE_SIZE,
    activePage * PAGE_SIZE,
  );
  // 只读取当前页可见项的字节；直接注入 sources 时不触发读取
  const autoSources = useRecordingSources(
    sources === undefined ? pageItems : NO_SOURCE_ITEMS,
  );
  const resolvedSources = sources ?? autoSources.sources;
  const loadingRels =
    sources === undefined ? autoSources.loadingRels : NO_LOADING_RELS;
  const player = useRecordingPlayer(items, resolvedSources);
  const pageGroups = useMemo(
    () => groupRecordingsByWeek(pageItems),
    [pageItems],
  );
  // highlightRel 由页面在「全量录音」里确认存在后才传入；这里不能再按筛选后的 items 判空
  const highlighted = highlightRel !== null;

  let content: ReactNode;
  if (error) {
    content = (
      <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] text-destructive">
        {error}
      </p>
    );
  } else if (loading && items.length === 0) {
    content = (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <p className="m-0 text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
          读取中…
        </p>
      </div>
    );
  } else if (items.length === 0) {
    content = (
      <Empty className="border-0 p-6 md:p-8">
        <EmptyHeader>
          <EmptyDescription className="text-[calc(13px*var(--vt-font-scale,1))]">
            {emptyText}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else {
    content = (
      <div className="flex flex-col gap-3">
        {pageGroups.map((group) => (
          <section
            key={group.label || 'unknown'}
            aria-label={'录音周分组 ' + (group.label || '未分组')}
            className="flex flex-col gap-2"
          >
            <h3 className="vt-num m-0 text-[calc(13px*var(--vt-font-scale,1))] font-medium text-muted-foreground">
              {group.label || '未分组'}
            </h3>
            <Table className="text-[calc(13px*var(--vt-font-scale,1))]">
              <TableHeader>
                <TableRow>
                  <TableHead>文件</TableHead>
                  <TableHead>时间</TableHead>
                  <TableHead>大小</TableHead>
                  <TableHead>试听</TableHead>
                  <TableHead>操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {group.items.map((it) => (
                  <RecordingRow
                    key={it.rel}
                    it={it}
                    player={player}
                    available={Boolean(resolvedSources[it.rel])}
                    sourceLoading={loadingRels.has(it.rel)}
                    inUse={inUse[it.rel]}
                    onAnalyze={onAnalyze}
                    aiAnalyzingRel={aiAnalyzingRel}
                    aiAnalyzed={aiAnalyzedRels.has(it.rel)}
                    onAiAnalyze={onAiAnalyze}
                    onDelete={onDelete}
                  />
                ))}
              </TableBody>
            </Table>
          </section>
        ))}
        <PaginationBar
          page={activePage}
          pageCount={totalPages}
          onPageChange={(next) =>
            setManual({ filterKey, rel: highlightRel, page: next })
          }
        />
      </div>
    );
  }

  return (
    <Card
      className="gap-4 py-5"
      data-highlighted={highlighted ? 'true' : undefined}
    >
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
          {title}
        </CardTitle>
        {toolbar}
      </CardHeader>
      <CardContent>
        {content}
        {/* 纯音频试听、无视频画面；S4084 误报，NOSONAR 须与元素首行同行 */}
        {/* prettier-ignore */}
        <audio // NOSONAR: 纯音频试听，无视频画面，字幕轨不适用
          ref={player.audioRef}
          preload="none"
          className="hidden"
        />
      </CardContent>
    </Card>
  );
}
