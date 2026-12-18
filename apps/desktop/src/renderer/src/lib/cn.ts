import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * 合并条件类名，并用 tailwind-merge 解析 Tailwind 工具类冲突（后传入者胜出）。
 * 所有对外暴露 className 的组件都统一走它，调用方才能稳定覆盖默认布局类。
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
