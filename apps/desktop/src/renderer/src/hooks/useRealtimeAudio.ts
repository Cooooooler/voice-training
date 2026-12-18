import {
  downsampleByTwo,
  downsampleSpectrogramRow,
  harmonicsFromSpectrum,
  measureTimeDomain,
  REALTIME_FFT_SIZE,
  SPECTROGRAM_ROWS,
} from '@/lib/realtime-analysis';
import { autoCorrelate, HARMONIC_COUNT } from '@vt/core';
import { useCallback, useEffect, useRef, useState } from 'react';

const SAMPLE_INTERVAL_MS = 70;

export interface RealtimeAudioSnapshot {
  hz: number | null;
  rmsDb: number | null;
  peakDb: number | null;
  harmonicsDb: readonly (number | null)[];
  spectrumDb: readonly number[];
  history: readonly (readonly number[])[];
  sampleRate: number;
  fftSize: number;
}

export interface RealtimeAudio extends RealtimeAudioSnapshot {
  running: boolean;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
}

const EMPTY_HARMONICS: readonly (number | null)[] = Array.from(
  { length: HARMONIC_COUNT },
  () => null,
);

const EMPTY_SNAPSHOT: RealtimeAudioSnapshot = {
  hz: null,
  rmsDb: null,
  peakDb: null,
  harmonicsDb: EMPTY_HARMONICS,
  spectrumDb: [],
  history: [],
  sampleRate: 0,
  fftSize: REALTIME_FFT_SIZE,
};

interface AudioState {
  running: boolean;
  error: string | null;
  snapshot: RealtimeAudioSnapshot;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 麦克风 + AnalyserNode 的实时音频帧：音高、音量、谐波、频谱与声谱历史。 */
export function useRealtimeAudio(): RealtimeAudio {
  const [state, setState] = useState<AudioState>({
    running: false,
    error: null,
    snapshot: EMPTY_SNAPSHOT,
  });

  const runningRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const timeBufRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const freqBufRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const decBufRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const historyRef = useRef<readonly (readonly number[])[]>([]);
  const lastSampleRef = useRef(0);

  const release = useCallback((): void => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    const ctx = ctxRef.current;
    ctxRef.current = null;
    analyserRef.current = null;
    if (ctx) void ctx.close();
  }, []);

  const tick = useCallback((ts: number): void => {
    if (!runningRef.current) return;
    rafRef.current = requestAnimationFrame(tick);
    if (ts - lastSampleRef.current < SAMPLE_INTERVAL_MS) return;
    lastSampleRef.current = ts;
    const analyser = analyserRef.current;
    const ctx = ctxRef.current;
    if (!analyser || !ctx) return;
    const time = (timeBufRef.current ??= new Float32Array(analyser.fftSize));
    const freq = (freqBufRef.current ??= new Float32Array(
      analyser.frequencyBinCount,
    ));
    analyser.getFloatTimeDomainData(time);
    analyser.getFloatFrequencyData(freq);
    const measured = measureTimeDomain(time);
    const dec = (decBufRef.current ??= new Float32Array(time.length / 2));
    downsampleByTwo(time, dec);
    // dec 是每两个采样取一个，实际采样率减半，否则基频会被算成两倍。
    const detected = autoCorrelate(dec, ctx.sampleRate / 2);
    const hz = detected > 0 ? detected : null;
    const row = downsampleSpectrogramRow(
      freq,
      ctx.sampleRate,
      analyser.fftSize,
    );
    const history = [...historyRef.current, row].slice(-SPECTROGRAM_ROWS);
    historyRef.current = history;
    setState({
      running: true,
      error: null,
      snapshot: {
        hz,
        rmsDb: measured.rmsDb,
        peakDb: measured.peakDb,
        harmonicsDb:
          hz === null
            ? EMPTY_HARMONICS
            : harmonicsFromSpectrum(freq, ctx.sampleRate, analyser.fftSize, hz),
        spectrumDb: Array.from(freq),
        history,
        sampleRate: ctx.sampleRate,
        fftSize: analyser.fftSize,
      },
    });
  }, []);

  const openAudio = useCallback(async (): Promise<void> => {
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
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = REALTIME_FFT_SIZE;
      analyser.smoothingTimeConstant = 0.6;
      ctx.createMediaStreamSource(stream).connect(analyser);
      streamRef.current = stream;
      analyserRef.current = analyser;
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      throw error;
    }
  }, []);

  const start = useCallback(async (): Promise<void> => {
    if (runningRef.current) return;
    runningRef.current = true;
    setState((prev) => ({ ...prev, error: null }));
    try {
      await openAudio();
      const ctx = ctxRef.current;
      if (ctx?.state === 'suspended') await ctx.resume();
      historyRef.current = [];
      lastSampleRef.current = 0;
      setState({ running: true, error: null, snapshot: EMPTY_SNAPSHOT });
      rafRef.current = requestAnimationFrame(tick);
    } catch (error) {
      runningRef.current = false;
      release();
      setState({
        running: false,
        error: errorMessage(error),
        snapshot: EMPTY_SNAPSHOT,
      });
    }
  }, [openAudio, release, tick]);

  const stop = useCallback((): void => {
    runningRef.current = false;
    release();
    setState({ running: false, error: null, snapshot: EMPTY_SNAPSHOT });
  }, [release]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      release();
    };
  }, [release]);

  return {
    ...state.snapshot,
    running: state.running,
    error: state.error,
    start,
    stop,
  };
}
