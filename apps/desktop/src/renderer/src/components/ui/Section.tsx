import { cn } from '@/lib/cn';
import { Typography } from 'antd';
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
        className={cn('flex flex-col gap-2', className)}
        {...props}
      />
    </SectionContext>
  );
}

export type SectionTitleProps = Omit<
  ComponentProps<typeof Typography.Title>,
  'id'
>;

export function SectionTitle({
  style,
  ...props
}: SectionTitleProps): ReactNode {
  const headingId = use(SectionContext);
  if (!headingId) {
    throw new Error('Section.Title 必须在 <Section.Root> 内使用');
  }
  return (
    <Typography.Title
      {...props}
      id={headingId}
      level={props.level ?? 5}
      style={{ margin: 0, ...style }}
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
