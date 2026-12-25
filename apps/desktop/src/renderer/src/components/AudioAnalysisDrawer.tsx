import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { SketchLayer } from '@/components/ui/sketch';
import { analyzeRecording } from '@/lib/audio-analysis';
import type { VoiceAnalysisResult } from '@vt/core/harmonics';
import { useRequest } from 'ahooks';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { lazy, Suspense, useDeferredValue, type ReactNode } from 'react';

const AnalysisReport = lazy(() =>
  import('@/components/analysis/AnalysisReport').then((module) => ({
    default: module.AnalysisReport,
  })),
);

export interface AudioAnalysisDrawerProps {
  readonly open: boolean;
  readonly rel: string | null;
  readonly onClose: () => void;
}

type SettledState =
  | { rel: string; status: 'ready'; result: VoiceAnalysisResult }
  | { rel: string; status: 'error'; error: string };

function ReportLoading(): ReactNode {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[240px] flex-col items-center justify-center gap-3 py-10"
    >
      <span aria-hidden="true" className="inline-flex animate-spin">
        <LoaderCircle
          aria-hidden="true"
          className="size-5 text-muted-foreground"
        />
      </span>
      <p className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
        正在加载分析报告…
      </p>
    </div>
  );
}

export function AudioAnalysisDrawer({
  open,
  rel,
  onClose,
}: Readonly<AudioAnalysisDrawerProps>): ReactNode {
  // ready 已保证 open 且 rel 非 null；这里用空串兜底只为满足类型，服务函数不会在空值时执行
  const targetRel = rel ?? '';
  const { data } = useRequest(
    async (): Promise<SettledState> => {
      try {
        const result = await analyzeRecording(targetRel);
        return { rel: targetRel, status: 'ready', result };
      } catch (error) {
        return {
          rel: targetRel,
          status: 'error',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
    { ready: open && rel !== null, refreshDeps: [open, rel] },
  );

  const current = data?.rel === rel ? data : null;
  const deferred = useDeferredValue(current);

  let content: ReactNode;
  if (deferred === null) {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-3 py-10"
      >
        <span aria-hidden="true" className="inline-flex animate-spin">
          <LoaderCircle
            aria-hidden="true"
            className="size-5 text-muted-foreground"
          />
        </span>
        <p className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
          正在分析录音…
        </p>
      </div>
    );
  } else if (deferred.status === 'error') {
    content = (
      <Alert variant="destructive">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>分析失败</AlertTitle>
        <AlertDescription>{deferred.error}</AlertDescription>
      </Alert>
    );
  } else {
    content = (
      <Suspense fallback={<ReportLoading />}>
        <AnalysisReport result={deferred.result} />
      </Suspense>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent side="right" className="w-full gap-0 sm:max-w-[760px]">
        <SheetHeader className="vt-sketch-host vt-sketch-ink-border relative border-0 px-6 py-4 pr-12">
          <SketchLayer shape="line" at={1} inset={0} roughness={0.8} />
          <SheetTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
            {rel ? '声音分析 · ' + rel : '声音分析'}
          </SheetTitle>
          <SheetDescription className="sr-only">
            录音的本地分析结果
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {content}
        </div>
      </SheetContent>
    </Sheet>
  );
}
