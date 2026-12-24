# R234 会话行右键「标为未读 / 标为已读」

## 先生需求与范围

先生在 DSH 0.4.0-alpha.1 看板优化清单里勾了「手动标为未读钉住」这一项：给已读 / 旧会话一个入口，标为未读后自动在窄版 A 层钉住，并同步原版侧边栏未读点。

严格只动本插件本 worktree（`r234-pin-unread`，基线 `1aa10c0`）：不改 `BUILD` / `HOST_BUILD`、不调 `plugin_manager`、不重启 DSH、不跑 `test-all` / `finalize` / `bump-build`、不碰其它插件与 `profiles/desktop`、不 `git push`。

## 官方接口语义依据

来源：官方 `@deepseek-ai/dsh-client-ui-session-status` README 与 DSH 0.4 `ctx.uiSession.sessionStatus`：

- `ctx.uiSession.sessionStatus.mark(sessionId, unread)` 中 `mark(id, true)` 是**手动未读**；窗口聚焦只推进自然已读，自动确认不会清除手动未读；手动未读只在切主视图过去或主动标已读时清除，且连接同一宿主的多个前端共享。
- 看板已有 `markSessions(ids, unread)`（`client.js` 约 2751 行）批量封装 `svc.mark(id, unread)`，且 `phaseOf`（约 1475 行）已把 `completionUnread === true` 归为 `done`，`Row` 据此渲染 `.bio-unread[data-hot="1"]` 原版未读视觉标记。无需新增本地账本或事件监听。

## 入口与状态诚实口径

- 位置：`client.js` 行右键菜单 `rowMenuNode`（约 4824–4885 行）「管理」组内，紧随「置顶这条 / 取消置顶」之后；原生 `button[role="menuitem"]`，沿用 `.menu > button` 既有样式，**不新增 CSS 规则**（`perf-r216` 守 `<950` 红线，实测仍为 948 条）。
- 文案（`DICT.zh` / `DICT.en` 新增两键）：
  - `menuMarkUnread: '标为未读（稍后再看）'` / `'Mark unread (review later)'`
  - `menuMarkRead: '标为已读'` / `'Mark read'`
- 状态诚实：渲染时读 `statusOf(statusMap, menu.rowId)` 的 `completionUnread === true` 判定当前行是否已未读；未读行显示「标为已读」（`data-on="1"`，调 `markSessions([id], false)`），已读行显示「标为未读（稍后再看）」（无 `data-on`，调 `markSessions([id], true)`）。
- 点击先 `closeMenu()`（沿用关闭与焦点归还行逻辑），再 `markSessions([menu.rowId], !menuRowUnread)`；**不乐观更新**，等下一次 `useSessionStatus` 快照刷新后由宿主状态驱动行形态。

## R233 readingReady 联动与老桩兼容

- 菜单项 `disabled: !readingReady`（复用 R233 的 `Board` state），未就绪时 `title: t('readingSyncing')`（`正在同步阅读状态…`）。原生 `disabled` 同时让键盘导航（过滤 `!x.disabled`）和点击都不会触发无谓调用；`markSessions` 自身还有 `readReadingReady(svc)` 实时兜底。
- 老测试桩没有 `readingReady` 时 R233 默认视为就绪；没有 `mark` 时 `markSessions` 返回 `false`，菜单按钮照常渲染、点击不抛错不白屏（专项已测）。

## 窄版 A 层自动联动（零改动）

不改 `compactTierRows` 或 `shouldCompactRow`：`mark(id, true)` → 宿主 `completionUnread = true` → `phaseOf` 归 `done` → R230 `compactTierRows` 的 A 层自动纳入，且 `shouldCompactRow` 对 `phase === 'done' && unread === true` 返回 `false`，故是 A 层完整行（`data-compact` 非 `1`）而非紧凑行；`Row` 同步亮 `.bio-unread[data-hot="1"]`。反向 `mark(id, false)` 后按 R230 口径：1 小时内落 B 层紧凑行，超 1 小时从窄版消失。

## 专项测试与实测

- 新增 `test/pin-unread-r234.mjs`，端口 **9277**（`Number(process.env.R234_PORT || 9277)`，独占空闲；`port-map.mjs` 识别 102 组 / 142 端口两两不交、无孤儿），已加进 `tools/test-all.mjs` 的 `SLOW` 与 `tools/gen-test-table.mjs` 的 `PURPOSE`。
- 可控桩：`ctx.uiSession.sessionStatus.mark` 记录 `[id, unread]` 并写回 `statusMap.completionUnread` 广播；支持 `ready=false`、`noMark`、`legacy` 三种注入。
- **19 条断言**，覆盖：中英字典与源码形状、菜单项 `role=menuitem` 与视口内无嵌套按钮、满宽已读会话 `mark(c1,true)` 与焦点归还、状态同步 `phase=done` + 原版未读点、窄版已读会话操作自动钉进 A 层完整行、已未读行显示「标为已读」并 `mark(id,false)`（1 小时内落 B 层 / 超 1 小时消失两种分支）、`readingReady=false` 原生 `disabled` 与点击零 `mark`、就绪后解禁、无 `mark` 老桩不抛错不白屏、运行时 CSS 规则 <950。

实跑（worktree 内，每次跑前查 `Get-NetTCPConnection -LocalPort 9277 -State Listen` 空闲）：

| 命令 | 结果 |
|---|---|
| `node --check client.js` | exit **0** ✅ |
| `node test/pin-unread-r234.mjs` | exit **0**，**19/19** ✅ |
| `node test/port-map.mjs` | exit **0**，**7/7** ✅（无撞车、无孤儿） |
| `node test/meta.mjs` | exit **0**，**23/23** ✅ |
| `node test/doc-health.mjs` | exit **0** ✅（清单 127 行 / 128 组，缺说明 0 行；新组尚未重生表属正常中间态） |

**反假对照**：用 `PITWALL_CLIENT` 指向 `git show 1aa10c0:client.js` 的 `%TEMP%` 副本跑同一测试 → exit **1**，**10 条关键断言变红**（菜单无「标为未读」项、`mark` 计数 0、窄版 `c1` 仍在 B 层紧凑行、已未读行无「标为已读」等）；临时副本用完即删，工作区 `client.js` 未受影响。

老的有端口回归与 `test-all` 留给统筹合并后串行跑（避免与并行同事的工作撞端口）。
