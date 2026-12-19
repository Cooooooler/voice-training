import {
  AnalysisReport,
  type FemininityReportState,
} from '@/components/analysis/AnalysisReport';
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
import { analyzeFemininityRecording } from '@/lib/femininity-analysis';
import type { VoiceAnalysisResult } from '@vt/core';
import { useRequest } from 'ahooks';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { useDeferredValue, type ReactNode } from 'react';

export interface AudioAnalysisDrawerProps {
  readonly open: boolean;
  readonly rel: string | null;
  readonly onClose: () => void;
}

type SettledState =
  | { rel: string; status: 'ready'; result: VoiceAnalysisResult }
  | { rel: string; status: 'error'; error: string };

export function AudioAnalysisDrawer({
  open,
  rel,
  onClose,
}: Readonly<AudioAnalysisDrawerProps>): ReactNode {
  const { data } = useRequest(
    async (): Promise<SettledState> => {
      if (rel === null) throw new Error('未选择录音');
      try {
        const result = await analyzeRecording(rel);
        return { rel, status: 'ready', result };
      } catch (error) {
        return {
          rel,
          status: 'error',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
    { ready: open && rel !== null, refreshDeps: [open, rel] },
  );

  const current = data?.rel === rel ? data : null;
  const deferred = useDeferredValue(current);
  const evidenceReady = deferred?.status === 'ready';

  // 女性化分析依赖较重的本地神经网络：等 essentia 分析落地后再跑，失败不影响其余面板
  const femininityRequest = useRequest(
    async (): Promise<FemininityReportState> => {
      if (rel === null || !evidenceReady || deferred.status !== 'ready') {
        throw new Error('未选择录音');
      }
      try {
        const result = await analyzeFemininityRecording(rel);
        return { status: 'ready', result };
      } catch (error) {
        return {
          status: 'error',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
    {
      ready: open && rel !== null && evidenceReady,
      refreshDeps: [open, rel, evidenceReady],
    },
  );
  const femininityCurrent =
    data?.rel === rel ? (femininityRequest.data ?? null) : null;
  const deferredFemininity = useDeferredValue(femininityCurrent);

  let content: ReactNode;
  if (deferred === null) {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-3 py-10"
      >
        <LoaderCircle
          aria-hidden="true"
          className="size-5 animate-spin text-muted-foreground"
        />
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
      <AnalysisReport
        result={deferred.result}
        femininity={deferredFemininity}
      />
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="top-10! h-auto! w-full gap-0 sm:max-w-[760px]"
      >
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
