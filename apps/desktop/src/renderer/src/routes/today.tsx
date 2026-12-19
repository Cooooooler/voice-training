import TodayPage from '@/pages/TodayPage';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/today')({ component: TodayPage });
