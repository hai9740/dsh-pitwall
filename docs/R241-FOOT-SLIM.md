# R241 — 窄版底栏极简紧凑化

## 先生原话

> 「窄版的定位当前有什么用吗？且下边还是太宽了，不够紧凑，切换按钮不需要这么板正，太拉跨了」

## 拍板三条

1. **窄版删掉「定位当前」按钮（jumpCurrent）**：窄版只显示 A/B 层几行、按紧迫度排，一屏全看得见；当前会话若不在 A/B 层压根不在列表里，该按钮无用。满宽「定位当前」一字不动。
2. **窄版底栏压薄到 ≤24px**：padding 收到 `2px 6px`、字号 9px、单行 nowrap、无换行；状态计数改极紧凑短标（语义色小圆点 + 数字 + 单字短标，如 `●1跑 · ●1等 · ●1败`），整体视觉像一条细状态带，不是工具条。
3. **范围切换去掉「按钮感」**：不要 R240 那枚 34×20px 板正方规胶囊按钮，改成与状态带融为一体的轻「全/本」微标（20×14px、无边框、无实心背景、无规整按钮轮廓，仅文字 + hover 时才轻亮，颜色跟主题 `*-primary`/`*-secondary`，`title` 写完整切换方向提示）；保留 R240 的「1 枚可见 + 2 枚隐藏兼容钮」结构（外层 `.seg`、隐藏钮原文案「本工作区」/「全部」且点击仍触发 `scopeTo`），让老测试 `[0]`/`[1]` 与按文案点击自然通过，但视觉与读屏都只有 1 枚轻量微标。

## 改动位置

| 位置 | 改法 |
|---|---|
| `client.js:530` | 仅改写现有 `.card[data-mode="compact"] .foot` 规则体（`padding:2px 6px;gap:4px;font-size:9px;line-height:1;flex-wrap:nowrap`），**0 新增 CSS 规则** |
| `client.js:3588` 附近 | 新增 `compactStatusNode`：语义色 5px 小圆点 + 数字 + 单字短标（跑/等/败，全空时「闲」），`title` 与 `aria-label` 给全称，视觉极简不丢读屏信息 |
| `client.js:5105` 附近 | 改写 `compactScopeNode` 可见微标内联样式：`20×14px`、`minHeight:0`、`border:0`、`borderStyle:none`、`borderWidth:0`、`borderRadius:0`、`background/backgroundColor:transparent`、`backgroundImage:none`、`boxShadow:none`、`opacity:.78`，hover 时抬到 `1` 并切 `--dsw-alias-brand-primary`；2 枚隐藏兼容钮原文案与 `scopeTo` 不变 |
| `client.js:5307` 附近 | 窄版 `.foot` 内联 `height:24px;boxSizing:border-box;padding:2px 6px;gap:4px;font-size:9px;lineHeight:1;flexWrap:nowrap;overflow:hidden`；右键菜单、双击复位、拖动、键盘入口全部保留 |
| `client.js:5320` 附近 | 窄版状态计数走 `compactStatusNode`；满宽原 `.badge` 全称计数包进 `React.Fragment` 一字不动 |
| `client.js:5361` 附近 | 显式 `compactFoot ? null : ...` 守卫「定位当前」，满宽按钮一字不动 |
| `test/foot-slim-r241.mjs` | 新增专项 21 条断言（端口 9347） |
| `tools/test-all.mjs` / `tools/gen-test-table.mjs` | 登记 `foot-slim-r241` 到 SLOW 与 PURPOSE |

## 底栏高度前后实测

同一夹具（264px 窄卡，`fx:lite`，`skin:deepseek`，1 在跑 / 1 等我 / 1 失败）：

| 版本 | 底栏高度 | 状态文案 | 范围切换 |
|---|---|---|---|
| 基线 R240（33ae0e4） | **32px** | `1 在跑 1 待处理 1 失败 定位当前` | 34×20px 实心胶囊，1px solid 边框，6px 圆角 |
| R241 | **24px** | `●1跑 · ●1等 · ●1败`（读屏 `1 在跑 1 待处理 1 失败`） | 20×14px 纯文字微标无框无底 |

- 有任务卡片高度：R240 `290.3px` → R241 `282.3px`（省 8px）。
- 空态卡片高度（点待机胶囊展开）：R240 `67px` → R241 `59px`（底栏薄了 8px）。
- 264px 宽下 `scrollWidth - clientWidth = 0`，单行 `nowrap`、`9px`、0 溢出。

### 「定位当前」删窄留满的理由

窄版按紧迫度排 A/B 层，一屏全看得见；若当前会话不在 A/B 层，它压根不在列表里，按钮点了也定位不到（满宽才有「当前会话不在当前筛选里」的提示与全列表滚动定位）。满宽保留完整按钮与 `jumpToCurrent` 高亮逻辑，一字不动。

### 微标去按钮感实现

不新增 CSS 规则（CSS 规则数硬红线 `<950`，基线实测 949），用内联 style 压掉 `.seg button` 与 `[data-skin]` 皮肤规则给的背景、边框、圆角和 `min-height:18px`：实测 computed `borderStyle:none`、`borderWidth:0px`、`borderRadius:0px`、`backgroundImage:none`、`backgroundColor:rgba(0, 0, 0, 0)`、`boxShadow:none`、`w:20px`、`h:14px`、`fontSize:9px`、`color:rgb(20, 118, 255)`（主题 `--dsw-alias-brand-primary`），`opacity:.78` → hover `1`。仍保留 `data-scope-toggle="1"`、`data-on`/`aria-pressed`、完整 `title` 与键盘焦点可达。

## 老测试适配清单（统筹逐项拍板：验证目的不降级，只把断言更新到新规格）

| 文件:行（适配后） | 适配内容 | 目的保留 |
|---|---|---|
| `test/intent-opt-r238.mjs:239` check10 | 改验紧凑状态短标：run/wait/fail 各有语义色点 + 数字 + 单字，`title`/`aria-label` 含「在跑/待处理/失败」全称 | 状态计数存在且准确 |
| `test/intent-opt-r238.mjs:249` check11 + `:262` check11b | 窄版无「定位当前」；切满宽验按钮存在、title 含「滚到当前会话」且点击高亮当前行 | 入口不丢，位置按新规格在满宽 |
| `test/no-head-r240.mjs:257` check5 | `savedPx` 区间 `>=36 && <=50` → `>=36 && <=56`（334.3→282.3，省 52px） | 相对 R239 显著省高 |
| `test/no-head-r240.mjs:266` check7 | 改验底栏 ≤24px 单行 + 紧凑状态短标（title 全称）+ 无「定位当前」+ 1 枚可见无框无底 ≤22px 微标 | 无表头 + 底栏承接全部入口 |
| `test/review-fixes.mjs:275` | `toggleW` 区间 `>=30 && <=36` → `>=16 && <=24`（现 20px），保留 `toggleOverlap===0` | 微标不溢出、与计数不重叠 |
| `test/standby-capsule-r237.mjs:185` check4a | 空态卡高下限 `60` → `50`（上限 175 不动，实测 59px） | 紧凑小卡片、不塞空白 |
| `test/compact-row-r239.mjs:293` check19 | 可见切换钮 `30–36px` → `16–24px` 轻量微标，隐藏兼容钮断言不变 | 1 枚可见 + 2 枚兼容钮 |
| `test/scroll-body.mjs:228` 第 24 条 | 窄档溢出时表头 `>0 && <60` → 断言 `headNull===true && headH===-1`（无 `.dsh-pitwall-head`） | 上方不挤占内容区 |
| `test/reading-ready-r233.mjs:107` 第 2 条 | 同步提示态卡高 `s0.h > 80 && <=175` → `>=50 && <=175`（实测 67px） | 紧凑骨架、不塞空白 |

自然兼容（无需改）：`test/compact-focus-r230.mjs:292` 的 `footH >= 24`（本轮精确 24px）、`test/no-head-r240.mjs:250-252` 与 `:307` 的 `footH <= 34`、`test/intent-opt-r238.mjs:313` 满宽含「定位当前」、`test/standby-capsule-r237.mjs` 胶囊 104×32、`test/perf-r216.mjs:81` CSS 规则 `<950`。

## 测试与实测

- 专项 `test/foot-slim-r241.mjs`，独占端口 **9347**（跑前 `Get-NetTCPConnection -LocalPort 9347 -State Listen` 确认空闲），**21 条断言全绿，真实 exit code = 0**。
- 覆盖：≤24px 单行不溢出、窄版无「定位当前」/满宽有且点击高亮、紧凑状态计数与语义色点、微标 computed 无框无底 ≤22px 与 hover 轻亮、切换 showAll 持久化、隐藏兼容钮 `[0]`/`[1]` 与文案点击、右键菜单完整向上弹在视口内、双击复位、拖动改位置不误触、A/B 层与无表头、R237 待机胶囊、CSS 规则 `<950`、0 pageerror、0 hooks 报错、0 无限循环动画。
- 反假对照：基线 `HEAD:client.js` 副本经 `PITWALL_CLIENT` 跑，**7 条关键断言变红**（2/4/5/6/7/8/11），exit code = 1；基线底栏 32px、切换钮 34×20px 实心带边框、窄版仍有「定位当前」。
- 全量回归矩阵（每个占端口组跑前逐个查端口空闲，全部 exit code = 0）：`foot-slim-r241` 21/21、`intent-opt-r238` 25/25、`no-head-r240` 22/22、`review-fixes` 全过、`standby-capsule-r237` 22/22、`compact-focus-r230` 全过、`compact-row-r239` 25/25、`scroll-body` 全过、`reading-ready-r233` 全过、`perf-r216` ALL PASS（rules=949<950）、`hooks-order-r232` 30/30；离线组 `audit` 37/37、`meta`、`doc-health`、`port-map`、`dock`、`smoke`、`events`、`statemap-fields` 全过。
- CSS 规则数：**949**（未新增规则，仅改写现有规则体）。
- 效果图（`%TEMP%\r241-shots\`，不入 git）：
  - ① 窄版无表头 + 细底栏同屏：`%TEMP%\r241-shots\01-compact-slim-foot.png`
  - ② 底栏右键菜单：`%TEMP%\r241-shots\02-foot-menu.png`
