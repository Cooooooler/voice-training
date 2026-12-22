import { SketchLayer } from '@/components/ui/sketch';
import { AudioLines, Copy, Minus, Square, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

/** macOS 保留原生红绿灯，不渲染自绘窗口按钮；其余平台走无边框自绘报头 */
function hasNativeTrafficLights(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /mac/i.test(navigator.platform) ||
    /macintosh|mac os x/i.test(navigator.userAgent)
  );
}

/** 自绘窗口报头：整条可拖拽，右侧三个窗口按钮（no-drag）走 window.vt */
export default function WindowTitleBar(): ReactNode {
  const showControls = !hasNativeTrafficLights();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!showControls) return;
    let active = true;
    const win = window.vt?.window;
    void win
      ?.isMaximized?.()
      .then((res) => {
        if (active && res.ok) setMaximized(res.maximized);
      })
      .catch(() => undefined);
    const off = win?.onMaximizedChange?.((value) => {
      if (active) setMaximized(value);
    });
    return () => {
      active = false;
      off?.();
    };
  }, [showControls]);

  const minimize = (): void => {
    void window.vt?.window?.minimize()?.catch(() => undefined);
  };
  const toggleMaximize = (): void => {
    void window.vt?.window?.toggleMaximize()?.catch(() => undefined);
  };
  const close = (): void => {
    void window.vt?.window?.close()?.catch(() => undefined);
  };

  return (
    <header
      data-slot="window-titlebar"
      aria-label="窗口标题栏"
      className="vt-titlebar"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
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
        <span className="vt-display truncate text-[calc(15px*var(--vt-font-scale,1))] leading-none text-sidebar-foreground">
          声音训练
        </span>
        <span
          className="flex-none text-[calc(11px*var(--vt-font-scale,1))] leading-none text-muted-foreground"
          aria-hidden="true"
        >
          ·
        </span>
        <span className="truncate text-[calc(12px*var(--vt-font-scale,1))] leading-none text-muted-foreground">
          100 天自我训练
        </span>
      </div>
      {showControls ? (
        <div className="vt-titlebar-controls">
          <button
            type="button"
            className="vt-titlebar-button vt-sketch-host vt-sketch-ink-muted vt-titlebar-min text-muted-foreground"
            aria-label="最小化窗口"
            title="最小化窗口"
            onClick={minimize}
          >
            <SketchLayer shape="ellipse" roughness={0.75} interactive />
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="vt-titlebar-button vt-sketch-host vt-sketch-ink-muted vt-titlebar-max text-muted-foreground"
            aria-label={maximized ? '还原窗口' : '最大化窗口'}
            title={maximized ? '还原窗口' : '最大化窗口'}
            onClick={toggleMaximize}
          >
            <SketchLayer shape="ellipse" roughness={0.75} interactive />
            {maximized ? (
              <Copy className="size-3.5" aria-hidden="true" />
            ) : (
              <Square className="size-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="vt-titlebar-button vt-sketch-host vt-sketch-ink-muted vt-titlebar-close text-muted-foreground hover:text-destructive hover:[--vt-sketch-fill:var(--destructive)] hover:[--vt-sketch-ink:var(--destructive)]"
            aria-label="关闭窗口"
            title="关闭窗口"
            onClick={close}
          >
            <SketchLayer shape="ellipse" roughness={0.75} interactive />
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </header>
  );
}
