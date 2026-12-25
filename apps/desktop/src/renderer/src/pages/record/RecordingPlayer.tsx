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
  /** 离线预探测得到的 rel → 总时长（秒）；未探测到的 rel 不出现 */
  durations: Record<string, number>;
}

const EMPTY_STATE: RecordingPlayerState = {
  rel: null,
  playing: false,
  duration: 0,
  currentTime: 0,
};

function sameDurations(
  a: Record<string, number>,
  b: Record<string, number>,
): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  );
}

function progressPct(state: RecordingPlayerState): number {
  return state.duration > 0
    ? Math.min(100, Math.max(0, (state.currentTime / state.duration) * 100))
    : 0;
}

/** 进度层样式：--vt-rec-pct 供 styles.css 的 .vt-rec-progress::before 掩膜与 .vt-rec-row-progress 背景宽度消费 */
export type RecordingProgressStyle = CSSProperties & {
  '--vt-rec-pct'?: string;
};

export function recordingProgressStyle(
  state: RecordingPlayerState,
): RecordingProgressStyle | undefined {
  if (state.rel === null) return undefined;
  // 两位小数足够平滑，同时去掉多余的 0（0% / 50% / 33.33%），方便测试与消费方读取
  const pct = Number(progressPct(state).toFixed(2));
  return {
    '--vt-rec-pct': `${pct}%`,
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

/** 同一时间只允许一个播放器实例发声：当前正在播放的 audio（模块级单例） */
let activeAudio: HTMLAudioElement | null = null;

/** 让另一实例的 audio 让出播放位；对方 pause 事件会把自己的 state.playing 置 false */
function claimPlayback(audio: HTMLAudioElement): void {
  if (activeAudio !== null && activeAudio !== audio) {
    activeAudio.pause();
  }
  activeAudio = audio;
}

/** 当前 audio 停播/出错/销毁时释放播放位（只清自己的） */
function releasePlayback(audio: HTMLAudioElement): void {
  if (activeAudio === audio) activeAudio = null;
}

/** 离线预探测单个录音时长的超时兜底（毫秒） */
const DURATION_PROBE_MS = 1500;

export function useRecordingPlayer(
  items: RecordingItem[],
  sources: Record<string, string>,
): RecordingPlayerController {
  const [state, setState] = useState<RecordingPlayerState>(EMPTY_STATE);
  const [durations, setDurations] = useState<Record<string, number>>({});
  /** 已渲染进 state 的已知时长，避免探测回调重复触发渲染 */
  const renderedDurationsRef = useRef<Record<string, number>>({});
  const stateRef = useRef(state);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedSrcRef = useRef<string | null>(null);
  /** 无时长元数据的 webm（MediaRecorder 产物）已发起过一次时长探测 */
  const probingRef = useRef(false);
  /** 已完成离线预探测的 src → 时长，同一 src 不重复探测 */
  const srcDurationsRef = useRef<Map<string, number>>(new Map());
  /** 当前 sources 对应的已知时长（同步读，供 toggle/seek 用） */
  const durationsRef = useRef<Record<string, number>>({});
  /** 在途的离线探测：audio → 中止函数（中止只清理，不写结果） */
  const probesRef = useRef<Map<HTMLAudioElement, () => void>>(new Map());
  /** 正在探测中的 src，避免同一 src 并发探测 */
  const probingSrcRef = useRef<Set<string>>(new Set());
  const sourcesRef = useLatest(sources);
  const sourcesKey = useMemo(
    () =>
      Object.entries(sources)
        .map(([rel, src]) => rel + '\u0000' + src)
        .sort((a, b) => a.localeCompare(b))
        .join('\u0001'),
    [sources],
  );

  const patch = useMemoizedFn((next: Partial<RecordingPlayerState>): void => {
    const merged = { ...stateRef.current, ...next };
    stateRef.current = merged;
    setState(merged);
  });

  const reset = useMemoizedFn((): void => {
    const audio = audioRef.current;
    if (audio) releasePlayback(audio);
    loadedSrcRef.current = null;
    probingRef.current = false;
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
        releasePlayback(audio);
        patch({ playing: false });
        return;
      }
      const atEnd =
        current.duration > 0 && current.currentTime >= current.duration - 0.05;
      if (atEnd) {
        audio.currentTime = 0;
        patch({ currentTime: 0 });
      }
      claimPlayback(audio);
      patch({ playing: true });
      play(audio, rel);
      return;
    }
    loadedSrcRef.current = src;
    probingRef.current = false;
    audio.src = src;
    audio.currentTime = 0;
    claimPlayback(audio);
    const known = durationsRef.current[rel] ?? 0;
    patch({ rel, duration: known, currentTime: 0, playing: true });
    play(audio, rel);
  });

  const seek = useMemoizedFn((rel: string, ratio: number): void => {
    const audio = audioRef.current;
    if (!audio || stateRef.current.rel !== rel) return;
    let duration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : stateRef.current.duration;
    // 预探测已经知道这段录音的时长时，播放器尚未 loadedmetadata 也能拖到正确位置
    if (duration <= 0) duration = durationsRef.current[rel] ?? 0;
    if (duration <= 0) return;
    const r = Math.min(1, Math.max(0, ratio));
    const t = r * duration;
    audio.currentTime = t;
    patch({ currentTime: t });
  });

  // 组件卸载时释放单播位：audioRef.current 可能在挂载后才被赋上，需在清理时现读
  useEffect(
    () => () => {
      const audio = audioRef.current;
      if (audio) releasePlayback(audio);
    },
    [],
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const handlePlay = (): void => {
      activeAudio = audio;
      patch({ playing: true });
    };
    const handlePause = (): void => {
      releasePlayback(audio);
      patch({ playing: false });
    };
    const handleDuration = (): void => {
      const duration = audio.duration;
      // MediaRecorder 产出的 audio/webm 没有时长元数据：Chromium 在 loadedmetadata
      // 时 duration 为 Infinity，timeupdate 正常走但 progressPct 恒为 0。
      // 一次性地把 currentTime 拨到极大值，浏览器会在几毫秒内补算时长并触发
      // durationchange；随后复位到 0，先前调用的 play() 会从 0 继续播放。
      if (duration === Infinity && !probingRef.current) {
        probingRef.current = true;
        try {
          audio.currentTime = 1e101;
        } catch {
          probingRef.current = false;
        }
        return;
      }
      if (probingRef.current && Number.isFinite(duration) && duration > 0) {
        probingRef.current = false;
        try {
          audio.currentTime = 0;
        } catch {
          // 某些环境不允许回写 currentTime，保持原状态即可
        }
        patch({ duration, currentTime: 0 });
        return;
      }
      patch({ duration: Number.isFinite(duration) ? duration : 0 });
    };
    const handleTimeUpdate = (): void => {
      patch({ currentTime: audio.currentTime });
    };
    const handleEnded = (): void => {
      releasePlayback(audio);
      patch({ playing: false, currentTime: 0 });
    };
    const handleError = (): void => {
      if (stateRef.current.rel === null) return;
      releasePlayback(audio);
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
      releasePlayback(audio);
      audio.pause();
    };
  }, [patch]);

  // 离线预探测：用户还没点试听时就先用游离的 Audio 读出总时长，列表能立即显示
  // 「00:00 / 00:03」。MediaRecorder 的 webm 没有时长元数据，首次 loadedmetadata 的
  // duration 是 Infinity，这里同样用把 currentTime 拨到极大值的方式逼浏览器补算。
  useEffect(() => {
    const probes = probesRef.current;
    const probingSrcs = probingSrcRef.current;
    const stopAll = (): void => {
      for (const stop of probes.values()) stop();
      probes.clear();
      probingSrcs.clear();
    };
    stopAll();

    const known: Record<string, number> = {};
    const pending: Array<[string, string]> = [];
    for (const [rel, src] of Object.entries(sourcesRef.current)) {
      const cached = srcDurationsRef.current.get(src);
      if (cached !== undefined) known[rel] = cached;
      else if (!probingSrcs.has(src)) pending.push([rel, src]);
    }
    durationsRef.current = known;
    // 已知时长没变时不重复渲染；新增预探测结果需要同步进 state
    if (!sameDurations(renderedDurationsRef.current, known)) {
      renderedDurationsRef.current = known;
      setDurations(known);
    }
    const active = stateRef.current;
    if (active.rel !== null && active.duration <= 0) {
      const knownActive = known[active.rel];
      if (knownActive !== undefined) patch({ duration: knownActive });
    }

    for (const [rel, src] of pending) {
      probingSrcs.add(src);
      const probe = new Audio();
      let done = false;
      let tried = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = (duration?: number): void => {
        if (done) return;
        done = true;
        if (timer !== null) clearTimeout(timer);
        probe.removeEventListener('loadedmetadata', onMeta);
        probe.removeEventListener('durationchange', onMeta);
        probe.removeEventListener('error', onFail);
        probe.removeAttribute('src');
        probes.delete(probe);
        probingSrcs.delete(src);
        if (duration === undefined) return;
        srcDurationsRef.current.set(src, duration);
        if (sourcesRef.current[rel] !== src) return;
        durationsRef.current = { ...durationsRef.current, [rel]: duration };
        renderedDurationsRef.current = durationsRef.current;
        setDurations(durationsRef.current);
        // 正在试听这段时，把已知时长补给活动 state（仅在尚未拿到时长时）
        const active = stateRef.current;
        if (active.rel === rel && active.duration <= 0) {
          patch({ duration });
        }
      };
      const onMeta = (): void => {
        const duration = probe.duration;
        if (duration === Infinity) {
          // 每个探测元素只拨一次极大 currentTime，避免反复 seek 干扰补算
          if (tried) return;
          tried = true;
          try {
            probe.currentTime = 1e105;
          } catch {
            finish();
          }
          return;
        }
        if (Number.isFinite(duration) && duration > 0) finish(duration);
      };
      const onFail = (): void => finish();
      probes.set(probe, () => finish());
      probe.preload = 'metadata';
      probe.addEventListener('loadedmetadata', onMeta);
      probe.addEventListener('durationchange', onMeta);
      probe.addEventListener('error', onFail);
      timer = setTimeout(() => finish(), DURATION_PROBE_MS);
      probe.src = src;
    }
    return stopAll;
  }, [sourcesKey, patch, sourcesRef]);

  // 只依赖原始值：items / sources 换了对象引用但内容不变时不重跑，试听不被打断
  const activeRel = state.rel;
  const activeListed =
    activeRel !== null && items.some((it) => it.rel === activeRel);
  const activeSrc = activeRel === null ? undefined : sources[activeRel];
  useEffect(() => {
    if (activeRel === null) return;
    if (activeListed && activeSrc && activeSrc === loadedSrcRef.current) {
      return;
    }
    audioRef.current?.pause();
    audioRef.current?.removeAttribute('src');
    reset();
  }, [activeRel, activeListed, activeSrc, reset]);

  return { state, toggle, seek, audioRef, durations };
}

const SEEK_BAND_PX = 12;
/** 行内交互控件：落在这类元素上的指针事件属于它们自己，行拖拽进度不得拦截 */
const SEEK_EXCLUDE_SELECTOR =
  'button, a, input, select, textarea, [role="slider"], [role="button"], [role="menuitem"], [role="menu"]';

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
    const target = e.target;
    if (target instanceof Element && target.closest(SEEK_EXCLUDE_SELECTOR)) {
      return;
    }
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
  /** 录音字节仍在读取中：显示「读取中…」而不是「无法读取」 */
  loading?: boolean;
}

export function RecordingPlayerCell({
  rel,
  player,
  available,
  loading = false,
}: Readonly<RecordingPlayerCellProps>): ReactNode {
  if (!available) {
    return (
      <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
        {loading ? '读取中…' : '无法读取'}
      </span>
    );
  }
  const active = player.state.rel === rel;
  const playing = active && player.state.playing;
  const { currentTime } = player.state;
  // 活动行用实时 state.duration；未播放的行用离线预探测的总时长，未知才显示 --:--
  const duration = active
    ? player.state.duration
    : (player.durations[rel] ?? 0);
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
        {/* 时间始终展示：播放前就用预探测到的总时长显示 00:00 / 00:03，未知才显示 --:-- */}
        <span className="vt-num text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
          {mmss((active ? currentTime : 0) * 1000) +
            ' / ' +
            (duration > 0 ? mmss(duration * 1000) : '--:--')}
        </span>
      </div>
    </div>
  );
}
