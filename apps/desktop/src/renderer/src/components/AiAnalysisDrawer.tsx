import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { SketchLayer } from '@/components/ui/sketch';
import type { FemininityAnalysisResult } from '@vt/core/femininity';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';

const FemininityPanel = lazy(() =>
  import('@/components/analysis/FemininityPanel').then((module) => ({
    default: module.FemininityPanel,
  })),
);

export type AiAnalysisState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly result: FemininityAnalysisResult }
  | { readonly status: 'error'; readonly error: string };

export interface AiAnalysisDrawerProps {
  readonly open: boolean;
  readonly rel: string | null;
  readonly state: AiAnalysisState;
  readonly onClose: () => void;
}

function ResultLoading(): ReactNode {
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
        正在加载分析结果…
      </p>
    </div>
  );
}

export function AiAnalysisDrawer({
  open,
  rel,
  state,
  onClose,
}: Readonly<AiAnalysisDrawerProps>): ReactNode {
  let content: ReactNode;
  if (state.status === 'loading') {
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
          正在运行 AI 分析…
        </p>
      </div>
    );
  } else if (state.status === 'error') {
    content = (
      <Alert variant="destructive">
        <CircleAlert aria-hidden="true" />
        <AlertTitle>分析失败</AlertTitle>
        <AlertDescription>{state.error}</AlertDescription>
      </Alert>
    );
  } else {
    content = (
      <Suspense fallback={<ResultLoading />}>
        <FemininityPanel result={state.result} />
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
            {rel ? 'AI 分析 · ' + rel : 'AI 分析'}
          </SheetTitle>
          <SheetDescription className="sr-only">
            录音的本地 AI 分析结果
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {content}
        </div>
      </SheetContent>
    </Sheet>
  );
}
