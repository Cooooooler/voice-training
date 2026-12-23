import { saveProfile, vtStore } from '@/lib/store';
import SettingsPage from '@/pages/SettingsPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { allDays, completeDay, todayISO } from '@vt/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/store')>();
  return {
    ...actual,
    saveProfile: vi.fn(actual.saveProfile),
  };
});

const saveProfileMock = vi.mocked(saveProfile);
const RESET = '初始化所有数据';
const CONFIRM = '清空并重新开始';
const OK_TOAST = '已初始化所有数据，可以重新开始基线了';
const FAIL_TOAST = '初始化失败：磁盘被占用';

async function setMinutes(
  user: ReturnType<typeof userEvent.setup>,
  value: string,
): Promise<HTMLInputElement> {
  const input = screen.getByRole<HTMLInputElement>('spinbutton');
  await user.click(input);
  input.setSelectionRange(0, input.value.length);
  await user.keyboard(value);
  await user.tab();
  return input;
}

async function openReset(error?: string, prep?: () => void) {
  prep?.();
  const user = userEvent.setup();
  const resetAll = vi.fn(async () =>
    error ? { ok: false as const, error } : { ok: true as const },
  );
  const vt = installVt({ data: { resetAll } });
  renderPage(<SettingsPage />);
  await user.click(screen.getByRole('button', { name: RESET }));
  return { user, resetAll, vt, dialog: await screen.findByRole('dialog') };
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = '';
  saveProfileMock.mockClear();
  resetStores(stateWithPlan());
});

describe('SettingsPage', () => {
  it('渲染训练设置、数据与外观卡片', () => {
    installVt();
    renderPage(<SettingsPage />);

    expect(screen.getByText('设置')).toBeInTheDocument();
    expect(screen.getByText('训练设置')).toBeInTheDocument();
    // 开始日期已取消：做基线的那一天就是本轮开始日期
    expect(screen.queryByText('开始日期')).not.toBeInTheDocument();
    expect(screen.getByText('每周休息几天（1-6）')).toBeInTheDocument();
    expect(screen.queryByText('训练日')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^周\s*[一二三四五六日]$/ }),
    ).toBeNull();
    const restGroup = screen.getByRole('radiogroup', { name: '每周休息几天' });
    expect(within(restGroup).getAllByRole('radio')).toHaveLength(6);
    expect(
      within(restGroup).getByRole('radio', { name: '2 天' }),
    ).toHaveAttribute('data-state', 'on');
    expect(
      screen.getByText(/连续练习满 6 天会强制休息一天/),
    ).toBeInTheDocument();
    const minutes = screen.getByRole('spinbutton');
    expect(minutes).toHaveValue('20');
    expect(minutes).toHaveAttribute('aria-valuemin', '10');
    expect(minutes).toHaveAttribute('aria-valuemax', '40');
    expect(
      screen.queryByRole('button', { name: /重建全部/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/设置保存后下周一（2026年1月12日 周一）起生效/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存训练设置' })).toBeDisabled();
    expect(screen.queryByText(/12 周/)).not.toBeInTheDocument();
    for (const t of ['数据', '外观', '主题偏好', '当前：浅色'])
      expect(screen.getByText(t)).toBeInTheDocument();
  });

  it('保存训练设置：只传 { restDays, minutes }，有路线时下周一起生效', async () => {
    const user = userEvent.setup();
    const state = stateWithPlan();
    const oldGeneratedAt = state.plan?.generatedAt;
    resetStores(state);
    installVt();
    renderPage(<SettingsPage />);

    await setMinutes(user, '30');
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));

    expect(saveProfileMock).toHaveBeenCalledTimes(1);
    expect(saveProfileMock).toHaveBeenCalledWith({ restDays: 2, minutes: 30 });
    expect(saveProfileMock.mock.calls[0]?.[0]).not.toHaveProperty('startDate');
    expect(vtStore.state.profile.startDate).toBe('2026-01-05');
    expect(vtStore.state.profile.minutes).toBe(20);
    expect(vtStore.state.profile.pendingMinutes).toBe(30);
    expect(vtStore.state.profile.pendingRestDays).toBe(2);
    expect(vtStore.state.profile.pendingFrom).toBe('2026-01-12');
    expect(vtStore.state.plan?.minutes).toBe(20);
    expect(vtStore.state.plan?.generatedAt).toBe(oldGeneratedAt);
    expect(
      await screen.findByText(
        '已保存，将于 2026年1月12日 周一 生效（下周一开始）',
      ),
    ).toBeInTheDocument();
  });

  it('没有路线时立即生效，提示做基线后生效且不建 plan', async () => {
    const user = userEvent.setup();
    resetStores();
    installVt();
    renderPage(<SettingsPage />);

    await setMinutes(user, '30');
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));

    expect(await screen.findByText('已保存，做基线后生效')).toBeInTheDocument();
    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ minutes: 30 }),
    );
    expect(saveProfileMock.mock.calls[0]).toHaveLength(1);
    expect(vtStore.state.profile.minutes).toBe(30);
    expect(vtStore.state.profile.pendingFrom).toBeUndefined();
    expect(vtStore.state.plan).toBeNull();
  });

  it('改时长在生效日前不改 plan：当前待完成日与已锁定训练日原样保留', async () => {
    const user = userEvent.setup();
    const state = stateWithPlan();
    expect.assert(state.plan, 'stateWithPlan 应包含计划');
    const plan = completeDay(
      state.plan,
      { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
      todayISO(),
    );
    const lockedItems = structuredClone(allDays(plan)[0]?.items ?? []);
    const pending = allDays(plan)[1];
    expect.assert(pending && !pending.locked, '应存在当前待完成日');
    resetStores(state);
    installVt();
    renderPage(<SettingsPage />);

    await setMinutes(user, '30');
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(saveProfileMock).toHaveBeenCalledTimes(1);
    expect(vtStore.state.profile.pendingMinutes).toBe(30);
    expect(vtStore.state.plan?.minutes).toBe(20);
    expect(allDays(vtStore.state.plan)[0]?.items).toEqual(lockedItems);
    expect(allDays(vtStore.state.plan)[1]?.items).toEqual(pending.items);
    expect(allDays(vtStore.state.plan)[1]?.dayIndex).toBe(pending.dayIndex);
  });

  it('保存训练设置不改写 profile.startDate：只传每周休息天数与时长', async () => {
    const user = userEvent.setup();
    const state = stateWithPlan();
    state.profile.startDate = '2025-12-01';
    resetStores(state);
    installVt();
    renderPage(<SettingsPage />);

    await user.click(screen.getByRole('radio', { name: '4 天' }));
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));

    expect(saveProfileMock).toHaveBeenCalledTimes(1);
    expect(saveProfileMock).toHaveBeenCalledWith({ restDays: 4, minutes: 20 });
    expect(saveProfileMock.mock.calls[0]?.[0]).not.toHaveProperty('startDate');
    expect(vtStore.state.profile.startDate).toBe('2025-12-01');
  });

  it('休息天数选择 4..6 天时显示训练间隔警告，但仍可保存', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    expect(
      screen.queryByText(/训练间隔偏长，效果可能打折扣/),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '5 天' }));
    expect(
      screen.getByText('每周休息超过 3 天，训练间隔偏长，效果可能打折扣。'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));

    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ restDays: 5 }),
    );
    expect(vtStore.state.profile.pendingRestDays).toBe(5);
    expect(vtStore.state.profile.restDays).toBe(2);
  });

  it('休息天数可选 1..6，点已选中的项不会清空为 0', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    const group = screen.getByRole('radiogroup', { name: '每周休息几天' });
    const labels = within(group)
      .getAllByRole('radio')
      .map((b) => b.textContent);
    expect(labels).toEqual(['1', '2', '3', '4', '5', '6']);
    await user.click(screen.getByRole('radio', { name: '6 天' }));
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));

    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ restDays: 6 }),
    );
    expect(vtStore.state.profile.pendingRestDays).toBe(6);
  });

  it('已保存待生效设置时展示当前生效值与下周一起的待生效值', () => {
    const state = stateWithPlan();
    state.profile.restDays = 2;
    state.profile.minutes = 20;
    state.profile.pendingRestDays = 4;
    state.profile.pendingMinutes = 30;
    state.profile.pendingFrom = '2026-01-12';
    resetStores(state);
    installVt();
    renderPage(<SettingsPage />);

    expect(
      screen.getByText('当前：每周休息 2 天 · 每次 20 分钟'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/将于 2026年1月12日 周一 起改为 休息 4 天 · 30 分钟/),
    ).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: '每周休息几天' });
    expect(within(group).getByRole('radio', { name: '4 天' })).toHaveAttribute(
      'data-state',
      'on',
    );
    expect(screen.getByRole('spinbutton')).toHaveValue('30');
  });

  it('时长越界时夹到 10..40 再保存', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    const low = await setMinutes(user, '5');
    expect(low).toHaveDisplayValue('10');
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));
    expect(saveProfileMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ minutes: 10 }),
    );
    expect(vtStore.state.profile.pendingMinutes).toBe(10);

    const high = await setMinutes(user, '99');
    expect(high).toHaveDisplayValue('40');
    await user.click(screen.getByRole('button', { name: '保存训练设置' }));
    expect(saveProfileMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ minutes: 40 }),
    );
    expect(vtStore.state.profile.pendingMinutes).toBe(40);
  });

  it('导出全部数据成功：传入当前状态 JSON 并提示路径', async () => {
    const user = userEvent.setup();
    const exportJson = vi.fn(async (_text: string, _name: string) => ({
      ok: true as const,
      path: '/data/export.json',
    }));
    installVt({ data: { exportJson } });
    renderPage(<SettingsPage />);

    await user.click(
      screen.getByRole('button', { name: /导出全部数据（JSON）/ }),
    );
    await waitFor(() => expect(exportJson).toHaveBeenCalledTimes(1));

    const call = exportJson.mock.calls[0];
    expect.assert(call, 'exportJson 未被调用');
    expect(JSON.parse(call[0])).toEqual(vtStore.state);
    expect(call[1]).toBe('voice-training-' + todayISO() + '.json');
    expect(
      await screen.findByText('已导出到 /data/export.json'),
    ).toBeInTheDocument();
  });

  it('导出失败时显示错误', async () => {
    const user = userEvent.setup();
    const exportJson = vi.fn(async (_text: string, _name: string) => ({
      ok: false as const,
      error: '磁盘已满',
    }));
    installVt({ data: { exportJson } });
    renderPage(<SettingsPage />);

    await user.click(
      screen.getByRole('button', { name: /导出全部数据（JSON）/ }),
    );

    expect(await screen.findByText('导出失败：磁盘已满')).toBeInTheDocument();
  });

  it('打开 data 与 recordings 目录成功显示路径', async () => {
    const user = userEvent.setup();
    const openData = vi.fn(async () => ({
      ok: true as const,
      dir: '/data-dir',
    }));
    const openRec = vi.fn(async () => ({
      ok: true as const,
      dir: '/rec-dir',
    }));
    installVt({ data: { openFolder: openData }, rec: { openFolder: openRec } });
    renderPage(<SettingsPage />);

    await user.click(screen.getByRole('button', { name: /打开 data 目录/ }));
    expect(openData).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('已打开 /data-dir')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /打开 recordings 目录/ }),
    );
    expect(openRec).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('已打开 /rec-dir')).toBeInTheDocument();
  });

  it('打开 data 与 recordings 目录失败显示错误', async () => {
    const user = userEvent.setup();
    const openData = vi.fn(async () => ({
      ok: false as const,
      error: 'data 不可用',
    }));
    const openRec = vi.fn(async () => ({
      ok: false as const,
      error: '录音目录不可用',
    }));
    installVt({ data: { openFolder: openData }, rec: { openFolder: openRec } });
    renderPage(<SettingsPage />);

    await user.click(screen.getByRole('button', { name: /打开 data 目录/ }));
    expect(
      await screen.findByText('打开失败：data 不可用'),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /打开 recordings 目录/ }),
    );
    expect(
      await screen.findByText('打开失败：录音目录不可用'),
    ).toBeInTheDocument();
  });

  it('主题切换写入 localStorage 并更新当前主题文案', async () => {
    const user = userEvent.setup();
    localStorage.setItem('vt.theme', 'dark');
    installVt();
    renderPage(<SettingsPage />);

    expect(screen.getByText('当前：深色')).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('dark');

    await user.click(screen.getByText('浅色'));
    await waitFor(() => expect(localStorage.getItem('vt.theme')).toBe('light'));
    expect(await screen.findByText('当前：浅色')).toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('dark');

    await user.click(screen.getByText('深色'));
    await waitFor(() => expect(localStorage.getItem('vt.theme')).toBe('dark'));
    expect(await screen.findByText('当前：深色')).toBeInTheDocument();

    await user.click(screen.getByText('跟随系统'));
    await waitFor(() =>
      expect(localStorage.getItem('vt.theme')).toBe('system'),
    );
    expect(await screen.findByText('当前：浅色')).toBeInTheDocument();
  });

  it('初始化所有数据：弹确认框，取消不调用 resetAll 且保留 plan', async () => {
    const { user, resetAll, dialog } = await openReset();
    expect(within(dialog).getByText(RESET)).toBeInTheDocument();
    expect(
      within(dialog).getByText(/以及录音页里的所有录音，且无法恢复/),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(resetAll).not.toHaveBeenCalled();
    expect(vtStore.state.plan).not.toBeNull();
  });
  it('初始化所有数据：确认后调用 resetAll，状态回默认并落盘提示', async () => {
    const { user, resetAll, vt, dialog } = await openReset(undefined, () => {
      const state = stateWithPlan();
      state.checkins[String(1)] = { done: ['w1d1-1'], note: '旧' };
      resetStores(state);
    });
    await user.click(within(dialog).getByRole('button', { name: CONFIRM }));
    expect(resetAll).toHaveBeenCalledTimes(1);
    expect(vtStore.state.plan).toBeNull();
    expect(vtStore.state.checkins).toEqual({});
    expect(vtStore.state.assessments).toEqual([]);
    expect(vtStore.state.profile.minutes).toBe(20);
    expect(await screen.findByText(OK_TOAST)).toBeInTheDocument();
    expect(vt.state.save).toHaveBeenCalledWith(
      expect.objectContaining({ plan: null }),
    );
  });
  it('初始化所有数据：失败时提示错误并保留 plan', async () => {
    const { user, dialog } = await openReset('磁盘被占用');
    await user.click(within(dialog).getByRole('button', { name: CONFIRM }));
    expect(await screen.findByText(FAIL_TOAST)).toBeInTheDocument();
    expect(vtStore.state.plan).not.toBeNull();
  });

  it('没有改动并进「保存训练设置」的 tooltip；改回原值仍置灰，改了才可保存', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    const saveBtn = () => screen.getByRole('button', { name: '保存训练设置' });
    expect(saveBtn()).toBeDisabled();
    // 不再有常驻的「没有改动」文本，只有悬停禁用按钮时才出现提示
    expect(screen.queryByText('没有改动')).toBeNull();
    await user.hover(saveBtn());
    expect(await screen.findByRole('tooltip')).toHaveTextContent('没有改动');
    fireEvent.blur(saveBtn().parentElement as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());

    await user.click(screen.getByRole('radio', { name: '3 天' }));
    expect(saveBtn()).toBeEnabled();
    await user.click(screen.getByRole('radio', { name: '2 天' }));
    expect(saveBtn()).toBeDisabled();
    await user.click(saveBtn());

    await setMinutes(user, '25');
    expect(saveBtn()).toBeEnabled();
    await user.click(saveBtn());
    expect(saveProfileMock).toHaveBeenCalledWith({ restDays: 2, minutes: 25 });
  });
});
