import type { HeatCell } from '@/components/Heatmap';

/** 单格读屏文案：有日期时为「日期 完成/总数」，缺格为非训练日 */
export function cellLabel(cell: HeatCell): string {
  return cell.date
    ? cell.date + ' ' + cell.done + '/' + cell.total
    : '非训练日';
}
