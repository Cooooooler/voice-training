import { vtStore } from '@/lib/store';
import { FolderOpenOutlined } from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useStore } from '@tanstack/react-store';
import { pad2, todayISO, weekIndexForDate } from '@vt/core';
import type { RecordingItem } from '@vt/shared';
import { App, Button } from 'antd';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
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
  const [items, setItems] = useState<RecordingItem[]>([]);
  const [sources, setSources] = useState<Record<string, string>>({});
  const [listError, setListError] = useState<string | null>(null);
  const [listing, setListing] = useState(true);
  const [analyzing, setAnalyzing] = useState<RecordingItem | null>(null);

  const urlsRef = useRef<Record<string, string>>({});
  const genRef = useRef(0);
  const aliveRef = useRef(true);

  const refresh = useCallback(async (): Promise<void> => {
    const gen = ++genRef.current;
    const res = await window.vt.rec.list();
    if (gen !== genRef.current || !aliveRef.current) return;
    if (!res.ok) {
      setListError(res.error);
      setItems([]);
      setListing(false);
      return;
    }
    setItems(res.items);
    setListError(null);
    // 并发读（见 loadRecordingSources）：全部回来之后再统一判 gen、统一登记/回收 objectURL
    const created = await loadRecordingSources(res.items);
    if (gen !== genRef.current || !aliveRef.current) {
      for (const u of Object.values(created)) URL.revokeObjectURL(u);
      return;
    }
    const old = urlsRef.current;
    urlsRef.current = created;
    setSources(created);
    for (const u of Object.values(old)) URL.revokeObjectURL(u);
    setListing(false);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    // 挂载时拉一次录音列表本就是 effect 的正当用途；refresh 里没有同步 setState，
    // 只有 await 之后的异步结果，不会造成级联渲染。
    void refresh();
    return () => {
      aliveRef.current = false;
      genRef.current += 1;
      const urls = urlsRef.current;
      urlsRef.current = {};
      for (const u of Object.values(urls)) URL.revokeObjectURL(u);
    };
  }, [refresh]);

  const upload = useCallback(
    async (blob: Blob): Promise<void> => {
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
        setListing(true);
        await refresh();
      } catch (e) {
        message.error(
          '上传失败：' + (e instanceof Error ? e.message : String(e)),
        );
      }
    },
    [kind, message, refresh, plan],
  );

  const recorder = useRecorder(upload);

  const onStart = useCallback(async (): Promise<void> => {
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
  }, [message, meter, recorder]);

  const onDelete = useCallback(
    (rel: string): void => {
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
          setListing(true);
          await refresh();
        },
      });
    },
    [message, modal, refresh],
  );

  const openRecFolder = useCallback(async (): Promise<void> => {
    const res = await window.vt.rec.openFolder();
    if (res.ok) message.success('已打开 ' + res.dir);
    else message.error('打开失败：' + res.error);
  }, [message]);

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
