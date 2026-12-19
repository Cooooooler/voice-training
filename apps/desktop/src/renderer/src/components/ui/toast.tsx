import { SketchLayer } from '@/components/ui/sketch';
import {
  CircleCheckIcon,
  InfoIcon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { toast as sonnerToast } from 'sonner';

export type ToastKind = 'success' | 'info' | 'warning' | 'error';

interface ToastKindStyle {
  icon: ReactNode;
  ink: string;
  iconClass: string;
}

const KIND_STYLE: Record<ToastKind, ToastKindStyle> = {
  success: {
    icon: <CircleCheckIcon className="size-4" aria-hidden="true" />,
    ink: 'vt-sketch-ink-accent',
    iconClass: 'text-primary',
  },
  info: {
    icon: <InfoIcon className="size-4" aria-hidden="true" />,
    ink: 'vt-sketch-ink-border',
    iconClass: 'text-muted-foreground',
  },
  warning: {
    icon: <TriangleAlertIcon className="size-4" aria-hidden="true" />,
    ink: 'vt-sketch-ink-accent',
    iconClass: 'text-primary',
  },
  error: {
    icon: <OctagonXIcon className="size-4" aria-hidden="true" />,
    ink: 'vt-sketch-ink-danger',
    iconClass: 'text-destructive',
  },
};

/** 手绘纸面提示卡：sonner 自定义 toast 的正文，与 Tooltip、控件同一套 SketchLayer 笔触 */
export function ToastCard({
  kind,
  message,
}: Readonly<{ kind: ToastKind; message: ReactNode }>): ReactNode {
  const style = KIND_STYLE[kind];
  return (
    <div
      data-slot="toast-card"
      className={[
        'vt-sketch-host',
        style.ink,
        'vt-sketch-tooltip relative flex w-[var(--width)] items-center gap-2 rounded-lg px-3.5 py-2.5 text-[calc(13px*var(--vt-font-scale,1))] text-popover-foreground',
      ].join(' ')}
    >
      <SketchLayer shape="rect" radius={10} roughness={1} inset={1.5} wash />
      <span
        className={['flex flex-none items-center', style.iconClass].join(' ')}
      >
        {style.icon}
      </span>
      <span className="min-w-0 flex-1">{message}</span>
    </div>
  );
}

function show(kind: ToastKind): (message: ReactNode) => string | number {
  return (message) =>
    sonnerToast.custom((id) => (
      <ToastCard key={id} kind={kind} message={message} />
    ));
}

/** 与 sonner 同形的应用级 toast 入口：内容改走手绘 ToastCard */
export const toast = {
  success: show('success'),
  info: show('info'),
  warning: show('warning'),
  error: show('error'),
};
