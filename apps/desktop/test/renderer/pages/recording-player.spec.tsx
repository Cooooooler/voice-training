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
const noop = vi.fn();
const CARD = {
  loading: false,
  error: null,
  inUse: {},
  onAnalyze: noop,
  onDelete: noop,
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
const withDuration = (audio: HTMLAudioElement, value: number): void => {
  Object.defineProperty(audio, 'duration', { configurable: true, value });
};
const setTime = (a: HTMLAudioElement, v: number, t: string): void => {
  a.currentTime = v;
  fireEvent(a, new Event(t));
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
function pctOf(rowEl: HTMLElement): number {
  const image = rowEl.style.backgroundImage;
  expect(image).toContain('var(--destructive)');
  const stops = [...image.matchAll(/var\(--destructive\)\s+(-?[\d.]+)%/g)];
  const last = stops.at(-1);
  if (!last) throw new Error('渐变里没有百分比：' + image);
  return Number(last[1]);
}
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
    const rowB = row(B);
    shows(rowB, '无法读取');
    expect(
      within(rowB).queryByRole('button', { name: /试听|暂停/ }),
    ).toBeNull();
    expect(rowB.style.backgroundImage).toBe('');
  });
  it('点击试听：装载 src、归零 currentTime、play、切到暂停态并给行底边进度', () => {
    const { audio } = renderCard();
    audio.currentTime = 30;
    click('试听 ' + A);
    expect(audio).toHaveAttribute('src', SOURCES[A]);
    expect(audio.currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(1);
    expect(button('暂停 ' + A)).not.toHaveAttribute('aria-pressed');
    noButton('试听 ' + A);
    expect(screen.queryByRole('progressbar')).toBeNull();
    shows(row(A), '00:00 / --:--');
    expect(pctOf(row(A))).toBe(0);
    expect(row(A).style.backgroundSize).toBe('100% 3px');
    expect(row(A).style.backgroundRepeat).toBe('no-repeat');
    expect(row(B).style.backgroundImage).toBe('');
  });
  it('试听按钮外层 Tooltip：聚焦出现提示，播放中提示改为暂停；非活动行无试听文字', async () => {
    renderCard();
    const btn = button('试听 ' + A);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(within(row(B)).queryByText('试听')).toBeNull();
    fireEvent.focus(btn);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('试听');
    click('试听 ' + A);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.blur(btn);
    const pause = button('暂停 ' + A);
    expect(within(row(A)).queryByText('试听')).toBeNull();
    fireEvent.focus(pause);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('暂停');
    fireEvent.blur(pause);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('播放中再点暂停，再点恢复：再次 play 且不重置 src，进度仍留在活动行', () => {
    const { audio } = renderCard();
    click('试听 ' + A);
    click('暂停 ' + A);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(
      within(row(A)).getByRole('button', { name: '试听 ' + A }),
    ).toBeInTheDocument();
    noButton('暂停 ' + A);
    expect(pctOf(row(A))).toBe(0);
    click('试听 ' + A);
    expect(play).toHaveBeenCalledTimes(2);
    expect(audio).toHaveAttribute('src', SOURCES[A]);
    expect(button('暂停 ' + A)).toBeInTheDocument();
  });
  it('换行播放：src 换成新 URL，仅新行暂停并带进度，旧行回到试听', () => {
    const { audio } = renderCard();
    click('试听 ' + A);
    click('试听 ' + B);
    expect(audio).toHaveAttribute('src', SOURCES[B]);
    expect(play).toHaveBeenCalledTimes(2);
    expect(within(row(A)).queryByText('试听')).toBeNull();
    // 非活动行也保留时间占位（00:00 / --:--），不再隐藏
    shows(row(A), '00:00 / --:--');
    expect(row(A).style.backgroundImage).toBe('');
    shows(row(B), '00:00 / --:--');
    expect(pctOf(row(B))).toBe(0);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
  it('音频事件驱动时长、百分比与文案：loadedmetadata/timeupdate/ended/pause/play', () => {
    const { audio } = renderCard();
    click('试听 ' + A);
    withDuration(audio, 12);
    fireEvent(audio, new Event('loadedmetadata'));
    const active = row(A);
    shows(active, '00:00 / 00:12');
    expect(pctOf(active)).toBe(0);
    setTime(audio, 5, 'timeupdate');
    shows(active, '00:05 / 00:12');
    expect(pctOf(active)).toBeCloseTo((5 / 12) * 100, 5);
    withDuration(audio, 20);
    fireEvent(audio, new Event('durationchange'));
    shows(active, '00:05 / 00:20');
    expect(pctOf(active)).toBeCloseTo(25, 5);
    setTime(audio, 99, 'timeupdate');
    expect(pctOf(active)).toBe(100);
    fireEvent(audio, new Event('ended'));
    expect(button('试听 ' + A)).toBeInTheDocument();
    shows(row(A), '00:00 / 00:20');
    expect(pctOf(row(A))).toBe(0);
    withDuration(audio, Number.NaN);
    fireEvent(audio, new Event('durationchange'));
    expect(within(row(A)).getByText('00:00 / --:--')).toBeInTheDocument();
    expect(within(row(B)).getByText('00:00 / --:--')).toBeInTheDocument();
    fireEvent(audio, new Event('play'));
    expect(button('暂停 ' + A)).toBeInTheDocument();
    fireEvent(audio, new Event('pause'));
    expect(button('试听 ' + A)).toBeInTheDocument();
  });
  it('play() 失败与 error 事件：提示错误、回到试听态；无活动项时 error 不提示', async () => {
    const { audio } = renderCard();
    fireEvent(audio, new Event('error'));
    expect(toastMock.error).not.toHaveBeenCalled();
    play.mockRejectedValueOnce(new Error('解码失败'));
    click('试听 ' + A);
    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith('无法试听：解码失败');
    });
    expect(button('试听 ' + A)).toBeInTheDocument();
    noButton('暂停 ' + A);
    play.mockImplementationOnce(() => {
      throw new Error('同步失败');
    });
    click('试听 ' + A);
    expect(toastMock.error).toHaveBeenLastCalledWith('无法试听：同步失败');
    expect(button('试听 ' + A)).toBeInTheDocument();
    noButton('暂停 ' + A);
    click('试听 ' + A);
    fireEvent(audio, new Event('error'));
    expect(toastMock.error).toHaveBeenLastCalledWith('无法试听：录音无法播放');
    expect(button('试听 ' + A)).toBeInTheDocument();
    noButton('暂停 ' + A);
  });
  it('从末尾重播：先把 currentTime 归零再调用 play，进度回到 0%', () => {
    const { audio } = renderCard();
    click('试听 ' + A);
    withDuration(audio, 12);
    fireEvent(audio, new Event('durationchange'));
    setTime(audio, 12, 'timeupdate');
    expect(pctOf(row(A))).toBe(100);
    fireEvent(audio, new Event('pause'));
    let timeAtPlay = -1;
    play.mockImplementation(() => {
      timeAtPlay = audio.currentTime;
      return Promise.resolve();
    });
    click('试听 ' + A);
    expect(timeAtPlay).toBe(0);
    expect(play).toHaveBeenCalledTimes(2);
    shows(row(A), '00:00 / 00:12');
    expect(pctOf(row(A))).toBe(0);
    expect(button('暂停 ' + A)).toBeInTheDocument();
  });
  it('活动行 sources 的 URL 变更：停播、清空 src、行进度消失', () => {
    const { audio, rerender } = renderCard();
    click('试听 ' + A);
    expect(pctOf(row(A))).toBe(0);
    const next = { ...SOURCES, [A]: 'blob:audio/webm:new' };
    rerender(card([item(A), item(B)], next));
    expect(pause).toHaveBeenCalled();
    expect(audio).not.toHaveAttribute('src');
    noButton(/暂停/);
    expect(row(A).style.backgroundImage).toBe('');
    expect(row(B).style.backgroundImage).toBe('');
  });
  it('活动项从 items 移除：停播、清空 src、行进度消失', () => {
    const { audio, rerender } = renderCard();
    click('试听 ' + A);
    rerender(card([item(B)], { [B]: SOURCES[B] }));
    expect(pause).toHaveBeenCalled();
    expect(audio).not.toHaveAttribute('src');
    noButton(/暂停/);
    expect(screen.queryByText(A)).toBeNull();
    expect(row(B).style.backgroundImage).toBe('');
    expect(button('试听 ' + B)).toBeInTheDocument();
  });
  it('recordingProgressStyle：无活动 rel 返回 undefined，百分比限制在 0–100', () => {
    const idle = { rel: null, playing: false, duration: 12, currentTime: 6 };
    expect(recordingProgressStyle(idle)).toBeUndefined();
    const base = { rel: A, playing: false, duration: 0, currentTime: 3 };
    expect(recordingProgressStyle(base)?.backgroundImage).toContain(' 0%');
    const over = recordingProgressStyle({
      ...base,
      duration: 10,
      currentTime: 30,
    });
    expect(over?.backgroundImage).toContain('var(--destructive) 100%');
    expect(over?.backgroundSize).toBe('100% 3px');
    expect(over?.backgroundPosition).toBe('bottom left');
    expect(over?.backgroundRepeat).toBe('no-repeat');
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
    const detached = document.createElement('audio');
    second.result.current.audioRef.current = detached;
    second.result.current.toggle(A);
    expect(toastMock.error).toHaveBeenLastCalledWith('无法读取这段录音');
    expect(toastMock.error).toHaveBeenCalledTimes(2);
    expect(detached).not.toHaveAttribute('src');
    expect(play).not.toHaveBeenCalled();
  });
  it('seek(rel, ratio)：按时长比例设置时间并夹在 0–1，不改播放态也不调 play/pause', () => {
    const { result, audio } = mountPlayer();
    act(() => result.current.toggle(A));
    withDuration(audio, 10);
    const seek = (ratio: number) => act(() => result.current.seek(A, ratio));
    const at = (t: number) => {
      expect(audio.currentTime).toBe(t);
      expect(result.current.state.currentTime).toBe(t);
    };
    seek(0.5);
    at(5);
    expect(result.current.state.playing).toBe(true);
    seek(-1);
    at(0);
    seek(2);
    at(10);
    expect(result.current.state.playing).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
    act(() => result.current.toggle(A));
    expect(pause).toHaveBeenCalledTimes(1);
    seek(0.2);
    at(2);
    expect(result.current.state.playing).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
  });
  it('seek 无效场景：无活动 rel、rel 不匹配、duration 为 NaN/0 时都不改时间也不 toast', () => {
    const { result, audio } = mountPlayer();
    const seek = (rel: string) => act(() => result.current.seek(rel, 0.5));
    audio.currentTime = 3;
    seek(A);
    expect(audio.currentTime).toBe(3);
    expect(toastMock.error).not.toHaveBeenCalled();
    act(() => result.current.toggle(A));
    audio.currentTime = 4;
    withDuration(audio, Number.NaN);
    seek(A);
    expect(audio.currentTime).toBe(4);
    withDuration(audio, 0);
    seek(A);
    expect(audio.currentTime).toBe(4);
    withDuration(audio, 10);
    seek(B);
    expect(audio.currentTime).toBe(4);
    expect(result.current.state.rel).toBe(A);
    expect(toastMock.error).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledTimes(1);
  });
  it('RecordingSeekSlider：slider 语义与读屏文本，方向键/Home/End 按 5% 步进并夹在 0–100', () => {
    const { container } = render(<SliderHarness />);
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
    now('0');
    expect(slider).toHaveAttribute('aria-valuetext', '00:00 / --:--');
    click('activate');
    withDuration(audio, 10);
    fireEvent(audio, new Event('loadedmetadata'));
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
    fireEvent(audio, new Event('loadedmetadata'));
    vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(RECT);
    const other = row(B);
    vi.spyOn(other, 'getBoundingClientRect').mockReturnValue(RECT);
    const fire = (el: HTMLElement, type: string, init: MouseEventInit) =>
      fireEvent(el, pointer(type, { clientY: 38, ...init }));
    expect(fire(active, 'pointerdown', { clientX: 100 })).toBe(false);
    expect(audio.currentTime).toBe(5);
    expect(pctOf(active)).toBeCloseTo(50, 5);
    expect(slider).toHaveAttribute('aria-valuenow', '50');
    expect(slider).toHaveAttribute('aria-valuetext', '00:05 / 00:10');
    fire(active, 'pointermove', { clientX: 150 });
    expect(audio.currentTime).toBe(7.5);
    expect(pctOf(active)).toBeCloseTo(75, 5);
    fire(active, 'pointerup', { clientX: 20 });
    fire(active, 'pointermove', { clientX: 20 });
    expect(audio.currentTime).toBe(7.5);
    expect(fire(active, 'pointerdown', { clientX: 100, clientY: 10 })).toBe(
      true,
    );
    expect(fire(active, 'pointerdown', { clientX: 100, button: 1 })).toBe(true);
    expect(audio.currentTime).toBe(7.5);
    fire(active, 'pointerdown', { clientX: 100 });
    fire(active, 'pointermove', { clientX: 50 });
    fire(active, 'pointercancel', {});
    fire(active, 'pointermove', { clientX: 150 });
    expect(audio.currentTime).toBe(2.5);
    expect(fire(other, 'pointerdown', { clientX: 100 })).toBe(true);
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
