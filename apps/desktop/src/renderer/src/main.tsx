import { router } from '@/router';
import '@/styles.css';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { RouterProvider } from '@tanstack/react-router';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

dayjs.locale('zh-cn');

// ThemeProvider 自带明暗 + CSS 变量、TooltipProvider 与 toast/确认框宿主
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>
  </StrictMode>,
);
