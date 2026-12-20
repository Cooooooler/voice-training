import { SketchLayer } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import { Slider as SliderPrimitive } from 'radix-ui';
import * as React from 'react';

const RANGE_SEED = 20260105;

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  const _values = React.useMemo(() => {
    if (Array.isArray(value)) return value;
    if (Array.isArray(defaultValue)) return defaultValue;
    return [min, max];
  }, [value, defaultValue, min, max]);

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        'relative flex w-full touch-none items-center select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          'vt-sketch-host vt-sketch-ink-border relative grow overflow-hidden rounded-full bg-transparent data-[orientation=horizontal]:h-2 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2',
        )}
      >
        <SketchLayer shape="rect" radius={999} roughness={0.6} inset={0.75} />
        <SliderPrimitive.Range
          data-slot="slider-range"
          className={cn(
            'vt-sketch-host vt-sketch-fill-bar absolute bg-transparent data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full',
          )}
        >
          <SketchLayer
            shape="rect"
            radius={999}
            roughness={0.7}
            inset={0.75}
            seed={RANGE_SEED}
            wash
          />
        </SliderPrimitive.Range>
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          className="vt-sketch-host vt-sketch-paper block size-4 shrink-0 cursor-pointer ring-ring/50 transition-[color,box-shadow,scale] duration-(--vt-dur-press) ease-out hover:scale-110 hover:ring-4 focus-visible:scale-110 focus-visible:ring-4 focus-visible:outline-hidden active:scale-125 disabled:cursor-not-allowed disabled:opacity-50 data-[disabled]:cursor-not-allowed data-[disabled]:hover:scale-100 data-[disabled]:hover:ring-0 data-[disabled]:active:scale-100"
        >
          <SketchLayer
            shape="ellipse"
            inset={1}
            roughness={0.7}
            className="vt-sketch-ink-accent"
            wash
          />
        </SliderPrimitive.Thumb>
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
