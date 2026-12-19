import { AppOverlays } from '@/components/ui/AppOverlays';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  DEFAULT_BODY_FONT,
  DEFAULT_TITLE_FONT,
  fontStack,
  isFontChoice,
  type FontChoice,
} from '@/theme/fonts';
import { PAGE_VARS, TOKENS, UI_VARS, type ColorMode } from '@/theme/tokens';
import { useLocalStorageState, useMemoizedFn } from 'ahooks';
import {
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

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
  /** 正文字体（--vt-font-body），默认小赖 */
  bodyFont: FontChoice;
  setBodyFont: (_font: FontChoice) => void;
  /** 标题字体（--vt-font-title），默认霞鹜漫黑 */
  titleFont: FontChoice;
  setTitleFont: (_font: FontChoice) => void;
  /** 基准字号（--vt-font-size），默认 14 */
  baseFontSize: number;
  setBaseFontSize: (_size: number) => void;
  /** 本机已安装字体族名（去重、排序），来自 Chromium Local Font Access */
  systemFonts: readonly string[];
  /** 读取本机字体失败时的原因；成功或尚未读取时为 null */
  systemFontsError: string | null;
  /** 重新读取本机字体（设置页打开字体下拉时调用） */
  refreshSystemFonts: () => void;
}

const THEME_KEY = 'vt.theme';
const BODY_FONT_KEY = 'vt.font.body';
const TITLE_FONT_KEY = 'vt.font.title';
const BASE_FONT_KEY = 'vt.font.size';
const DEFAULT_BASE_FONT_SIZE = 14;
const BASE_FONT_SIZES: readonly number[] = [13, 14, 15, 16];

const fontSerializer = (value: FontChoice): string => value;
const fontDeserializer =
  (fallback: FontChoice) =>
  (raw: string): FontChoice => {
    const value = raw.trim().replace(/^"(.*)"$/, '$1');
    return isFontChoice(value) ? value : fallback;
  };

const baseFontSerializer = (value: number): string => String(value);
const isBaseFontSize = (value: unknown): value is number =>
  typeof value === 'number' && BASE_FONT_SIZES.includes(value);

function parseBaseFontSize(raw: string): number {
  const value = Number(raw.trim().replace(/^"(.*)"$/, '$1'));
  return isBaseFontSize(value) ? value : DEFAULT_BASE_FONT_SIZE;
}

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

  const [storedBodyFont, setStoredBodyFont] = useLocalStorageState<FontChoice>(
    BODY_FONT_KEY,
    {
      defaultValue: DEFAULT_BODY_FONT,
      serializer: fontSerializer,
      deserializer: fontDeserializer(DEFAULT_BODY_FONT),
    },
  );
  const [storedTitleFont, setStoredTitleFont] =
    useLocalStorageState<FontChoice>(TITLE_FONT_KEY, {
      defaultValue: DEFAULT_TITLE_FONT,
      serializer: fontSerializer,
      deserializer: fontDeserializer(DEFAULT_TITLE_FONT),
    });
  const bodyFont: FontChoice = isFontChoice(storedBodyFont)
    ? storedBodyFont
    : DEFAULT_BODY_FONT;
  const titleFont: FontChoice = isFontChoice(storedTitleFont)
    ? storedTitleFont
    : DEFAULT_TITLE_FONT;
  const setBodyFont = useMemoizedFn((next: FontChoice) =>
    setStoredBodyFont(isFontChoice(next) ? next : DEFAULT_BODY_FONT),
  );
  const setTitleFont = useMemoizedFn((next: FontChoice) =>
    setStoredTitleFont(isFontChoice(next) ? next : DEFAULT_TITLE_FONT),
  );

  const [systemFonts, setSystemFonts] = useState<readonly string[]>([]);
  const [systemFontsError, setSystemFontsError] = useState<string | null>(null);
  const refreshSystemFonts = useMemoizedFn((): void => {
    const query = window.queryLocalFonts;
    if (typeof query !== 'function') {
      setSystemFontsError('当前环境不支持读取本机字体');
      return;
    }
    void query()
      .then((fonts) => {
        const families = new Set<string>();
        for (const font of fonts) {
          const family = font.family?.trim();
          if (family) families.add(family);
        }
        setSystemFonts([...families].sort((a, b) => a.localeCompare(b)));
        setSystemFontsError(null);
      })
      .catch((error: unknown) => {
        setSystemFontsError(
          error instanceof Error && error.message
            ? error.message
            : '读取本机字体失败',
        );
      });
  });
  useEffect(() => {
    refreshSystemFonts();
  }, [refreshSystemFonts]);

  const [storedBaseFontSize, setStoredBaseFontSize] =
    useLocalStorageState<number>(BASE_FONT_KEY, {
      defaultValue: DEFAULT_BASE_FONT_SIZE,
      serializer: baseFontSerializer,
      deserializer: parseBaseFontSize,
    });
  const baseFontSize = isBaseFontSize(storedBaseFontSize)
    ? storedBaseFontSize
    : DEFAULT_BASE_FONT_SIZE;
  const setBaseFontSize = useMemoizedFn((next: number) =>
    setStoredBaseFontSize(isBaseFontSize(next) ? next : DEFAULT_BASE_FONT_SIZE),
  );

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--vt-font-body', fontStack(bodyFont));
    root.style.setProperty('--vt-font-title', fontStack(titleFont));
    // 手写体没有 600 字重、字面也较宽：标题只对等宽 Maple 保留重字重与负字距
    const monoTitle = titleFont === 'maple';
    root.style.setProperty('--vt-display-weight', monoTitle ? '500' : '400');
    root.style.setProperty(
      '--vt-display-tracking',
      monoTitle ? '-0.02em' : '0em',
    );
  }, [bodyFont, titleFont]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--vt-font-size', `${baseFontSize}px`);
    root.style.setProperty('--vt-font-scale', String(baseFontSize / 14));
  }, [baseFontSize]);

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
      bodyFont,
      setBodyFont,
      titleFont,
      setTitleFont,
      baseFontSize,
      setBaseFontSize,
      systemFonts,
      systemFontsError,
      refreshSystemFonts,
    }),
    [
      safeMode,
      setMode,
      resolvedTheme,
      bodyFont,
      setBodyFont,
      titleFont,
      setTitleFont,
      baseFontSize,
      setBaseFontSize,
      systemFonts,
      systemFontsError,
      refreshSystemFonts,
    ],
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
