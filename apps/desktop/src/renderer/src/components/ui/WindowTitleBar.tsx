import { AudioLines } from 'lucide-react';
import type { ReactNode } from 'react';
import { SketchLayer } from './sketch';

/** 自绘窗口报头：整条可拖拽，原生窗口控件由系统 overlay 绘制在安全区外。 */
export default function WindowTitleBar(): ReactNode {
  return (
    <header
      data-slot="window-titlebar"
      aria-label="窗口标题栏"
      className="vt-titlebar"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="vt-sketch-host vt-sketch-solid vt-sketch-fill-primary flex size-6 flex-none items-center justify-center rounded-md text-primary-foreground"
          aria-hidden="true"
        >
          <SketchLayer
            shape="rect"
            radius={6}
            roughness={1.1}
            inset={0.5}
            wash
          />
          <AudioLines className="size-3.5" />
        </span>
        <span className="vt-display truncate text-[15px] leading-none text-sidebar-foreground">
          声音训练
        </span>
        <span
          className="flex-none text-[11px] leading-none text-muted-foreground"
          aria-hidden="true"
        >
          ·
        </span>
        <span className="truncate text-[12px] leading-none text-muted-foreground">
          12 周自我训练
        </span>
      </div>
      <SketchLayer shape="line" at={1} inset={14} roughness={0.8} />
    </header>
  );
}
