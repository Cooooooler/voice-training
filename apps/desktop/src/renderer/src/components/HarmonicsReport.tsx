import { catColor, useTheme } from '@/theme';
import type { HarmonicsSummary } from '@vt/core';
import { theme, Typography } from 'antd';
import type { ReactNode } from 'react';

const MONO = 'ui-monospace, SFMono-Regular, Consolas, monospace';
const BAR_CATS = ['size', 'pitch', 'carry', 'relax', 'artic'] as const;
const HARMONIC_LABELS = ['H1', 'H2', 'H3', 'H4', 'H5'] as const;

export function formatSignedDb(value: number | null, unit = 'dB'): string {
  if (value === null) return '—';
  const sign = value > 0 ? '+' : '';
  return sign + value.toFixed(1) + ' ' + unit;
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

  if (!summary) {
    return (
      <Typography.Text type="secondary">
        没有检测到稳定的浊音谐波（需要持续发声的片段）。
      </Typography.Text>
    );
  }
  const finite = summary.harmonicsDb.filter(
    (value): value is number => value !== null,
  );
  if (finite.length === 0) {
    return (
      <Typography.Text type="secondary">
        没有检测到稳定的浊音谐波（需要持续发声的片段）。
      </Typography.Text>
    );
  }
  const max = Math.max(...finite);
  const min = Math.min(...finite);
  const span = Math.max(max - min, 1);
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
      <div
        className="flex items-end gap-3"
        style={{ height: 196 }}
        role="img"
        aria-label="H1 到 H5 谐波电平柱状图"
      >
        {HARMONIC_LABELS.map((label, index) => {
          const value = summary.harmonicsDb[index];
          const height =
            value === null ? 0 : 18 + Math.round(((value - min) / span) * 110);
          return (
            <div
              key={label}
              className="flex flex-1 flex-col items-center justify-end gap-1"
            >
              <span
                style={{
                  fontFamily: MONO,
                  fontSize: token.fontSizeSM,
                  color: token.colorTextSecondary,
                }}
              >
                {value === null ? '—' : value.toFixed(1)}
              </span>
              <div
                style={{
                  width: '100%',
                  maxWidth: 44,
                  height,
                  borderRadius: token.borderRadiusLG,
                  background: catColor(BAR_CATS[index], mode),
                  opacity: value === null ? 0.25 : 1,
                }}
              />
              <span
                style={{
                  fontFamily: MONO,
                  fontSize: token.fontSize,
                  fontWeight: 600,
                }}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>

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
