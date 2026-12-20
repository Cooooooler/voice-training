import { HEAT, useTheme, type ColorMode } from '@/theme';
import type { CSSProperties, ReactNode } from 'react';

export type HeatmapLegendProps = {
  mode: ColorMode;
};

interface LegendItem {
  label: string;
  swatch: CSSProperties;
}

/** 热力图图例：只描述颜色含义，不参与交互 */
export function HeatmapLegend({
  mode,
}: Readonly<HeatmapLegendProps>): ReactNode {
  const { tokens } = useTheme();
  const heat = HEAT[mode];
  const items: LegendItem[] = [
    {
      label: '完成',
      swatch: { background: heat.full, border: '1px solid ' + heat.full },
    },
    {
      label: '部分',
      swatch: { background: heat.partial, border: '1px solid ' + heat.partial },
    },
    {
      label: '未完成',
      swatch: { background: heat.missed, border: '1px solid ' + heat.missed },
    },
    {
      label: '未开始',
      swatch: {
        background: heat.empty,
        border: '1px solid ' + tokens.colorBorderSecondary,
      },
    },
    {
      label: '休息日',
      swatch: {
        background: heat.off,
        border: '1px dashed ' + tokens.colorBorderSecondary,
      },
    },
    {
      label: '本轮前 / 未来',
      swatch: {
        background: heat.idle,
        border: '1px solid ' + tokens.colorBorderSecondary,
      },
    },
  ];

  return (
    <ul
      aria-label="图例"
      className="m-0 mt-3 flex list-none flex-wrap items-center gap-[14px] p-0"
      style={{ fontSize: 11, color: tokens.colorTextTertiary }}
    >
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-[5px]">
          <span
            aria-hidden="true"
            className="inline-block h-[11px] w-[11px]"
            style={{
              borderRadius: 3,
              boxSizing: 'border-box',
              ...item.swatch,
            }}
          />
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
