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
import { recordingInUseMessage } from '@/lib/assessment-recordings';
import { vtStore } from '@/lib/store';
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingPlayer,
  useRecordingSeekHandlers,
} from '@/pages/record/RecordingPlayer';
import { PITCH_TICKS, meterPct, mmss, stamp } from '@/pages/record/helpers';
import { HEAT, useTheme } from '@/theme';
import { useSelector } from '@tanstack/react-store';
import { pad2, todayISO, weekIndexForDate } from '@vt/core';
import { useLatest, useMemoizedFn, useUnmount } from 'ahooks';
import { Mic, Save, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const UNSAVED_ID = '本次录音';

export interface AssessRecorderProps {
  /** 已保存片段测得的音高中位数；没测到（无效）时为 null */
  onF0: (hz: number | null) => void;
  /** 当前已存入录音库的片段路径；没有或未保存时为 null */
  onRecordingChange: (rel: string | null) => void;
}

interface Take {
  blob: Blob;
  url: string;
  rel: string | null;
  median: number | null;
}

export function AssessRecorder({
  onF0,
  onRecordingChange,
}: Readonly<AssessRecorderProps>): ReactNode {
  const plan = useSelector(vtStore, (s) => s.plan);
  const assessments = useSelector(vtStore, (s) => s.assessments);
  const meter = usePitchMeter();
  const { resolvedTheme: mode } = useTheme();
  const heat = HEAT[mode];
  const [take, setTake] = useState<Take | null>(null);
  const urlRef = useRef('');
  const savingRef = useRef(false);

  const statsRef = useLatest(meter.stats);
  const onF0Ref = useLatest(onF0);
  const onRecordingChangeRef = useLatest(onRecordingChange);

  useEffect(() => {
    onRecordingChangeRef.current(take?.rel ?? null);
  }, [take?.rel, onRecordingChangeRef]);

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
    setTake({ blob, url, rel: null, median });
    // 新片段尚未保存、也还没测到值：旧片段的读数不能沿用
    onF0Ref.current(null);
  });

  const recorder = useRecorder(onBlob);

  const relId = take ? (take.rel ?? UNSAVED_ID) : '';
  const player = useRecordingPlayer(
    take ? [{ rel: relId, week: '', size: 0, mtime: 0 }] : [],
    take ? { [relId]: take.url } : {},
  );

  const seek = useRecordingSeekHandlers(relId, player);

  useUnmount(discardSource);

  const onStart = useMemoizedFn(async (): Promise<void> => {
    if (take && player.state.playing) player.toggle(relId);
    // 未保存的片段不算录音库资产，开始新录音前直接丢弃
    if (take && take.rel === null) {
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

  const doSave = useMemoizedFn(async (): Promise<void> => {
    if (!take || take.rel !== null || savingRef.current) return;
    savingRef.current = true;
    try {
      const data = new Uint8Array(await take.blob.arrayBuffer());
      const week = 'W' + pad2(weekIndexForDate(plan, todayISO()));
      const kind = plan ? '复评' : '基线';
      const name = kind + '-' + stamp(new Date());
      const res = await window.vt.rec.save({ week, name, data });
      if (!res.ok) {
        toast.error('上传失败：' + res.error);
        return;
      }
      toast.success('已保存到 recordings/' + res.rel);
      setTake((prev) =>
        prev && prev.url === take.url ? { ...prev, rel: res.rel } : prev,
      );
      // 没测到有效音高也明确回填 null，避免沿用上一次片段的读数
      onF0Ref.current(take.median);
    } catch (e) {
      toast.error('上传失败：' + (e instanceof Error ? e.message : String(e)));
    } finally {
      savingRef.current = false;
    }
  });

  const onSave = useMemoizedFn((): void => {
    if (!take || take.rel !== null) return;
    confirmDialog({
      title: '保存到录音库',
      description: '将本次录音保存到录音库 recordings/ 目录？',
      confirmLabel: '保存',
      cancelLabel: '取消',
      onConfirm: () => void doSave(),
    });
  });

  const discardTake = useMemoizedFn((): void => {
    discardSource();
    setTake(null);
    onF0Ref.current(null);
  });

  // 当前片段已存入录音库且被评估引用时：删除按钮禁用，悬停说明原因
  const inUseMessage = take?.rel
    ? recordingInUseMessage(
        take.rel,
        assessments.filter((a) => a.recording === take.rel),
      )
    : null;

  const doRemove = useMemoizedFn(async (rel: string): Promise<void> => {
    if (player.state.playing) player.toggle(relId);
    const res = await window.vt.rec.remove(rel);
    if (!res.ok) {
      toast.error('删除失败：' + res.error);
      return;
    }
    toast.success('已删除，可重新录音');
    discardSource();
    setTake(null);
    onF0Ref.current(null);
  });

  const onDelete = useMemoizedFn((): void => {
    if (!take) return;
    if (take.rel === null) {
      confirmDialog({
        title: '删除本次录音',
        description: '丢弃这段尚未保存的录音？',
        confirmLabel: '删除',
        cancelLabel: '取消',
        destructive: true,
        onConfirm: () => discardTake(),
      });
      return;
    }
    const rel = take.rel;
    if (inUseMessage) return;
    confirmDialog({
      title: '删除录音',
      description: '删除录音库里的 ' + rel + ' ？此操作不可恢复。',
      confirmLabel: '删除',
      cancelLabel: '取消',
      destructive: true,
      onConfirm: () => void doRemove(rel),
    });
  });

  const { hz } = meter;
  const barPct = hz && hz > 0 ? meterPct(hz) : 0;
  const reading = hz ? Math.round(hz) + ' Hz' : '—';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-[10px]">
          {recorder.recording ? (
            <Button variant="destructive" onClick={onStop}>
              停止录音
            </Button>
          ) : (
            <Button onClick={() => void onStart()}>
              <Mic
                data-icon="inline-start"
                aria-hidden="true"
                className="size-4"
              />
              开始录音
            </Button>
          )}
          <span className="vt-record-timer vt-num text-[calc(14px*var(--vt-font-scale,1))] text-foreground">
            {mmss(recorder.elapsedMs)}
            {recorder.justSaved ? ' (已保存)' : ''}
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
        </div>
      </div>
      {take ? (
        <div
          className="vt-sketch-host vt-sketch-ink-border relative rounded-lg border-0 px-3 py-2"
          style={recordingProgressStyle(player.state)}
          {...seek}
        >
          <SketchLayer shape="rect" radius={8} roughness={0.9} inset={1.25} />
          <div className="flex flex-col gap-2">
            <span className="text-[calc(13px*var(--vt-font-scale,1))] text-foreground">
              本次录音{' '}
              <span className="vt-num text-muted-foreground">
                {take.rel ?? '未保存'}
              </span>
            </span>
            {/* 试听、保存、删除放第二行并右对齐；时间始终显示 */}
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              <RecordingPlayerCell
                rel={relId}
                player={player}
                available={true}
              />
              {take.rel === null ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="icon-sm"
                      className="rounded-full"
                      aria-label="保存录音"
                      onClick={() => void onSave()}
                    >
                      <Save
                        data-icon="inline-start"
                        aria-hidden="true"
                        className="size-4"
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">保存到录音库</TooltipContent>
                </Tooltip>
              ) : null}
              <Tooltip>
                <TooltipTrigger asChild>
                  {/* 禁用按钮不吃指针事件：由外层 span 承接悬停，并负责禁止光标 */}
                  <span
                    className={
                      inUseMessage
                        ? 'inline-flex cursor-not-allowed rounded-full [&>button:disabled]:pointer-events-none'
                        : 'inline-flex'
                    }
                  >
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="rounded-full text-destructive hover:text-destructive"
                      aria-label="删除重录"
                      disabled={Boolean(inUseMessage)}
                      onClick={() => void onDelete()}
                    >
                      <Trash2
                        data-icon="inline-start"
                        aria-hidden="true"
                        className="size-4"
                      />
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[320px]">
                  {inUseMessage ?? '删除重录'}
                </TooltipContent>
              </Tooltip>
              <RecordingSeekSlider rel={relId} player={player} />
            </div>
          </div>
        </div>
      ) : null}
      <audio ref={player.audioRef} preload="none" className="hidden" />
    </div>
  );
}
