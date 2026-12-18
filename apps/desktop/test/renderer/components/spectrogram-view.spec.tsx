import { SpectrogramView } from '@/components/SpectrogramView';
import { ThemeProvider } from '@/theme';
import { renderPage } from '@test/support/utils';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const handlers: Record<string, () => void> = {};
  const instance = {
    on: vi.fn((event: string, callback: () => void) => {
      handlers[event] = callback;
    }),
    playPause: vi.fn(async () => undefined),
    destroy: vi.fn(),
  };
  return {
    handlers,
    instance,
    create: vi.fn((_options: unknown) => instance),
    createSpec: vi.fn((options: unknown) => ({ options })),
  };
});

vi.mock('wavesurfer.js', () => ({
  default: { create: mocks.create },
}));
vi.mock('wavesurfer.js/plugins/spectrogram', () => ({
  default: { create: mocks.createSpec },
}));

beforeEach(() => {
  mocks.create.mockClear();
  mocks.createSpec.mockClear();
  mocks.instance.on.mockClear();
  mocks.instance.playPause.mockClear();
  mocks.instance.destroy.mockClear();
  for (const key of Object.keys(mocks.handlers)) delete mocks.handlers[key];
});

describe('SpectrogramView', () => {
  it('没有音频时不创建 wavesurfer，点击播放无动作', async () => {
    const user = userEvent.setup();
    renderPage(<SpectrogramView url={null} />);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(screen.getByText('没有可读取的音频')).toBeInTheDocument();
    expect(
      screen.getByRole('figure', { name: '音频波形' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('figure', { name: '声谱图' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /播放/ }));
    expect(mocks.instance.playPause).not.toHaveBeenCalled();
  });

  it('有音频时用 wavesurfer 与 Spectrogram 插件渲染并清理', async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage(<SpectrogramView url="blob:audio:1" />);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    const options = mocks.create.mock.calls[0]?.[0] as {
      container: HTMLElement;
      url: string;
      plugins: unknown[];
    };
    expect(options.container).toBeInstanceOf(HTMLElement);
    expect(options.url).toBe('blob:audio:1');
    expect(options.plugins).toHaveLength(1);
    const specOptions = mocks.createSpec.mock.calls[0]?.[0] as {
      container: HTMLElement;
      labels: boolean;
      fftSamples: number;
      frequencyMax: number;
      scale: string;
    };
    expect(specOptions.container).toBeInstanceOf(HTMLElement);
    expect(specOptions.labels).toBe(true);
    expect(specOptions.fftSamples).toBe(1024);
    expect(specOptions.frequencyMax).toBe(8000);
    expect(specOptions.scale).toBe('linear');
    const wave = screen.getByRole('figure', { name: '音频波形' });
    const spec = screen.getByRole('figure', { name: '声谱图' });
    expect(options.container).toBe(wave);
    expect(specOptions.container).toBe(spec);
    expect(screen.queryByText('没有可读取的音频')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /播放/ }));
    expect(mocks.instance.playPause).toHaveBeenCalledTimes(1);

    act(() => mocks.handlers.play());
    expect(screen.getByRole('button', { name: /暂停/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /暂停/ }));
    expect(mocks.instance.playPause).toHaveBeenCalledTimes(2);
    act(() => mocks.handlers.pause());
    expect(screen.getByRole('button', { name: /播放/ })).toBeInTheDocument();
    act(() => mocks.handlers.play());
    act(() => mocks.handlers.finish());
    expect(screen.getByRole('button', { name: /播放/ })).toBeInTheDocument();

    unmount();
    expect(mocks.instance.destroy).toHaveBeenCalledTimes(1);
  });

  it('url 变化时销毁旧实例并用新音频重建', () => {
    const { rerender } = renderPage(<SpectrogramView url="blob:a" />);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    rerender(
      <ThemeProvider>
        <SpectrogramView url="blob:b" />
      </ThemeProvider>,
    );
    expect(mocks.instance.destroy).toHaveBeenCalledTimes(1);
    expect(mocks.create).toHaveBeenCalledTimes(2);
    const options = mocks.create.mock.calls[1]?.[0] as { url: string };
    expect(options.url).toBe('blob:b');
    expect(screen.getByRole('button', { name: /播放/ })).toBeInTheDocument();
  });
});
