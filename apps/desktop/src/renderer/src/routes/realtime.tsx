import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router';

export const Route = createFileRoute('/realtime')({
  component: lazyRouteComponent(() => import('../pages/RealtimePage')),
});
