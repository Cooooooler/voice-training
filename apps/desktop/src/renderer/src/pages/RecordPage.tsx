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
import type { RecordingLibraryCardProps } from '@/pages/record/RecordingLibraryCard';
import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import { useSelector } from '@tanstack/react-store';
import type { RecordingAiAnalysis, RecordingItem } from '@vt/shared';
import { useLatest, useMemoizedFn, useRequest, useUnmount } from 'ahooks';
import { FolderOpen } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';

/** 课程录音被禁用删除时的固定说明（课程录音是完成凭据，只能走「重新开始」） */
export const COURSE_IN_USE_HINT =
  '课程录音是这项练习的完成凭据，取消该项勾选后会重新开始';

const COURSE_EMPTY = '还没有课程录音。在「今日」页完成一项计时后会自动保存。';
const REVIEW_EMPTY = '还没有复评录音。提交复评后会自动保存到这里。';
const BASELINE_EMPTY = '还没有基线录音。完成基线后会保存到这里。';

interface RecordLists {
  courseItems: RecordingItem[];
  courseError: string | null;
  reviewItems: RecordingItem[];
  baselineItems: RecordingItem[];
  listError: string | null;
  sources: Record<string, string>;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 按 rel 去重，避免同一段录音被多个来源重复读取 */
function uniqueByRel(items: RecordingItem[]): RecordingItem[] {
  const seen = new Set<string>();
  const out: RecordingItem[] = [];
  for (const it of items) {
    if (seen.has(it.rel)) continue;
    seen.add(it.rel);
    out.push(it);
  }
  return out;
}

export default function RecordPage(): ReactNode {
  const [analyzing, setAnalyzing] = useState<RecordingItem | null>(null);
  const [aiTarget, setAiTarget] = useState<RecordingItem | null>(null);
  const [aiRecords, setAiRecords] = useState<
    Record<string, RecordingAiAnalysis>
  >({});

  const urlsRef = useRef<Record<string, string>>({});
  const runRef = useRef(0);

  const assessments = useSelector(vtStore, (s) => s.assessments);
  const assessmentsRef = useLatest(assessments);

  const { data, loading, refreshAsync } = useRequest(
    async (): Promise<RecordLists> => {
      // runRef 只用于过期时回收 objectURL，与 useRequest 的取消计数无关
      const run = ++runRef.current;
      const [res, aiRes, courseRes] = await Promise.all([
        window.vt.rec.list(),
        window.vt.rec.aiList().catch(() => null),
        window.vt.rec.courseList().catch((e) => ({
          ok: false as const,
          error: errorText(e),
        })),
      ]);
      const aiMap: Record<string, RecordingAiAnalysis> = {};
      if (aiRes?.ok) {
        for (const record of aiRes.items) aiMap[record.rel] = record;
      }
      const courseItems = courseRes.ok ? courseRes.items : [];
      const courseError = courseRes.ok
        ? null
        : '读取课程录音失败：' + courseRes.error;
      const listError = res.ok ? null : '读取录音列表失败：' + res.error;
      const courseRels = new Set(courseItems.map((it) => it.rel));
      const reviewRels = new Set<string>();
      const baselineRels = new Set<string>();
      for (const a of assessmentsRef.current) {
        if (a.kind === 'review') reviewRels.add(a.recording);
        else baselineRels.add(a.recording);
      }
      const listed = res.ok ? res.items : [];
      // 复评 / 基线只取评估记录引用的文件；课程录音只出现在课程表
      const reviewItems = listed.filter(
        (it) => reviewRels.has(it.rel) && !courseRels.has(it.rel),
      );
      const baselineItems = listed.filter(
        (it) => baselineRels.has(it.rel) && !courseRels.has(it.rel),
      );
      const shown = uniqueByRel([
        ...courseItems,
        ...reviewItems,
        ...baselineItems,
      ]);
      const sources = await loadRecordingSources(shown);
      if (run !== runRef.current) {
        for (const u of Object.values(sources)) URL.revokeObjectURL(u);
        throw new Error('stale');
      }
      setAiRecords(aiMap);
      return {
        courseItems,
        courseError,
        reviewItems,
        baselineItems,
        listError,
        sources,
      };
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
        toast.success(`${next.rel} 已ai分析完成，请前往录音页查看。`);
        // 同步访问放进 then：旧版 preload 缺 notify 时这里会抛 TypeError，
        // 落到 onSuccess 外层的 catch 会被 ahooks 当成分析失败弹错，必须先转成 rejection
        void Promise.resolve()
          .then(() =>
            window.vt.notify.aiDone({
              rel: next.rel,
              title: 'AI 分析完成',
              body: `${next.rel} 已ai分析完成，请前往录音页查看。`,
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

  const courseItems = data?.courseItems ?? [];
  const reviewItems = data?.reviewItems ?? [];
  const baselineItems = data?.baselineItems ?? [];
  const sources = data?.sources ?? {};
  const aiAnalyzedRels = useMemo(
    () => new Set(Object.keys(aiRecords)),
    [aiRecords],
  );
  const listing = loading;

  // 三张表一律禁用删除：评估引用沿用引用说明，课程录音固定为完成凭据说明
  const inUse: Record<string, string> = {
    ...recordingInUseByPath(assessments),
  };
  for (const it of courseItems) inUse[it.rel] = COURSE_IN_USE_HINT;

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

  const shared: Pick<
    RecordingLibraryCardProps,
    'sources' | 'loading' | 'inUse' | 'onAnalyze' | 'onAiAnalyze' | 'onDelete'
  > & {
    aiAnalyzingRel: string | null;
    aiAnalyzedRels: ReadonlySet<string>;
  } = {
    sources,
    loading: listing,
    inUse,
    onAnalyze: setAnalyzing,
    aiAnalyzingRel: aiRequest.loading ? (aiRequest.params?.[0] ?? null) : null,
    aiAnalyzedRels,
    onAiAnalyze,
    onDelete,
  };

  return (
    <>
      <PageHeader
        title="录音"
        subTitle="课程录音在「今日」页计时结束后自动保存；复评 / 基线录音在复评页提交时保存"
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
          {...shared}
          title="课程录音"
          emptyText={COURSE_EMPTY}
          items={courseItems}
          error={data?.courseError ?? null}
        />
        <RecordingLibraryCard
          {...shared}
          title="复评录音"
          emptyText={REVIEW_EMPTY}
          items={reviewItems}
          error={data?.listError ?? null}
        />
        <RecordingLibraryCard
          {...shared}
          title="基线录音"
          emptyText={BASELINE_EMPTY}
          items={baselineItems}
          error={data?.listError ?? null}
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
