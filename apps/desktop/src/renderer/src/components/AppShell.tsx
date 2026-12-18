import { initFromDisk, vtMeta, vtStore } from '@/lib/store';
import { ThemeSwitcher } from '@/theme';
import {
  AudioOutlined,
  CalendarOutlined,
  ExperimentOutlined,
  LineChartOutlined,
  SettingOutlined,
  SoundOutlined,
} from '@ant-design/icons';
import { ProLayout } from '@ant-design/pro-components';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { useStore } from '@tanstack/react-store';
import {
  dayOf,
  globalStats,
  streak,
  todayISO,
  weekIndexForDate,
} from '@vt/core';
import { Skeleton, Statistic, theme, Typography } from 'antd';
import { useEffect, useRef, type ReactNode } from 'react';

/** 六个页面 + 顺序的唯一来源：菜单渲染与路径校验都读这一份字面量 */
const NAV = [
  { to: '/today', label: '今日', icon: <CalendarOutlined /> },
  { to: '/realtime', label: '实时', icon: <SoundOutlined /> },
  { to: '/progress', label: '进度', icon: <LineChartOutlined /> },
  { to: '/assess', label: '复评', icon: <ExperimentOutlined /> },
  { to: '/record', label: '录音', icon: <AudioOutlined /> },
  { to: '/settings', label: '设置', icon: <SettingOutlined /> },
] as const;

type RoutePath = (typeof NAV)[number]['to'];

/** ProLayout 只认菜单树，这里由 NAV 生成，文案与图标不另存一份 */
const MENU = {
  path: '/',
  routes: NAV.map((nav) => ({ path: nav.to, name: nav.label, icon: nav.icon })),
};

const LOGO = (
  <span className="inline-block size-[9px] rounded-full bg-[var(--vt-accent)] shadow-[0_0_0_3px_var(--vt-accent-soft)]" />
);

/**
 * 路径只做字面量比对，不拼字符串也没用字符串变量：`to` 始终是 NAV 里的字面量类型，
 * Link 的类型推导才不会退化。
 */
function pathOf(path: string | undefined): RoutePath {
  const hit = NAV.find((nav) => nav.to === path);
  return hit ? hit.to : '/today';
}

function renderMenuItem(item: { path?: string }, dom: ReactNode): ReactNode {
  return <Link to={pathOf(item.path)}>{dom}</Link>;
}

function HeaderStats(): ReactNode {
  // 只订阅统计用得到的两个切片：勾选打卡会同时动 checkins，这里跟着重算
  const plan = useStore(vtStore, (s) => s.plan);
  const checkins = useStore(vtStore, (s) => s.checkins);
  const { token } = theme.useToken();
  const state = { plan, checkins } as Parameters<typeof globalStats>[0];
  const stats = globalStats(state);
  const totalPct = stats.total
    ? Math.round((stats.done / stats.total) * 100)
    : 0;
  const weekNo = plan ? weekIndexForDate(plan, todayISO()) : null;
  const todayPlan = dayOf(state, todayISO());
  const doneToday = todayPlan
    ? todayPlan.items.filter((it) =>
        (checkins[todayPlan.date]?.done ?? []).includes(it.id),
      ).length
    : 0;

  const items = [
    { title: '周次', value: weekNo ? 'W' + weekNo : 'W—' },
    { title: '连续', value: streak(state) },
    {
      title: '今日',
      value: todayPlan ? doneToday + '/' + todayPlan.items.length : '休息',
    },
    { title: '总进度', value: totalPct + '%' },
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-[22px] gap-y-1">
      {items.map((it) => (
        <Statistic
          key={it.title}
          title={it.title}
          value={it.value}
          data-testid={'stat-' + it.title}
          valueStyle={{ fontSize: 16, fontWeight: 600, color: token.colorText }}
        />
      ))}
    </div>
  );
}

/** 页头左区：当前阶段 + 四项全局统计，窄窗由 flex-wrap 折行 */
function HeaderContent(): ReactNode {
  const phase = useStore(vtStore, (s) =>
    s.plan
      ? s.plan.weeks[weekIndexForDate(s.plan, todayISO()) - 1]?.phase
      : null,
  );

  return (
    <div className="flex flex-wrap items-center gap-x-[22px] gap-y-1">
      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        {phase ?? '未开始'}
      </Typography.Text>
      <HeaderStats />
    </div>
  );
}

function renderHeaderContent(): ReactNode {
  return <HeaderContent />;
}

function renderActions(): ReactNode[] {
  return [<ThemeSwitcher key="theme" />];
}

/** ProLayout 固定页头占位的高度（layoutToken.layout.header.heightLayoutHeader 默认值） */
const PRO_HEADER_HEIGHT = 56;

/** ProLayout 内容区默认的上下留白（layoutToken.pageContainer.paddingBlockPageContainerContent 默认值） */
const CONTENT_PADDING_BLOCK = 32;

export default function AppShell(): ReactNode {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const loading = useStore(vtMeta, (m) => m.loading);
  const contentRef = useRef<HTMLDivElement | null>(null);

  // 挂载即从磁盘读一次状态；写入仍由 lib/store 的动作函数负责
  useEffect(() => {
    void initFromDisk();
  }, []);

  /*
   * 壳层不滚整页：文档不出现滚动条，顶部固定栏才能铺满窗口（否则 Windows 的经典滚动条
   * 会把 position:fixed 的页头挤短一截）。滚动放在内容区 main 里；main 上移一个页头高度，
   * 让滚动区从窗口顶端开始 —— 内容往上滚时会钻到固定页头后面，页头始终盖在内容前面。
   * 切路由时回到内容顶部。
   */
  useEffect(() => {
    const scroller = contentRef.current?.closest('main');
    if (scroller) {
      scroller.scrollTop = 0;
    }
  }, [pathname]);

  return (
    <div className="h-screen overflow-hidden bg-[var(--vt-page-bg)]">
      <ProLayout
        /*
         * layout 用 mix 而不是 side：pro-components 3.1.14-6 的 DefaultHeader 在
         * layout === 'side' 且非移动端时直接 return null（es/layout/components/Header/index.js:98），
         * 页头根本不存在 —— headerContentRender 不会渲染、actionsRender 会掉到侧栏底部，
         * 「页头放全局统计 + 主题切换」就无从落地。mix 不拆一级菜单（splitMenus 关闭）时：
         * 侧栏继续接管六个页面的导航，页头则承载 HeaderStats 与 ThemeSwitcher。
         */
        layout="mix"
        title="声音训练"
        logo={LOGO}
        fixedHeader
        location={{ pathname }}
        route={MENU}
        menuItemRender={renderMenuItem}
        headerContentRender={renderHeaderContent}
        actionsRender={renderActions}
        style={{ height: '100vh', overflow: 'hidden' }}
        contentStyle={{
          overflowY: 'auto',
          marginTop: -PRO_HEADER_HEIGHT,
          paddingTop: PRO_HEADER_HEIGHT + CONTENT_PADDING_BLOCK,
        }}
      >
        <div ref={contentRef} className="mx-auto w-full max-w-[960px] shrink-0">
          {loading ? (
            <output className="block" aria-label="加载中">
              <Skeleton active paragraph={{ rows: 8 }} />
            </output>
          ) : (
            <Outlet />
          )}
        </div>
      </ProLayout>
    </div>
  );
}
