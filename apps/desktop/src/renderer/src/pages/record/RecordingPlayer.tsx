import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { mmss } from '@/pages/record/helpers';
import type { RecordingItem } from '@vt/shared';
import { useLatest, useMemoizedFn } from 'ahooks';
import { Pause, Play } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';

export interface RecordingPlayerState {
  rel: string | null;
  playing: boolean;
  duration: number;
  currentTime: number;
}

export interface RecordingPlayerController {
  state: RecordingPlayerState;
  toggle: (rel: string) => void;
  seek: (rel: string, ratio: number) => void;
  audioRef: RefObject<HTMLAudioElement | null>;
}

const EMPTY_STATE: RecordingPlayerState = {
  rel: null,
  playing: false,
  duration: 0,
  currentTime: 0,
};

function progressPct(state: RecordingPlayerState): number {
  return state.duration > 0
    ? Math.min(100, Math.max(0, (state.currentTime / state.duration) * 100))
    : 0;
}

export function recordingProgressStyle(
  state: RecordingPlayerState,
): CSSProperties | undefined {
  if (state.rel === null) return undefined;
  const pct = progressPct(state);
  return {
    backgroundImage: `linear-gradient(to right, var(--destructive) 0%, var(--destructive) ${pct}%, transparent ${pct}%, transparent 100%)`,
    backgroundSize: '100% 3px',
    backgroundPosition: 'bottom left',
    backgroundRepeat: 'no-repeat',
    // 提示活动行的底边可拖动改写播放进度；按钮自带 cursor-pointer 不受影响
    cursor: 'pointer',
  };
}

function errorMessage(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : '未知错误';
}

export function useRecordingPlayer(
  items: RecordingItem[],
  sources: Record<string, string>,
): RecordingPlayerController {
  const [state, setState] = useState<RecordingPlayerState>(EMPTY_STATE);
  const stateRef = useRef(state);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedSrcRef = useRef<string | null>(null);
  const itemsRef = useLatest(items);
  const sourcesRef = useLatest(sources);

  const patch = useMemoizedFn((next: Partial<RecordingPlayerState>): void => {
    const merged = { ...stateRef.current, ...next };
    stateRef.current = merged;
    setState(merged);
  });

  const reset = useMemoizedFn((): void => {
    loadedSrcRef.current = null;
    patch(EMPTY_STATE);
  });

  const play = useMemoizedFn((audio: HTMLAudioElement, rel: string): void => {
    const fail = (err: unknown): void => {
      if (stateRef.current.rel !== rel) return;
      patch({ playing: false });
      toast.error('无法试听：' + errorMessage(err));
    };
    // 部分环境（如 jsdom）的 play() 同步抛错，其余返回 Promise；分开处理两者
    const start = (): unknown => audio.play();
    let result: unknown;
    try {
      result = start();
    } catch (err) {
      fail(err);
      return;
    }
    if (result && typeof (result as Promise<void>).then === 'function') {
      (result as Promise<void>).catch(fail);
    }
  });

  const toggle = useMemoizedFn((rel: string): void => {
    const audio = audioRef.current;
    const src = sourcesRef.current[rel];
    if (!audio || !src) {
      toast.error('无法读取这段录音');
      return;
    }
    const current = stateRef.current;
    if (current.rel === rel) {
      if (current.playing) {
        audio.pause();
        patch({ playing: false });
        return;
      }
      const atEnd =
        current.duration > 0 && current.currentTime >= current.duration - 0.05;
      if (atEnd) {
        audio.currentTime = 0;
        patch({ currentTime: 0 });
      }
      patch({ playing: true });
      play(audio, rel);
      return;
    }
    loadedSrcRef.current = src;
    audio.src = src;
    audio.currentTime = 0;
    patch({ rel, duration: 0, currentTime: 0, playing: true });
    play(audio, rel);
  });

  const seek = useMemoizedFn((rel: string, ratio: number): void => {
    const audio = audioRef.current;
    if (!audio || stateRef.current.rel !== rel) return;
    const duration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : stateRef.current.duration;
    if (Number.isNaN(duration) || duration <= 0) return;
    const r = Math.min(1, Math.max(0, ratio));
    const t = r * duration;
    audio.currentTime = t;
    patch({ currentTime: t });
  });

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const handlePlay = (): void => patch({ playing: true });
    const handlePause = (): void => patch({ playing: false });
    const handleDuration = (): void => {
      patch({ duration: Number.isFinite(audio.duration) ? audio.duration : 0 });
    };
    const handleTimeUpdate = (): void => {
      patch({ currentTime: audio.currentTime });
    };
    const handleEnded = (): void => patch({ playing: false, currentTime: 0 });
    const handleError = (): void => {
      if (stateRef.current.rel === null) return;
      patch({ playing: false });
      toast.error('无法试听：录音无法播放');
    };
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('loadedmetadata', handleDuration);
    audio.addEventListener('durationchange', handleDuration);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);
    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('loadedmetadata', handleDuration);
      audio.removeEventListener('durationchange', handleDuration);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      audio.pause();
    };
  }, [patch]);

  useEffect(() => {
    const rel = state.rel;
    if (rel === null) return;
    const listed = itemsRef.current.some((it) => it.rel === rel);
    const src = sourcesRef.current[rel];
    if (listed && src && src === loadedSrcRef.current) return;
    audioRef.current?.pause();
    audioRef.current?.removeAttribute('src');
    reset();
  }, [items, sources, state.rel, itemsRef, sourcesRef, reset]);

  return { state, toggle, seek, audioRef };
}

const SEEK_BAND_PX = 12;

export interface RecordingSeekHandlers {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: PointerEvent<HTMLElement>) => void;
}

function bandRatio(el: HTMLElement, clientX: number): number {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
}

export function useRecordingSeekHandlers(
  rel: string,
  player: RecordingPlayerController,
): RecordingSeekHandlers {
  const draggingRef = useRef<boolean>(false);

  const onPointerDown = useMemoizedFn((e: PointerEvent<HTMLElement>): void => {
    if (player.state.rel !== rel || e.button !== 0) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const y = e.clientY;
    if (y < rect.bottom - SEEK_BAND_PX) return;
    e.preventDefault();
    draggingRef.current = true;
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch {
      // jsdom 等环境没有指针捕获，忽略即可
    }
    player.seek(rel, bandRatio(el, e.clientX));
  });

  const onPointerMove = useMemoizedFn((e: PointerEvent<HTMLElement>): void => {
    if (!draggingRef.current) return;
    e.preventDefault();
    const el = e.currentTarget;
    player.seek(rel, bandRatio(el, e.clientX));
  });

  const onPointerEnd = useMemoizedFn((e: PointerEvent<HTMLElement>): void => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // jsdom 等环境没有指针捕获，忽略即可
    }
  });

  return useMemo(
    () => ({
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    }),
    [onPointerDown, onPointerMove, onPointerEnd],
  );
}

export interface RecordingSeekSliderProps {
  rel: string;
  player: RecordingPlayerController;
}

export function RecordingSeekSlider({
  rel,
  player,
}: Readonly<RecordingSeekSliderProps>): ReactNode {
  const { duration, currentTime } = player.state;
  const pct = progressPct(player.state);

  const onKeyDown = useMemoizedFn((e: KeyboardEvent<HTMLDivElement>): void => {
    let target: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') target = pct + 5;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') target = pct - 5;
    else if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = 100;
    if (target === null) return;
    e.preventDefault();
    player.seek(rel, Math.min(100, Math.max(0, target)) / 100);
  });

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={'调整试听进度 ' + rel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-valuetext={
        mmss(currentTime * 1000) +
        ' / ' +
        (duration > 0 ? mmss(duration * 1000) : '--:--')
      }
      className="sr-only"
      onKeyDown={onKeyDown}
    />
  );
}

export interface RecordingPlayerCellProps {
  rel: string;
  player: RecordingPlayerController;
  available: boolean;
}

export function RecordingPlayerCell({
  rel,
  player,
  available,
}: Readonly<RecordingPlayerCellProps>): ReactNode {
  if (!available) {
    return (
      <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
        无法读取
      </span>
    );
  }
  const active = player.state.rel === rel;
  const playing = active && player.state.playing;
  const { duration, currentTime } = player.state;
  return (
    <div className="flex min-w-[128px] flex-col gap-1">
      <div className="flex items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={(playing ? '暂停 ' : '试听 ') + rel}
              onClick={() => player.toggle(rel)}
            >
              {playing ? (
                <Pause
                  data-icon="inline-start"
                  aria-hidden="true"
                  className="size-4"
                />
              ) : (
                <Play
                  data-icon="inline-start"
                  aria-hidden="true"
                  className="size-4"
                />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">
            {playing ? '暂停' : '试听'}
          </TooltipContent>
        </Tooltip>
        {/* 时间始终展示：非活动行显示 00:00 / --:--，活动行显示真实进度 */}
        <span className="vt-num text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
          {mmss((active ? currentTime : 0) * 1000) +
            ' / ' +
            (active && duration > 0 ? mmss(duration * 1000) : '--:--')}
        </span>
      </div>
    </div>
  );
}
