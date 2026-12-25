import type { PitchStats } from '@/hooks/usePitchMeter';
import { vtStore } from '@/lib/store';
import { AssessRecorder, type AssessTake } from '@/pages/assess/AssessRecorder';
import SettingsPage from '@/pages/SettingsPage';
import {
  buildTestPlan,
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { pitch } = vi.hoisted(() => ({
  pitch: {
    hz: null as number | null,
    stats: null as PitchStats | null,
    ensureMic: vi.fn(),
    resume: vi.fn(),
    startMeter: vi.fn(),
    stopMeter: vi.fn(),
    resetStats: vi.fn(),
  },
}));
vi.mock('@/hooks/usePitchMeter', () => ({ usePitchMeter: () => pitch }));

class FakeMediaRecorder {
  static isTypeSupported = (): boolean => true;
  state: 'inactive' | 'recording' = 'inactive';
  ondataavailable: ((e: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  start = vi.fn(() => (this.state = 'recording'));
  stop = vi.fn(() => {
    if (this.state !== 'recording') return;
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['a']) } as BlobEvent);
    this.onstop?.();
  });
}

const createObjectURL = vi.fn((_b: Blob): string => 'blob:sync-1');
const revokeObjectURL = vi.fn();

function RecorderHarness() {
  const [take, setTake] = useState<AssessTake | null>(null);
  const [f0, setF0] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  return (
    <div>
      <output data-testid="parent-take">
        {take ? take.blob.size + ':' + String(take.median) : 'null'}
      </output>
      <output data-testid="parent-f0">
        {f0 == null ? 'null' : String(f0)}
      </output>
      <button
        onClick={() => {
          setTake(null);
          setF0(null);
          setRound((n) => n + 1);
        }}
      >
        重置录音器
      </button>
      <AssessRecorder key={round} onF0={setF0} onTakeChange={setTake} />
    </div>
  );
}

describe('AssessRecorder 父组件同步', () => {
  beforeEach(() => {
    resetStores();
    pitch.hz = null;
    pitch.stats = null;
    for (const k of [
      'ensureMic',
      'resume',
      'startMeter',
      'stopMeter',
      'resetStats',
    ] as const)
      pitch[k].mockReset();
    pitch.ensureMic.mockResolvedValue({ getTracks: () => [] } as never);
    pitch.resume.mockResolvedValue(undefined);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectURL,
      configurable: true,
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
    vi.unstubAllGlobals();
  });

  it('初始挂载不靠 effect 回写父组件，take/f0 保持 null', () => {
    const onTake = vi.fn();
    const onF0 = vi.fn();
    renderPage(<AssessRecorder onF0={onF0} onTakeChange={onTake} />);
    expect(onTake).not.toHaveBeenCalled();
    expect(onF0).not.toHaveBeenCalled();
    expect(screen.queryByText(/本次录音/)).toBeNull();
  });

  it('录音、丢弃、重录与重置时父组件 take/f0 同步更新', async () => {
    installVt();
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    renderPage(<RecorderHarness />);
    const user = userEvent.setup();
    const takeText = () => screen.getByTestId('parent-take').textContent;
    const f0Text = () => screen.getByTestId('parent-f0').textContent;
    expect(takeText()).toBe('null');
    await user.click(screen.getByRole('button', { name: '开始录音' }));
    await user.click(await screen.findByRole('button', { name: '停止录音' }));
    await waitFor(() => expect(takeText()).toBe('1:187'));
    expect(f0Text()).toBe('187');
    // 删除丢弃：take 与 f0 同步置空
    await user.click(screen.getByRole('button', { name: '删除重录' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '删除' }));
    await waitFor(() => expect(takeText()).toBe('null'));
    expect(f0Text()).toBe('null');
    // 已有 take 时直接开始新录音：旧 take 立即从父组件清掉
    await user.click(screen.getByRole('button', { name: '开始录音' }));
    await screen.findByRole('button', { name: '停止录音' });
    await user.click(screen.getByRole('button', { name: '停止录音' }));
    await waitFor(() => expect(takeText()).toBe('1:187'));
    await user.click(screen.getByRole('button', { name: '开始录音' }));
    await waitFor(() => expect(takeText()).toBe('null'));
    await screen.findByRole('button', { name: '停止录音' });
    await user.click(screen.getByRole('button', { name: '停止录音' }));
    await waitFor(() => expect(takeText()).toBe('1:187'));
    expect(revokeObjectURL).toHaveBeenCalled();
    // resetKey 重挂载：父组件清空后重新挂载，仍从 null 起步
    await user.click(screen.getByRole('button', { name: '重置录音器' }));
    await waitFor(() => expect(takeText()).toBe('null'));
    expect(f0Text()).toBe('null');
    expect(screen.queryByText(/本次录音/)).toBeNull();
  });
});

describe('SettingsPage 订阅与快照', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStores(stateWithPlan());
  });

  it('只订阅 profile：非 profile 变更不重渲染，导出用点击时最新状态', async () => {
    const exportJson = vi.fn(async (_text: string, _name: string) => ({
      ok: true as const,
      path: '/tmp/export.json',
    }));
    installVt({ data: { exportJson } });
    const commits = vi.fn();
    renderPage(
      <Profiler id="settings" onRender={commits}>
        <SettingsPage />
      </Profiler>,
    );
    commits.mockClear();
    act(() => {
      vtStore.setState((s) => ({
        ...s,
        checkins: {
          ...s.checkins,
          '2025-12-01': { done: ['x'], note: '最新' },
        },
      }));
    });
    expect(commits).not.toHaveBeenCalled();
    const latest = vtStore.state;
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: /导出全部数据（JSON）/ }));
    await waitFor(() => expect(exportJson).toHaveBeenCalledTimes(1));
    const text = exportJson.mock.calls[0]?.[0] ?? '';
    expect(JSON.parse(text)).toEqual(latest);
    expect(JSON.parse(text).checkins['2025-12-01'].note).toBe('最新');
  });

  it('保存时按回调里最新的 store 状态判断是否已有路线', async () => {
    resetStores();
    installVt();
    const user = userEvent.setup();
    renderPage(<SettingsPage />);
    const input = screen.getByRole<HTMLInputElement>('spinbutton');
    await user.click(input);
    input.setSelectionRange(0, input.value.length);
    await user.keyboard('30');
    await user.tab();
    act(() => {
      vtStore.setState((s) => ({ ...s, plan: buildTestPlan() }));
    });
    expect(screen.getByRole('button', { name: '保存训练设置' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));
    expect(
      await screen.findByText(
        '已保存，将于 2026年1月12日 周一 生效（下周一开始）',
      ),
    ).toBeInTheDocument();
    expect(vtStore.state.profile.pendingMinutes).toBe(30);
    expect(vtStore.state.profile.pendingFrom).toBe('2026-01-12');
    expect(vtStore.state.profile.minutes).toBe(20);
  });
});
