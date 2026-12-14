import { createFileRoute } from '@tanstack/react-router';
import AssessPage from '../pages/AssessPage';

export const Route = createFileRoute('/assess')({ component: AssessPage });
