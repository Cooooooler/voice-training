/** 今日页「去查看」→ 录音页的一次性定位交接：不依赖路由 search 是否被保留 */
let pending: string | null = null;

export function setPendingRecordFocus(rel: string): void {
  pending = rel;
}

/** 读取但不消费：StrictMode 会重复调用状态初始化器，消费型读取会丢值 */
export function peekPendingRecordFocus(): string | null {
  return pending;
}

export function clearPendingRecordFocus(): void {
  pending = null;
}
