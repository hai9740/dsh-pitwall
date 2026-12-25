# R248 — 当前选中的已完成会话不消失

先生 2026-12-25：「当前选中的已完成会话不应该消失」

## 根因

窄版 `compactTierRows(rows, nowMs)` 只收两类：A 层 `run / wait / fail / done`（未读完成），B 层 `now - at <= 1h` 的其它行。

点开一条 >1 小时的未读完成会话时，DSH 原版会自动标已读：`completionUnread: true → false`，`phaseOf` 由 `done` 变 `idle`。它既不在 A 层（不再是未读完成），也不在 B 层（`updatedAt` 已超过 1 小时），于是从窄版掉出；若没有别的任务，还会触发 R237 待机胶囊。用户正选中的会话因此“消失”。

## 修法（只针对当前完成会话，不扩大旧规则）

`client.js`：

1. `sortCompactUrgent(rows, keepCurrentDoneId)` 追加可选第二参：仅当行 `isCurrent === true` 且 id 等于保留 id 时，给 `3.5` 级——排在所有 `done` 之后、B 层之前；不传时行为与原来完全一致（idle 仍被过滤）。
2. `compactTierRows(rows, nowMs, keepCurrentDoneId)` 追加可选第三参：除 A 层四类外，仅把满足上述条件的当前行收进 A；B 层不变；不传时语义不变。
3. `Board` 新增 `keepCurrentDoneRef`（hooks 区、任何条件 return 之前）：
   - `openRow(id)` 在点击瞬间查该行是否 `done`；是则记入 `pendingId`，等 `currentId` 真正切过来时激活（覆盖“切当前会话”与“原版标已读”同帧发生的竞态）；
   - 渲染时若当前行本身已是 `done`（例如宿主从别处切到完成会话、或右键/批量标已读），也直接激活；
   - `currentId` 变化时先释放旧 active；只有 `activeId === currentId` 才传给 `compactTierRows`；
   - 当前行保持 `done → idle` 后 active 仍在，因此保留；切走或切回已读旧 idle 不再保留。
4. 保留行仍是 A 层完整行（`data-compact` 非 1，副标题/读屏/悬停信息都在），`phase` 诚实显示 `idle`（已读），`data-cur=1`；不新增 CSS 规则，不撑行高。

**不做**：不把所有 `isCurrent` 的 idle 都塞进列表——那会让当前旧 idle 永远不进待机，破坏 R237。只有“当前且曾为完成态（点击时或当前渲染为 done）”才保留。

## 验收

`test/current-done-r248.mjs`（独占端口 **9417**，14 条断言）：

1. 初始夹具：当前 RUN、旧完成/近期完成在 A 层、B_30 在 B、OLD_IDLE 不在；
2. 非当前旧完成 `DONE_OTHER` 标已读后照旧消失；
3. 点击走 `openSession`；
4. 当前 `DONE_OLD`（90 分钟前）标已读后仍在窄版：`data-cur=1`、`phase=idle`、`compact` 非 1、只出现一次、不进待机；
5. 保留行排在 done 之后、B 层之前；
6. 读屏 `aria-label` 与悬停 `title` 仍含完整标题；
7. 切到 `DONE_REC` 后旧 `DONE_OLD` 立即释放，`DONE_REC` 正常在 A；
8. 当前 `DONE_REC` 标已读后仍保留（不依赖点击瞬间）；
9. 切到 `B_30` 后 `DONE_REC` 释放降回 B 层（8 分钟内仍可见但不再是当前 A 层保留）；
10. 切回已读旧 idle `DONE_OLD` 不复活；
11. 纯函数不传第三参时默认语义不变；
12. 纯函数只保留 `isCurrent` 的那一行，排在 done 后、B 前且不重复；
13. 当前旧 idle 从未完成过时不保留，仍有 R237 待机胶囊；
14. 全程 0 pageerror。

真机截图：`%TEMP%\r248-shots\01-current-done-kept.png`（不入 git）。

## 回归

`compact-focus-r230`、`standby-capsule-r237`、`standby-perf-r242`、`reading-ready-r233`、`workspace-label-r243`、`intent-opt-r238`、`pin-unread-r234`（源码形状断言同步可选第三参）、`compact-row-r239`、`no-head-r240`、`foot-slim-r241`、`perf-r216`（949<950）、`hooks-order-r232`、`audit`、`meta`、`port-map`、`doc-health`。
