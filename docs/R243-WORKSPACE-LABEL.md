# R243 — 窄版 A 层标题行尾显示工作区名极淡微标

> ⚠️ 2026-12-25：先生认为「把工作区名放后面有点 low」，已由 **R247 改为覆盖在对话行右上角的小标签**（仍只 A 层、B 层不显示）；本文关于行尾内联微标的描述仅保留为当时记录，最新样式以 `docs/R247-WORKSPACE-TAG.md` 为准。

## 一、先生原话与拍板选型

先生：「以合适的元素形式在窄版的对话上显示工作区名」，并选定 **「标题行尾极淡微标」**。

- **仅窄版 A 层重点行**（`CompactRow` 的 `run / wait / fail / done` 未读）在 `.ttlrow` 标题行尾跟一段工作区名极淡微标；
- **B 层 1 小时内紧凑行不显示**，保持「点 + 标题 + 相对时间」纯粹；
- 与 R241「全/本」微标同一审美语言：无边框、无实心背景、无按钮感、不挤副行、不增加行高；
- **0 新增 CSS 规则**（R242 后实测 `sheet.cssRules.length = 949 < 950`）。

## 二、数据来源与 `sameWorkspaces` 补 `title`

直接复用 R235 已订阅的 `useWorkspaces((snapshot) => snapshot, sameWorkspaces)`，按 `sessionIds` 反查该会话所属工作区（0.4 会话归属以 `sessionIds` 为权威），**不额外发请求**：

- `client.js:1294` 新增纯函数 `workspaceNameOf(snapshot, sessionId, cwd)`：先遍历 `snapshot.items`，找 `sessionIds` 含 `sessionId` 的项，返回 `title.trim()`；没有则按 `cwd` 回退匹配最长 `path`（与 `workspaceScopeOf` 同口径，兼容老测试桩无 `sessionIds` 的情形），仍查不到返回 `null`。**不改 `workspaceScopeOf` 既有行为。**
- `client.js:1246` 在 `sameWorkspaces` 的 `items[]` 相等判断中补 `x.title !== y.title`：否则改工作区名时选择器会因内容「相等」而复用旧引用，窄版微标不刷新。
- `client.js:5329` 调用 `CompactRow` 时透传 `workspaceSnapshot`；`CompactRow` 内仅 A 层计算 `wsName` 与 `shortWorkspaceLabel(wsName)`。
- `workspaceNameOf`、`shortWorkspaceLabel` 已加入 `__test` 导出。

## 三、微标元素规格

```js
h('span', {
  className: 'dsh-pitwall-wslabel', key: 'sk-wslabel', title: wsName,
  style: { fontSize: '8.5px', lineHeight: '1',
    color: 'var(--dsw-alias-label-secondary,#8a8f98)', opacity: '.62',
    border: '0', background: 'transparent',
    whiteSpace: 'nowrap', flex: 'none', marginLeft: '4px',
    overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '54px', fontWeight: '400' },
}, wsShort)
```

- 插入位置：`.ttlrow` 内 `.ttl` 之后（A 层无 `.time`，B 层无微标，两者互斥，不影响 R219 时间 span 的前驱断言）。
- 截断：`shortWorkspaceLabel` 按字符取前 6 字，超出末尾补 `…`；`maxWidth: 54px` + `text-overflow: ellipsis` 双保险，8.5px 字号下长名实测 `width = 51.6~54px`。
- 完整名走三处：微标自身 `title`、行 hover `title`（`detailText` 追加 `\n工作区：完整名`）、行 `aria-label`（追加一段 `工作区 完整名`，**只念一次**，微标本身不设 `aria-label` / `aria-hidden`，读屏口径统一由行 `aria-label` 承载）。
- 查不到工作区名时 `wsShort === ''` → 不渲染该 span、不留空占位、不挤标题、不报错。

## 四、A/B 层边界与老测试适配清单

| 边界 | 处理 | 老测试影响 |
|---|---|---|
| A 层（`run/wait/fail/done` 未读） | 标题行尾追加 1 枚 `.dsh-pitwall-wslabel`，不改 `.sub` / padding / height | `compact-row-r239` 的 FORBIDDEN 清单不含此类；A 层行高仍 44 / 31px，全部原断言通过 |
| B 层（1h 内） | `isB` 时 `wsName` 直接为 `null`，不渲染微标 | `compact-row-r239` B 层单行 19.6px、`time-label-r219` 前驱选择器均不受影响 |
| 无 `useWorkspaces` prop / 空或异常快照 | `workspaceNameOf` 返回 `null` | `workspace-env-r235` 的 `sameWorkspaces` 断言（相同 true / items 变短 false）仍通过 |
| R240 无表头 / R241 细底栏 / R237–R242 待机胶囊 | 一字未动 | 对应专项组全绿 |
| 满宽 `Row` | 一字未动 | 无影响 |

**老测试冲突清单：无**（0 处需要改老断言）。

## 五、专项测试与实测

`test/workspace-label-r243.mjs`（**独占端口 9367**，`Number(process.env.R243_PORT || 9367)`，**23 条断言**）已登记到 `tools/test-all.mjs` SLOW 与 `tools/gen-test-table.mjs` PURPOSE。

覆盖：A 层四类行微标位置与 computed 实测（`8.5px`、`opacity 0.62`、主题 `rgb(154,160,166)`、边框 `0px`、底色透明、`maxWidth 54px`、无按钮感）；短名原样 / 长名 6 字 + `…` 截断；长名 `title` 与行 `aria-label`（完整名仅 1 次）及行 hover `title`；B 层无微标；无归属工作区的 A 层行不留空占位；0 额外 workspace 网络请求；同一 `workspaceId` 改名即时刷新；空/异常快照与不传 prop；`sameWorkspaces` / `workspaceNameOf` / `shortWorkspaceLabel` 纯函数；A 层副行与行高、R239 元素清单、R240 无表头、R241 细底栏、R237/R242 待机胶囊；CSS 规则数 `<950`、0 pageerror、0 hooks 报错、无无限动画。

实测（`node test/workspace-label-r243.mjs`，真实 `exit code = 0`）：

- **23 过 / 0 失败（共 23 条）**，CSS 规则数 **949**（0 新增，`< 950`），0 pageerror / 0 hooks 报错。
- 微标 computed：`fontSize 8.5px`、`opacity 0.62`、`color rgb(154, 160, 166)`（＝`--dsw-alias-label-secondary`）、`border 0px/0px/0px/0px`、`background rgba(0, 0, 0, 0)`、`maxWidth 54px`、短名宽 `16.2px`、长名宽 `51.6~54px`、高 `8.1~8.5px`。
- 行高：A 层 `44 / 44 / 44 / 31px`，B 层 `19.6 / 19.6px`，与 R239 基线一致。

**反假对照**：`git show HEAD:client.js` 基线副本经 `PITWALL_CLIENT` 跑同一组 → **13 过 / 10 失败（共 23 条），`exit code = 1`**，关键断言 1–6、10、13–15 全红（无 `.dsh-pitwall-wslabel`、无 `workspaceNameOf`/`shortWorkspaceLabel`、`sameWorkspaces` 未比较 `title`）。

**关键回归（串行实测，全部 `exit code = 0`）**：`workspace-env-r235`（25/25）、`compact-row-r239`、`time-label-r219`（ALL PASS）、`no-head-r240`、`foot-slim-r241`（21/21）、`standby-perf-r242`、`hooks-order-r232`（30/30）、`standby-capsule-r237`、`compact-focus-r230`、`period-compact`、`intent-opt-r238`、`workspace-label-r243`（23/23）。

效果图（窄版 A/B 层带微标同屏，不入 git）：

- `%TEMP%\r243-shots\01-compact-ab-wslabel.png`
- `%TEMP%\r243-shots\02-renamed.png`
