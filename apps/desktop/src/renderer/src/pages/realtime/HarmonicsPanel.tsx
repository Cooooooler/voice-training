import { Meter } from '@/components/ui/Meter';
import { harmonicPercent } from '@/lib/realtime-analysis';
import { FONT_MONO, catColor, useTheme } from '@/theme';
import { Typography } from 'antd';
import type { ReactNode } from 'react';

const HARMONIC_LABELS = ['H1', 'H2', 'H3', 'H4', 'H5'] as const;
const HARMONIC_CATS = ['size', 'pitch', 'carry', 'relax', 'artic'] as const;

export function HarmonicsPanel({
  values,
}: Readonly<{ values: readonly (number | null)[] }>): ReactNode {
  const { resolvedTheme: mode } = useTheme();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-[220px] items-end justify-around gap-4">
        {HARMONIC_LABELS.map((label, index) => {
          const db = values[index] ?? null;
          return (
            <div
              key={label}
              className="flex flex-1 flex-col items-center gap-2"
            >
              <Typography.Text
                strong
                style={{ fontFamily: FONT_MONO, fontSize: 13 }}
              >
                {db === null ? '—' : db.toFixed(1) + ' dB'}
              </Typography.Text>
              <Meter
                orientation="vertical"
                value={harmonicPercent(db)}
                label={label + ' 谐波电平'}
                valueText={db === null ? '暂无读数' : db.toFixed(1) + ' dB'}
                fill={catColor(HARMONIC_CATS[index], mode)}
                radius={8}
                className="h-[150px] w-full max-w-[64px]"
              />
              <Typography.Text
                type="secondary"
                style={{ fontFamily: FONT_MONO, fontSize: 12 }}
              >
                {label}
              </Typography.Text>
            </div>
          );
        })}
      </div>
      <Typography.Text type="secondary">
        H1–H5 为当前基频对应的高次谐波电平；仅供训练对比，不构成医学诊断。
      </Typography.Text>
    </div>
  );
}
