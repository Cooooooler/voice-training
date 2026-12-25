import { Metric } from '@/components/ui/Metric';
import { Section } from '@/components/ui/Section';
import {
  SketchLayer,
  sketchCurvePath,
  sketchEllipsePath,
  sketchLinePath,
  sketchRectPath,
  sketchScribblePath,
} from '@/components/ui/sketch';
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
import type { HarmonicsSummary, VoiceQuadrant } from '@vt/core/harmonics';
import { H1H2_PRESSED_MAX_DB } from '@vt/core/harmonics';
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
  GEOMETRY('transform'),
  COLOR('fill'),
  COLOR('stroke'),
].join(', ');
const BADGE_TRANSITION = GEOMETRY('transform');
const DOT_TRANSITION = [
  GEOMETRY('cx'),
  GEOMETRY('cy'),
  COLOR('fill'),
  COLOR('opacity'),
].join(', ');
const RING_TRANSITION = [
  GEOMETRY('d'),
  COLOR('fill'),
  COLOR('stroke'),
  COLOR('opacity'),
].join(', ');
const CURVE_TRANSITION = [GEOMETRY('d'), COLOR('stroke')].join(', ');
const FILL_TRANSITION = COLOR('fill');
const PEN_TRANSITION = [COLOR('fill'), COLOR('stroke')].join(', ');
const SKETCH_SEED = 20260105;
const DOT_GLOW_RADIUS = 40;
const DOT_RING_RADIUS = 23;
const DOT_CORE_RADIUS = 13;
const DOT_SKETCH_RADIUS = 15;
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

function formatSignedDb(value: number | null, unit = 'dB'): string {
  if (value === null) return '—';
  const sign = value > 0 ? '+' : '';
  return sign + value.toFixed(1) + ' ' + unit;
}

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
  note,
}: Readonly<{ summary: HarmonicsSummary | null; note?: string }>): ReactNode {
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
  const curve = sketchCurvePath(curvePoints, { seed: SKETCH_SEED + 60 });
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
  const quadrantSketch = sketchRectPath(
    QUAD_LEFT,
    QUAD_TOP,
    QUAD_WIDTH,
    QUAD_HEIGHT,
    token.borderRadiusLG * 2,
    { seed: SKETCH_SEED + 30 },
  );
  const barOutlines = bars.map((bar, index) =>
    sketchRectPath(bar.x, 0, BAR_WIDTH, PLOT_HEIGHT, BAR_WIDTH / 2, {
      seed: SKETCH_SEED + 300 + index,
    }),
  );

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
        {Y_TICKS.map((level, index) => {
          const y = yForLevel(level);
          return (
            <g key={level}>
              <path
                d={sketchLinePath(PLOT_LEFT - 6, y, PLOT_LEFT, y, {
                  seed: SKETCH_SEED + 10 + index,
                })}
                fill="none"
                stroke={token.colorBorder}
                strokeWidth={1.5}
                strokeLinecap="round"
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
        <path
          d={sketchLinePath(
            PLOT_LEFT - 4,
            PLOT_BOTTOM,
            PLOT_RIGHT + 4,
            PLOT_BOTTOM,
            { seed: SKETCH_SEED + 20 },
          )}
          fill="none"
          stroke={token.colorBorder}
          strokeWidth={1.5}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          data-slot="harmonic-quadrant"
          d={quadrantSketch}
          fill={palette.quadrantBg}
          stroke={palette.axis}
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          style={{ transition: FILL_TRANSITION }}
        />
        <path
          d={sketchLinePath(
            QUAD_MID_X,
            QUAD_TOP + 46,
            QUAD_MID_X,
            QUAD_TOP + QUAD_HEIGHT - 46,
            { seed: SKETCH_SEED + 31 },
          )}
          fill="none"
          stroke={palette.axis}
          strokeWidth={1.5}
          strokeDasharray="10 10"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={sketchLinePath(
            QUAD_LEFT + 16,
            QUAD_MID_Y,
            QUAD_LEFT + QUAD_WIDTH - 16,
            QUAD_MID_Y,
            { seed: SKETCH_SEED + 32 },
          )}
          fill="none"
          stroke={palette.axis}
          strokeWidth={1.5}
          strokeDasharray="10 10"
          strokeLinecap="round"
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
        {bars.map((bar, index) => (
          <g key={bar.label}>
            <path
              data-slot="harmonic-track"
              d={sketchRectPath(
                bar.x,
                PLOT_TOP,
                BAR_WIDTH,
                PLOT_HEIGHT,
                BAR_WIDTH / 2,
                { seed: SKETCH_SEED + 100 + index },
              )}
              fill={bar.color}
              fillOpacity={0.14}
              stroke={bar.color}
              strokeOpacity={0.42}
              strokeWidth={1.2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              style={{ transition: PEN_TRANSITION }}
            />
            <path
              data-slot="harmonic-track-hatch"
              d={sketchScribblePath(
                bar.x + 11,
                PLOT_TOP + 12,
                BAR_WIDTH - 22,
                PLOT_HEIGHT - 24,
                { seed: SKETCH_SEED + 200 + index },
              )}
              fill="none"
              stroke={bar.color}
              strokeOpacity={0.26}
              strokeWidth={1}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              style={{ transition: COLOR('stroke') }}
            />
            {bar.db === null ? null : (
              <path
                data-slot="harmonic-bar"
                data-harmonic={bar.label}
                d={barOutlines[index]}
                fill={bar.color}
                stroke={bar.color}
                strokeOpacity={0.9}
                strokeWidth={1.4}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                style={{
                  transform:
                    'translate(0px, ' +
                    (PLOT_BOTTOM - bar.height) +
                    'px) scale(1, ' +
                    bar.height / PLOT_HEIGHT +
                    ')',
                  transformOrigin: '0 0',
                  transformBox: 'view-box',
                  transition: BAR_TRANSITION,
                }}
              />
            )}
            <g
              data-slot="harmonic-badge"
              style={{
                transform: 'translate(0px, ' + bar.badgeY + 'px)',
                transition: BADGE_TRANSITION,
              }}
            >
              <path
                d={sketchRectPath(
                  bar.centerX - BADGE_WIDTH / 2,
                  0,
                  BADGE_WIDTH,
                  BADGE_HEIGHT,
                  BADGE_HEIGHT / 2,
                  { seed: SKETCH_SEED + 400 + index },
                )}
                fill={bar.db === null ? token.colorFillSecondary : bar.color}
                stroke={bar.db === null ? token.colorBorder : bar.color}
                strokeWidth={1.2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                style={{ transition: PEN_TRANSITION }}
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
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            style={{ transition: CURVE_TRANSITION }}
          />
        ) : null}
        {dot ? (
          <>
            <path
              data-slot="quadrant-dot-glow"
              d={sketchEllipsePath(
                dot.x,
                dot.y,
                DOT_GLOW_RADIUS,
                DOT_GLOW_RADIUS,
                { seed: SKETCH_SEED + 500 },
              )}
              fill={palette.dot}
              opacity={0.14}
              style={{ transition: RING_TRANSITION }}
            />
            <path
              data-slot="quadrant-dot-ring"
              d={sketchEllipsePath(
                dot.x,
                dot.y,
                DOT_RING_RADIUS,
                DOT_RING_RADIUS,
                { seed: SKETCH_SEED + 501 },
              )}
              fill={palette.dotRing}
              stroke={palette.dot}
              strokeOpacity={0.45}
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
              style={{ transition: RING_TRANSITION }}
            />
            <circle
              data-slot="quadrant-dot"
              cx={dot.x}
              cy={dot.y}
              r={DOT_CORE_RADIUS}
              fill={palette.dot}
              style={{ transition: DOT_TRANSITION }}
            />
            <path
              data-slot="quadrant-dot-sketch"
              d={sketchEllipsePath(
                dot.x,
                dot.y,
                DOT_SKETCH_RADIUS,
                DOT_SKETCH_RADIUS,
                { seed: SKETCH_SEED + 502 },
              )}
              fill="none"
              stroke={palette.dot}
              strokeWidth={1.4}
              vectorEffect="non-scaling-stroke"
              style={{ transition: GEOMETRY('d') }}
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
        className="vt-sketch-host vt-sketch-ink-border"
        style={{
          background: bannerBg,
          color: bannerColor,
          borderRadius: token.borderRadiusLG * 2,
          padding: token.paddingSM,
          textAlign: 'center',
          fontWeight: 600,
          transition: [COLOR('background-color'), COLOR('color')].join(', '),
        }}
      >
        <SketchLayer shape="rect" radius={token.borderRadiusLG * 2} wash />
        {bannerText}
      </div>
      <Section.Root>
        <Section.Title>摘要</Section.Title>
        <Section.Content>
          {cards.map((card) => (
            <Metric.Root
              key={card.label}
              className="vt-sketch-host vt-sketch-ink-border relative flex flex-col gap-1 bg-transparent"
            >
              <SketchLayer shape="rect" radius={8} inset={1.5} wash />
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
      <p className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
        {note ?? (
          <>
            柱图为 0–{LEVEL_SPAN_DB} 相对电平（{HARMONIC_MIN_DB} 至{' '}
            {HARMONIC_MAX_DB}{' '}
            dB）；显示最近一次检测到的浊音帧结果，保留到下一次检测更新；象限与摘要均为启发式参考，仅供训练对比，不构成医学诊断。
          </>
        )}
      </p>
    </div>
  );
}
