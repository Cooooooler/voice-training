import { useRecordingPlayer } from '@/pages/record/RecordingPlayer';
import { act, render, renderHook } from '@testing-library/react';
import type { RecordingItem } from '@vt/shared';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

const A = 'R01/W01/a.webm';
const B = 'R01/W02/b.webm';
const ITEMS: RecordingItem[] = [A, B].map((rel) => ({
  rel,
  round: rel.slice(0, 3),
  week: rel.slice(4, 7),
  size: 2048,
  mtime: 1,
}));

/** 游离 Audio 替身：记录 src 与清理标记，duration 由用例直接写入 */
class FakeAudio extends EventTarget {
  duration = Number.NaN;
  currentTime = 0;
  src = '';
  removed = false;
  removeAttribute(): void {
    this.src = '';
    this.removed = true;
  }
}

const stubAudio = (): FakeAudio[] => {
  const probes: FakeAudio[] = [];
  vi.stubGlobal(
    'Audio',
    class extends FakeAudio {
      constructor() {
        super();
        probes.push(this);
      }
    },
  );
  return probes;
};

const mount = (
  items: RecordingItem[],
  sources: Record<string, string>,
): {
  result: { current: ReturnType<typeof useRecordingPlayer> };
  audio: HTMLAudioElement;
} => {
  const hook = renderHook(() => useRecordingPlayer(items, sources));
  const audio = document.createElement('audio');
  hook.result.current.audioRef.current = audio;
  return { result: hook.result, audio };
};

let play: Mock<HTMLMediaElement['play']>;
let pause: Mock<HTMLMediaElement['pause']>;

beforeEach(() => {
  play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockResolvedValue(undefined);
  // 浏览器里 pause() 会异步派发 pause 事件；测试里同步补上，让双方 state 同步
  pause = vi
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('pause'));
    });
});

describe('RecordingPlayer 离线时长预探测', () => {
  it('sources 出现即探测：Infinity 用 1e105 补算、有限时长记录后清理探测元素', () => {
    const probes = stubAudio();
    try {
      const { result } = mount(ITEMS, { [A]: 'blob:a', [B]: 'blob:b' });
      expect(probes.map((p) => p.src)).toEqual(['blob:a', 'blob:b']);
      const [probeA, probeB] = probes;
      probeA.duration = Infinity;
      fire(probeA, 'loadedmetadata');
      expect(probeA.currentTime).toBe(1e105);
      expect(result.current.durations).toEqual({});
      probeA.duration = 3;
      fire(probeA, 'durationchange');
      expect(probeA.removed).toBe(true);
      expect(probeA.src).toBe('');
      expect(result.current.durations[A]).toBe(3);
      probeB.duration = 4;
      fire(probeB, 'loadedmetadata');
      expect(probeB.removed).toBe(true);
      expect(result.current.durations[B]).toBe(4);
      expect(result.current.state.rel).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sources 变更中止在途探测；同一 src 不重复探测', () => {
    const probes = stubAudio();
    try {
      const initial = { [A]: 'blob:a' };
      const first = renderHook(
        ({ sources }) => useRecordingPlayer(ITEMS, sources),
        {
          initialProps: { sources: initial },
        },
      );
      expect(probes).toHaveLength(1);
      // 同一 src、新对象引用：不重复探测
      first.rerender({ sources: { ...initial } });
      expect(probes).toHaveLength(1);
      // 换成新 src：旧探测被清理，新探测开始
      first.rerender({ sources: { [A]: 'blob:new' } });
      expect(probes[0].removed).toBe(true);
      expect(probes[0].src).toBe('');
      expect(probes).toHaveLength(2);
      expect(probes[1].src).toBe('blob:new');
      probes[1].duration = 5;
      fire(probes[1], 'loadedmetadata');
      expect(first.result.current.durations[A]).toBe(5);
      first.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('未播放时显示预探测总时长；toggle 直接带出已知时长', () => {
    const probes = stubAudio();
    try {
      const { result } = mount(ITEMS, { [A]: 'blob:a' });
      probes[0].duration = 3;
      fire(probes[0], 'loadedmetadata');
      act(() => result.current.toggle(A));
      expect(play).toHaveBeenCalledTimes(1);
      expect(result.current.state).toMatchObject({
        rel: A,
        playing: true,
        duration: 3,
        currentTime: 0,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('RecordingPlayer 单播控制', () => {
  it('两个实例先后播放：第二个播放前暂停第一个，第一个回到非播放态', () => {
    const controllers: Record<
      string,
      ReturnType<typeof useRecordingPlayer>
    > = {};
    function Pair() {
      const p1 = useRecordingPlayer([ITEMS[0]], { [A]: 'blob:a' });
      const p2 = useRecordingPlayer([ITEMS[1]], { [B]: 'blob:b' });
      controllers.first = p1;
      controllers.second = p2;
      return (
        <>
          <audio ref={p1.audioRef} />
          <audio ref={p2.audioRef} />
        </>
      );
    }
    const view = render(<Pair />);
    const [a1, a2] = [
      view.container.querySelectorAll('audio')[0],
      view.container.querySelectorAll('audio')[1],
    ];
    act(() => controllers.first.toggle(A));
    expect(a1).toHaveAttribute('src', 'blob:a');
    act(() => controllers.second.toggle(B));
    expect(play).toHaveBeenCalledTimes(2);
    expect(controllers.first.state.playing).toBe(false);
    expect(controllers.second.state.playing).toBe(true);
    // 同一实例暂停再恢复：不再额外暂停别家
    act(() => controllers.second.toggle(B));
    expect(controllers.second.state.playing).toBe(false);
    act(() => controllers.second.toggle(B));
    expect(pause).toHaveBeenCalledTimes(2);
    expect(controllers.second.state.playing).toBe(true);
    // 第一个实例重新播放：让第二个让位
    act(() => controllers.first.toggle(A));
    expect(pause).toHaveBeenCalledTimes(3);
    expect(controllers.first.state.playing).toBe(true);
    expect(controllers.second.state.playing).toBe(false);
    // 卸载释放播放位，不抛错
    view.unmount();
    expect(a2).toBeTruthy();
  });

  it('items/sources 换新对象引用但内容不变：不重置正在进行的试听', () => {
    const initial = {
      items: ITEMS,
      sources: { [A]: 'blob:a', [B]: 'blob:b' },
    };
    const hook = renderHook(
      ({
        items,
        sources,
      }: {
        items: RecordingItem[];
        sources: Record<string, string>;
      }) => useRecordingPlayer(items, sources),
      { initialProps: initial },
    );
    const audio = document.createElement('audio');
    hook.result.current.audioRef.current = audio;
    act(() => hook.result.current.toggle(A));
    expect(hook.result.current.state).toMatchObject({ rel: A, playing: true });

    hook.rerender({ items: [...ITEMS], sources: { ...initial.sources } });
    expect(hook.result.current.state).toMatchObject({ rel: A, playing: true });
    expect(audio).toHaveAttribute('src', 'blob:a');
    expect(pause).not.toHaveBeenCalled();
    expect(play).toHaveBeenCalledTimes(1);
    hook.unmount();
  });
});

const fire = (target: EventTarget, type: string): void => {
  act(() => {
    target.dispatchEvent(new Event(type));
  });
};
