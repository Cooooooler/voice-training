import { vtStore } from '@/lib/store';
import {
  DeleteOutlined,
  FolderOpenOutlined,
  LineChartOutlined,
} from '@ant-design/icons';
import {
  PageContainer,
  ProTable,
  type ProColumns,
} from '@ant-design/pro-components';
import { useStore } from '@tanstack/react-store';
import { pad2, todayISO, weekIndexForDate } from '@vt/core';
import type { RecordingItem } from '@vt/shared';
import { App, Button, Card, Select, Typography, theme } from 'antd';
import dayjs from 'dayjs';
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
import { HEAT, useTheme } from '../theme';

const KIND_OPTIONS = [
  { value: '基线', label: '基线 / 复评' },
  { value: '训练样本', label: '训练样本' },
  { value: '自由', label: '自由说话' },
];

/** 条形进度映射区间（旧版 app.js:215 的 70-320Hz） */
const METER_MIN_HZ = 70;
const METER_MAX_HZ = 320;
const TICKS = [100, 165, 220];
const MONO = 'ui-monospace, SFMono-Regular, Consolas, monospace';

function meterPct(hz: number): number {
  return Math.max(
    0,
    Math.min(100, ((hz - METER_MIN_HZ) / (METER_MAX_HZ - METER_MIN_HZ)) * 100),
  );
}

function mmss(ms: number): string {
  const s = Math.floor(ms / 1000);
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
}

function stamp(d: Date): string {
  return (
    String(d.getFullYear()) +
    pad2(d.getMonth() + 1) +
    pad2(d.getDate()) +
    '-' +
    pad2(d.getHours()) +
    pad2(d.getMinutes()) +
    pad2(d.getSeconds())
  );
}

export default function RecordPage(): ReactNode {
  const { message, modal } = App.useApp();
  const { token } = theme.useToken();
  const { resolvedTheme: mode } = useTheme();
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

  const stats = meter.stats;
  const statsText = stats
    ? '中位数 ' +
      Math.round(stats.median) +
      ' Hz · P10 ' +
      Math.round(stats.p10) +
      ' · P90 ' +
      Math.round(stats.p90) +
      ' · ' +
      stats.count +
      ' 帧'
    : '还没有检测到稳定音高（先说句话）';
  const barPct = meter.hz && meter.hz > 0 ? meterPct(meter.hz) : 0;
  const heat = HEAT[mode];

  const recColumns: ProColumns<RecordingItem>[] = [
    {
      title: '文件',
      dataIndex: 'rel',
      copyable: true,
      ellipsis: true,
    },
    {
      title: '时间',
      dataIndex: 'mtime',
      valueType: 'dateTime',
      width: 150,
      render: (_, it) => dayjs(it.mtime).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: '大小',
      dataIndex: 'size',
      valueType: 'digit',
      width: 90,
      render: (_, it) => Math.round(it.size / 1024) + ' KB',
    },
    {
      key: 'listen',
      title: '试听',
      width: 250,
      render: (_, it) =>
        sources[it.rel] ? (
          <audio
            controls
            preload="none"
            src={sources[it.rel]}
            className="h-8"
          />
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            无法读取
          </Typography.Text>
        ),
    },
    {
      key: 'analyze',
      title: '分析',
      width: 96,
      render: (_, it) => (
        <Button
          type="text"
          size="small"
          icon={<LineChartOutlined />}
          onClick={() => setAnalyzing(it)}
        >
          分析
        </Button>
      ),
    },
    {
      title: '操作',
      valueType: 'option',
      width: 96,
      render: (_, it) => (
        <Button
          type="text"
          danger
          size="small"
          icon={<DeleteOutlined />}
          onClick={() => onDelete(it.rel)}
        >
          删除
        </Button>
      ),
    },
  ];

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
        <Card title="录音与实时音高">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-[10px]">
              <Select
                value={kind}
                onChange={setKind}
                options={KIND_OPTIONS}
                style={{ width: 148 }}
              />
              {recorder.recording ? (
                <Button danger onClick={recorder.stop}>
                  停止并保存
                </Button>
              ) : (
                <Button type="primary" onClick={() => void onStart()}>
                  开始录音
                </Button>
              )}
              <Typography.Text
                style={{
                  fontFamily: MONO,
                  fontSize: 15,
                  color: token.colorTextSecondary,
                }}
              >
                {mmss(recorder.elapsedMs)}
                {recorder.justSaved ? ' (已保存)' : ''}
              </Typography.Text>
            </div>

            <div>
              <div className="mb-[6px] flex items-baseline justify-between">
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  实时音高
                </Typography.Text>
                <Typography.Text
                  strong
                  style={{ fontFamily: MONO, fontSize: 18 }}
                >
                  {meter.hz ? Math.round(meter.hz) + ' Hz' : '—'}
                </Typography.Text>
              </div>
              <div
                className="h-[10px] overflow-hidden"
                style={{ background: heat.track, borderRadius: 6 }}
              >
                <div
                  className="h-full"
                  style={{
                    width: barPct + '%',
                    background: heat.full,
                    borderRadius: 6,
                    transition: 'width 120ms linear',
                  }}
                />
              </div>
              <div className="relative mt-[2px] h-4">
                {TICKS.map((t) => (
                  <Typography.Text
                    key={t}
                    type="secondary"
                    style={{
                      position: 'absolute',
                      left: meterPct(t) + '%',
                      transform: 'translateX(-50%)',
                      fontSize: 11,
                      fontFamily: MONO,
                    }}
                  >
                    {t}
                  </Typography.Text>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Typography.Text
                  style={{
                    fontFamily: MONO,
                    fontSize: 12,
                    color: token.colorTextSecondary,
                  }}
                >
                  {statsText}
                </Typography.Text>
                <Button
                  type="link"
                  size="small"
                  onClick={meter.resetStats}
                  style={{ padding: 0 }}
                >
                  重置统计
                </Button>
              </div>
            </div>

            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              麦克风只在本地使用，音频文件直接写到 recordings/
              目录，不上传任何服务器。
            </Typography.Text>
          </div>
        </Card>

        <Card title="录音库">
          {listError ? (
            <Typography.Text type="danger">
              读取录音列表失败：{listError}
            </Typography.Text>
          ) : (
            <ProTable<RecordingItem>
              ghost
              rowKey="rel"
              columns={recColumns}
              dataSource={items}
              loading={listing}
              search={false}
              options={false}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              locale={{
                emptyText: listing
                  ? '读取中…'
                  : '还没有录音。录第一段基线会存到 recordings/W01/ 下。',
              }}
            />
          )}
        </Card>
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
