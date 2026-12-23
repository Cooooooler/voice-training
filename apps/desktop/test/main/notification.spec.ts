import { isAbsolute } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type NotifOptions = {
  title: string;
  body: string;
  icon?: string;
  silent?: boolean;
};

const h = vi.hoisted(() => ({
  constructed: [] as NotifOptions[],
  show: vi.fn(),
  supported: true,
}));

function electronStub() {
  return {
    Notification: Object.assign(
      class {
        show = h.show;
        constructor(options: NotifOptions) {
          h.constructed.push(options);
        }
      },
      { isSupported: () => h.supported },
    ),
  };
}

vi.mock('electron', electronStub);

/** 每个用例拿一份全新的 notify 模块，模块内的去重 Map 不串用例 */
async function freshNotify() {
  vi.resetModules();
  return (await import('../../src/main/notify')).showAiDoneNotification;
}

const input = (rel: string) => ({
  rel,
  title: 'AI 分析完成',
  body: `${rel} 已ai分析完成，请前往录音库查看。`,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  h.constructed.length = 0;
  h.show.mockClear();
  h.supported = true;
});

afterEach(() => {
  vi.useRealTimers();
  vi.doMock('electron', electronStub);
  vi.resetModules();
});

describe('showAiDoneNotification', () => {
  it('系统支持时构造 silent 通知并 show，标题/正文原样透传且带应用图标', async () => {
    const notify = await freshNotify();
    notify(input('R01/W01/a.webm'));
    expect(h.constructed).toEqual([
      {
        title: 'AI 分析完成',
        body: 'R01/W01/a.webm 已ai分析完成，请前往录音库查看。',
        icon: expect.stringMatching(/[\\/]resources[\\/]icon\.png$/),
        silent: true,
      },
    ]);
    const icon = h.constructed[0]?.icon ?? '';
    expect(isAbsolute(icon)).toBe(true);
    expect(icon).toMatch(/[\\/]resources[\\/]icon\.png$/);
    expect(h.show).toHaveBeenCalledTimes(1);
  });

  it('同一 rel 3s 内第二次不弹，超窗后可再弹', async () => {
    const notify = await freshNotify();
    notify(input('R01/W01/a.webm'));
    vi.advanceTimersByTime(2999);
    notify(input('R01/W01/a.webm'));
    expect(h.show).toHaveBeenCalledTimes(1);
    expect(h.constructed).toHaveLength(1);

    vi.advanceTimersByTime(1);
    notify(input('R01/W01/a.webm'));
    expect(h.show).toHaveBeenCalledTimes(2);
    expect(h.constructed).toHaveLength(2);
  });

  it('不同 rel 互不抑制，各自独立计时', async () => {
    const notify = await freshNotify();
    notify(input('R01/W01/c.webm'));
    notify(input('R01/W01/d.webm'));
    notify(input('R01/W01/c.webm'));
    expect(h.show).toHaveBeenCalledTimes(2);
    expect(h.constructed.map((o) => o.body)).toEqual([
      'R01/W01/c.webm 已ai分析完成，请前往录音库查看。',
      'R01/W01/d.webm 已ai分析完成，请前往录音库查看。',
    ]);
  });

  it('isSupported 为 false 时静默返回，不构造也不抛错', async () => {
    h.supported = false;
    const notify = await freshNotify();
    expect(() => notify(input('R01/W01/a.webm'))).not.toThrow();
    expect(h.constructed).toEqual([]);
    expect(h.show).not.toHaveBeenCalled();
  });

  it('Notification 导出缺失时静默返回，不抛错', async () => {
    vi.resetModules();
    vi.doMock('electron', () => ({ Notification: undefined }));
    const { showAiDoneNotification } = await import('../../src/main/notify');
    expect(() => showAiDoneNotification(input('R01/W01/a.webm'))).not.toThrow();
    expect(h.show).not.toHaveBeenCalled();
  });
});
