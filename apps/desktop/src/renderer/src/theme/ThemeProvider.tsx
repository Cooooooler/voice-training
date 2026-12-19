import { AppOverlays } from '@/components/ui/AppOverlays';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useLocalStorageState, useMemoizedFn } from 'ahooks';
import {
  createContext,
  use,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { PAGE_VARS, TOKENS, UI_VARS, type ColorMode } from './tokens';

/** 三档偏好：浅色 / 深色 / 跟随系统 */
export type ThemeMode = ColorMode | 'system';

export interface ThemeContextValue {
  /** 用户选的偏好，可能是 system */
  mode: ThemeMode;
  setMode: (_mode: ThemeMode) => void;
  /** 落到实际渲染的明暗 */
  resolvedTheme: ColorMode;
  /** 当前明暗对应的图表/内联样式 token 子集 */
  tokens: (typeof TOKENS)[ColorMode];
}

const THEME_KEY = 'vt.theme';

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

function resolveTheme(mode: ThemeMode, systemDark: boolean): ColorMode {
  if (mode === 'system') {
    return systemDark ? 'dark' : 'light';
  }
  return mode;
}

function getSystemDark(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function subscribeSystemDark(callback: () => void): () => void {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return () => undefined;
  }
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

// 非 system 模式不订阅 matchMedia，避免系统主题变化触发多余重渲染
function subscribeNothing(): () => void {
  return () => undefined;
}

function getNoSystemDark(): boolean {
  return false;
}

export function ThemeProvider({
  children,
}: Readonly<{ children: ReactNode }>): ReactNode {
  const [stored, setStored] = useLocalStorageState<ThemeMode>(THEME_KEY, {
    defaultValue: 'system',
    // 裸值读写：v2.0 旧实现直接 localStorage.setItem('vt.theme', 'dark') 写裸字符串，
    // ahooks 默认走 JSON.parse 遇到裸 dark 会抛 SyntaxError；反序列化兼容引号包裹写法。
    serializer: (value) => value,
    deserializer: (raw) => {
      const value = raw.trim().replace(/^"(.*)"$/, '$1');
      return isThemeMode(value) ? value : 'system';
    },
  });

  const safeMode: ThemeMode = isThemeMode(stored) ? stored : 'system';

  useEffect(() => {
    if (stored !== safeMode) {
      setStored(safeMode);
    }
  }, [stored, safeMode, setStored]);

  const systemDark = useSyncExternalStore(
    safeMode === 'system' ? subscribeSystemDark : subscribeNothing,
    safeMode === 'system' ? getSystemDark : getNoSystemDark,
  );

  const resolvedTheme: ColorMode = resolveTheme(safeMode, systemDark);

  const setMode = useMemoizedFn((next: ThemeMode) => setStored(next));

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.dataset.theme = resolvedTheme;
    for (const vars of [PAGE_VARS, UI_VARS]) {
      for (const [key, value] of Object.entries(vars[resolvedTheme])) {
        root.style.setProperty(key, value);
      }
    }
    void window.vt?.window
      ?.setTitleBarTheme?.(resolvedTheme)
      .catch(() => undefined);
  }, [resolvedTheme]);

  const contextValue = useMemo(
    () => ({
      mode: safeMode,
      setMode,
      resolvedTheme,
      tokens: TOKENS[resolvedTheme],
    }),
    [safeMode, setMode, resolvedTheme],
  );

  return (
    <ThemeContext value={contextValue}>
      <TooltipProvider>{children}</TooltipProvider>
      <AppOverlays />
    </ThemeContext>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = use(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme 必须在 <ThemeProvider> 内使用');
  }
  return ctx;
}
