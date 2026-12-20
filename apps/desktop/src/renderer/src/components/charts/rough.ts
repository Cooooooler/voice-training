import { Plugin } from '@antv/g-plugin-rough-svg-renderer';
import { Renderer } from '@antv/g-svg';
import type { Chart } from '@antv/g2';

/**
 * 全项目图表统一的手绘笔触参数：颜色仍由各 spec 从 HEAT / palette / catColor 取，
 * 这里只管 rough.js 的笔触形态；固定 seed 让实时图 70ms 重绘时不逐帧抖动。
 */
export const ROUGH_STYLE = {
  roughness: 1.7,
  bowing: 2,
  fillStyle: 'hachure',
  hachureGap: 3.5,
  fillWeight: 1.6,
  hachureAngle: -41,
  curveFitting: 0.9,
  disableMultiStroke: false,
  seed: 20260105,
} as const;

/**
 * 坐标轴（轴线 / 网格线 / 刻度）统一的手绘笔触：比数据标记略收一点，
 * 但保留双笔与弧度，让轴线与网格线不再是直尺线，同时不抢过数据本身。
 * G2 的轴组件只转发 primitive style（getPrimitiveAttributes 会丢掉 roughness 等），
 * 所以这套参数不能走 theme/spec 的 grid* 字段，只能由 enableRoughStyles 写到轴节点上。
 */
export const ROUGH_AXIS_STYLE = {
  roughness: 1.6,
  bowing: 2.2,
  disableMultiStroke: false,
  seed: ROUGH_STYLE.seed,
} as const;

/** rough.js 从 parsedStyle 读取的选项名（见 g-plugin-rough-svg-renderer SUPPORTED_ROUGH_OPTIONS）。 */
export const ROUGH_STYLE_KEYS = [
  'bowing',
  'roughness',
  'seed',
  'fillStyle',
  'fillWeight',
  'hachureAngle',
  'hachureGap',
  'curveStepCount',
  'curveFitting',
  'fillLineDash',
  'fillLineDashOffset',
  'disableMultiStroke',
  'disableMultiStrokeFill',
  'simplification',
  'dashOffset',
  'dashGap',
  'zigzagOffset',
  'preserveVertices',
] as const;

/** SVG 渲染器 + rough.js 手绘插件（包 README 写法：插件注册到 Renderer）。 */
export function createRoughRenderer(): Renderer {
  const renderer = new Renderer();
  renderer.registerPlugin(new Plugin());
  return renderer;
}

interface StyleNode {
  constructor?: { PARSED_STYLE_LIST?: Set<string> };
  className?: string;
  attributes?: Record<string, unknown>;
  parsedStyle?: Record<string, unknown>;
  children?: StyleNode[];
  setAttribute(name: string, value: unknown, force?: boolean): void;
}

interface ChartDocument {
  documentElement?: StyleNode;
}

const AXIS_PART = /(^|\s)(grid-line|axis-line|axis-tick-item)(\s|$)/;

function collectStyleNodes(root: StyleNode): {
  nodes: StyleNode[];
  classes: Set<Set<string>>;
} {
  const nodes: StyleNode[] = [];
  const classes = new Set<Set<string>>();
  const visit = (node: StyleNode): void => {
    nodes.push(node);
    const list = node.constructor?.PARSED_STYLE_LIST;
    if (list) classes.add(list);
    node.children?.forEach(visit);
  };
  visit(root);
  return { nodes, classes };
}

function registerRoughStyleKeys(classes: Set<Set<string>>): void {
  for (const list of classes) {
    for (const key of ROUGH_STYLE_KEYS) list.add(key);
  }
}

function applyAxisRoughDefaults(node: StyleNode): void {
  if (!AXIS_PART.test(node.className ?? '')) return;
  for (const [key, value] of Object.entries(ROUGH_AXIS_STYLE)) {
    if (node.attributes?.[key] === undefined) {
      node.setAttribute(key, value, true);
    }
  }
}

function reparseRoughAttributes(node: StyleNode): void {
  const attributes = node.attributes;
  if (!attributes) return;
  for (const key of ROUGH_STYLE_KEYS) {
    if (
      attributes[key] !== undefined &&
      node.parsedStyle?.[key] === undefined
    ) {
      node.setAttribute(key, attributes[key], true);
    }
  }
}

/**
 * g-lite 的 PARSED_STYLE_LIST 没有收录 rough.js 的选项，默认只会把它们存进 attributes，
 * 插件在 parsedStyle 里读不到 roughness / fillStyle / hachureGap… 就退回默认笔触。
 * 首次渲染后把 rough 选项登记进各图形类的解析列表并把已建节点重新解析一次；
 * 之后新建/更新的图形会自动带上这些字段。轴节点（轴线 / 网格线 / 刻度）没有 spec
 * 可以传 rough 参数，这里补写 ROUGH_AXIS_STYLE；幂等，可于每次重渲染后调用。
 */
export function enableRoughStyles(chart: Chart): void {
  const canvas = chart.getContext().canvas as unknown as
    { document?: ChartDocument } | undefined;
  const root = canvas?.document?.documentElement;
  if (!root) return;
  const { nodes, classes } = collectStyleNodes(root);
  registerRoughStyleKeys(classes);
  for (const node of nodes) {
    applyAxisRoughDefaults(node);
    reparseRoughAttributes(node);
  }
}
