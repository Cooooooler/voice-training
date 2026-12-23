import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import {
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingPlayer,
} from '@/pages/record/RecordingPlayer';
import { ThemeProvider } from '@/theme';
import { renderPage } from '@test/support/utils';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { RecordingItem } from '@vt/shared';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
const toastMock = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/components/ui/toast', () => ({ toast: toastMock }));
const A = 'R01/W01/a.webm';
const B = 'R01/W02/b.webm';
const SOURCES: Record<string, string> = { [A]: 'blob:a', [B]: 'blob:b' };
const RECT = DOMRect.fromRect({ x: 0, y: 0, width: 200, height: 40 });
const CARD = {
  loading: false,
  error: null,
  inUse: {},
  onAnalyze: vi.fn(),
  aiAnalyzingRel: null,
  onAiAnalyze: vi.fn(),
  onDelete: vi.fn(),
};
const item = (rel: string): RecordingItem => {
  const [round = '', week = ''] = rel.split('/');
  return { rel, round, week, size: 2048, mtime: 1 };
};
const ITEMS: RecordingItem[] = [item(A), item(B)];
function renderCard(items = ITEMS, sources: Record<string, string> = SOURCES) {
  const view = renderPage(
    <RecordingLibraryCard {...CARD} items={items} sources={sources} />,
  );
  const audio = view.container.querySelector('audio');
  if (!audio) throw new Error('缺少音频元素');
  return { ...view, audio };
}
const withDuration = (a: HTMLAudioElement, value: number): void =>
  void Object.defineProperty(a, 'duration', { configurable: true, value });
const fire = (target: EventTarget, type: string): void => {
  fireEvent(target as Element, new Event(type));
};
const setTime = (a: HTMLAudioElement, v: number, t: string): void => {
  a.currentTime = v;
  fire(a, t);
};
function mountPlayer() {
  const hook = renderHook(() => useRecordingPlayer(ITEMS, SOURCES));
  const audio = document.createElement('audio');
  hook.result.current.audioRef.current = audio;
  return { ...hook, audio };
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const row = (rel: string): HTMLElement =>
  screen.getByText(rel).closest('tr') as HTMLElement;
const card = (items: RecordingItem[], sources: Record<string, string>) => (
  <ThemeProvider>
    <RecordingLibraryCard {...CARD} items={items} sources={sources} />
  </ThemeProvider>
);
const shows = (scope: HTMLElement, value: string) =>
  expect(within(scope).getByText(value)).toBeInTheDocument();
const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole('button', { name })).toBeNull();
const pct = (el: HTMLElement): number =>
  Number.parseFloat(el.style.getPropertyValue('--vt-rec-pct'));
const noProgress = (el: HTMLElement): void => {
  expect(el.style.getPropertyValue('--vt-rec-pct')).toBe('');
  expect(el.style.cursor).toBe('');
};
const pointer = (type: string, init: MouseEventInit = {}) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });
let play: Mock<HTMLMediaElement['play']>;
let pause: Mock<HTMLMediaElement['pause']>;
beforeEach(() => {
  play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockResolvedValue(undefined);
  pause = vi
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(() => undefined);
  toastMock.error.mockClear();
});
describe('RecordingPlayer 试听', () => {
  it('available=false 的行显示无法读取且没有试听按钮', () => {
    const { audio } = renderCard([item(A), item(B)], { [A]: SOURCES[A] });
    expect(audio).not.toHaveAttribute('controls');
    expect(audio).not.toHaveAttribute('src');
    expect(audio).toHaveAttribute('preload', 'none');
    expect(audio).toHaveClass('hidden');
    expect(button('试听 ' + A)).toBeInTheDocument();
    shows(row(B), '无法读取');
    expect(
      within(row(B)).queryByRole('button', { name: /试听|暂停/ }),
    ).toBeNull();
    noProgress(row(B));
  });
  it('试听按钮外层 Tooltip：聚焦出现提示，播放中提示改为暂停', async () => {
    renderCard();
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(button('试听 ' + A));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('试听');
    click('试听 ' + A);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(button('暂停 ' + A));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('暂停');
  });
  it('点击试听、暂停恢复、换行播放、末尾重播与 URL 变更：src、play 次数与进度', () => {
    const { audio, rerender } = renderCard();
    audio.currentTime = 30;
    click('试听 ' + A);
    expect(audio).toHaveAttribute('src', SOURCES[A]);
    expect(audio.currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(1);
    expect(button('暂停 ' + A)).not.toHaveAttribute('aria-pressed');
    noButton('试听 ' + A);
    expect(screen.queryByRole('progressbar')).toBeNull();
    shows(row(A), '00:00 / --:--');
    expect(pct(row(A))).toBe(0);
    expect(row(A).style.getPropertyValue('--vt-rec-pct')).toBe('0%');
    expect(row(A)).toHaveClass('vt-rec-row-progress');
    expect(row(A)).not.toHaveClass('vt-rec-progress');
    expect(row(A).style.backgroundImage).toBe('');
    expect(row(A).style.cursor).toBe('pointer');
    noProgress(row(B));
    click('暂停 ' + A);
    expect(pause).toHaveBeenCalledTimes(1);
    noButton('暂停 ' + A);
    click('试听 ' + A);
    expect(play).toHaveBeenCalledTimes(2);
    expect(audio).toHaveAttribute('src', SOURCES[A]);
    expect(button('暂停 ' + A)).toBeInTheDocument();
    click('试听 ' + B);
    expect(audio).toHaveAttribute('src', SOURCES[B]);
    expect(play).toHaveBeenCalledTimes(3);
    shows(row(A), '00:00 / --:--');
    noProgress(row(A));
    expect(row(A)).not.toHaveClass('vt-rec-row-progress');
    expect(row(B)).toHaveClass('vt-rec-row-progress');
    expect(pct(row(B))).toBe(0);
    withDuration(audio, 12);
    fire(audio, 'durationchange');
    setTime(audio, 12, 'timeupdate');
    expect(pct(row(B))).toBe(100);
    fire(audio, 'pause');
    let timeAtPlay = -1;
    play.mockImplementation(() => {
      timeAtPlay = audio.currentTime;
      return Promise.resolve();
    });
    click('试听 ' + B);
    expect(timeAtPlay).toBe(0);
    expect(play).toHaveBeenCalledTimes(4);
    shows(row(B), '00:00 / 00:12');
    expect(pct(row(B))).toBe(0);
    rerender(card(ITEMS, { ...SOURCES, [B]: 'blob:audio/webm:new' }));
    expect(pause).toHaveBeenCalled();
    expect(audio).not.toHaveAttribute('src');
    noButton(/暂停/);
    noProgress(row(A));
    noProgress(row(B));
  });
  it('音频事件驱动时长、百分比与文案：loadedmetadata/timeupdate/ended/pause/play', () => {
    const { audio } = renderCard();
    click('试听 ' + A);
    withDuration(audio, 12);
    fire(audio, 'loadedmetadata');
    const active = row(A);
    shows(active, '00:00 / 00:12');
    expect(pct(active)).toBe(0);
    setTime(audio, 5, 'timeupdate');
    shows(active, '00:05 / 00:12');
    expect(pct(active)).toBeCloseTo((5 / 12) * 100, 1);
    withDuration(audio, 20);
    fire(audio, 'durationchange');
    shows(active, '00:05 / 00:20');
    expect(pct(active)).toBeCloseTo(25, 5);
    setTime(audio, 99, 'timeupdate');
    expect(pct(active)).toBe(100);
    fire(audio, 'ended');
    shows(row(A), '00:00 / 00:20');
    expect(pct(row(A))).toBe(0);
    withDuration(audio, Number.NaN);
    fire(audio, 'durationchange');
    shows(row(A), '00:00 / --:--');
    shows(row(B), '00:00 / --:--');
    fire(audio, 'play');
    expect(button('暂停 ' + A)).toBeInTheDocument();
    fire(audio, 'pause');
    expect(button('试听 ' + A)).toBeInTheDocument();
  });
  it('play() 失败与 error 事件：提示错误、回到试听态；无活动项时 error 不提示', async () => {
    const { audio } = renderCard();
    fire(audio, 'error');
    expect(toastMock.error).not.toHaveBeenCalled();
    play.mockRejectedValueOnce(new Error('解码失败'));
    click('试听 ' + A);
    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith('无法试听：解码失败');
    });
    noButton('暂停 ' + A);
    play.mockImplementationOnce(() => {
      throw new Error('同步失败');
    });
    click('试听 ' + A);
    expect(toastMock.error).toHaveBeenLastCalledWith('无法试听：同步失败');
    noButton('暂停 ' + A);
    click('试听 ' + A);
    fire(audio, 'error');
    expect(toastMock.error).toHaveBeenLastCalledWith('无法试听：录音无法播放');
    expect(button('试听 ' + A)).toBeInTheDocument();
    noButton('暂停 ' + A);
  });
  it('活动项从 items 移除：停播、清空 src、行进度消失', () => {
    const { audio, rerender } = renderCard();
    click('试听 ' + A);
    rerender(card([item(B)], { [B]: SOURCES[B] }));
    expect(pause).toHaveBeenCalled();
    expect(audio).not.toHaveAttribute('src');
    noButton(/暂停/);
    expect(screen.queryByText(A)).toBeNull();
    noProgress(row(B));
    expect(button('试听 ' + B)).toBeInTheDocument();
  });
  it('recordingProgressStyle：无活动 rel 返回 undefined，--vt-rec-pct 夹在 0–100%', () => {
    const idle = { rel: null, playing: false, duration: 12, currentTime: 6 };
    expect(recordingProgressStyle(idle)).toBeUndefined();
    const base = { rel: A, playing: false, duration: 0, currentTime: 3 };
    const zero = recordingProgressStyle(base);
    expect(zero?.['--vt-rec-pct']).toBe('0%');
    expect(zero?.cursor).toBe('pointer');
    expect(zero?.backgroundImage).toBeUndefined();
    expect(zero?.backgroundSize).toBeUndefined();
    expect(zero?.backgroundPosition).toBeUndefined();
    expect(zero?.backgroundRepeat).toBeUndefined();
    const at = (duration: number, currentTime: number) =>
      recordingProgressStyle({ ...base, duration, currentTime })?.[
        '--vt-rec-pct'
      ];
    expect(at(12, 5)).toBe('41.67%');
    expect(at(10, 30)).toBe('100%');
    expect(at(10, -3)).toBe('0%');
  });
  it('webm 无时长元数据：Infinity 一次性探测；有限时长与切 rel 走普通路径', () => {
    const { audio } = renderCard();
    click('试听 ' + A);
    withDuration(audio, 12);
    fire(audio, 'loadedmetadata');
    expect(audio.currentTime).toBe(0);
    shows(row(A), '00:00 / 00:12');
    withDuration(audio, 20);
    fire(audio, 'durationchange');
    expect(audio.currentTime).toBe(0);
    shows(row(A), '00:00 / 00:20');
    withDuration(audio, Infinity);
    fire(audio, 'loadedmetadata');
    expect(audio.currentTime).toBe(1e101);
    expect(button('暂停 ' + A)).toBeInTheDocument();
    // Infinity 期间不写入无效时长，保留上一次已知值
    shows(row(A), '00:00 / 00:20');
    // 探测期间重复的 Infinity 不重复拨动；有限 durationchange 复位并起算
    audio.currentTime = 0.5;
    fire(audio, 'durationchange');
    expect(audio.currentTime).toBe(0.5);
    withDuration(audio, 12);
    fire(audio, 'durationchange');
    expect(audio.currentTime).toBe(0);
    shows(row(A), '00:00 / 00:12');
    expect(pct(row(A))).toBe(0);
    // 探测只做一次：之后有限时长的事件照常更新，不再复位 currentTime
    setTime(audio, 6, 'timeupdate');
    expect(pct(row(A))).toBeCloseTo(50, 5);
    withDuration(audio, 24);
    fire(audio, 'durationchange');
    expect(audio.currentTime).toBe(6);
    shows(row(A), '00:06 / 00:24');
    expect(pct(row(A))).toBeCloseTo(25, 5);
    // 切新 rel 清空探测标记：新行有限时长不探测
    click('试听 ' + B);
    withDuration(audio, 10);
    fire(audio, 'loadedmetadata');
    expect(audio.currentTime).toBe(0);
    shows(row(B), '00:00 / 00:10');
    expect(pct(row(B))).toBe(0);
    shows(row(A), '00:00 / --:--');
    noProgress(row(A));
    expect(play).toHaveBeenCalledTimes(2);
  });
  it('hook 边界：audio 未挂载或 sources 缺该 rel 时提示无法读取', () => {
    const first = renderHook(() =>
      useRecordingPlayer([item(A)], { [A]: SOURCES[A] }),
    );
    expect(first.result.current.state).toEqual({
      rel: null,
      playing: false,
      duration: 0,
      currentTime: 0,
    });
    expect(first.result.current.audioRef.current).toBeNull();
    first.result.current.toggle(A);
    expect(toastMock.error).toHaveBeenLastCalledWith('无法读取这段录音');
    first.unmount();
    const second = renderHook(() => useRecordingPlayer([item(A)], {}));
    second.result.current.audioRef.current = document.createElement('audio');
    second.result.current.toggle(A);
    expect(toastMock.error).toHaveBeenLastCalledWith('无法读取这段录音');
    expect(toastMock.error).toHaveBeenCalledTimes(2);
    expect(play).not.toHaveBeenCalled();
  });
  it('seek(rel, ratio)：按时长比例设置时间并夹在 0–1；无效输入不改时间也不 toast', () => {
    const { result, audio } = mountPlayer();
    const seek = (rel: string, ratio: number) =>
      act(() => result.current.seek(rel, ratio));
    audio.currentTime = 3;
    seek(A, 0.5);
    expect(audio.currentTime).toBe(3);
    act(() => result.current.toggle(A));
    audio.currentTime = 4;
    for (const bad of [Number.NaN, 0]) {
      withDuration(audio, bad);
      seek(A, 0.5);
      expect(audio.currentTime).toBe(4);
    }
    withDuration(audio, 10);
    seek(B, 0.5);
    expect(audio.currentTime).toBe(4);
    seek(A, 0.5);
    expect(audio.currentTime).toBe(5);
    expect(result.current.state.currentTime).toBe(5);
    expect(result.current.state.playing).toBe(true);
    seek(A, -1);
    expect(audio.currentTime).toBe(0);
    seek(A, 2);
    expect(audio.currentTime).toBe(10);
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
    act(() => result.current.toggle(A));
    expect(pause).toHaveBeenCalledTimes(1);
    seek(A, 0.2);
    expect(audio.currentTime).toBe(2);
    expect(result.current.state.currentTime).toBe(2);
    expect(result.current.state.playing).toBe(false);
    expect(toastMock.error).not.toHaveBeenCalled();
  });
  it('RecordingSeekSlider：slider 语义与读屏文本，方向键/Home/End 按 5% 步进并夹在 0–100', () => {
    const { container, unmount } = render(<SliderHarness />);
    const audio = container.querySelector('audio');
    if (!audio) throw new Error('缺少音频元素');
    const slider = screen.getByRole('slider', { name: '调整试听进度 ' + A });
    const key = (k: string) => fireEvent.keyDown(slider, { key: k });
    const now = (value: string) =>
      expect(slider).toHaveAttribute('aria-valuenow', value);
    const press = (k: string, value: string, time?: number) => {
      expect(key(k)).toBe(k === 'a');
      now(value);
      if (time !== undefined) expect(audio.currentTime).toBe(time);
    };
    expect(slider).toHaveClass('sr-only');
    expect(slider).toHaveAttribute('tabindex', '0');
    expect(slider).toHaveAttribute('aria-valuemin', '0');
    expect(slider).toHaveAttribute('aria-valuemax', '100');
    expect(slider).toHaveAttribute('aria-valuetext', '00:00 / --:--');
    click('activate');
    withDuration(audio, 10);
    fire(audio, 'loadedmetadata');
    setTime(audio, 5, 'timeupdate');
    now('50');
    expect(slider).toHaveAttribute('aria-valuetext', '00:05 / 00:10');
    press('ArrowRight', '55', 5.5);
    press('ArrowLeft', '50');
    press('ArrowUp', '55');
    press('ArrowDown', '50');
    press('a', '50');
    press('Home', '0', 0);
    press('ArrowLeft', '0');
    press('End', '100', 10);
    press('ArrowRight', '100', 10);
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
    unmount();
  });
  it('录音库行接线：仅活动行有 slider；底边带内左键拖动 seek，带外/右键/非活动行不响应', () => {
    const { audio } = renderCard();
    expect(screen.queryByRole('slider')).toBeNull();
    click('试听 ' + A);
    const active = row(A);
    const slider = within(active).getByRole('slider', {
      name: '调整试听进度 ' + A,
    });
    expect(slider).toHaveAttribute('aria-valuenow', '0');
    expect(within(row(B)).queryByRole('slider')).toBeNull();
    expect(screen.getAllByRole('slider')).toHaveLength(1);
    withDuration(audio, 10);
    fire(audio, 'loadedmetadata');
    vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(RECT);
    const other = row(B);
    vi.spyOn(other, 'getBoundingClientRect').mockReturnValue(RECT);
    const fireAt = (el: HTMLElement, type: string, init: MouseEventInit) =>
      fireEvent(el, pointer(type, { clientY: 38, ...init }));
    expect(fireAt(active, 'pointerdown', { clientX: 100 })).toBe(false);
    expect(audio.currentTime).toBe(5);
    expect(pct(active)).toBeCloseTo(50, 5);
    expect(slider).toHaveAttribute('aria-valuetext', '00:05 / 00:10');
    fireAt(active, 'pointermove', { clientX: 150 });
    expect(audio.currentTime).toBe(7.5);
    expect(pct(active)).toBeCloseTo(75, 5);
    fireAt(active, 'pointerup', { clientX: 20 });
    fireAt(active, 'pointermove', { clientX: 20 });
    expect(audio.currentTime).toBe(7.5);
    expect(fireAt(active, 'pointerdown', { clientX: 100, clientY: 10 })).toBe(
      true,
    );
    expect(fireAt(active, 'pointerdown', { clientX: 100, button: 1 })).toBe(
      true,
    );
    expect(audio.currentTime).toBe(7.5);
    fireAt(active, 'pointerdown', { clientX: 100 });
    fireAt(active, 'pointermove', { clientX: 50 });
    fireAt(active, 'pointercancel', {});
    fireAt(active, 'pointermove', { clientX: 150 });
    expect(audio.currentTime).toBe(2.5);
    expect(fireAt(other, 'pointerdown', { clientX: 100 })).toBe(true);
    expect(audio.currentTime).toBe(2.5);
    expect(within(other).queryByRole('slider')).toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
  });
});
function SliderHarness() {
  const player = useRecordingPlayer([item(A)], { [A]: SOURCES[A] });
  return (
    <>
      <button onClick={() => player.toggle(A)}>activate</button>
      <RecordingSeekSlider rel={A} player={player} />
      <audio ref={player.audioRef} />
    </>
  );
}
