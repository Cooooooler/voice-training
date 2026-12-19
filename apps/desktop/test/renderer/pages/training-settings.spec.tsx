import { saveProfile, vtStore } from '@/lib/store';
import SettingsPage from '@/pages/SettingsPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { todayISO } from '@vt/core';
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
    expect(screen.getByText('开始日期')).toBeInTheDocument();
    const startButton = screen.getByRole('button', {
      name: /开始日期/,
    });
    expect(startButton).toHaveTextContent(vtStore.state.profile.startDate);
    expect(screen.getByText('训练日')).toBeInTheDocument();
    for (const day of [
      /^周\s*日$/,
      /^周\s*一$/,
      /^周\s*二$/,
      /^周\s*三$/,
      /^周\s*四$/,
      /^周\s*五$/,
      /^周\s*六$/,
    ]) {
      expect(screen.getByRole('button', { name: day })).toBeInTheDocument();
    }
    const minutes = screen.getByRole('spinbutton');
    expect(minutes).toHaveValue('20');
    expect(minutes).toHaveAttribute('aria-valuemin', '10');
    expect(minutes).toHaveAttribute('aria-valuemax', '40');
    expect(
      screen.getByRole('button', { name: '保存并重建未完成的日程' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '按当前分数重建全部日程' }),
    ).toBeInTheDocument();
    expect(screen.getByText('数据')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /打开 data 目录/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /打开 recordings 目录/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('外观')).toBeInTheDocument();
    expect(screen.getByText('主题偏好')).toBeInTheDocument();
    expect(screen.getByText('当前：浅色')).toBeInTheDocument();
  });

  it('保存并重建未完成日程：调用 rebuildUpcoming 并更新 profile', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    await setMinutes(user, '30');
    await user.click(
      screen.getByRole('button', { name: '保存并重建未完成的日程' }),
    );

    expect(saveProfileMock).toHaveBeenCalledTimes(1);
    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: vtStore.state.profile.startDate,
        trainingDays: [1, 2, 3, 4, 5],
        minutes: 30,
      }),
      'rebuildUpcoming',
    );
    expect(vtStore.state.profile.minutes).toBe(30);
    expect(vtStore.state.plan?.minutes).toBe(30);
    expect(typeof vtStore.state.plan?.replannedAt).toBe('number');
    expect(
      await screen.findByText('已保留历史，重排今天及以后的练习'),
    ).toBeInTheDocument();
  });

  it('没有路线时提示还没有路线且不改 plan', async () => {
    const user = userEvent.setup();
    resetStores();
    installVt();
    renderPage(<SettingsPage />);

    await setMinutes(user, '30');
    await user.click(
      screen.getByRole('button', { name: '保存并重建未完成的日程' }),
    );

    expect(
      await screen.findByText('还没有路线，先去「复评」做基线'),
    ).toBeInTheDocument();
    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ minutes: 30 }),
      'keep',
    );
    expect(vtStore.state.profile.minutes).toBe(30);
    expect(vtStore.state.plan).toBeNull();
  });

  it('按当前分数重建全部日程：确认后以 rebuildAll 重建', async () => {
    const user = userEvent.setup();
    const state = stateWithPlan();
    const oldPlan = state.plan;
    expect.assert(oldPlan, 'stateWithPlan 应包含计划');
    oldPlan.generatedAt = 1;
    oldPlan.replannedAt = 123;
    resetStores(state);
    installVt();
    renderPage(<SettingsPage />);

    await setMinutes(user, '30');
    await user.click(
      screen.getByRole('button', { name: '按当前分数重建全部日程' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getAllByText('按当前分数重建全部日程').length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getByText(/按当前分数重建全部 12 周日程/),
    ).toBeInTheDocument();
    expect(saveProfileMock).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: /重\s*建/ }));

    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ minutes: 30 }),
      'rebuildAll',
    );
    expect(vtStore.state.profile.minutes).toBe(30);
    expect(vtStore.state.plan?.minutes).toBe(30);
    expect(vtStore.state.plan?.generatedAt).toBeGreaterThan(1);
    expect(vtStore.state.plan?.replannedAt).toBeUndefined();
    expect(
      await screen.findByText('已按当前分数重建全部日程（打卡记录保留）'),
    ).toBeInTheDocument();
  });

  it('点击开始日期按钮打开日历，选中日期后更新并关闭弹层', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    const trigger = screen.getByRole('button', { name: /开始日期/ });
    expect(trigger).toHaveTextContent('2026-01-05');
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /2026年1月15日/ }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveTextContent('2026-01-15');
  });

  it('训练日按钮可切换并保存到 profile', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    await user.click(screen.getByRole('button', { name: /^周\s*一$/ }));
    await user.click(
      screen.getByRole('button', { name: '保存并重建未完成的日程' }),
    );

    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ trainingDays: [2, 3, 4, 5] }),
      'rebuildUpcoming',
    );
    expect(vtStore.state.profile.trainingDays).toEqual([2, 3, 4, 5]);
  });

  it('只剩一天时不会取消最后一天', async () => {
    const user = userEvent.setup();
    const state = stateWithPlan();
    state.profile.trainingDays = [1];
    resetStores(state);
    installVt();
    renderPage(<SettingsPage />);

    await user.click(screen.getByRole('button', { name: /^周\s*一$/ }));
    await user.click(
      screen.getByRole('button', { name: '保存并重建未完成的日程' }),
    );

    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ trainingDays: [1] }),
      'rebuildUpcoming',
    );
    expect(vtStore.state.profile.trainingDays).toEqual([1]);
  });

  it('时长低于 10 时夹到 10 保存', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    const input = await setMinutes(user, '5');
    expect(input).toHaveDisplayValue('10');
    await user.click(
      screen.getByRole('button', { name: '保存并重建未完成的日程' }),
    );

    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ minutes: 10 }),
      'rebuildUpcoming',
    );
    expect(vtStore.state.profile.minutes).toBe(10);
  });

  it('时长高于 40 时夹到 40 保存', async () => {
    const user = userEvent.setup();
    installVt();
    renderPage(<SettingsPage />);

    const input = await setMinutes(user, '99');
    expect(input).toHaveDisplayValue('40');
    await user.click(
      screen.getByRole('button', { name: '保存并重建未完成的日程' }),
    );

    expect(saveProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({ minutes: 40 }),
      'rebuildUpcoming',
    );
    expect(vtStore.state.profile.minutes).toBe(40);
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

  it('导出取消时提示已取消导出', async () => {
    const user = userEvent.setup();
    const exportJson = vi.fn(async (_text: string, _name: string) => ({
      ok: false as const,
      error: '已取消',
    }));
    installVt({ data: { exportJson } });
    renderPage(<SettingsPage />);

    await user.click(
      screen.getByRole('button', { name: /导出全部数据（JSON）/ }),
    );

    expect(await screen.findByText('已取消导出')).toBeInTheDocument();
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
    expect(within(dialog).getByText(/将删除全部训练进度/)).toBeInTheDocument();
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
});
