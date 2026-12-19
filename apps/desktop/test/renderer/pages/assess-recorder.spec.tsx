import type { PitchStats } from '@/hooks/usePitchMeter';
import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { pitch } = vi.hoisted(() => ({
  pitch: {
    hz: null as number | null,
    stats: null as PitchStats | null,
    micOpened: false,
    ensureMic: vi.fn(),
    resume: vi.fn(),
    startMeter: vi.fn(),
    stopMeter: vi.fn(),
    resetStats: vi.fn(),
  },
}));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/hooks/usePitchMeter', () => ({ usePitchMeter: () => pitch }));
class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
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
  constructor() {
    FakeMediaRecorder.instances.push(this);
  }
}
const createObjectURL = vi.fn((_b: Blob): string => 'blob:test-1');
const revokeObjectURL = vi.fn();
let vt: ReturnType<typeof installVt>;
beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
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
  FakeMediaRecorder.instances = [];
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
  cleanup();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
});
type U = ReturnType<typeof userEvent.setup>;
const btn = (name: string): HTMLElement => screen.getByRole('button', { name });
const qbtn = (n: string) => screen.queryByRole('button', { name: n });
const has = (...ns: string[]) =>
  ns.forEach((n) => expect(btn(n)).toBeInTheDocument());
const gone = (...ns: string[]) => ns.forEach((n) => expect(qbtn(n)).toBeNull());
const txt = (t: string) => expect(screen.getByText(t)).toBeInTheDocument();
const no = (t: string | RegExp) => expect(screen.queryByText(t)).toBeNull();
const dTxt = (d: HTMLElement, t: string) => expect(within(d).getByText(t));
const audio = () => document.querySelector('audio');
const dialog = () => screen.findByRole('dialog');
const findTxt = (t: string) =>
  expect(screen.findByText(t)).resolves.toBeInTheDocument();
async function recordOnly(user: U) {
  await user.click(btn('开始录音'));
  await screen.findByRole('button', { name: '停止录音' });
  await user.click(btn('停止录音'));
  await screen.findByRole('button', { name: '保存录音' });
}
async function confirmFlow(user: U, trigger: string, label: string) {
  await user.click(btn(trigger));
  const d = await dialog();
  await user.click(within(d).getByRole('button', { name: label }));
}
const save = (u: U) => confirmFlow(u, '保存录音', '保存');
const del = (u: U) => confirmFlow(u, '删除重录', '删除');
async function recordAndSave(user: U) {
  await recordOnly(user);
  await save(user);
  await screen.findByRole('button', { name: '试听 W01/a.webm' });
}
describe('AssessRecorder 录音组件', () => {
  let user: U;
  beforeEach(() => {
    renderPage(<AssessPage />);
    user = userEvent.setup();
  });
  it('首次渲染显示开始录音与实时音高占位，无本次录音与类型下拉；拿不到麦克风时提示且不录音', async () => {
    has('开始录音');
    txt('实时音高');
    txt('—');
    expect(
      screen.getByRole('meter', { name: '录音实时音高' }),
    ).toBeInTheDocument();
    no(/本次录音/);
    gone('保存录音', '删除重录');
    expect(screen.queryByRole('combobox')).toBeNull();
    pitch.ensureMic.mockRejectedValueOnce(new Error('没有权限'));
    await user.click(btn('开始录音'));
    await findTxt('拿不到麦克风：没有权限');
    expect(pitch.resume).not.toHaveBeenCalled();
    expect(pitch.startMeter).not.toHaveBeenCalled();
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    has('开始录音');
  });
  it('本次录音：标题独占第一行，试听/保存/删除在第二行并右对齐；未播放时也显示时间', async () => {
    await recordOnly(user);
    const title = screen.getByText(/本次录音/);
    const body = title.parentElement as HTMLElement;
    expect(body.className).toContain('flex-col');
    const controls = screen
      .getByRole('button', { name: '试听 本次录音' })
      .closest('.justify-end') as HTMLElement | null;
    expect(controls).not.toBeNull();
    // 标题独占第一行：控件容器与标题是兄弟，且容器右对齐
    expect(controls?.parentElement).toBe(body);
    expect(controls?.contains(title)).toBe(false);
    // 未点试听、未加载元数据时时间也展示
    const time = screen.getByText('00:00 / --:--');
    expect(time).toBeInTheDocument();
    expect(controls?.contains(time)).toBe(true);
    // 右对齐容器内依次是试听、保存、删除
    const labels = Array.from(controls?.querySelectorAll('button') ?? []).map(
      (b) => b.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['试听 本次录音', '保存录音', '删除重录']);
    await user.click(btn('试听 本次录音'));
    expect(screen.getByText('00:00 / --:--')).toBeInTheDocument();
  });
  it('停止录音得待保存片段，保存需确认：取消不写库，确认才写入', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockReturnValue(
      undefined as never,
    );
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    await user.click(btn('开始录音'));
    await screen.findByRole('button', { name: '停止录音' });
    expect(pitch.ensureMic).toHaveBeenCalledTimes(1);
    expect(pitch.resume).toHaveBeenCalledTimes(1);
    expect(pitch.resetStats).toHaveBeenCalledTimes(1);
    expect(pitch.startMeter).toHaveBeenCalledTimes(1);
    expect(FakeMediaRecorder.instances[0]?.start).toHaveBeenCalledWith(250);
    vi.setSystemTime(new Date(2026, 0, 5, 10, 0, 5));
    await user.click(btn('停止录音'));
    txt('未保存');
    expect(vt.rec.save).not.toHaveBeenCalled();
    expect(pitch.stopMeter).toHaveBeenCalledTimes(1);
    has('保存录音', '删除重录');
    gone('试听 W01/a.webm');
    no('试听');
    txt('0 Hz');
    txt('00:05 (已保存)');
    await user.click(btn('试听 本次录音'));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(audio()).toHaveAttribute('src', 'blob:test-1');
    const row = screen.getByText(/本次录音/).closest('[style]') as HTMLElement;
    expect(row.style.backgroundImage).toContain('0%');
    await user.click(btn('保存录音'));
    const d = await dialog();
    dTxt(d, '保存到录音库');
    dTxt(d, '将本次录音保存到录音库 recordings/ 目录？');
    await user.click(within(d).getByRole('button', { name: '取消' }));
    expect(vt.rec.save).not.toHaveBeenCalled();
    has('保存录音');
    txt('未保存');
    await save(user);
    await waitFor(() => expect(vt.rec.save).toHaveBeenCalledTimes(1));
    const saved = vi.mocked(vt.rec.save).mock.calls[0]?.[0];
    expect(saved?.week).toBe('W01');
    expect(saved?.name).toMatch(/^基线-\d{8}-\d{6}$/);
    expect(saved?.data).toBeInstanceOf(Uint8Array);
    expect(saved?.data.byteLength).toBeGreaterThan(0);
    await findTxt('已保存到 recordings/W01/a.webm');
    txt('W01/a.webm');
    has('试听 W01/a.webm');
    gone('保存录音');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    has('开始录音');
    txt('0 Hz');
  });
  it('已有路线保存为复评并回填有效 f0；无帧/超界不覆盖，失败保持待保存', async () => {
    resetStores(stateWithPlan());
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    await recordOnly(user);
    txt('0 Hz');
    await save(user);
    await screen.findByRole('button', { name: '试听 W01/a.webm' });
    const saved = vi.mocked(vt.rec.save).mock.calls[0]?.[0];
    expect(saved?.week).toBe('W01');
    expect(saved?.name).toMatch(/^复评-\d{8}-\d{6}$/);
    txt('187 Hz');
    cleanup();
    pitch.stats = null;
    renderPage(<AssessPage />);
    await recordAndSave(user);
    txt('0 Hz');
    cleanup();
    pitch.stats = { median: 450, p10: 300, p90: 500, count: 4 };
    renderPage(<AssessPage />);
    await recordAndSave(user);
    txt('0 Hz');
    cleanup();
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    vt.rec.save = vi.fn(async () => ({
      ok: false as const,
      error: '磁盘已满',
    }));
    renderPage(<AssessPage />);
    await recordOnly(user);
    await save(user);
    await findTxt('上传失败：磁盘已满');
    has('保存录音', '试听 本次录音');
    txt('未保存');
    txt('0 Hz');
  });
  it('待保存时删除需确认：取消保留，确认丢弃且不调 rec.remove；新录音前丢弃旧片段', async () => {
    await recordOnly(user);
    await user.click(btn('删除重录'));
    const d = await dialog();
    dTxt(d, '删除本次录音');
    dTxt(d, '丢弃这段尚未保存的录音？');
    await user.click(within(d).getByRole('button', { name: '取消' }));
    txt('未保存');
    await del(user);
    expect(vt.rec.remove).not.toHaveBeenCalled();
    no(/本次录音/);
    gone('保存录音', '试听 本次录音');
    expect(audio()).not.toHaveAttribute('src');
    await recordOnly(user);
    await user.click(btn('开始录音'));
    await screen.findByRole('button', { name: '停止录音' });
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-1');
    expect(vt.rec.remove).not.toHaveBeenCalled();
    no(/本次录音/);
  });
  it('保存后测得音高，删除该录音或丢弃重录后读数回到 0 Hz、提交禁用', async () => {
    pitch.stats = { median: 187.4, p10: 150, p90: 240, count: 12 };
    await recordAndSave(user);
    txt('187 Hz');
    expect(
      screen.getByRole('button', { name: '提交并重排路线' }),
    ).toBeEnabled();
    await del(user);
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '试听 W01/a.webm' }),
      ).not.toBeInTheDocument(),
    );
    txt('0 Hz');
    expect(
      screen.getByRole('button', { name: '提交并重排路线' }),
    ).toBeDisabled();
  });
  it('已保存后删除需确认：取消保留，确认才调 rec.remove，失败时保留卡片', async () => {
    await recordAndSave(user);
    await user.click(btn('删除重录'));
    const d = await dialog();
    dTxt(d, '删除录音');
    dTxt(d, '删除录音库里的 W01/a.webm ？此操作不可恢复。');
    await user.click(within(d).getByRole('button', { name: '取消' }));
    expect(vt.rec.remove).not.toHaveBeenCalled();
    has('试听 W01/a.webm');
    await del(user);
    await waitFor(() =>
      expect(vt.rec.remove).toHaveBeenCalledWith('W01/a.webm'),
    );
    expect(
      (await screen.findAllByText('已删除，可重新录音')).length,
    ).toBeGreaterThanOrEqual(1);
    no(/本次录音/);
    gone('删除重录');
    expect(audio()).not.toHaveAttribute('src');
    cleanup();
    vt.rec.remove = vi.fn(async () => ({ ok: false, error: '被占用' }));
    renderPage(<AssessPage />);
    await recordAndSave(user);
    await del(user);
    await findTxt('删除失败：被占用');
    expect(btn('删除重录')).toBeVisible();
    expect(btn('试听 W01/a.webm')).toBeVisible();
  });
});
