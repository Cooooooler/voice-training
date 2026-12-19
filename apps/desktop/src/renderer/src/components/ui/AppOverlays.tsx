import { useTheme } from '@/theme/ThemeProvider';
import type { ReactNode } from 'react';
import { ConfirmHost } from './confirm';
import { Toaster } from './sonner';

/** 应用级挂载点：确认框宿主与 toast 宿主。挂在 ThemeProvider 内部，任何页面都能调用 */
export function AppOverlays(): ReactNode {
  const { resolvedTheme } = useTheme();
  return (
    <>
      <ConfirmHost />
      <Toaster theme={resolvedTheme} />
    </>
  );
}
