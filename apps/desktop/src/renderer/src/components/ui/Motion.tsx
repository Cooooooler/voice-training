import {
  addTransitionType,
  startTransition,
  ViewTransition,
  type ReactNode,
} from 'react';

/** 有序导航的方向类型，与 styles.css 的 nav-forward / nav-back 配方对应 */
export type NavigationDirection = 'nav-forward' | 'nav-back';

export interface TransitionProps {
  readonly children: ReactNode;
}

/** 异步内容抵达或消失时的纵向揭示 */
export function RevealTransition({ children }: TransitionProps): ReactNode {
  return (
    <ViewTransition enter="slide-up" exit="slide-down" default="none">
      {children}
    </ViewTransition>
  );
}

/**
 * 同一区域的内容替换（如受控 Tab 面板）时整块快照交叉淡化。
 * 必须包住真正发生 DOM 变化的外层，内层再嵌 ViewTransition 会抢走 update。
 */
export function SwapTransition({ children }: TransitionProps): ReactNode {
  return (
    <ViewTransition update="fade-swap" default="none">
      {children}
    </ViewTransition>
  );
}

/** 按导航方向切换；外层必须随内容设置 key，退出与进入才会同时发生 */
export function DirectionalTransition({
  children,
}: TransitionProps): ReactNode {
  return (
    <ViewTransition
      enter={{
        'nav-forward': 'nav-forward',
        'nav-back': 'nav-back',
        default: 'none',
      }}
      exit={{
        'nav-forward': 'nav-forward',
        'nav-back': 'nav-back',
        default: 'none',
      }}
      default="none"
    >
      {children}
    </ViewTransition>
  );
}

/** 在同一个 React Transition 里标记方向并提交更新 */
export function startDirectionalTransition(
  direction: NavigationDirection,
  update: () => void,
): void {
  startTransition(() => {
    addTransitionType(direction);
    update();
  });
}
