# R229 窄版自动收缩到内容高度

## 先生原话

> 先给你安排第一个活，修复窄版这个下面全是空白的问题，应该自动收缩到只有对话。

## 实测根因

先生截图里的窄版（`mode === 'compact'`，宽 `COMPACT_W = 264`）底栏已经贴在卡片底部（「● 2 在跑 已归档 65 · 取消归档 / 定位当前」），但卡片高约 880px，末行与底栏之间有一大段空白。

用浏览器实测（`test/harness.mjs`，视口 1000×900，窄版 + `localStorage['dsh-pitwall:dragh'] = '800'`）：

- 卡片内联样式被写成 `style.height = '800px'`，实测 `card.height = 800`，`.body`（`flex: 1 1 auto`）被拉到 688px，而内容末行底边距底栏顶部有 **541.8px** 纯空白（另一组 12 个在跑会话下也有 110px 空带）。
- 原因在 `client.js` 的 `applyHeight()`：原先只要 `dragH > 0` 就把高度写到 `.card.style.height` 上，**不区分 `mode`**。而底部高度把手 `.hresizer` 只在 `mode === 'full'` 渲染，窄版里用户既拖不到也双击/按 Home 复位不了这个历史高度；切回窄版时 `dragH` 状态也不会清零，于是一直顶着满宽拖出来的高度（880 或 800 等）。
- 干净 `localStorage`（`dragh` 为空）实测窄版本身是 `style.height = ''` 按内容收缩的：同样数据卡片高 **269.3px**，末行到底栏间距只有 **11px**（`.body` 下内边距 6px 等正常留白），不存在其它撑高空带。因此主凶确为窄版误吃 `dragH`。
- 附带实测到一个协同问题：窄版高度变化超过 140px 时，`place()` 原来的居中逻辑会更新定心高度 `centerH.current.card` 并重新按实时高度算 `(vh - h) / 2`，导致内容一增一减整块面板上下跳（例如 269.3 → 413.3 时顶边从 315 跳到 243，跳了 72px）；若锚点滞后，底边还可能被推到视口外。

## 改法（`client.js`）

1. **`applyHeight()`（约 3876–3884 行）**：
   手动高度只在 `mode === 'full'` 生效：`const want = mode === 'full' && dragH > 0 ? ... : ''`。
   - 窄版 / 窄条统一写回 `style.height = ''`，由 flex 内容自然撑高、`.card` 原有 `max-height: calc(100vh - 20px)` 封顶、`.body` `overflow-y: auto` 内部滚动。
   - 保留「值没变不写 DOM」守卫（`if (el.style.height !== want)`），`mode` 本就在该 `useLayoutEffect` 依赖数组里，切换宽窄即时生效；没有引入任何 rAF 高度循环。
2. **`place()` 居中分支（约 3182–3191 行）**：
   - 窄版（`mode === 'compact'`）一旦完成首次定心，不再因内容增减跨过 140px 阈值而重新定心（`anchor <= 0 || (mode !== 'compact' && Math.abs(anchor - real) > 140)`），顶边钉住不动；满宽原逻辑一字不动。
   - 两种情况（窄版/满宽居中态）统一加底边防出屏夹紧：`y = Math.min(y, Math.max(2, vh - real - EDGE))`，只在底边要超出视口时才把卡片上移兜底，平时不改变 `y`。

## 兼容口径

- **localStorage `dsh-pitwall:dragh` 不删除**：窄版只是「不吃它」，切回满宽仍恢复满宽的手动高度（与 R215 窄版不继承 `dragW` 但保留 `dragw` 记录同一口径）。在满宽里重新拖高、按方向键、Home 或双击回自动全部照旧。
- **窄版定位**：`dock.center === false` 时 `y` 仍按 `clamp(dock.top, 8, vh - h - 8)` 夹紧，顶边尽量不动、底边不出屏；`dock.center === true` 时顶边钉在初始定心位置，底边逼近出屏才上移。
- 未改 `BUILD` / `HOST_BUILD`，未改 `__test` 导出。

## 测试与端口

- 新增 `test/compact-autoheight-r229.mjs`，端口 **9190**（`port-map.mjs` 确认 8800–49151 内无撞车），已加入 `tools/test-all.mjs` 的 `SLOW` 列表，并在 `tools/gen-test-table.mjs` 的 `PURPOSE` 补了说明行（避免下次全量跑完生成「—」行让 `doc-health` 变红）。按要求未运行 `test-all.mjs`。
- 共 **16 条断言**，覆盖：
  - 窄版预置 `dragh=800` → `inlineH === ''`、高 269.3px（<360）、末行到底栏 11px（≤16）、`dragh` 键值仍保留；
  - 窄版 `dragh` 为空 → 高度与带 800 一致（差 0）；
  - 增删行（2 跑 → 5 跑 → 2 跑）、归档弹层开/关、flash 出现/消失 → 高度跟随伸缩、顶边始终钉在 315、静置零抖动；
  - 窄版↔满宽切换 → 满宽恢复 344 宽并吃 `dragh=800`，键盘 `ArrowDown` +16 写盘 `816`、`Home` 清 `dragh` 与内联高正常；
  - 窄版超高（视口 800×420、12 在跑 + 12 条归档弹层）→ 卡片封顶 400（= vh−20）、底边 410 ≤ 420、顶边 10 ≥ 0，`.body` `scrollHeight=205 > clientHeight=92`，滚到底 `scrollTop = 113 = max` 且末行完整可见。
- 反假测试对照：用 `PITWALL_CLIENT` 指回基线 `client.js` 跑同一测试，16 条里 **7 条红**（卡片 800px、空带 541.8px 等被当场抓出），修复版 16/16 全绿。

## 实跑结果（worktree `r229-compact-autoheight`）

| 命令 | 结果 |
|---|---|
| `node --check client.js` | 通过（无输出，exit 0） |
| `node test/compact-autoheight-r229.mjs` | 16/16 ✅ |
| `node test/height-resize-r210.mjs` | 14/14 ✅ |
| `node test/compact-width-r215.mjs` | 8/8 ✅ |
| `node test/port-map.mjs` | 6/6 ✅（97 组、137 端口两两不交，无孤儿） |
| `node test/jitter.mjs` | 全绿 ✅（transform/width 守卫、ResizeObserver 单次、居中定心高度等） |
| `node test/smoke.mjs` | 全绿 ✅ |
| `node test/statemap-fields.mjs` | 14/14 ✅（未改 `__test`，顺手复跑确认） |
| `node test/doc-health.mjs` | 全绿 ✅（识别 122 组、无幽灵行、说明齐） |

修复后截图：`%TEMP%\r229-shots\after-compact.png`（264px 窄版 + `dragh=800`，卡片底边紧贴底栏，不再有大片空白）。
