import { Meter } from '@/components/ui/Meter';
import { FONT_MONO, HEAT, useTheme } from '@/theme';
import { Button, Card, Select, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import type { PitchStats } from '../../hooks/usePitchMeter';
import { PITCH_TICKS, meterPct, mmss } from './helpers';

const KIND_OPTIONS = [
  { value: '基线', label: '基线 / 复评' },
  { value: '训练样本', label: '训练样本' },
  { value: '自由', label: '自由说话' },
];

export interface RecorderCardProps {
  kind: string;
  onKindChange: (kind: string) => void;
  recording: boolean;
  elapsedMs: number;
  justSaved: boolean;
  hz: number | null;
  stats: PitchStats | null;
  onStart: () => void;
  onStop: () => void;
  onResetStats: () => void;
}

export function RecorderCard({
  kind,
  onKindChange,
  recording,
  elapsedMs,
  justSaved,
  hz,
  stats,
  onStart,
  onStop,
  onResetStats,
}: Readonly<RecorderCardProps>): ReactNode {
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
  const heat = HEAT[mode];
  const statsText = stats
    ? '中位数 ' +
      Math.round(stats.median) +
      ' Hz · P10 ' +
      Math.round(stats.p10) +
      ' · P90 ' +
      Math.round(stats.p90) +
      ' · ' +
      stats.count +
      ' 帧'
    : '还没有检测到稳定音高（先说句话）';
  const barPct = hz && hz > 0 ? meterPct(hz) : 0;
  const reading = hz ? Math.round(hz) + ' Hz' : '—';

  return (
    <Card title="录音与实时音高">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-[10px]">
          <Select
            value={kind}
            onChange={onKindChange}
            options={KIND_OPTIONS}
            style={{ width: 148 }}
          />
          {recording ? (
            <Button danger onClick={onStop}>
              停止并保存
            </Button>
          ) : (
            <Button type="primary" onClick={() => void onStart()}>
              开始录音
            </Button>
          )}
          <Typography.Text
            style={{
              fontFamily: FONT_MONO,
              fontSize: 15,
              color: token.colorTextSecondary,
            }}
          >
            {mmss(elapsedMs)}
            {justSaved ? ' (已保存)' : ''}
          </Typography.Text>
        </div>

        <div>
          <div className="mb-[6px] flex items-baseline justify-between">
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              实时音高
            </Typography.Text>
            <Typography.Text
              strong
              style={{ fontFamily: FONT_MONO, fontSize: 18 }}
            >
              {reading}
            </Typography.Text>
          </div>
          <Meter
            value={barPct}
            label="录音实时音高"
            valueText={hz ? Math.round(hz) + ' Hz' : '暂无读数'}
            fill={heat.full}
            track={heat.track}
            radius={6}
            live
            className="h-[10px]"
          />
          <div className="relative mt-[2px] h-4">
            {PITCH_TICKS.map((t) => (
              <Typography.Text
                key={t}
                type="secondary"
                style={{
                  position: 'absolute',
                  left: meterPct(t) + '%',
                  transform: 'translateX(-50%)',
                  fontSize: 11,
                  fontFamily: FONT_MONO,
                }}
              >
                {t}
              </Typography.Text>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Typography.Text
              style={{
                fontFamily: FONT_MONO,
                fontSize: 12,
                color: token.colorTextSecondary,
              }}
            >
              {statsText}
            </Typography.Text>
            <Button
              type="link"
              size="small"
              onClick={onResetStats}
              style={{ padding: 0 }}
            >
              重置统计
            </Button>
          </div>
        </div>

        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          麦克风只在本地使用，音频文件直接写到 recordings/
          目录，不上传任何服务器。
        </Typography.Text>
      </div>
    </Card>
  );
}
