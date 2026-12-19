import { LoadingState } from '@/components/ui/LoadingState';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorBar } from '@/pages/today/ErrorBar';
import type { ReactNode } from 'react';

export function LoadingView({
  error,
}: Readonly<{ error: string | null }>): ReactNode {
  return (
    <div>
      <PageHeader title="今日" />
      <div className="flex flex-col gap-3">
        <ErrorBar error={error} />
        <LoadingState rows={6} />
      </div>
    </div>
  );
}
