import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';

export const Route = createFileRoute('/record')({
  component: lazyRouteComponent(() => import('../pages/RecordPage')),
});
