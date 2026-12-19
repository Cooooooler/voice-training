import SettingsPage from '@/pages/SettingsPage';
import {
  fontLabel,
  fontStack,
  isFontChoice,
  type FontChoice,
} from '@/theme/fonts';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { installVt, renderPage } from '@test/support/utils';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

function Probe(): ReactNode {
  const { bodyFont, titleFont, setBodyFont, setTitleFont } = useTheme();
  return (
    <div>
      <span data-testid="fonts">{bodyFont + '/' + titleFont}</span>
      <button onClick={() => setBodyFont('maple')}>换正文</button>
      <button onClick={() => setTitleFont('xiaolai')}>换标题</button>
    </div>
  );
}

const root = (): HTMLElement => document.documentElement;

/** 模拟 Chromium Local Font Access 返回的本机字体清单 */
function stubLocalFonts(families: string[]): void {
  window.queryLocalFonts = () =>
    Promise.resolve(
      families.map((family) => ({
        family,
        fullName: family,
        postscriptName: family,
        style: 'Regular',
      })),
    );
}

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
  delete window.queryLocalFonts;
});

function InvalidFontProbe(): ReactNode {
  const { bodyFont, titleFont, setBodyFont, setTitleFont } = useTheme();
  return (
    <div>
      <span data-testid="invalid-fonts">{bodyFont + '/' + titleFont}</span>
      <button onClick={() => setBodyFont('comic' as FontChoice)}>
        非法正文字体
      </button>
      <button onClick={() => setTitleFont('comic' as FontChoice)}>
        非法标题字体
      </button>
    </div>
  );
}

function MapleTitleProbe(): ReactNode {
  const { titleFont, setTitleFont } = useTheme();
  return (
    <div>
      <span data-testid="title-font">{titleFont}</span>
      <button onClick={() => setTitleFont('maple')}>等宽标题</button>
    </div>
  );
}

describe('字体偏好设置', () => {
  it('外观卡片用下拉提供正文字体与标题字体，切换后写存储并更新根元素变量', async () => {
    const user = userEvent.setup();
    renderPage(<SettingsPage />);

    const bodySelect = screen.getByRole('combobox', { name: '正文字体' });
    const titleSelect = screen.getByRole('combobox', { name: '标题字体' });
    expect(bodySelect).toHaveTextContent('小赖');
    expect(titleSelect).toHaveTextContent('霞鹜漫黑');

    await user.click(bodySelect);
    expect(
      await screen.findByRole('option', { name: 'Maple Mono' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Maple Mono' }));
    await waitFor(() =>
      expect(localStorage.getItem('vt.font.body')).toBe('maple'),
    );
    await waitFor(() =>
      expect(root().style.getPropertyValue('--vt-font-body')).toContain(
        'Maple Mono CN',
      ),
    );

    await user.click(titleSelect);
    await user.click(await screen.findByRole('option', { name: '小赖' }));
    await waitFor(() =>
      expect(localStorage.getItem('vt.font.title')).toBe('xiaolai'),
    );
    await waitFor(() =>
      expect(root().style.getPropertyValue('--vt-font-title')).toContain(
        'Xiaolai SC',
      ),
    );
    expect(
      screen.getByText(
        '读数与图表刻度固定 Maple Mono CN；字体均随应用本地提供。',
      ),
    ).toBeInTheDocument();
  });

  it('未存储时默认正文小赖、标题霞鹜漫黑，并写入根元素变量', async () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('fonts')).toHaveTextContent('xiaolai/marker');
    await waitFor(() => {
      expect(root().style.getPropertyValue('--vt-font-body')).toContain(
        'Xiaolai SC',
      );
      expect(root().style.getPropertyValue('--vt-font-title')).toContain(
        'LXGW Marker Gothic',
      );
    });
  });

  it('非法存储值回退到默认字体', async () => {
    localStorage.setItem('vt.font.body', 'comic');
    localStorage.setItem('vt.font.title', 'serif');
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('fonts')).toHaveTextContent('xiaolai/marker');
    await waitFor(() =>
      expect(root().style.getPropertyValue('--vt-font-title')).toContain(
        'LXGW Marker Gothic',
      ),
    );
  });

  it('setBodyFont 与 setTitleFont 更新上下文并持久化到 localStorage', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: '换正文' }));
    await user.click(screen.getByRole('button', { name: '换标题' }));

    expect(localStorage.getItem('vt.font.body')).toBe('maple');
    expect(localStorage.getItem('vt.font.title')).toBe('xiaolai');
    expect(screen.getByTestId('fonts')).toHaveTextContent('maple/xiaolai');
    await waitFor(() => {
      expect(root().style.getPropertyValue('--vt-font-body')).toContain(
        'Maple Mono CN',
      );
      expect(root().style.getPropertyValue('--vt-font-title')).toContain(
        'Xiaolai SC',
      );
    });
  });

  it('下拉列出本机字体，选中后写入 sys: 偏好并带 Maple 兜底', async () => {
    const user = userEvent.setup();
    stubLocalFonts(['Microsoft YaHei', 'KaiTi', 'Microsoft YaHei']);
    renderPage(<SettingsPage />);

    await user.click(screen.getByRole('combobox', { name: '正文字体' }));
    expect(await screen.findByText('本机字体')).toBeInTheDocument();
    const option = await screen.findByRole('option', { name: 'KaiTi' });
    await user.click(option);

    await waitFor(() =>
      expect(localStorage.getItem('vt.font.body')).toBe('sys:KaiTi'),
    );
    await waitFor(() => {
      const stack = root().style.getPropertyValue('--vt-font-body');
      expect(stack).toContain('"KaiTi"');
      expect(stack).toContain('Maple Mono CN');
    });
    expect(
      document.documentElement.style.getPropertyValue('--vt-font-body'),
    ).not.toContain('Xiaolai SC');
  });

  it('本机字体读取失败时保留内置分组并给出原因', async () => {
    const user = userEvent.setup();
    window.queryLocalFonts = () => Promise.reject(new Error('权限被拒绝'));
    renderPage(<SettingsPage />);

    await user.click(screen.getByRole('combobox', { name: '标题字体' }));
    expect(await screen.findByText('权限被拒绝')).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: '霞鹜漫黑' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '小赖' })).toBeInTheDocument();
  });

  it('isFontChoice 拒绝非字符串与空 sys:，fontLabel/fontStack 取本机族名', () => {
    expect(isFontChoice(null)).toBe(false);
    expect(isFontChoice(42)).toBe(false);
    expect(isFontChoice('sys:')).toBe(false);
    expect(isFontChoice('sys:KaiTi')).toBe(true);
    expect(isFontChoice('comic')).toBe(false);
    expect(fontLabel('sys:KaiTi')).toBe('KaiTi');
    expect(fontLabel('marker')).toBe('霞鹜漫黑');
    expect(fontStack('sys:KaiTi')).toContain('"KaiTi"');
    expect(fontStack('maple')).toContain('Maple Mono CN');
  });

  it('标题选 Maple 时写入重字重与负字距变量', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <MapleTitleProbe />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: '等宽标题' }));
    expect(screen.getByTestId('title-font')).toHaveTextContent('maple');
    await waitFor(() => {
      expect(root().style.getPropertyValue('--vt-display-weight')).toBe('500');
      expect(root().style.getPropertyValue('--vt-display-tracking')).toBe(
        '-0.02em',
      );
    });
  });

  it('setBodyFont/setTitleFont 收到非法值时回退默认字体', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <InvalidFontProbe />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: '非法正文字体' }));
    await user.click(screen.getByRole('button', { name: '非法标题字体' }));
    expect(screen.getByTestId('invalid-fonts')).toHaveTextContent(
      'xiaolai/marker',
    );
  });

  it('本机字体清单丢弃空族名，未知错误对象给出通用失败原因', async () => {
    const user = userEvent.setup();
    window.queryLocalFonts = () =>
      Promise.resolve([
        { family: '   ', fullName: '', postscriptName: '', style: '' },
        {
          family: 'Arial',
          fullName: 'Arial',
          postscriptName: 'Arial',
          style: '',
        },
      ]);
    renderPage(<SettingsPage />);
    await user.click(screen.getByRole('combobox', { name: '正文字体' }));
    expect(
      await screen.findByRole('option', { name: 'Arial' }),
    ).toBeInTheDocument();
    cleanup();
    window.queryLocalFonts = () => Promise.reject('离线');
    renderPage(<SettingsPage />);
    await user.click(screen.getByRole('combobox', { name: '标题字体' }));
    expect(await screen.findByText('读取本机字体失败')).toBeInTheDocument();
  });

  it('已保存的本机字体即使不在系统清单里也保留为当前选项', async () => {
    const user = userEvent.setup();
    localStorage.setItem('vt.font.body', 'sys:Uninstalled Font');
    stubLocalFonts(['Arial']);
    renderPage(<SettingsPage />);

    const bodySelect = screen.getByRole('combobox', { name: '正文字体' });
    expect(bodySelect).toHaveTextContent('Uninstalled Font');
    await user.click(bodySelect);
    expect(
      await screen.findByRole('option', { name: 'Uninstalled Font' }),
    ).toBeInTheDocument();
  });
});
