import { createFileRoute } from '@tanstack/react-router';
import RealtimePage from '../pages/RealtimePage';

export const Route = createFileRoute('/realtime')({ component: RealtimePage });
