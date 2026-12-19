import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Meter } from '@/components/ui/Meter';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { PitchStats } from '@/hooks/usePitchMeter';
import { PITCH_TICKS, meterPct, mmss } from '@/pages/record/helpers';
import { HEAT, useTheme } from '@/theme';
import { Mic } from 'lucide-react';
import type { ReactNode } from 'react';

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
    <Card className="gap-4 py-5">
      <CardHeader>
        <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
          录音与实时音高
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-[10px]">
            <Select value={kind} onValueChange={onKindChange}>
              <SelectTrigger className="w-[148px]" aria-label="录音类型">
                <SelectValue placeholder="选择录音类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {KIND_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {recording ? (
              <Button variant="destructive" onClick={onStop}>
                停止并保存
              </Button>
            ) : (
              <Button onClick={onStart}>
                <Mic
                  data-icon="inline-start"
                  aria-hidden="true"
                  className="size-4"
                />
                开始录音
              </Button>
            )}
            <span className="vt-record-timer vt-num text-[calc(14px*var(--vt-font-scale,1))] text-foreground">
              {mmss(elapsedMs)}
              {justSaved ? ' (已保存)' : ''}
            </span>
          </div>

          <div>
            <div className="mb-[6px] flex items-baseline justify-between">
              <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                实时音高
              </span>
              <span className="vt-num text-[calc(18px*var(--vt-font-scale,1))] font-semibold text-foreground">
                {reading}
              </span>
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
                <span
                  key={t}
                  className="vt-num absolute text-[calc(11px*var(--vt-font-scale,1))] text-muted-foreground"
                  style={{
                    left: meterPct(t) + '%',
                    transform: 'translateX(-50%)',
                  }}
                >
                  {t}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="vt-num text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
                {statsText}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={onResetStats}
                className="px-2"
              >
                重置统计
              </Button>
            </div>
          </div>

          <p className="m-0 text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            麦克风只在本地使用，音频文件直接写到 recordings/
            目录，不上传任何服务器。
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
