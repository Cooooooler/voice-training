import { useRealtimeAudio } from '@/hooks/useRealtimeAudio';
import { HarmonicsPanel } from '@/pages/realtime/HarmonicsPanel';
import { PitchPanel } from '@/pages/realtime/PitchPanel';
import { SpectrogramPanel } from '@/pages/realtime/SpectrogramPanel';
import { SpectrumPanel } from '@/pages/realtime/SpectrumPanel';
import { VolumePanel } from '@/pages/realtime/VolumePanel';
import { AudioOutlined, PauseCircleOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { Alert, Button, Card, Tabs, Typography } from 'antd';
import type { ReactNode } from 'react';

export default function RealtimePage(): ReactNode {
  const audio = useRealtimeAudio();
  const onToggle = (): void => {
    if (audio.running) audio.stop();
    else void audio.start();
  };
  const items = [
    {
      key: 'pitch',
      label: '音高',
      children: <PitchPanel hz={audio.hz} pitchHistory={audio.pitchHistory} />,
    },
    {
      key: 'harmonics',
      label: '谐波',
      children: <HarmonicsPanel summary={audio.harmonicsSummary} />,
    },
    {
      key: 'volume',
      label: '音量',
      children: (
        <VolumePanel
          rmsDb={audio.rmsDb}
          peakDb={audio.peakDb}
          volumeHistory={audio.volumeHistory}
        />
      ),
    },
    {
      key: 'spectrum',
      label: '频谱',
      children: (
        <SpectrumPanel
          spectrumDb={audio.spectrumDb}
          spectrumPeakDb={audio.spectrumPeakDb}
          sampleRate={audio.sampleRate}
          fftSize={audio.fftSize}
          hz={audio.hz}
        />
      ),
    },
    {
      key: 'spectrogram',
      label: '声谱图',
      children: (
        <SpectrogramPanel
          history={audio.history}
          pitchHistory={audio.pitchHistory}
        />
      ),
    },
  ];
  return (
    <PageContainer
      title="实时"
      subTitle="本地麦克风 · 实时声音监测"
      extra={
        <Button
          type={audio.running ? 'default' : 'primary'}
          danger={audio.running}
          icon={audio.running ? <PauseCircleOutlined /> : <AudioOutlined />}
          onClick={onToggle}
          aria-label={audio.running ? '停止监听' : '开始监听'}
        >
          {audio.running ? '停止监听' : '开始监听'}
        </Button>
      }
    >
      <div className="flex flex-col gap-[14px]">
        {audio.error ? (
          <Alert
            type="error"
            showIcon
            title="麦克风不可用"
            description={audio.error}
          />
        ) : null}
        <Card>
          <Tabs items={items} />
        </Card>
        <Typography.Text type="secondary">
          所有分析都在本机实时完成，不上传任何音频。
        </Typography.Text>
      </div>
    </PageContainer>
  );
}
