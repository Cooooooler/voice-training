import { PaginationBar } from '@/components/PaginationBar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingPlayer,
  useRecordingSeekHandlers,
  type RecordingPlayerController,
} from '@/pages/record/RecordingPlayer';
import { groupRecordingsByWeek } from '@/pages/record/helpers';
import type { RecordingItem } from '@vt/shared';
import dayjs from 'dayjs';
import {
  LineChart,
  LoaderCircle,
  MoreHorizontalIcon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

const PAGE_SIZE = 10;
const EMPTY_AI_RELS: ReadonlySet<string> = new Set();

function aiActionLabel(analyzing: boolean, analyzed: boolean): string {
  if (analyzing) return '正在ai分析';
  return analyzed ? '查看ai分析' : '进行ai分析';
}

interface RecordingRowProps {
  it: RecordingItem;
  player: RecordingPlayerController;
  available: boolean;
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
      <TableCell className="max-w-[220px] truncate font-medium">
        {it.rel}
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
        />
        {active ? <RecordingSeekSlider rel={it.rel} player={player} /> : null}
      </TableCell>
      <TableCell>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={'更多操作 ' + it.rel}
            >
              <MoreHorizontalIcon aria-hidden="true" className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuGroup>
              <DropdownMenuLabel>操作</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => onAnalyze(it)}>
                <LineChart aria-hidden="true" />
                分析
              </DropdownMenuItem>
              <DropdownMenuItem
                aria-busy={aiAnalyzing || undefined}
                onSelect={() => onAiAnalyze(it)}
              >
                {aiAnalyzing ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                ) : (
                  <Sparkles aria-hidden="true" />
                )}
                {aiActionLabel(aiAnalyzing, aiAnalyzed)}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <Tooltip>
                <TooltipTrigger asChild>
                  {/* 禁用菜单项不吃指针事件：由外层 span 承接悬停 */}
                  <span
                    className={
                      inUse
                        ? 'inline-flex w-full cursor-not-allowed rounded-sm [&>[role=menuitem]]:pointer-events-none'
                        : 'inline-flex w-full'
                    }
                  >
                    <DropdownMenuItem
                      variant="destructive"
                      className="w-full"
                      disabled={Boolean(inUse)}
                      onSelect={() => onDelete(it.rel)}
                    >
                      <Trash2 aria-hidden="true" />
                      删除
                    </DropdownMenuItem>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[320px]">
                  {inUse ?? '删除这段录音'}
                </TooltipContent>
              </Tooltip>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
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
  sources: Record<string, string>;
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
}: Readonly<RecordingLibraryCardProps>): ReactNode {
  const [page, setPage] = useState(1);
  const player = useRecordingPlayer(items, sources);
  // 周分组：周号升序，组内按文件名（D001、D002…）升序
  const ordered = useMemo(
    () => groupRecordingsByWeek(items).flatMap((g) => g.items),
    [items],
  );
  const totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = ordered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const pageGroups = useMemo(
    () => groupRecordingsByWeek(pageItems),
    [pageItems],
  );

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
                    available={Boolean(sources[it.rel])}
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
          page={safePage}
          pageCount={totalPages}
          onPageChange={setPage}
        />
      </div>
    );
  }

  return (
    <Card className="gap-4 py-5">
      <CardHeader>
        <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
          {title}
        </CardTitle>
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
