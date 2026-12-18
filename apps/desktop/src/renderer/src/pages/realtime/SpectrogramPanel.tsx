import { SPECTROGRAM_ROWS } from '@/lib/realtime-analysis';
import { Typography, theme } from 'antd';
import { useEffect, useRef, type ReactNode } from 'react';

const SPECTROGRAM_WIDTH = 900;
const SPECTROGRAM_HEIGHT = 260;

export function SpectrogramPanel({
  history,
}: Readonly<{ history: readonly (readonly number[])[] }>): ReactNode {
  const { token } = theme.useToken();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    const cols = history[0].length;
    if (cols === 0) return;
    const rowHeight = height / SPECTROGRAM_ROWS;
    const colWidth = width / cols;
    ctx.fillStyle = token.colorPrimary;
    for (let r = 0; r < history.length; r++) {
      const row = history[r];
      const y = height - (history.length - r) * rowHeight;
      for (let c = 0; c < row.length; c++) {
        const value = row[c];
        if (value <= 0.02) continue;
        ctx.globalAlpha = Math.min(1, 0.12 + value * 0.88);
        ctx.fillRect(
          c * colWidth,
          y,
          Math.ceil(colWidth),
          Math.ceil(rowHeight),
        );
      }
    }
    ctx.globalAlpha = 1;
  }, [history, token.colorPrimary]);
  return (
    <div className="flex flex-col gap-2">
      {history.length === 0 ? (
        <Typography.Text type="secondary">等待音频输入…</Typography.Text>
      ) : (
        <figure aria-label="实时声谱图" style={{ margin: 0 }}>
          <canvas
            ref={canvasRef}
            width={SPECTROGRAM_WIDTH}
            height={SPECTROGRAM_HEIGHT}
            className="w-full"
            style={{
              height: 260,
              display: 'block',
              background: token.colorFillQuaternary,
              borderRadius: token.borderRadiusLG,
            }}
          />
        </figure>
      )}
      <Typography.Text type="secondary">
        滚动显示最近约 7 秒的频谱能量（0–8 kHz）。
      </Typography.Text>
    </div>
  );
}
