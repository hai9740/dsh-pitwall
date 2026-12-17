# R210 — 面板上下高度可调（第 210 轮，先生）

来源：先生 15:40：「现在面板上下高度不可以调」。

## 改了什么

- **底部高度把手** `.dsh-pitwall-hresizer`：贴 `.card` 底边，5px 高（底栏 `padding-bottom:9px` 里
  被按钮负 margin 占掉 4px，剩下的 5px 空带；`z-index:8` 不盖底栏按钮 —— 测试里用
  `elementFromPoint` 钉住「把手中心命中把手自己」）。中段 `::before` 一根 36×3 横条，悬停 / 聚焦 /
  拖动时亮起。只在 `mode === 'full'` 渲染（compact / rail 不给）。
- **拖底边改高度**：`startHeightResize` 期间直接写内层 `.card` 的 `style.height`，不进 React 状态；
  松手才 `setDragH` + `writeDragH`（`dsh-pitwall:dragh`，0 = 自动按内容长）。
  - 上限 `vh − top − 8`，下限 `DRAG_MIN_H = 220`；窗口变矮时 `applyHeight` 夹到 `vh − 20`。
  - **顶边钉住**：若开始时是居中态（`dock.center = true`），先落成
    `{center:false, top:当前 top}` 再拖（不然一改高度整块跟着定心上下跳）；零位移（只是点了一下把手）
    会把居中态还原。
  - 松手 flash「高度 N px」；`applyHeight` 只在 `resizingRef` 为假时写，避免拖动中被 state 打回。
- **键盘**：把手 `role="separator"` + `aria-orientation="horizontal"` + `aria-valuemin/max/now` +
  `tabIndex=0`；`↑/↓` ±16（Shift ±4，方向＝把底边往哪拖）、`End` 到可用最高、`Home`/双击回自动
  （`resetHeightAuto` → `dragH=0` + 清 localStorage + flash「高度已恢复自动」）。
- **坑**：`cardRef` 指的是外层 `.node`（宽度载体，`.card` 在其中）；高度必须写在内层 `.card` 上
  （新增 `cardElOf()`），写在 node 上内层 auto 高度不跟。flash 条在卡片流内占 25px —— 量「自动高度」
  要等 flash 消失（1.9s）。

## 验证

新增 `test/height-resize-r210.mjs`（14 条，PORT 9150）：把手 role/aria/热区/命中测试；拖 +120 高度跟着长
且顶边不动、写盘；`dock.center` 落成固定 top；键盘 ↓ +16 / ↑ -16；Home 回 466 自动高；双击回自动；
向上拖到底夹 220 且顶边不动；End 到 605（bottom 752 ≤ 760-8）。
