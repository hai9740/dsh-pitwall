# R209 — 窗口拖动 / 调宽 / 贴边吸附交互重做 + 展开列表改滚动条（第 209 轮，先生）

来源：先生 12-17 14:0x：「优化插件窗口拖动和尺寸调整交互、贴边吸附逻辑、展开列表逻辑（建议用滚动条）」。

## 改了什么

### 拖动
- **整条表头都能起拖**：`startDrag` 原来把 `[role="button"]` 也排掉、标题 span 又 `stopPropagation`，
  344px 宽的表头几乎被按钮占满，能拖的只剩 10px 三点把手。现在只有真控件
  （`button, input, textarea, select, a`）交给自己；标题区也能拖。
  单击标题照常开菜单（`suppressClick` 吞掉拖完那一下 click，不弹菜单）。
- **目标侧提示**：`moveDrag` 按「卡片中心 vs 窗口中线」判左/右（±24px 回差防中线抖动），
  拖动一开始就点亮那一侧的停靠线（`.dsh-pitwall-snap[data-on]`），节点上同时带 `data-snap`；
  离目标线 56px 内保留磁吸（最多 6px）。旧版只有离边 56px 才亮线，可松手在中间也照样吸到最近侧。
- **松手就贴亮线那侧**：去掉「甩动改边」（不再出现亮左贴右）；竖向仍 76px 内回中。
- **Esc 取消拖动**：`cancelDrag()` 把 transform 写回起点、清 `data-dragging`/`data-snap`/提示线，
  不 setDock、不写 `dsh-pitwall:dock`。
- 拖动中节点 `cursor:grabbing`。

### 调宽
- **12px 热区**（原 6px）+ 悬停/聚焦/拖动时亮起 4×30px 竖条（`::before`）。
- **键盘**：`role="separator"` + `tabIndex=0` + `aria-valuemin/max/now`；`←/→` ±16px（Shift ±4px），
  `End` 最宽，`Home` / **双击**恢复自动宽（`dragW=0`，清 localStorage）。
- **可用空间夹紧**：`resizeBounds()` 用与 `cardWidthOf` 同样的 `avail − READING_RESERVE` 算 room，
  `min=min(264,room)`、`max=max(80,min(460,room))`；松手 / 按键 flash「宽度 N px」。

### 展开列表 → 滚动条
- 满宽 / 周期视图 / 搜索：`limit = allRows.length`（全量渲染置顶 + 周期 + 其余），
  不再有 14 行/40 行上限与「另有 N · 展开 / 收起」按钮（底栏那整块删掉；compact 窄档仍用原上限）。
- `.body` 是唯一滚动容器：滚动条 10px、带轨道底色、`overscroll-behavior:contain`、拇指 min-height 32px。
- 既有滚动纪律保留：换内容（搜索/筛选/范围/形态）回顶；同一内容里行集变化按布局表补差。

## 测试

- 新增 `test/interaction-r209.mjs`（15 条，PORT 9149）：标题起拖、提示线、松手贴左、拖完不弹菜单、
  单击仍开菜单、Esc 取消、把手热区 ≥12 / role / 键盘加宽 16px / ←收回 / End / 双击回自动宽。
- 按新口径改的旧组：`show-all-r204`（120 条全量 + 滚到底）、`period-cap`（43 条全量 + 周期视图）、
  `period-count`（折叠/展开 36↔30 行，无「另有」）、`pin-visible`（40 行全量，无「另有」）、
  `scroll-body`（全量 40 行 + 无展开按钮 + 滑条 10px）、`scroll-reset`（G 组改为无展开按钮 + 40 行在）、
  `period-budget-r202`（53 行全量）、`period-run-r201`（26 行全量）。
