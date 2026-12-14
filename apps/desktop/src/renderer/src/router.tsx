import { createHashHistory, createRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';

/**
 * 桌面端用 hash 路由：打包后走 file://，history 模式拿不到服务器回落；
 * 主题的 ?theme= 仍然留在 location.search（在 # 之前），所以截图钩子两段各管各的。
 */
export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  defaultPreload: false,
  scrollRestoration: false,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
