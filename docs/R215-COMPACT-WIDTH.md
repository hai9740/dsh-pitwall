# R215 — 窄版宽度不继承满宽拖出来的 dragW（第 215 轮，先生）

来源：先生 13:53 截图（窄版看板）+「窄版显示与窗口调整有冲突」→ 14:40 澄清：
「我在正常版拖动调整宽度，切换到窄版会继承这个宽度，窄版这么宽不合理，窄版应该按照窄版的优先级去调整尺寸」。

## 查到的冲突

- 点宽度按钮（`-w`）从满宽切窄版时本来就会 `setDragW(0)` → 264 ✔（探针实测：满宽拖到 420 再点按钮 → 264）。
- **真正继承宽度的是「拖窄跨过 344」这条路**：满宽拖到 420（dragW=420）→ 再往窄拖到 300 → `modeOf`
  的 dragW 分支 `Math.min(dragW, usable) >= CARD_MAX_W(344) ? 'full' : 'compact'` 判成 compact，
  但旧 `cardWOf` 是 `if (dragW > 0) return room` —— 不管 mode，直接回 dragW（=300）→ **窄版宽 300**。
- 复现（harness）：760×900、14 条会话、width 未设（auto，满宽 344）→ 拖宽把手到 420 → 再拖窄到 300：
  旧：mode=compact、**w=300**；改后：mode=compact、**w=264**。

## 改了什么（client.js，一行）

旧：
```
function cardWOf(mode, vw, dragW, dockSide, sidebarRight, readMin) { const room = cardWidthOf(...)
  if (dragW > 0) return room
  return mode === 'compact' ? Math.min(COMPACT_W, room) : room
}
```
新：
```
  const room = cardWidthOf(...)
  return mode === 'compact' ? Math.min(COMPACT_W, room) : room
```
即：**窄版一律按窄版口径 `min(COMPACT_W=264, room)`**（窗口不够按 room 夹紧）；满宽才吃 dragW（344→460）。

## 行为

| 场景 | 结果 |
|---|---|
| 满宽拖宽到 420 | full / 420（自定义宽不变） |
| 420 再拖窄跨过 344（到 300） | compact / **264**（不继承 300）；dragw 记录仍在，但窄版不吃它 |
| 窄版 + 窗口 460 | 250（min(264, room) 夹紧），窗口回 760 → 264 |
| 窄版点宽度按钮 → 满宽 | 344、dragw 清空 |
| 满宽拖到 420 → 点宽度按钮切窄版 | 264（dragw 清空） |

注：窄版下用把手拖出的 265–343 那种中间宽度不再保留 —— 松手即回 264（窄版口径）；要更宽就拖过 344 进满宽档，或点按钮。

## 验证

- 新增 `test/compact-width-r215.mjs` 9 条（PORT 9160）：上面 5 个场景 + dragw 记录检查。
- 相关回归：`interaction-r209`、`height-resize-r210`、`perf-r213`、`narrow-cover-r196`、`period-compact`、
  `list-manage-r197`、`dock`、`smoke` 全过。
- 全量 **111 组 / 1714 条**全过（ship exit 0）；build **2026-12-18.06**。
