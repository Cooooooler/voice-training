import { SketchLayer, splitWidthClass } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import * as React from 'react';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  const width = splitWidthClass(className ?? '');
  return (
    <span
      className={cn(
        'vt-sketch-host vt-sketch-field-host vt-sketch-ink-input relative flex w-full max-w-full',
        width.host,
      )}
    >
      <SketchLayer shape="rect" radius={6} roughness={0.85} inset={1.25} />
      <textarea
        data-slot="textarea"
        className={cn(
          'vt-sketch-field flex field-sizing-content min-h-16 w-full rounded-md border-0 bg-transparent px-3 py-2 text-base outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
          width.field,
        )}
        {...props}
      />
    </span>
  );
}

export { Textarea };
