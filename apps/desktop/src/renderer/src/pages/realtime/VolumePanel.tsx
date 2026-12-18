import { Meter } from '@/components/ui/Meter';
import { Metric } from '@/components/ui/Metric';
import { volumePercent } from '@/lib/realtime-analysis';
import { FONT_MONO, HEAT, useTheme } from '@/theme';
import { Typography, theme } from 'antd';
import type { ReactNode } from 'react';

export function VolumePanel({
  rmsDb,
  peakDb,
}: Readonly<{ rmsDb: number | null; peakDb: number | null }>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const heat = HEAT[mode];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Metric.Root size="md">
          <Metric.Label>RMS 音量</Metric.Label>
          <Metric.Value>
            {rmsDb === null ? '—' : rmsDb.toFixed(1) + ' dBFS'}
          </Metric.Value>
          <Metric.Hint>当前帧均方根电平</Metric.Hint>
        </Metric.Root>
        <Metric.Root size="md">
          <Metric.Label>峰值</Metric.Label>
          <Metric.Value>
            {peakDb === null ? '—' : peakDb.toFixed(1) + ' dBFS'}
          </Metric.Value>
          <Metric.Hint>当前帧最大瞬时电平</Metric.Hint>
        </Metric.Root>
      </div>
      <div>
        <Meter
          value={volumePercent(rmsDb)}
          label="RMS 音量"
          valueText={rmsDb === null ? '暂无读数' : rmsDb.toFixed(1) + ' dBFS'}
          fill={heat.full}
          track={heat.track}
          radius={6}
          live
          marker={peakDb === null ? null : volumePercent(peakDb)}
          markerColor={token.colorTextSecondary}
          className="h-[12px]"
        />
        <div className="mt-1 flex justify-between">
          {['-60', '-30', '0 dBFS'].map((tick) => (
            <Typography.Text
              key={tick}
              type="secondary"
              style={{ fontFamily: FONT_MONO, fontSize: 12 }}
            >
              {tick}
            </Typography.Text>
          ))}
        </div>
      </div>
      <Typography.Text type="secondary">
        数值越接近 0 dBFS 越响；长期大声发声可能伤嗓，请保持舒适音量。
      </Typography.Text>
    </div>
  );
}
