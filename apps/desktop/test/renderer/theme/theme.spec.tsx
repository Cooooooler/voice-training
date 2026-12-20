import { ThemeProvider, useTheme, type ThemeMode } from '@/theme/ThemeProvider';
import { ThemeSwitcher } from '@/theme/switch/theme-switcher';
import {
  CAT_LIGHT,
  COLOR_CARD,
  HEAT,
  PAGE_VARS,
  TOKENS,
  catColor,
  type ColorMode,
} from '@/theme/tokens';
import { installVt } from '@test/support/utils';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CATS } from '@vt/core';
import type { CatKey } from '@vt/shared';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('catColor', () => {
  it('浅色返回暖调分类色，深色返回提亮的同色相分类色', () => {
    const keys = Object.keys(CATS) as CatKey[];
    const light = keys.map((key) => catColor(key, 'light'));
    const dark = keys.map((key) => catColor(key, 'dark'));

    expect(keys.length).toBeGreaterThan(0);
    expect(light).toEqual(keys.map((key) => CAT_LIGHT[key]));
    expect(dark.every((color) => /^#[0-9a-f]{6}$/i.test(color))).toBe(true);
    expect(dark.some((color, index) => color !== light[index])).toBe(true);
  });
});

describe('TOKENS', () => {
  it('浅色与深色各有一套完整、取值不同的图表 token', () => {
    const light = TOKENS.light;
    const dark = TOKENS.dark;

    for (const key of [
      'colorPrimary',
      'colorText',
      'colorTextSecondary',
      'colorTextTertiary',
      'colorBorder',
      'colorBorderSecondary',
      'colorBgContainer',
    ] as const) {
      expect(typeof light[key]).toBe('string');
      expect(typeof dark[key]).toBe('string');
      expect(light[key]).not.toBe('');
      expect(light[key]).not.toBe(dark[key]);
    }

    expect(light.fontFamily).toBe(dark.fontFamily);
    for (const key of [
      'fontSize',
      'fontSizeSM',
      'fontSizeLG',
      'fontSizeHeading2',
      'fontSizeHeading4',
      'fontSizeHeading5',
      'borderRadiusLG',
      'paddingSM',
    ] as const) {
      expect(typeof light[key]).toBe('number');
      expect(typeof dark[key]).toBe('number');
    }

    expect(light.colorText).toBe(COLOR_CARD.light.ink);
    expect(dark.colorText).toBe(COLOR_CARD.dark.ink);
    expect(dark.colorPrimary).toBe(COLOR_CARD.dark.ember);
    expect(light.fontFamily).toContain('Maple Mono CN');
    expect(dark.fontFamily).toContain('Maple Mono CN');
  });
});

describe('HEAT 与 PAGE_VARS', () => {
  it('同时提供浅色和深色两套完整结构', () => {
    for (const mode of ['light', 'dark'] as ColorMode[]) {
      expect(Object.keys(HEAT[mode]).sort()).toEqual([
        'empty',
        'full',
        'idle',
        'missed',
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
        '--vt-scrollbar-thumb',
        '--vt-scrollbar-thumb-hover',
      ]);
      for (const value of Object.values(PAGE_VARS[mode])) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }

    expect(HEAT.light).not.toEqual(HEAT.dark);
    expect(PAGE_VARS.light).not.toEqual(PAGE_VARS.dark);
  });
});

describe('ThemeProvider 集成', () => {
  const DARK_QUERY = '(prefers-color-scheme: dark)';

  let systemDark = false;
  const darkListeners = new Set<() => void>();
  let latestSetMode: ((mode: ThemeMode) => void) | null = null;

  function Probe(): ReactNode {
    const { mode, resolvedTheme, setMode, tokens } = useTheme();
    latestSetMode = setMode;
    return (
      <div>
        <span data-testid="mode">{mode}</span>
        <span data-testid="resolved">{resolvedTheme}</span>
        <span data-testid="primary">{tokens.colorPrimary}</span>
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
    delete root.dataset.theme;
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
    Reflect.deleteProperty(window, 'vt');
    resetRootElement();
    vi.restoreAllMocks();
  });

  it('默认跟随系统：系统浅色时解析为 light 并把变量铺到根元素', () => {
    renderProvider();
    expect(readMode()).toBe('system');
    expect(readResolved()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    for (const [key, value] of Object.entries(PAGE_VARS.light)) {
      expect(document.documentElement.style.getPropertyValue(key)).toBe(value);
    }
    expect(screen.getByTestId('primary').textContent).toBe(
      TOKENS.light.colorPrimary,
    );
  });

  it.each(['light', 'dark'] as const)(
    'localStorage 里的 %s 裸值被直接读取为对应主题',
    (mode) => {
      localStorage.setItem('vt.theme', mode);
      renderProvider();

      expect(readMode()).toBe(mode);
      expect(readResolved()).toBe(mode);
      expect(document.documentElement.classList.contains('dark')).toBe(
        mode === 'dark',
      );
      for (const [key, value] of Object.entries(PAGE_VARS[mode])) {
        expect(document.documentElement.style.getPropertyValue(key)).toBe(
          value,
        );
      }
      expect(screen.getByTestId('primary').textContent).toBe(
        TOKENS[mode].colorPrimary,
      );
    },
  );

  it('兼容被 JSON 引号包过的历史值，非法值回退跟随系统', () => {
    localStorage.setItem('vt.theme', '"dark"');
    const first = renderProvider();
    expect(readResolved()).toBe('dark');
    first.unmount();

    localStorage.setItem('vt.theme', 'neon');
    renderProvider();
    expect(readMode()).toBe('system');
    expect(readResolved()).toBe('light');
  });

  it('setMode 写入 localStorage 并同步根元素类名与变量', () => {
    renderProvider();
    expect.assert(latestSetMode);

    act(() => {
      latestSetMode?.('dark');
    });

    expect(localStorage.getItem('vt.theme')).toBe('dark');
    expect(readResolved()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    for (const [key, value] of Object.entries(PAGE_VARS.dark)) {
      expect(document.documentElement.style.getPropertyValue(key)).toBe(value);
    }
  });

  it('system 模式订阅 prefers-color-scheme 并随系统变化切换', () => {
    renderProvider();
    expect(darkListeners.size).toBe(1);

    act(() => {
      systemDark = true;
      for (const listener of darkListeners) listener();
    });
    expect(readResolved()).toBe('dark');

    act(() => {
      systemDark = false;
      for (const listener of darkListeners) listener();
    });
    expect(readResolved()).toBe('light');
  });

  it('显式 light/dark 不订阅系统变化', () => {
    localStorage.setItem('vt.theme', 'dark');
    renderProvider();
    expect(darkListeners.size).toBe(0);
    expect(readResolved()).toBe('dark');
  });

  it('setMode 传入非法值时回退 system', () => {
    renderProvider();
    expect.assert(latestSetMode);

    act(() => {
      latestSetMode?.('neon' as ThemeMode);
    });

    expect(readMode()).toBe('system');
    expect(readResolved()).toBe('light');
  });

  it('matchMedia 不可用时 system 模式回退为浅色且不抛错', () => {
    const original = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: undefined,
    });
    try {
      renderProvider();
      expect(readMode()).toBe('system');
      expect(readResolved()).toBe('light');
      act(() => {
        latestSetMode?.('dark');
      });
      expect(readResolved()).toBe('dark');
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: original,
      });
    }
  });

  it('useTheme 在 Provider 外使用时抛错', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow(
      'useTheme 必须在 <ThemeProvider> 内使用',
    );
    spy.mockRestore();
  });

  it('启动渲染时把解析后的明暗同步给原生标题栏 overlay', () => {
    localStorage.setItem('vt.theme', 'dark');
    const api = installVt();

    renderProvider();

    expect(api.window.setTitleBarTheme).toHaveBeenCalledWith('dark');
  });

  it('切换主题时以新的 resolvedTheme 调用 setTitleBarTheme', () => {
    const api = installVt();
    renderProvider();
    expect(api.window.setTitleBarTheme).toHaveBeenLastCalledWith('light');
    expect.assert(latestSetMode);

    act(() => {
      latestSetMode?.('dark');
    });

    expect(api.window.setTitleBarTheme).toHaveBeenLastCalledWith('dark');
    act(() => {
      latestSetMode?.('light');
    });
    expect(api.window.setTitleBarTheme).toHaveBeenLastCalledWith('light');
  });

  it('没有 window.vt 时主题渲染与切换不抛错', () => {
    Reflect.deleteProperty(window, 'vt');
    renderProvider();

    expect(() => {
      act(() => {
        latestSetMode?.('dark');
      });
    }).not.toThrow();
    expect(readResolved()).toBe('dark');
  });
});

describe('ThemeSwitcher', () => {
  it('点击开关打开主题菜单并切换为深色', async () => {
    const user = userEvent.setup();
    localStorage.clear();
    render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: '切换主题' }));
    await user.click(
      await screen.findByRole('menuitemradio', { name: /深色/ }),
    );

    expect(localStorage.getItem('vt.theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
