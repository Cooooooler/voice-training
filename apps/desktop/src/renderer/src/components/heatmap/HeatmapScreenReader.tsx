import type { ReactNode } from 'react';
import type { HeatColumn } from '../Heatmap';
import { cellLabel } from './cellLabel';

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
        <div key={col.week} role="group" aria-label={'第 ' + col.week + ' 周'}>
          <span>W{col.week}</span>
          {col.cells.map((cell) => (
            <span key={cell.id}>{cellLabel(cell)}</span>
          ))}
        </div>
      ))}
    </div>
  );
}
