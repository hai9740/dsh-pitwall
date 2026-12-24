# R231 四角停靠（左上 / 右上 / 左下 / 右下）

## 先生原话

> 「添加新功能：调整插件窗口位置，左下和右下，左上和右上。」

## 一、数据模型与存盘兼容

`dock` 在原有 `{ side, center, top }` 上增加可选 `corner` 字段：取值为 `'tl' | 'tr' | 'bl' | 'br'` 或 `''`（非四角）。

- `readDock()`（`client.js:1326`）：
  - 旧 localStorage 无 `corner`、非法 `corner`（如 `'middle'`）、解析失败 → 内存里 `corner: ''`，`side/center/top` 逻辑与旧版完全一致。
  - 合法 `corner` → `corner` 为该角，同时把 `side` 规范为对应左右（`tl/bl → left`、`tr/br → right`），`center` 规范为 `false`（`place` 仍优先判 `corner`）。
- `writeDock(dock)`（`client.js:1335`）显式构造落盘 JSON：
  - **非四角只写三键** `{ side, center, top }`——不写空 `corner` 键，保证所有比对 `localStorage('dsh-pitwall:dock')` 的老测试零影响。
  - 四角写 `{ side, center: false, top, corner }` 四键，`side` 与角左右保持一致，刷新可恢复。
- 菜单里的「贴左 / 贴右 / 垂直居中 / 复位位置」、表头「一键换边」构造的新对象都不带 `corner` → 点选即干净退出四角并写回三键。
- `resetDock`（双击表头）保持 `{ side: 'right', center: true, top: 0 }`，清除四角并写三键。

## 二、四角坐标与锚定口径

纯函数 `cornerPosOf(corner, vw, vh, w, h, sidebarEdge)`（`client.js:1318`）与 `place()` 四角分支（`client.js:3201`）：

- `EDGE = 10`。
- **左停靠线**（沿用现有 `leftLine`）：`sidebarEdge > 0` 时贴会话栏右边界外侧 `sidebarEdge + EDGE`（**不压原版会话列表**）；侧栏宽没量到退回 `EDGE`；窄窗再夹紧到 `[EDGE, vw − w − EDGE]`。`tl` / `bl` 用左线。
- **右停靠线**（沿用现有 `rightLine`）：`x = vw − w − EDGE`（距窗口右缘 10px）。`tr` / `br` 用右线。
- **上两角（`tl` / `tr`）顶边锚定**：`y = EDGE`，顶边钉在距视口顶 10px，内容增高向下长。
- **下两角（`bl` / `br`）底边锚定**：`y = Math.max(EDGE, vh − EDGE − h)`（`h` 取 ResizeObserver 维护的实测卡片高 `sizes.card`，不额外读 `offsetWidth` / 不破坏 R213 性能约定）。
  - 窄版自动高（R229）、增删行、弹层/flash、满宽拖高把手改高度 → `sizes.card` 更新触发 `place` 重算 `y`，**底边恒钉在 `vh − EDGE`，向上伸缩**。
  - 矮视口卡片比视口还高时 `y` 夹紧不低于 `EDGE`（顶边不出屏）。
- `place` 的 `useLayoutEffect` 依赖数组加入 `dock.corner`（`client.js:3218`），切角时即便 `side` 未变也立即重摆。
- 原有居中分支（含 R229 窄版不重复定心与底边防出屏夹紧）和非居中 `top` 分支原样保留，只在前面加四角分支（`centerH.current[slot] = 0`，离开四角回居中不会用旧锚）。

## 三、入口 UI 与交互

- **入口：表头右键停靠菜单**（`client.js:4909`）：在「复位位置」后新增分隔线 + 轻标签「停靠位置」/ `Position` + 4 个原生 `<button type="button" role="menuitem" data-corner="tl|tr|bl|br">`。
  - 文案：`左上 / 右上 / 左下 / 右下`，英文 `Top left / Top right / Bottom left / Bottom right`（`DICT.zh` / `DICT.en` 同步补齐，`client.js:57`）。选中角显示品牌蓝加粗 + 右侧 `✓` 伪元素（伪元素不污染 `textContent`，`data-on="1"` 供选中态读取），`role="menuitem"` 与普通按钮一致，自然进入现有 `onMenuKeyDown` 的 ArrowUp/Down/Home/End/Esc/Enter 键盘导航。
  - 点选 `applyCorner`（`client.js:4024`）：`setDock` + `writeDock` + `closeMenu`（沿用统一 `closeMenu` 出口，焦点归还触发器，不触碰「点了没反应」的 pointerdown 教训）。
  - `openHeadMenuAt` 的 `x/y` 初值夹紧微调为 `Math.max(8, Math.min(x, vw − 150))`、`Math.max(8, Math.min(y, Math.max(8, vh − 300)))`；再叠加菜单原有 `useLayoutEffect`（`maxHeight = vh − 16`、上下左右 8px 边距夹紧）保证任何靠底/窄矮视口下菜单外框 `bottom <= vh`（实测 1000×760 菜单 `194..752`，4 个四角项底边 `435..507`；480×380 矮视口菜单 `8..372`、4 项底边 `249..321`，均在视口内且无需滚动）。
  - 窄版 `mode === 'compact'` 表头同样挂 `onContextMenu` 可打开菜单选角（收起窄条右键共用 head 菜单亦可打开）。
- **手动拖表头退出四角**：沿用 `startDrag` / `moveDrag` / `endDrag` 现有逻辑（位移阈值 `DRAG_THRESHOLD = 4`）。`endDrag` 在 `drag.moved` 为真时构造的 `{ side, center, top }` 不含 `corner` → `setDock`/`writeDock` 即清掉 `corner`，按现有自由吸附规则落定（水平按卡片中点选左/右侧线吸附，垂直离中线 `SNAP_CENTER=76` 内居中否则固定 `top`），不会松手又被拉回角上。位移为 0 的单击不触发 `endDrag` 落点分支 → 四角原样保留。
- **宽度 / 高度把手**：二者只改 `dragW` / `dragH` 不碰 `dock`（`dock.center` 在四角态已为 `false`，不会触发 `anchorTopForHeight` 改写），因此调宽/收矮后四角仍在、底边仍贴 `vh − EDGE`。

## 四、与 R230 的隔离

未触碰窄版列表行筛选（`compactRowLimit` / `limit` / `restRows` / `grouped`）、窄版空态 JSX、`Row` 的 `data-compact` 传参；未 bump `BUILD` / `HOST_BUILD`。

## 五、测试与端口

- 新专项 `test/corner-dock-r231.mjs`：**独占端口 9247**（全 test 目录无任何 `92xx` 端口冲突，与 R230 约 9233 段不重叠），浏览器实测 `getBoundingClientRect()` + 纯函数边界 + localStorage 读写。
  - **30 条断言全部通过**，连跑 2 次均 30/30 绿（含真实侧栏 240px 夹具下的不遮挡校验、满宽与窄版底边锚定增删行高度变化 >40px、高度/宽度把手拖后仍贴底、单击保留/拖动退出、双击三键复位、`page.reload` 后坐标与 `corner` 恢复、旧格式 `{side:'left',center:false,top:40}` 实测 `top=40`、480×380 矮视口菜单四项全露、键盘 ArrowDown 选角生效）。
- 静态/离线测试（主目录 `test-all` 后台运行期间安全执行）：
  - `node --check client.js` ✅
  - `node test/port-map.mjs` ✅（98 组 138 端口两两不交，`corner-dock-r231 → 9247` 已入 `test-all` 的 `SLOW`，非孤儿）
  - `node test/dock.mjs` ✅（无 `listen`，离线贴边与宽度口径未破）
  - `node test/statemap-fields.mjs` ✅（无 `listen`，离线）
- 为兼容新增 `dock.corner` 依赖：`test/perf-r213.mjs` 第 30 行依赖数组静态正则加入可选 `(?:dock\.corner, )?`（已离线用同一正则验证匹配通过；`place` 内仍无 `offsetWidth`）。`tools/test-all.mjs` 的 `SLOW` 与 `tools/gen-test-table.mjs` 的 `PURPOSE` 各补一行，未改 `BUILD`。

## 六、合并后建议由统筹补跑的现有测试

本次遵守端口纪律未跑占旧固定端口的现有浏览器测试，合并后由统筹全量补跑重点确认：

- 菜单类：`menu-fit`、`menu-keyboard`、`menu-a11y`、`ui-r182`、`skin-cycle`、`theme-adapt`（菜单新增 1 标签 + 4 按钮后滚动与样式）
- 停靠/拖动/高度类：`dock-reset`、`dock-toggle`、`interaction-r209`、`interaction-r188`、`height-resize-r210`、`jitter`、`smoke`、`compact-autoheight-r229`
- 性能/静态形状类：`perf-r213`（依赖数组正则已兼容）、`a11y-semantics`（`button` 内无嵌套，本次菜单项是普通 button 无嵌套）

## 七、真机截图（未提交进 git）

- 左下停靠：`C:\Users\Administrator\AppData\Local\Temp\r231-shots\corner-bl.png`
- 右上停靠：`C:\Users\Administrator\AppData\Local\Temp\r231-shots\corner-tr.png`
- 表头右键菜单（含「停靠位置」四项与选中勾）：`C:\Users\Administrator\AppData\Local\Temp\r231-shots\corner-menu.png`
