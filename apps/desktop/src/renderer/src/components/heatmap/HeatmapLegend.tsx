import { HEAT, type ColorMode } from '@/theme';
import { theme } from 'antd';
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
  const { token } = theme.useToken();
  const heat = HEAT[mode];
  const items: LegendItem[] = [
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
    <ul
      aria-label="图例"
      className="m-0 mt-3 flex list-none flex-wrap items-center gap-[14px] p-0"
      style={{ fontSize: 11, color: token.colorTextTertiary }}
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
