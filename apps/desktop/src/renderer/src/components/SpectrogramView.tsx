import { Button } from '@/components/ui/button';
import { useTheme } from '@/theme';
import { useBoolean, useMemoizedFn } from 'ahooks';
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import WaveSurfer from 'wavesurfer.js';
import SpectrogramPlugin from 'wavesurfer.js/plugins/spectrogram';

export interface SpectrogramViewProps {
  readonly url: string | null;
}

/** 波形 + 声谱图：渲染交给 wavesurfer.js 的 Spectrogram 插件 */
export function SpectrogramView({
  url,
}: Readonly<SpectrogramViewProps>): ReactNode {
  const { tokens } = useTheme();
  const waveRef = useRef<HTMLElement | null>(null);
  const specRef = useRef<HTMLElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const [playing, { setTrue, setFalse }] = useBoolean(false);

  useEffect(() => {
    if (!url) return;
    const waveEl = waveRef.current as HTMLElement;
    const specEl = specRef.current as HTMLElement;
    const ws = WaveSurfer.create({
      container: waveEl,
      url,
      height: 56,
      waveColor: tokens.colorTextQuaternary,
      progressColor: tokens.colorPrimary,
      cursorColor: tokens.colorPrimary,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      plugins: [
        SpectrogramPlugin.create({
          container: specEl,
          labels: true,
          height: 160,
          fftSamples: 1024,
          frequencyMin: 0,
          frequencyMax: 8000,
          scale: 'linear',
        }),
      ],
    });
    wsRef.current = ws;
    ws.on('play', setTrue);
    ws.on('pause', setFalse);
    ws.on('finish', setFalse);
    return () => {
      wsRef.current = null;
      setFalse();
      ws.destroy();
    };
  }, [url, setFalse, setTrue, tokens.colorTextQuaternary, tokens.colorPrimary]);

  const toggle = useMemoizedFn((): void => {
    const ws = wsRef.current;
    if (ws) void ws.playPause();
  });

  return (
    <div className="flex flex-col gap-2">
      <figure ref={waveRef} className="m-0" aria-label="音频波形" />
      <figure ref={specRef} className="m-0" aria-label="声谱图" />
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={toggle}>
          {playing ? (
            <Pause
              className="size-4"
              aria-hidden="true"
              data-icon="inline-start"
            />
          ) : (
            <Play
              className="size-4"
              aria-hidden="true"
              data-icon="inline-start"
            />
          )}
          {playing ? '暂停' : '播放'}
        </Button>
        {url ? null : (
          <span className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            没有可读取的音频
          </span>
        )}
      </div>
    </div>
  );
}
