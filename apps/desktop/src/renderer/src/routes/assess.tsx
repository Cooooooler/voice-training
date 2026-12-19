import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';

export const Route = createFileRoute('/assess')({
  component: lazyRouteComponent(() => import('../pages/AssessPage')),
});
