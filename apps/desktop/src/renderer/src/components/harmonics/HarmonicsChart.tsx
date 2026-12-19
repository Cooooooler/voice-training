import { G2Chart } from '@/components/charts/G2Chart';
import { buildHarmonicsSpec } from '@/components/harmonics/spec';
import { useTheme } from '@/theme';
import type { HarmonicsSummary } from '@vt/core';
import { useMemo, type ReactNode } from 'react';

const CHART_HEIGHT = 196;

export interface HarmonicsChartProps {
  readonly summary: HarmonicsSummary;
}

export function HarmonicsChart({
  summary,
}: Readonly<HarmonicsChartProps>): ReactNode {
  const { resolvedTheme: mode, tokens } = useTheme();
  const spec = useMemo(
    () => buildHarmonicsSpec(summary, mode, tokens),
    [summary, mode, tokens],
  );
  return (
    <G2Chart
      spec={spec}
      ariaLabel="H1 到 H5 谐波电平柱状图"
      height={CHART_HEIGHT}
    />
  );
}
