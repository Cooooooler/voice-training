import { setNote } from '@/lib/store';
import { Card, Input, Typography } from 'antd';
import type { ReactNode } from 'react';

export interface NoteCardProps {
  viewDate: string;
  note: string;
}

export function NoteCard({
  viewDate,
  note,
}: Readonly<NoteCardProps>): ReactNode {
  return (
    <Card>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        今日备注：闷 / 挤 / 疼 / 气短 / 感觉不错
      </Typography.Text>
      <Input.TextArea
        rows={3}
        style={{ marginTop: 6 }}
        value={note}
        onChange={(e) => setNote(viewDate, e.target.value)}
        placeholder="疼或哑一定要写下来，下次训练前先看这行。"
      />
    </Card>
  );
}
