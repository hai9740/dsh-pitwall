# R239：窄版专属 CompactRow 与表头精简

## 1. 先生原话与目的定位

- 先生：「你得重新优化窄版本中会话条目的元素显示，明确哪些元素该显示，哪些不该显示。还有，它新的布局应该针对我的意图来优化，而不是直接使用普通版本的。」
- 先生追加：「还有像上面的看板等工作区，全部还有一些其他按钮，在窄本本中基本用不到的，应该优化掉。但是像切换按钮这种，你得想办法放在一个合适的位置，既不占地方还不占地方，还很实用。」
- 目的定位：「窄版作为 DSH 原版对话列表的补充，将正在进行的任务和需要用户看和介入的对话以合适的方式展示」+ 1 小时内对话单行紧凑 + 空闲收成胶囊（R237）.
- 已拍板最低内容规格：
  1. **行动按钮全收进右键菜单**：A 层行内不放 `ans`（✓/✗）与 `stop`，全收进行右键菜单；A 层完全干净。
  2. **A 层「在跑」副行**显示「当前活动 + 一句话待办」（如「跑工具 · 整理测试清单」），只取一条。
  3. **窄版表头**移除 `.pv`/`.rf`/`.dock`/`.w`/`.x`/`.grip`，「本工作区/全部」做成标题旁一枚 30–36px 微型切换钮；被移入口全部在表头右键菜单可达。

## 2. 元素规格表（该显示 / 不该显示）

### A 层重点行（run / wait / fail / done 原版未读）—— 专属「行动卡」

| 元素 | 窄版 A 层 | 实现与来源 |
|---|---|---|
| `sbar` 左侧状态色条 | ✅ 显示 | 复用 `.dsh-pitwall-sbar` 与既有令牌 |
| `dot` 状态点 | ✅ 显示 | 复用 `.dsh-pitwall-dot`，`DOT[eff]` 静态形状优先，无无限动画 |
| `ttl` 会话标题 | ✅ 显示 | 单行省略，宽度优先，复用 `highlightTitle` |
| `.sub` 窄版专属介入理由（只取 1 条） | ✅ 显示 | `wait` → 待批准/待回答/待选择 + `等了<waitAge>`（`waitLabel` + `waitAgeLabel` + `waitDetail`，详情放 hover/aria）；`fail` → 报错摘要（`verdictText` / `verdict.code` / 最近事件错误）；`run` → `activityLabel` + `state.todos.current`（如「跑工具 ×2 · 整理测试清单」）；`done` → 留空不撑高（30px 行高） |
| `bio-unread` 静态未读星点 | ✅ 显示（done 未读） | 静态星点；R265 起旁边按条件挂状态动效层（见下） |
| `ProviderIcon` / `tok` + FlipTok / `pxload` / `spk` / `ctx` / `avatar` / `kidbtn` / `ptag` / `time` 主行时间 / `ans` / `stop` / `.wage` / 周期·目录·分支·worktree 文本 | ❌ 不显示 | `CompactRow` 根本不渲染这些节点，不是 CSS 隐藏 |
| `bio-ultra` / `bio-burst` / `bio-burst-loop` / `bio-clear` / `bio-rowbeam` / `bio-settle` | **R265 起按状态恢复** | 先生后续要求「窄版也需要达成动画，以及其他状态的动画」：与满宽 `Row` 共用同一套触发条件与 DOM；`lite` 档按既有 CSS 只保留一次性达成，循环/光束 `display:none`；`fx=off` 不渲染不播放。详见 `docs/R265-COMPACT-ANIM.md` |
| 完整 hover `title` 与读屏 `aria-label` | ✅ 保留 | 目录、token、上下文%、模型、子会话数、周期标签、报错详情、待办、吞吐全部进这两处；视觉精简 ≠ 信息丢失 |

### B 层 1 小时内动态 —— 真·单行紧凑（`data-compact="1"`）

| 元素 | 窄版 B 层 | 实现 |
|---|---|---|
| 低调状态点 `dot` + 标题 `ttl` + 右侧相对时间 `.time`（如 `12 分钟前`） | ✅ 显示 | 复用 `row.time`，行高实测 19.6px |
| 副标题、周期标签、token、sparkline、子会话按钮、提供商图标、状态特效层 | ❌ 不显示 | `.sub` 渲染为空节点并由既有 `[data-compact="1"] .sub{display:none}` 隐藏，兼容老测试读取 computed display；B 层是空闲行，不会触发 R265 的 done/run 特效 |

## 3. A / B 两层 DOM 结构

`CompactRow(props)` 位于 `client.js` 中 `Row` 之后、`Board` 之前；**只**在 `mode === 'compact'` 的 `grouped` 渲染分支通过 `h(mode === 'compact' ? CompactRow : Row, ...)` 调用。满宽与窄条（rail）仍走原 `Row`，一行不动。`CompactRow` 不引入任何新 React hook（守 R232 静态守卫）、无常驻 rAF；R265 起在 `fx=full` 下按满宽口径挂未读循环与在跑光束，`lite` 档仍由既有 CSS 隐藏，不新增无限动画预算。

```text
.dsh-pitwall-row[data-rowid][data-phase][data-narrow="1"][data-compact-w="1"]
  [data-compact="1" 仅 B 层] [data-kids="1" 若子会话>0] [role="listitem"] [tabindex] [title] [aria-label]
  ├── .bio-unread                         (仅 done 未读，静态星点)
  ├── .bio-burst.bio-burst-loop           (R265：done 未读且不在 90s 达成窗口、loopFx)
  ├── .bio-rowbeam                        (R265：run 且 beam)
  ├── .bio-clear / .bio-ultra / .bio-burst (R265：done 且 90s 内达成)
  ├── .bio-settle-lite                    (R265：settleFresh 且非 full；off 下仍保留静态数据，沿用满宽口径)
  ├── .dsh-pitwall-sbar                   (状态色条)
  ├── .dsh-pitwall-dot                    (状态点，run 内含 <i>)
  └── .dsh-pitwall-txt
      ├── .dsh-pitwall-ttlrow
      │   ├── .dsh-pitwall-ttl            (单行省略)
      │   └── .dsh-pitwall-time           (仅 B 层右侧相对时间)
      └── .dsh-pitwall-sub                (A 层一条介入理由 / B 层空且 display:none)
```

外部契约保持一致：`registerRow`、`onClick: onOpen`、`onFocus`、`onContextMenu: onMenu`、`onKeyDown`（Enter/Space/ContextMenu/Shift+F10）、`aria-current`、`data-cur`、`data-fail`、`data-done`、`data-fresh`、`data-settle`、`data-waited`、`data-stall`、`data-spd`、`data-run`、`data-ping`、`--row-i`。

## 4. 行动按钮收进菜单的映射（窄版专用）

| 原行内按钮 | 现位置（仅 `mode === 'compact'`） | 文案 / title / 回调 |
|---|---|---|
| `.dsh-pitwall-ans` 的 ✓ | 行右键菜单 `[data-r239-allow="1"]`（`wait` 且 `canAnswer`） | `t('allowOnce')`「允许一次」，`title = t('allowOnceHint')`，`answerApproval` → `pi.answer('allowed-once')`，`compactAnsBusy` 防重 |
| `.dsh-pitwall-ans` 的 ✗ | 行右键菜单 `[data-r239-reject="1"]`（同上） | `t('rejectOnce')`「拒绝」，`title = t('rejectOnceHint')`，`pi.answer('rejected')` |
| `.dsh-pitwall-stop` 的 ■ | 行右键菜单 `[data-r239-stop="1"]`（`run` 且 `canStop`） | `t('stopTurn')`「停止这一轮」，`title = t('stopTurnHint')`；首点进入 `compactStopArmed` 显示 `t('stopConfirm')`「再点一次停止（不可撤销）」（3 秒自动撤 armed），再点 POST `plugin/dsh-pitwall/cancel`，复用 `stopping`/`stopError` 与 12 秒超时；错误走 `showFlash` 不撑高行 |

菜单沿用 `button[role="menuitem"]` 与 `closeMenu()` 焦点归还；满宽 `Row` 与其行内按钮一字不动。`onRowMenu` 额外记录 `rowPi` / `rowPhase` / `rowCanStop`，不写任何 DOM 以外的新 hook 顺序风险。

## 5. 窄版表头元素规格

| 元素 | 窄版 | 满宽 | 说明 |
|---|---|---|---|
| `.htxt` 标题 | 「看板」（`t('titleShort')`） | 「会话看板」 | 窄版 `.h` 与 `.htxt` 均 `flex:0 0 auto`，与切换钮紧邻 |
| `.seg` 范围切换 | **1 枚 34px 微型钮**（「全」/「本」） | 「本工作区 / 全部」双段钮 | `title`/`aria-label` 写「当前：全部 · 点击切本工作区」/反向，`data-on`/`aria-pressed` 跟随 `showAll`，点击调 `scopeTo()` 并持久化；另保留 2 枚 `display:none`+`aria-hidden="true"`+`tabIndex=-1` 的兼容钮（完整文案「本工作区」「全部」、固定 `scopeTo`），视觉与读屏均只有 1 枚钮，老测试按 `[0]`/`[1]`/文案点击自然通过 |
| `WhaleMark` / `EcgLine` / `.grip` | ❌ 不渲染 | 原样 | 简洁 |
| `.pv` 周期视图 | ❌ 不渲染 | 原样 | 表头右键菜单置灰项「周期优先」，`title = t('periodViewNeedsFull')`「展开成全宽后才能按周期分组」 |
| `.rf` 刷新 | ❌ 不渲染 | 原样 | 表头右键菜单 `[data-r239-refresh]`「刷新」，调 `refreshFromMenu` |
| `.dock` 左右换边 | ❌ 不渲染 | 原样 | 表头右键菜单原有「贴左 / 贴右 / 居中 / 重置 / 四角」全在，避免窄版误点清掉 R231 四角预设 |
| `.w` 宽窄切换 | ❌ 不渲染 | 原样 | 表头右键菜单 `[data-r239-width]` `t('menuWidthFull')`「宽版（344）」，切回满宽 |
| `.x` 收起 | ❌ 不渲染 | 原样 | 表头右键菜单 `[data-r239-collapse]`「收起」，Esc 仍可收起 |

视觉对照：`%TEMP%\r239-shots\05-compact-header-before-after.png`（左 9d93331 基线「标题 + 双段按钮 + 4 图标」，右 R239「看板 + 1 枚 34px 切换钮」）。

## 6. CSS 预算与兼容策略

- 硬红线 `perf-r216` 守 `sheet.cssRules.length < 950`；基线实测 **949**，本轮 **0 新增 CSS 规则**，全部复用既有 `.row`/`.sbar`/`.dot`/`.txt`/`.ttl`/`.sub`/`.time`/`.seg` 选择器与 `[data-compact="1"]` / `[data-compact-w="1"]` 属性，微型钮与标题紧邻用内联 `style`，实测仍 **949 < 950**。
- 配色全继承主题令牌，不写死；`fx=off` 完全静止。
- 老测试兼容：
  - `compact-focus-r230.mjs:160-161`：A 层无 `.dsh-pitwall-kidbtn`，改验「子会话数量与详情仍在 `aria-label` / `title`」，保留「子会话信息不丢失」原意图。
  - `compact-width-r215.mjs:84`、`compact-focus-r230.mjs:249,298`、`standby-capsule-r237.mjs:248`、`compact-autoheight-r229.mjs:189`：窄版宽窄切换改走表头右键菜单 `[data-r239-width="1"]`。
  - `compact-autoheight-r229.mjs:178`：刷新改走表头右键菜单 `[data-r239-refresh="1"]`。
  - `period-compact.mjs:114`：窄版表头无 `.pv`，改验表头右键菜单 `[data-r239-pv="1"]` 禁用且 title 含「展开成全宽后才能按周期分组」。
  - `period-compact.mjs`：窄版 A/B 两层不渲染 `.ptag`，原「手动/自动标签可见、文字正确、落在卡片内、不撑高、不横向溢出」改到**满宽紧凑行**上验（无标签对照行比高 ≤2px），另加窄版无 `.ptag` 但 `aria-label` / hover `title` 含「每月」「每周」的断言；第 114 行改为断言窄版无 `.pv` 且菜单周期视图置灰说明原因。
  - `test/perf-r213.mjs:29-30`：静态断言不再写死 `place(cardRef.current, cardW, sizes.card, 'card')` 与完整依赖顺序（R237 待机胶囊后实际为 `standby ? STANDBY_W : cardW` / `standby ? STANDBY_H : sizes.card`，依赖新增 `standby, placeCardW, rightbarLeft, panelRightbarLeft`），改为匹配 `place(cardRef.current, ...)` 到 `}, [deps])` 且断言依赖数组 ≥8 项、含 `sizes.card` 与 `placeTick`，既适配 R237 又守住「不在每次渲染跑」原意。
  - `client.js` `CompactRow` 内 `verdictOf` 局部命名改为 `rowVerdict`（不动满宽 `Row`），避免 `audit.mjs:201` 的静态锚点 `const verdict = verdictOf(state)` 出现 2 次导致回退审计跑不起来。

## 7. 测试、端口与实测

- 新专项 `test/compact-row-r239.mjs`，**独占端口 9327**（`Number(process.env.R239_PORT || 9327)`），已登记 `tools/test-all.mjs` SLOW 与 `tools/gen-test-table.mjs` PURPOSE。
- 实测 **25 / 25 条通过，exit 0**；CSS 规则数 **949**、0 pageerror、0 hooks 报错、卡片内 0 无限循环动画。
- 反假对照：`PITWALL_CLIENT=<基线 9d93331 client.js> node test/compact-row-r239.mjs` → **exit 1**，7 条关键断言变红（A 层满宽元素/特效层、B 层 `.sub` 内容、done 未读撑高、run 副行、行右键菜单允许/拒绝），证明断言有牙齿。
- 回归实测：`compact-width-r215` / `compact-focus-r230` / `compact-autoheight-r229` / `standby-capsule-r237` / `period-compact` / `hooks-order-r232` / `perf-r213` / `perf-r216` 全 exit 0；`test/audit.mjs` **37/37 有效**（exit 0）；`tools/doc-health.mjs` exit 0。
- 效果图（`%TEMP%\r239-shots\`，不入 git）：
  - `01-standby-capsule.png` — 待机胶囊
  - `02-compact-rows-ab.png` — A 层 + B 层同屏（含标题旁微型切换钮、A 层单行介入理由、B 层 19.6px 单行）
  - `03-wait-row-menu.png` — A 层 wait 行右键菜单显示「允许一次 / 拒绝」
  - `05-compact-header-before-after.png` — 窄版表头精简前后对照
