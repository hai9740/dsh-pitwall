# R273 — 达成动画的鲸鱼循环改回原版

先生反馈：**「达成动画中的鱼的动画用原来那个，现在这个左右横跳不正常」**。

## 问题

R271 把达成未读的鲸鱼循环 `@keyframes bio-whale-loop` / `bio-whale-loop-narrow` 从
「跃起 → 侧落 → 淡出 → 等待下一轮」改成了整周期可见的轨迹：
`translate(206→224→246→268→282→276→256→230→212→206)`，鲸鱼在行内左右来回横移，观感是左右横跳。

## 修法

只还原这两条 keyframes 为 R271 之前的原版：

- `bio-whale-loop`：`0% opacity 0 → 3% opacity 1 → 14% 跃起 translate(246,-15) → 24% 落 translate(272,-3) → 30% translate(288,8) → 33% opacity 0 translate(296,12) → 100% 回到起点`
- `bio-whale-loop-narrow`：同样的节奏，窄版位移 `148 → 186 → 206 → 220 → 228`。

保留 R271 的其他改动：默认 `lite` 档循环可见（≤3 条）、loop 与一次性达成并行、`[data-loop="1"]` 隐藏一次性鲸鱼、wait/fail 鲸鱼状态动画。
`client.js` 功能逻辑与 CSS 规则数不变（仍 982）。

## 测试

`test/achieve-lite-r218.mjs` 增加一条静态断言：`bio-whale-loop` / `bio-whale-loop-narrow` 是原版关键帧（含 `3%{opacity:1}`），不再包含 R271 的 `translate(224px,-6px)` / `translate(166px,-6px)`。

回归：`achieve-lite-r218`（含 R273 新断言 7/7）、`compact-anim-r265`、`done-clear-r222`、`anim-alive-r255`、`run-speed`、`lite-spin-r257`、`compact-row-r239`、`workspace-colors-r252`、`foot-slim-r241`、`meta`、`smoke` 全过。

全量 `node tools/test-all.mjs`：**160 组 / 2471 条断言全绿**。轨迹实测（lite、窄版达成行）：`bio-whale-loop-narrow` 可见阶段 X 单调 169→224（不再左右回摆），约 1.28s 后 opacity 归 0 等待下一轮，与 R271 之前一致。

顺带把 `client-perf-r244` 的缩放等待加稳：等卡片钉回视口内（最多 2s）再量，避免弱机并发下 180ms 未完成位置更新造成误报（原失败 `bottom 764 / vh 760`，与鲸鱼无关，单跑多次均通过）。
