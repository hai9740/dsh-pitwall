# R205 — 正式界面不再自动轮询（第 205 轮，先生）

## 背景

先生 2026-12-16 提出「对话列表不要再一直自动刷新」：看板在正式界面可见时，
`/plugin/dsh-pitwall/state` 仍由 token 轮询每 8~20 秒拉一次（失焦 60 秒），
另有 30 秒 `setTick` 触发的整组件重渲染、10 秒侧栏兜底 `setInterval`。

## 做了什么

- `client.js` 轮询 effect 的初始 `load()` 之后：正式模式（`__pitwallHarness === false`）
  只做初始加载 + `visibilitychange` 回到前台补一次，**不再** `setTimeout(tick, nextPollMs())` 自调度。
  手动「刷新」按钮 `.dsh-pitwall-rf` 仍调用 `loadRef.current()`。
- `client.js` 的 30 秒时间滴答 effect：正式模式直接 `return undefined`（不再每 30 秒全组件重渲染）。
- `client.js` 的侧栏 10 秒兜底 `startPoll`：正式模式不再 `setInterval`（ResizeObserver 仍在）。
- 旧回归夹具（`window.__set` / `__pitwallHarness=true`）保留原轮询行为，不动旧断言。
- 新增 `test/quiet-poll-r205.mjs`（4 项）：首次加载会拉一次 → 静置 8.5s 不 fetch → 刷新按钮在 → 点刷新按钮仍能手动刷新。

## 验证

`node test/quiet-poll-r205.mjs` 全过；smoke、audit、no-minimize-r200、review-fixes、list-manage-r197 全过。
