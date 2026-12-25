import { pad2 } from '@vt/core/selectors';
import { useCountDown as useAhooksCountdown } from 'ahooks';

export interface UseCountdownOptions {
  /** 这一项的时长（分钟），倒计时归零后停止 */
  minutes: number;
  /** 由父级决定谁在计时，保证同一时间只有一张卡在走 */
  active: boolean;
  /** 归零时调用一次 */
  onFinish: () => void;
}

export interface Countdown {
  /** 剩余秒数；未开始时等于总时长，归零后停在 0 */
  left: number;
  /** mm:ss */
  display: string;
  /** 归零后为 true，用来把按钮停在「完成」 */
  finished: boolean;
}

export function useCountdown({
  minutes,
  active,
  onFinish,
}: UseCountdownOptions): Countdown {
  const total = Math.max(0, Math.round(minutes * 60));
  const [countdownMs] = useAhooksCountdown({
    leftTime: active && total > 0 ? total * 1000 : undefined,
    interval: 1000,
    onEnd: onFinish,
  });
  const left =
    active && total > 0
      ? Math.min(total, Math.ceil(countdownMs / 1000))
      : total;
  const finished = active && total > 0 && countdownMs === 0;

  return {
    left,
    display: pad2(Math.floor(left / 60)) + ':' + pad2(left % 60),
    finished,
  };
}
