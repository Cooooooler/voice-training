import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';
import type { ReactNode } from 'react';

const RecordPage = lazyRouteComponent(() => import('@/pages/RecordPage'));

function RecordRoute(): ReactNode {
  const { focusRel } = Route.useSearch();
  return <RecordPage focusRel={focusRel} />;
}

export const Route = createFileRoute('/record')({
  validateSearch: (search: Record<string, unknown>): { focusRel?: string } => ({
    focusRel: typeof search.focusRel === 'string' ? search.focusRel : undefined,
  }),
  component: RecordRoute,
});
