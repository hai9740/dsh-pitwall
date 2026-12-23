# R211 — 未读（已达成）的已读口径（第 211 轮，先生）

> ⚠️ **第 227 轮（R227）已废止本文件的口径**：插件不再自建 dsh-pitwall:unread / done-ack 本地账本，直接用 DSH 原版 SessionStatus.completionUnread（见 docs/R227-UNREAD-NATIVE.md）。本文件仅作历史记录。


来源：先生 20:16：「未读的标记动画的逻辑做好了吗，我认为只有手动点击会话看板里面该条会话，或者是已经在当前会话页面进行滚动、获得焦点等操作，才算已读」。

## 旧逻辑的问题

- `phaseOf()` 判「已达成」只看宿主 `SessionStatus.completionUnread`。
- DSH 自带 `dsh-client-ui-session-status/src/client/acknowledge.ts`：**主视图可见 + 窗口聚焦 + 这条内容已到**
  就在 rAF 里 `acknowledge`（`readTurn = completedTurn`）→ `completionUnread` 立刻变 false；而且
  `status.ts` 里 `viewing = viewVisible() && viewedOpenState === 'open'` 的会话，unread 直接算 false
  （`id !== viewing && ...`）。等于**「把会话摆在眼前」就算读过**，不用任何操作。
- 结果：当前正在看的会话自己跑完 → 看板永远看不到「已达成」；别的会话跑完 → 只要一切过去（哪怕没滚没点）
  也马上算已读。插件原来的 `doneAck` 只在「点看板那一行」时写，挡不住宿主自动 acknowledge。

## 新口径（插件自己记账）

`dsh-pitwall:unread`（localStorage，sessionId 数组）+ 既有 `dsh-pitwall:done-ack`（id → updatedAt）。

- **发现未读**（effect 盯 `rawStatusMap`）：
  1. 宿主 `completionUnread === true`（别处跑完 / DSH 手动标未读）；
  2. `running` **真→假** 的跳变（当前正在看的这条自己跑完 —— 宿主对当前条永远报 false，只能靠它补记）。
- **算已读**（`ackSession(id)`：写 `doneAck[id]=updatedAt` + 从 `unreadLocal` 清掉）只看两件事：
  1. **点看板里这一行**：`openRow` 成功切过去后调 `ackSession`（原 doneAck 逻辑抽出来共用）；
  2. **已经在当前会话页面上操作**：全局捕获监听 `wheel / pointerdown / mousedown / keydown / input /
     touchstart / scroll`（capture，能抓到不冒泡的 scroll）+ `window focus`；`event.target` 在看板浮窗
     自己里面（`closest('[class*="dsh-pitwall"]')`）不算。
- 把 `unreadLocal` 用 `withLocalUnread(rawStatusMap, unreadLocal)` 叠回 statusMap → `phaseOf` /
  `buildRows` / counts / 未读描边 `bio-unread` / 鲸鱼循环 / 达成演出 都自然按新口径走（未读的才动画）。
- 宿主 completionUnread 回弹（点开后会短暂还是 true）由 `doneAck[id] >= updatedAt` 压成 idle；
  `unreadLocal` 里残留的 id 也被 doneAck 降级，不影响显示。会话再次跑完 → updatedAt 变大 → 重新未读。
- 仅本机插件记账（跟 doneAck 一样存 localStorage）；不调用宿主 mark API、不改 DSH 自己的状态。

## 验证

新增 `test/unread-r211.mjs`（12 条，PORT 9151）：别处 completionUnread → 已达成；切到该会话 + 宿主置 false
仍已达成且 unread 保留；看板浮窗内 pointerdown 不算已读；页面按键 → 已读且 unread 清掉；别条 u2 报未读时
在当前页滚动不会误清 u2；点看板 u2 行 → 已读 + done-ack 记下；当前会话 running 真→假 → 插件补记已读；
窗口 focus → 当前会话已读。回归：jitter / gray-dot / export-periods / search-prefix / rail-provider /
regression / smoke / acceptance / review-fixes 全过。
