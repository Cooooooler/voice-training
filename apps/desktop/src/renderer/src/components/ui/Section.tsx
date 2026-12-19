import { cn } from '@/lib/cn';
import {
  createContext,
  use,
  useId,
  type ComponentProps,
  type ReactNode,
} from 'react';

const SectionContext = createContext<string | null>(null);

export type SectionRootProps = ComponentProps<'section'>;

/** 语义化的命名区块：自动把标题 id 接到 section 的 aria-labelledby 上 */
export function SectionRoot({
  className,
  ...props
}: SectionRootProps): ReactNode {
  const headingId = useId();
  return (
    <SectionContext value={headingId}>
      <section
        data-slot="section"
        aria-labelledby={headingId}
        className={cn('flex flex-col gap-2.5', className)}
        {...props}
      />
    </SectionContext>
  );
}

export type SectionTitleProps = Omit<ComponentProps<'h3'>, 'id'> & {
  level?: 2 | 3 | 4 | 5 | 6;
};

export function SectionTitle({
  level = 3,
  className,
  ...props
}: SectionTitleProps): ReactNode {
  const headingId = use(SectionContext);
  if (!headingId) {
    throw new Error('Section.Title 必须在 <Section.Root> 内使用');
  }
  const Tag = ('h' + level) as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  return (
    <Tag
      {...props}
      id={headingId}
      data-slot="section-title"
      className={cn(
        'vt-display m-0 text-[calc(16px*var(--vt-font-scale,1))] font-semibold text-foreground',
        className,
      )}
    />
  );
}

export type SectionContentProps = ComponentProps<'div'>;

export function SectionContent({
  className,
  ...props
}: SectionContentProps): ReactNode {
  return (
    <div
      data-slot="section-content"
      className={cn('flex flex-col gap-2', className)}
      {...props}
    />
  );
}

/** 复合区块：<Section.Root><Section.Title>…</Section.Title><Section.Content>…</Section.Content></Section.Root> */
export const Section = {
  Root: SectionRoot,
  Title: SectionTitle,
  Content: SectionContent,
} as const;
