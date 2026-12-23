# R227 — 未读（已达成）改回 DSH 原版未读逻辑（第 227 轮，先生）

来源：先生「让本插件使用dsh原版的未读标记的逻辑」。

## 结论

撤销 R211 的插件本地未读账本，**直接用 DSH 原版 `SessionStatus.completionUnread`**（`useSessionStatus` 快照）。
官网包：`@deepseek-ai/dsh-client-ui-session-status`（`packages/client/ui-session-status/README.zh.md`、
`src/client/status.ts`、`acknowledge.ts`、`model.ts`）。

## DSH 原版口径（读源码得到的）

- `SessionStatus.completionUnread` 来自宿主的 reading 记录：`manualUnread` 或
  （不在 viewing 里且 `completedTurn > readTurn`）；`completionFailed` = unread 且最近轮次执行报错。
- 可见、聚焦的主视图打开该会话，**一个渲染帧后**自动 `acknowledge`（推进 readTurn）；
  切换主视图（包括刷新后恢复）会在内容到达后清掉该会话的手动未读；窗口聚焦/已打开会话里的
  其他操作**保留**手动未读；`mark(sessionId, unread)` 是官方唯一写入 API，走 Remote 到宿主 reading 记录。
- 这些都由原版的 `@deepseek-ai/dsh-client-ui-session-status` 维护；插件不再替它决定「读没读」。

## 实际改动（client.js）

- 删：`UNREAD_KEY` / `DONE_ACK_KEY`、`readDoneAck/writeDoneAck/readUnreadIds/writeUnreadIds/withLocalUnread`、
  Board 里的 `doneAck` / `unreadLocal` state、`prevRunningRef` / 监视 rawStatusMap 的「running 真→假或
  completionUnread 就 add」effect、`ackSession`、`ackDoneGroup`、7 个全局事件 + window focus 的监听、
  `buildRows` 的 doneAck 参数/「doneAck>=updatedAt → idle」判定。
- `const statusMap = rawStatusMap`：`phaseOf` 的 `'done'` 只看 `status.completionUnread === true`；
  别的原版字段（running / pendingInteraction）照旧。
- 点击看板一行：只 `openSession(id)`，不再本地写 ack；由原版主视图 acknowledge 流程把 completionUnread 清掉。
- 「一键已完成」：改为批量调 `ctx.uiSession.sessionStatus.mark(id,false)`（`markSessions` helper，`Promise.all`），
  不再改本地 state；成功后 4 秒 undo 同样走 `mark(id,true)`。失败或服务未就绪返回 Promise false（不炸）。
  `inject` 增加 `'uiSession', 'uiSession.sessionStatus'`（原版包 README 要求：读 `ctx.uiSession.sessionStatus` 必 inject）。
- 旧 localStorage 的 `dsh-pitwall:unread` / `dsh-pitwall:done-ack` 不再被读 → 旧值自然失效（没删盘也可）。
- 测试夹具 `test/fixtures/boot-flip.js`：加了 `ctx.get('uiSession')` → `{sessionStatus:{mark(id,unread)}}` 桩，
  mark 会改 `st.status` 的 completionUnread 并 emit（原版语义的模拟）。

## 验证

- 新 `test/unread-native-r227.mjs`（12 条，PORT 9178）：无本地账本/无 ackSession、statusMap=rawStatusMap、
  mark 走 sessionStatus、inject 带 uiSession；原版 completionUnread=true→已达成；旧 localStorage unread 不再生效；
  滚轮/按键/focus 不再算已读；completionUnread=false→不再是已达成；running 真→假不自行补记；completionUnread=true→已达成。
- 改 `test/done-clear-r222.mjs`：一键已完成改验 `window.__marked` 的 `mark(id,false)`（撤销 mark true）；
  `test/smoke.mjs` / `test/jitter.mjs` 对应改。删旧 `test/unread-r211.mjs`，test-all/gen-test-table 替换名。
- 仍待全量（见下）。
