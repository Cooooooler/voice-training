'use client';

import { cn } from '@/lib/utils';
import { Progress as ProgressPrimitive } from 'radix-ui';
import * as React from 'react';
import { SketchLayer } from './sketch';

function Progress({
  className,
  value,
  indicatorClassName,
  indicatorStyle,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  indicatorClassName?: string;
  indicatorStyle?: React.CSSProperties;
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={cn(
        'vt-sketch-host vt-sketch-ink-border relative h-2 w-full overflow-hidden bg-transparent',
        className,
      )}
      {...props}
    >
      <SketchLayer shape="rect" radius={999} roughness={0.7} inset={0.75} />
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          'h-full w-full flex-1 bg-primary transition-transform duration-(--vt-dur-move) ease-out',
          indicatorClassName,
        )}
        style={{
          transform: `translateX(-${100 - (value || 0)}%)`,
          ...indicatorStyle,
        }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
