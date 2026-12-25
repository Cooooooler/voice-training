import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { G2Chart } from '@/components/charts/G2Chart';
import { ROUGH_STYLE } from '@/components/charts/rough';
import { cellLabel } from '@/components/heatmap/cellLabel';
import { HeatmapLegend } from '@/components/heatmap/HeatmapLegend';
import { HeatmapScreenReader } from '@/components/heatmap/HeatmapScreenReader';
import {
  buildG2Theme,
  HEAT,
  useTheme,
  type ColorMode,
  type G2Palette,
} from '@/theme';
import type { G2Spec } from '@antv/g2';
import type { HeatKind } from '@vt/core/selectors';
import {
  useMemo,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from 'react';

/** 一格：date 为 null 表示非训练日（缺格） */
export interface HeatCell {
  /** 稳定身份（周序号-格位）：非训练日没有 date，靠它做 React key */
  id: string;
  date: string | null;
  done: number;
  total: number;
  ratio: number;
  today: boolean;
  /** 日历格语义；缺省时按 ratio 兼容旧映射 */
  kind?: HeatKind;
}

export interface HeatColumn {
  /** 列的唯一稳定身份（该列周一的 ISO 日期） */
  key: string;
  /** 相对本轮基线周的周号；本轮开始前为 0 或负数 */
  week: number;
  /** 轴上的周标签（W1、W2…）；本轮开始前为空串 */
  label: string;
  cells: HeatCell[];
}

/** G2 数据行：颜色与描边在构建 spec 时算好，style 回调只取字段 */
export interface HeatmapDatum {
  /** 列键（x 轴 domain），同一列的格子相同 */
  weekKey: string;
  /** 轴上的周标签（可能为空串） */
  weekLabel: string;
  row: number;
  date: string | null;
  label: string;
  fill: string;
  stroke: string;
  lineWidth: number;
  lineDash: number[];
}

const R = 5;
const TOP_LABEL_BAND = 24;
const PLOT_BOTTOM_PAD = 0;
/** 首尾周标签以列中心对齐，左右各留出半个标签宽度，窄卡片下文字也不溢出图框 */
const SIDE_LABEL_GUTTER = 12;

type HeatTokens = (typeof HEAT)[ColorMode];

/** 只对已过滤掉无日期占位格的格调用 */
type DatedCell = HeatCell & { date: string };

function fillOf(heat: HeatTokens, cell: DatedCell): string {
  if (!cell.kind) {
    if (cell.ratio >= 1) return heat.full;
    if (cell.ratio > 0) return heat.partial;
    return heat.empty;
  }
  switch (cell.kind) {
    case 'done':
      return heat.full;
    case 'partial':
      return heat.partial;
    case 'missed':
      return heat.missed;
    case 'empty':
      return heat.empty;
    case 'rest':
      // 无任务的休息日与未完成合并为同一语义（见 HeatmapLegend）
      return heat.missed;
    case 'idle':
      return heat.idle;
  }
}

function isSolidFill(cell: DatedCell): boolean {
  if (cell.kind) {
    return (
      cell.kind === 'done' ||
      cell.kind === 'partial' ||
      cell.kind === 'missed' ||
      cell.kind === 'rest'
    );
  }
  return cell.ratio > 0;
}

export function buildHeatmapSpec(
  columns: HeatColumn[],
  mode: ColorMode,
  palette: G2Palette,
): G2Spec {
  const heat = HEAT[mode];
  const rowCount = columns.reduce(
    (max, col) => Math.max(max, col.cells.length),
    0,
  );
  // 无日期的格（未来的周尾空位）不生成 datum；row 保留原索引，空位留白
  const data: HeatmapDatum[] = columns.flatMap((col) =>
    col.cells.flatMap((cell, row) => {
      if (!cell.date) return [];
      const dated: DatedCell = { ...cell, date: cell.date };
      const fill = fillOf(heat, dated);
      let stroke = palette.colorBorderSecondary;
      if (dated.today) {
        stroke = heat.today;
      } else if (isSolidFill(dated)) {
        stroke = fill;
      }
      return [
        {
          weekKey: col.key,
          weekLabel: col.label,
          row,
          date: dated.date,
          label: cellLabel(dated),
          fill,
          stroke,
          lineWidth: dated.today ? 2 : 1,
          lineDash: [],
        },
      ];
    }),
  );
  return {
    type: 'view',
    theme: buildG2Theme(mode, palette),
    // G2 默认 margin 16 + 顶部轴标签的 auto padding 会吃掉高度，两侧 auto padding 也无谓留白；
    // 固定顶部标签带并只留首尾标签的半宽，格子矩阵才能铺满卡片宽度且文字不越界。
    margin: 0,
    paddingTop: TOP_LABEL_BAND,
    paddingRight: SIDE_LABEL_GUTTER,
    paddingBottom: 0,
    paddingLeft: SIDE_LABEL_GUTTER,
    data,
    children: [
      {
        type: 'cell',
        animate: false,
        encode: { x: 'weekKey', y: 'row' },
        scale: {
          x: {
            type: 'band',
            domain: columns.map((col) => col.key),
            padding: 0,
          },
          y: {
            type: 'band',
            domain: Array.from({ length: rowCount }, (_, row) => row),
            padding: 0,
          },
        },
        style: {
          fill: (d: HeatmapDatum) => d.fill,
          stroke: (d: HeatmapDatum) => d.stroke,
          lineWidth: (d: HeatmapDatum) => d.lineWidth,
          lineDash: (d: HeatmapDatum) => d.lineDash,
          radius: R,
          inset: 2.5,
          ...ROUGH_STYLE,
        },
        tooltip: false,
        axis: {
          x: {
            position: 'top',
            title: null,
            line: false,
            tick: false,
            grid: false,
            // 本轮开始前（label 为空）的列不显示周标签
            labelFormatter: (key: string) =>
              columns.find((col) => col.key === key)?.label ?? '',
          },
          y: false,
        },
      },
    ],
  };
}

export interface HeatmapProps {
  columns: HeatColumn[];
  mode: ColorMode;
}

export default function Heatmap({
  columns,
  mode,
}: Readonly<HeatmapProps>): ReactNode {
  const { tokens } = useTheme();
  const { spec, datumByDate } = useMemo(() => {
    const nextSpec = buildHeatmapSpec(columns, mode, tokens);
    const data = (nextSpec as unknown as { data: HeatmapDatum[] }).data;
    const byDate = new Map<string, HeatmapDatum>();
    for (const datum of data) {
      // 与 Array.find 一致：同一天出现多次时命中第一条
      if (datum.date !== null && !byDate.has(datum.date)) {
        byDate.set(datum.date, datum);
      }
    }
    return { spec: nextSpec, datumByDate: byDate };
  }, [columns, mode, tokens]);

  const cols = Math.max(1, columns.length);
  const rows = Math.max(
    1,
    columns.reduce((max, col) => Math.max(max, col.cells.length), 0),
  );
  // G2 的 margin/padding 已改为 0 与固定 TOP_LABEL_BAND：预留 1.5 行高度吸收标签带，
  // 其余高度按行数等比分配，53×7 的格子在不同卡片宽度下都接近方形
  const aspectRatio = cols + ' / ' + (rows + 1.5);

  // 自绘手绘 tooltip：按指针位置反查最近的、有日期的格子（与 G2 的 padding 几何一致）
  const [hover, setHover] = useState<{
    x: number;
    y: number;
    datum: HeatmapDatum;
  } | null>(null);
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const plotLeft = SIDE_LABEL_GUTTER;
    const plotRight = rect.width - SIDE_LABEL_GUTTER;
    const plotTop = TOP_LABEL_BAND;
    const plotBottom = rect.height - PLOT_BOTTOM_PAD;
    if (x < plotLeft || x > plotRight || y < plotTop || y > plotBottom) {
      setHover(null);
      return;
    }
    const colWidth = (plotRight - plotLeft) / columns.length;
    const rowHeight = (plotBottom - plotTop) / rows;
    const colIndex = Math.min(
      columns.length - 1,
      Math.max(0, Math.floor((x - plotLeft) / colWidth)),
    );
    const rowIndex = Math.min(
      rows - 1,
      Math.max(0, Math.floor((y - plotTop) / rowHeight)),
    );
    const date = columns[colIndex]?.cells[rowIndex]?.date;
    const datum =
      date === null || date === undefined ? undefined : datumByDate.get(date);
    if (!datum) {
      setHover(null);
      return;
    }
    setHover({ x, y, datum });
  };
  const hideTooltip = (): void => setHover(null);

  return (
    <div>
      <div
        className="relative"
        onPointerMove={onPointerMove}
        onPointerLeave={hideTooltip}
        onPointerCancel={hideTooltip}
        onMouseLeave={hideTooltip}
      >
        <G2Chart
          spec={spec}
          ariaLabel="最近一年打卡热力图"
          style={{ aspectRatio }}
        />
        {hover ? (
          <ChartTooltip
            x={hover.x}
            y={hover.y}
            title={hover.datum.label}
            rows={[{ label: '周次', value: hover.datum.weekLabel }]}
          />
        ) : null}
      </div>
      <HeatmapScreenReader columns={columns} />
      <HeatmapLegend mode={mode} />
    </div>
  );
}
