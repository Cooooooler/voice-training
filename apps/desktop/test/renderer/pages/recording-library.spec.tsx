import RecordPage from '@/pages/RecordPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RecordingItem } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pitch = vi.hoisted(() => ({
  hz: null,
  stats: null,
  micOpened: false,
  ensureMic: vi.fn(),
  resume: vi.fn(),
  startMeter: vi.fn(),
  stopMeter: vi.fn(),
  resetStats: vi.fn(),
}));

vi.mock('@/hooks/usePitchMeter', () => ({
  usePitchMeter: () => pitch,
}));

vi.mock('@/components/AudioAnalysisDrawer', () => ({
  AudioAnalysisDrawer: (props: {
    open: boolean;
    rel: string | null;
    sourceUrl: string | null;
    onClose: () => void;
  }) =>
    props.open ? (
      <div data-testid="analysis-drawer">
        <span>{props.rel}</span>
        <span>{props.sourceUrl}</span>
        <button onClick={props.onClose}>关闭分析</button>
      </div>
    ) : null,
}));

function makeStream(): MediaStream {
  return { getTracks: () => [] } as unknown as MediaStream;
}

function item(overrides: Partial<RecordingItem> = {}): RecordingItem {
  return {
    rel: 'W01/a.webm',
    week: 'W01',
    size: 2048,
    mtime: 1,
    ...overrides,
  };
}

let urlSeq = 0;
const createObjectURL = vi.fn((blob: Blob) => {
  urlSeq += 1;
  return 'blob:' + blob.type + ':' + urlSeq;
});
const revokeObjectURL = vi.fn();
let originalCreateObjectURL: PropertyDescriptor | undefined;
let originalRevokeObjectURL: PropertyDescriptor | undefined;

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = vi.fn((_mime: string): boolean => true);
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  readonly stream: MediaStream;
  readonly options: MediaRecorderOptions | undefined;
  start = vi.fn((_timeslice?: number): void => {
    this.state = 'recording';
  });
  stop = vi.fn((): void => {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    this.ondataavailable?.({
      data: new Blob(['fake-audio'], { type: 'audio/webm' }),
    } as BlobEvent);
    this.onstop?.();
  });
  constructor(stream: MediaStream, options?: MediaRecorderOptions) {
    this.stream = stream;
    this.options = options;
    FakeMediaRecorder.instances.push(this);
  }
}

beforeEach(() => {
  resetStores(stateWithPlan());
  urlSeq = 0;
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  originalCreateObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'createObjectURL',
  );
  originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'revokeObjectURL',
  );
  Object.defineProperty(URL, 'createObjectURL', {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: revokeObjectURL,
    configurable: true,
    writable: true,
  });
  pitch.ensureMic.mockReset();
  pitch.resume.mockReset();
  pitch.startMeter.mockReset();
  pitch.stopMeter.mockReset();
  pitch.resetStats.mockReset();
  pitch.ensureMic.mockResolvedValue(makeStream());
  pitch.resume.mockResolvedValue(undefined);
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.isTypeSupported.mockClear();
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
});

afterEach(() => {
  cleanup();
  if (originalCreateObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL');
  }
  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});

describe('RecordPage', () => {
  it('挂载读取录音列表并渲染文件、大小与试听', async () => {
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const read = vi.fn(async (_rel: string) => ({
      ok: true as const,
      data: new Uint8Array([1, 2]),
      mime: 'audio/webm',
    }));
    installVt({ rec: { list, read } });

    renderPage(<RecordPage />);

    expect(await screen.findByText('W01/a.webm')).toBeInTheDocument();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('W01/a.webm');
    await waitFor(() => {
      expect(document.querySelector('audio')).toHaveAttribute(
        'src',
        'blob:audio/webm:1',
      );
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob?.type).toBe('audio/webm');
    expect(blob?.size).toBe(2);
  });

  it('空列表显示空态文案', async () => {
    const list = vi.fn(async () => ({ ok: true as const, items: [] }));
    const read = vi.fn(async (_rel: string) => ({
      ok: true as const,
      data: new Uint8Array(),
      mime: 'audio/webm',
    }));
    installVt({ rec: { list, read } });

    renderPage(<RecordPage />);

    expect(
      await screen.findByText(
        '还没有录音。录第一段基线会存到 recordings/W01/ 下。',
      ),
    ).toBeInTheDocument();
    expect(read).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('读取录音列表失败时显示错误', async () => {
    const list = vi.fn(async () => ({
      ok: false as const,
      error: '磁盘不可读',
    }));
    installVt({ rec: { list } });

    renderPage(<RecordPage />);

    expect(
      await screen.findByText('读取录音列表失败：磁盘不可读'),
    ).toBeInTheDocument();
  });

  it('单条录音读取失败时显示无法读取', async () => {
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const read = vi.fn(async (_rel: string) => ({
      ok: false as const,
      error: '坏文件',
    }));
    installVt({ rec: { list, read } });

    renderPage(<RecordPage />);

    expect(await screen.findByText('W01/a.webm')).toBeInTheDocument();
    expect(await screen.findByText('无法读取')).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('打开 recordings 目录成功显示路径', async () => {
    const user = userEvent.setup();
    const openFolder = vi.fn(async () => ({
      ok: true as const,
      dir: '/recordings',
    }));
    installVt({ rec: { openFolder } });

    renderPage(<RecordPage />);

    await user.click(
      screen.getByRole('button', { name: /在资源管理器打开 recordings/ }),
    );
    expect(openFolder).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('已打开 /recordings')).toBeInTheDocument();
  });

  it('打开 recordings 目录失败显示错误', async () => {
    const user = userEvent.setup();
    const openFolder = vi.fn(async () => ({
      ok: false as const,
      error: '无权限',
    }));
    installVt({ rec: { openFolder } });

    renderPage(<RecordPage />);

    await user.click(
      screen.getByRole('button', { name: /在资源管理器打开 recordings/ }),
    );
    expect(await screen.findByText('打开失败：无权限')).toBeInTheDocument();
  });

  it('删除录音：弹确认框，确认后调用 remove 并刷新列表', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [] as RecordingItem[],
    }));
    list
      .mockResolvedValueOnce({ ok: true, items: [item()] })
      .mockResolvedValueOnce({ ok: true, items: [] });
    const remove = vi.fn(async (_rel: string) => ({ ok: true as const }));
    installVt({ rec: { list, remove } });

    renderPage(<RecordPage />);
    await screen.findByText('W01/a.webm');

    await user.click(screen.getByRole('button', { name: /删除/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText('删除录音').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('删除 W01/a.webm ？')).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: /删\s*除/ }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('W01/a.webm'));
    expect(await screen.findByText('已删除 W01/a.webm')).toBeInTheDocument();
    expect(
      await screen.findByText(
        '还没有录音。录第一段基线会存到 recordings/W01/ 下。',
      ),
    ).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:audio/webm:1');
  });

  it('删除失败时显示错误并保留录音行', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const remove = vi.fn(async (_rel: string) => ({
      ok: false as const,
      error: '被占用',
    }));
    installVt({ rec: { list, remove } });

    renderPage(<RecordPage />);
    await screen.findByText('W01/a.webm');

    await user.click(screen.getByRole('button', { name: /删除/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /删\s*除/ }));

    expect(await screen.findByText('删除失败：被占用')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith('W01/a.webm');
    expect(list).toHaveBeenCalledTimes(1);
    expect(screen.getByText('W01/a.webm')).toBeInTheDocument();
  });

  it('录音成功：开始/停止切换并上传 Blob 后刷新列表', async () => {
    const user = userEvent.setup();
    const stream = makeStream();
    pitch.ensureMic.mockResolvedValue(stream);
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [] as RecordingItem[],
    }));
    list
      .mockResolvedValueOnce({ ok: true, items: [] })
      .mockResolvedValueOnce({ ok: true, items: [item({ size: 1024 })] });
    const save = vi.fn(
      async (_input: { week: string; name: string; data: Uint8Array }) => ({
        ok: true as const,
        rel: 'W01/a.webm',
        bytes: 10,
      }),
    );
    const read = vi.fn(async (_rel: string) => ({
      ok: true as const,
      data: new Uint8Array([1, 2]),
      mime: 'audio/webm',
    }));
    installVt({ rec: { list, save, read } });

    renderPage(<RecordPage />);
    await screen.findByText(
      '还没有录音。录第一段基线会存到 recordings/W01/ 下。',
    );

    await user.click(screen.getByRole('button', { name: '开始录音' }));
    await screen.findByRole('button', { name: '停止并保存' });
    expect(pitch.ensureMic).toHaveBeenCalledTimes(1);
    expect(pitch.resume).toHaveBeenCalledTimes(1);
    expect(pitch.resetStats).toHaveBeenCalledTimes(1);
    expect(pitch.startMeter).toHaveBeenCalledTimes(1);
    const recorder = FakeMediaRecorder.instances[0];
    expect(recorder).toBeDefined();
    expect(recorder?.stream).toBe(stream);
    expect(recorder?.start).toHaveBeenCalledWith(250);
    expect(recorder?.options?.mimeType).toBe('audio/webm;codecs=opus');

    await user.click(screen.getByRole('button', { name: '停止并保存' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    const saved = save.mock.calls[0]?.[0];
    expect(saved?.week).toBe('W01');
    expect(saved?.name).toMatch(/^基线-\d{8}-\d{6}$/);
    expect(saved?.data).toBeInstanceOf(Uint8Array);
    expect(saved?.data.byteLength).toBeGreaterThan(0);

    expect(
      await screen.findByText('已保存到 recordings/W01/a.webm'),
    ).toBeInTheDocument();
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('W01/a.webm')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: '开始录音' }),
    ).toBeInTheDocument();
  });

  it('rec.save 返回失败时显示上传失败', async () => {
    const user = userEvent.setup();
    pitch.ensureMic.mockResolvedValue(makeStream());
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [] as RecordingItem[],
    }));
    const save = vi.fn(
      async (_input: { week: string; name: string; data: Uint8Array }) => ({
        ok: false as const,
        error: '磁盘已满',
      }),
    );
    installVt({ rec: { list, save } });

    renderPage(<RecordPage />);
    await screen.findByText(
      '还没有录音。录第一段基线会存到 recordings/W01/ 下。',
    );
    await user.click(screen.getByRole('button', { name: '开始录音' }));
    await screen.findByRole('button', { name: '停止并保存' });
    await user.click(screen.getByRole('button', { name: '停止并保存' }));

    expect(await screen.findByText('上传失败：磁盘已满')).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('拿不到麦克风时提示错误且不开始录音', async () => {
    const user = userEvent.setup();
    pitch.ensureMic.mockRejectedValueOnce(new Error('没有权限'));
    installVt();

    renderPage(<RecordPage />);

    await user.click(screen.getByRole('button', { name: '开始录音' }));
    expect(
      await screen.findByText('拿不到麦克风：没有权限'),
    ).toBeInTheDocument();
    expect(pitch.resume).not.toHaveBeenCalled();
    expect(pitch.startMeter).not.toHaveBeenCalled();
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(
      screen.getByRole('button', { name: '开始录音' }),
    ).toBeInTheDocument();
  });

  it('点击录音的“分析”按钮打开抽屉并可关闭', async () => {
    const user = userEvent.setup();
    const list = vi.fn(async () => ({
      ok: true as const,
      items: [item()],
    }));
    const read = vi.fn(async (_rel: string) => ({
      ok: true as const,
      data: new Uint8Array([1, 2]),
      mime: 'audio/webm',
    }));
    installVt({ rec: { list, read } });
    renderPage(<RecordPage />);
    expect(await screen.findByText('W01/a.webm')).toBeInTheDocument();
    expect(screen.queryByTestId('analysis-drawer')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /分析/ }));
    const drawer = await screen.findByTestId('analysis-drawer');
    expect(within(drawer).getByText('W01/a.webm')).toBeInTheDocument();
    expect(within(drawer).getByText('blob:audio/webm:1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '关闭分析' }));
    expect(screen.queryByTestId('analysis-drawer')).not.toBeInTheDocument();
  });
});
