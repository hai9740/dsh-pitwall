# R261 — P0-1 返工：计数按钮的命中区太小，鼠标放上去是「巴掌」只能拖

先生反馈（2026-12-26，R259/R260 上线后）：

> 「P0-1还是有问题啊，因为拖动窗口和点击窗口存在冲突啊。我现在点不到你说的那个点啊，底栏计数可以点，我点不到啊。我现在放上去是个巴掌，只能拖动」

## 一、真因：按钮只有 9px 字那么高，底栏其余 14px 全是「抓取/拖动」区

R259 把「跑 / 等 / 败」从 `<span>` 换成了 `<button>`，但按钮没有任何尺寸：
`display:inline-flex; line-height:1; font-size:9px` → **按钮盒只有约 9px 高、十几 px 宽**；
而底栏 `.dsh-pitwall-foot` 是 24px 高、`cursor:grab` 的**拖动把手**（窄版没有表头，底栏就是唯一的拖动手柄）。
鼠标落在底栏上：只有正好压在 9px 文字那一小条才是 `cursor:pointer`，上/下/左/右偏一点点就是 **grab 巴掌**，按下就变成拖窗口。
→ 用户看到的就是「放上去是个巴掌，只能拖动」。

（上一轮测试为什么没抓到：`page.locator(...).click()` 总是点在元素正中心，命中没问题；没有断言「命中区有多大 / 上下各偏 8px 还是不是按钮」。）

## 二、修法：不动盒模型，按钮里放一个透明的「命中扩展层」

```js
// 计数按钮（跑/等/败）：position:relative + 原样式不变（margin/padding 仍 0，文字位置、宽度都不变）
h('i', { 'aria-hidden': 'true', 'data-hit': key,
  style: { position: 'absolute', left: '-3px', right: '-3px', top: '-7px', bottom: '-7px' } })
```

- 扩展层是按钮的**子元素**（绝对定位、空内容、`aria-hidden`）：不占布局、不改按钮盒的 `getBoundingClientRect()`、不撑高不撑宽、不加 CSS 规则（仍 947 条）；
- 命中/点击：`elementFromPoint` 命中的是 `<i>`，`click` 冒泡到按钮的 `onClick`；`cursor` 从按钮继承 `pointer`；键盘焦点仍在按钮；
- 尺寸：按钮盒约 9px 高 → 上下各伸 7px ⇒ **23px 高**（被底栏 `overflow:hidden` 裁到底栏内），左右各伸 3px（在 2px 间隙里与相邻计数相接/微重叠，**没有死区**）；
- 同一招也给了范围微标「全/本」（20×14 → 命中约 24×20，左右各 +2 / 上下各 +3）；
- 拖动区仍在：底栏的内边距（左右 6px、上下 2px）、间隙之外仍是 footer 本体 `cursor:grab`；**在跑指标组（runbar）本身 24px 高、仍可按住拖动**（R260 的 role=button span 不在 startDrag 排除表里）；
- 宽度预算不变：三态 spare 仍 16.56px、最坏仍 6.16px（零值隐藏/字号回退逻辑未动）。

## 三、验证

`test/foot-actions-r259.mjs` 新增两条（共 **12/12 通过**）：

- **7b**：三个计数按钮的扩展层 `extH ≥ 18`（实测 23）、`extW ≥ 盒宽 + 4`（实测 21.4 vs 15.4）；在底栏 `top+3 / 中 / bottom-3` 三处 `elementFromPoint(按钮中心 x, y)` **都落在按钮内且 `cursor === 'pointer'`**（旧版这里是 footer 的 `grab`）。
- **7c**：底栏最右 2px（内边距里、扩展层之外）仍是 footer 本体、`cursor === 'grab'` —— 拖动区没被吃光。

其它：`foot-display-r255` 15/15、`foot-legend-r260` 13/13（改回原盒模型后几何断言恢复全绿）；`meta` / `hooks-order-r232` / `a11y-semantics` / `key-nav` / `menu-keyboard` / `smoke` / `compact-row-r239` / `no-head-r240` / `intent-opt-r238` / `run-data-accuracy-r254` / `run-metrics-r253` / `panel-scope-r256` / `view-tab-r258` / `anim-alive-r255` / `lite-spin-r257` 全部 exit 0。

`foot-slim-r241` 第 18 条（按住底栏拖动改位置）原先写死的取样点（`f.right-10 / -16`、`f.left+30`、`f.left+6`）现在都落在命中扩展层/runbar 上，不再是 footer 空白 → 改成**扫描底栏中线找第一个命中 footer 本体的 x**（实测落在 runbar 与范围微标之间的 auto 空白 x=1021）。改后 21/21 通过：拖动到左侧（left 926→62）、范围 `showAll` 不变、拖动中 `data-dragging`/`data-snap` 正常。

## 四、部署

覆盖 `~\.dsh\profiles\desktop\node_modules\dsh-pitwall\client.js`（sha256 前缀 `FA0AC2C35BACC4F2`，与工作区一致）；client-modules HMR 重建后新 rev **`531bdff7a0ab`**，`GET /plugins/??dsh-pitwall/client.js&rev=531bdff7a0ab` → **200 / 602322 字节**，内容含 `data-hit`、`data-r241-jump`、`data-r259-legend`。
**在 DSH 窗口按 Ctrl+R（或关窗重开）** 后：鼠标移到「跑/等/败」数字上，整条底栏高度内都应显示**小手（pointer）**、点一下跳下一条；底栏最边缘/空隙仍是巴掌可拖。
若刷新后放上去**仍是巴掌**：说明窗口还在跑旧模块（R259 之前的 bundle）——关掉窗口重新打开一次再看。

## 五、边界

- 命中区上下被底栏 `overflow:hidden` 裁到 24px 以内（不会抢上面一行的点击）；左右各 +3px 与相邻计数在 2px 间隙里微重叠（浏览器取后渲染者），没有空档。
- 计数按钮仍不可作为拖动起点（`startDrag` 排除 `button`）；可拖的地方：runbar（在跑指标组）、范围微标以外空隙、底栏内边距；满宽模式仍用表头拖。
- 满宽模式的计数徽章仍是只读 span（本轮只改窄版 P0-1 的命中区；要不要让满宽也可点另说）。
- 未做全量重跑（本次只动了内联样式 + 一个空 `<i>` 子节点）；此前全量记录仍有效：154 组 / 2415 条 / 2 组本机渲染阈值红。
