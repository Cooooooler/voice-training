import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '../ThemeProvider';
import { PAGE_VARS } from '../tokens';
import { ThemeSwitcher } from './theme-switcher';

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
