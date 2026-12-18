import { Meter } from '@/components/ui/Meter';
import { pitchPercent } from '@/lib/realtime-analysis';
import { FONT_MONO, HEAT, useTheme } from '@/theme';
import { Typography, theme } from 'antd';
import type { ReactNode } from 'react';

const PITCH_TICKS = [100, 165, 220] as const;

export function PitchPanel({ hz }: Readonly<{ hz: number | null }>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const heat = HEAT[mode];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Typography.Text type="secondary">当前基频</Typography.Text>
        <Typography.Text
          strong
          style={{ fontFamily: FONT_MONO, fontSize: token.fontSizeHeading2 }}
        >
          {hz === null ? '—' : Math.round(hz) + ' Hz'}
        </Typography.Text>
      </div>
      <div>
        <Meter
          value={pitchPercent(hz)}
          label="实时基频"
          valueText={hz === null ? '暂无读数' : Math.round(hz) + ' Hz'}
          fill={heat.full}
          track={heat.track}
          radius={6}
          live
          className="h-[12px]"
        />
        <div className="relative mt-1 h-5">
          {PITCH_TICKS.map((tick) => (
            <Typography.Text
              key={tick}
              type="secondary"
              style={{
                position: 'absolute',
                left: pitchPercent(tick) + '%',
                transform: 'translateX(-50%)',
                fontSize: token.fontSizeSM,
                fontFamily: FONT_MONO,
              }}
            >
              {tick}
            </Typography.Text>
          ))}
        </div>
      </div>
      <Typography.Text type="secondary">
        实时跟踪麦克风基频；持续浊音时读数更稳定。正常说话通常在 100–250 Hz
        之间跳动。
      </Typography.Text>
    </div>
  );
}
