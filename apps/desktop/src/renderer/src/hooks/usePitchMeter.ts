import { REALTIME_FRAME_SIZE } from '@/lib/audio-analysis-config';
import {
  createRealtimeFrameAnalyzer,
  type RealtimeFrameAnalyzer,
} from '@/lib/realtime-frame-client';
import { median, pct } from '@vt/core';
import { useCallback, useEffect, useRef, useState } from 'react';

/** 每 70ms 采一帧（旧版 app.js:198-226 的节流值） */
const SAMPLE_INTERVAL_MS = 70;
/**
 * 统计每帧都要做 3 次排序（中位数 + P10 + P90），帧数还会随会话线性增长；
 * 它只是给人看的文字，2.5 次/秒足够，不必跟着 70ms 的采样跑。
 */
const STATS_INTERVAL_MS = 400;

export interface PitchStats {
  median: number;
  p10: number;
  p90: number;
  count: number;
}

export interface PitchMeter {
  /** 最近一次检测到的基频；无声时保留上一次的值，未开始时为 null */
  hz: number | null;
  /** null 表示还没有任何一帧 */
  stats: PitchStats | null;
  micOpened: boolean;
  ensureMic: () => Promise<MediaStream>;
  resume: () => Promise<void>;
  startMeter: () => void;
  stopMeter: () => void;
  resetStats: () => void;
}

function summarize(frames: number[]): PitchStats | null {
  if (!frames.length) return null;
  return {
    median: median(frames),
    p10: pct(frames, 0.1),
    p90: pct(frames, 0.9),
    count: frames.length,
  };
}

function sameStats(a: PitchStats | null, b: PitchStats | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.median === b.median &&
    a.p10 === b.p10 &&
    a.p90 === b.p90 &&
    a.count === b.count
  );
}

/**
 * 麦克风 + AnalyserNode 采样，音高检测交给 essentia.js worker（YIN FFT）。
 * 卸载时取消 RAF、停掉音轨、关闭 AudioContext 并释放分析 worker。
 */
export function usePitchMeter(): PitchMeter {
  const [hz, setHz] = useState<number | null>(null);
  const [stats, setStats] = useState<PitchStats | null>(null);
  const [micOpened, setMicOpened] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const analyzerRef = useRef<RealtimeFrameAnalyzer | null>(null);
  const rafRef = useRef<number | null>(null);
  const framesRef = useRef<number[]>([]);
  const lastSampleRef = useRef(0);
  const lastStatsAtRef = useRef(0);
  const statsRef = useRef<PitchStats | null>(null);
  const rawRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const activeRef = useRef(false);
  const runRef = useRef(0);
  const inFlightRef = useRef(false);

  const ensureMic = useCallback(async (): Promise<MediaStream> => {
    if (streamRef.current && analyserRef.current) return streamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new Ctor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = REALTIME_FRAME_SIZE;
      analyser.smoothingTimeConstant = 0;
      ctx.createMediaStreamSource(stream).connect(analyser);
      streamRef.current = stream;
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      setMicOpened(true);
      return stream;
    } catch (e) {
      for (const t of stream.getTracks()) t.stop();
      throw e;
    }
  }, []);

  const resume = useCallback(async (): Promise<void> => {
    const ctx = ctxRef.current;
    if (ctx?.state === 'suspended') await ctx.resume();
  }, []);

  const startMeter = useCallback((): void => {
    if (rafRef.current !== null) return;
    activeRef.current = true;
    runRef.current += 1;
    lastSampleRef.current = 0;
    inFlightRef.current = false;
    const tick = (ts: number): void => {
      if (!activeRef.current) return;
      rafRef.current = requestAnimationFrame(tick);
      const analyser = analyserRef.current;
      const ctx = ctxRef.current;
      if (!analyser || !ctx) return;
      if (ts - lastSampleRef.current < SAMPLE_INTERVAL_MS) return;
      lastSampleRef.current = ts;
      if (inFlightRef.current) return;
      const raw = (rawRef.current ??= new Float32Array(analyser.fftSize));
      analyser.getFloatTimeDomainData(raw);
      let analyzer = analyzerRef.current;
      if (analyzer === null) {
        try {
          analyzer = createRealtimeFrameAnalyzer();
          analyzerRef.current = analyzer;
        } catch {
          return;
        }
      }
      const run = runRef.current;
      const sampledAt = ts;
      inFlightRef.current = true;
      analyzer.analyze(raw, ctx.sampleRate).then(
        (result) => {
          if (run !== runRef.current) return;
          inFlightRef.current = false;
          if (result.pitchHz !== null) {
            framesRef.current.push(result.pitchHz);
            setHz(result.pitchHz);
          }
          if (sampledAt - lastStatsAtRef.current < STATS_INTERVAL_MS) return;
          lastStatsAtRef.current = sampledAt;
          const next = summarize(framesRef.current);
          if (!sameStats(next, statsRef.current)) {
            statsRef.current = next;
            setStats(next);
          }
        },
        () => {
          if (run === runRef.current) inFlightRef.current = false;
        },
      );
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const stopMeter = useCallback((): void => {
    activeRef.current = false;
    runRef.current += 1;
    inFlightRef.current = false;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setHz(null);
  }, []);

  const resetStats = useCallback((): void => {
    framesRef.current = [];
    statsRef.current = null;
    setStats(null);
  }, []);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      runRef.current += 1;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      const stream = streamRef.current;
      streamRef.current = null;
      if (stream) for (const t of stream.getTracks()) t.stop();
      const ctx = ctxRef.current;
      ctxRef.current = null;
      analyserRef.current = null;
      if (ctx) void ctx.close();
      analyzerRef.current?.dispose();
      analyzerRef.current = null;
    };
  }, []);

  return {
    hz,
    stats,
    micOpened,
    ensureMic,
    resume,
    startMeter,
    stopMeter,
    resetStats,
  };
}
