import { AudioAnalysisDrawer } from '@/components/AudioAnalysisDrawer';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm';
import { PageHeader } from '@/components/ui/PageHeader';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { toast } from '@/components/ui/toast';
import { recordingInUseByPath } from '@/lib/assessment-recordings';
import { loadRecordingSources } from '@/lib/recordings';
import { vtStore } from '@/lib/store';
import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import { useSelector } from '@tanstack/react-store';
import type { RecordingItem } from '@vt/shared';
import { useMemoizedFn, useRequest, useUnmount } from 'ahooks';
import { FolderOpen } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

export default function RecordPage(): ReactNode {
  const [analyzing, setAnalyzing] = useState<RecordingItem | null>(null);

  const urlsRef = useRef<Record<string, string>>({});
  const runRef = useRef(0);

  const { data, error, loading, refreshAsync } = useRequest(
    async () => {
      // runRef 只用于过期时回收 objectURL，与 useRequest 的取消计数无关
      const run = ++runRef.current;
      const res = await window.vt.rec.list();
      if (!res.ok) throw new Error(res.error);
      const sources = await loadRecordingSources(res.items);
      if (run !== runRef.current) {
        for (const u of Object.values(sources)) URL.revokeObjectURL(u);
        throw new Error('stale');
      }
      return { items: res.items, sources };
    },
    {
      onError() {
        // 错误已由 error state 交给列表区展示，这里不再重复打印
      },
      onSuccess(next) {
        const old = urlsRef.current;
        urlsRef.current = next.sources;
        for (const u of Object.values(old)) URL.revokeObjectURL(u);
      },
    },
  );

  useUnmount(() => {
    runRef.current += 1;
    const urls = urlsRef.current;
    urlsRef.current = {};
    for (const u of Object.values(urls)) URL.revokeObjectURL(u);
  });

  const items = data?.items ?? [];
  const sources = data?.sources ?? {};
  const listing = loading;
  let listError: string | null = null;
  if (error) {
    listError = error instanceof Error ? error.message : String(error);
  }

  // 被评估引用的录音：删除按钮直接禁用并悬停说明，不走点击路径
  const assessments = useSelector(vtStore, (s) => s.assessments);
  const hasPlan = useSelector(vtStore, (s) => s.plan !== null);
  const inUse = recordingInUseByPath(assessments);

  const onDelete = useMemoizedFn((rel: string): void => {
    if (inUse[rel]) return;
    confirmDialog({
      title: '删除录音',
      description: '删除 ' + rel + ' ？',
      confirmLabel: '删除',
      cancelLabel: '取消',
      destructive: true,
      onConfirm: async () => {
        const res = await window.vt.rec.remove(rel);
        if (!res.ok) {
          toast.error('删除失败：' + res.error);
          return;
        }
        toast.success('已删除 ' + rel);
        await refreshAsync().catch(() => undefined);
      },
    });
  });

  const openRecFolder = useMemoizedFn(async (): Promise<void> => {
    const res = await window.vt.rec.openFolder();
    if (res.ok) toast.success('已打开 ' + res.dir);
    else toast.error('打开失败：' + res.error);
  });

  return (
    <>
      <PageHeader
        title="录音"
        subTitle={`录音入口在「${hasPlan ? '复评' : '基线'}」页；这里管理已保存的录音`}
        extra={
          <Button variant="outline" onClick={() => void openRecFolder()}>
            <FolderOpen
              data-icon="inline-start"
              aria-hidden="true"
              className="size-4"
            />
            在资源管理器打开 recordings
          </Button>
        }
      />
      <SpringStagger className="flex flex-col gap-4">
        <RecordingLibraryCard
          items={items}
          sources={sources}
          loading={listing}
          error={listError}
          inUse={inUse}
          onAnalyze={setAnalyzing}
          onDelete={onDelete}
        />
        <AudioAnalysisDrawer
          open={analyzing !== null}
          rel={analyzing?.rel ?? null}
          onClose={() => setAnalyzing(null)}
        />
      </SpringStagger>
    </>
  );
}
