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
