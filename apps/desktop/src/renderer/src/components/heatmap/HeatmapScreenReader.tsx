import type { HeatCell, HeatColumn } from '@/components/Heatmap';
import { cellLabel } from '@/components/heatmap/cellLabel';
import type { ReactNode } from 'react';

export type HeatmapScreenReaderProps = {
  columns: HeatColumn[];
};

/** 读屏兜底列表：每周一个命名分组，逐格朗读日期与完成比例 */
export function HeatmapScreenReader({
  columns,
}: Readonly<HeatmapScreenReaderProps>): ReactNode {
  return (
    <div className="sr-only">
      {columns.map((col) => (
        <fieldset
          key={col.key}
          aria-label={col.label ? '第 ' + col.week + ' 周' : '本轮开始前'}
          className="m-0 min-w-0 border-0 p-0"
        >
          <span>{col.label}</span>
          {col.cells
            .filter((cell): cell is HeatCell & { date: string } =>
              Boolean(cell.date),
            )
            .map((cell) => (
              <span key={cell.id}>{cellLabel(cell)}</span>
            ))}
        </fieldset>
      ))}
    </div>
  );
}
