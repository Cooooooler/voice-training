import { useTheme } from '@/theme';
import type { HarmonicsSummary } from '@vt/core';
import { useId, type ReactNode } from 'react';

const QUADRANT_NAME = '发声象限参考图';

export interface HarmonicsQuadrantProps {
  readonly summary: HarmonicsSummary;
}

export function HarmonicsQuadrant({
  summary,
}: Readonly<HarmonicsQuadrantProps>): ReactNode {
  const { tokens: token } = useTheme();
  const descId = useId();
  const quadrant = summary.quadrant;
  const dot =
    quadrant && summary.tilt !== null
      ? {
          x: Math.min(0.94, Math.max(0.06, (summary.tilt + 10) / 10)),
          y: quadrant.quality === 'pressed' ? 0.16 : 0.84,
        }
      : null;
  return (
    <div className="flex flex-col gap-2">
      <span className="font-semibold text-foreground">
        {quadrant ? quadrant.label : '—'}
      </span>
      <svg
        viewBox="0 0 320 200"
        className="w-full"
        style={{ maxWidth: 420 }}
        role="img"
        aria-label={QUADRANT_NAME}
        aria-describedby={descId}
      >
        <title>{QUADRANT_NAME}</title>
        <desc id={descId}>
          {quadrant
            ? `横轴由暗到亮，纵轴由轻柔到按压；当前判定：${quadrant.label}。`
            : '横轴由暗到亮，纵轴由轻柔到按压；当前暂无象限判定。'}
        </desc>
        <rect
          x={0}
          y={0}
          width={320}
          height={200}
          rx={token.borderRadiusLG}
          fill={token.colorFillQuaternary}
        />
        <line
          x1={160}
          y1={14}
          x2={160}
          y2={186}
          stroke={token.colorBorder}
          strokeDasharray="6 6"
        />
        <line
          x1={18}
          y1={100}
          x2={302}
          y2={100}
          stroke={token.colorBorder}
          strokeDasharray="6 6"
        />
        <text
          x={160}
          y={24}
          textAnchor="middle"
          fontSize={token.fontSizeSM}
          fill={token.colorTextSecondary}
        >
          已按压
        </text>
        <text
          x={160}
          y={194}
          textAnchor="middle"
          fontSize={token.fontSizeSM}
          fill={token.colorTextSecondary}
        >
          更轻柔
        </text>
        <text
          x={26}
          y={96}
          fontSize={token.fontSizeSM}
          fill={token.colorTextSecondary}
        >
          更深色
        </text>
        <text
          x={294}
          y={96}
          textAnchor="end"
          fontSize={token.fontSizeSM}
          fill={token.colorTextSecondary}
        >
          更明亮
        </text>
        {dot ? (
          <>
            <circle
              cx={18 + dot.x * 284}
              cy={14 + dot.y * 172}
              r={14}
              fill={token.colorPrimary}
              opacity={0.18}
            />
            <circle
              cx={18 + dot.x * 284}
              cy={14 + dot.y * 172}
              r={7}
              fill={token.colorPrimary}
            />
          </>
        ) : null}
      </svg>
      <p className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
        象限为固定阈值的启发式映射（H1–H2 4 dB、倾斜 -4 dB/oct），仅作训练参考。
      </p>
    </div>
  );
}
