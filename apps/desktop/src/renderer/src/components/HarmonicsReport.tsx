import { G2Chart } from '@/components/charts/G2Chart';
import {
  buildG2Theme,
  catColor,
  useTheme,
  type ColorMode,
  type G2Palette,
} from '@/theme';
import type { G2Spec } from '@antv/g2';
import type { HarmonicsSummary } from '@vt/core';
import { theme, Typography } from 'antd';
import { useMemo, type ReactNode } from 'react';

const MONO = 'ui-monospace, SFMono-Regular, Consolas, monospace';
const BAR_CATS = ['size', 'pitch', 'carry', 'relax', 'artic'] as const;
const HARMONIC_LABELS = ['H1', 'H2', 'H3', 'H4', 'H5'] as const;
const CHART_HEIGHT = 196;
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
          fontFamily: MONO,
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
          fontFamily: MONO,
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

function detailCards(summary: HarmonicsSummary): {
  title: string;
  heading: string;
  value: string;
  desc: string;
}[] {
  return [
    {
      title: '气声 / 压声',
      heading: 'H1–H2 表示更紧绷的发声模式',
      value: formatSignedDb(summary.h1h2),
      desc: 'H1 与 H2 的差距越大通常气声越重；差距越小则声音越紧绷。',
    },
    {
      title: '更暗 / 更亮',
      heading: 'H1–H5 与高频谐波强弱',
      value: formatSignedDb(summary.h1h5),
      desc: '衰减速率越快，听感通常越暗沉；高频谐波越强，听感通常越明亮。',
    },
    {
      title: '频谱倾斜',
      heading: 'H1–H5 频段的谱线倾斜度',
      value: formatSignedDb(summary.tilt, 'dB/oct'),
      desc: '负斜率越陡，高次谐波衰减越快；斜率越平缓，高次谐波保留越强。',
    },
    {
      title: '低频 / 高频平衡',
      heading: '以 1 kHz 为分界的谱能量比',
      value: formatSignedDb(summary.balance),
      desc: '10·log10(1 kHz 以下能量 / 1 kHz 以上能量)；负值表示高频能量更强。',
    },
  ];
}

export interface HarmonicsReportProps {
  readonly summary: HarmonicsSummary | null;
}

export function HarmonicsReport({
  summary,
}: Readonly<HarmonicsReportProps>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const spec = useMemo(
    () =>
      summary && summary.harmonicsDb.some((value) => value !== null)
        ? buildHarmonicsSpec(summary, mode, token)
        : null,
    [summary, mode, token],
  );

  if (!summary || !spec) {
    return (
      <Typography.Text type="secondary">
        没有检测到稳定的浊音谐波（需要持续发声的片段）。
      </Typography.Text>
    );
  }
  const quadrant = summary.quadrant;
  const dot =
    quadrant && summary.tilt !== null
      ? {
          x: Math.min(0.94, Math.max(0.06, (summary.tilt + 10) / 10)),
          y: quadrant.quality === 'pressed' ? 0.16 : 0.84,
        }
      : null;

  return (
    <div className="flex flex-col gap-4">
      <G2Chart
        spec={spec}
        ariaLabel="H1 到 H5 谐波电平柱状图"
        height={CHART_HEIGHT}
      />

      <div className="flex flex-col gap-2">
        {detailCards(summary).map((card) => (
          <div
            key={card.title}
            style={{
              background: token.colorFillQuaternary,
              borderRadius: token.borderRadiusLG,
              padding: token.paddingSM,
            }}
          >
            <Typography.Text
              type="secondary"
              style={{ fontSize: token.fontSizeSM }}
            >
              {card.title}
            </Typography.Text>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Typography.Text strong>{card.heading}</Typography.Text>
              <Typography.Text
                strong
                style={{ fontFamily: MONO, fontSize: token.fontSizeLG }}
              >
                {card.value}
              </Typography.Text>
            </div>
            <Typography.Text
              type="secondary"
              style={{ fontSize: token.fontSizeSM }}
            >
              {card.desc}
            </Typography.Text>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <Typography.Text strong>
          {quadrant ? quadrant.label : '—'}
        </Typography.Text>
        <svg
          viewBox="0 0 320 200"
          className="w-full"
          style={{ maxWidth: 420 }}
          role="img"
          aria-label="发声象限参考图"
        >
          <rect
            x={0}
            y={0}
            width={320}
            height={200}
            rx={token.borderRadiusLG}
            fill={token.colorFillQuaternary}
          />
          <line
            x1={160}
            y1={14}
            x2={160}
            y2={186}
            stroke={token.colorBorder}
            strokeDasharray="6 6"
          />
          <line
            x1={18}
            y1={100}
            x2={302}
            y2={100}
            stroke={token.colorBorder}
            strokeDasharray="6 6"
          />
          <text
            x={160}
            y={24}
            textAnchor="middle"
            fontSize={token.fontSizeSM}
            fill={token.colorTextSecondary}
          >
            已按压
          </text>
          <text
            x={160}
            y={194}
            textAnchor="middle"
            fontSize={token.fontSizeSM}
            fill={token.colorTextSecondary}
          >
            更轻柔
          </text>
          <text
            x={26}
            y={96}
            fontSize={token.fontSizeSM}
            fill={token.colorTextSecondary}
          >
            更深色
          </text>
          <text
            x={294}
            y={96}
            textAnchor="end"
            fontSize={token.fontSizeSM}
            fill={token.colorTextSecondary}
          >
            更明亮
          </text>
          {dot ? (
            <>
              <circle
                cx={18 + dot.x * 284}
                cy={14 + dot.y * 172}
                r={14}
                fill={token.colorPrimary}
                opacity={0.18}
              />
              <circle
                cx={18 + dot.x * 284}
                cy={14 + dot.y * 172}
                r={7}
                fill={token.colorPrimary}
              />
            </>
          ) : null}
        </svg>
        <Typography.Text
          type="secondary"
          style={{ fontSize: token.fontSizeSM }}
        >
          象限为固定阈值的启发式映射（H1–H2 4 dB、倾斜 -4
          dB/oct），仅作训练参考。
        </Typography.Text>
      </div>
    </div>
  );
}
