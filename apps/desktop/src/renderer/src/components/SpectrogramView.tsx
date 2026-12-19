import { PauseCircleOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { useBoolean, useMemoizedFn } from 'ahooks';
import { Button, theme, Typography } from 'antd';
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
  const { token } = theme.useToken();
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
      waveColor: token.colorTextQuaternary,
      progressColor: token.colorPrimary,
      cursorColor: token.colorPrimary,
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
  }, [url, setFalse, setTrue, token.colorTextQuaternary, token.colorPrimary]);

  const toggle = useMemoizedFn((): void => {
    const ws = wsRef.current;
    if (ws) void ws.playPause();
  });

  return (
    <div className="flex flex-col gap-2">
      <figure ref={waveRef} className="m-0" aria-label="音频波形" />
      <figure ref={specRef} className="m-0" aria-label="声谱图" />
      <div className="flex items-center gap-2">
        <Button
          size="small"
          icon={playing ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
          onClick={toggle}
        >
          {playing ? '暂停' : '播放'}
        </Button>
        {url ? null : (
          <Typography.Text type="secondary">没有可读取的音频</Typography.Text>
        )}
      </div>
    </div>
  );
}
