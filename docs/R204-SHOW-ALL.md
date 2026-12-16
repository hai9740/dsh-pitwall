# R204 — 取消普通视图 40 行封顶，显示所有会话（第 204 轮，先生）

## 背景

先生 19:58 反馈「不能显示所有会话在会话看板，请修复」。
复现：120 条空闲会话时默认画 14 行、底栏「另有 106 · 展开」；点三次到 40 行后
`MAX_ROWS_MORE=40` 的 limitCap 把 limit 卡死，底栏仍喊「另有 80 · 展开」但怎么点都不再变。

## 做了什么

- `client.js` 的 `limitCap` 从 `search ? allRows.length : Math.min(allRows.length, MAX_ROWS_MORE)`
  改为 `allRows.length`：取消普通视图 40 行封顶，仍按 `MORE_BATCH=10` 分批，直到全部。
- `test/period-cap.mjs` 原来断言「连续展开能到 40 行封顶」，改为「能到全部 43 行」。
- 新增 `test/show-all-r204.mjs`（6 项）：120 条会话 14→24→>40→120，全部显示后不再有「另有 N · 展开」。

## 验证

`node test/show-all-r204.mjs` 全过；`period-cap` 同步通过。
