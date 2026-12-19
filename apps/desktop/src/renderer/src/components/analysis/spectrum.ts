import { ROUGH_STYLE } from '@/components/charts/rough';
import { buildG2Theme, type G2Palette } from '@/theme';
import type { G2Spec } from '@antv/g2';
import type { VoiceAnalysisResult } from '@vt/core';

export type SpectrumSeries = VoiceAnalysisResult['spectrum'];
export type SpectrumPalette = G2Palette & { colorPrimary: string };

export function buildSpectrumSpec(
  series: SpectrumSeries,
  mode: Parameters<typeof buildG2Theme>[0],
  token: SpectrumPalette,
): G2Spec {
  const max = Math.max(...series.magnitudeDb);
  const min = max - 80;
  const data = series.freqsHz.map((freq, index) => ({
    freq,
    db: Math.min(max, Math.max(min, series.magnitudeDb[index])),
  }));
  const mark =
    data.length === 1
      ? {
          type: 'point' as const,
          data,
          encode: {
            x: 'freq',
            y: 'db',
            shape: { type: 'constant' as const, value: 'point' },
          },
          style: {
            fill: token.colorPrimary,
            stroke: token.colorPrimary,
            ...ROUGH_STYLE,
            fillStyle: 'solid',
          },
        }
      : {
          type: 'line' as const,
          data,
          encode: { x: 'freq', y: 'db' },
          style: { stroke: token.colorPrimary, lineWidth: 1.5, ...ROUGH_STYLE },
        };
  return {
    type: 'view',
    theme: buildG2Theme(mode, token),
    padding: 2,
    axis: false,
    legend: false,
    tooltip: false,
    scale: { y: { domain: [min, max] } },
    children: [mark],
  };
}
