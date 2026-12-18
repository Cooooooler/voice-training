import {
  downsampleSpectrogramRow,
  PITCH_HISTORY_POINTS,
  REALTIME_FFT_SIZE,
  REALTIME_SAMPLE_INTERVAL_MS,
  SPECTROGRAM_ROWS,
  updateSpectrumPeak,
  VOLUME_HISTORY_POINTS,
} from '@/lib/realtime-analysis';
import {
  createRealtimeFrameAnalyzer,
  type RealtimeFrameAnalyzer,
} from '@/lib/realtime-frame-client';
import {
  HARMONIC_COUNT,
  summarizeHarmonics,
  type HarmonicsSummary,
} from '@vt/core';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface RealtimeAudioSnapshot {
  hz: number | null;
  pitchHistory: readonly (number | null)[];
  volumeHistory: readonly (number | null)[];
  rmsDb: number | null;
  peakDb: number | null;
  harmonicsDb: readonly (number | null)[];
  harmonicsSummary: HarmonicsSummary | null;
  spectrumDb: readonly number[];
  spectrumPeakDb: readonly number[];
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
  pitchHistory: [],
  volumeHistory: [],
  rmsDb: null,
  peakDb: null,
  harmonicsDb: EMPTY_HARMONICS,
  harmonicsSummary: null,
  spectrumDb: [],
  spectrumPeakDb: [],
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

/** 麦克风采集时域帧，音高、音量、谐波、频谱统一交给 essentia.js worker 计算。 */
export function useRealtimeAudio(): RealtimeAudio {
  const [state, setState] = useState<AudioState>({
    running: false,
    error: null,
    snapshot: EMPTY_SNAPSHOT,
  });

  const runningRef = useRef(false);
  const runIdRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const analyzerRef = useRef<RealtimeFrameAnalyzer | null>(null);
  const timeBufRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const inFlightRef = useRef(false);
  const historyRef = useRef<readonly (readonly number[])[]>([]);
  const pitchHistoryRef = useRef<readonly (number | null)[]>([]);
  const volumeHistoryRef = useRef<readonly (number | null)[]>([]);
  const lastHarmonicsRef = useRef<HarmonicsSummary | null>(null);
  const peakRef = useRef<number[]>([]);
  const lastSampleRef = useRef(0);

  const release = useCallback((): void => {
    runIdRef.current += 1;
    inFlightRef.current = false;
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

  const tick = useCallback(
    (ts: number): void => {
      if (!runningRef.current) return;
      rafRef.current = requestAnimationFrame(tick);
      if (ts - lastSampleRef.current < REALTIME_SAMPLE_INTERVAL_MS) return;
      const analyser = analyserRef.current;
      const ctx = ctxRef.current;
      if (!analyser || !ctx || inFlightRef.current) return;
      lastSampleRef.current = ts;
      const time = (timeBufRef.current ??= new Float32Array(analyser.fftSize));
      analyser.getFloatTimeDomainData(time);
      let analyzer = analyzerRef.current;
      if (analyzer === null) {
        try {
          analyzer = createRealtimeFrameAnalyzer();
          analyzerRef.current = analyzer;
        } catch (error) {
          runningRef.current = false;
          release();
          setState({
            running: false,
            error: errorMessage(error),
            snapshot: EMPTY_SNAPSHOT,
          });
          return;
        }
      }
      const run = runIdRef.current;
      const sampleRate = ctx.sampleRate;
      const fftSize = time.length;
      inFlightRef.current = true;
      analyzer.analyze(time, sampleRate).then(
        (result) => {
          if (run !== runIdRef.current) return;
          inFlightRef.current = false;
          const hz = result.pitchHz;
          const pitchHistory = [...pitchHistoryRef.current, hz].slice(
            -PITCH_HISTORY_POINTS,
          );
          pitchHistoryRef.current = pitchHistory;
          const volumeHistory = [
            ...volumeHistoryRef.current,
            result.rmsDb,
          ].slice(-VOLUME_HISTORY_POINTS);
          volumeHistoryRef.current = volumeHistory;
          const row = downsampleSpectrogramRow(
            result.spectrumDb,
            sampleRate,
            fftSize,
          );
          const history = [...historyRef.current, row].slice(-SPECTROGRAM_ROWS);
          historyRef.current = history;
          const spectrumPeakDb = updateSpectrumPeak(
            peakRef.current,
            result.spectrumDb,
          );
          peakRef.current = spectrumPeakDb;
          const harmonicsDb =
            hz === null ? EMPTY_HARMONICS : result.harmonicsDb;
          if (hz !== null) {
            lastHarmonicsRef.current = summarizeHarmonics([
              { harmonicsDb: result.harmonicsDb, balanceDb: result.balanceDb },
            ]);
          }
          setState({
            running: true,
            error: null,
            snapshot: {
              hz,
              pitchHistory,
              volumeHistory,
              rmsDb: result.rmsDb,
              peakDb: result.peakDb,
              harmonicsDb,
              harmonicsSummary: lastHarmonicsRef.current,
              spectrumDb: result.spectrumDb,
              spectrumPeakDb,
              history,
              sampleRate,
              fftSize,
            },
          });
        },
        (error: unknown) => {
          if (run !== runIdRef.current) return;
          inFlightRef.current = false;
          runningRef.current = false;
          release();
          lastHarmonicsRef.current = null;
          setState({
            running: false,
            error: errorMessage(error),
            snapshot: EMPTY_SNAPSHOT,
          });
        },
      );
    },
    [release],
  );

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
      analyser.smoothingTimeConstant = 0;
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
      runIdRef.current += 1;
      inFlightRef.current = false;
      historyRef.current = [];
      pitchHistoryRef.current = [];
      volumeHistoryRef.current = [];
      lastHarmonicsRef.current = null;
      peakRef.current = [];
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
    lastHarmonicsRef.current = null;
    setState({ running: false, error: null, snapshot: EMPTY_SNAPSHOT });
  }, [release]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      release();
      analyzerRef.current?.dispose();
      analyzerRef.current = null;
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
