import { ThemeProvider, useTheme, type ThemeMode } from '@/theme/ThemeProvider';
import { ThemeSwitcher } from '@/theme/switch/theme-switcher';
import {
  CAT_DARK,
  HEAT,
  PAGE_VARS,
  buildAntdTheme,
  catColor,
  type ColorMode,
} from '@/theme/tokens';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CATS } from '@vt/core';
import type { CatKey } from '@vt/shared';
import { theme as antdThemeApi } from 'antd';
import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('catColor', () => {
  it('浅色使用课程分类原色，深色使用提亮色', () => {
    const keys = Object.keys(CATS) as CatKey[];
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(catColor(key, 'light')).toBe(CATS[key].color);
      expect(catColor(key, 'dark')).toBe(CAT_DARK[key]);
    }
    expect(catColor('relax', 'light')).toBe('#6aa9ff');
    expect(catColor('relax', 'dark')).toBe('#6fa4ff');
  });
});

describe('buildAntdTheme', () => {
  it('浅色与深色切换 algorithm 与核心 token', () => {
    const light = buildAntdTheme('light');
    const dark = buildAntdTheme('dark');

    expect(light.algorithm).toBe(antdThemeApi.defaultAlgorithm);
    expect(dark.algorithm).toBe(antdThemeApi.darkAlgorithm);

    expect(light.token?.colorPrimary).toBe('#5b5bd6');
    expect(dark.token?.colorPrimary).toBe('#8f8ff0');
    expect(light.token?.colorInfo).toBe('#5b5bd6');
    expect(dark.token?.colorInfo).toBe('#8f8ff0');
    expect(light.token?.colorBgLayout).toBe(PAGE_VARS.light['--vt-page-bg']);
    expect(dark.token?.colorBgLayout).toBe(PAGE_VARS.dark['--vt-page-bg']);
    expect(light.token?.colorBgContainer).toBe('#ffffff');
    expect(dark.token?.colorBgContainer).toBe('#1c1b23');
    expect(light.token?.colorText).toBe('#22212a');
    expect(dark.token?.colorText).toBe('#eceaf3');
    expect(light.token?.borderRadius).toBe(10);
    expect(dark.token?.borderRadiusLG).toBe(14);
    expect(light.token?.fontSize).toBe(14);
    expect(light.token?.controlHeight).toBe(34);
    expect(light.components?.Segmented?.itemSelectedBg).toBe('#5b5bd6');
    expect(dark.components?.Segmented?.itemSelectedBg).toBe('#3a3852');
  });
});

describe('HEAT 与 PAGE_VARS', () => {
  it('同时提供浅色和深色两套完整结构', () => {
    for (const mode of ['light', 'dark'] as ColorMode[]) {
      expect(Object.keys(HEAT[mode]).sort()).toEqual([
        'empty',
        'full',
        'off',
        'partial',
        'today',
        'track',
      ]);
      for (const value of Object.values(HEAT[mode])) {
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
      }
      expect(HEAT[mode].off).toBe('transparent');

      expect(Object.keys(PAGE_VARS[mode]).sort()).toEqual([
        '--vt-accent',
        '--vt-accent-soft',
        '--vt-line',
        '--vt-page-bg',
      ]);
      for (const value of Object.values(PAGE_VARS[mode])) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }

    expect(HEAT.light.full).toBe('#5b5bd6');
    expect(HEAT.dark.full).toBe('#8f8ff0');
    expect(PAGE_VARS.light['--vt-page-bg']).toBe('#f6f5f7');
    expect(PAGE_VARS.dark['--vt-page-bg']).toBe('#141319');
  });
});

describe('ThemeProvider 集成', () => {
  const DARK_QUERY = '(prefers-color-scheme: dark)';

  let systemDark = false;
  const darkListeners = new Set<() => void>();
  let latestSetMode: ((mode: ThemeMode) => void) | null = null;

  function Probe(): ReactNode {
    const { mode, resolvedTheme, setMode } = useTheme();
    latestSetMode = setMode;
    return (
      <div>
        <span data-testid="mode">{mode}</span>
        <span data-testid="resolved">{resolvedTheme}</span>
      </div>
    );
  }

  function readMode(): string | null {
    return screen.getByTestId('mode').textContent;
  }

  function readResolved(): string | null {
    return screen.getByTestId('resolved').textContent;
  }

  function resetRootElement(): void {
    const root = document.documentElement;
    root.classList.remove('dark');
    for (const mode of ['light', 'dark'] as const) {
      for (const key of Object.keys(PAGE_VARS[mode])) {
        root.style.removeProperty(key);
      }
    }
  }

  function installMatchMedia(): void {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
      const addEventListener = vi.fn((type: string, listener: () => void) => {
        if (query === DARK_QUERY && type === 'change') {
          darkListeners.add(listener);
        }
      });
      const removeEventListener = vi.fn(
        (type: string, listener: () => void) => {
          if (query === DARK_QUERY && type === 'change') {
            darkListeners.delete(listener);
          }
        },
      );
      const mql = {
        matches: query === DARK_QUERY ? systemDark : false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener,
        removeEventListener,
        dispatchEvent: vi.fn(),
      };
      return mql as unknown as MediaQueryList;
    });
  }

  function renderProvider(): ReturnType<typeof render> {
    return render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
  }

  class ErrorBoundary extends Component<
    { children: ReactNode },
    { message: string | null }
  > {
    state = { message: null as string | null };

    static getDerivedStateFromError(error: Error): { message: string } {
      return { message: error.message };
    }

    render(): ReactNode {
      if (this.state.message) {
        return <span data-testid="theme-error">{this.state.message}</span>;
      }
      return this.props.children;
    }
  }

  beforeEach(() => {
    localStorage.clear();
    resetRootElement();
    systemDark = false;
    darkListeners.clear();
    latestSetMode = null;
    installMatchMedia();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    latestSetMode = null;
    darkListeners.clear();
    resetRootElement();
    vi.restoreAllMocks();
  });

  describe('ThemeProvider', () => {
    it.each(['light', 'dark'] as const)(
      '读取 localStorage 裸值 %s 并同步 html 类与 --vt-* 变量',
      (mode) => {
        localStorage.setItem('vt.theme', mode);
        renderProvider();

        expect(readMode()).toBe(mode);
        expect(readResolved()).toBe(mode);
        const root = document.documentElement;
        expect(root.classList.contains('dark')).toBe(mode === 'dark');
        for (const [key, value] of Object.entries(PAGE_VARS[mode])) {
          expect(root.style.getPropertyValue(key)).toBe(value);
        }
      },
    );

    it('兼容被 JSON 引号包过的历史值', () => {
      localStorage.setItem('vt.theme', '"dark"');
      const first = renderProvider();
      expect(readMode()).toBe('dark');
      expect(readResolved()).toBe('dark');
      expect(document.documentElement).toHaveClass('dark');

      first.unmount();
      localStorage.clear();
      localStorage.setItem('vt.theme', ' "light" ');
      renderProvider();
      expect(readMode()).toBe('light');
      expect(readResolved()).toBe('light');
      expect(document.documentElement).not.toHaveClass('dark');
    });

    it('非法值回退 system，非法状态写回 system 自愈', async () => {
      localStorage.setItem('vt.theme', 'neon');
      renderProvider();

      expect(readMode()).toBe('system');
      expect(readResolved()).toBe('light');

      await act(async () => {
        latestSetMode?.('neon' as ThemeMode);
      });

      expect(readMode()).toBe('system');
      expect(readResolved()).toBe('light');
      expect(localStorage.getItem('vt.theme')).toBe('system');
    });

    it('system 模式下 matchMedia 变化会切换 resolvedTheme 与 html 类', async () => {
      localStorage.setItem('vt.theme', 'system');
      renderProvider();

      expect(readMode()).toBe('system');
      expect(readResolved()).toBe('light');
      expect(darkListeners.size).toBe(1);
      expect(document.documentElement).not.toHaveClass('dark');

      await act(async () => {
        systemDark = true;
        for (const listener of [...darkListeners]) listener();
      });
      expect(readResolved()).toBe('dark');
      expect(document.documentElement).toHaveClass('dark');
      expect(
        document.documentElement.style.getPropertyValue('--vt-page-bg'),
      ).toBe(PAGE_VARS.dark['--vt-page-bg']);

      await act(async () => {
        systemDark = false;
        for (const listener of [...darkListeners]) listener();
      });
      expect(readResolved()).toBe('light');
      expect(document.documentElement).not.toHaveClass('dark');
      expect(
        document.documentElement.style.getPropertyValue('--vt-page-bg'),
      ).toBe(PAGE_VARS.light['--vt-page-bg']);
    });

    it('setMode 切换明暗/system 并写回 localStorage', async () => {
      localStorage.setItem('vt.theme', 'light');
      renderProvider();

      await act(async () => {
        latestSetMode?.('dark');
      });
      expect(readMode()).toBe('dark');
      expect(readResolved()).toBe('dark');
      expect(localStorage.getItem('vt.theme')).toBe('dark');
      expect(document.documentElement).toHaveClass('dark');

      await act(async () => {
        latestSetMode?.('system');
      });
      expect(readMode()).toBe('system');
      expect(readResolved()).toBe('light');
      expect(localStorage.getItem('vt.theme')).toBe('system');
      expect(document.documentElement).not.toHaveClass('dark');
    });

    it('useTheme 在 Provider 外使用时抛错', () => {
      const errorSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      render(
        <ErrorBoundary>
          <Probe />
        </ErrorBoundary>,
      );

      expect(screen.getByTestId('theme-error')).toHaveTextContent(
        'useTheme 必须在 <ThemeProvider> 内使用',
      );
      errorSpy.mockRestore();
    });
  });
});

describe('ThemeSwitcher 交互', () => {
  function Probe(): ReactNode {
    const { mode, resolvedTheme } = useTheme();
    return (
      <div>
        <span data-testid="mode">{mode}</span>
        <span data-testid="resolved">{resolvedTheme}</span>
        <ThemeSwitcher />
      </div>
    );
  }

  function renderSwitcher(): ReturnType<typeof render> {
    return render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
  }

  function resetRootElement(): void {
    const root = document.documentElement;
    root.classList.remove('dark');
    for (const mode of ['light', 'dark'] as const) {
      for (const key of Object.keys(PAGE_VARS[mode])) {
        root.style.removeProperty(key);
      }
    }
  }

  beforeEach(() => {
    localStorage.clear();
    resetRootElement();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    resetRootElement();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('ThemeSwitcher', () => {
    it('点击按钮打开下拉并展示三种主题选项', async () => {
      const user = userEvent.setup();
      localStorage.setItem('vt.theme', 'light');
      renderSwitcher();

      await user.click(screen.getByRole('button', { name: '切换主题' }));

      expect(await screen.findByText('浅色')).toBeInTheDocument();
      expect(screen.getByText('深色')).toBeInTheDocument();
      expect(screen.getByText('跟随系统')).toBeInTheDocument();
    });

    it('选择「深色」会调用 setMode 并切换为深色主题', async () => {
      const user = userEvent.setup();
      localStorage.setItem('vt.theme', 'light');
      renderSwitcher();
      expect(screen.getByTestId('mode')).toHaveTextContent('light');

      await user.click(screen.getByRole('button', { name: '切换主题' }));
      await user.click(await screen.findByText('深色'));

      await waitFor(() => {
        expect(screen.getByTestId('mode')).toHaveTextContent('dark');
      });
      expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
      expect(localStorage.getItem('vt.theme')).toBe('dark');
      expect(document.documentElement).toHaveClass('dark');
    });

    it('选择「浅色」会从深色切回浅色', async () => {
      const user = userEvent.setup();
      localStorage.setItem('vt.theme', 'dark');
      renderSwitcher();
      expect(screen.getByTestId('mode')).toHaveTextContent('dark');

      await user.click(screen.getByRole('button', { name: '切换主题' }));
      await user.click(await screen.findByText('浅色'));

      await waitFor(() => {
        expect(screen.getByTestId('mode')).toHaveTextContent('light');
      });
      expect(screen.getByTestId('resolved')).toHaveTextContent('light');
      expect(localStorage.getItem('vt.theme')).toBe('light');
      expect(document.documentElement).not.toHaveClass('dark');
    });

    it('选择「跟随系统」会切到 system 并按系统明暗解析', async () => {
      const user = userEvent.setup();
      localStorage.setItem('vt.theme', 'dark');
      renderSwitcher();
      expect(screen.getByTestId('resolved')).toHaveTextContent('dark');

      await user.click(screen.getByRole('button', { name: '切换主题' }));
      await user.click(await screen.findByText('跟随系统'));

      await waitFor(() => {
        expect(screen.getByTestId('mode')).toHaveTextContent('system');
      });
      expect(screen.getByTestId('resolved')).toHaveTextContent('light');
      expect(localStorage.getItem('vt.theme')).toBe('system');
      expect(document.documentElement).not.toHaveClass('dark');
    });
  });
});
