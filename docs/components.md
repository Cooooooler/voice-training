# 组件层

本文记录 voice-training 渲染进程的组件设计约定（参考 `building-components` skill），以及 2.1 组件层改造后的公共原语与目录边界。测试口径见 [`docs/testing.md`](./testing.md)，仓库总体约定见根 `AGENTS.md`。

## 1. 目标与边界

- **保留 antd 6 + ProComponents 作为基座**：不引入 Radix / Base UI / shadcn / styled-components；复杂交互（Collapse、Tabs、Drawer、ProTable、Select、Slider）继续用官方组件保证键盘与读屏行为。
- **行为、数据、文案与视觉保持现状**：不动 `VTState` / `VTApi` / IPC / 课程与安全内容；组件改造只做结构拆分、组合 API、类型与无障碍补强。
- **组件层是应用内契约，不是 npm 包**：不建 registry / 文档站 / 发布配置；共享原语放在 `apps/desktop/src/renderer/src/components/ui/`。

## 2. 分层与目录

| 层 | 位置 | 职责 |
| --- | --- | --- |
| 共享原语 | `components/ui/` | 无业务语义的组合积木：`Metric`、`Section`、`Meter`、`LoadingState` |
| 图表挂载点 | `components/charts/G2Chart.tsx` | 唯一 AntV G2 挂载点；`figure` + `aria-label`，props 透传原生 figure 属性 |
| 工具 | `lib/cn.ts` | `cn(...inputs)` = clsx + tailwind-merge，合并条件类名并解析 Tailwind 冲突 |
| 字体/颜色 token | `theme/` | `FONT_MONO`、`catColor`、`HEAT`、`PITCH_PALETTE`、`HARMONICS_PALETTE`、`VOLUME_PALETTE`、`SPECTRUM_PALETTE`、`PAGE_VARS`、antd token；业务组件不写十六进制 |
| 业务组件 | `components/*.tsx` + 同名子目录 | 组合原语；子目录放仅该组件使用的部件（如 `exercise/`、`heatmap/`、`harmonics/`、`analysis/`） |
| 页面局部组件 | `pages/today/`、`pages/realtime/`、`pages/record/` | 只服务单个页面；页面文件只保留订阅、状态与组装 |

提升规则：只被一个业务组件使用的部件放该组件的子目录；被两个及以上功能复用、且语义稳定后才提升到 `components/ui/`。

## 3. 设计约定

### 3.1 单一元素与原生 props

- 每个部件只渲染一个元素（或其直接包装），避免「一个大 props 对象渲染整棵 DOM」。
- 优先从原生元素推导 props：`ComponentProps<'div'>` / `Omit<ComponentProps<'ol'>, 'children'>`；包装 antd 的界面组件用 `ComponentProps<typeof Button>` 并 `Omit` 被接管的字段。
- 导出每个部件的 props 类型；`className` / `style` / `data-*` / 事件处理应能透传到根元素。

### 3.2 组合（Compound）而非开关膨胀

- 具有协作关系的部件用命名空间对象导出：`Metric.Root/Label/Value/Hint`、`Section.Root/Title/Content`。
- 状态通过 React Context 传递（如 `Metric.Root` 的 `size`、`Section.Root` 自动生成的标题 id）；不要为样式状态增加 `xxxClassName` 系列 props。
- 状态暴露为 data 属性：`data-state`（`ExerciseCard` 的 `idle | done | timing`）、`data-orientation`（`Meter`）、`data-slot`（结构性部件标识），外部可用 CSS/Tailwind 选择器定制。

### 3.3 样式与 token

- 颜色、字号、行高、圆角、阴影只来自 `theme.useToken()`、`catColor()`、`HEAT`、`PAGE_VARS`。
- 等宽读数统一用 `FONT_MONO`；不要在组件里另写字体栈。
- Tailwind 只用于布局（flex/grid/gap/尺寸/间距/定位）；不写 `text-xs/sm`、调色板类或业务十六进制。
- antd 样式未分层，会压过 `@layer utilities`；改 antd/Pro 组件的盒模型时用行内 `style` 或外层原生 `div`。
- 需要 `className` 合并时统一走 `cn`；不要直接 import clsx/twMerge。

### 3.4 无障碍基线

- 语义 HTML 优先：`section` + `aria-labelledby`（`Section` 自动接线）、`figure`、`output`（隐式 `role=status`）、`ol/ul` 列表、`fieldset` 分组（隐式 `role=group`）。
- 读数条/柱用 `Meter`：视觉轨 `aria-hidden`，语义由原生 `<meter>`（隐式 `role=meter`、`aria-valuemin/max/now/valuetext`）提供；进度条给 `Progress` 传 `aria-label`。
- 图标按钮必须有可访问名称；纯装饰色点/色块加 `aria-hidden="true"`。
- 图表（G2 / SVG）提供 `role="img"` 或 `<figure aria-label>`；声谱图/波形容器用 `<figure aria-label>`，热力图另配 `sr-only` 分组文本，象限图用 `<title>/<desc>` + `aria-describedby`。禁止在通用 `div` 上使用可对应的原生角色（如 `role="list"`/`role="meter"`），改用原生标签。
- 加载态统一用 `LoadingState`（`<output aria-label="加载中" aria-busy>`）；异步分析等过程用 `role="status"`。
- 过渡/动画尊重 `prefers-reduced-motion`（`styles.css` 的全局降级规则）；`Meter` 的实时过渡可用 `live` 显式开启。
- 键盘与焦点：交互控件全部交给 antd 原生组件（Button/Checkbox/Tabs/Collapse/Drawer/Dropdown），不自造可点击 `div`。

### 3.5 状态

- 应用状态唯一来源是 TanStack Store（`vtStore`/`vtMeta`），组件内局部 UI 状态用 `useState`。
- 受控/非受控：共享原语本身保持无状态；需要受控的部件显式接收 value/onChange（如 `Meter` 的 `value`），不引入额外可控状态 Hook。

## 4. 共享原语 API

### Metric

```tsx
<Metric.Root size="md">
  <Metric.Label>音高中位数</Metric.Label>
  <Metric.Value>198 Hz</Metric.Value>
  <Metric.Hint>P10 150 Hz · P90 262 Hz</Metric.Hint>
</Metric.Root>
```

- `Metric.Root`：`div`；背景 `colorFillQuaternary`、`borderRadiusLG`、`paddingSM`；`size` 为 `'sm'`（默认，数值 `fontSizeHeading5`）或 `'md'`（`fontSizeHeading4`）。
- `Metric.Label` / `Metric.Hint`：antd `Typography.Text`，默认 `type="secondary"`、`fontSizeSM`，可覆盖 `type/style`。
- `Metric.Value`：`div`，`FONT_MONO`、`fontWeight: 600`，字号继承 `Metric.Root` 的档位。
- 使用位置：实时页音量卡（`md`）、声音分析报告卡（`sm`）、谐波详情卡（Root/Label/Hint，数值因原字号为 `fontSizeLG` 仍用 `Typography.Text` 保持视觉不变）。

### Section

```tsx
<Section.Root>
  <Section.Title>谐波</Section.Title>
  <Section.Content>…</Section.Content>
</Section.Root>
```

- `Section.Root`：`section`，`flex flex-col gap-2`；用 `useId` 生成标题 id 并设置 `aria-labelledby`（调用方显式传入的 `aria-labelledby` 优先）。
- `Section.Title`：antd `Typography.Title`，默认 `level={5}`、`margin: 0`；必须在 `Section.Root` 内使用，id 由上下文接管（不可覆盖）。
- `Section.Content`：`div`，`flex flex-col gap-2`。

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
- `value: number | null`：0–100 百分比，越界自动钳制；`orientation: 'horizontal' | 'vertical'`（默认横向；纵向柱形用于谐波）；`fill` 默认 `colorPrimary`；`track` 不传则不画轨道。
- `radius` 默认 6（纵向谐波传入 8 保持原有圆角）；`live` 开启 120ms 尺寸过渡（遵守全局 reduced-motion 降级）。
- `marker`（0–100）在横向轨道上画 2px 峰值参考线，颜色由 `markerColor` 指定（默认 `colorTextSecondary`）。
  - 使用位置：录音页实时音高条。

### LoadingState

```tsx
<LoadingState rows={8} />
```

- `<output aria-label="加载中" aria-busy="true" className="block">` + `Skeleton active`；`label`（默认「加载中」）与 `rows`（默认 6）可覆盖，其余 `output` 原生属性透传。
- 使用位置：`AppShell`（rows=8）、今日页 `LoadingView`（rows=6）。

### G2Chart

- `G2ChartProps = Omit<ComponentProps<'figure'>, 'children'> & { spec; ariaLabel; height? }`；其余 figure 属性透传（如 `aria-describedby`、`data-*`）。
- 保持 `ariaLabel` 必填；容器 `margin: 0; width: 100%`，`height` 不传时由 `style`（如 `aspectRatio`）决定；spec 引用变化会重建图表。

## 5. 业务组件与页面拆分

| 模块 | 现状 |
| --- | --- |
| `ExerciseCard.tsx` | 组合 `ExerciseMeta` / `ExerciseGuide`（含 `ExerciseSteps`、`ExerciseCheckpoint`）/ `ExerciseTimerButton`；默认导出与 `ExerciseCardProps` 不变；Checkbox `aria-label`、计时按钮 `aria-pressed`、内层 `data-state` |
| `Heatmap.tsx` | 组合 `HeatmapLegend`（`ul/li`）、`HeatmapScreenReader`（`fieldset` 隐式 `group`），`cellLabel` 抽到 `heatmap/cellLabel.ts`；`buildHeatmapSpec`/`Heatmap` 导出与 spec 输出不变 |
| `DimBars.tsx` | `DimBarRow` 独立；Progress 传 `aria-label`（落在 `role=progressbar` 节点） |
| `SpectrogramView.tsx` | 波形/声谱图容器改为 `<figure className="m-0" aria-label>`；wavesurfer 生命周期与 props 不变 |
| `HarmonicsReport.tsx` | 拆为 `harmonics/spec.ts`、`HarmonicsChart`、`HarmonicDetailCards`、`HarmonicsQuadrant`；原导出（`buildHarmonicsSpec`、`formatSignedDb`、类型与组件）重导出；象限图 `<title>/<desc>/aria-describedby` |
| `AudioAnalysisDrawer.tsx` | 拆为 `analysis/spectrum.ts`（`buildSpectrumSpec`）、`SpectrumChart`、`AnalysisReport`；`Metric`/`Section` 接入；加载态 `role=status` + `aria-live=polite` |
| `pages/RealtimePage.tsx` | 面板拆到 `pages/realtime/`：`PitchPanel`、`HarmonicsPanel`、`VolumePanel`、`SpectrumPanel`、`SpectrogramPanel`；接入 `Metric`/`FONT_MONO`；音高面板为 50–450 Hz 音区色带 + 约 10 秒滚动轨迹图（`PITCH_PALETTE`）；谐波面板为 H1–H5 电平柱图 + 发声象限 + 结论横幅 + 摘要（保留最近一次浊音帧结果到下次检测，`HARMONICS_PALETTE`）；音量面板为 10–100 dB 相对刻度 + 最近约 10 秒滚动 RMS 轨迹图（`VOLUME_PALETTE`），保留当前 RMS/峰值读数；频谱面板为 0–4 kHz ERB 感知频率轴 + 0–100 dB 相对刻度（幅度 dB + 100），浅蓝填充为逐频点峰值保持包络（每帧衰减 0.5 dB，频带膨胀 + 滑动平均平滑），红线为当前帧频谱，红点与「Hz」标签标记当前基频（`SPECTRUM_PALETTE`）；声谱面板为 100–3000 Hz ERB 纵轴 + 右侧频率刻度，Canvas 热图以 plasma 色带显示最近约 7 秒的能量（时间横向滚动、最新帧靠右），SVG 叠加红色基频折线与蓝色采样点（`SPECTROGRAM_PALETTE`） |
| `pages/TodayPage.tsx` | 11 个局部组件与 `findNextAfter`/`daySubTitle` 拆到 `pages/today/`；`LoadingView` 接入 `LoadingState` |
| `pages/RecordPage.tsx` | 拆到 `pages/record/`：`RecorderCard`、`RecordingLibraryCard`、`helpers.ts`；状态/effects/objectURL 生命周期保留在页面；音高条接入 `Meter` |

## 6. 测试与验收

- 共享原语的行为（aria、分支、样式数值）由 `test/renderer/components/ui-primitives.spec.tsx` 覆盖；业务组件新增行为并入对应能力域 spec（如 `practice-card.spec.tsx`、`realtime-monitor.spec.tsx`）。
- 新能力域需要独立 spec 时，文件名不得与任何 `src` 文件名同 stem（非影子），且 ≥40 行、≥3 个 `it`、≤450 行。
- 覆盖率：`components/**` lines/statements/functions ≥ 98%、branches ≥ 95%；`pages/**` lines 92 / statements 91 / functions 90 / branches 72。新增源文件自动进分母。
- 提交前统一跑 `pnpm check`（lint:ci + format:check + typecheck + test:audit + test:cov）与 `pnpm build`。

## 7. 与 building-components skill 的取舍

- 采纳：组合优于继承（Root/部件 + Context）、单一元素封装与原生 props 扩展、`cn`（clsx + tailwind-merge）、语义化 token、data-state/data-slot、语义 HTML + ARIA + 读屏文本、reduced-motion。
- 未采纳：`asChild`/`Slot` 与多态 `as`（当前交互控件已由 antd 提供多态与键盘行为，自建 Slot 收益低）、CVA（本仓样式来自 antd token，不用 Tailwind 变体类表）、npm 发布 / registry / 独立文档站（桌面应用内组件层）。
- 后续新增组件按本文件约定执行；若需改变约定，先更新本文件并在 PR 中说明理由。
