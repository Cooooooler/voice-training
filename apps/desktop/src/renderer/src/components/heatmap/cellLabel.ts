import type { HeatCell } from '@/components/Heatmap';

/** 单格读屏文案：日期、完成/总数与日历格语义 */
export function cellLabel(cell: HeatCell): string {
  if (!cell.date) return '未来';
  const ratio = cell.date + ' ' + cell.done + '/' + cell.total;
  switch (cell.kind) {
    case 'partial':
      return ratio + ' 部分完成';
    case 'missed':
      return ratio + ' 未完成';
    case 'empty':
      return ratio + ' 未开始';
    case 'rest':
      return cell.date + ' 休息日';
    case 'idle':
      return cell.date + ' 本轮前';
    default:
      return ratio;
  }
}
