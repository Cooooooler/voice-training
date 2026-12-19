import { vtStore } from '@/lib/store';
import { FolderOpenOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useStore } from '@tanstack/react-store';
import { pad2, todayISO, weekIndexForDate } from '@vt/core';
import type { RecordingItem } from '@vt/shared';
import { useMemoizedFn, useRequest, useUnmount } from 'ahooks';
import { App, Button } from 'antd';
import { useRef, useState, type ReactNode } from 'react';
import { AudioAnalysisDrawer } from '../components/AudioAnalysisDrawer';
import { usePitchMeter } from '../hooks/usePitchMeter';
import { useRecorder } from '../hooks/useRecorder';
import { loadRecordingSources } from '../lib/recordings';
import { RecorderCard } from './record/RecorderCard';
import { RecordingLibraryCard } from './record/RecordingLibraryCard';
import { stamp } from './record/helpers';

export default function RecordPage(): ReactNode {
  const { message, modal } = App.useApp();
  const plan = useStore(vtStore, (s) => s.plan);
  const meter = usePitchMeter();

  const [kind, setKind] = useState<string>('基线');
  const [analyzing, setAnalyzing] = useState<RecordingItem | null>(null);

  const urlsRef = useRef<Record<string, string>>({});
  const runRef = useRef(0);

  const { data, error, loading, refreshAsync } = useRequest(
    async () => {
      // runRef 只用于过期时回收 objectURL，与 useRequest 的取消计数无关
      const run = ++runRef.current;
      const res = await window.vt.rec.list();
      if (!res.ok) throw new Error(res.error);
      const sources = await loadRecordingSources(res.items);
      if (run !== runRef.current) {
        for (const u of Object.values(sources)) URL.revokeObjectURL(u);
        throw new Error('stale');
      }
      return { items: res.items, sources };
    },
    {
      onError() {
        // 错误已由 error state 交给列表区展示，这里不再重复打印
      },
      onSuccess(next) {
        const old = urlsRef.current;
        urlsRef.current = next.sources;
        for (const u of Object.values(old)) URL.revokeObjectURL(u);
      },
    },
  );

  useUnmount(() => {
    runRef.current += 1;
    const urls = urlsRef.current;
    urlsRef.current = {};
    for (const u of Object.values(urls)) URL.revokeObjectURL(u);
  });

  const items = data?.items ?? [];
  const sources = data?.sources ?? {};
  const listing = loading;
  let listError: string | null = null;
  if (error) {
    listError = error instanceof Error ? error.message : String(error);
  }

  const upload = useMemoizedFn(async (blob: Blob): Promise<void> => {
    if (!blob.size) {
      message.warning('没录到声音');
      return;
    }
    const week = 'W' + pad2(weekIndexForDate(plan, todayISO()));
    const name = kind + '-' + stamp(new Date());
    try {
      const data = new Uint8Array(await blob.arrayBuffer());
      const res = await window.vt.rec.save({ week, name, data });
      if (!res.ok) {
        message.error('上传失败：' + res.error);
        return;
      }
      message.success('已保存到 recordings/' + res.rel);
      await refreshAsync().catch(() => undefined);
    } catch (e) {
      message.error(
        '上传失败：' + (e instanceof Error ? e.message : String(e)),
      );
    }
  });

  const recorder = useRecorder(upload);

  const onStart = useMemoizedFn(async (): Promise<void> => {
    let stream: MediaStream;
    try {
      stream = await meter.ensureMic();
    } catch (e) {
      message.error(
        '拿不到麦克风：' + (e instanceof Error ? e.message : String(e)),
      );
      return;
    }
    await meter.resume();
    meter.resetStats();
    meter.startMeter();
    try {
      recorder.start(stream);
    } catch (e) {
      message.error(
        '开始录音失败：' + (e instanceof Error ? e.message : String(e)),
      );
    }
  });

  const onDelete = useMemoizedFn((rel: string): void => {
    modal.confirm({
      title: '删除录音',
      content: '删除 ' + rel + ' ？',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        const res = await window.vt.rec.remove(rel);
        if (!res.ok) {
          message.error('删除失败：' + res.error);
          return;
        }
        message.success('已删除 ' + rel);
        await refreshAsync().catch(() => undefined);
      },
    });
  });

  const openRecFolder = useMemoizedFn(async (): Promise<void> => {
    const res = await window.vt.rec.openFolder();
    if (res.ok) message.success('已打开 ' + res.dir);
    else message.error('打开失败：' + res.error);
  });

  return (
    <PageContainer
      title="录音"
      subTitle="本地录音 · 不上传任何服务器"
      extra={
        <Button
          icon={<FolderOpenOutlined />}
          onClick={() => void openRecFolder()}
        >
          在资源管理器打开 recordings
        </Button>
      }
    >
      <div className="flex flex-col gap-[14px]">
        <RecorderCard
          kind={kind}
          onKindChange={setKind}
          recording={recorder.recording}
          elapsedMs={recorder.elapsedMs}
          justSaved={recorder.justSaved}
          hz={meter.hz}
          stats={meter.stats}
          onStart={onStart}
          onStop={recorder.stop}
          onResetStats={meter.resetStats}
        />
        <RecordingLibraryCard
          items={items}
          sources={sources}
          loading={listing}
          error={listError}
          onAnalyze={setAnalyzing}
          onDelete={onDelete}
        />
        <AudioAnalysisDrawer
          open={analyzing !== null}
          rel={analyzing?.rel ?? null}
          sourceUrl={analyzing ? (sources[analyzing.rel] ?? null) : null}
          onClose={() => setAnalyzing(null)}
        />
      </div>
    </PageContainer>
  );
}
