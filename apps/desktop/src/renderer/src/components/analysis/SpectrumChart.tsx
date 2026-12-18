import { useTheme } from '@/theme';
import type { VoiceAnalysisResult } from '@vt/core';
import { theme, Typography } from 'antd';
import { useMemo, type ReactNode } from 'react';
import { G2Chart } from '../charts/G2Chart';
import { buildSpectrumSpec } from './spectrum';

export interface SpectrumChartProps {
  readonly series: VoiceAnalysisResult['spectrum'];
}

export function SpectrumChart({
  series,
}: Readonly<SpectrumChartProps>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme } = useTheme();
  const spec = useMemo(
    () =>
      series.freqsHz.length === 0
        ? null
        : buildSpectrumSpec(series, resolvedTheme, token),
    [series, resolvedTheme, token],
  );
  if (spec === null) {
    return (
      <Typography.Text type="secondary">
        没有可用的频谱数据（需要浊音片段）。
      </Typography.Text>
    );
  }
  const lastHz = series.freqsHz[series.freqsHz.length - 1];
  return (
    <div className="flex flex-col gap-1">
      <G2Chart spec={spec} ariaLabel="平均频谱图" height={140} />
      <Typography.Text type="secondary">
        浊音帧平均幅度谱 · 0–{Math.round(lastHz)} Hz
      </Typography.Text>
    </div>
  );
}
