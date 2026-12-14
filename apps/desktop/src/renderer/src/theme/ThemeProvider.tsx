import { useLocalStorageState } from 'ahooks';
import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { buildAntdTheme, PAGE_VARS, type ColorMode } from './tokens';

/** 三档偏好：浅色 / 深色 / 跟随系统（口径与 lucy 一致） */
export type ThemeMode = ColorMode | 'system';

export interface ThemeContextValue {
  /** 用户选的偏好，可能是 system */
  mode: ThemeMode;
  setMode: (_mode: ThemeMode) => void;
  /** 落到实际渲染的明暗 */
  resolvedTheme: ColorMode;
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
    // 裸值读写：v2.0 的旧实现就是直接 localStorage.setItem('vt.theme', 'dark') 写裸字符串，
    // ahooks 默认走 JSON.parse，遇到裸 dark 会抛 SyntaxError（每次启动刷一条报错）。
    // deserializer 同时兼容被 JSON 引号包过的写法，保证两种历史值都能读。
    serializer: (value) => value,
    deserializer: (raw) => {
      const value = raw.trim().replace(/^"(.*)"$/, '$1');
      return isThemeMode(value) ? value : 'system';
    },
  });

  // localStorage 可能被改坏：非法值回退 system 并写回自愈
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

  const setMode = useCallback(
    (next: ThemeMode) => setStored(next),
    [setStored],
  );

  const contextValue = useMemo(
    () => ({ mode: safeMode, setMode, resolvedTheme }),
    [safeMode, setMode, resolvedTheme],
  );

  // 明暗落地：<html> 上挂 dark 类（Tailwind 的 dark: 变体认它，见 styles.css），
  // 同时把这份色板里由 CSS 变量取用的几项铺到根元素上
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    for (const [key, value] of Object.entries(PAGE_VARS[resolvedTheme])) {
      root.style.setProperty(key, value);
    }
  }, [resolvedTheme]);

  return (
    <ThemeContext value={contextValue}>
      <ConfigProvider locale={zhCN} theme={buildAntdTheme(resolvedTheme)}>
        <AntdApp>{children}</AntdApp>
      </ConfigProvider>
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
