# R255 — 窄版底栏重做 + 在跑动画被误判「卡住了」的修复

先生原话（2026-12-26）：

> 「底栏显示不全，再优化，以更好的形式展示，能看懂，精简文字信息，采用合适元素」

随后：

> 「动画好像都停止了，修复这个问题，任务在进行的也不会转圈动画了」

本轮两件事都落在 `client.js`（宿主 `index.js` 未改），全部在独立测试端口 + 独立 headless Chrome 里验证，**没有重启、没有触碰真实 DSH 进程**。

## 一、窄版底栏重做（264px 窄卡 / 24px 底栏）

### 改前为什么「显示不全」

R254 把在跑指标带并进 24px 底栏后，一行里同时挤着：指标带 + 范围微标 + 状态计数（+ 隐藏的兼容钮）。
正常数据下 runbar 被压到 198px 左右，末尾「总134.7M」在「总」字后被 `overflow:hidden` 裁掉 —— DOM 里有、屏幕上没有。
根子是**每个指标都带一个 2 字中文标签**（子 / 速度 / 首字 / 总）+ 分隔符 + 状态计数的独立圆点，固定开销太大。

### 改成什么样

| 指标 | 可见形式 | title / aria 全称 |
|---|---|---|
| 子智能体数 | `users` 线框图标 + 数值（`2`） | 子智能体 2（1 在跑） |
| 解码速度 | `bolt` 图标 + 数值 + 7px `tok/s` 小单位 | 速度 268 tok/s |
| 平均首字 | `timer` 图标 + 数值（历史均值前面保留 `≈`，如 `≈8.4s`） | 平均首字（历史步骤均值） 8.4s（当前步精确值时给「首字耗时」） |
| 总 token | `stack` 图标 + 数值（`134.7M`） | 总 token 134.7M |

- 四枚图标统一 **8×8 viewBox 16 线框（stroke 1.6）SVG**、`aria-hidden`，不另占无障碍名字；指标数值 **9px**、单位 **7px**、tabular-nums，font-weight 600；组内 gap 2.5px，`flex:none` 不许被压缩。
- 去掉「当前在跑」四个字（保留 5px 绿色在跑点 + 2px 淡绿光环）和所有「·」分隔符；整组仍是一个 `role="group"`，`aria-label` 与 `title` 给完整一句话（如「当前在跑会话指标 R255 在跑主会话 · 子智能体 2（1 在跑） · 速度 268 tok/s · 平均首字（历史步骤均值） 8.4s ≈8.4s · 总 token 134.7M」）。
- 缺数据约定不变：子 `0`、速度 `—`（不写假 0 tok/s）、首字 `—`、总 `0`。
- 状态计数：**去掉三个独立小圆点**；红/黄/绿语义色直接落在单字「跑 / 等 / 败」上，数字跟其后（`跑1等1败1`、`跑12等3败2`），顺序仍为 跑 → 等 → 败；`title` / `aria-label` 仍给全称（「12 在跑 3 待处理 2 失败」）。
- 范围微标（`全 / 本`）`margin-left:auto` 贴最右，保持 20×14px、无边框、无实心背景、无圆角/阴影的轻量微标；两枚隐藏兼容钮（`data-scope`）与持久化不变。
- 底栏仍 **24px 高、单行 nowrap**；**没有新增任何 CSS 规则**（实测 949 条，预算 <950）。

### 实测（`test/foot-display-r255.mjs`，15/15）

夹具：A1（当前，在跑，total 134,680,179，decode 268 tok/s，历史均值首字 ≈8.4s）+ R2..R12 / W1..W3 / F1..F2 / B1..B2 / A2 / 12 个子智能体；窄卡 264px。

| 场景 | 底栏文本（可见） | runbar 自然宽 / 实占宽 | 剩余预算 | 高 / 横向溢出 |
|---|---|---|---|---|
| normal（子2 / 跑1） | `2268tok/s≈8.4s134.7M` | 147.23 / 147.23 | 62.4px | 24px / 0 |
| three（跑1等1败1） | 同上 | 147.23 / 147.23 | 27.65px | 24px / 0 |
| worst（子12 / 1035 tok/s / ≈10.0s / 999.9M / 12跑3等2败） | `121035tok/s≈10.0s999.9M` | 163.34 / 163.34 | 6.16px | 24px / 0 |
| missing（子0 / — / — / 0） | `0——0` | 80.84 / 80.84 | 128.78px | 24px / 0 |
| none（无在跑） | 不渲染指标带；状态 `等1败1` | — | 194.75px | 24px / 0 |

15 条断言：四个指标文本与图标、全称 title/aria、三态与极端宽度计数完整且不出底栏、0 裁切、范围微标外观/切换/持久化、右键菜单向上弹且在视口内、Shift+F10 开菜单与 Esc 回焦、CSS 规则 <950、底栏内无无限动画、0 pageerror / 0 console.error。

> 测试踩坑记录：一开始用 `normal` 夹具点范围微标切「本工作区」，整张卡从 DOM 消失，看似 bug。查下来是产品原有规则 —— 「本工作区」里除当前会话 A1 外只剩子智能体（不单独成行），`others === 0` 且没有等我/失败行时看板按设计收起（R237/R241 的「没有别的会话要看就收起」）。scope 切换测试改用 `three` 夹具（W1 等我 / F1 失败是热行，跨工作区仍保留），产品逻辑未动。
> 右键菜单断言最初写成「菜单底边 ≤ 底栏顶边」，实测菜单是从点击点向上展开、会盖住底栏一点；按 R241 同一口径改为「菜单顶边 < 底栏顶边 + 整体在视口内」，通过。

## 二、在跑动画停止（根因 + 修复）

### 根因：DSH 0.4 的 `openStep.firstTokenTime` 在正常步骤里全程是 null

1. **宿主源码**（`app.asar` 里 sessionStats 投影的 `projection.js`，约 offset 149206300）：
   - `step/start` → `openStep: { turn, step, startTime: event.time, firstTokenTime: null }`
   - 只有 `assistant/attempt` 事件才会重算 `assistantStreamFirstTokenTime(stream)` 并写 `openStep.firstTokenTime`；
   - 而 agent 侧（bundle 约 offset 20372650）只在请求 **error / aborted** 时 `settle("assistant/attempt", …)`；正常步骤在 `assistant/message` 直接结算关闭 openStep，首字延迟并入 `ttftMs/ttftSteps`。所以一个正常进行中的步骤，`firstTokenTime` 从 `step/start` 到结束都是 `null`。
2. **宿主插件**（`index.js` `entryOf`，R254 已确认）把它映射成 `step.firstTokenAt = 0`（`test/host.mjs` 第 25/38 行的夹具就是 `firstTokenTime: null` → `firstTokenAt: 0`）。
3. **旧 `activityOf`**（R255 修复前）：`gotFirstToken = step.firstTokenAt > 0` 为 false → `elapsed >= 240000 ? 'stalled' : elapsed >= 90000 ? 'slow' : 'thinking'`。任何正常跑过 90s / 240s 的长步骤（长思考、长输出、工具之间等待）都被判 `stalled`。
4. 行上 `data-stall="1"`（`activity.kind === 'stalled'`）命中 CSS：
   `.row[data-stall="1"]` 把点主环 / 轨道弧 / 中心核 / 冲击波 / 仪表环 / 行横扫六层 `animation:none!important`，点亮成琥珀色方框。→ 任务明明还在跑，转圈却全停，文案显示「卡住了 7m56s」。

**live 证据**：每 2s 采样 `~/.dsh/storages/session_projcache/sessions/*.json`：

- 8 个活跃会话的 `openStep.firstTokenTime` 恒为 `null`，`startAge` 在涨；
- 同一步内 `sessionStats.decodeTokens` 仍在增长（如会话 4e5e217e：`33097 → 33264`，step `1.69 → 1.70`；c88d61e4 step 61：`decodeTokens 170846 → 171686`），`session.v4.jsonl.zstd` 的 mtime 同步为 0s，证明投影是新鲜的；
- 对照早先的界面截图：10:34 同一会话的转圈正常，10:37 变成琥珀色「卡住了 7m56s」。

R254/R255 的底栏改动只动 footer，与 `activityOf` / CSS 动画无关。

### 修复

`client.js` `activityOf`：

```js
if (!gotFirstToken) {
  // R255：DSH 0.4 的 openStep.firstTokenTime 正常步骤全程是 null。
  // 「没有首字时间」≠「还没吐字」，不能凭耗时判慢/卡住。
  return { kind: 'active', ms: elapsed }
}
```

- 保留：`tools.count > 0 → 'tools'`（工具正在执行优先，长工具不误判）；有 `firstTokenAt` 且 `turnOpen === true → 'streaming'`（从首字起算）；`turnOpen === false → 'none'`；无 step/无开始时间 → `'none'`。
- 文案：`DICT` 新增 `actActive: '进行中'` / `'In progress'`；满宽行与窄版 `CompactRow` 两处 `activityLabel` 改为 `active → actActive`，去掉 `stalled` / `slow` 分支；删除不再使用的 `STALL_MS` / `HARD_STALL_MS` 及 `__test` 导出里的 `STALL_MS`（`test/bench-review.mjs` 的 `stallMs` 改为 `null`）。
- `stalled` 相关的 CSS（`[data-stall="1"]` 六层全停）与行上的 `data-stall` 属性保留为**手动测试 / 旧版兼容**，正常数据不再产生；`actThinking/actStalled/actSlow` 字典条目保留未用（`thinking` 仅剩兜底分支）。
- 语义：现在的活动状态是 **进行中 Ns / 输出中 Ns / 跑工具 Ns**。§没有可信的「卡住」信号就不报卡住——诚实好过误杀动画。若 DSH 日后在正常步骤回写首字时间，有 `firstTokenAt` 时自动恢复「输出中」精确口径。

### 验证

**单测 `test/dock.mjs`（exit 0）**：`activityOf` 契约整段重写 —— 10s / 85s / 95s / 239s / 240s / 300s 无首字时间、以及 `firstTokenAt: null` 全部必须 `'active'`；有首字+turnOpen → `'streaming'`；turn 关 → `'none'`；工具在跑（含 10 分钟长工具、×3 并发）→ `'tools'`；工具跑完仍无首字 → `'active'`。

**回退审计 `test/audit.mjs`（exit 0）**：旧 mutation「久无首字分级」替换为 `return { kind: 'active', ms: elapsed }` → 旧逻辑 `elapsed >= 240000 ? 'stalled' : elapsed >= 90000 ? 'slow' : 'thinking'`，DOCK 必须红。

**新浏览器回归 `test/anim-alive-r255.mjs`（7/7，独占端口 9488）**：假宿主 + 真实 Chrome（fx=full、窄版）。三条在跑行：`run-long`（`startedAt = now-300s, firstTokenAt=0, turnOpen=true`，模拟 DSH 0.4 正常长步骤）、`run-tools`（`tools.since=now-600s`，正在跑工具 10 分钟）、`run-stream`（`firstTokenAt=now-5s`）。

- `run-long` 行：`data-stall` 为 `null`、`data-run="1"`，副行文案「进行中 5m」，aria 不含「卡住 / 久无响应」；
- `run-stream`「输出中 6s」、`run-tools`「跑工具 10m」，均无 `data-stall`；
- 六层动画名全部生效：`dsh-pitwall-spin`（点主环）/ `dsh-pitwall-dotorbit`（轨道弧）/ `dsh-pitwall-dotcore`（中心核）/ `dsh-pitwall-dotbreath`（冲击波）/ `dsh-pitwall-spin`（仪表环）/ `dsh-pitwall-runwake`（当前行横扫）；主环 0.78s、轨道弧 1.15s、横扫 2.4s，均 `infinite`；
- Web Animations API `currentTime` 以 200ms 为间隔采 4 档：主环 `[2033.4, 2250.1, 2466.6, 2666.6]` ms（每档 +200~216ms），横扫同曲线推进 —— **不是只声明了动画，是真在跑**；
- 三条在跑行（含非当前行）全部六层齐全、无 `data-stall`。

**反假对照**：`PITWALL_CLIENT` 指向 R254 时期的备份 `client.js`（`~/.dsh/profiles/desktop/_bak-pitwall-r254/client.js`）跑同一组 → **1/7 通过、exit 1**：`data-stall="1"`、副行「卡住了 5m」、`animationName: "none"`、`currentTime: null`。证明该回归真能抓住这次 bug。

> 采样稳健性：无头 Chrome 偶发一两档不产帧（`playState` 仍 `running`、`document.timeline.currentTime` 短暂冻住），第一版固定 4 档采样因此偶发 5/7。现改为最多 10 档（200ms 一档、采到推进即止，最多 2s），并带上时间线/可见性诊断字段；连跑 3 次均 7/7，旧 client 仍稳定 6 红。整段时间线都不走才会红。

## 三、回归与测试环境说明

- 关键组（均 exit 0）：`host`、`dock`、`meta`、`audit`、`port-map`、`run-loader`（23/23，见下）、`no-head-r240`、`compact-row-r239`、`foot-slim-r241`、`run-data-accuracy-r254`（15/15）、`run-metrics-r253`（11/11）、`foot-display-r255`（15/15）、`anim-alive-r255`（7/7）、`compact-autoheight-r229`、`compact-focus-r230`；早前已绿：`intent-opt-r238`（25/25）、`review-fixes`、`acceptance`、`provider-icons-r245`、`skin-contrast`、`workspace-colors-r252`。
- **`workspace-env-r235` 抓到一个 R255 自己引入的真回归并已修**：全量第一次跑出 `24 过 / 1 失败`，失败项是「全程 0 hooks 报错、0 pageerror」，报 `Warning: Each child in a list should have a unique "key" prop ... at span at Board`。原因是本轮为了让范围微标贴右、把窄版底栏子节点改成数组 `[runBarNode, compactScopeNode]` 传入，而两个元素都没带 `key`（R254 备份里是分开的兄弟子节点，不需要 key；旧 `last-run.json` 该组 25/25）。修复：`runBarNode` 加 `key: 'runbar'`、`compactScopeNode` 加 `key: 'scope'`；单跑 `workspace-env-r235` 25/25、0 warning。
- **端口迁移（避开本机常驻服务）**：本机 `9012-9014` 被华硕奥创的常驻服务 `ArmourySocketServer.exe` / `ArmouryHtmlDebugServer.exe` 占用。`run-loader` 的第二个服务器 `startServer(PORT+2)` 报 `EADDRINUSE 9012`、`only-session-alert` 的 `PORT = 9013` 同样 `EADDRINUSE`。在复制件上换端口先验证 `run-loader` 23/23 全绿后，把 `test/run-loader.mjs` 的 `PORT` 由 9010 整体挪到 9210；`test/only-session-alert.mjs` 的 `PORT` 由 9013 挪到 9240。`port-map` 仍通过（122 组 165 端口两两不交，无孤儿）。`run-loader` 原样 23/23：六层在转、墨迹 625.8px²、最远半径 18.1px、stall（手工打属性）六层全停、lite/off 静止、皮肤/赛博不回归；`only-session-alert` 单跑通过。
- **本机环境导致的 4 组失败（均非本轮改动引入，已取证）**：
  - `test/regression.mjs`（10 条）与 `test/cyber.mjs`（11 条）：源码里硬编码 `C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js` 与 `C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/...`，本机不存在 → `ERR_MODULE_NOT_FOUND` / 启动失败；`cyber` 的 catch 直接 `process.exit(1)`。**把这两个文件原样拷到 `_scratch/verify/`、只把上述路径替换成本机 Playwright/Chrome 后**：`cyber` 通过、`regression` 10/10 通过。未改动仓库里的这两个文件。
  - `test/chevron-ink.mjs`（4/5）：断言「三角墨迹纵向 ≥ 6px」，本机 Chrome 实测恒为 5px（该断言注释写着 12px 盒子恰好 5px、门槛提到 6 留余量，旧机器 chromium-1248 下曾过）。用 R254 备份的旧 `client.js` 跑同一组结果完全相同（4/5、5px）→ 本机 Chrome 渲染差异，不是 R255 改动。
  - `test/skin-texture-r189.mjs`（23/24）：`light indigo：28px 蓝图网格可见（lap ≥ 5.5）` 实测 5.34，用旧 `client.js` 同样 5.34 → 同上，环境渲染差异。
- **`idle-active-r220` 的历史偶发（本轮顺手修掉测试口径，不是产品 bug）**：首次全量 `10 过 / 1 失败`，失败项「休眠时本插件动画全部 paused」实测 `total=11 paused=9 running=2`。用 R254 备份 client 连跑 8 次同样出现 2 次，确认是既有偶发。探针抓到那 2 个“running”是行重排时 R184 用 `el.animate` 创建的 FLIP Web Animation（`startTime:null`、`currentTime:0`，pending 状态也算 running），它们本来就不受 `animation-play-state:paused` 控制，被 `document.getAnimations()` 混进休眠断言里。修复：`test/idle-active-r220.mjs` 的 `snap()` 只统计 `CSSAnimation / CSSTransition`（休眠语义真正覆盖的那类），并单独记 `waapi` 数便于诊断；连跑 8 次全绿。
- **三组并行时序偶发的测量稳健化**（同样不是产品问题：单跑恒绿、并行才偶发）：
  - `no-head-r240` / `foot-slim-r241`：待机胶囊会被量在入场缩放中（0.955：104×32 → 99.3×30.6）。两文件都加了 `waitStableRect(sel)` —— 120ms 一档、连续两次量到同一 `宽x高` 才测，最多等 1.8s。
  - `compact-width-r215`：入场动画没落地时算出的 resizer 坐标会偏，拖拽落到别的控件上导致整组停在 `rail` 44px。加了 `waitStableNode()` 等卡片 `宽x高@left` 稳定后再开始。
  - 改后单跑各 2 轮全绿（R215 全通过 / R240 22/22 / R241 21/21）。
- `test/run-loader.mjs` 的 stall 用例仍是**手工**给行打 `data-stall="1"` 后在同一 `evaluate` 里读六层 —— 它验证的是 CSS 规则本身，仍应通过；正常数据不再进入该状态由 `anim-alive-r255` 守。
- 新测试已登记进 `tools/test-all.mjs`（SLOW）与 `tools/gen-test-table.mjs`（PURPOSE + 自动生成的测试表）。
- 独立审查：原计划派子代理做审计/设计，但两个子代理因限流（RATE_LIMIT）未返回结果；盘点、设计、实现与自审均由 lead 完成，没有独立的第三方审查结论。

### 全量结果（最后一轮，149 组）

`test/last-run.json`：**149 组 / 2339 条断言通过 / 7 组红**，其中：

| 组 | 结果 | 归类 |
|---|---|---|
| `cyber` | 0（硬编码 Administrator 路径，`process.exit(1)`） | 本机环境 |
| `regression` | 0（硬编码 Administrator 路径 + chromium-1248 路径） | 本机环境 |
| `chevron-ink` | 4/5（三角纵向 5px < 6px） | 本机 Chrome 渲染 |
| `skin-texture-r189` | 23/24（light indigo lap 5.34 < 5.5） | 本机 Chrome 渲染 |
| `compact-width-r215` | 1/8 | 并行时序偶发（拖拽时入场动画未落地，单跑「全部通过 ✅」） |
| `no-head-r240` | 21/22（待机胶囊量到 99×31） | 并行时序偶发（入场缩放 0.955：104×32 → 99.3×30.6，单跑 22/22） |
| `foot-slim-r241` | 20/21（同上） | 并行时序偶发（单跑 21/21） |

前 4 组取证见上；后 3 组在 `test-all` 的并行慢组里偶发，单独跑都能过，失败值与 104×32 的 0.955 入场缩放比例吻合，判断为「测量抢在入场动画前」。这三组与 R255 改动无关（`no-head-r240` / `foot-slim-r241` 只改了 `client.js` 底栏指标与状态计数，待机胶囊未动），未在本轮进一步改它们的时序，留给后续用「等动画 settled 再量」的方式统一修。

> 运行环境备注：本机 DSH 会话在此期间被多次重启，`test-all` 的后台进程会被一起带走（任务计划托管也收到 `^C`）。最终一轮改用 WMI `Win32_Process.Create`（父进程 WmiPrvSE）脱离 DSH 会话跑完，锁与 `last-run.json` 正常落盘；这是测试执行方式，不涉及产品进程。

## 四、已知边界

- 目前**没有**真正的「卡住」检测：客户端拿不到可信的「步骤仍在产出」信号（`openStep.firstTokenTime` 恒 null、`pendingCalls` 只能区分工具在跑），所以缺首字时间只报「进行中」。等 DSH 暴露可信的进行中 / 首字信号后再做真正的卡住识别，不能再用耗时猜。
- 首字耗时指标仍按 R254 的口径：当前步没首字时间 → 显示历史均值 `≈8.4s`；本轮未改数据口径。
- `[data-stall="1"]` 的六层全停 CSS 与 `actStalled/actSlow/actThinking` 字典条目是死代码/手动测试兼容，若日后清理须同步 `test/run-loader.mjs` 的 stall 用例。
- 本轮改动**只在工作树**（未 commit）；真实界面要生效需先生**手动重启 DSH / 重开窗口**（客户端模块缓存不会自动换；本会话没有重启/杀死任何 DSH 进程、服务或窗口）。

## 五、部署落点（R255 收尾补记：为什么「改了却没生效」）

真实界面加载的**不是**工作区 `D:\mydoc\dsh\dsh-pitwall-dsh03` 里的文件。桌面 profile 的 `package.json` 里是
`"dsh-pitwall": "file:D:/mydoc/dsh/dsh-pitwall-dsh03"` —— npm 的 `file:` 依赖在安装时是**拷贝**，
运行时读的是 `C:\Users\asus\.dsh\profiles\desktop\node_modules\dsh-pitwall\` 那份副本（它自己的 `client.js`）。
R255 期间只改了工作区、没有更新这份副本，所以即使重启 DSH / 刷新窗口，界面里仍然是旧的 `HARD_STALL_MS` 逻辑，
「卡住了 → 六层动画全停」照旧发生。这解释了「改了但动画还是停」。

已做的处理（2026-12-26 13:57）：

1. 备份旧副本到 `~\.dsh\profiles\desktop\_bak-pitwall-live-20261226-135718`；
2. 把工作区的 `client.js` / `index.js` / `docs` / `test` / `locale` / `package.json` 等按内容覆盖进
   `~\.dsh\profiles\desktop\node_modules\dsh-pitwall\`，逐文件 sha256 与工作区一致（`client.js` = `2CB28F78…`）；
3. 宿主侧 `index.js` 与已装版本本来就是同一份（R255 未改宿主），因此**不需要重启 DSH**，
   在 DSH 窗口里按 **Ctrl+R**（或关掉窗口重开）就会加载新 `client.js`。

判断是否已加载新版：底栏在跑指标应该是「图标 + 数值」（`users/bolt/timer/stack` 四枚 8px 图标），
状态计数是单字「跑/等/败」+ 数字；如果还是「子 / 速度 / 首字 / 总」文字标签，说明页面还在跑旧模块。

**线上取证（2026-12-26 14:0x）**：`dsh-client-modules` 把客户端插件按
`/plugins/??<包名>/client.js&rev=<rev>` 的组合 URL 提供，**每个 URL 只在首次 GET 时构建一次并内存缓存**
（`cache-control: immutable`），`rev` 来自文件 `mtime/ctime/size` 的 `plugin-artifact` 哈希，
只有 HMR 重建（`clientModules.rebuilt`）或宿主重启才会变。所以「改了文件 + 只刷新页面」不一定行，
得先让 rev 变。实测：当前宿主进程创建于 **14:05:33**（晚于 13:57 的部署），
按部署后算出的 rev `a149e7376a54` 请求该组合 URL 返回 **200 / 586935 字节**，
内容 **含 `actActive`、不含 `HARD_STALL_MS`** —— 也就是说真实界面现在拿到的就是修复后的代码。
（本机这台宿主在部署后重启过，所以旧窗口重开一次就应该是新版；日后改完若没重启宿主，
先按 Ctrl+R 看底栏样式判断，不行再重启 DSH。）

## 六、后续：默认 lite 档的另一个「全停」原因（R257）

R255 修的是「跑久了被 90s/240s 误判成卡住 → `data-stall` 停六层」。上线后先生仍反馈「动画还是不会动」，
排查发现**另一个独立原因**：`readFx()` 无存储时默认 `lite`（R203 起），而 lite 的 CSS 还把
`.dot::before`（主环）与 `.dot[data-run="1"] > i`（中心核）也 `animation:none` —— 默认设置下在跑点六层全停，
跟耗时无关。R257 把主环 + 中心核还给 lite（其余四层仍停，`off` 仍全关），新增 `test/lite-spin-r257.mjs` 9/9，
并同步 `run-loader` / `perf-default-r203` 口径。详见 `docs/R257-LITE-SPIN.md`。
