import { act, cleanup, render, screen } from '@testing-library/react';
import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme, type ThemeMode } from './ThemeProvider';
import { PAGE_VARS } from './tokens';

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
    const removeEventListener = vi.fn((type: string, listener: () => void) => {
      if (query === DARK_QUERY && type === 'change') {
        darkListeners.delete(listener);
      }
    });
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
