import { PaginationBar } from '@/components/PaginationBar';
import { Button } from '@/components/ui/button';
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
import type { RecordingItem } from '@vt/shared';
import dayjs from 'dayjs';
import { LineChart, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';

const PAGE_SIZE = 10;

export interface RecordingLibraryCardProps {
  items: RecordingItem[];
  sources: Record<string, string>;
  loading: boolean;
  error: string | null;
  onAnalyze: (item: RecordingItem) => void;
  onDelete: (rel: string) => void;
}

export function RecordingLibraryCard({
  items,
  sources,
  loading,
  error,
  onAnalyze,
  onDelete,
}: Readonly<RecordingLibraryCardProps>): ReactNode {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = items.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  return (
    <Card className="gap-4 py-5">
      <CardHeader>
        <CardTitle className="vt-display text-[16px]">录音库</CardTitle>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="m-0 text-[13px] text-destructive">
            读取录音列表失败：{error}
          </p>
        ) : loading && items.length === 0 ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <p className="m-0 text-[13px] text-muted-foreground">读取中…</p>
          </div>
        ) : items.length === 0 ? (
          <Empty className="border-0 p-6 md:p-8">
            <EmptyHeader>
              <EmptyDescription className="text-[13px]">
                还没有录音。录第一段基线会存到 recordings/W01/ 下。
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-3">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow>
                  <TableHead>文件</TableHead>
                  <TableHead>时间</TableHead>
                  <TableHead>大小</TableHead>
                  <TableHead>试听</TableHead>
                  <TableHead>分析</TableHead>
                  <TableHead>操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageItems.map((it) => (
                  <TableRow key={it.rel}>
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
                      {sources[it.rel] ? (
                        <audio
                          controls
                          preload="none"
                          src={sources[it.rel]}
                          className="h-8 w-full max-w-[210px]"
                        />
                      ) : (
                        <span className="text-[12px] text-muted-foreground">
                          无法读取
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onAnalyze(it)}
                      >
                        <LineChart
                          data-icon="inline-start"
                          aria-hidden="true"
                          className="size-4"
                        />
                        分析
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => onDelete(it.rel)}
                      >
                        <Trash2
                          data-icon="inline-start"
                          aria-hidden="true"
                          className="size-4"
                        />
                        删除
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <PaginationBar
              page={safePage}
              pageCount={totalPages}
              onPageChange={setPage}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
