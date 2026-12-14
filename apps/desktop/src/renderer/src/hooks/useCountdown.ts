import { pad2 } from '@vt/core';
import { useEffect, useRef, useState } from 'react';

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
  const [left, setLeft] = useState(total);
  const [finished, setFinished] = useState(false);
  /** 已经应用到 state 上的 (时长, 计时中) 组合，用来判断要不要在渲染期重置 */
  const [applied, setApplied] = useState({ total, active });
  const onFinishRef = useRef(onFinish);

  useEffect(() => {
    onFinishRef.current = onFinish;
  });

  // 换了一项或这一项被重新开始：渲染期直接重置，不放进 effect（effect 里同步 setState 会多一轮渲染）
  if (applied.total !== total || applied.active !== active) {
    setApplied({ total, active });
    setLeft(total);
    setFinished(false);
  }

  useEffect(() => {
    if (!active || total <= 0) return;
    let rest = total;
    const handle = setInterval(() => {
      rest -= 1;
      if (rest > 0) {
        setLeft(rest);
        return;
      }
      clearInterval(handle);
      setLeft(0);
      setFinished(true);
      onFinishRef.current();
    }, 1000);
    return () => clearInterval(handle);
  }, [active, total]);

  return {
    left,
    display: pad2(Math.floor(left / 60)) + ':' + pad2(left % 60),
    finished,
  };
}
