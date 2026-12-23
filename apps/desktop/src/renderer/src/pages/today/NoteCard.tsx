import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { setNote } from '@/lib/store';
import type { ReactNode } from 'react';
import { useId } from 'react';

export interface NoteCardProps {
  viewDate: string;
  note: string;
  readOnly?: boolean;
}

export function NoteCard({
  viewDate,
  note,
  readOnly = false,
}: Readonly<NoteCardProps>): ReactNode {
  const fieldId = useId();
  return (
    <Card className="py-4">
      <CardContent>
        <Field className="gap-2">
          <FieldLabel
            htmlFor={fieldId}
            className="text-[calc(13px*var(--vt-font-scale,1))] font-medium text-foreground"
          >
            今日备注：闷 / 挤 / 疼 / 气短 / 感觉不错
          </FieldLabel>
          <Textarea
            id={fieldId}
            rows={3}
            value={note}
            disabled={readOnly}
            className={readOnly ? 'cursor-not-allowed' : undefined}
            onChange={(e) => setNote(viewDate, e.target.value)}
            placeholder="疼或哑一定要写下来，下次训练前先看这行。"
          />
        </Field>
      </CardContent>
    </Card>
  );
}
