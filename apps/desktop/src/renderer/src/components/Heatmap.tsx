import { G2Chart } from '@/components/charts/G2Chart';
import { buildG2Theme, HEAT, type ColorMode, type G2Palette } from '@/theme';
import type { G2Spec } from '@antv/g2';
import { theme } from 'antd';
import { useMemo, type CSSProperties, type ReactNode } from 'react';

/** 一格：date 为 null 表示非训练日（缺格） */
export interface HeatCell {
  /** 稳定身份（周序号-格位）：非训练日没有 date，靠它做 React key */
  id: string;
  date: string | null;
  done: number;
  total: number;
  ratio: number;
  today: boolean;
}

export interface HeatColumn {
  week: number;
  cells: HeatCell[];
}

/** G2 数据行：颜色与描边在构建 spec 时算好，style 回调只取字段 */
export interface HeatmapDatum {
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

function fillOf(heat: (typeof HEAT)[ColorMode], ratio: number): string {
  if (ratio >= 1) return heat.full;
  if (ratio > 0) return heat.partial;
  return heat.empty;
}

function cellLabel(cell: HeatCell): string {
  return cell.date
    ? cell.date + ' ' + cell.done + '/' + cell.total
    : '非训练日';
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
  const data: HeatmapDatum[] = columns.flatMap((col) =>
    col.cells.map((cell, row) => {
      const fill = cell.date ? fillOf(heat, cell.ratio) : heat.off;
      const stroke = !cell.date
        ? palette.colorBorderSecondary
        : cell.today
          ? heat.today
          : cell.ratio > 0
            ? fill
            : palette.colorBorderSecondary;
      return {
        weekLabel: 'W' + col.week,
        row,
        date: cell.date,
        label: cellLabel(cell),
        fill,
        stroke,
        lineWidth: cell.date && cell.today ? 2 : 1,
        lineDash: cell.date ? [] : [4, 4],
      };
    }),
  );
  return {
    type: 'view',
    theme: buildG2Theme(mode, palette),
    data,
    children: [
      {
        type: 'cell',
        animate: false,
        encode: { x: 'weekLabel', y: 'row' },
        scale: {
          x: {
            type: 'band',
            domain: columns.map((col) => 'W' + col.week),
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
        },
        axis: {
          x: {
            position: 'top',
            title: null,
            line: false,
            tick: false,
            grid: false,
          },
          y: false,
        },
        tooltip: {
          title: { field: 'label' },
          // cell mark 的默认 tooltip 会回落到 encode 的 x/y 字段，必须用函数项走自定义分支
          items: [(d: HeatmapDatum) => ({ name: '周次', value: d.weekLabel })],
        },
      },
    ],
  };
}

export default function Heatmap({
  columns,
  mode,
}: Readonly<{
  columns: HeatColumn[];
  mode: ColorMode;
}>): ReactNode {
  const { token } = theme.useToken();
  const heat = HEAT[mode];
  const spec = useMemo(
    () => buildHeatmapSpec(columns, mode, token),
    [columns, mode, token],
  );

  const cols = Math.max(1, columns.length);
  const rows = Math.max(
    1,
    columns.reduce((max, col) => Math.max(max, col.cells.length), 0),
  );
  // 顶部周标签与底部留白占高度，多留半行让 12×7 的格子仍接近方形
  const aspectRatio = cols + ' / ' + (rows + 0.55);

  const legend: { label: string; swatch: CSSProperties }[] = [
    {
      label: '未做',
      swatch: {
        background: heat.empty,
        border: '1px solid ' + token.colorBorderSecondary,
      },
    },
    {
      label: '部分',
      swatch: { background: heat.partial, border: '1px solid ' + heat.partial },
    },
    {
      label: '完成',
      swatch: { background: heat.full, border: '1px solid ' + heat.full },
    },
    {
      label: '非训练日',
      swatch: {
        background: heat.off,
        border: '1px dashed ' + token.colorBorderSecondary,
      },
    },
  ];

  return (
    <div>
      <G2Chart
        spec={spec}
        ariaLabel="12 周打卡热力图"
        style={{ aspectRatio }}
      />
      <div className="sr-only">
        {columns.map((col) => (
          <div
            key={col.week}
            role="group"
            aria-label={'第 ' + col.week + ' 周'}
          >
            <span>W{col.week}</span>
            {col.cells.map((cell) => (
              <span key={cell.id} role="img" aria-label={cellLabel(cell)} />
            ))}
          </div>
        ))}
      </div>
      <div
        className="mt-3 flex flex-wrap items-center gap-[14px]"
        style={{ fontSize: 11, color: token.colorTextTertiary }}
      >
        {legend.map((item) => (
          <div key={item.label} className="flex items-center gap-[5px]">
            <span
              className="inline-block h-[11px] w-[11px]"
              style={{
                borderRadius: 3,
                boxSizing: 'border-box',
                ...item.swatch,
              }}
            />
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
