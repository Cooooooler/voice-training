import { DeleteOutlined, LineChartOutlined } from '@ant-design/icons';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import type { RecordingItem } from '@vt/shared';
import { Button, Card, Typography } from 'antd';
import dayjs from 'dayjs';
import type { ReactNode } from 'react';

export interface RecordingLibraryCardProps {
  items: RecordingItem[];
  sources: Record<string, string>;
  loading: boolean;
  error: string | null;
  onAnalyze: (item: RecordingItem) => void;
  onDelete: (rel: string) => void;
}

export function RecordingLibraryCard({
  items,
  sources,
  loading,
  error,
  onAnalyze,
  onDelete,
}: Readonly<RecordingLibraryCardProps>): ReactNode {
  const columns: ProColumns<RecordingItem>[] = [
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
          onClick={() => onAnalyze(it)}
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
    <Card title="录音库">
      {error ? (
        <Typography.Text type="danger">
          读取录音列表失败：{error}
        </Typography.Text>
      ) : (
        <ProTable<RecordingItem>
          ghost
          rowKey="rel"
          columns={columns}
          dataSource={items}
          loading={loading}
          search={false}
          options={false}
          pagination={{ pageSize: 10, showSizeChanger: false }}
          locale={{
            emptyText: loading
              ? '读取中…'
              : '还没有录音。录第一段基线会存到 recordings/W01/ 下。',
          }}
        />
      )}
    </Card>
  );
}
