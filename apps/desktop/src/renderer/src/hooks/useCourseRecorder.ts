import { useLatest, useMemoizedFn, useUnmount } from 'ahooks';
import { useRef } from 'react';

const TIMESLICE_MS = 250;

function pickMime(): string {
  if (
    typeof MediaRecorder !== 'undefined' &&
    MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
  ) {
    return 'audio/webm;codecs=opus';
  }
  return 'audio/webm';
}

export interface CourseRecorderOptions {
  /** 录音器运行期出错时回调；hook 已清掉切片并释放麦克风 */
  onError?: (error: Error) => void;
}

export interface CourseRecorder {
  /** 在已拿到的麦克风流上启动 MediaRecorder；重复调用忽略 */
  start: (stream: MediaStream) => void;
  /** 自然结束：等 onstop 交齐最后一片后以完整 Blob 回调 */
  save: (onBlob: (blob: Blob) => void) => void;
  /** 提前结束 / 离开页面：丢弃全部切片，不回调 Blob，释放麦克风 */
  discard: () => void;
}

/**
 * 课程录音专用封装：按 250ms 切片，结束时由调用方声明「保存」还是「丢弃」。
 * 与 useRecorder 不同，每次 onstop 不再无条件回调 Blob。
 */
export function useCourseRecorder(
  options: CourseRecorderOptions = {},
): CourseRecorder {
  const onErrorRef = useLatest(options.onError);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const intentRef = useRef<'save' | 'discard' | null>(null);
  const onBlobRef = useRef<((blob: Blob) => void) | null>(null);

  const releaseStream = (): void => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (!stream) return;
    for (const track of stream.getTracks()) track.stop();
  };

  const stopRecorder = (rec: MediaRecorder | null): void => {
    if (rec?.state === 'recording') rec.stop();
  };

  const start = useMemoizedFn((stream: MediaStream): void => {
    if (recorderRef.current) return;
    const rec = new MediaRecorder(stream, { mimeType: pickMime() });
    recorderRef.current = rec;
    streamRef.current = stream;
    chunksRef.current = [];
    intentRef.current = null;
    onBlobRef.current = null;
    rec.ondataavailable = (e: BlobEvent): void => {
      if (e.data?.size) chunksRef.current.push(e.data);
    };
    rec.onerror = (e: Event): void => {
      recorderRef.current = null;
      chunksRef.current = [];
      intentRef.current = null;
      onBlobRef.current = null;
      releaseStream();
      const cause = (e as unknown as { error?: Error }).error;
      onErrorRef.current?.(cause ?? new Error('录音器出错'));
    };
    rec.onstop = (): void => {
      recorderRef.current = null;
      releaseStream();
      const intent = intentRef.current;
      const onBlob = onBlobRef.current;
      intentRef.current = null;
      onBlobRef.current = null;
      if (intent !== 'save' || !onBlob) {
        chunksRef.current = [];
        return;
      }
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      chunksRef.current = [];
      onBlob(blob);
    };
    try {
      rec.start(TIMESLICE_MS);
    } catch (error) {
      recorderRef.current = null;
      chunksRef.current = [];
      releaseStream();
      throw error;
    }
  });

  const save = useMemoizedFn((onBlob: (blob: Blob) => void): void => {
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'recording') {
      // 录音机已经停下：直接把现有切片当作成品交出去（空切片由调用方判空）
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      chunksRef.current = [];
      recorderRef.current = null;
      releaseStream();
      onBlob(blob);
      return;
    }
    intentRef.current = 'save';
    onBlobRef.current = onBlob;
    stopRecorder(rec);
  });

  const discard = useMemoizedFn((): void => {
    const rec = recorderRef.current;
    chunksRef.current = [];
    intentRef.current = 'discard';
    onBlobRef.current = null;
    if (!rec || rec.state !== 'recording') {
      recorderRef.current = null;
      releaseStream();
      return;
    }
    stopRecorder(rec);
  });

  useUnmount(() => {
    discard();
  });

  return { start, save, discard };
}
