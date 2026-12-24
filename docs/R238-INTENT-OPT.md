# R238：窄版意图优化（紧迫度排序 / 底栏瘦身收纳 / A·B 轻分界）

## 1. 先生目的与已拍板的三项

- 先生原定位：「窄版的目的就是作为 dsh 原版对话列表的补充，将正在进行的任务和需要用户看和介入的对话以合适的方式展示」+「还可以显示 1 小时内的对话，以单行紧凑显示」+ 空闲收成胶囊待机态（R237 已上线）。
- 本轮只做三项，**不做副标题裁剪**：
  1. **① 紧迫度排序**：窄版 A 层明确按「等我（等得越久越靠前）→ 失败 → 在跑 → 未读完成」排，最该先生介入的永远第一条；满宽排序一字不动。
  2. **② 窄版底栏瘦身**：`mode === 'compact'` 底栏只留状态计数（在跑/待处理/失败/空闲）+「定位当前」+ 必要异常提示（连不上宿主/需刷新）；「已归档 / 回收站 / 换肤 / 隐藏恢复」等低频管理入口收进表头右键菜单，一个功能都不删，只换位置。
  3. **③ A/B 层轻分界**：A 类重点完整行与 B 类「1 小时内」紧凑单行之间，加极细分隔线 + 极小标「最近 1 小时」（en `Last hour`），一眼分清「必须处理」与「只是最近聊过」。

## 2. ① 紧迫度排序函数

`client.js` 顶部（紧随 `compactTierRows`）新增纯函数 `sortCompactUrgent(rows)`，并在 `__test` 导出；`compactTierRows` 返回 `{ a: sortCompactUrgent(a), b }`，仅窄版 A 层生效，B 层仍按 `allRows` 原时间近远顺序。

| 档位 | 排序键 | 理由 |
|---|---|---|
| `wait` | `waitMs` 降序；相同或缺失时 `at` 升序（等得久 / 旧请求在前），再按入参下标稳定兜底 | 等得越久越该先生介入 |
| `fail` | `at` 降序（最新失败在前） | 刚炸的先处理 |
| `run` | 稳定保持入参次序（即 `buildRows` 的 `prevOrder` 用户最近操作序） | 尊重最近切换次序，不因时间戳抖动让正在跑的会话乱跳，也与满宽列表视觉更连贯 |
| `done`（原版未读完成） | `at` 降序 | 最新达成先读 |

- 实现用 `rows.map((row, i) => ({ row, i }))` 装饰下标后排序，只保留 A 类四态（非 A 过滤掉），**不修改入参数组**，排序后再 `map` 回原对象引用。
- 满宽共用 `rows.sort`（`phaseRank + prevOrder + at`）**未改**；满宽里「未读完成」权重 `1.5` 仍排在「在跑」之前，与窄版 A 层「done 垫底」形成明确差异，由新专项第 20 条守住。
- 选择「run 保持入参次序」而非 `at` 升序，是为了避免正在持续输出的会话因 `updatedAt` 刷新而在窄版里频繁换位置；等/失败/完成都有明确「越新/越旧越急」的语义，唯独在跑只需稳定。

## 3. ② 底栏瘦身与管理入口收纳映射

新增 `const compactFoot = mode === 'compact'`（Board 顶部 hooks 区之后），底栏 `.foot` 在窄版下只渲染核心状态计数（`.badge`）、`jumpCurrent`（「定位当前」）与异常状态提示（`offline`「连不上宿主」、`staleBadge`「需刷新」）。异常状态是「需知晓的状态」而非管理入口，故保留；窄版底栏实测单行 30px，空态卡高 117px（R237 原 145px，更贴合内容）。

| 原窄版底栏入口 | 现位置（仅 `mode === 'compact'`） | 类名 / 文案 / title / 回调 |
|---|---|---|
| `◐ 换肤`（循环切皮肤） | 表头右键菜单「管理」分区首项 | `.dsh-pitwall-skin`，`◐`，`title/aria-label = t('menuSkin') + ' · ' + 当前皮肤名`，原 `SKIN_LIST` 循环 + `setSkin` + `localStorage`；另有皮肤九宫格可选具体皮肤 |
| `已归档 N · 取消归档` | 菜单「管理」分区 | `.dsh-pitwall-more.dsh-pitwall-archived`，`title/aria-expanded/aria-label` 原样，调 `toggleArchivePanel` |
| `回收站 N · 全部还原` | 菜单「管理」分区 | `.dsh-pitwall-more.dsh-pitwall-trash`，原样，调 `toggleTrashPanel` |
| `已隐藏 N · 恢复` | 菜单「管理」分区（有隐藏时才出现） | `.dsh-pitwall-more`，`title = t('hiddenRestoreHint')`，调 `restoreHidden` |
| `其他工作区 N` | 菜单「管理」分区（条件出现） | `.dsh-pitwall-more`，调 `scopeTo('all')` |
| `撤销` | 菜单「管理」分区（瞬时） | `.dsh-pitwall-more.dsh-pitwall-undo`，原 `undo.restore()` + `setUndo(null)` |
| `↑` 回顶 / `↓ 分组` / `今日完成` / `周期` / `token` | 窄版不渲染（均为瞬时或满宽统计入口） | 不删功能；满宽全部保留 |
| `在跑/待处理/失败/空闲` + `定位当前` + `连不上/需刷新` | 窄版底栏保留 | `.badge` / `.jump` / `.stale` 原样 |

- 菜单项统一 `role="menuitem"` 并调用 `closeMenu()` 归还焦点到菜单打开者；中小型菜单样式复用 `.dsh-pitwall-menu > button`，**0 新增 CSS 规则**。
- 满宽底栏与满宽表头菜单**完全保持原样**（`compactFoot ? null : ...` 分支）。
- 配套修正：`archiveOpen`/`trashOpen` 的 document `pointerdown` 外点监听增加 `.dsh-pitwall-menu` 与 `.dsh-pitwall-head` 排除，避免右键表头开菜单时误把归档弹层先关掉（只影响窄版从菜单开关弹层；满宽底栏按钮不走菜单，行为不变）。
- `audit.mjs` 的 `from` 锚点 `chipCounts.run > 0 && atGroup === ''` 保持原字面；窄版额外用 `compactFoot && chipCounts.run > 0 && atGroup !== '' ? runBadgeNode : null` 保证分组提示出现时仍显示核心「在跑」计数且不重复。

## 4. ③ A/B 层轻分界与 CSS 预算

- `grouped` 构造（compact 分支）：`const firstB = narrowItems.findIndex((it) => it.compactRow === true)`，若 `firstB > 0` 则 `grouped.splice(firstB, 0, { kind: 'sep' })`；只有 A 或只有 B 时不插分界。
- 渲染复用 `.dsh-pitwall-group` + `.dsh-pitwall-glabel` 样式，挂 `data-compact-sep="1"`、`role="presentation"`，内联 `border-top: 1px solid var(--dsw-alias-border-l2,var(--pw-tint-line))`、`padding: 3px 8px 0`、`margin-top: 2px`、`font-size: 9px`、`line-height: 13px`、`opacity: .8`；文字取 `t('compactRecent')`（`DICT.zh='最近 1 小时'` / `DICT.en='Last hour'`）。
- **新增 CSS 规则数 = 0**，实测 `sheet.cssRules.length = 949 < 950`（`perf-r216` 红线）；分界实测高 17px（≤20px），配色继承主题令牌不写死，无新增 rAF / 无限动画。
- R237 待机态保持：无任务仍 104×32 胶囊、点击展开、有任务自动展开、四角与右键仍可用；空态卡由 145px 降到 117px。

## 5. 测试、端口与实测

- 新增 `test/intent-opt-r238.mjs`，独占端口 `9317`（`Number(process.env.R238_PORT || 9317)`，全仓库无占用）；已注册到 `tools/test-all.mjs` 的 `SLOW` 与 `tools/gen-test-table.mjs` 的 `PURPOSE`。
- **24 条断言覆盖**：R237 待机→展开→有任务自动展开；A 层精确顺序 `W_LONG → W_SHORT → F1 → R1 → D1`；A/B 分界与 17px 高度；B 层紧凑单行；纯函数 `sortCompactUrgent`/`compactTierRows` 顺序、不修改入参、缺 `waitMs` 兜底、DICT 双语；窄版底栏单行仅计数+定位当前；菜单「管理」分区各入口存在/点击弹出归档面板/换肤生效/隐藏恢复；只有 A 或只有 B 无分界；满宽底栏与满宽排序不变；CSS 规则 <950、0 pageerror、0 hooks 报错。
- **新专项 exit 0（24/24）**。
- **反假对照**：`git show HEAD:client.js` 副本经 `PITWALL_CLIENT` 跑新专项 **exit 1**，关键断言变红：第 2 条 A 层顺序（基线 `[W_LONG,W_SHORT,F1,D1,R1,B1,B2]`）、第 3/5 条 A/B 分界（`null`）、纯函数 `T.sortCompactUrgent is not a function`。
- **全套 20 组串行回归全部 exit 0**（含 `node --check client.js` exit 0）：

| 组 | exit | 组 | exit |
|---|---|---|---|
| `intent-opt-r238` (9317) | 0 (24/24) | `standby-capsule-r237` (9307) | 0 (22/22) |
| `compact-focus-r230` (9233) | 0 | `compact-autoheight-r229` (9190) | 0 |
| `period-compact` (8987) | 0 (10/10) | `perf-r216` (9161) | 0 (rules=949) |
| `hooks-order-r232` (9259) | 0 (30/30) | `done-clear-r222` (9174) | 0 |
| `unread-native-r227` (9178) | 0 | `corner-dock-r231` (9247) | 0 (30/30) |
| `esc-corner-r236` (9299) | 0 (21/21) | `reading-ready-r233` (9267) | 0 |
| `pin-unread-r234` (9277) | 0 | `workspace-env-r235` (9288) | 0 (25/25) |
| `smoke` | 0 | `jitter` | 0 |
| `port-map` (8993) | 0 | `meta` | 0 |
| `doc-health` | 0 | `audit` | 0 (37/37) |

## 6. 老测试冲突与适配清单（统筹代理拍板，均不删功能、不放宽标准）

| 文件 | 行号 | 原断言/操作 | 适配（只换入口路径 / 承认瘦身高度） |
|---|---|---|---|
| `test/compact-autoheight-r229.mjs` | 9、163、170、226（点击现 164/171/227） | 窄版直接 `page.click('.dsh-pitwall-archived')` 开关归档弹层 | 导入 `contextMenu`；每次点击前补 `contextMenu(page.locator('.dsh-pitwall-head').first())`，3 处点击与后续高度断言一字未改 |
| `test/period-compact.mjs` | 8、116–125 | `check('底栏有常驻换肤入口 ◐', ...)` 依赖底栏 `.dsh-pitwall-skin` | 先右键表头打开菜单，再验 `.dsh-pitwall-menu .dsh-pitwall-skin` 的 `text==='◐'` 与 `title` 非空（标准不降级），并点击验 `storeSkin/nodeSkin === 'deepseek'` |
| `test/standby-capsule-r237.mjs` | 184–186 | 空态窄卡 `h >= 120 && h <= 175`（原「约 145px」） | 底栏瘦身使空态降到 117px；按拍板 A，下限 120→105、上限 175 不动，描述同步为「底栏瘦身后空态约 117px（≤175px 紧凑）」；其余 21 条不动 |

## 7. 效果图与边界

- 真机效果对比图（待机胶囊 → 有任务展开后三项优化同屏）：`C:\Users\Administrator\AppData\Local\Temp\r238-shots\r238-shots.png`（不入 git）。
- 菜单收纳态证据：`C:\Users\Administrator\AppData\Local\Temp\r238-shots\r238-menu.png`。
- 未改 `BUILD`/`HOST_BUILD`，未跑 `test-all.mjs`/`finalize.mjs`/`bump-build.mjs`，未调 `plugin_manager`，未重启 DSH。本轮仅修改本 worktree 内 `client.js`、新专项与上述 3 处老测试适配、tools 注册与本文档。
