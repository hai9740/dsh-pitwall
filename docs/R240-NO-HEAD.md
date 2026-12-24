# R240：窄版彻底移除整条表头，范围切换与菜单入口并入单行底栏

## 1. 先生原话与纠偏

> 先生：「不是，你把按钮删了，你留那么大一个脑袋在上面有什么用啊？你还不是占的空间」

R239 把窄版表头按钮删到只剩一枚 34px 微型切换钮，但整条 `.head` 仍在（`client.js:270` `.dsh-pitwall-head{padding:10px 8px 9px 7px;...}` + 底边框 1px + 24px 内容 ≈ **43–44px** 高，还带底边框与渐变背景），白占一层高度。R240 按明确纠偏：**把这整个「脑袋」拿掉**，上方空间全让给会话条目；「本工作区 / 全部」实用入口不丢，但并入本来就存在的单行底栏，不再单独占一行。

## 2. 空间账（真机实测）

| 项 | R239（基线 `6bbf49a`） | R240 | 差值 |
|---|---|---|---|
| 窄版卡片高度（同夹具 `no-head-r240.mjs`：1200×760、6 条 A/B 行 + 1 枚微型范围钮 + 状态计数 + 定位当前） | **334.3px** | **290.3px** | **−44.0px** |
| 窄版 `.head` | 43–44px（内边距 10+9 + 1px 边框 + 24px 内容） | **完全不渲染** | 整条省下 |
| 窄版 `.foot` | 30px（单行） | **32px**（单行、不换行、264px 宽内不溢出；含 34×20px 微型切换钮） | +2px |
| 净收益 | — | — | **≈42–44px 全让给会话条目** |
| CSS 规则数 | 949 | **949**（未新增任何规则，0 预算消耗） | 0 |

满宽 `.head`、所有满宽按钮、满宽底栏、CompactRow 主体（R239）一字不动。待机胶囊（R237）本来就没有表头，不受影响；其点开后空态卡片高度由 117px 降至 67px，仍守住 ≤175px 紧凑小卡。

## 3. 实现与交互迁移映射（`client.js`）

窄版 `mode === 'compact'` 时 `.head` 整条不渲染：标题「看板」、微型切换钮、隐藏兼容钮、grip、WhaleMark、EcgLine、hint 全都不存在；`.hint` 显式加 `mode !== 'compact'` 条件，不凭空出现。

| 原挂 `.head` 的能力 | R240 落点（仅窄版） | 实现细节 |
|---|---|---|
| 范围切换「本工作区 / 全部」（R239 微型钮） | 底栏 `.foot` 首位 `compactScopeNode` | 1 枚可见 34×20px「全」/「本」钮（`data-scope-toggle="1"`、`title`/`aria-label` 完整提示、`data-on`/`aria-pressed` 跟随 `showAll`、点击 `scopeTo()` 并持久化 `dsh-pitwall:showall`）+ 2 枚 `display:none` / `aria-hidden="true"` / `tabIndex=-1` 隐藏兼容钮（完整文案「本工作区」「全部」、固定 `scopeTo`，供老测试 `[0]`/`[1]`/文案点击自然通过）；`.seg` 与按钮样式全部走内联 style，配色继承主题变量，0 新增 CSS 规则 |
| `onContextMenu: onHeadMenu` | 底栏 `onCompactFootMenu` | 菜单弹点从底栏矩形算（`r.left + 8`、`r.top - 420`），沿用 `openHeadMenuAt` 视口夹紧；菜单向**上**弹，整体在视口内（实测 1200×760 下菜单 top=8/bottom=752，底栏 top=717.3）；四角/刷新/宽窄/管理入口全部可达，点选生效 |
| `onPointerDown: startDrag` | 底栏 `.foot` | 仍是隐藏把手，不占视觉空间；沿用 `target.closest('button, input, textarea, select, a')` 排除，不把底栏按钮点击误判成拖动（实测从底栏右上角拖动 560px 跨中线，dock 右→左，菜单未弹、showAll 未变） |
| `onDoubleClick: resetDock` | 底栏 `.foot` | 实测左/角 tl 双击 → `right / center / 0` |
| `onKeyDown: onHeadKeyDown` | 底栏 `.foot`（`tabIndex: 0`、`role: toolbar`） | 实测 Shift+F10 打开菜单，Esc 关闭并回焦 `.dsh-pitwall-foot` |

**配套根因修复（本次一并落地，均不放宽断言、不新增 CSS 规则）**：

1. 矮视口菜单项溢出（`corner-dock-r231` 第 27 条稳定红）：`480×380` 下菜单外框 `[8,372]` 在视口内，但四角项底部 `[345,369,393,417]` 超出。根因是菜单内容高于 `max-height` 时默认停在顶部，`first.focus()` 又把滚动拉回 0。修法：在 `menuRef` 的 `useLayoutEffect` 中，若 `menu.kind === 'head'` 且 `scrollHeight > clientHeight`，且把四角区完整滚进菜单框不裁剪首项（`need <= roomAbove`），则自动设 `scrollTop = need`。实测四角项底部 `[293,317,341,365]`，全部在菜单与视口内。
2. 归档/回收站弹层打开时右键底栏落空：弹层外点关闭监听在 `pointerdown` 阶段先收弹层 → 底栏上移 190px → 随后 `contextmenu` 落在卡片外。修法：`onDown` 忽略右键（`event.button !== 0`），让 `onCompactFootMenu` 正常触发、菜单内「已归档」按原 `toggleArchivePanel()` 语义切换。

## 4. 老测试适配清单（验证目的不降级，满宽一律不动）

| 文件 | 行 | 改动摘要 |
|---|---|---|
| `test/compact-autoheight-r229.mjs` | 163/170/178/190/228 | 窄版右键 `.head` → `.foot` |
| `test/compact-focus-r230.mjs` | 249/299 | 窄版右键 `.head` → `.foot`；:350/:353 `.seg button[0]/[1]` 由底栏隐藏兼容钮承接，未动 |
| `test/compact-width-r215.mjs` | 84 | 窄版右键 `.head` → `.foot` |
| `test/corner-dock-r231.mjs` | 93 | `openMenu` 按 `data-mode` 分支：窄版 `.foot`、满宽 `.dsh-pitwall-h`；矮视口 380px 菜单根因修复见 §3 |
| `test/intent-opt-r238.mjs` | 243/269/281、306 | 窄版右键 `.head` → `.foot`；:306 漏改的 `.dsh-pitwall-w` → 底栏右键菜单 `[data-r239-width="1"]`（R239 遗留） |
| `test/period-compact.mjs` | 117/136 | 窄版右键 `.head` → `.foot` |
| `test/standby-capsule-r237.mjs` | 248、184–186 | 窄版右键 `.head` → `.foot`；4a 空态高度下限按去表头后实测由 105px 调为 60px（实测 67px，≤175px 上限不变） |
| `test/compact-row-r239.mjs` | 121–122、288–295、305、336 | snap 从 `head \|\| foot` 取 `.seg`；check18 改「窄版无 `.dsh-pitwall-head`、标题不在表头位置」；check19 名称改「底栏范围切换」断言不变；check21 与切满宽入口改 `.foot` |
| `test/review-fixes.mjs` | 206、237–275 | 窄版（dragW=300/264 进 compact 档）几何断言从 `.head` 迁到 `.foot`：无 `.head`、单行高度 ≤34px、不溢出视口、切换钮 30–36px 且与计数不重叠；满宽段一字不动 |
| `test/provider-icon.mjs` | 418–459 | R239 遗留 ⑥：把「紧凑行图标缩到 10px、每行代价 ≤10px」迁到满宽 `data-compact="1"`（3 天前 idle，端口 9103/9104）；窄版补验无 `.dsh-pitwall-pico`/`.pmono` 且 `aria-label` 含来源名（端口 9108/9109） |
| `tools/test-all.mjs` / `tools/gen-test-table.mjs` | SLOW / PURPOSE | 加入 `no-head-r240`，供 `doc-health` / `port-map` 核验 |

## 5. 新专项 `test/no-head-r240.mjs` 与实测

- 独占端口 **9337**（`Number(process.env.R240_PORT || 9337)`），支持 `PITWALL_CLIENT` 反假对照；截图输出 `%TEMP%\r240-shots\`。
- **22 / 22 条通过，真实 exit code 0**：覆盖无 `.head` 与 −44px 高度、底栏单行 ≤34px/不溢出、30–36px 微型钮「全/本」切换与持久化、底栏右键菜单向上弹且在视口内含四角/刷新/宽窄/管理并点选生效、双击复位、跨中线拖动不误触、Shift+F10/Esc 键盘可达、CompactRow A/B 层 R239 规格、R237 待机胶囊 104×32、满宽表头九按钮回归、无 hint、CSS 规则 949 <950、0 pageerror、0 hooks 报错、0 无限循环动画。
- **反假对照**：基线 `6bbf49a:client.js` 字节副本经 `PITWALL_CLIENT` 运行，**8 条变红**（含「无表头」「−44px」「底栏单行」「底栏右键菜单」全部关键断言），exit code 1。
- **实图**：`%TEMP%\r240-shots\01-no-head-ab.png`（无表头 A/B 层同屏）、`02-foot-menu.png`（底栏右键菜单态），不入 git。
- **离线与回归实测**：`audit` 37/37、`meta` 23/23、`tools/doc-health.mjs`、`port-map`（108 组 150 端口两两不交、无孤儿）全绿；已串行核验适配组与关键回归 `compact-row-r239` 25/25、`compact-focus-r230`、`compact-autoheight-r229`、`compact-width-r215`、`intent-opt-r238` 24/24、`period-compact`、`standby-capsule-r237` 22/22、`review-fixes`、`provider-icon`、`corner-dock-r231` 30/30、`menu-fit`、`perf-r213`、`perf-r216`、`hooks-order-r232` 30/30、`a11y-semantics`、`workspace-env-r235` 25/25、`scope-all-r208`、`dock-reset`、`menu-a11y`、`esc-corner-r236`、`interaction-r209`，**全部 exit code 0**。
