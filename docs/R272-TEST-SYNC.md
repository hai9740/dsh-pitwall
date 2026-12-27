# R272 — 拉取 Gitee 最新版后的浏览器测试口径同步

2026-12-27 先生「拉取最新版」：本地 `master` 从 `3107c3e` 快进到 Gitee `main` 的 `3249385`（16 个提交：R268 提醒、R269 持久化、R270 只高亮目标行、时间线进度条、R271 鲸鱼状态动画、V1a 工作区标题着色）。

这批提交来自没有 playwright 的机器（R271 文档写明「本机无 playwright，未实跑这两组」），所以拉取后本机实跑时发现一批旧测试断言已经和当前代码口径脱节——**不是功能坏了，是测试还停在旧数字/旧规则**。本轮只改测试、文档与构建号，不改 `client.js` / `index.js` 功能。

## 一、实测结果（拉取后、修正前）

| 现象 | 旧断言 | 现在实测 |
|---|---|---|
| CSS 规则数 | `< 950`（多处）、`=== 947`（R260 图例） | **982**（R268–R271 加了提醒/鲸鱼/时间线规则，V1a 又加 2 条标题色规则） |
| 窄版无限动画 | R239/R240/R243/R241/R245 断言「0 无限循环」 | 新增设计内无限动画：`.dsh-pitwall-rowalert` 提醒呼吸（≤3 行，R268/R270）、`.bio-burst-loop` 鲸鱼循环（≤3 条，R271 起 lite 也可见） |
| R252 左条 | A1 左边框透明 | A1 是当前行，deepseek 皮肤 `[data-cur="1"]` 保留选中蓝边（V1a 写明「选中行蓝边/inset 左条不动」） |
| 验收动画总量 | `acceptance` ≤30 | full/biotech、2 等等 3 跑夹具实测 **40**（新增提醒脉冲 + 等待鲸鱼） |

## 二、本轮改动（test-only）

1. **CSS 规则预算口径**：旧 `<950` 与 `===947` 统一更新为 **`<1000`**，`===947` 改为 **`===982`**；涉及
   `client-perf-r244`、`compact-row-r239`、`foot-display-r255`、`foot-legend-r260`、`foot-slim-r241`、`intent-opt-r238`、`lite-spin-r257`、`no-head-r240`、`perf-r216`、`pin-unread-r234`、`provider-icons-r245`、`run-pager-spark-r263`、`standby-capsule-r237`、`standby-perf-r242`、`workspace-label-r243`。
   实际预算 982 条（R252 原已单测 `<990`）；R268–R271 加规则后红线从 950 放到 1000，避免后续小改动误红。
2. **无限动画计数**：`compact-row-r239`、`no-head-r240`、`workspace-label-r243`、`foot-slim-r241`、`provider-icons-r245` 的「多余无限动画」过滤器放过两类设计内动画：
   - `.dsh-pitwall-rowalert`（提醒呼吸，最多 3 行，`alertPulseIds.size < 3`）
   - `.bio-burst-loop`（达成鲸鱼循环，最多 3 条，`loopIds` + `loopCount < 3`）
   上限由 `test/meta.mjs` 与源码守卫继续守；其他装饰/呼吸类仍禁止常驻。
3. **R252 当前行**：非当前行 A2/B1/B2 左边框透明；A1（当前行）保留选中蓝边，断言它不等于工作区色。
4. **R265 规则数**：三档 all 断言 982；`docs/R265-COMPACT-ANIM.md`、`docs/R271-WHALE-STATES.md` 同步注明 980→982 来源。
5. **acceptance 动画总量**：夹具实测 40，阈值由 ≤30 放到 **≤50**；`docs/SKIN-BIOTECH.md` 的「07 动画总量」同步。
6. 构建号：`2026-12-27.01 → 2026-12-27.02`（见合并后 bump 提交）。

## 三、验证

全量 `node tools/test-all.mjs`：**160 组 / 2470 条断言全绿**（含 R272 修正后的 18 组与 `unread-persist-r269` 等拉取新增组）。

抽查单项：`compact-anim-r265` 16/16、`workspace-colors-r252` 12/12、`compact-row-r239` 25/25、`no-head-r240` 22/22、`workspace-label-r243` 23/23、`foot-slim-r241` 21/21、`provider-icons-r245` 21/21、`acceptance` 9/9、`perf-r216` 15/15、`lite-spin-r257` 9/9。

构建号：`2026-12-27.01 → 2026-12-27.02`（合并后 bump；本文件与测试断言为唯一改动，`client.js` 功能逻辑不动）。

## 四、R272b — R252 偶发行高的稳定性修复（test-only）

主目录单次复核时 `workspace-colors-r252` 的检查 6 偶发红（`A1` 29.6 / `A2` 42 / ORPHAN 29.6），重跑即绿。原因是它挂载后只等 700ms 就快照：`/state` 还没到时，在跑的 `A1` 少一条副行，行高从 44 掉到约 31。改为：

- 快照前等 `A1` 的副行出现「整理测试清单」（`/state` 数据已渲染）再测量；
- 行高改用布局高度 `offsetHeight`（不受卡片入场 `transform: scale(.955)` 影响）；
- 连跑 3 次均为 44 / 44 / 31，12/12 通过。
