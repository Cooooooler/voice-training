import {
  AiAnalysisDrawer,
  type AiAnalysisState,
} from '@/components/AiAnalysisDrawer';
import { AudioAnalysisDrawer } from '@/components/AudioAnalysisDrawer';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/PageHeader';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { toast } from '@/components/ui/toast';
import { recordingInUseByPath } from '@/lib/assessment-recordings';
import { analyzeFemininityRecording } from '@/lib/femininity-analysis';
import {
  clearPendingRecordFocus,
  peekPendingRecordFocus,
} from '@/lib/record-focus';
import { loadRecordingSources } from '@/lib/recordings';
import { vtStore } from '@/lib/store';
import { BaselineRecordingCard } from '@/pages/record/BaselineRecordingCard';
import {
  ALL_COURSE_FILTER,
  courseFilterOptions,
  filterCourseRecordings,
  filterReviewRecordings,
  type CourseRecordingFilter,
} from '@/pages/record/helpers';
import type { RecordingLibraryCardProps } from '@/pages/record/RecordingLibraryCard';
import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import { useSelector } from '@tanstack/react-store';
import type {
  BaselineAssessment,
  CourseRecordingItem,
  RecordingAiAnalysis,
  RecordingItem,
} from '@vt/shared';
import { useLatest, useMemoizedFn, useRequest, useUnmount } from 'ahooks';
import { FolderOpen } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/** 课程录音被禁用删除时的固定说明（课程录音是完成凭据，只能走「重新开始」） */
export const COURSE_IN_USE_HINT =
  '课程录音是这项练习的完成凭据，取消该项勾选后会重新开始';

const COURSE_EMPTY = '还没有课程录音。在「今日」页完成一项计时后会自动保存。';
const REVIEW_EMPTY = '还没有复评录音。提交复评后会自动保存到这里。';
const BASELINE_EMPTY = '还没有基线录音。完成基线后会保存到这里。';
const NO_MATCH = '没有符合筛选条件的录音。';

/** 从录音 rel 直接推出筛选条件（课程：Rxx/Wyy/Dxxx-课程-…；复评：Rxx/Wyy/Dxxx-复评-…；基线：基线录音/…） */
function filterFromRel(rel: string): {
  course?: CourseRecordingFilter;
  reviewKeyword?: string;
  matched: boolean;
} {
  const course = /^R\d+\/(W\d+)\/D(\d+)-课程-/.exec(rel);
  if (course) {
    return {
      course: {
        keyword: rel,
        week: course[1] ?? 'all',
        day: String(Number(course[2])),
      },
      matched: true,
    };
  }
  if (/^R\d+\/W\d+\/D\d+-复评-/.test(rel)) {
    return { reviewKeyword: rel, matched: true };
  }
  if (rel.startsWith('基线录音/')) return { matched: true };
  return { matched: false };
}

interface RecordLists {
  courseItems: CourseRecordingItem[];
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

export interface RecordPageProps {
  /** 从今日页「去查看」带入的录音 rel：自动填入筛选并高亮所在卡片 */
  focusRel?: string;
}

export default function RecordPage({
  focusRel,
}: Readonly<RecordPageProps>): ReactNode {
  // 离开今日页时写入的一次性定位 rel 与路由参数二选一；后者在刷新后仍生效
  const [handoff] = useState(() => peekPendingRecordFocus());
  const focus = focusRel ?? handoff ?? undefined;
  const fromRel = focus ? filterFromRel(focus) : null;
  const [analyzing, setAnalyzing] = useState<RecordingItem | null>(null);
  const [aiTarget, setAiTarget] = useState<RecordingItem | null>(null);
  const [reviewKeyword, setReviewKeyword] = useState(
    fromRel?.reviewKeyword ?? '',
  );
  const [courseFilter, setCourseFilter] = useState<CourseRecordingFilter>(
    fromRel?.course ?? ALL_COURSE_FILTER,
  );
  const [highlightRel, setHighlightRel] = useState<string | null>(
    focus ?? null,
  );
  // 文件名不匹配已知模式时，等列表到达后再按 rel 兜底匹配一次
  const appliedFocusRef = useRef<string | null>(
    fromRel?.matched ? (focus ?? null) : null,
  );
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

  const courseItems = useMemo(() => data?.courseItems ?? [], [data]);
  const reviewItems = useMemo(() => data?.reviewItems ?? [], [data]);
  const baselineItems = useMemo(() => data?.baselineItems ?? [], [data]);
  const sources = data?.sources ?? {};

  // 从「去查看」进入：把录音信息填进筛选（周/日/关键字），并记下要高亮的卡片
  useEffect(() => {
    if (handoff !== null && data) clearPendingRecordFocus();
    if (!focus || !data) return;
    if (appliedFocusRef.current === focus) return;
    appliedFocusRef.current = focus;
    const course = data.courseItems.find((it) => it.rel === focus);
    if (course) {
      setCourseFilter({
        keyword: focus,
        week: course.week,
        day: String(course.dayIndex),
      });
      setHighlightRel(focus);
      return;
    }
    const other = [...data.reviewItems, ...data.baselineItems].some(
      (it) => it.rel === focus,
    );
    if (other) {
      setReviewKeyword(focus);
      setHighlightRel(focus);
    }
  }, [focus, data, handoff]);

  const courseOptions = useMemo(
    () => courseFilterOptions(courseItems),
    [courseItems],
  );
  const shownCourse = useMemo(
    () => filterCourseRecordings(courseItems, courseFilter),
    [courseItems, courseFilter],
  );
  const shownReview = useMemo(
    () => filterReviewRecordings(reviewItems, reviewKeyword),
    [reviewItems, reviewKeyword],
  );
  const courseFiltered =
    courseFilter.keyword !== '' ||
    courseFilter.week !== 'all' ||
    courseFilter.day !== 'all';
  const reviewFiltered = reviewKeyword.trim() !== '';
  const highlightInCourse =
    highlightRel !== null && courseItems.some((it) => it.rel === highlightRel);
  const highlightInBaseline =
    highlightRel !== null &&
    baselineItems.some((it) => it.rel === highlightRel);
  const baselineAssessmentsByRel = useMemo(() => {
    const out: Record<string, BaselineAssessment> = {};
    for (const a of assessments) {
      if (a.kind === 'baseline') out[a.recording] = a;
    }
    return out;
  }, [assessments]);
  const highlightInReview =
    highlightRel !== null && reviewItems.some((it) => it.rel === highlightRel);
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
        <BaselineRecordingCard
          title="基线录音"
          emptyText={BASELINE_EMPTY}
          items={baselineItems}
          assessmentsByRel={baselineAssessmentsByRel}
          sources={sources}
          loading={listing}
          error={data?.listError ?? null}
          onAnalyze={setAnalyzing}
          aiAnalyzingRel={
            aiRequest.loading ? (aiRequest.params?.[0] ?? null) : null
          }
          aiAnalyzedRels={aiAnalyzedRels}
          onAiAnalyze={onAiAnalyze}
          highlightRel={highlightInBaseline ? highlightRel : null}
        />
        <RecordingLibraryCard
          {...shared}
          key={'review:' + reviewKeyword}
          title="复评录音"
          emptyText={reviewFiltered ? NO_MATCH : REVIEW_EMPTY}
          items={shownReview}
          error={data?.listError ?? null}
          highlightRel={highlightInReview ? highlightRel : null}
          toolbar={
            <Input
              aria-label="筛选复评录音"
              placeholder="搜索复评录音…"
              value={reviewKeyword}
              onChange={(e) => {
                setReviewKeyword(e.target.value);
                setHighlightRel(null);
              }}
              className="w-[220px] text-[calc(13px*var(--vt-font-scale,1))]"
            />
          }
        />
        <RecordingLibraryCard
          {...shared}
          key={
            'course:' +
            courseFilter.week +
            ':' +
            courseFilter.day +
            ':' +
            courseFilter.keyword
          }
          title="课程录音"
          emptyText={courseFiltered ? NO_MATCH : COURSE_EMPTY}
          items={shownCourse}
          error={data?.courseError ?? null}
          highlightRel={highlightInCourse ? highlightRel : null}
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={courseFilter.week}
                onValueChange={(week) => {
                  setCourseFilter((prev) => ({ ...prev, week }));
                  setHighlightRel(null);
                }}
              >
                <SelectTrigger
                  aria-label="按周筛选"
                  className="w-[120px] text-[calc(13px*var(--vt-font-scale,1))]"
                >
                  <SelectValue placeholder="按周筛选" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">全部周</SelectItem>
                    {courseOptions.weeks.map((w) => (
                      <SelectItem key={w} value={w}>
                        {w}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Select
                value={courseFilter.day}
                onValueChange={(day) => {
                  setCourseFilter((prev) => ({ ...prev, day }));
                  setHighlightRel(null);
                }}
              >
                <SelectTrigger
                  aria-label="按训练日筛选"
                  className="w-[130px] text-[calc(13px*var(--vt-font-scale,1))]"
                >
                  <SelectValue placeholder="按天筛选" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="all">全部天</SelectItem>
                    {courseOptions.days.map((d) => (
                      <SelectItem key={d} value={String(d)}>
                        {'第 ' + d + ' 天'}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Input
                aria-label="筛选课程录音"
                placeholder="搜索课程录音…"
                value={courseFilter.keyword}
                onChange={(e) => {
                  const keyword = e.target.value;
                  setCourseFilter((prev) => ({ ...prev, keyword }));
                  setHighlightRel(null);
                }}
                className="w-[200px] text-[calc(13px*var(--vt-font-scale,1))]"
              />
            </div>
          }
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
