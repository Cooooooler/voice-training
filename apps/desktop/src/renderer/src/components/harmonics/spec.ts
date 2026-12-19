import { ROUGH_STYLE } from '@/components/charts/rough';
import {
  buildG2Theme,
  catColor,
  FONT_MONO,
  type ColorMode,
  type G2Palette,
} from '@/theme';
import type { G2Spec } from '@antv/g2';
import type { HarmonicsSummary } from '@vt/core';

const BAR_CATS = ['size', 'pitch', 'carry', 'relax', 'artic'] as const;
const HARMONIC_LABELS = ['H1', 'H2', 'H3', 'H4', 'H5'] as const;
const BAR_MIN = 18;
const BAR_MAX = 128;

export interface HarmonicsPalette extends G2Palette {
  fontSize: number;
  fontSizeSM: number;
  borderRadiusLG: number;
}

export function formatSignedDb(value: number | null, unit = 'dB'): string {
  if (value === null) return '—';
  const sign = value > 0 ? '+' : '';
  return sign + value.toFixed(1) + ' ' + unit;
}

export function hasHarmonicsData(
  summary: HarmonicsSummary | null,
): summary is HarmonicsSummary {
  return (
    summary !== null && summary.harmonicsDb.some((value) => value !== null)
  );
}

export function buildHarmonicsSpec(
  summary: HarmonicsSummary,
  mode: ColorMode,
  token: HarmonicsPalette,
): G2Spec {
  const entries = HARMONIC_LABELS.map((label, index) => ({
    label,
    value: summary.harmonicsDb[index] ?? null,
    color: catColor(BAR_CATS[index], mode),
  }));
  const finite = entries
    .map((entry) => entry.value)
    .filter((value): value is number => value !== null);
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const span = Math.max(max - min, 1);
  const bars = entries.map(({ label, value, color }) => {
    const height =
      value === null
        ? 0
        : BAR_MIN + Math.round(((value - min) / span) * (BAR_MAX - BAR_MIN));
    return {
      label,
      value,
      color,
      height,
      valueText: value === null ? '—' : value.toFixed(1),
      valueY: height + 6,
      categoryY: -6,
    };
  });
  return {
    type: 'view',
    theme: buildG2Theme(mode, token),
    legend: false,
    axis: { x: false, y: false },
    scale: {
      x: {
        type: 'band',
        domain: [...HARMONIC_LABELS],
        paddingInner: 0.4,
        paddingOuter: 0.2,
      },
      y: { type: 'linear', domain: [-20, 150], nice: false },
    },
    children: [
      {
        type: 'interval',
        animate: false,
        data: bars.filter((bar) => bar.value !== null),
        encode: { x: 'label', y: 'height', color: 'color' },
        scale: { color: { type: 'identity' } },
        style: {
          fillOpacity: 1,
          maxWidth: 44,
          radiusTopLeft: token.borderRadiusLG,
          radiusTopRight: token.borderRadiusLG,
          ...ROUGH_STYLE,
        },
        tooltip: {
          title: { field: 'label' },
          items: [{ field: 'value', name: '电平 (dB)' }],
        },
      },
      {
        type: 'text',
        animate: false,
        clip: false,
        data: bars,
        encode: { x: 'label', y: 'valueY', text: 'valueText' },
        style: {
          fontFamily: FONT_MONO,
          fontSize: token.fontSizeSM,
          fill: token.colorTextSecondary,
          textAlign: 'center',
          textBaseline: 'bottom',
        },
      },
      {
        type: 'text',
        animate: false,
        clip: false,
        data: bars,
        encode: { x: 'label', y: 'categoryY', text: 'label' },
        style: {
          fontFamily: FONT_MONO,
          fontSize: token.fontSize,
          fontWeight: 600,
          fill: token.colorText,
          textAlign: 'center',
          textBaseline: 'top',
        },
      },
    ],
  };
}
