import { router } from '@/router';
import { routeTree } from '@/routeTree.gen';
import { createMemoryHistory, createRouter } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';

const PAGE_ROUTES = [
  '/assess',
  '/progress',
  '/realtime',
  '/record',
  '/settings',
  '/today',
] as const;

function makeRouter(initial: string) {
  return createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initial] }),
  });
}

function routeIds(router: ReturnType<typeof makeRouter>): string[] {
  return router.state.matches.map((match) => match.routeId);
}

describe('路由装配', () => {
  it('根路径重定向到 /today', async () => {
    const router = makeRouter('/');
    await router.load();

    expect(router.state.location.pathname).toBe('/today');
    expect(routeIds(router)).toContain('/today');
  });

  it('六个页面路径各自匹配到预期的路由节点', async () => {
    for (const path of PAGE_ROUTES) {
      const router = makeRouter(path);
      await router.load();

      expect(router.state.location.pathname).toBe(path);
      expect(routeIds(router)).toContain(path);
    }
  }, 15000);

  it('在页面之间导航时 location 与匹配结果同步更新', async () => {
    const router = makeRouter('/today');
    await router.load();

    await router.navigate({ to: '/settings' });
    expect(router.state.location.pathname).toBe('/settings');
    expect(routeIds(router)).toContain('/settings');

    await router.navigate({ to: '/progress' });
    expect(router.state.location.pathname).toBe('/progress');
    expect(routeIds(router)).toContain('/progress');
    expect(routeIds(router)).not.toContain('/settings');
  });
});

describe('路由动效配置', () => {
  it('只对真实路径变化返回 route 类型，首次加载跳过 View Transition', () => {
    const options = router.options.defaultViewTransition;
    expect(options).toBeTypeOf('object');
    expect.assert(options && typeof options === 'object');
    expect.assert(typeof options.types === 'function');

    const info = {
      fromLocation: { pathname: '/today' } as never,
      toLocation: { pathname: '/settings' } as never,
      pathChanged: true,
      hrefChanged: true,
      hashChanged: false,
    };
    expect(options.types(info)).toEqual(['route']);
    expect(
      options.types({ ...info, fromLocation: undefined, pathChanged: true }),
    ).toBe(false);
    expect(options.types({ ...info, pathChanged: false })).toBe(false);
  });
});
