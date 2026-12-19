'use client';

import { SketchLayer } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import { Progress as ProgressPrimitive } from 'radix-ui';
import * as React from 'react';

const INDICATOR_SEED = 20260105;

type IndicatorCssStyle = React.CSSProperties & {
  '--vt-sketch-fill'?: string;
};

function splitIndicatorStyle(style?: React.CSSProperties): {
  fill?: string;
  rest?: React.CSSProperties;
} {
  if (!style) return {};
  const { background, backgroundColor, ...rest } = style;
  const source = background ?? backgroundColor;
  return {
    fill: typeof source === 'string' ? source : undefined,
    rest,
  };
}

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
  const { fill, rest } = splitIndicatorStyle(indicatorStyle);
  const indicatorCssStyle: IndicatorCssStyle = {
    transform: `translateX(-${100 - (value || 0)}%)`,
    ...rest,
    ...(fill ? { '--vt-sketch-fill': fill } : {}),
  };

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
          'vt-sketch-host vt-sketch-fill-bar h-full w-full flex-1 transition-transform duration-(--vt-dur-move) ease-out motion-reduce:transition-none',
          indicatorClassName,
        )}
        style={indicatorCssStyle}
      >
        <SketchLayer
          shape="rect"
          radius={999}
          roughness={0.7}
          inset={0.75}
          seed={INDICATOR_SEED}
          wash
        />
      </ProgressPrimitive.Indicator>
    </ProgressPrimitive.Root>
  );
}

export { Progress };
