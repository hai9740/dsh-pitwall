# R265 — 窄版 CompactRow 补回状态动效层

先生原话：**「窄版也需要达成动画，以及其他状态的动画」**。

## 一、背景

- R239 把窄版 `CompactRow` 精简成「sbar + dot + ttl + 一条 .sub」，并明确不挂任何满宽特效层；R239 之后窄版达成行只剩静态 `bio-unread` 星点。
- 满宽 `Row` 的动效仍在：达成（`bio-clear` / `bio-ultra` / `bio-burst` + 结算）、未读循环（`bio-burst-loop`）、在跑光束（`bio-rowbeam`）；wait 的 `pixel-fill`、fail 的 `failflash` 由行属性触发。
- R218 起达成动画在默认 `lite` 档也激发；R257 起 `lite` 保留在跑点主环 + 中心核，隐藏循环鲸鱼与在跑光束；`off` / 减少动态全停。

## 二、实现（只改客户端 `CompactRow`）

与满宽 `Row` 共用同一套触发条件，**不新增 CSS 规则、不新增 hook、不新增请求**：

| 状态 | 触发条件 | 窄版新增 DOM / 属性 |
|---|---|---|
| 刚达成（90 秒内） | `doneFresh = eff === 'done' && row.waitMs <= 90000 && fx !== 'off'` | 行 `data-fresh="1"`、dot `data-fresh="1"`、`data-settle`；`bio-clear` + `bio-ultra` + `bio-burst`；`settleFresh` 时 ultra 内带 `bio-settle`，非 full 档再挂 `bio-settle-lite` |
| 已达成未读、超过 90 秒 | `doneUnread && !doneFresh && loopFx` | `bio-burst bio-burst-loop`（鲸鱼循环） |
| 在跑 | `eff === 'run' && beam` | `bio-rowbeam` |
| 等待 / 失败 | 既有 `data-phase="wait"` / `data-fail="1"` / `data-ping` | 沿用既有 CSS：`sbar::after` 的 `pixel-fill`、`row::after` 的 `failflash` |

`fx` 档位沿用满宽口径，不改变既有性能预算：

- **full**：达成、未读循环、在跑光束、wait/fail 全部生效；
- **lite（默认）**：一次性达成 `bio-clear` / `bio-ultra` / `bio-burst` 仍演出，并显示静态 `bio-settle-lite`；`bio-burst-loop` 与 `bio-rowbeam` 由既有 CSS `display:none`；在跑点主环 + 中心核仍转（R257）；
- **off**：不渲染任何动效层、不激发动画（`data-fresh` 不置位）；`settle` 只是静态数据文本，与满宽 `Row` 一致。

行高、A/B 分层、排序、`aria-label` / hover `title`、右键菜单全部不动；动效层是绝对定位子节点，不占布局高度。

## 三、测试

新增 `test/compact-anim-r265.mjs`（独占端口 **9517**，15 条），分别挂载 `full` / `lite` / `off` 三档，断言：

1. full：窄版达成行 `data-fresh=1`，渲染 `bio-clear` / `bio-ultra` / `bio-burst`；三个特效层各有 running 动画，页面 running > 0；
2. full：超过 90 秒的未读 done 行不播一次性达成，改挂 `bio-burst-loop` 且可见运行；
3. full：run 行 `bio-rowbeam` 运行；wait 的 `sbar::after` 是 `dsh-pitwall-pixel-fill`、fail 的 `row::after` 是 `dsh-pitwall-failflash`；
4. full/lite：两条 done 行等高、`<46px`，行与卡片 0 横向溢出，CSS 规则数 947 `<950`；
5. `/state` 的 `last.buckets` 比首屏行渲染晚到时，测试先断言首屏动画，再等 `data-settle=1` 后断言结算文本 `+4.5k tok · 23%`（避免把数据晚到误判成缺失）；
6. lite：一次性达成仍在跑；循环与光束 `display:none`；run 点主环/中心核仍在；`/state` 到达后显示 `bio-settle-lite`；
7. off：动效层全部不渲染、`data-fresh` 不置位、无运行中动画；静态结算数据行保留（满宽同口径）；
8. 三档全程 0 pageerror、0 console.error。

同步更新被 R265 改变口径的旧断言：

- `compact-row-r239.mjs`、`workspace-label-r243.mjs`、`no-head-r240.mjs`：从「禁止满宽特效层」清单中移除 `bio-ultra` / `bio-burst` / `bio-rowbeam` / `bio-clear` / `bio-settle` / `bio-burst-loop`（保留 `.dsh-pitwall-wage`、`.bio-waite` 等真正不该出现的元素）；无限动画计数只数可见节点（lite 下隐藏的循环层不产生实际动画）。
- `foot-slim-r241.mjs`、`provider-icons-r245.mjs`：同一无限动画计数口径同步跳过隐藏节点。
- 结果：R239 **25/25**、R243 **23/23**、R240 **22/22**、R218 **6/6**、R265 **15/15**。
- 全量 `node tools/test-all.mjs`：**158 组 / 2453 条断言全绿**（含 R265 15/15、R241 21/21、R245 21/21）。

截图（`%TEMP%\r265-shots\`，不入 git）：

- `01-full-fresh.png` — full 档达成瞬间（窄版行内 clear/ultra/burst）
- `02-full-fresh-later.png` — 一次性特效结束后，结算文本落定
- `03-lite-fresh.png` — 默认 lite 档达成仍在演出
- `04-off.png` — off 档仅保留静态数据行

## 四、边界

- 只改 `client.js` 的 `CompactRow` 与相关测试/文档；满宽 `Row`、`index.js`、取数口径、请求、菜单、底栏全部不动；
- CSS 规则数保持 **947**（`<950`）；`lite` 档隐藏的循环/光束不计入实际无限动画；
- 视觉上达成结算文本沿用满宽位置（右下），窄版行较矮，因此动画期间鲸鱼会短暂越过文本，动画结束后文本落定；未改满宽布局。
