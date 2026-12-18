import { LoadingState } from '@/components/ui/LoadingState';
import { PageContainer } from '@ant-design/pro-components';
import type { ReactNode } from 'react';
import { ErrorBar } from './ErrorBar';

export function LoadingView({
  error,
}: Readonly<{ error: string | null }>): ReactNode {
  return (
    <PageContainer title="今日">
      <div className="flex flex-col gap-3">
        <ErrorBar error={error} />
        <LoadingState rows={6} />
      </div>
    </PageContainer>
  );
}
