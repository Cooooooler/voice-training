import { Meter } from '@/components/ui/Meter';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm';
import { SketchLayer } from '@/components/ui/sketch';
import { toast } from '@/components/ui/toast';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { usePitchMeter } from '@/hooks/usePitchMeter';
import { useRecorder } from '@/hooks/useRecorder';
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingPlayer,
  useRecordingSeekHandlers,
} from '@/pages/record/RecordingPlayer';
import { PITCH_TICKS, meterPct, mmss } from '@/pages/record/helpers';
import { HEAT, useTheme } from '@/theme';
import { useLatest, useMemoizedFn, useUnmount } from 'ahooks';
import { Mic, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const TAKE_ID = '本次录音';

/** 复评页待提交的录音片段：提交时由页面自动入库并绑定评估 */
export interface AssessTake {
  blob: Blob;
  /** 有效音高中位数（60–400 Hz）；没测到时为 null */
  median: number | null;
}

export interface AssessRecorderProps {
  /** 当前片段测得的音高中位数；没测到（无效）时为 null */
  onF0: (hz: number | null) => void;
  /** 当前待提交的片段；没有片段或已丢弃时为 null */
  onTakeChange: (take: AssessTake | null) => void;
  /** 按钮行要渲染到的容器（卡片标题行里的占位）；为空时渲染在原地 */
  controlsContainer?: HTMLElement | null;
  /** 今天练习未完成时锁住录音与待提交片段的一切操作 */
  disabled?: boolean;
}

interface Take extends AssessTake {
  url: string;
}

export function AssessRecorder({
  onF0,
  onTakeChange,
  controlsContainer,
  disabled = false,
}: Readonly<AssessRecorderProps>): ReactNode {
  const meter = usePitchMeter();
  const { resolvedTheme: mode } = useTheme();
  const heat = HEAT[mode];
  const [take, setTake] = useState<Take | null>(null);
  const urlRef = useRef('');

  const statsRef = useLatest(meter.stats);
  const onF0Ref = useLatest(onF0);
  const onTakeChangeRef = useLatest(onTakeChange);

  useEffect(() => {
    onTakeChangeRef.current(
      take ? { blob: take.blob, median: take.median } : null,
    );
  }, [take, onTakeChangeRef]);

  const discardSource = useMemoizedFn((): void => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = '';
    }
  });

  const onBlob = useMemoizedFn((blob: Blob): void => {
    if (!blob.size) {
      toast.warning('没录到声音');
      return;
    }
    // 新片段顶替旧片段：先释放旧地址，再生成新的试听地址
    discardSource();
    const url = URL.createObjectURL(blob);
    urlRef.current = url;
    const stats = statsRef.current;
    let median: number | null = null;
    if (stats && stats.count > 0 && Number.isFinite(stats.median)) {
      const val = Math.round(stats.median);
      if (val >= 60 && val <= 400) median = val;
    }
    setTake({ blob, url, median });
    // 录完即回填读数；没测到有效音高时明确回填 null，避免沿用上一次片段的读数
    onF0Ref.current(median);
  });

  const recorder = useRecorder(onBlob);

  const relId = take ? TAKE_ID : '';
  const player = useRecordingPlayer(
    take ? [{ rel: relId, round: '', week: '', size: 0, mtime: 0 }] : [],
    take ? { [relId]: take.url } : {},
  );

  const seek = useRecordingSeekHandlers(relId, player);

  useUnmount(discardSource);

  const onStart = useMemoizedFn(async (): Promise<void> => {
    // 禁用时按钮不派发点击；此处早退兜住键盘/程序触发
    if (disabled) return;
    if (take && player.state.playing) player.toggle(relId);
    // 待提交的本地片段尚未入库，开始新录音前直接丢弃
    if (take) {
      discardSource();
      setTake(null);
    }
    let stream: MediaStream;
    try {
      stream = await meter.ensureMic();
    } catch (e) {
      toast.error(
        '拿不到麦克风：' + (e instanceof Error ? e.message : String(e)),
      );
      return;
    }
    await meter.resume();
    meter.resetStats();
    meter.startMeter();
    try {
      recorder.start(stream);
    } catch (e) {
      meter.stopMeter();
      toast.error(
        '开始录音失败：' + (e instanceof Error ? e.message : String(e)),
      );
    }
  });

  const onStop = useMemoizedFn((): void => {
    recorder.stop();
    meter.stopMeter();
  });

  const discardTake = useMemoizedFn((): void => {
    discardSource();
    setTake(null);
    onF0Ref.current(null);
  });

  const onDelete = useMemoizedFn((): void => {
    if (!take || disabled) return;
    confirmDialog({
      title: '删除本次录音',
      description: '丢弃这段尚未提交的录音？',
      confirmLabel: '删除',
      cancelLabel: '取消',
      destructive: true,
      onConfirm: () => discardTake(),
    });
  });

  // 禁用时若有片段在录，直接收尾停止，避免「停止录音」被锁后麦克风一直开着
  useEffect(() => {
    if (disabled && recorder.recording) onStop();
  }, [disabled, recorder.recording, onStop]);

  const { hz } = meter;
  const barPct = hz && hz > 0 ? meterPct(hz) : 0;
  const reading = hz ? Math.round(hz) + ' Hz' : '—';

  const controls = (
    <div className="flex flex-wrap items-center justify-end gap-[10px]">
      {recorder.recording ? (
        <Button variant="destructive" onClick={onStop} disabled={disabled}>
          停止录音
        </Button>
      ) : (
        <Button
          variant={disabled ? 'outline' : 'default'}
          onClick={() => void onStart()}
          disabled={disabled}
        >
          <Mic data-icon="inline-start" aria-hidden="true" className="size-4" />
          开始录音
        </Button>
      )}
      <span className="vt-record-timer vt-num text-[calc(14px*var(--vt-font-scale,1))] text-foreground">
        {mmss(recorder.elapsedMs)}
      </span>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3">
        {controlsContainer
          ? createPortal(controls, controlsContainer)
          : controls}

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
        </div>
      </div>
      {/* 试听/删除封装在共享播放器里没有 disabled 态：禁用时整块隐藏，不留半截可点的控件 */}
      {take && !disabled ? (
        <div
          className="vt-sketch-host vt-sketch-ink-border relative rounded-lg border-0 px-3 py-2"
          style={recordingProgressStyle(player.state)}
          {...seek}
        >
          <SketchLayer shape="rect" radius={8} roughness={0.9} inset={1.25} />
          <div className="flex flex-col gap-2">
            <span className="text-[calc(13px*var(--vt-font-scale,1))] text-foreground">
              本次录音 <span className="text-muted-foreground">待提交</span>
            </span>
            {/* 试听、删除放第二行并右对齐；时间始终显示 */}
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              <RecordingPlayerCell
                rel={relId}
                player={player}
                available={true}
              />
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="rounded-full text-destructive hover:text-destructive"
                    aria-label="删除重录"
                    onClick={() => void onDelete()}
                  >
                    <Trash2
                      data-icon="inline-start"
                      aria-hidden="true"
                      className="size-4"
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[320px]">
                  删除重录
                </TooltipContent>
              </Tooltip>
              <RecordingSeekSlider rel={relId} player={player} />
            </div>
          </div>
          <span
            data-slot="take-progress"
            aria-hidden="true"
            className="vt-rec-progress vt-rec-progress-bar pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[6px]"
            style={recordingProgressStyle(player.state)}
          />
        </div>
      ) : null}
      {/* 纯音频试听、无视频画面；S4084 误报，NOSONAR 须与元素首行同行 */}
      {/* prettier-ignore */}
      <audio // NOSONAR: 纯音频试听，无视频画面，字幕轨不适用
        ref={player.audioRef}
        preload="none"
        className="hidden"
      />
    </div>
  );
}
