import { LoadingState } from '@/components/ui/LoadingState';
import WindowTitleBar from '@/components/ui/WindowTitleBar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { initFromDisk, vtMeta, vtStore } from '@/lib/store';
import { ThemeSwitcher, useTheme } from '@/theme';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { useStore } from '@tanstack/react-store';
import {
  dayOf,
  globalStats,
  streak,
  todayISO,
  weekIndexForDate,
} from '@vt/core';
import { useLocalStorageState, useMount } from 'ahooks';
import {
  AudioLines,
  CalendarDays,
  ChartLine,
  ClipboardCheck,
  Lock,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';

const NAV = [
  { to: '/today', label: '今日', icon: CalendarDays },
  { to: '/realtime', label: '实时', icon: AudioLines },
  { to: '/progress', label: '进度', icon: ChartLine },
  { to: '/assess', label: '复评', icon: ClipboardCheck },
  { to: '/record', label: '录音', icon: Mic },
  { to: '/settings', label: '设置', icon: Settings },
] as const;

const SHELL_SIDEBAR_VARS = {
  '--sidebar-width': '236px',
  '--sidebar-width-icon': '72px',
} as CSSProperties;

function activeRoute(pathname: string): (typeof NAV)[number] {
  return NAV.find((nav) => pathname.startsWith(nav.to)) ?? NAV[0];
}

function HeaderStats(): ReactNode {
  const plan = useStore(vtStore, (s) => s.plan);
  const checkins = useStore(vtStore, (s) => s.checkins);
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
    { title: '连续', value: String(streak(state)) },
    {
      title: '今日',
      value: todayPlan ? doneToday + '/' + todayPlan.items.length : '休息',
    },
    { title: '总进度', value: totalPct + '%' },
  ];

  return (
    <dl className="flex items-center gap-5" aria-label="训练概览">
      {items.map((it) => (
        <div
          key={it.title}
          className="flex flex-col gap-0.5"
          data-testid={'stat-' + it.title}
        >
          <dt className="text-[11px] leading-tight text-muted-foreground">
            {it.title}
          </dt>
          <dd className="vt-num m-0 text-[13px] leading-tight font-semibold text-foreground">
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PhaseBadge(): ReactNode {
  const phase = useStore(vtStore, (s) =>
    s.plan
      ? s.plan.weeks[weekIndexForDate(s.plan, todayISO()) - 1]?.phase
      : null,
  );
  return (
    <Badge variant="secondary" className="h-6 px-2.5 font-normal">
      {phase ?? '未开始'}
    </Badge>
  );
}

function SidebarToggle(): ReactNode {
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === 'collapsed';
  const label = collapsed ? '展开侧栏' : '收起侧栏';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={toggleSidebar}
        >
          {collapsed ? (
            <PanelLeftOpen data-icon="inline-start" aria-hidden="true" />
          ) : (
            <PanelLeftClose data-icon="inline-start" aria-hidden="true" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

function SidebarPrivacyNote(): ReactNode {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          tabIndex={collapsed ? 0 : undefined}
          className={cn(
            'flex items-center gap-2 rounded-lg border border-sidebar-border bg-card/60 px-3 py-2 text-[11px] leading-snug text-muted-foreground',
            collapsed &&
              'justify-center px-0 py-2.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-hidden',
          )}
        >
          <Lock className="size-3.5 flex-none" aria-hidden="true" />
          {collapsed ? null : <span>本地运行 · 不上传</span>}
        </div>
      </TooltipTrigger>
      <TooltipContent side="right">
        训练数据与录音只保存在这台电脑上
      </TooltipContent>
    </Tooltip>
  );
}

export default function AppShell(): ReactNode {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const loading = useStore(vtMeta, (m) => m.loading);
  const { resolvedTheme } = useTheme();
  const [collapsed, setCollapsed] = useLocalStorageState<boolean>(
    'vt.sidebar.collapsed',
    { defaultValue: false },
  );
  const mainRef = useRef<HTMLElement | null>(null);
  const active = activeRoute(pathname);

  useMount(() => {
    void initFromDisk();
  });

  // 在提交阶段先回到顶部：路由的原生 View Transition 会在 update 回调后取新快照。
  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [pathname]);

  return (
    <SidebarProvider
      open={!collapsed}
      onOpenChange={(open) => setCollapsed(!open)}
      className="vt-shell min-h-0"
      style={SHELL_SIDEBAR_VARS}
      data-theme={resolvedTheme}
    >
      <WindowTitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar
          collapsible="icon"
          style={{ viewTransitionName: 'persistent-sider' }}
        >
          <SidebarHeader className="h-[22px] shrink-0 p-0" />
          <SidebarContent className="gap-0 px-3.5 pb-3 group-data-[collapsible=icon]:px-3">
            <SidebarGroup className="p-0">
              <nav aria-label="主导航" className="flex flex-col">
                <SidebarMenu>
                  {NAV.map((item) => {
                    const isActive = item.to === active.to;
                    const Icon = item.icon;
                    return (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={item.label}
                          className="relative h-10 gap-2.5 rounded-[10px] px-3 font-medium text-(--vt-ink-soft) transition-[background-color,color] group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! hover:bg-(--vt-nav-hover) hover:text-foreground data-[active=true]:font-semibold group-data-[collapsible=icon]:[&>span]:hidden [&>svg]:size-4.5"
                        >
                          <Link
                            to={item.to}
                            preload="intent"
                            aria-label={item.label}
                            aria-current={isActive ? 'page' : undefined}
                          >
                            <Icon
                              className="size-4.5 flex-none"
                              aria-hidden="true"
                            />
                            <span>{item.label}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </nav>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter className="gap-0 px-3.5 pb-[18px] group-data-[collapsible=icon]:px-3">
            <SidebarPrivacyNote />
          </SidebarFooter>
        </Sidebar>

        <div className="vt-workspace">
          <header
            className="vt-topbar"
            style={{ viewTransitionName: 'persistent-header' }}
          >
            <div className="flex min-w-0 items-center gap-3">
              <SidebarToggle />
              <PhaseBadge />
            </div>
            <div className="flex items-center gap-5">
              <HeaderStats />
              <ThemeSwitcher />
            </div>
          </header>

          <main ref={mainRef} className="vt-main">
            <div className="vt-content">
              {loading ? <LoadingState rows={8} /> : <Outlet />}
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
