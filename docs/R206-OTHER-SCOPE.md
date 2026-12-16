# R206 — 「其他工作区 N」只数真的会多出来的可显示会话（第 206 轮，先生）

## 背景

先生 2026-12-16：「是不是之前归档对话的时候造成了有两套对话记录，现在会话看板插件不能显示全部对话，会有两个版本」，并追问「是不是所有对话都搜得到的？…今天用的都没有，都搜不到，或者是互斥显示的」。

## 查到的真问题（数字来自本机 workspace.json）

- `list.ids.length` 934 条 = 非 subagent 272 条 + subagent 662 条（当时快照）；当前默认 cwd 只有 139 条。
- `client.js:9842-9843` 的 `otherScopeCount = list.ids.length - allRows.length - hiddenIds.size` 把 **全部 subagent / 已归档 / 空白会话** 都算成「其他工作区」：**934-139 = 795**，而点「全部」实际只多 **133** 条（272-139）。
- 别的 bug：已归档 id 从 `allRows` 里扣了，这个公式只减 `hiddenIds`，没减 archived → **每归档 1 条反而 +1**。
- 「两套对话记录」= subagent 会话的裸 uuid 文件（`origin: subagent`，无 `session-` 前缀），不是重复记录；「搜不到」主要是默认范围之外的会话在错误数字背后显示不全。

## 修了什么

- `client.js` 的 otherScopeCount 只数「点全部后真会多出来的可显示行」：非 subagent、不在 `skipIds`（hidden+archived+trashed）里、非空白 idle、`cwd` 与当前会话不同。默认显示数 = 5 条、计数应 3 的夹具里，旧版显示 7，修后 3。
- 新增 `test/other-scope-r206.mjs`（6 项，PORT 9135）：默认 5 条 / 「其他工作区 3」/ 不画 subagent·归档·空白 / 点「全部」→ 8 条 / 全范围仍不画 subagent / 按钮消失。旧 client 跑它 1 条 ✗（「其他工作区 7」）→ 新 client 6/6 ✅。

## 验证

`node test/other-scope-r206.mjs` 6/6 ✅（旧 client 1 条 ✗ 证明真能抓 bug）。
`node --check client.js`、`node --check test/other-scope-r206.mjs` 过。
