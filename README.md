# 声音训练 · 12 周个人计划（本地桌面版）

一个只在本机跑的桌面应用：每天给你 4-7 个 3-5 分钟的练习，勾选打卡、录音存档、每两周复评并按弱项重排路线。

技术上是 **Electron + React 19 + Vite + shadcn/ui + Tailwind CSS 4 + TanStack Router/Store** 的桌面程序（shadcn/ui 与 Radix 管控件与可访问交互，Tailwind 管布局骨架，AntV G2 与自绘 SVG/Canvas 管图表，TanStack Router 管路由、TanStack Store 管状态），没有账号、没有云、没有上传。音频与打卡记录全部写在 Electron 的用户数据目录里，都是明文。

> 面向跨性别嗓音女性化训练。这是自我训练工具，不是医疗设备，也不能替代言语治疗师（SLP）。

---

## 怎么开始

```bash
pnpm install     # 首次；需要 Node >= 22.19（本机 v22.19）与 pnpm 10
pnpm dev         # 开发模式，弹出应用窗口（渲染进程热更新）
```

日常使用（不开发时）：

```bash
pnpm build                    # 产物到 apps/desktop/out/
cd apps/desktop && npx electron .   # 启动已打包的程序
```

第一次进去点「去做基线」。

> **本机注意**：如果启动后报 `Cannot read properties of undefined (reading 'whenReady')`，说明环境里带着 `ELECTRON_RUN_AS_NODE=1`（这让 Electron 退化成一个普通 Node）。先 `unset ELECTRON_RUN_AS_NODE`（PowerShell：`Remove-Item Env:ELECTRON_RUN_AS_NODE`）再启动。

---

## 第一次的三步

**第一步 · 基线（约 10 分钟）**
去「复评」页，照固定文本念一遍并录音（在「录音」页，选「基线 / 复评」，边录边能看到实时音高）。**录音必须保存到录音库后才能提交**：评估记录会绑定这段音频，没录或没保存时提交按钮是禁用的（鼠标移上去显示禁止光标，并弹出提示说明还缺什么）。然后填 5 个自评；习惯说话音高不用手填，保存录音后自动取这段录音实时音高的中位数（仅 60–400 Hz 有效），鼠标移到读数上能看到完整计分规则。提交。

**第二步 · 生成路线**
提交后立刻生成 12 周、60 个训练日的日程。分数越低的维度，在后续练习里权重越高。

**第三步 · 每天打卡**
「今日」页按顺序做，每个练习可以点「计时」，时间到自动打勾。做完写一行备注（闷 / 挤 / 疼 / 气顺）。

---

## 每 2 周复评

第 2、4、6、8、10、12 周各做一次复评（同样那段文本、同样设备、同样房间）。每次复评都要新录一段并保存到录音库，提交后：

- 今天及以后的练习按新分数重排
- 已打卡的历史保持原样，不会被改写
- 「进度」页会显示五维分数的升降，以及逐日明细表
- 「复评历史」的「试听」列可以直接试听该次评估绑定的录音，播放方式与录音库表格一致（点播放、底边拖动进度、一次只播一条）

> 绑定关系是保护性的：被某条评估记录引用的录音不能删除——录音库里该行的「删除」按钮直接禁用，复评页「删除重录」同样禁用，鼠标移上去用 tooltip 说明被哪次评估引用。

---

## 界面

- 左侧菜单五个页面：今日 / 进度 / 复评 / 录音 / 设置；顶栏常驻四项统计（周次 / 连续 / 今日 / 总进度）
- 外观三档：浅色 / 深色 / **跟随系统**（默认），顶栏右侧按钮或「设置 → 外观」都能即时切换，选择会记住

---

## 目录结构

    voice-training/                     pnpm workspace + Turborepo
      apps/desktop/                     @vt/desktop —— Electron 应用
        electron.vite.config.ts         main / preload / renderer 三份构建
        src/main/index.ts               窗口与生命周期（启动时迁移老数据）
        src/main/ipc.ts                 与渲染进程通信的全部 IPC
        src/main/storage.ts             数据路径、迁移、原子写、state 备份、录音读写
        src/preload/index.ts            唯一桥：window.vt
        src/renderer/src/
          main.tsx                      ThemeProvider → RouterProvider
          components/AppShell.tsx       ProLayout 外壳：侧栏导航 + 页头统计 + 主题切换
          theme/                        明暗三档、antd token、分类色（唯一入口 index.ts）
          pages/*.tsx                   五个页面（PageContainer + ProTable）
      packages/shared/src/index.ts      @vt/shared：数据模型 + IPC 契约（纯类型）
      packages/core/src/                @vt/core：47 个练习 + 五阶段 + 排程算法 + 派生统计 + 基频检测
      AGENTS.md                         工程约定（改代码前先看）
      训练手册.md                        方法论、每个练习为什么这么练、安全红线

数据不在仓库里，在 Electron 的用户数据目录（本机 `%APPDATA%\voice-training`）：

    data/voice-training.db    全部打卡与评估记录（SQLite 数据库，可用「导出全部数据（JSON）」备份）
    recordings/W01/...        按周分目录，文件名带日期与类型

---

## 数据与隐私

- 桌面应用，不监听任何端口，不用浏览器打开，没有统计上报。
- 录音与打卡不经过任何外部服务，全部落在本机用户数据目录。
- **想备份**：复制整个 `data/` 与 `recordings/`，或点「设置 → 导出全部数据（JSON）」。
- **开发阶段数据格式**：状态保存在 SQLite 数据库 `data/voice-training.db`（规范化拆表）；旧版本的 `data/state.json` 不再导入，如需重来可在设置页「初始化所有数据」。

---

## 常见问题

**麦克风不给权限 / 没有音高数字**
先看「实时音高」那行有没有数字。没有就是没拿到麦克风，点「开始录音」会弹错误提示。拿到之后正常说话应该在 100-250 Hz 之间跳动。

**改练习内容 / 加自己的练习**
编辑 `packages/core/src/curriculum.ts`：`EX` 数组里每一项就是一个练习（id、分类、等级、时长、标题、为什么、步骤、检查点）。开发模式下改完即热更新；打包版需要重新 `pnpm build`。已经生成的日程里存的是练习 id，改文案会立刻生效；删掉某个 id 会让历史日程里那一项显示为空 —— 别删，改 `lvl` 或 `min` 更安全。

**日历上今天显示「休息」**
训练日默认周一到周五。去「设置」调整训练日，保存时会重排今天及以后的日程。

**中文乱码**
应用内不会乱码。若在终端里看到乱码，是控制台代码页问题（GBK），与数据无关。

**渲染进程报 `window.vt is undefined`**
preload 没加载成功。用 `pnpm dev` 启动而不是直接跑 `src/main/index.ts`，或用 `pnpm build` 后的产物。

---

## 开发

```bash
pnpm dev            # 开发（热更新）；Vite 开发服务器在 http://localhost:8088
pnpm build          # 生产构建到 apps/desktop/out/
pnpm typecheck      # 三个包各自 tsc，提交前必过
pnpm lint           # ESLint（每包一个 config，公共段在 eslint.base.mjs）
pnpm test           # vitest run
```

单包操作：`pnpm --filter @vt/core test`、`pnpm --filter @vt/desktop build`。
工程约定（目录、主题、shadcn、数据红线、提交流程）见 **AGENTS.md**；设计系统与组件约定见 **docs/design-system.md** 与 **docs/components.md**。
