import SettingsPage from '@/pages/SettingsPage';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { installVt, renderPage } from '@test/support/utils';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

function Probe(): ReactNode {
  const { baseFontSize, setBaseFontSize } = useTheme();
  return (
    <div>
      <span data-testid="size">{baseFontSize}</span>
      <button onClick={() => setBaseFontSize(99)}>非法字号</button>
    </div>
  );
}

const root = (): HTMLElement => document.documentElement;

beforeEach(() => {
  localStorage.clear();
  root().className = '';
  root().removeAttribute('style');
  installVt();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  root().removeAttribute('style');
});

describe('基准字号偏好', () => {
  it('未存储时默认 14，并把字号与缩放比例写到根元素', async () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('size')).toHaveTextContent('14');
    await waitFor(() => {
      expect(root().style.getPropertyValue('--vt-font-size')).toBe('14px');
      expect(root().style.getPropertyValue('--vt-font-scale')).toBe('1');
    });
  });

  it('设置页「外观」提供基准字号下拉，默认显示标准 14', () => {
    renderPage(<SettingsPage />);
    const select = screen.getByRole('combobox', { name: '基准字号' });
    expect(select).toHaveTextContent('标准 14');
  });

  it('切到特大 16 后写裸值存储并更新根元素变量', async () => {
    const user = userEvent.setup();
    renderPage(<SettingsPage />);
    const select = screen.getByRole('combobox', { name: '基准字号' });
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: '特大 16' }));
    await waitFor(() =>
      expect(localStorage.getItem('vt.font.size')).toBe('16'),
    );
    await waitFor(() => {
      expect(root().style.getPropertyValue('--vt-font-size')).toBe('16px');
      expect(root().style.getPropertyValue('--vt-font-scale')).toBe(
        String(16 / 14),
      );
    });
  });

  it('非法存储值与非法 setBaseFontSize 都回退 14', async () => {
    localStorage.setItem('vt.font.size', 'huge');
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('size')).toHaveTextContent('14');
    await waitFor(() =>
      expect(root().style.getPropertyValue('--vt-font-size')).toBe('14px'),
    );
    await user.click(screen.getByRole('button', { name: '非法字号' }));
    expect(screen.getByTestId('size')).toHaveTextContent('14');
  });
});
