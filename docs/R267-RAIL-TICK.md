# R267 — 性能复核与 rail 时间滴答减负

## 一、复核三个候选

先生「继续」后，先量收益再决定改不改：

| 候选 | 实测 | 决定 |
|---|---|---|
| `sameStateMap` 比较器 | 20/80/240 会话约 **0.02 / 0.08–0.10 / 0.27–0.30ms 每次**（5,000 次均值）；把 `scalars` 数组提出去无收益 | **不改**：每 8 秒轮询一次，占比可忽略，改动只会增加回归面 |
| `usePanelInfo` 双订阅 | Board 每次渲染调用 2 次 selector；31 秒内 Board 2 次渲染共 4 次调用；合并成一个对象选择器可能让布局字段变化时多渲染 | **不改**：收益微秒级，风险大于收益 |
| rail 30 秒 tick | 8 会话约 1ms/30s；**240 会话 rail 实测 30s tick 触发约 147ms 长任务**（JSX 19.6ms + buildRows 等），因为隐藏卡片仍渲染 240 行 | **改**：R267 |

测量方式：真实 Chromium + React 18 开发版（测试夹具），`React.createElement` 计数/计时 + `PerformanceObserver(longtask)` + rAF 帧间隔；`sameStateMap` 用 Node 微基准，构造 20/80/240 会话的完整 entry。

## 二、R267 改法

`client.js` 的 tick effect：

- 依赖从 `[standby]` 改为 `[standby, mode]`；
- `mode === 'rail'`：不再起 30 秒 `setInterval`，改为一个到本地次日 00:00:00.050 的 `setTimeout`，跨日时 `setTick` 一次并重新排下一天；
- 非 rail（compact / full）：仍是原 30 秒 `setInterval`，待机 `standby` 仍完全停 tick；
- `visibilitychange` 恢复可见时仍补一次 tick 并重启；
- rail 容器增加 `onMouseEnter` / `onFocusCapture`：rail 模式下悬停或键盘聚焦预览时补一次 tick，刷新预览里的相对时间文案（`:hover` 显示预览，不改变 DOM 结构）。

**0 新 CSS、0 新 hook、不改 DOM 结构、不改 index.js**。rail 的 `doneToday` / “今天”圆点靠午夜 tick 正确跨日。

## 三、验证

新增 `test/rail-tick-r267.mjs`（独占端口 **9547**，7 条）：

1. 源码：rail 分支只排午夜 timeout；非 rail 仍保留 `setTick((n) => n + 1), 30000`；effect 依赖 `[standby, mode]`；
2. 240 会话 rail 夹具：隐藏卡片仍在、注册 20s 侧栏兜底但**不注册 30s tick**；
3. rail 31 秒：只允许 20s 侧栏兜底那一次重渲染（`nodeCreates <= 2`），**无 ≥100ms 长任务**；
4. rail 悬停预览：补一次 tick，`nodeCreates` 增加；
5. 240 会话 rail 全程 0 pageerror；
6. 午夜跨日（伪时钟 23:59:55）：rail 显示「全 ✓1」，00:00 后自动 tick 成「全」（`doneToday` 归零），仍保持 rail；
7. 午夜 rail 全程 0 pageerror。

结果：**7/7 通过**；全量 `node tools/test-all.mjs`：**159 组 / 2461 条断言全绿**。

## 四、边界

- 只改 `client.js` 的 tick effect 与 rail 容器事件，不改隐藏卡片渲染（保持展开过渡与既有测试 DOM 契约）；
- rail 预览相对时间在悬停/聚焦时刷新；若预览长时间保持打开且不移动鼠标，分钟级文案可能到下一次悬停/跨日才更新（30 秒 tick 原本也只在 30 秒粒度刷新）；
- R242 待机停 tick、R244 非 rail 30 秒 tick、R249 rail 流式去抖口径均保留。
