# R265 — 窄版 CompactRow 补回状态动效层

先生原话：**「窄版也需要达成动画，以及其他状态的动画」**。

> **R266 更新**：窄版结算文字改为只用既有 `bio-settle-in` 动画短时显示约 2.4 秒后淡出，不再在 90 秒内一直压住标题；`off` 档不显示结算文字。详见 `docs/R266-COMPACT-SETTLE.md`。

## 一、背景

- R239 把窄版 `CompactRow` 精简成「sbar + dot + ttl + 一条 .sub」，并明确不挂任何满宽特效层；R239 之后窄版达成行只剩静态 `bio-unread` 星点。
- 满宽 `Row` 的动效仍在：达成（`bio-clear` / `bio-ultra` / `bio-burst` + 结算）、未读循环（`bio-burst-loop`）、在跑光束（`bio-rowbeam`）；wait 的 `pixel-fill`、fail 的 `failflash` 由行属性触发。
- R218 起达成动画在默认 `lite` 档也激发；R257 起 `lite` 保留在跑点主环 + 中心核，隐藏在跑光束；R271 起达成未读的循环鲸鱼在 `lite` 也可见（上限 3 条）；`off` / 减少动态全停。

## 二、实现（只改客户端 `CompactRow`）

与满宽 `Row` 共用同一套触发条件，**不新增 CSS 规则、不新增 hook、不新增请求**：

| 状态 | 触发条件 | 窄版新增 DOM / 属性 |
|---|---|---|
| 刚达成（90 秒内） | `doneFresh = eff === 'done' && row.waitMs <= 90000 && fx !== 'off'` | 行 `data-fresh="1"`、dot `data-fresh="1"`、`data-settle`；`bio-clear` + `bio-ultra` + `bio-burst`；`settleFresh` 时挂 `bio-settle-lite`，用 `bio-settle-in` 短时显示后淡出（R266） |
| 已达成未读 | `doneUnread && loopFx`（R271 起不再要求 `!doneFresh`；与一次性并行，循环从 0ms 起、整周期可见） | `bio-burst bio-burst-loop`（鲸鱼循环） |
| 在跑 | `eff === 'run' && beam` | `bio-rowbeam` |
| 等待 / 失败 | 既有 `data-phase="wait"` / `data-fail="1"` / `data-ping` | 沿用既有 CSS：`sbar::after` 的 `pixel-fill`、`row::after` 的 `failflash` |

`fx` 档位沿用满宽口径，不改变既有性能预算：

- **full**：达成、未读循环、在跑光束、wait/fail 全部生效；
- **lite（默认）**：一次性达成 `bio-clear` / `bio-ultra` / `bio-burst` 仍演出，结算文字短时显示后淡出；`bio-burst-loop` 自 R271 起可见并常驻运行（≤3 条），`bio-rowbeam` 仍 `display:none`；在跑点主环 + 中心核仍转（R257）；
- **off**：不渲染任何动效层、不激发动画（`data-fresh` / `data-settle` 不置位），结算文字也不显示。

行高、A/B 分层、排序、`aria-label` / hover `title`、右键菜单全部不动；动效层是绝对定位子节点，不占布局高度。

## 三、测试

新增 `test/compact-anim-r265.mjs`（独占端口 **9517**，16 条），分别挂载 `full` / `lite` / `off` 三档，断言：

1. full：窄版达成行 `data-fresh=1`，渲染 `bio-clear` / `bio-ultra` / `bio-burst`；三个特效层各有 running 动画，页面 running > 0；
2. full：超过 90 秒的未读 done 行不播一次性达成，改挂 `bio-burst-loop` 且可见运行；
3. full：run 行 `bio-rowbeam` 运行；wait 的 `sbar::after` 是 `dsh-pitwall-pixel-fill`、fail 的 `row::after` 是 `dsh-pitwall-failflash`；
4. full/lite：两条 done 行等高、`<46px`，行与卡片 0 横向溢出，CSS 规则数 982 `<1000`（R265 当时为 947；R268–R271 新增规则后为 982）；
5. `/state` 的 `last.buckets` 比首屏行渲染晚到时，测试先断言首屏动画，再等 `data-settle=1` 后断言结算文本 `+4.5k tok · 23%`（避免把数据晚到误判成缺失）；
6. full：结算文字使用 `bio-settle-in`，2.4 秒后 `opacity=0`，不再遮挡标题，`data-settle` 仍保留；
7. lite：一次性达成仍在跑；循环与光束 `display:none`；run 点主环/中心核仍在；`/state` 到达后结算行也走短时演出；
8. off：动效层全部不渲染、`data-fresh` / `data-settle` 不置位、无运行中动画、结算文字不显示；
9. 三档全程 0 pageerror、0 console.error。

同步更新被 R265 改变口径的旧断言：

- `compact-row-r239.mjs`、`workspace-label-r243.mjs`、`no-head-r240.mjs`：从「禁止满宽特效层」清单中移除 `bio-ultra` / `bio-burst` / `bio-rowbeam` / `bio-clear` / `bio-settle` / `bio-burst-loop`（保留 `.dsh-pitwall-wage`、`.bio-waite` 等真正不该出现的元素）；无限动画计数只数可见节点（R271 起 lite 下循环鲸鱼可见并在跑）。
- `foot-slim-r241.mjs`、`provider-icons-r245.mjs`：同一无限动画计数口径同步跳过隐藏节点。
- 结果：R239 **25/25**、R243 **23/23**、R240 **22/22**、R218 **6/6**、R265 **16/16**。
- 全量 `node tools/test-all.mjs`：**158 组 / 2454 条断言全绿**（R266 后）。

截图（`%TEMP%\r265-shots\`，不入 git）：

- `01-full-fresh.png` — full 档达成瞬间（窄版行内 clear/ultra/burst）
- `02-full-settle.png` — 结算文字短时演出
- `02b-full-settle-faded.png` — 2.4 秒后结算文字淡出、标题不再被遮挡
- `03-lite-fresh.png` — 默认 lite 档达成仍在演出
- `04-off.png` — off 档仅保留静态数据行

## 四、边界

- 只改 `client.js` 的 `CompactRow` 与相关测试/文档；满宽 `Row`、`index.js`、取数口径、请求、菜单、底栏全部不动；
- CSS 规则数 R265 当时保持 **947**（`<950`）；后续 R268–R271 新增规则后，R272 同步实测口径为 **982**（`<1000`，仍守 `<990` 的 R252 预算）；`lite` 档隐藏的循环/光束不计入实际无限动画；
- 窄版结算文字只短时显示后淡出，长标题不再被持续遮挡；满宽 `Row` 的结算显示不动。
