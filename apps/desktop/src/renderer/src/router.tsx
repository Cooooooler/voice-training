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
  /*
   * TanStack Router 的匹配状态走外部 store（SyncLane），不会进入 React Transition，
   * 因此路由切换由 Router 自带的原生 View Transition 触发，并根据路径变化打上 route 类型；
   * 页内状态变化仍使用 React <ViewTransition>（见 components/ui/Motion.tsx）。
   */
  defaultViewTransition: {
    types: ({ fromLocation, pathChanged }) =>
      fromLocation && pathChanged ? ['route'] : false,
  },
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
