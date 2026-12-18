import { Metric } from '@/components/ui/Metric';
import { FONT_MONO } from '@/theme';
import type { HarmonicsSummary } from '@vt/core';
import { theme, Typography } from 'antd';
import type { ReactNode } from 'react';
import { formatSignedDb } from './spec';

interface DetailCard {
  title: string;
  heading: string;
  value: string;
  desc: string;
}

function detailCards(summary: HarmonicsSummary): DetailCard[] {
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

export interface HarmonicDetailCardsProps {
  readonly summary: HarmonicsSummary;
}

export function HarmonicDetailCards({
  summary,
}: Readonly<HarmonicDetailCardsProps>): ReactNode {
  const { token } = theme.useToken();
  return (
    <div className="flex flex-col gap-2">
      {detailCards(summary).map((card) => (
        <Metric.Root key={card.title}>
          <Metric.Label>{card.title}</Metric.Label>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <Typography.Text strong>{card.heading}</Typography.Text>
            <Typography.Text
              strong
              style={{ fontFamily: FONT_MONO, fontSize: token.fontSizeLG }}
            >
              {card.value}
            </Typography.Text>
          </div>
          <Metric.Hint>{card.desc}</Metric.Hint>
        </Metric.Root>
      ))}
    </div>
  );
}
