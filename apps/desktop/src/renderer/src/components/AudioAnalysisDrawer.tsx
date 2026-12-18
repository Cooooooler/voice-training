import { analyzeRecording } from '@/lib/audio-analysis';
import type { VoiceAnalysisResult } from '@vt/core';
import { Alert, Drawer, Spin, Typography } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { AnalysisReport } from './analysis/AnalysisReport';

export { buildSpectrumSpec } from './analysis/spectrum';

export interface AudioAnalysisDrawerProps {
  readonly open: boolean;
  readonly rel: string | null;
  readonly sourceUrl: string | null;
  readonly onClose: () => void;
}

type SettledState =
  | { rel: string; status: 'ready'; result: VoiceAnalysisResult }
  | { rel: string; status: 'error'; error: string };

export function AudioAnalysisDrawer({
  open,
  rel,
  sourceUrl,
  onClose,
}: Readonly<AudioAnalysisDrawerProps>): ReactNode {
  const [settled, setSettled] = useState<SettledState | null>(null);

  useEffect(() => {
    if (!open || rel === null) return;
    let cancelled = false;
    analyzeRecording(rel).then(
      (result) => {
        if (!cancelled) setSettled({ rel, status: 'ready', result });
      },
      (error: unknown) => {
        if (!cancelled) {
          setSettled({
            rel,
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, rel]);

  const current = settled !== null && settled.rel === rel ? settled : null;

  let content: ReactNode;
  if (current === null) {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-3 py-10"
      >
        <Spin />
        <Typography.Text type="secondary">正在分析录音…</Typography.Text>
      </div>
    );
  } else if (current.status === 'error') {
    content = (
      <Alert
        type="error"
        title="分析失败"
        description={current.error}
        showIcon
      />
    );
  } else {
    content = <AnalysisReport result={current.result} sourceUrl={sourceUrl} />;
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={rel ? '声音分析 · ' + rel : '声音分析'}
      size={760}
    >
      {content}
    </Drawer>
  );
}
