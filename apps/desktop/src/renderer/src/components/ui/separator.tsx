import { SketchLayer } from '@/components/ui/sketch';
import { cn } from '@/lib/utils';
import { Separator as SeparatorPrimitive } from 'radix-ui';
import * as React from 'react';

function Separator({
  className,
  orientation = 'horizontal',
  decorative = true,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={cn(
        'vt-sketch-host vt-sketch-ink-border shrink-0 bg-transparent data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px',
        className,
      )}
      {...props}
    >
      {orientation === 'horizontal' ? (
        <SketchLayer shape="line" inset={0} roughness={0.8} />
      ) : (
        <SketchLayer shape="rect" radius={1} inset={0} roughness={0.8} />
      )}
    </SeparatorPrimitive.Root>
  );
}

export { Separator };
