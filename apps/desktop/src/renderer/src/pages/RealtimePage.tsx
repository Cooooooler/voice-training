import { RevealTransition } from '@/components/ui/Motion';
import { PageHeader } from '@/components/ui/PageHeader';
import { SpringStagger } from '@/components/ui/SpringMotion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useRealtimeAudio } from '@/hooks/useRealtimeAudio';
import { HarmonicsPanel } from '@/pages/realtime/HarmonicsPanel';
import { PitchPanel } from '@/pages/realtime/PitchPanel';
import { SpectrogramPanel } from '@/pages/realtime/SpectrogramPanel';
import { SpectrumPanel } from '@/pages/realtime/SpectrumPanel';
import { VolumePanel } from '@/pages/realtime/VolumePanel';
import { AudioLines, Pause } from 'lucide-react';
import { useDeferredValue, useState, type ReactNode } from 'react';

export default function RealtimePage(): ReactNode {
  const audio = useRealtimeAudio();
  const [activeKey, setActiveKey] = useState('pitch');
  const deferredError = useDeferredValue(audio.error);
  const onToggle = (): void => {
    if (audio.running) audio.stop();
    else void audio.start();
  };
  const onTabChange = (key: string): void => {
    setActiveKey(key);
  };
  return (
    <>
      <PageHeader
        title="实时"
        subTitle="本地麦克风 · 实时声音监测"
        extra={
          <Button
            variant={audio.running ? 'outline' : 'default'}
            onClick={onToggle}
            aria-label={audio.running ? '停止监听' : '开始监听'}
          >
            {audio.running ? (
              <Pause data-icon="inline-start" aria-hidden="true" />
            ) : (
              <AudioLines data-icon="inline-start" aria-hidden="true" />
            )}
            {audio.running ? '停止监听' : '开始监听'}
          </Button>
        }
      />
      <SpringStagger className="flex flex-col gap-[14px]">
        {deferredError ? (
          <RevealTransition>
            <Alert variant="destructive">
              <AlertTitle>麦克风不可用</AlertTitle>
              <AlertDescription>{deferredError}</AlertDescription>
            </Alert>
          </RevealTransition>
        ) : null}
        <Card className="p-6">
          <Tabs value={activeKey} onValueChange={onTabChange}>
            <TabsList>
              <TabsTrigger value="pitch">音高</TabsTrigger>
              <TabsTrigger value="harmonics">谐波</TabsTrigger>
              <TabsTrigger value="volume">音量</TabsTrigger>
              <TabsTrigger value="spectrum">频谱</TabsTrigger>
              <TabsTrigger value="spectrogram">声谱图</TabsTrigger>
            </TabsList>
            {/* 实时面板持续刷新：禁掉全局 vt-tab-in 的位移/模糊入场，切 Tab 只做瞬时切换 */}
            <TabsContent value="pitch" className="[animation:none]">
              <PitchPanel hz={audio.hz} pitchHistory={audio.pitchHistory} />
            </TabsContent>
            <TabsContent value="harmonics" className="[animation:none]">
              <HarmonicsPanel summary={audio.harmonicsSummary} />
            </TabsContent>
            <TabsContent value="volume" className="[animation:none]">
              <VolumePanel
                rmsDb={audio.rmsDb}
                peakDb={audio.peakDb}
                volumeHistory={audio.volumeHistory}
              />
            </TabsContent>
            <TabsContent value="spectrum" className="[animation:none]">
              <SpectrumPanel
                spectrumDb={audio.spectrumDb}
                spectrumPeakDb={audio.spectrumPeakDb}
                sampleRate={audio.sampleRate}
                fftSize={audio.fftSize}
                hz={audio.hz}
              />
            </TabsContent>
            <TabsContent value="spectrogram" className="[animation:none]">
              <SpectrogramPanel
                history={audio.history}
                pitchHistory={audio.pitchHistory}
              />
            </TabsContent>
          </Tabs>
        </Card>
        <p className="text-[calc(13px*var(--vt-font-scale,1))] text-muted-foreground">
          所有分析都在本机实时完成，不上传任何音频。
        </p>
      </SpringStagger>
    </>
  );
}
