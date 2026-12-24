# R236：Esc 优先级与四角浮窗避让 0.4 右栏

## 1. 依据（0.4 官方接口实核）

- 先生给出的 `@deepseek-ai/dsh-client-ui-session-panel` README 交互规矩：
  - 「浮层可以用开关关闭，也会在按 Esc 时，或在面板、开关和任何已打开的菜单（例如行的上下文菜单）外部按下指针时关闭；焦点原本在面板内时，按 Esc 后焦点回到开关。**页面上方有模态框、输入法正在组字，或已有处理程序（例如打开的菜单）接手了这次按键时，Esc 不归浮层**」
  - 「停靠空间发生变化时，面板和正文立即变化，不做这个动作：切换到另一个会话、刷新页面、缩放窗口，以及拖动正文宽度时都是如此」
- 本机实核 `@deepseek-ai/dsh-client-ui-layout@0.2.1-rc.3`（`C:\Users\Administrator\.dsh\tools\dsh021\node_modules\.pnpm\...\dsh-client-ui-layout`）：
  - `README.md`：右栏首次打开占视口宽 45%，记住用户像素宽度，上限 70%；`shell.overlay` 覆盖整个框架。
  - `lib/types/client/service.d.ts`：`export interface PanelInfo { readonly activePanelId: MainPanelId | null }`，`ILayout.panelInfo: HostObservable<PanelInfo>`。
  - `lib/types/client/stores.d.ts`：`layoutInfo` 里有 `sidebar`、`viewportWidth`、`rightbar`（像素偏好）、`rightbarShown`、`rightbarTrack`、`rightbarFullscreen`、`rightbarInstant`，但 `shell.overlay` 的 `standardProps` **没有**暴露 `useLayoutInfo`；只有 `usePanelInfo: UsePanelInfo`。
  - `lib/client.js`：AppFrame 渲染 `[data-rightbar-col]`（关闭时 `data-rightbar-collapsed` 属性出现在框架上），列宽由 `computeColumns` 与 `layoutInfo` 决定。
- **核实结论**：`usePanelInfo` 真实字段是 `{ activePanelId }`（0.3 看板桩里用的 `activePanel` 是旧字段），并不携带右栏几何；因此右栏左边界走「`usePanelInfo` 快照前向兼容 + `[data-rightbar-col]` ResizeObserver/MutationObserver 缓存」双路，`place()` 只读缓存，不读 DOM 几何。

## 2. Esc 优先级状态表（`client.js` `onKey`）

| 场景 | 看板动作 | 事件处置 | 焦点 |
|---|---|---|---|
| `event.defaultPrevented === true`（菜单等已接手） | 不动作、直接 return | 不拦 | 原处理器负责 |
| `isComposing === true` 或 `keyCode === 229`（输入法组字） | 不收起看板 | 不 `preventDefault`、不 `stopPropagation`，交宿主/输入法 | 不动 |
| 焦点在 `input`/`textarea`/`isContentEditable` | 不收起看板 | 输入框自身或宿主处理（看板全局分支 return） | 不动 |
| `dragRef.current !== null`（拖宽/拖高中） | `cancelDrag()` | `preventDefault` + `stopPropagation` | 不动 |
| `keysOpen === true`（`?` 快捷键浮层） | 只 `setKeysOpen(false)`，`expanded` 不变 | `preventDefault` + `stopPropagation`（`keysNode` 内也有同等守卫） | `keysOpen` effect 归还 opener |
| `menu !== null`（行/表头右键菜单） | 只 `closeMenu(true)`，`expanded` 不变 | `preventDefault` + `stopPropagation`（菜单内 `onMenuKeyDown` 已自带；焦点在菜单外时由全局兜底） | 归还 `menuOpenerRef` |
| `archiveOpen` / `trashOpen` | 只关弹层，`expanded` 不变 | `preventDefault` + `stopPropagation` | 归还对应按钮 |
| 无浮层、无菜单、非组字 | 照常 `setExpanded(false)` + `writeFlag(EXPAND_KEY, false)` | `preventDefault` + `stopPropagation`（不冒泡到宿主/会话面板，避免被当作「停止当前轮次」连按的一部分） | 30ms 后回到窄条主按钮 |

## 3. 四角避让与回退口径

- 模块级新增 `readRightbarOverride()` / `measureRightbarLeft()` / `rightPanelLeftOf()` / `cornerRightLine()`。
- 仅当 `corner === 'tr' || corner === 'br'` 且读到有效右栏左边界 `rightPanelLeft` 时，右停靠线从 `vw - w - EDGE` 改为 `cornerRightLine(vw, w, rightPanelLeft, sidebarEdge)`（即 `max(sidebarEdge + EDGE, rightPanelLeft - w - EDGE)`）；`safeX` 同步按 `rightPanelLeft - liveW - EDGE` 夹紧，保证不越过左侧会话栏。
- 读数来源优先级：`window.__pitwallRightbarLeft`（显式覆盖，用于宿主/测试）→ `usePanelInfo` 快照中的 `rightbarLeft` 或 `layoutInfo{rightbarShown,rightbar,viewportWidth}` → `[data-rightbar-col]` 的 ResizeObserver/MutationObserver 缓存。无效（≤0、≥视口右缘、比侧栏+最小空间还窄）一律回退 `vw - w - EDGE`。
- 左角 `tl`/`bl` 完全不受影响；`cornerPosOf`、`readDock`、`writeDock`、`resetDock`、存盘格式（`{side,center,top}` 三键 / 四角四键兼容）、`applyCorner` 文案与 `data-corner` 一字未动。
- 性能口径（R213）：`place()` 内不读 `offsetWidth`、不新增常驻 rAF；右栏变化由 `ResizeObserver` + `MutationObserver`（`data-rightbar-collapsed` / `data-rightbar-fullscreen` / `data-animating` / body 子节点）驱动 `setRightbarLeft`，相同值不触发重渲染；`if (el.style.transform !== next)` 守卫保留，重复同步不写 transform。

## 4. 测试与实测

- 新增专测 `test/esc-corner-r236.mjs`，独占端口 **9299**（`Number(process.env.R236_PORT || 9299)`），**21 条断言**，覆盖 8 组：菜单 Esc（焦点在菜单内/外）、`keysOpen` 浮层 Esc、普通 Esc 收起、组字 `isComposing`/`keyCode 229`/输入框 Esc、右上/右下 + 右栏 45%（`rightPanelLeft=660`，卡片 `right=650 ≤ 660−10`）、无右栏读数回退（`right=1190`）、左角不受影响、右栏展开→收起→再展开跟随（`650→1190→650`）且同状态重复同步 0 次样式写入。
- 已加入 `tools/test-all.mjs` 的 `SLOW` 与 `tools/gen-test-table.mjs` 的 `PURPOSE`；`node test/port-map.mjs` 自动识别 9299，6/6 全过。
- 实测（跑前 `Get-NetTCPConnection -LocalPort 9299 -State Listen` 确认空闲）：

| 项目 | 结果 | exit code |
|---|---|---|
| `node test/esc-corner-r236.mjs`（本分支 `client.js`） | ✅ 21/21 通过 | 0 |
| `PITWALL_CLIENT=<1aa10c0:client.js>` 反假对照 | ❌ 13/21，8 条红：1d、3b、4a、4b、4c、5a、5c、8a | 1 |
| 离线回归 `dock` / `robust` / `compat-dsh-04` / `meta` / `smoke` / `jitter` | ✅ 全过 | 各 0 |
| `node --check client.js`、`node test/port-map.mjs` | ✅ 通过 | 0 |
| R232 hooks 顺序静态守卫（离线复算） | ✅ hooks=149, lastHook=4997, firstReturn=5016, boot=5013 | — |

- 未运行任何老的有端口浏览器测试（含 R231 `corner-dock-r231`、原生 `esc-priority` / `menu-keyboard` / `menu-a11y` / `perf-r213`），由统筹合并后串行验收；未跑 `test-all.mjs` / `finalize.mjs` / `bump-build.mjs`，未改 `BUILD`/`HOST_BUILD`，未调 `plugin_manager`、未重启 DSH、未 push。
