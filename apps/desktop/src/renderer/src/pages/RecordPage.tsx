import {
  AiAnalysisDrawer,
  type AiAnalysisState,
} from '@/components/AiAnalysisDrawer';
import { AudioAnalysisDrawer } from '@/components/AudioAnalysisDrawer';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm';
import { PageHeader } from '@/components/ui/PageHeader';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { toast } from '@/components/ui/toast';
import { recordingInUseByPath } from '@/lib/assessment-recordings';
import { analyzeFemininityRecording } from '@/lib/femininity-analysis';
import { loadRecordingSources } from '@/lib/recordings';
import { vtStore } from '@/lib/store';
import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import { useSelector } from '@tanstack/react-store';
import type { RecordingAiAnalysis, RecordingItem } from '@vt/shared';
import { useMemoizedFn, useRequest, useUnmount } from 'ahooks';
import { FolderOpen } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';

export default function RecordPage(): ReactNode {
  const [analyzing, setAnalyzing] = useState<RecordingItem | null>(null);
  const [aiTarget, setAiTarget] = useState<RecordingItem | null>(null);
  const [aiRecords, setAiRecords] = useState<
    Record<string, RecordingAiAnalysis>
  >({});

  const urlsRef = useRef<Record<string, string>>({});
  const runRef = useRef(0);

  const { data, error, loading, refreshAsync } = useRequest(
    async () => {
      // runRef 只用于过期时回收 objectURL，与 useRequest 的取消计数无关
      const run = ++runRef.current;
      const res = await window.vt.rec.list();
      if (!res.ok) throw new Error(res.error);
      const aiRes = await window.vt.rec.aiList().catch(() => null);
      const aiMap: Record<string, RecordingAiAnalysis> = {};
      if (aiRes?.ok) {
        for (const record of aiRes.items) aiMap[record.rel] = record;
      }
      const sources = await loadRecordingSources(res.items);
      if (run !== runRef.current) {
        for (const u of Object.values(sources)) URL.revokeObjectURL(u);
        throw new Error('stale');
      }
      setAiRecords(aiMap);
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

  const aiRequest = useRequest(
    async (rel: string) => {
      const result = await analyzeFemininityRecording(rel);
      const saved = await window.vt.rec.aiSave({ rel, result });
      if (!saved.ok) throw new Error(saved.error);
      return { rel, result, analyzedAt: saved.analyzedAt };
    },
    {
      manual: true,
      onSuccess(next) {
        setAiRecords((prev) => ({
          ...prev,
          [next.rel]: {
            rel: next.rel,
            analyzedAt: next.analyzedAt,
            result: next.result,
          },
        }));
        toast.success(`${next.rel} 已ai分析完成，请前往录音库查看。`);
        // 同步访问放进 then：旧版 preload 缺 notify 时这里会抛 TypeError，
        // 落到 onSuccess 外层的 catch 会被 ahooks 当成分析失败弹错，必须先转成 rejection
        void Promise.resolve()
          .then(() =>
            window.vt.notify.aiDone({
              rel: next.rel,
              title: 'AI 分析完成',
              body: `${next.rel} 已ai分析完成，请前往录音库查看。`,
            }),
          )
          .catch(() => undefined);
      },
      onError(error) {
        const message = error instanceof Error ? error.message : String(error);
        toast.error('AI 分析失败：' + message);
      },
    },
  );

  const onAiAnalyze = useMemoizedFn((item: RecordingItem): void => {
    if (aiRecords[item.rel]) {
      setAiTarget(item);
      return;
    }
    if (aiRequest.loading && aiRequest.params?.[0] === item.rel) return;
    void aiRequest.runAsync(item.rel).catch(() => undefined);
  });

  const targetRel = aiTarget?.rel ?? null;
  const stored = targetRel === null ? undefined : aiRecords[targetRel];
  const aiState: AiAnalysisState = stored
    ? { status: 'ready', result: stored.result }
    : { status: 'loading' };

  const items = data?.items ?? [];
  const sources = data?.sources ?? {};
  const aiAnalyzedRels = useMemo(
    () => new Set(Object.keys(aiRecords)),
    [aiRecords],
  );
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
        setAiRecords((prev) => {
          if (!(rel in prev)) return prev;
          const next = { ...prev };
          delete next[rel];
          return next;
        });
        setAiTarget((prev) => (prev?.rel === rel ? null : prev));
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
          aiAnalyzingRel={
            aiRequest.loading ? (aiRequest.params?.[0] ?? null) : null
          }
          aiAnalyzedRels={aiAnalyzedRels}
          onAiAnalyze={onAiAnalyze}
          onDelete={onDelete}
        />
        <AudioAnalysisDrawer
          open={analyzing !== null}
          rel={analyzing?.rel ?? null}
          onClose={() => setAnalyzing(null)}
        />
        <AiAnalysisDrawer
          open={aiTarget !== null}
          rel={aiTarget?.rel ?? null}
          state={aiState}
          onClose={() => setAiTarget(null)}
        />
      </SpringStagger>
    </>
  );
}
