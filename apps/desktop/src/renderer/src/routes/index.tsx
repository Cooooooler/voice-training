import { createFileRoute, redirect } from '@tanstack/react-router';

// 根路径直接落到「今日」，避免多一屏空白
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: '/today' });
  },
});
