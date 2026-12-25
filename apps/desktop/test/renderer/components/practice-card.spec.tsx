import ExerciseCard, {
  ExerciseReadonlyCard,
  UNCHECKED_HINT,
  type ExerciseCardProps,
} from '@/components/ExerciseCard';
import { renderPage } from '@test/support/utils';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Exercise } from '@vt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const EX: Exercise = {
  id: 'T-1',
  cat: 'relax',
  lvl: 1,
  min: 3,
  title: '颈肩释放',
  why: '紧张会压回胸腔位。',
  steps: ['先吸气', '再呼气'],
  check: '肩膀不绷紧',
  caution: '出现疼痛立即停止',
};

const NO_CAUTION: Exercise = {
  id: 'T-2',
  cat: 'pitch',
  lvl: 1,
  min: 2,
  title: '音高滑音',
  why: '抬高习惯音高。',
  steps: ['第一步滑音', '第二步滑音'],
  check: '音高平滑',
};

function renderCard(overrides: Partial<ExerciseCardProps> = {}) {
  const props: ExerciseCardProps = {
    ex: EX,
    minutes: 5,
    done: false,
    timing: false,
    onDoneChange: vi.fn(),
    onTimerToggle: vi.fn(),
    onTimerFinish: vi.fn(),
    ...overrides,
  };
  return { props, ...renderPage(<ExerciseCard {...props} />) };
}

describe('ExerciseCard', () => {
  it('renders title, why, minutes, category name and idle timer button', async () => {
    const user = userEvent.setup();
    const onTimerToggle = vi.fn();
    const { container } = renderCard({ minutes: 7, onTimerToggle });

    expect(screen.getByText('颈肩释放')).toBeInTheDocument();
    expect(screen.getByText('紧张会压回胸腔位。')).toBeInTheDocument();
    expect(screen.getByText('7′')).toBeInTheDocument();
    expect(screen.getByText('放松与热身')).toBeInTheDocument();
    const box = screen.getByRole('checkbox', { name: '完成：颈肩释放' });
    expect(box).not.toBeChecked();
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription(UNCHECKED_HINT);
    expect(container.querySelector('[data-state]')).toHaveAttribute(
      'data-state',
      'idle',
    );

    const timer = screen.getByRole('button', { name: /计\s*时/ });
    expect(timer).toHaveAttribute('aria-pressed', 'false');
    await user.click(timer);
    expect(onTimerToggle).toHaveBeenCalledTimes(1);
  });

  it('未勾选项复选框禁用并带说明，点击不会发起打勾', async () => {
    const user = userEvent.setup();
    const onDoneChange = vi.fn();
    renderCard({ onDoneChange });
    const box = screen.getByRole('checkbox', { name: '完成：颈肩释放' });
    expect(box).toBeDisabled();
    expect(screen.getByText(UNCHECKED_HINT)).toBeInTheDocument();
    await user.click(box);
    expect(onDoneChange).not.toHaveBeenCalled();
  });

  it('calls onDoneChange(false) when unchecking a done card', async () => {
    const user = userEvent.setup();
    const onDoneChange = vi.fn();
    const { container } = renderCard({ done: true, onDoneChange });
    const box = screen.getByRole('checkbox');
    expect(box).toBeChecked();
    expect(box).toBeEnabled();
    expect(container.querySelector('[data-state]')).toHaveAttribute(
      'data-state',
      'done',
    );
    await user.click(box);
    expect(onDoneChange).toHaveBeenCalledWith(false);
  });

  it('已完成项按钮显示「去查看」且可点击，点击调用 onViewRecording 而不触发计时', async () => {
    const user = userEvent.setup();
    const onTimerToggle = vi.fn();
    const onViewRecording = vi.fn();
    renderCard({ done: true, onTimerToggle, onViewRecording });
    const view = screen.getByRole('button', { name: '去查看' });
    expect(view).toBeEnabled();
    expect(view).toHaveAttribute('aria-pressed', 'false');
    await user.click(view);
    expect(onViewRecording).toHaveBeenCalledTimes(1);
    expect(onTimerToggle).not.toHaveBeenCalled();
  });

  it('已完成但保存中的按钮仍显示「保存中…」且禁用', async () => {
    renderCard({ done: true, saving: true, timing: true });
    const saving = screen.getByRole('button', { name: '保存中…' });
    expect(saving).toBeDisabled();
    expect(screen.queryByRole('button', { name: '去查看' })).toBeNull();
  });

  it('其它项占用时本卡计时按钮禁用并说明，复选框也不可操作', async () => {
    const user = userEvent.setup();
    const onTimerToggle = vi.fn();
    const onDoneChange = vi.fn();
    renderCard({ busy: true, onTimerToggle, onDoneChange });
    const timer = screen.getByRole('button', { name: '计时' });
    expect(timer).toBeDisabled();
    expect(timer).toHaveAttribute('title', '另一项正在计时');
    await user.click(timer);
    expect(onTimerToggle).not.toHaveBeenCalled();
    const box = screen.getByRole('checkbox');
    expect(box).toBeDisabled();
    await user.click(box);
    expect(onDoneChange).not.toHaveBeenCalled();
  });

  it('保存中卡片 data-state=saving，按钮显示「保存中…」且禁用', async () => {
    const user = userEvent.setup();
    const onTimerToggle = vi.fn();
    const { container } = renderCard({
      timing: true,
      saving: true,
      onTimerToggle,
    });
    expect(container.querySelector('[data-state]')).toHaveAttribute(
      'data-state',
      'saving',
    );
    const timer = screen.getByRole('button', { name: '保存中…' });
    expect(timer).toBeDisabled();
    await user.click(timer);
    expect(onTimerToggle).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });

  describe('countdown', () => {
    beforeEach(() => {
      // ahooks useCountDown 按 Date.now() 计算剩余时间：只假 interval 不推进会停在 01:00
      vi.useFakeTimers({
        toFake: ['setInterval', 'clearInterval', 'Date'],
      });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('shows countdown and calls onTimerFinish once when it reaches zero', () => {
      const onTimerFinish = vi.fn();
      const { container } = renderCard({
        minutes: 1,
        timing: true,
        onTimerFinish,
      });

      const running = screen.getByRole('button', { name: '01:00' });
      expect(running).toHaveAttribute('aria-pressed', 'true');
      expect(running).toBeEnabled();
      expect(container.querySelector('[data-state]')).toHaveAttribute(
        'data-state',
        'timing',
      );
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByRole('button', { name: '00:59' })).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(59000);
      });
      expect(screen.getByRole('button', { name: '00:00' })).toBeInTheDocument();
      expect(onTimerFinish).toHaveBeenCalledTimes(1);

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(onTimerFinish).toHaveBeenCalledTimes(1);
    });

    it('stays idle when not timing and never calls onTimerFinish', () => {
      const onTimerFinish = vi.fn();
      renderCard({ minutes: 1, timing: false, onTimerFinish });

      expect(
        screen.getByRole('button', { name: /计\s*时/ }),
      ).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(120000);
      });
      expect(onTimerFinish).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: /计\s*时/ }),
      ).toBeInTheDocument();
    });
  });

  it('expands Collapse to reveal steps, checkpoint and caution alert', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByText('做法（2 步）'));

    expect(await screen.findByText('先吸气')).toBeInTheDocument();
    expect(screen.getByText('再呼气')).toBeInTheDocument();
    expect(screen.getByText('检查点：肩膀不绷紧')).toBeInTheDocument();
    expect(screen.getByText('注意：出现疼痛立即停止')).toBeInTheDocument();
  });

  it('hides the caution alert when exercise has no caution', async () => {
    const user = userEvent.setup();
    renderCard({ ex: NO_CAUTION });
    expect(screen.getByText('音高与音域')).toBeInTheDocument();
    expect(screen.getByText('音高滑音')).toBeInTheDocument();

    await user.click(screen.getByText('做法（2 步）'));
    expect(await screen.findByText('第一步滑音')).toBeInTheDocument();
    expect(screen.getByText('检查点：音高平滑')).toBeInTheDocument();
    expect(screen.queryByText(/^注意：/)).not.toBeInTheDocument();
  });
});

describe('ExerciseReadonlyCard', () => {
  it('shows the same card content with a disabled, checked checkbox and no timer', async () => {
    const user = userEvent.setup();
    const { container } = renderPage(
      <ExerciseReadonlyCard ex={EX} minutes={5} done />,
    );

    expect(screen.getByText('颈肩释放')).toBeInTheDocument();
    expect(screen.getByText('紧张会压回胸腔位。')).toBeInTheDocument();
    expect(screen.getByText('5′')).toBeInTheDocument();
    expect(screen.getByText('放松与热身')).toBeInTheDocument();
    expect(container.querySelector('[data-state]')).toHaveAttribute(
      'data-state',
      'done',
    );
    const box = screen.getByRole('checkbox', { name: '完成：颈肩释放' });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    await user.click(box);
    expect(box).toBeChecked();
    expect(screen.queryByRole('button', { name: /计\s*时/ })).toBeNull();

    await user.click(screen.getByText('做法（2 步）'));
    expect(await screen.findByText('先吸气')).toBeInTheDocument();
    expect(screen.getByText('检查点：肩膀不绷紧')).toBeInTheDocument();
    expect(screen.getByText('注意：出现疼痛立即停止')).toBeInTheDocument();
  });

  it('keeps an unchecked history card unchecked and idle', () => {
    const { container } = renderPage(
      <ExerciseReadonlyCard ex={EX} minutes={3} done={false} />,
    );

    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(container.querySelector('[data-state]')).toHaveAttribute(
      'data-state',
      'idle',
    );
  });
});
