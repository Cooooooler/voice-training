import {
  useInterval,
  useLatest,
  useMemoizedFn,
  useTimeout,
  useUnmount,
} from 'ahooks';
import { useRef, useState } from 'react';

const TIMESLICE_MS = 250;
/** 停止后把计时显示重置为 00:00 的延时（旧版 app.js:270 的 2.6 秒） */
const RESET_DELAY_MS = 2600;

function pickMime(): string {
  if (
    typeof MediaRecorder !== 'undefined' &&
    MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
  ) {
    return 'audio/webm;codecs=opus';
  }
  return 'audio/webm';
}

export interface Recorder {
  recording: boolean;
  /** 已经录了多久（停止后冻结再归零） */
  elapsedMs: number;
  /** 刚停止、还在 2.6 秒的「已保存」窗口里 */
  justSaved: boolean;
  start: (stream: MediaStream) => void;
  stop: () => void;
}

/**
 * MediaRecorder 封装：按 250ms 切片，停止后把 Blob 交给 onBlob。
 * 卸载时停掉录音机与所有定时器。
 */
export function useRecorder(onBlob: (blob: Blob) => void): Recorder {
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [justSaved, setJustSaved] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);

  const onBlobRef = useLatest(onBlob);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);

  useInterval(
    () => setElapsedMs(Date.now() - startedAtRef.current),
    recording ? TIMESLICE_MS : undefined,
  );

  useTimeout(
    () => {
      setResetArmed(false);
      setElapsedMs(0);
      setJustSaved(false);
    },
    resetArmed ? RESET_DELAY_MS : undefined,
  );

  const start = useMemoizedFn((stream: MediaStream): void => {
    if (recorderRef.current) return;
    const rec = new MediaRecorder(stream, { mimeType: pickMime() });
    chunksRef.current = [];
    rec.ondataavailable = (e: BlobEvent): void => {
      if (e.data?.size) chunksRef.current.push(e.data);
    };
    rec.onstop = (): void => {
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      chunksRef.current = [];
      onBlobRef.current(blob);
    };
    recorderRef.current = rec;
    rec.start(TIMESLICE_MS);
    startedAtRef.current = Date.now();
    setResetArmed(false);
    setJustSaved(false);
    setRecording(true);
    setElapsedMs(0);
  });

  const stop = useMemoizedFn((): void => {
    const rec = recorderRef.current;
    // 重复点「停止并保存」时不要重排计时器、也不要吞掉「已保存」提示
    if (!rec && !startedAtRef.current) return;
    recorderRef.current = null;
    if (rec?.state === 'recording') rec.stop();
    const finalMs = startedAtRef.current
      ? Date.now() - startedAtRef.current
      : 0;
    startedAtRef.current = 0;
    setElapsedMs(finalMs);
    setRecording(false);
    setJustSaved(finalMs > 0);
    setResetArmed(true);
  });

  useUnmount(() => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec?.state === 'recording') rec.stop();
  });

  return { recording, elapsedMs, justSaved, start, stop };
}
