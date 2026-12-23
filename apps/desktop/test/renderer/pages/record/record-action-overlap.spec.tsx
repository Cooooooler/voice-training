import { RecordingLibraryCard } from '@/pages/record/RecordingLibraryCard';
import { renderPage } from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RecordingItem } from '@vt/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const A = 'R01/W01/a.webm';
const B = 'R01/W02/b.webm';
const ITEMS: RecordingItem[] = [
  { rel: A, round: 'R01', week: 'W01', size: 2048, mtime: 1 },
  { rel: B, round: 'R01', week: 'W02', size: 2048, mtime: 2 },
];
const SOURCES: Record<string, string> = { [A]: 'blob:a', [B]: 'blob:b' };
const RECT = DOMRect.fromRect({ x: 0, y: 0, width: 200, height: 40 });

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
    () => undefined,
  );
});

function renderCard() {
  const view = renderPage(
    <RecordingLibraryCard
      items={ITEMS}
      sources={SOURCES}
      loading={false}
      error={null}
      inUse={{}}
      onAnalyze={vi.fn()}
      aiAnalyzingRel={null}
      onAiAnalyze={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
  const audio = view.container.querySelector('audio') as HTMLAudioElement;
  return { ...view, audio };
}

function rowOf(rel: string): HTMLElement {
  const tr = screen.getByText(rel).closest('tr');
  if (!tr) throw new Error('未找到录音行');
  return tr;
}

function pointer(type: string, init: MouseEventInit = {}): Event {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    ...init,
  });
}

describe('录音行进度拖拽与行内控件', () => {
  it('活动行（进度条出现）时点击三个点打开菜单，不会被底边拖拽 seek 拦截或改动进度', async () => {
    const user = userEvent.setup();
    const { audio } = renderCard();
    await user.click(screen.getByRole('button', { name: '试听 ' + A }));
    Object.defineProperty(audio, 'duration', {
      configurable: true,
      value: 10,
    });
    fireEvent(audio, new Event('loadedmetadata'));

    const active = rowOf(A);
    vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(RECT);

    const trigger = within(active).getByRole('button', {
      name: '更多操作 ' + A,
    });
    // 落在底边 12px 拖拽带内：若被行 seek 拦截，pointerdown 会被 preventDefault 且改 currentTime
    const down = pointer('pointerdown', { clientX: 100, clientY: 38 });
    fireEvent(trigger, down);
    expect(audio.currentTime).toBe(0);
    fireEvent(trigger, pointer('pointerup', { clientX: 100, clientY: 38 }));
    fireEvent.click(trigger);
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });

  it('活动行的试听按钮同样不受行拖拽影响；点普通单元格底边仍可拖动进度', async () => {
    const user = userEvent.setup();
    const { audio } = renderCard();
    await user.click(screen.getByRole('button', { name: '试听 ' + A }));
    Object.defineProperty(audio, 'duration', {
      configurable: true,
      value: 10,
    });
    fireEvent(audio, new Event('loadedmetadata'));
    const active = rowOf(A);
    vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(RECT);

    const pauseBtn = screen.getByRole('button', { name: '暂停 ' + A });
    const btnDown = pointer('pointerdown', { clientX: 100, clientY: 38 });
    fireEvent(pauseBtn, btnDown);
    expect(audio.currentTime).toBe(0);

    fireEvent(active, pointer('pointerdown', { clientX: 100, clientY: 38 }));
    expect(audio.currentTime).toBeCloseTo(5, 5);
    await waitFor(() =>
      expect(
        screen.getByRole('slider', { name: '调整试听进度 ' + A }),
      ).toHaveAttribute('aria-valuetext', '00:05 / 00:10'),
    );
  });

  it('活动行进度条出现后，菜单里的操作项仍可正常点选', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderPage(
      <RecordingLibraryCard
        items={ITEMS}
        sources={SOURCES}
        loading={false}
        error={null}
        inUse={{}}
        onAnalyze={vi.fn()}
        aiAnalyzingRel={null}
        onAiAnalyze={vi.fn()}
        onDelete={onDelete}
      />,
    );
    await user.click(screen.getByRole('button', { name: '试听 ' + A }));
    const active = rowOf(A);
    vi.spyOn(active, 'getBoundingClientRect').mockReturnValue(RECT);

    await user.click(
      within(active).getByRole('button', { name: '更多操作 ' + A }),
    );
    const menu = await screen.findByRole('menu');
    await user.click(within(menu).getByRole('menuitem', { name: /删除/ }));
    expect(onDelete).toHaveBeenCalledWith(A);
  });
});
