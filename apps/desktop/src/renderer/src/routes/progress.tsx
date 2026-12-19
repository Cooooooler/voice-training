import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';

export const Route = createFileRoute('/progress')({
  component: lazyRouteComponent(() => import('../pages/ProgressPage')),
});
