# R222 — 一键已完成：清空整个「已达成」组（第 222 轮，先生）

> ⚠️ 第 227 轮起：点击「一键已完成」改走 DSH 原版 `ctx.uiSession.sessionStatus.mark(id,false)`，撤销走 `mark(id,true)`；不再改 doneAck/unreadLocal（见 docs/R227-UNREAD-NATIVE.md）。


来源：先生 00:07「增加一个功能：一键清除已达成的循环动画。…当累积了很多条一直播放该动画时，这不是我想要的；如果我需要连续去点击，又不想去点它，就可以通过『一键已完成』把整个已达成分组给清空。设计这个功能的时候，要仔细考虑它的实用性，并且不要增加性能损耗。」

## 背景

「已达成」组（`groupPhase === 'done'`）的行是 `unread` 的 done 行：
`loopFx` → `.bio-burst-loop` 的循环鲸鱼动画一直转（最多 3 条同时 loop），
只有「点这一行」→ `ackSession(id)` 才会把它变回 idle、停掉动画。累积多了要一条一条点。

## 设计（实用性优先、零额外性能）

**只在「✦ 已达成」组头后面放一个按钮**，不是每行一个，也不进右键菜单：

- DOM：`grouped` 的 full 分支里，`kind: 'group'` 且 `phase: 'done'` 的组后面插 `{kind: 'gack'}` → 渲染成**原生 `<button class="dsh-pitwall-gack">`**
  文案「一键已完成」，`aria-label='一键已完成：清空整个已达成组'`，`title='把整个已达成组标为已读并清空（不动其他组）'`。
- 只在有已达成组时出现（`count > 0`）→ 平时 0 个 DOM。
- **不塞进 group div 里**：group 自己 `role=button`（折叠用）；按钮是它的**下一个兄弟**（`grouped` 的 `gack` 项），
  不会产生 `[role=button] [role=button]` 嵌套（a11y-semantics 通过），也不影响 group 的 `textContent`（同组快照测试不变）。
- 点击 `stopPropagation` → 不会把组折上（`groupfold` 不动）。
- 点一下：`ackDoneGroup(ids)` 批量把 **restRows 里所有 groupPhase==='done' 的 id** 一次性 ack：
  `setDoneAck(next)`（所有 id 的 `updatedAt` 一个对象一次写盘）+ `setUnreadLocal(filter)` 一次；
  语义与逐行 `ackSession` 完全一致 → 整个组回 idle、`bio-burst-loop` 3→0。
- **撤销**：复用既有 `armUndo`（4 秒）→ 底栏「已清空已达成 3 条 · 撤销」；`restore` 就
  `setDoneAck(prevAck); writeDoneAck(prevAck); setUnreadLocal(prevUnread); writeUnreadIds(prevUnread)` 原样恢复。

**不影响其他组**（我们只筛 restRows 里 done 的），被置顶/周期的 done 行不在 restRows 不在内。

## 性能

- 无新监听、无新定时器、无新订阅；点击时 1 次批量 state 更新（不是 N 次 `ackSession`）。
- 唯一在 render 里新增的工作：`if (mode === 'full')` 里把 grouped 过一遍插 1 个 `gack` 项（O(groups)，微秒级）；
  0 个 done 组时也只是这遍扫描（无 DOM）。按钮只有一个 DOM 节点（不是每行一个：那会多 252 个）。
- 未改 Row、未改 CSS 变量/选择器（除 3 条 gack 规则）。

## 验证

新增 `test/done-clear-r222.mjs`（PORT 9174）18 条：
- 源码形状 5 条（gack 样式/只插 done 组/原生 button+aria/ackDoneGroup/中英字典）
- 运行时：已达成组 3 条 → 1 个「一键已完成」btn（prevPhase=done）、无嵌套按钮、bio-burst-loop=3；
  点一下 → 无 done 组、doneRows 0、loopFx 0、done-ack 记 3 条 / unread 清空、groupfold 不变、出现「已清空已达成 3 条 · 撤销」；
  撤销 → 组回来 3 条、loopFx 3、按钮回来。
- 相关回归：smoke 58 ✓、audit 37 ✓、unread-r211 13 ✓、a11y-semantics 16 ✓、list-manage-r197 16 ✓、interaction-r188 6 ✓。
