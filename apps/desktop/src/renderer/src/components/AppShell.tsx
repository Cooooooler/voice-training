import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { LoadingState } from '@/components/ui/LoadingState';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from '@/components/ui/sidebar';
import { SketchLayer } from '@/components/ui/sketch';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import WindowTitleBar from '@/components/ui/WindowTitleBar';
import {
  acceptFailure,
  initFromDisk,
  settleFailure,
  vtMeta,
  vtStore,
} from '@/lib/store';
import { ThemeSwitcher, useTheme } from '@/theme';
import {
  Link,
  Outlet,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import {
  allDays,
  currentDay,
  dayOf,
  forcedRest,
  globalStats,
  phaseOf,
  streak,
  todayISO,
} from '@vt/core';
import {
  useEventListener,
  useInterval,
  useLocalStorageState,
  useMemoizedFn,
  useMount,
} from 'ahooks';
import {
  AudioLines,
  CalendarDays,
  ChartLine,
  ClipboardCheck,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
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
  const plan = useSelector(vtStore, (s) => s.plan);
  const checkins = useSelector(vtStore, (s) => s.checkins);
  const current = useSelector(vtStore, (s) => currentDay(s));
  const last = useSelector(vtStore, (s) => {
    const days = allDays(s.plan);
    return days.at(-1)?.dayIndex ?? null;
  });
  const state = { plan, checkins } as Parameters<typeof globalStats>[0];
  const stats = globalStats(state);
  const totalPct = stats.total
    ? Math.round((stats.done / stats.total) * 100)
    : 0;
  const todayPlan = dayOf(state, todayISO());
  const forced = forcedRest(state, todayISO());
  const doneToday = todayPlan
    ? todayPlan.items.filter((it) =>
        (checkins[todayPlan.date]?.done ?? []).includes(it.id),
      ).length
    : 0;

  const items = [
    {
      title: '训练日',
      value:
        current !== null
          ? `第 ${current.dayIndex} 天 / 100`
          : last !== null
            ? `第 ${last} 天 / 100`
            : '第 — 天 / 100',
    },
    { title: '连续', value: String(streak(state)) },
    {
      title: '今日',
      value:
        forced || !todayPlan
          ? '休息'
          : doneToday + '/' + todayPlan.items.length,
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
          <dt className="text-[calc(11px*var(--vt-font-scale,1))] leading-tight text-muted-foreground">
            {it.title}
          </dt>
          <dd className="vt-num m-0 text-[calc(13px*var(--vt-font-scale,1))] leading-tight font-semibold text-foreground">
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function PhaseBadge(): ReactNode {
  const phase = useSelector(vtStore, (s) => {
    if (!s.plan) return null;
    const dayIndex =
      currentDay(s)?.dayIndex ?? allDays(s.plan).at(-1)?.dayIndex;
    return dayIndex ? phaseOf(dayIndex).name : null;
  });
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

export default function AppShell(): ReactNode {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const loading = useSelector(vtMeta, (m) => m.loading);
  const hasPlan = useSelector(vtStore, (s) => s.plan !== null);
  const { resolvedTheme } = useTheme();
  const [collapsed, setCollapsed] = useLocalStorageState<boolean>(
    'vt.sidebar.collapsed',
    { defaultValue: false },
  );
  const mainRef = useRef<HTMLElement | null>(null);
  const active = activeRoute(pathname);
  const [failed, setFailed] = useState(false);
  const [accepting, setAccepting] = useState(false);

  /** 结算到昨天；达到自然周余量就弹不可取消的失败提示 */
  const settle = useMemoizedFn(() => {
    if (vtMeta.state.loading) return;
    if (settleFailure().failed) setFailed(true);
  });

  useMount(() => {
    void initFromDisk();
  });

  // 读盘完成后再结算一次（首次打开时 loading 从 true 变 false）
  useEffect(() => {
    if (!loading) settle();
  }, [loading, settle]);

  // 跨零点：每 60s 与窗口重新可见时各结算一次
  useInterval(settle, 60000);
  useEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'visible') settle();
    },
    { target: () => document },
  );

  const onAcceptFailure = async (): Promise<void> => {
    setAccepting(true);
    try {
      await acceptFailure();
      setFailed(false);
      await navigate({ to: '/assess' });
    } finally {
      setAccepting(false);
    }
  };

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
      {/* 受控且不可取消：Radix 的所有关闭路径都被下面的 preventDefault 拦住，
          onOpenChange 只做兜底同步，绝不主动关掉失败提示。 */}
      <Dialog open={failed} onOpenChange={setFailed}>
        <DialogContent
          showCloseButton={false}
          role="alertdialog"
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle className="vt-display">训练中断</DialogTitle>
            <DialogDescription>本轮已失败，将清空并重新基线</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button disabled={accepting} onClick={() => void onAcceptFailure()}>
              接受
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
                    const label =
                      item.to === '/assess' && !hasPlan ? '基线' : item.label;
                    return (
                      <SidebarMenuItem key={item.to}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={label}
                          className="vt-sketch-host vt-sketch-hover vt-sketch-ink-border relative h-10 gap-2.5 rounded-[10px] px-3 font-medium text-(--vt-ink-soft) transition-[color] group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! hover:bg-transparent hover:text-foreground data-[active=true]:font-semibold data-[active=true]:text-foreground group-data-[collapsible=icon]:[&>span]:hidden [&>svg]:size-4.5 [&>svg.vt-sketch-svg]:size-full"
                        >
                          <Link
                            to={item.to}
                            preload="intent"
                            aria-label={label}
                            aria-current={isActive ? 'page' : undefined}
                          >
                            <SketchLayer
                              shape="rect"
                              radius={10}
                              roughness={1}
                              inset={1.25}
                              wash
                              interactive
                            />
                            <Icon
                              className="size-4.5 flex-none"
                              aria-hidden="true"
                            />
                            <span>{label}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </nav>
            </SidebarGroup>
          </SidebarContent>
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
            <SketchLayer shape="line" at={1} inset={0} roughness={0.9} />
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
