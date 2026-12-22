# 组件层

本文记录 voice-training 渲染进程的组件目录边界与组合约定。设计系统（色板、字体、shadcn 用法、反馈原语）见 [`design-system.md`](./design-system.md)；测试口径见 [`testing.md`](./testing.md)；仓库总体约定见根 `AGENTS.md`。

## 1 边界

- **UI 基座是 shadcn/ui + Tailwind 4**：registry 组件源码落在 `apps/desktop/src/renderer/src/components/ui/`，由 shadcn CLI 生成后按需调整；不再有 antd / ProComponents / @ant-design/icons 依赖。
- **行为、数据、文案与无障碍契约保持现状**：不动 `VTState` / `VTApi` / IPC / 课程与安全内容；视觉层按「暖石 · 编辑感」主题与 View Transition 方案更新。
- **组件层是应用内契约，不是 npm 包**：不建 registry / 文档站 / 发布配置。

## 2 分层与目录

| 层 | 位置 | 职责 |
| --- | --- | --- |
| shadcn 原语 | `components/ui/*.tsx` | CLI 生成的 registry 组件（button、card、dialog、sheet、tabs、table、select、slider、progress、field、empty 等） |
| 应用原语 | `components/ui/` | `PageHeader`、`Metric`、`Section`、`Meter`、`LoadingState`、`Motion`、`confirm`（确认框宿主） |
| 图表挂载点 | `components/charts/` | AntV G2 挂载点：`G2Chart.tsx`（静态图，spec 变化重建）与 `LiveG2Chart.tsx`（实时图，复用同一 Chart 实例增量重渲染）；`figure` + `aria-label`，props 透传原生 figure 属性 |
| 工具 | `lib/cn.ts`、`lib/utils.ts` | `cn(...inputs)` = clsx + tailwind-merge；`utils.ts` 只重导出 `cn` 供 shadcn 组件使用 |
| 主题 | `theme/` | `COLOR_CARD`、`CAT_LIGHT/DARK`、`catColor`、`HEAT`、`PITCH_PALETTE`、`HARMONICS_PALETTE`、`VOLUME_PALETTE`、`SPECTRUM_PALETTE`、`SPECTROGRAM_PALETTE`、`PAGE_VARS`、`UI_VARS`、`TOKENS`、`FONT_MONO/SANS/SERIF`、`buildG2Theme`；业务组件不写十六进制 |
| 业务组件 | `components/*.tsx` + 同名子目录 | 组合原语；子目录放仅该组件使用的部件（如 `exercise/`、`heatmap/`、`harmonics/`、`analysis/`） |
| 页面 | `pages/*.tsx` + 子目录 | 页面文件保留订阅、状态与组装；`pages/today/`、`pages/realtime/`、`pages/record/` 放页面局部组件 |

提升规则：只被一个业务组件使用的部件放该组件的子目录；被两个及以上功能复用、且语义稳定后才提升到 `components/ui/`。

## 3 约定

### 3.1 单一元素与原生 props

- 每个部件只渲染一个元素（或其直接包装），避免「一个大 props 对象渲染整棵 DOM」。
- 优先从原生元素推导 props：`ComponentProps<'div'>` / `Omit<ComponentProps<'ol'>, 'children'>`；包装 shadcn 组件时用 `ComponentProps<typeof Button>` 并 `Omit` 被接管的字段。
- 导出每个部件的 props 类型；`className` / `style` / `data-*` / 事件处理应能透传到根元素。

### 3.2 组合（Compound）而非开关膨胀

- 具有协作关系的部件用命名空间对象导出：`Metric.Root/Label/Value/Hint`、`Section.Root/Title/Content`；shadcn 组件按 `Card.Header/Title/Description/Action/Content/Footer` 组合使用。
- 状态通过 React Context 传递（如 `Metric.Root` 的 `size`、`Section.Root` 自动生成的标题 id）；不要为样式状态增加 `xxxClassName` 系列 props。
- 状态暴露为 data 属性：`data-state`（`ExerciseCard` 的 `idle | done | timing`）、`data-orientation`（`Meter`）、`data-slot`（结构性部件标识）、`data-invalid`（表单校验态）。

### 3.3 样式与 token

- 颜色、字号、圆角、阴影来自 `styles.css` 的 shadcn CSS 变量（`background/card/foreground/muted/primary/border/ring/destructive` 等）与 `@/theme` 的 `catColor` / `HEAT` / `*_PALETTE` / `TOKENS`。
- 两张色卡（浅色 `F4EFE6 / FBF8F2 / 221F1A / A4442A`，深色 `1C1916 / 232019 / EDE6DA / D9784F`）是主题起点，完整表见 `docs/design-system.md` §1。`COLOR_CARD` 保留原色，`PAGE_VARS` / `UI_VARS` 负责外壳变量映射；组件里不写十六进制。
- 主按钮与选中态使用 `bg-primary text-primary-foreground`；页面底色、导航、表面、描边、图表与热力图都从同一色板派生。
- 读数统一加 `vt-num`（tabular-nums + 紧字距，固定 Maple Mono CN）；标题统一加 `vt-display`（跟随设置页的标题字体，手写体 400 / Maple 500，平衡换行）；正文跟随设置页的 `--vt-font-body`。不要在组件里另写字体栈——字体选项集中在 `theme/fonts.ts` 与 `styles.css` 的 `@import`，设置入口在设置页「外观」的两个下拉选择。
- Tailwind 只用于布局与语义色类；不写 `text-xs/sm`、调色板类或业务十六进制；条件类名走 `cn`。

### 3.4 无障碍基线

- 语义 HTML 优先：`section` + `aria-labelledby`（`Section` 自动接线）、`figure`、`output`（隐式 `role=status`）、`ol/ul` 列表、`fieldset` 分组（隐式 `role=group`）。
- 读数条/柱用 `Meter`：视觉轨 `aria-hidden`，语义由原生 `<meter>`（隐式 `role=meter`、`aria-valuemin/max/now/valuetext`）提供；进度条给 shadcn `Progress` 传 `aria-label`。
- 图标按钮必须有可访问名称；纯装饰图标与色块加 `aria-hidden="true"`。
- 图表（G2 / SVG）提供 `role="img"` 或 `<figure aria-label>`；声谱图/波形容器用 `<figure aria-label>`，热力图另配 `sr-only` 分组文本，象限图用 `<title>/<desc>` + `aria-describedby`。禁止在通用 `div` 上使用可对应的原生角色，改用原生标签。
- 加载态统一用 `LoadingState`（`<output aria-label="加载中" aria-busy>` + shadcn `Skeleton`）；异步分析等过程用 `role="status"`。
- 过渡/动画尊重 `prefers-reduced-motion`（`styles.css` 的全局降级规则）；实时读数条的过渡只用 `transform/opacity` 或 SVG 属性。
- 键盘与焦点：交互控件全部交给 shadcn/Radix 原生组件（Button / Checkbox / Tabs / Collapsible / Select / Slider / Dialog / Sheet / DropdownMenu / AlertDialog），不自造可点击 `div`。

### 3.5 状态

- 应用状态唯一来源是 TanStack Store（`vtStore`/`vtMeta`），组件内局部 UI 状态用 `useState`。
- 受控/非受控：共享原语本身保持无状态；需要受控的部件显式接收 value/onChange（如 `Meter` 的 `value`），不引入额外可控状态 Hook。

### 3.6 反馈（toast / confirm）

- 轻提示统一走手绘 toast：`import { toast } from '@/components/ui/toast'` → `toast.success/error/info/warning(message)`（内部仍是 sonner `custom()` + `ToastCard`，`ToastCard` 用 `vt-sketch-host vt-sketch-tooltip` + `SketchLayer wash`，按 success/info/warning/error 取 `ink-accent` / `ink-border` / `ink-accent` / `ink-danger`）。`<Toaster />` 挂在应用根与测试 `renderPage` 中。不要再从 `sonner` 直接 import `toast`。
- 破坏性确认统一走 `confirmDialog(options)`（`@/components/ui/confirm`）；宿主 `<ConfirmHost />` 挂在应用根与测试 `renderPage` 中。回调内 `async` 逻辑由调用方自行处理错误提示。

### 3.7 手绘层（SketchLayer）

- **边界**：`components/ui/sketch.tsx` 是手绘的唯一入口，导出 `SketchLayer`（props `SketchLayerProps`、`SketchShape`）、`sketchCheckPath(width, height, seed?)` 与 `splitWidthClass(className)`。它只画装饰层，不接管语义、状态、键盘与无障碍：SVG 固定 `aria-hidden="true"`、`focusable="false"`、`pointer-events: none`，事件、焦点与 `data-state` 仍留在宿主元素上。
- **宿主类**：根元素加 `vt-sketch-host`（`position: relative; isolation: isolate`），并在 JSX 子节点里渲染 `<SketchLayer … />`（不需要水洗的静态轮廓不传 `wash`）。宿主承担底色与定位，手绘层 `z-index: -1`。颜色只走语义类（`vt-sketch-ink-*` / `vt-sketch-fill-*` / `--vt-sketch-*` 变量），不写色值、不用 Tailwind 调色板类。
- **data-state 驱动**：选中/激活样式由宿主已有属性选择（`data-state=checked|on|active|open|indeterminate`、`data-active="true"`、`aria-pressed="true"`）；输入聚焦只认 `.vt-sketch-field-host:focus-within` 与 `[data-slot='select-trigger']:focus-visible`（弹层、对话框、日历不随焦点变橙）。规则集中在 `styles.css` 末尾 `@layer components` 的 `.vt-sketch-*` 块；不要给原语新增 `sketchState` 之类的状态 props。
- **已接入原语**（`components/ui/`）：button、badge、card、checkbox、input、textarea、tabs、toggle、toggle-group、progress、separator、table、slider、pagination、dialog、sheet、popover、dropdown-menu、select、alert。
  - `button` / `badge`：`asChild` 不铺层；`Button` 的 `link` 变体不铺层。button 走 `vt-sketch-solid` / `vt-sketch-hover`，badge 为胶囊 `radius={999}` + `wash`。
  - `input` / `textarea`：外层 `span.vt-sketch-host.vt-sketch-field-host.vt-sketch-ink-input`，内层控件带 `.vt-sketch-field` 去掉原生描边、背景与焦点环；调用方宽度类经 `splitWidthClass` 挪到宿主，内层保持 `w-full`。
  - `select`：`SelectTrigger`、`SelectContent`、`SelectItem`（手绘对勾 `sketchCheckPath()` + `.vt-sketch-check`）；`checkbox` 指示器同样内联手绘对勾。
  - `table`：`TableHead` 与 `TableCell` 各叠底部手绘线（`shape="line"`，`at={1}`，`inset={4}`）、`TableFooter` 叠顶部手绘线；`TableRow` 只用 `.vt-sketch-row` 去规整底边，不铺整行手绘层。
  - `calendar`：仅在根作用域挂 `vt-sketch-ink-border` 提供墨色变量，不渲染 `SketchLayer`，下拉根（`dropdown_root`）未改。
  - `tooltip`：`TooltipContent` 加 `vt-sketch-host vt-sketch-ink-border vt-sketch-tooltip`，内层 `SketchLayer shape="rect" radius={8} wash` 铺纸面底 + 墨色手绘描边（`.vt-sketch-tooltip` 规则），箭头保留。
  - `progress`：轨道铺 `SketchLayer shape="rect"`；填充指示条是 `vt-sketch-fill-bar`，内层再叠一层 `SketchLayer`（`wash`），颜色由 `indicatorStyle` 的 `background` 转成 `--vt-sketch-fill`，宽度仍由 `translateX` 控制。
  - 其余（card、tabs、toggle、toggle-group、separator、slider、pagination、dialog、sheet、popover、dropdown-menu、alert）：根元素为宿主并渲染 `SketchLayer`，形态按控件取 `shape` / `radius` / `inset`；dialog / sheet / popover / dropdown-menu / select-content 用 `vt-sketch-ink-soft`；slider 滑块用 `shape="ellipse"` + `vt-sketch-ink-accent`。
- **业务层直接使用**：优先通过 shadcn 原语；版面级装饰线（顶栏/标题栏/页头/分组分隔）可在业务组件直接 `import` `SketchLayer`，配 `.vt-sketch-host` + 语义墨色类（`vt-sketch-ink-border` / `-input` / `-muted` / `-accent` / `-danger` / `-soft`；弹层与对话框用浅一档的 `-soft`），仍不得在业务组件写色值。现有位置：`AppShell`（侧栏导航项 `vt-sketch-host vt-sketch-hover vt-sketch-ink-border` + `interactive` 层、顶栏底线）、`WindowTitleBar`（品牌标记 `vt-sketch-solid vt-sketch-fill-primary`、标题栏底线；非 macOS 的右侧自绘窗口按钮复用 `Button ghost` 的 `icon-sm` 手绘层，按钮区 `.vt-titlebar-controls` 为 `-webkit-app-region: no-drag`，关闭按钮 hover 换 destructive 墨色；macOS 保留原生红绿灯不渲染这三个按钮）、`PageHeader`（标题下强调线 `vt-sketch-ink-accent`）、`ExerciseCard`（状态描边，计时态 `vt-sketch-ink-accent`）、`AudioAnalysisDrawer`（`SheetHeader` 手绘底线）、`AssessPage`（`Collapsible` 外框与内容顶部分隔线）、`ProgressPage`（每周说明左侧竖线 `vertical`）、`SettingsPage`（训练日 `ToggleGroup` 外框与主题色卡外框）。
- **业务层手绘例外（录音试听进度）**：不铺 `SketchLayer` DOM，由 `styles.css` `@layer components` 绘制；`recordingProgressStyle` 只返回 `--vt-rec-pct`（与 `cursor: pointer`），不返回渐变。
  - 底边条 `.vt-rec-progress` + `.vt-rec-progress-bar`（`h-[6px]`）：`::before` 用内联手绘路径 mask + `var(--destructive)` 填色，`mask-size` 随 `--vt-rec-pct` 变化；用于基线录音卡与待提交录音卡底边。
  - 表格活动行 `.vt-rec-row-progress`：不使用 `::before`（`table-row` 上的绝对定位伪元素会生成匿名表格单元格，撑宽表格/触发横向滚动条/列宽抖动），改用行自身 `background-image`（`--vt-rec-row-fill` 为 drawably `scribbleFill` 生成的斜向涂鸦笔触、无外框，按行高等比缩放，`preserveAspectRatio="xMinYMid slice"`）与 `background-size: var(--vt-rec-pct) 100%`；进度增长只露出更多笔触，不拉伸图案。用于录音库表格与复评历史表格的活动行。
- **使用面限制**：图表走 rough.js 插件、实时读数走 `Meter`、表格行不整行铺 `SketchLayer`，见 `docs/design-system.md` §7.5（录音试听进度是上述业务层手绘例外，拖动 seek 有效区仍为行底部 12px 带 `SEEK_BAND_PX`）。

## 4 共享原语 API

### PageHeader

```tsx
<PageHeader title="今日" subTitle="第 2 周 · 放松与感知" extra={<Button>…</Button>} />
```

- 原生 `header` + `h1.vt-display.text-[30px]`；`subTitle` 渲染为 `p`；`extra` 渲染在右侧。六个页面最外层都用它。

### Metric

```tsx
<Metric.Root size="md">
  <Metric.Label>音高中位数</Metric.Label>
  <Metric.Value>198 Hz</Metric.Value>
  <Metric.Hint>P10 150 Hz · P90 262 Hz</Metric.Hint>
</Metric.Root>
```

- `Metric.Root`：`div[data-slot=metric]`；`rounded-lg bg-muted/60 px-3 py-2.5`；`size` 为 `'sm'`（默认，数值 18px）或 `'md'`（22px）。
- `Metric.Label` / `Metric.Hint`：原生 `span`，`text-[12px] text-muted-foreground`；提示语义用 `className`（例如 `text-destructive`）。
- `Metric.Value`：`div.vt-num.font-semibold`，字号继承 `Metric.Root` 档位。
- 使用位置：实时页音量卡（md）、声音分析报告卡（sm）、谐波详情卡（Root/Label/Hint）。

### Section

```tsx
<Section.Root>
  <Section.Title level={3}>谐波</Section.Title>
  <Section.Content>…</Section.Content>
</Section.Root>
```

- `Section.Root`：`section.flex.flex-col.gap-2.5`；用 `useId` 生成标题 id 并设置 `aria-labelledby`（调用方显式传入的 `aria-labelledby` 优先）。
- `Section.Title`：原生标题 `h2|h3|h4`（`level` 2/3/4，默认 3），`vt-display text-[16px]`；必须在 `Section.Root` 内使用，id 由上下文接管（不可覆盖）。
- `Section.Content`：`div.flex.flex-col.gap-2`。

### Meter

```tsx
<Meter
  value={pitchPercent(hz)}
  label="实时基频"
  valueText={hz === null ? '暂无读数' : Math.round(hz) + ' Hz'}
  fill={heat.full}
  track={heat.track}
  radius={6}
  live
  className="h-[12px]"
/>
```

- 渲染两个兄弟节点：视觉轨 `div[data-slot="meter-visual"][aria-hidden="true"]`（含 fill/marker，承接 `className`/`style`），以及原生 `<meter data-slot="meter" class="sr-only" min=0 max=100 value=…>`；可访问名称用 `aria-label`（必填），数值用 `aria-valuemin/max/now/valuetext`（缺省为百分比，`value=null` 时为「暂无读数」）。测试用 `getByRole('meter')` 查原生 `<meter>`，视觉样式查其前一个兄弟节点。
- `value: number | null`：0–100 百分比，越界自动钳制；`orientation: 'horizontal' | 'vertical'`（默认横向）；`fill` 默认 `var(--primary)`；`track` 不传则不画轨道。
- `radius` 默认 6；`live` 开启 120ms 过渡（遵守全局 reduced-motion 降级）。
- `marker`（0–100）在轨道上画 2px 峰值参考线，颜色由 `markerColor` 指定（默认 `var(--muted-foreground)`）。

### LoadingState

```tsx
<LoadingState rows={8} />
```

- `<output aria-label="加载中" aria-busy="true">` + 头部两块骨架 + `rows` 块 `Skeleton`；`label`（默认「加载中」）与 `rows`（默认 6）可覆盖，其余 `output` 原生属性透传。
- 使用位置：`AppShell`（rows=8）、今日页 `LoadingView`（rows=6）。

### confirm

```tsx
confirmDialog({
  title: '删除录音',
  description: '删除 ' + rel + ' ？',
  confirmLabel: '删除',
  cancelLabel: '取消',
  destructive: true,
  onConfirm: async () => { … },
});
```

- 模块级命令式 API，由 `<ConfirmHost />` 渲染单个受控 `Dialog`；确认按钮文本是 `confirmLabel`，`destructive` 时用 `variant="destructive"`。`onConfirm` 抛出的错误由调用方在内部捕获并 toast。

### Motion

- 动画配方集中在 `styles.css`（fade、slide、nav-forward/nav-back、swap、持久元素隔离与 reduced-motion）。
- `SwapTransition`：同一区域内容替换（如实时页受控 Tabs）时整块快照交叉淡化；`RevealTransition`：异步内容抵达/错误提示的纵向揭示（分析抽屉、麦克风错误、今日页错误条）；`DirectionalTransition`：按 `nav-forward` / `nav-back` 类型切换有序内容（今日页按天切换）。
- `startDirectionalTransition(direction, update)` 在同一个 `startTransition` 里调用 `addTransitionType` 并提交状态更新；`DirectionalTransition` 必须配 `key` 变化才能同时触发退出与进入。
- 路由切换由 TanStack Router 的 `defaultViewTransition` 打上 `route` 类型并触发原生 View Transition；CSS 只对 `html:active-view-transition-type(route)` 的 root 快照套 fade 配方。页内状态变化使用 React `<ViewTransition>`。
- 自绘壳层的固定页头与侧栏通过 `view-transition-name` 单独成组（页头按 backdrop-filter 配方隐藏旧快照），不随页面内容淡入淡出；侧栏折叠只切换布局宽度，不给宽度做逐帧过渡。

### G2Chart / LiveG2Chart

- `G2ChartProps = Omit<ComponentProps<'figure'>, 'children'> & { spec; ariaLabel; height? }`；其余 figure 属性透传。容器 `margin: 0; width: 100%`，`height` 不传时由 `style`（如 `aspectRatio`）决定；spec 引用变化会重建图表。
- `LiveG2Chart` 与 `G2Chart` 同 props 形状；只创建一个 Chart 实例，spec 变化时调用 `chart.options(spec)` + `chart.render()` 增量更新，供实时页约 70ms 一帧的数据使用。

## 5 业务组件与页面拆分

| 模块 | 现状 |
| --- | --- |
| `ExerciseCard.tsx` | 组合 `ExerciseMeta` / `ExerciseGuide`（含 `ExerciseSteps`、`ExerciseCheckpoint`）/ `ExerciseTimerButton`；默认导出与 `ExerciseCardProps` 不变；Checkbox `aria-label`、计时按钮 `aria-pressed`、内层 `data-state`；`ExerciseReadonlyCard` 共用同一版面供历史只读日使用：Checkbox `disabled`，不渲染计时按钮 |
| `Heatmap.tsx` | 组合 `HeatmapLegend`（`ul/li`，五项：完成 / 部分 / 未完成（休息日） / 未开始 / 本轮前）、`HeatmapScreenReader`（`fieldset` 隐式 `group`），`cellLabel` 抽到 `heatmap/cellLabel.ts`；`buildHeatmapSpec`/`Heatmap` 导出不变；无日期的未来占位格不生成 datum、读屏跳过，`rest` 与 `missed` 渲染为同一套实心样式与文案；颜色取 `HEAT` 与 `TOKENS` |
| `DimBars.tsx` | `DimBarRow` 独立；Progress 传 `aria-label`（落在 progressbar 节点） |
| `AudioAnalysisDrawer.tsx` | shadcn `Sheet`（side=right，Title 必填）内渲染 `AnalysisReport`；`AnalysisReport` 用 shadcn `Tabs` 四个页签（音高/谐波/音量/声谱图）复用 `pages/realtime/` 的 `PitchPanel`/`HarmonicsPanel`/`VolumePanel`/`SpectrogramPanel`；`analysis/offline-history.ts` 做离线逐帧降采样；不再使用 wavesurfer.js，`sourceUrl` 已移除；加载态 `role=status` + `aria-live=polite`。旧 `SpectrogramView.tsx`、`HarmonicsReport.tsx`、`analysis/spectrum.ts`、`analysis/SpectrumChart.tsx`、`components/harmonics/*` 已移除 |
| `pages/RealtimePage.tsx` | 面板拆到 `pages/realtime/`：`PitchPanel`、`HarmonicsPanel`、`VolumePanel`、`SpectrumPanel`、`SpectrogramPanel`；Tabs 用 shadcn `Tabs` + `SwapTransition` |
| `pages/TodayPage.tsx` | 局部组件与 `findNextAfter`/`daySubTitle` 在 `pages/today/`；`LoadingView` 接入 `LoadingState` |
| `pages/RecordPage.tsx` | 拆到 `pages/record/`：`RecorderCard`、`RecordingLibraryCard`（shadcn `Table` + 客户端分页）、`helpers.ts`；状态/effects/objectURL 生命周期保留在页面；音高条接入 `Meter` |
| `pages/SettingsPage.tsx` | 表单用 shadcn `Field`/`Label`/`Input` + `ToggleGroup`；`confirmDialog` 处理重建确认 |
| `pages/ProgressPage.tsx` | 统计卡、`Heatmap`、`DimBars`、shadcn `Table` 逐日明细（客户端分页）、`Pagination` |
| `pages/AssessPage.tsx` | `Collapsible` 基线文本、`Slider` 五项自评、`Checkbox` 场景多选；**先决条件**：练习未完成 / 本轮已结束 / 还没录音时整张表单（滑块、场景、备注、提交）禁用，录音后解锁；至少保留一个使用场景否则提交禁用且 `submitAssessment` 抛错；基线录音卡按「轮次·时间·周次·音高 / 五项自评·备注 / 试听（右对齐）」三行排列；历史区拆到 `pages/assess/`：`AssessmentHistorySection` 统一持有 objectURL 与单个 player，`BaselineAssessmentCard` 独立卡片展示 `kind === 'baseline'` 的基线录音（`ul/li`，活动时底边 6px 手绘进度条 `.vt-rec-progress-bar`），`AssessmentHistoryTable` 是受控展示的 shadcn `Table` 复评历史（活动行整行背景手绘进度 `.vt-rec-row-progress`）；录音库表格活动行同样整行背景手绘进度，`AssessRecorder` 待提交录音卡用底边 6px 手绘进度条 `.vt-rec-progress-bar`。`useRecordingPlayer` 在播放前用游离 `Audio` 离线预探测时长（`durations`，webm 的 `Infinity` 用拨大 `currentTime` 补算）供未播放行直接显示总时长；播放中首次 `Infinity` 也做一次性探测后回到 0，进度从 0 实时推进 |

## 6 测试与验收

- 共享原语的行为（aria、分支、样式数值）由 `test/renderer/components/ui-primitives.spec.tsx` 覆盖；业务组件新增行为并入对应能力域 spec（如 `practice-card.spec.tsx`、`realtime-monitor.spec.tsx`）。
- 新能力域需要独立 spec 时，文件名不得与任何 `src` 文件名同 stem（非影子），且 ≥40 行、≥3 个 `it`、≤450 行。
- 覆盖率：`components/**` lines/statements/functions ≥ 98%、branches ≥ 95%；`pages/**` lines 92 / statements 91 / functions 90 / branches 72。新增源文件自动进分母。
- 提交前统一跑 `pnpm check`（lint:ci + format:check + typecheck + test:audit + test:cov）与 `pnpm build`。

## 7 与 building-components skill 的取舍

- 采纳：组合优于继承（Root/部件 + Context）、单一元素封装与原生 props 扩展、`cn`（clsx + tailwind-merge）、语义化 token、data-state/data-slot、语义 HTML + ARIA + 读屏文本、reduced-motion。
- 改用 shadcn/Radix 提供多态与键盘行为（`asChild`、Dialog/Sheet/Select/Tabs 等），不再自建无障碍控件。
- 未采纳：CVA 业务样式表（业务样式仍以语义 token + Tailwind 布局为主，CVA 只出现在 CLI 生成的 shadcn 原语里）、npm 发布 / registry / 独立文档站（桌面应用内组件层）。
- 后续新增组件按本文件约定执行；若需改变约定，先更新本文件并在 PR 中说明理由。
