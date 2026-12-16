# R202 — 周期组预算把普通会话挤没（第 202 轮，先生）

来源：先生 15:39 反馈——「前一个提问的问题，同时也导致不能显示所有会话在会话看板，请修复」。

## 根因

R201 的 `periodBudget = Math.min(periodAll.length, Math.max(0, limit - urgentNormalCount))`
把 `limit - urgentNormalCount`（14-3=11）条预算全给了周期组。20 条普通空闲 + 3 条普通在跑 +
30 条周期空闲时：`periodBudget=11`，`restRows=normalRowsAllNonPeriod.slice(0, 3)` 只剩 3 条
普通在跑，20 条普通空闲一条不显示（底栏「另有 N」也展示不全）。

## 做了什么

- `periodCap = Math.max(1, Math.floor(limit / 4))`（limit=14 → 3）
- `periodBudget = periodExpanded ? Math.min(periodAll.length, Math.max(periodCap, limit - normalRowsAllNonPeriod.length), Math.max(0, limit - urgentNormalCount)) : 0`
  —— 恢复 R191 的 1/4 上限，普通行排满后再补足；`limit - urgentNormalCount` 的活跃行硬上限保留，
  等我/失败/在跑仍一个不挤。
- 新增 `test/period-budget-r202.mjs`（6 项）并挂 SLOW 与 PURPOSE。

## 验证

`node test/period-budget-r202.mjs` 全过：14 行、普通在跑 3 条、普通空闲 0–7 仍可见、
周期组 ≤3 条、周期组计数 30、两组同屏。R201 / period-cap / period-count / period-fold /
period-tag / period-compact 同轮回归全过。
