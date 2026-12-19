import { HarmonicDetailCards } from '@/components/harmonics/HarmonicDetailCards';
import { HarmonicsChart } from '@/components/harmonics/HarmonicsChart';
import { HarmonicsQuadrant } from '@/components/harmonics/HarmonicsQuadrant';
import { hasHarmonicsData } from '@/components/harmonics/spec';
import type { HarmonicsSummary } from '@vt/core';
import type { ReactNode } from 'react';

export {
  buildHarmonicsSpec,
  formatSignedDb,
} from '@/components/harmonics/spec';
export type { HarmonicsPalette } from '@/components/harmonics/spec';

export interface HarmonicsReportProps {
  readonly summary: HarmonicsSummary | null;
}

export function HarmonicsReport({
  summary,
}: Readonly<HarmonicsReportProps>): ReactNode {
  if (!hasHarmonicsData(summary)) {
    return (
      <p className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
        没有检测到稳定的浊音谐波（需要持续发声的片段）。
      </p>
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
