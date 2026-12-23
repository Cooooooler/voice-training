import { Notification } from 'electron';
import { join } from 'node:path';

/** 通知图标：源码运行（src/main）与构建产物（out/main）往上两级都是 apps/desktop */
const NOTIFY_ICON = join(__dirname, '../../resources/icon.png');

/** 同一条录音（rel）在这个窗口内重复触发时只弹一次，避免批量重试连弹 */
const DEDUPE_MS = 3000;

/** rel -> 上一次真正弹出系统通知的时间（Date.now 毫秒） */
const lastShown = new Map<string, number>();

/** 最近弹出的通知实例：持有强引用，避免 GC 在系统真正弹出前回收 */
const recent: Notification[] = [];

export function showAiDoneNotification(input: {
  rel: string;
  title: string;
  body: string;
}): void {
  if (Notification?.isSupported() !== true) {
    return;
  }
  const now = Date.now();
  for (const [rel, at] of lastShown) {
    if (now - at >= DEDUPE_MS) {
      lastShown.delete(rel);
    }
  }
  const prev = lastShown.get(input.rel);
  if (prev !== undefined && now - prev < DEDUPE_MS) return;
  lastShown.set(input.rel, now);
  const n = new Notification({
    title: input.title,
    body: input.body,
    icon: NOTIFY_ICON,
    silent: true,
  });
  recent.push(n);
  if (recent.length > 5) recent.shift();
  n.show();
}
