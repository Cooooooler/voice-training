import { buildSpectrumSpec } from '@/components/analysis/spectrum';
import { G2Chart } from '@/components/charts/G2Chart';
import { useTheme } from '@/theme';
import type { VoiceAnalysisResult } from '@vt/core';
import { useMemo, type ReactNode } from 'react';

export interface SpectrumChartProps {
  readonly series: VoiceAnalysisResult['spectrum'];
}

export function SpectrumChart({
  series,
}: Readonly<SpectrumChartProps>): ReactNode {
  const { resolvedTheme, tokens } = useTheme();
  const spec = useMemo(
    () =>
      series.freqsHz.length === 0
        ? null
        : buildSpectrumSpec(series, resolvedTheme, tokens),
    [series, resolvedTheme, tokens],
  );
  if (spec === null) {
    return (
      <p className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
        没有可用的频谱数据（需要浊音片段）。
      </p>
    );
  }
  const lastHz = series.freqsHz[series.freqsHz.length - 1];
  return (
    <div className="flex flex-col gap-1">
      <G2Chart spec={spec} ariaLabel="平均频谱图" height={140} />
      <p className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
        浊音帧平均幅度谱 · 0–{Math.round(lastHz)} Hz
      </p>
    </div>
  );
}
