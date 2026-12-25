# 声音训练 · 100 天训练日路线（本地桌面版）

一个只在本机跑的桌面应用：每轮 100 个训练日，每天给你 4-7 个 3-5 分钟的练习，勾选打卡、录音存档、复评后按弱项滚动排下一天。

技术上是 **Electron + React 19 + Vite + shadcn/ui + Tailwind CSS 4 + TanStack Router/Store** 的桌面程序（shadcn/ui 与 Radix 管控件与可访问交互，Tailwind 管布局骨架，AntV G2 与自绘 SVG/Canvas 管图表，TanStack Router 管路由、TanStack Store 管状态），没有账号、没有云、没有上传。音频与打卡记录全部写在 Electron 的用户数据目录里，都是明文。

> 面向所有想把声音练得甜美、自然、女性化的人。这是自我训练工具，不是医疗设备，也不能替代言语治疗师（SLP）。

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
pnpm --filter @vt/desktop run pack:dir   # 可分发目录版：apps/desktop/release/win-unpacked/声音训练.exe
```

第一次进去点「去做基线」。

> **本机注意**：如果启动后报 `Cannot read properties of undefined (reading 'whenReady')`，说明环境里带着 `ELECTRON_RUN_AS_NODE=1`（这让 Electron 退化成一个普通 Node）。先 `unset ELECTRON_RUN_AS_NODE`（PowerShell：`Remove-Item Env:ELECTRON_RUN_AS_NODE`）再启动。

---

## 第一次的三步

**第一步 · 基线（约 10 分钟）**
去「复评」页，照固定文本念一遍并录音（边录边能看到实时音高）。**录完点提交，应用自动保存录音并绑定到这次评估**；没录或没测到有效音高时提交按钮禁用并说明原因（鼠标移上去显示禁止光标，并弹出提示说明还缺什么）。再填 5 个自评；习惯说话音高不用手填，录完自动取这段录音实时音高的中位数（仅 60–400 Hz 有效），鼠标移到读数上能看到完整计分规则。提交。

**第二步 · 生成路线**
提交后生成第 1 个训练日的练习（只排到当前待完成的那一天）。分数越低的维度，在后续练习里权重越高。

**第三步 · 每天打卡**
「今日」页按顺序做，每个练习可以点「计时」，时间到自动打勾。做完写一行备注（闷 / 挤 / 疼 / 气顺）。

---

## 复评与滚动推进

当天练习全部勾完才能提交复评（同样那段文本、同样设备、同样房间），每次复评都要新录一段并保存到录音库。提交后：

- 今天定格为第 N 天（保持已完成），只排下一天；下一天的练习按最新分数生成
- 没做复评就不推进：明天仍是第 N 天，练习项与时长原样沿用
- 同一天再次提交会覆盖当天那条评估与录音
- 提交基线当天就进入第 1 天；没完成就顺延到明天并占用一天的休息额度；一周内未完成天数超过设置的每周休息天数，本轮失败并清空本轮数据重新基线
- 每周休息天数（1-6）与每次时长在设置里改，下周一才生效，页面会提示生效日期
- 做满 100 天并复评后可主动进入下一轮，分数沿用、不强制基线
- 「进度」页显示最近一年的打卡热力图、五维分数升降与逐日明细；「复评历史」的「试听」列可直接试听该次评估绑定的录音

> 绑定关系是保护性的：被某条评估记录引用的录音不能删除——录音库里该行的「删除」按钮直接禁用，复评页「删除重录」同样禁用，鼠标移上去用 tooltip 说明被哪次评估引用。

---

## 界面

- 左侧菜单五个页面：今日 / 进度 / 复评 / 录音 / 设置；顶栏常驻三项统计（总进度 = 当前第几天 / 100、休息日不计入；连续 / 今日）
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
      packages/core/src/                @vt/core：47 个练习 + 六阶段 + 100 天滚动排程 + 派生统计 + 基频检测
      AGENTS.md                         工程约定（改代码前先看）
      训练手册.md                        方法论、每个练习为什么这么练、安全红线

数据不在仓库里，在 Electron 的用户数据目录（本机 `%APPDATA%\voice-training`）：

    data/voice-training.db    全部打卡与评估记录（SQLite 数据库，可用「导出全部数据（JSON）」备份）
    recordings/R01/W01/...    按「轮 → 周」分目录，文件名带日期与类型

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
去「设置」调整「每周休息几天」（1-6，默认 2）与每次时长；设置保存后下周一才生效，已完成的训练日不会重排。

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
