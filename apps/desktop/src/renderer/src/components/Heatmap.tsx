import { theme } from 'antd';
import type { CSSProperties, ReactNode } from 'react';
import { HEAT, type ColorMode } from '../theme';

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

const R = 5;

function fillOf(heat: (typeof HEAT)[ColorMode], ratio: number): string {
  if (ratio >= 1) return heat.full;
  if (ratio > 0) return heat.partial;
  return heat.empty;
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

  const cellStyle = (cell: HeatCell): CSSProperties => {
    const base: CSSProperties = {
      aspectRatio: '1 / 1',
      borderRadius: R,
      boxSizing: 'border-box',
    };
    if (!cell.date) {
      return {
        ...base,
        background: heat.off,
        border: '1px dashed ' + token.colorBorderSecondary,
      };
    }
    const fill = fillOf(heat, cell.ratio);
    const style: CSSProperties = {
      ...base,
      background: fill,
      border:
        '1px solid ' + (cell.ratio > 0 ? fill : token.colorBorderSecondary),
    };
    if (cell.today) {
      style.outline = '2px solid ' + heat.today;
      style.outlineOffset = 1;
    }
    return style;
  };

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
      <div
        className="grid gap-[5px]"
        style={{
          gridTemplateColumns:
            'repeat(' + Math.max(1, columns.length) + ', minmax(0, 1fr))',
        }}
      >
        {columns.map((col) => (
          <div
            key={col.week}
            className="flex min-w-0 flex-col gap-[5px]"
            role="group"
            aria-label={'第 ' + col.week + ' 周'}
          >
            <div
              className="text-center"
              style={{
                fontSize: 10,
                lineHeight: '14px',
                color: token.colorTextTertiary,
              }}
            >
              W{col.week}
            </div>
            {col.cells.map((cell) => {
              // 格子是纯视觉元素：把日期与完成度做成可访问名称，读屏与测试都不必依赖样式类
              const label = cell.date
                ? cell.date + ' ' + cell.done + '/' + cell.total
                : '非训练日';
              return (
                <div
                  key={cell.id}
                  className="w-full"
                  style={cellStyle(cell)}
                  role="img"
                  aria-label={label}
                  title={cell.date ? label : undefined}
                />
              );
            })}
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
