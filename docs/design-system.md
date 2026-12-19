# 设计系统与组件约定（暖石 · 编辑感 / shadcn）

本文件是 2026 年 shadcn 重构后的设计契约。组件层约定见 [components.md](./components.md)。

## 1 设计方向

暖石纸面 + 墨色正文 + 单一陶土色信号。运行期完全本地，全站统一使用 **Maple Mono CN**（OFL-1.1，自托管 woff2 分片，`@automann/maple-mono-cn@7.9.2`，按 unicode-range 只下载用到的字形）。等宽是这套字体的本性：编辑感来自字号阶梯、字重（400 正文 / 500 标题与强调）与留白，而不是衬线/无衬线的对比。实际引入 400 与 500 两档；`package.json` 的同一包内还带 100/200/300，需要时补一行 `@import '@automann/maple-mono-cn/light.css'`。

| 角色 | 浅色 | 深色 |
| --- | --- | --- |
| 页面底 `background` | `#F4EFE6` | `#1C1916` |
| 卡片面 `card` | `#FBF8F2` | `#232019` |
| 正文 `foreground` | `#221F1A` | `#EDE6DA` |
| 主信号 `primary` | `#A4442A` | `#D9784F` |
| 描边 `border` | `#E0D6C6` | `#3A342C` |

颜色只来自 CSS 变量（`styles.css` 的 shadcn 语义变量 + `@theme inline` 映射）或 `@/theme` 的 `catColor` / `HEAT` / `*_PALETTE` / `TOKENS`。业务组件里不写十六进制、不用 Tailwind 调色板类、不手写 `dark:` 配色覆盖。

## 2 Tailwind 用法

- Tailwind 只负责布局（flex/grid/gap/尺寸/间距/定位）与语义色类（`bg-background`、`text-foreground`、`text-muted-foreground`、`border-border`、`bg-card`、`bg-primary`、`text-primary-foreground`、`text-destructive` 等）。
- 字体：全站 Maple Mono CN。标题用 `vt-display`（字重 600 落到 500 + 紧字距 + 平衡换行），读数用 `vt-num`（tabular-nums + 紧字距），小号说明用 `text-[12px] text-muted-foreground`。根字号 14px，正文行高 1.6。`theme/tokens.ts` 的 `FONT_SANS` / `FONT_SERIF` / `FONT_MONO` 三个常量都指向同一字体栈，图表与 SVG 通过 `tokens.fontFamily` / `FONT_MONO` 取同一族。
- 间距用 `gap-*`，不用 `space-x/y-*`；等宽高用 `size-*`；条件类名统一走 `cn`（`@/lib/cn`）。
- 圆角：卡片 `rounded-xl`，内层块 `rounded-lg`，控件交给 shadcn 组件默认值。
- 图标统一 `lucide-react`，尺寸 `size-4`/`size-4.5`；纯装饰图标加 `aria-hidden="true"`；放在 `Button` 里的图标加 `data-icon="inline-start|inline-end"`。
- 不使用 emoji 作为图标，不用 `transition: all`，不动画 `width/height/top/left`。

## 3 shadcn 组件

源码在 `@/components/ui/*`（由 shadcn CLI 生成，可修改以适配主题）。已安装：button、card（含 Header/Title/Description/Action/Content/Footer）、badge、alert、checkbox、switch、tabs、select、slider、progress、table、separator、skeleton、tooltip、dropdown-menu、dialog、alert-dialog、sheet、input、textarea、label、field、toggle-group、empty、spinner、pagination、scroll-area、sonner、input-group、collapsible、toggle。

约定：

- 表单布局用 `FieldGroup` + `Field` + `FieldLabel`/`FieldDescription`/`FieldError`；校验态 `data-invalid` + `aria-invalid`。
- `SelectItem` 必须在 `SelectGroup` 内；`DropdownMenuItem` 必须在 `DropdownMenuGroup` 内；`TabsTrigger` 必须在 `TabsList` 内。
- `Dialog` / `Sheet` 必须有 `Title`（可 `sr-only`）。
- 按钮加载态用 `Spinner` + `disabled`，没有 `isLoading`。
- 空态用 `Empty`；提示条用 `Alert`；徽标用 `Badge`；分隔用 `Separator`；占位用 `Skeleton`。
- 卡片用完整组合（`CardHeader`/`CardTitle`/`CardDescription`/`CardAction`/`CardContent`/`CardFooter`），不要把全部内容塞进 `CardContent`。

## 4 主题、反馈与确认

- `useTheme()` 返回 `{ mode, setMode, resolvedTheme, tokens }`。`tokens` 是当前明暗的 token 对象（`colorText`、`colorTextSecondary`、`colorTextTertiary`、`colorTextQuaternary`、`colorPrimary`、`colorBorder`、`colorBorderSecondary`、`colorBgContainer`、`colorFillQuaternary`、`colorFillSecondary`、`colorFillTertiary`、`fontFamily`、`fontSize`、`fontSizeSM`、`fontSizeLG`、`fontSizeHeading2`、`fontSizeHeading4`、`fontSizeHeading5`、`borderRadiusLG`、`paddingSM`）。图表 spec 构造与 SVG 内联样式用它，不再有 `theme.useToken()`。
- 轻提示走 sonner：`import { toast } from 'sonner'` → `toast.success/error/info/warning`。<Toaster /> 已挂在应用根部与测试 `renderPage` 里。
- 破坏性确认走 `confirmDialog({ title, description, confirmLabel, cancelLabel?, destructive?, onConfirm })`（`@/components/ui/confirm`），宿主 `<ConfirmHost />` 已挂在应用根部与 `renderPage`。确认框按钮文本是 `confirmLabel`，例如「删除」「清空」「重建」。
- 应用级行为变更（如确认框文案）需要同步测试里的期望。

## 5 共享原语

- `PageHeader`：`<PageHeader title subTitle? extra? />`，原生 `header` + `h1`。六页最外层都用它。
- `Metric`：`Metric.Root(size?='sm') / Label / Value / Hint`，分别渲染 `div/span/div/span`，`Label` 与 `Hint` 接受原生 span 属性（不再有 `type="danger"` 这类 antd 枚举，改用 `className`）。
- `Section`：`Section.Root / Title(level?:2|3|4) / Content`，`Title` 渲染原生标题并自动接 `aria-labelledby`。
- `Meter`：props 不变（`value/label/valueText/orientation/fill/track/radius/live/marker/markerColor`），默认 `fill` 为 `var(--primary)`，默认 `markerColor` 为 `var(--muted-foreground)`。
- `LoadingState`：`<output aria-label="加载中" aria-busy>` + shadcn `Skeleton`。
- `Motion`：`RevealTransition / SwapTransition / DirectionalTransition / startDirectionalTransition` 保持原 API。

## 6 图表

- AntV G2 保留为静态/实时图表引擎：`G2Chart` / `LiveG2Chart`（`components/charts/`）不变，spec 构造函数的 `token` 参数类型改为 `G2Palette` 或 `ThemeTokens`（来自 `@/theme`）。
- 自绘 SVG / Canvas 面板继续使用 `PITCH_PALETTE`、`HARMONICS_PALETTE`、`SPECTRUM_PALETTE`、`SPECTROGRAM_PALETTE`、`VOLUME_PALETTE`、`HEAT`、`catColor`。
- 图表的过渡只做 `transform/opacity` 或 SVG 属性动画，不逐帧改布局尺寸。

## 7 手绘笔触（drawably）

全站统一手绘：保留暖石配色与 Maple Mono CN，手绘只落在控件轮廓和填充上——静态线条稳定，交互控件在悬停/按压时重画一笔。

### 7.1 依赖与边界

- 依赖 `drawably@0.4.2`（MIT，`dependencies` 为空）声明在 `apps/desktop/package.json`。只使用其纯路径函数 `roughRoundedRect` / `roughLine` / `roughEllipse` / `roughCheckmark` / `scribbleFill` / `variants`（`apps/desktop/src/renderer/src/components/ui/sketch.tsx`）。
- 不引入 `drawably/style.css`、`drawably/font.css` 与 `drawably/react`：自带样式会带进第二套配色和字体，与 `styles.css` 的主题变量、Maple Mono CN 冲突；React 包装也接不上宿主的 `data-state` 与 `--vt-sketch-*` 变量。
- 颜色与线宽只来自 CSS 变量（`styles.css` 末尾 `@layer components` 的 `.vt-sketch-*`），`sketch.tsx` 与业务组件里不写色值、不用 Tailwind 调色板类。

### 7.2 SketchLayer 用法

```tsx
<button
  type="button"
  className="vt-sketch-host vt-sketch-solid vt-sketch-fill-primary relative inline-flex items-center gap-2 rounded-md px-4 h-9"
>
  <SketchLayer shape="rect" radius={8} roughness={1} interactive wash />
  保存
</button>
```

- 宿主必须加 `vt-sketch-host`（`position: relative; isolation: isolate`）。`SketchLayer` 渲染 `aria-hidden="true"`、`focusable="false"`、可穿透点击（`pointer-events: none`）的绝对定位 SVG，`z-index: -1` 落在宿主底色之上、文字之下。
- props：`shape` 为 `rect`（默认）/ `line` / `ellipse` / `check` / `scribble`；`radius` 默认 10，`roughness` 默认 1，`inset` 默认 1.25（距宿主边缘内缩 px）；`wash` 叠一层填充路径（未选中时透明）；`at` 默认 0.5（`shape="line"` 时线在高度上的位置，0 顶 / 0.5 中 / 1 底）；`vertical` 默认 `false`（`shape="line"` 画竖线，位置取宽度上的 `at`）；`interactive` 开启悬停/按压重画；`className` 追加到 SVG。
- 同文件另导出 `splitWidthClass(className)`：把调用方传入的宽度工具类（`w-[140px]` / `w-24` / `w-full` 等）从输入控件挪到外层宿主，内层控件保持 `w-full`，让手绘边框与输入框同宽。
- `seed` 不传时按 `useId` 哈希派生并固定；尺寸由 `ResizeObserver` 跟随宿主重算；路径经 `variants(draw, { ...opts, boil: 0 }, 1)[0]` 取第一笔，挂载后线条稳定不逐帧抖动。
- `sketchCheckPath(width, height, seed?)` 供复选指示器内联对勾路径，描边走 `currentColor`。
- 接入方式：`button` / `badge` 的 `asChild` 不铺层（`Button` 的 `link` 变体也不铺层）；`input` / `textarea` 外层包 `span.vt-sketch-host.vt-sketch-field-host.vt-sketch-ink-input`，内层控件带 `.vt-sketch-field`，宽度类经 `splitWidthClass` 挪到宿主；`calendar` 只在根节点挂 `vt-sketch-ink-border` 提供墨色变量，不渲染 `SketchLayer`；`tooltip` 经评估保持实底与箭头，不铺层。
- 已接入原语（`components/ui/`）：button、badge、card、checkbox、input、textarea、tabs、toggle、toggle-group、progress、separator、table、slider、calendar（仅根作用域墨色类）、pagination、dialog、sheet、popover、dropdown-menu、select（`SelectTrigger` / `SelectContent` / `SelectItem` 手绘对勾）、alert；清单口径见 `docs/components.md` §3.7。

### 7.3 CSS 变量与修饰类

| 变量 | 默认 | 控制 |
| --- | --- | --- |
| `--vt-sketch-ink` | `var(--foreground)` | 描边色 |
| `--vt-sketch-fill` | `var(--primary)` | 填充/水洗色，实心态描边同色 |
| `--vt-sketch-width` | `1.35` | 描边宽（`non-scaling-stroke`） |
| `--vt-sketch-fill-opacity` | 实心 0.94，选中 0.16 | 水洗不透明度 |

- 宿主/形态类：`.vt-sketch-host`（宿主）、`.vt-sketch-solid`（实心腔，hover 0.86、active 1）、`.vt-sketch-hover`（hover 出 0.08 水洗）、`.vt-sketch-field` / `.vt-sketch-field-host`（input/textarea 去原生边框与焦点环，由宿主 `:focus-within` 加深手绘描边）、`.vt-sketch-check`（手绘对勾）、`.vt-sketch-row`（表格行去规整底边）。
- 墨色类：`.vt-sketch-ink-muted/-accent/-danger/-soft/-input/-border`；填充类：`.vt-sketch-fill-primary/-destructive/-secondary`（secondary 描边转 `--border`）。`-soft` 用于弹层/对话框的浅一档描边（`--vt-ink-soft`），`-input` 用于输入框与 SelectTrigger，`-border` 用于卡片与分隔线。
- 状态由宿主属性驱动：`data-active="true"`、`data-state="on"`、`aria-pressed="true"`、`data-state="checked"` 水洗显形到 0.16（`active`/`open` 为 0.14）；`data-state="checked"` 水洗 0.92、描边转填充色、对勾转 `--primary-foreground`；`data-state="indeterminate"` 为 0.6。
- 聚焦：`.vt-sketch-field-host:focus-within` 与 `[data-slot='select-trigger']:focus-visible` 时描边转 `--primary` 并加粗 0.6；只作用于输入框/文本域/SelectTrigger 的宿主，弹层、对话框与日历的 `:focus-within` 不改描边。input / textarea / SelectTrigger 不再加原生 ring。

### 7.4 动效与 reduced-motion

- 静态线条不循环抖动：固定种子，无持续动画。
- 只有 `interactive` 控件在 `pointerenter` / `pointerdown` 时给种子加一次 nonce 重画一笔；水洗显隐是 `opacity` 过渡（`--vt-dur-state` 150ms、`--vt-ease-out`，见 `styles.css`），实心按钮 hover/active 改 `fill-opacity`，均不动画 `width/height/top/left`。
- `prefers-reduced-motion: reduce`：`sketch.tsx` 检测到命中即不注册重画监听；`styles.css` 同时把 `.vt-sketch-wash` 的过渡设为 `none`。全局降级规则照常生效。

### 7.5 何时不该用手绘

- **图表**：继续走 AntV G2 + rough.js 插件（`components/charts/rough.ts` 的 `ROUGH_STYLE`，固定 seed 20260105），`G2Chart` / `LiveG2Chart`、`Heatmap`、谐波与频谱 spec 都复用这套，不换 drawably。
- **实时读数与音量条**：`Meter`、实时数字与音量条保持细直边（数值靠长度与位置读），不叠手绘抖动，避免每帧重绘干扰判读。`Progress` 与 `Slider` 的轨道/滑块已手绘化（静态 seed，不做逐帧重绘）。
- **表格可读性**：数据行不整行铺手绘层；`table.tsx` 在 `TableHead` 底部与 `TableFooter` 顶部各叠一条手绘线，`TableRow` 只加 `.vt-sketch-row` 去掉规整底边，正文仍靠列对齐与行距读。
- **内容本身**：波形、声谱、热力图等数据图形不改笔触，手绘只作用在控件轮廓层。
