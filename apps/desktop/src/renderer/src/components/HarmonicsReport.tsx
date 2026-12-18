import type { HarmonicsSummary } from '@vt/core';
import { Typography } from 'antd';
import type { ReactNode } from 'react';
import { HarmonicDetailCards } from './harmonics/HarmonicDetailCards';
import { HarmonicsChart } from './harmonics/HarmonicsChart';
import { HarmonicsQuadrant } from './harmonics/HarmonicsQuadrant';
import { hasHarmonicsData } from './harmonics/spec';

export { buildHarmonicsSpec, formatSignedDb } from './harmonics/spec';
export type { HarmonicsPalette } from './harmonics/spec';

export interface HarmonicsReportProps {
  readonly summary: HarmonicsSummary | null;
}

export function HarmonicsReport({
  summary,
}: Readonly<HarmonicsReportProps>): ReactNode {
  if (!hasHarmonicsData(summary)) {
    return (
      <Typography.Text type="secondary">
        没有检测到稳定的浊音谐波（需要持续发声的片段）。
      </Typography.Text>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <HarmonicsChart summary={summary} />
      <HarmonicDetailCards summary={summary} />
      <HarmonicsQuadrant summary={summary} />
    </div>
  );
}
