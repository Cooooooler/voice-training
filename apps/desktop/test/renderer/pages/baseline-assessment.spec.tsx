import { vtStore } from '@/lib/store';
import AssessPage from '@/pages/AssessPage';
import {
  installVt,
  renderPage,
  resetStores,
  stateWithPlan,
} from '@test/support/utils';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DIMS } from '@vt/core';
import type { Assessment } from '@vt/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
}));

let vt: ReturnType<typeof installVt>;

beforeEach(() => {
  localStorage.clear();
  resetStores();
  vt = installVt();
  navigate.mockReset();
});

const FIRST: Assessment = {
  at: new Date(2026, 0, 10, 9, 30).getTime(),
  date: '2026-01-10',
  weekIndex: 2,
  self: { size: 60, pitch: 70, melody: 50, artic: 55, comfort: 65 },
  f0: 180,
  goals: ['日常对话'],
  note: '基线记录',
};

const SECOND: Assessment = {
  at: new Date(2026, 1, 14, 10, 5).getTime(),
  date: '2026-02-14',
  weekIndex: 6,
  self: { size: 55, pitch: 62, melody: 58, artic: 60, comfort: 70 },
  f0: null,
  goals: ['日常对话', '工作/会议'],
  note: '',
};

describe('AssessPage', () => {
  it('首次进入默认自评 50 且 comfort 为 60，并显示基线提示', () => {
    renderPage(<AssessPage />);

    expect(
      screen.getByText(
        '第一次进来先做基线：录一段固定文本 → 填 5 个自评 → 生成 12 周路线。',
      ),
    ).toBeInTheDocument();
    DIMS.forEach((d) => {
      expect(screen.getByText(d.label)).toBeInTheDocument();
    });
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(5);
    expect(sliders.map((s) => s.getAttribute('aria-valuenow'))).toEqual([
      '50',
      '50',
      '50',
      '50',
      '60',
    ]);
  });

  it('首次提交生成 12 周计划、写入 1 条评估并提示路线已生成', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    await user.click(
      screen.getAllByRole('button', { name: '提交并重排路线' })[0],
    );

    expect(vtStore.state.plan?.weeks).toHaveLength(12);
    expect(vtStore.state.assessments).toHaveLength(1);
    expect(vtStore.state.assessments[0].self).toEqual({
      size: 50,
      pitch: 50,
      melody: 50,
      artic: 50,
      comfort: 60,
    });
    expect(
      await screen.findByText('路线已生成：12 周，共 60 个训练日'),
    ).toBeInTheDocument();
    await waitFor(() => expect(vt.state.save).toHaveBeenCalled());
  });

  it('已有 plan 时再次提交追加评估并提示已重排', async () => {
    resetStores(stateWithPlan({ assessments: [FIRST] }));
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    expect(screen.getByText(/这是第 2 次评估/)).toBeInTheDocument();
    await user.click(
      screen.getAllByRole('button', { name: '提交并重排路线' })[0],
    );

    expect(vtStore.state.assessments).toHaveLength(2);
    expect(
      await screen.findByText('已按新分数重排今天及以后的练习'),
    ).toBeInTheDocument();
  });

  it('有历史评估时 ProTable 渲染时间、周次、音高、自评与备注', () => {
    resetStores(stateWithPlan({ assessments: [FIRST, SECOND] }));
    renderPage(<AssessPage />);

    expect(screen.getByText(/这是第 3 次评估/)).toBeInTheDocument();
    expect(screen.getByText('2026-01-10 09:30')).toBeInTheDocument();
    expect(screen.getByText('第 2 周')).toBeInTheDocument();
    expect(screen.getByText('180 Hz')).toBeInTheDocument();
    expect(
      screen.getByText(
        '共鸣/音色 60 · 音高 70 · 语调旋律 50 · 咬字口型 55 · 舒适与耐力 65',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('基线记录')).toBeInTheDocument();
    expect(screen.getByText('2026-02-14 10:05')).toBeInTheDocument();
    expect(screen.getByText('第 6 周')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('点「去测」跳转录音页 /record', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    await user.click(screen.getByRole('button', { name: /去测/ }));

    expect(navigate).toHaveBeenCalledWith({ to: '/record' });
  });

  it('修改备注、音高与使用场景后提交，评估记录写入对应值', async () => {
    const user = userEvent.setup();
    renderPage(<AssessPage />);

    const note = screen.getByRole('textbox');
    await user.type(note, '今天状态不错');

    const f0 = screen.getByRole('spinbutton');
    await user.clear(f0);
    await user.type(f0, '185');

    await user.click(screen.getByRole('checkbox', { name: '工作/会议' }));

    await user.click(
      screen.getAllByRole('button', { name: '提交并重排路线' })[0],
    );

    const rec = vtStore.state.assessments[0];
    expect(rec.note).toBe('今天状态不错');
    expect(rec.f0).toBe(185);
    expect(rec.goals).toEqual(['日常对话', '工作/会议']);
    expect(rec.self).toEqual({
      size: 50,
      pitch: 50,
      melody: 50,
      artic: 50,
      comfort: 60,
    });
  });

  it('自评滑杆的轨道、填充条与滑块都由手绘层绘制', () => {
    renderPage(<AssessPage />);

    const tracks = document.querySelectorAll('[data-slot="slider-track"]');
    const ranges = document.querySelectorAll('[data-slot="slider-range"]');
    const thumbs = document.querySelectorAll('[data-slot="slider-thumb"]');
    expect(tracks).toHaveLength(5);
    expect(ranges).toHaveLength(5);
    expect(thumbs).toHaveLength(5);

    tracks.forEach((track) => {
      expect(
        track.querySelector('svg.vt-sketch-svg[aria-hidden="true"]'),
      ).not.toBeNull();
    });
    ranges.forEach((range) => {
      expect(range.classList.contains('vt-sketch-host')).toBe(true);
      expect(range.classList.contains('vt-sketch-fill-bar')).toBe(true);
      expect(range.classList.contains('bg-primary')).toBe(false);
      const svg = range.querySelector('svg.vt-sketch-svg');
      expect(svg).not.toBeNull();
      expect(svg?.querySelector('.vt-sketch-wash')).not.toBeNull();
    });
    thumbs.forEach((thumb) => {
      expect(thumb.classList.contains('vt-sketch-host')).toBe(true);
      expect(thumb.classList.contains('vt-sketch-paper')).toBe(true);
      expect(thumb.classList.contains('bg-white')).toBe(false);
      expect(thumb.classList.contains('border')).toBe(false);
      expect(thumb.classList.contains('rounded-full')).toBe(false);
      const svg = thumb.querySelector('svg.vt-sketch-svg');
      expect(svg).not.toBeNull();
      expect(svg?.querySelector('.vt-sketch-wash')).not.toBeNull();
      expect(svg?.querySelector('.vt-sketch-stroke')).not.toBeNull();
    });
  });
});
