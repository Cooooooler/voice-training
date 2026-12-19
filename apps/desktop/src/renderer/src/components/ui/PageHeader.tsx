import { cn } from '@/lib/cn';
import type { ReactNode } from 'react';
import { SketchLayer } from './sketch';

export interface PageHeaderProps {
  readonly title: ReactNode;
  readonly subTitle?: ReactNode;
  readonly extra?: ReactNode;
  readonly className?: string;
}

/** 六个页面共用的页头原语：原生 header + h1 排版，操作区靠右 */
export function PageHeader({
  title,
  subTitle,
  extra,
  className,
}: PageHeaderProps): ReactNode {
  return (
    <header
      className={cn(
        'mb-7 flex flex-wrap items-end justify-between gap-4',
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="vt-display m-0 text-[30px] font-semibold text-foreground">
          <span className="vt-sketch-host vt-sketch-ink-accent inline-block pb-1">
            {title}
            <SketchLayer shape="line" at={1} inset={2} roughness={1.5} />
          </span>
        </h1>
        {subTitle ? (
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {subTitle}
          </p>
        ) : null}
      </div>
      {extra ? (
        <div className="flex flex-none flex-wrap items-center gap-2 pb-0.5">
          {extra}
        </div>
      ) : null}
    </header>
  );
}
