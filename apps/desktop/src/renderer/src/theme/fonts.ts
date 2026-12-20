/**
 * 字体注册表：三套自托管 OFL-1.1 webfont 分片 + 用户本机已安装字体。
 * 正文与标题由「设置 → 外观」决定，读数与图表刻度固定走 Maple Mono CN；
 * 运行期不联网、不加载 CDN；本机字体由 Chromium Local Font Access 提供。
 */
export const FONT_MAPLE =
  '"Maple Mono CN", "Maple Mono", ui-monospace, SFMono-Regular, Consolas, monospace';
export const FONT_XIAOLAI =
  '"Xiaolai SC", "Maple Mono CN", "Maple Mono", ui-monospace, SFMono-Regular, Consolas, monospace';
export const FONT_MARKER =
  '"LXGW Marker Gothic", "Xiaolai SC", "Maple Mono CN", "Maple Mono", ui-monospace, SFMono-Regular, Consolas, monospace';

/** 内置字体：小赖（手写）、Maple Mono（等宽）、霞鹜漫黑（马克笔） */
export const BUILTIN_FONT_CHOICES = ['xiaolai', 'maple', 'marker'] as const;
export type BuiltinFontChoice = (typeof BUILTIN_FONT_CHOICES)[number];

/** 本机字体：`sys:<family>`，family 是系统字体族名（如 Microsoft YaHei） */
export const SYSTEM_FONT_PREFIX = 'sys:';
export type SystemFontChoice = `sys:${string}`;
export type FontChoice = BuiltinFontChoice | SystemFontChoice;

export interface FontOption {
  value: BuiltinFontChoice;
  label: string;
  stack: string;
}

export const FONT_CHOICES: readonly BuiltinFontChoice[] = BUILTIN_FONT_CHOICES;

export const FONT_OPTIONS: Record<BuiltinFontChoice, FontOption> = {
  xiaolai: { value: 'xiaolai', label: '小赖', stack: FONT_XIAOLAI },
  maple: { value: 'maple', label: 'Maple Mono', stack: FONT_MAPLE },
  marker: { value: 'marker', label: '霞鹜漫黑', stack: FONT_MARKER },
};

/** 默认正文小赖、默认标题霞鹜漫黑；两者都带 Maple Mono CN 兜底缺字 */
export const DEFAULT_BODY_FONT: FontChoice = 'xiaolai';
export const DEFAULT_TITLE_FONT: FontChoice = 'marker';

/** 兼容既有导出：FONT_SANS = 默认正文，FONT_SERIF = 默认标题，FONT_MONO = 读数 */
export const FONT_MONO = FONT_MAPLE;
export const FONT_SANS = FONT_XIAOLAI;
export const FONT_SERIF = FONT_MARKER;

export function systemFontChoice(family: string): SystemFontChoice {
  return `${SYSTEM_FONT_PREFIX}${family}`;
}

/** 取本机字体族名；内置字体返回 null */
export function systemFontFamily(choice: FontChoice): string | null {
  return choice.startsWith(SYSTEM_FONT_PREFIX)
    ? choice.slice(SYSTEM_FONT_PREFIX.length)
    : null;
}

const BACKSLASH = String.fromCodePoint(92);

/** 族名进 CSS 前转义反斜杠与双引号，避免拼出非法 font-family */
function escapeFamily(family: string): string {
  return family
    .replaceAll(BACKSLASH, BACKSLASH + BACKSLASH)
    .replaceAll('"', BACKSLASH + '"');
}

/** 本机字体栈：选中的族名优先，缺字回退到自带的 Maple Mono CN */
export function systemFontStack(family: string): string {
  return '"' + escapeFamily(family) + '", ' + FONT_MAPLE;
}

export function isFontChoice(value: unknown): value is FontChoice {
  if (typeof value !== 'string') return false;
  if ((FONT_CHOICES as readonly string[]).includes(value)) return true;
  return (
    value.startsWith(SYSTEM_FONT_PREFIX) &&
    value.length > SYSTEM_FONT_PREFIX.length
  );
}

export function fontStack(choice: FontChoice): string {
  const family = systemFontFamily(choice);
  if (family) return systemFontStack(family);
  return FONT_OPTIONS[choice as BuiltinFontChoice].stack;
}

export function fontLabel(choice: FontChoice): string {
  const family = systemFontFamily(choice);
  if (family) return family;
  return FONT_OPTIONS[choice as BuiltinFontChoice].label;
}
