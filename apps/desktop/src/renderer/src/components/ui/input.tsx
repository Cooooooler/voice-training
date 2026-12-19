import { SketchLayer, splitWidthClass } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import * as React from 'react';

function Input({ className, ...props }: React.ComponentProps<'input'>) {
  const width = splitWidthClass(className ?? '');
  return (
    <span
      className={cn(
        'vt-sketch-host vt-sketch-field-host vt-sketch-ink-input relative inline-flex w-full max-w-full',
        width.host,
      )}
    >
      <SketchLayer shape="rect" radius={6} roughness={0.8} inset={1.25} />
      <input
        data-slot="input"
        className={cn(
          'vt-sketch-field h-9 w-full min-w-0 rounded-md border-0 bg-transparent px-3 py-1 text-base outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
          width.field,
        )}
        {...props}
      />
    </span>
  );
}

export { Input };
