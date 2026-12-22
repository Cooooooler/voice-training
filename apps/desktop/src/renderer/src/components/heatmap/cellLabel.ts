import type { HeatCell } from '@/components/Heatmap';

/** 单格读屏文案：日期、完成/总数与日历格语义（调用方只传有日期的格） */
export function cellLabel(cell: HeatCell & { date: string }): string {
  const ratio = cell.date + ' ' + cell.done + '/' + cell.total;
  switch (cell.kind) {
    case 'partial':
      return ratio + ' 部分完成';
    case 'missed':
      return ratio + ' 未完成（休息日）';
    case 'empty':
      return ratio + ' 未开始';
    case 'rest':
      return cell.date + ' 未完成（休息日）';
    case 'idle':
      return cell.date + ' 本轮前';
    default:
      return ratio;
  }
}
