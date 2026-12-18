import { G2Chart } from '@/components/charts/G2Chart';
import { useTheme } from '@/theme';
import type { HarmonicsSummary } from '@vt/core';
import { theme } from 'antd';
import { useMemo, type ReactNode } from 'react';
import { buildHarmonicsSpec } from './spec';

const CHART_HEIGHT = 196;

export interface HarmonicsChartProps {
  readonly summary: HarmonicsSummary;
}

export function HarmonicsChart({
  summary,
}: Readonly<HarmonicsChartProps>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const spec = useMemo(
    () => buildHarmonicsSpec(summary, mode, token),
    [summary, mode, token],
  );
  return (
    <G2Chart
      spec={spec}
      ariaLabel="H1 到 H5 谐波电平柱状图"
      height={CHART_HEIGHT}
    />
  );
}
