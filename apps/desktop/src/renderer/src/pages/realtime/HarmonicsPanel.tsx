import { formatSignedDb } from '@/components/harmonics/spec';
import { Metric } from '@/components/ui/Metric';
import { Section } from '@/components/ui/Section';
import {
  HARMONIC_MAX_DB,
  HARMONIC_MIN_DB,
  harmonicPercent,
  harmonicQuadrantRatio,
} from '@/lib/realtime-analysis';
import {
  FONT_MONO,
  HARMONICS_PALETTE,
  catColor,
  transitionOf,
  useTheme,
} from '@/theme';
import {
  H1H2_PRESSED_MAX_DB,
  type HarmonicsSummary,
  type VoiceQuadrant,
} from '@vt/core';
import type { ReactNode } from 'react';

const HARMONIC_LABELS = ['H1', 'H2', 'H3', 'H4', 'H5'] as const;
const HARMONIC_CATS = ['size', 'pitch', 'carry', 'relax', 'artic'] as const;
const Y_TICKS = [20, 40, 60, 80] as const;

const CHART_WIDTH = 960;
const CHART_HEIGHT = 390;
const PLOT_TOP = 64;
const PLOT_BOTTOM = 330;
const PLOT_LEFT = 58;
const PLOT_RIGHT = 520;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const LEVEL_SPAN_DB = HARMONIC_MAX_DB - HARMONIC_MIN_DB;
const BAR_SLOT = (PLOT_RIGHT - PLOT_LEFT) / HARMONIC_LABELS.length;
const BAR_WIDTH = 50;
const BADGE_WIDTH = 62;
const BADGE_HEIGHT = 32;

const QUAD_LEFT = 560;
const QUAD_TOP = 16;
const QUAD_WIDTH = 376;
const QUAD_HEIGHT = 330;
const QUAD_MID_X = QUAD_LEFT + QUAD_WIDTH / 2;
const QUAD_MID_Y = QUAD_TOP + QUAD_HEIGHT / 2;
const QUAD_INSET = 44;
// 几何位移走 move 级、颜色/透明度走 state 级，缓动都来自统一 token（theme/motion.ts）
const GEOMETRY = (property: string): string => transitionOf(property, 'move');
const COLOR = (property: string): string => transitionOf(property, 'state');
const BAR_TRANSITION = [
  GEOMETRY('y'),
  GEOMETRY('height'),
  GEOMETRY('rx'),
  COLOR('fill'),
].join(', ');
const BADGE_TRANSITION = GEOMETRY('transform');
const DOT_TRANSITION = [
  GEOMETRY('cx'),
  GEOMETRY('cy'),
  COLOR('fill'),
  COLOR('opacity'),
].join(', ');
const RING_TRANSITION = [GEOMETRY('cx'), GEOMETRY('cy'), COLOR('fill')].join(
  ', ',
);
const CURVE_TRANSITION = [GEOMETRY('d'), COLOR('stroke')].join(', ');
const FILL_TRANSITION = COLOR('fill');
const QUAD_LABELS = [
  { x: QUAD_MID_X, y: QUAD_TOP + 30, text: '已按压', anchor: 'middle' },
  {
    x: QUAD_MID_X,
    y: QUAD_TOP + QUAD_HEIGHT - 16,
    text: '更轻柔',
    anchor: 'middle',
  },
  { x: QUAD_LEFT + 20, y: QUAD_MID_Y - 12, text: '更深色', anchor: 'start' },
  {
    x: QUAD_LEFT + QUAD_WIDTH - 20,
    y: QUAD_MID_Y - 12,
    text: '更明亮',
    anchor: 'end',
  },
] as const;

const VALUE_PLACEHOLDER = '—';

interface SvgPoint {
  readonly x: number;
  readonly y: number;
}

interface HarmonicBar {
  readonly label: string;
  readonly db: number | null;
  readonly color: string;
  readonly centerX: number;
  readonly x: number;
  readonly top: number;
  readonly height: number;
  readonly badgeY: number;
}

interface InsightCard {
  readonly label: string;
  readonly heading: string;
  readonly values: readonly string[];
  readonly hint: string;
}

function yForDb(db: number): number {
  return PLOT_BOTTOM - (harmonicPercent(db) / 100) * PLOT_HEIGHT;
}

function yForLevel(level: number): number {
  return PLOT_BOTTOM - (level / LEVEL_SPAN_DB) * PLOT_HEIGHT;
}

function levelForDb(db: number): number {
  return Math.round(db - HARMONIC_MIN_DB);
}

function barCenter(index: number): number {
  return PLOT_LEFT + (index + 0.5) * BAR_SLOT;
}

function smoothPath(points: readonly SvgPoint[]): string {
  if (points.length < 2) return '';
  const first = points[0];
  const last = points.at(-1);
  if (!last) return '';
  let d = 'M ' + first.x.toFixed(1) + ' ' + first.y.toFixed(1);
  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i];
    const next = points[i + 1];
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    d +=
      ' Q ' +
      current.x.toFixed(1) +
      ' ' +
      current.y.toFixed(1) +
      ' ' +
      midX.toFixed(1) +
      ' ' +
      midY.toFixed(1);
  }
  d += ' L ' + last.x.toFixed(1) + ' ' + last.y.toFixed(1);
  return d;
}

function h1h2Heading(h1h2: number | null): string {
  if (h1h2 === null) return '等待 H1–H2 读数';
  return h1h2 >= H1H2_PRESSED_MAX_DB
    ? 'H1-H2 表示更带气音的发声模式'
    : 'H1-H2 表示更紧绷的发声模式';
}

function brightnessHeading(quadrant: VoiceQuadrant | null): string {
  if (quadrant === null) return '等待谐波平衡读数';
  return quadrant.brightness === 'bright'
    ? '高频谐波较丰富，听感更明亮'
    : '高次谐波衰减较快，听感更深沉';
}

function tiltHeading(tilt: number | null): string {
  if (tilt === null) return '等待频谱倾斜读数';
  const magnitude = Math.abs(tilt);
  if (magnitude < 4) return 'H1-H5 频段较为平缓';
  if (magnitude < 10) return 'H1-H5 频段中度倾斜';
  return 'H1-H5 频段明显倾斜';
}

function insightCards(summary: HarmonicsSummary | null): InsightCard[] {
  const h1h2 = summary?.h1h2 ?? null;
  const h1h5 = summary?.h1h5 ?? null;
  const tilt = summary?.tilt ?? null;
  const balance = summary?.balance ?? null;
  return [
    {
      label: '气声 / 压声',
      heading: h1h2Heading(h1h2),
      values: ['H1-H2: ' + formatSignedDb(h1h2)],
      hint: 'H1 和 H2 之间的区别通常与气声有关，间隙越大通常气声越重；间隙越小则声音越紧绷。',
    },
    {
      label: '更暗 / 更亮',
      heading: brightnessHeading(summary?.quadrant ?? null),
      values: [
        'H1-H5: ' + formatSignedDb(h1h5),
        '低频/高频平衡 ' + formatSignedDb(balance),
      ],
      hint: '这取决于 H1 到 H5 的衰减速率以及低频谐波与高频谐波之间的平衡。衰减速率越快，听感通常越暗沉；而高频谐波越强，听感通常越明亮。',
    },
    {
      label: '频谱倾斜',
      heading: tiltHeading(tilt),
      values: ['H1-H5: ' + formatSignedDb(tilt, 'dB/oct')],
      hint: '频谱倾斜度是指 H1 至 H5 频段的整体斜率。负斜率越陡，高次谐波衰减越快，听起来往往更柔和或更暗沉；斜率越平缓，高次谐波的保留程度就越强。',
    },
  ];
}

function bannerLabel(quadrant: VoiceQuadrant | null): string {
  if (quadrant === null) return '等待稳定发声…';
  const quality = quadrant.quality === 'soft' ? '更轻柔' : '更紧致';
  const brightness = quadrant.brightness === 'bright' ? '更明亮' : '更深色';
  return quality + '、' + brightness;
}

export function HarmonicsPanel({
  summary,
}: Readonly<{ summary: HarmonicsSummary | null }>): ReactNode {
  const { resolvedTheme: mode, tokens: token } = useTheme();
  const palette = HARMONICS_PALETTE[mode];
  const values = summary?.harmonicsDb ?? [];
  const quadrant = summary?.quadrant ?? null;
  const ratio = harmonicQuadrantRatio(
    quadrant,
    summary?.tilt ?? null,
    summary?.balance ?? null,
  );
  const bars: HarmonicBar[] = HARMONIC_LABELS.map((label, index) => {
    const db = values[index] ?? null;
    const top = db === null ? PLOT_TOP : yForDb(db);
    const height = db === null ? 0 : Math.max(10, PLOT_BOTTOM - top);
    return {
      label,
      db,
      color: catColor(HARMONIC_CATS[index], mode),
      centerX: barCenter(index),
      x: barCenter(index) - BAR_WIDTH / 2,
      top,
      height,
      badgeY: top - BADGE_HEIGHT - 8,
    };
  });
  const dot =
    ratio === null
      ? null
      : {
          x: QUAD_LEFT + QUAD_INSET + ratio.x * (QUAD_WIDTH - QUAD_INSET * 2),
          y: QUAD_TOP + QUAD_INSET + ratio.y * (QUAD_HEIGHT - QUAD_INSET * 2),
        };
  const curvePoints: SvgPoint[] = bars
    .filter((bar) => bar.db !== null)
    .map((bar) => ({ x: bar.centerX, y: bar.top }));
  if (dot) curvePoints.push(dot);
  const curve = smoothPath(curvePoints);
  const bannerText = bannerLabel(quadrant);
  let bannerBg: string = token.colorFillSecondary;
  if (quadrant) {
    bannerBg =
      quadrant.quality === 'soft' ? palette.bannerSoft : palette.bannerPressed;
  }
  const bannerColor = quadrant ? palette.bannerText : token.colorTextSecondary;
  const cards = insightCards(summary);
  const measured = bars.flatMap((bar) =>
    bar.db === null ? [] : [bar.label + ' ' + bar.db.toFixed(1) + ' dB'],
  );
  const voiceNote = quadrant ? '发声参考：' + quadrant.label + '。' : '';
  const desc =
    measured.length > 0
      ? '当前谐波电平：' + measured.join('，') + '。' + voiceNote
      : '等待音频输入。';
  const viewBox = '0 0 ' + CHART_WIDTH + ' ' + CHART_HEIGHT;

  return (
    <div className="flex flex-col gap-4">
      <svg
        viewBox={viewBox}
        role="img"
        aria-label="实时谐波与发声象限图"
        className="w-full"
        style={{ height: 'auto', display: 'block' }}
      >
        <desc>{desc}</desc>
        {Y_TICKS.map((level) => {
          const y = yForLevel(level);
          return (
            <g key={level}>
              <line
                x1={PLOT_LEFT - 5}
                x2={PLOT_LEFT}
                y1={y}
                y2={y}
                stroke={token.colorBorder}
                vectorEffect="non-scaling-stroke"
              />
              <text
                data-slot="harmonics-tick"
                x={PLOT_LEFT - 10}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fill={token.colorTextSecondary}
                fontFamily={FONT_MONO}
                fontSize={token.fontSizeSM}
              >
                {level}
              </text>
            </g>
          );
        })}
        <line
          x1={PLOT_LEFT - 4}
          x2={PLOT_RIGHT + 4}
          y1={PLOT_BOTTOM}
          y2={PLOT_BOTTOM}
          stroke={token.colorBorder}
          vectorEffect="non-scaling-stroke"
        />
        <rect
          data-slot="harmonic-quadrant"
          x={QUAD_LEFT}
          y={QUAD_TOP}
          width={QUAD_WIDTH}
          height={QUAD_HEIGHT}
          rx={token.borderRadiusLG * 2}
          fill={palette.quadrantBg}
        />
        <line
          x1={QUAD_MID_X}
          x2={QUAD_MID_X}
          y1={QUAD_TOP + 46}
          y2={QUAD_TOP + QUAD_HEIGHT - 46}
          stroke={palette.axis}
          strokeWidth={1.5}
          strokeDasharray="10 10"
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1={QUAD_LEFT + 16}
          x2={QUAD_LEFT + QUAD_WIDTH - 16}
          y1={QUAD_MID_Y}
          y2={QUAD_MID_Y}
          stroke={palette.axis}
          strokeWidth={1.5}
          strokeDasharray="10 10"
          vectorEffect="non-scaling-stroke"
        />
        {QUAD_LABELS.map((label) => (
          <text
            key={label.text}
            x={label.x}
            y={label.y}
            textAnchor={label.anchor}
            fill={token.colorTextSecondary}
            fontSize={token.fontSizeSM}
          >
            {label.text}
          </text>
        ))}
        {bars.map((bar) => (
          <g key={bar.label}>
            <rect
              data-slot="harmonic-track"
              x={bar.x}
              y={PLOT_TOP}
              width={BAR_WIDTH}
              height={PLOT_HEIGHT}
              rx={BAR_WIDTH / 2}
              fill={bar.color}
              fillOpacity={0.22}
              style={{ transition: FILL_TRANSITION }}
            />
            {bar.db === null ? null : (
              <rect
                data-slot="harmonic-bar"
                data-harmonic={bar.label}
                x={bar.x}
                y={PLOT_BOTTOM - bar.height}
                width={BAR_WIDTH}
                height={bar.height}
                rx={Math.min(BAR_WIDTH / 2, bar.height / 2)}
                fill={bar.color}
                style={{ transition: BAR_TRANSITION }}
              />
            )}
            <g
              data-slot="harmonic-badge"
              style={{
                transform: 'translate(0px, ' + bar.badgeY + 'px)',
                transition: BADGE_TRANSITION,
              }}
            >
              <rect
                x={bar.centerX - BADGE_WIDTH / 2}
                y={0}
                width={BADGE_WIDTH}
                height={BADGE_HEIGHT}
                rx={BADGE_HEIGHT / 2}
                fill={bar.db === null ? token.colorFillSecondary : bar.color}
                style={{ transition: FILL_TRANSITION }}
              />
              <text
                data-slot="harmonic-value"
                x={bar.centerX}
                y={BADGE_HEIGHT / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fill={
                  bar.db === null ? token.colorTextSecondary : palette.badgeText
                }
                fontFamily={FONT_MONO}
                fontSize={token.fontSizeSM}
                fontWeight={600}
              >
                {bar.db === null ? VALUE_PLACEHOLDER : levelForDb(bar.db)}
              </text>
            </g>
            <text
              x={bar.centerX}
              y={PLOT_BOTTOM + 26}
              textAnchor="middle"
              fill={token.colorText}
              fontFamily={FONT_MONO}
              fontSize={token.fontSize}
              fontWeight={600}
            >
              {bar.label}
            </text>
          </g>
        ))}
        {curve ? (
          <path
            data-slot="harmonics-curve"
            d={curve}
            fill="none"
            stroke={palette.curve}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            style={{ transition: CURVE_TRANSITION }}
          />
        ) : null}
        {dot ? (
          <>
            <circle
              cx={dot.x}
              cy={dot.y}
              r={38}
              fill={palette.dot}
              opacity={0.16}
              style={{ transition: DOT_TRANSITION }}
            />
            <circle
              cx={dot.x}
              cy={dot.y}
              r={22}
              fill={palette.dotRing}
              style={{ transition: RING_TRANSITION }}
            />
            <circle
              data-slot="quadrant-dot"
              cx={dot.x}
              cy={dot.y}
              r={14}
              fill={palette.dot}
              style={{ transition: DOT_TRANSITION }}
            />
          </>
        ) : (
          <text
            data-slot="quadrant-empty"
            x={QUAD_MID_X}
            y={QUAD_MID_Y + 44}
            textAnchor="middle"
            fill={token.colorTextSecondary}
            fontSize={token.fontSize}
          >
            {VALUE_PLACEHOLDER}
          </text>
        )}
      </svg>
      <div
        data-slot="harmonics-banner"
        style={{
          background: bannerBg,
          color: bannerColor,
          borderRadius: token.borderRadiusLG,
          padding: token.paddingSM,
          textAlign: 'center',
          fontWeight: 600,
          transition: [COLOR('background-color'), COLOR('color')].join(', '),
        }}
      >
        {bannerText}
      </div>
      <Section.Root>
        <Section.Title>摘要</Section.Title>
        <Section.Content>
          {cards.map((card) => (
            <Metric.Root key={card.label} className="flex flex-col gap-1">
              <Metric.Label>{card.label}</Metric.Label>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span
                  className="font-semibold text-foreground"
                  style={{ fontSize: token.fontSizeLG }}
                >
                  {card.heading}
                </span>
                <div className="flex flex-col items-end gap-1">
                  {card.values.map((value) => (
                    <span
                      key={value}
                      className="vt-num font-semibold text-foreground"
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: token.fontSize,
                      }}
                    >
                      {value}
                    </span>
                  ))}
                </div>
              </div>
              <Metric.Hint>{card.hint}</Metric.Hint>
            </Metric.Root>
          ))}
        </Section.Content>
      </Section.Root>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        柱图为 0–{LEVEL_SPAN_DB} 相对电平（{HARMONIC_MIN_DB} 至{' '}
        {HARMONIC_MAX_DB}{' '}
        dB）；显示最近一次检测到的浊音帧结果，保留到下一次检测更新；象限与摘要均为启发式参考，仅供训练对比，不构成医学诊断。
      </p>
    </div>
  );
}
