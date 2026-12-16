# R201 — 周期任务 × 在跑组同屏（第 201 轮，先生）

来源：先生 14:04 反馈——「修复一部分周期任务显示和在跑分组冲突，导致不能同时显示消失的 bug」。

## 根因

R192 的 `periodBudget = Math.max(0, limit - normalRowsAllNonPeriod.length)` 把 14 条预算全算给了
普通行：20 条普通空闲 + 3 条普通在跑 + 2 条周期在跑 + 1 条周期空闲时预算为 0，
「周期任务」组只剩一个 `data-count=3` 的光组头、一条周期行都不画；而普通在跑组也因预算争抢
被挤掉。周期任务和在跑组不能同时显示。

## 做了什么

- `urgentNormalCount`：普通行里的 等我/失败/在跑 先占，且至少保留 3 个普通名额（R191 的
  period-cap 验收）；`periodBudget = periodExpanded ? Math.min(periodAll.length, Math.max(0, limit - urgentNormalCount)) : 0`。
- 剩余空位优先给周期组（`periodRowsWithin(periodAll, min(periodBudget, limit - restRows.length))`），
  两组同屏都有行，总行数仍不超 `limit`，在跑筛选片仍是 5。
- 新增 `test/period-run-r201.mjs`（7 项）并挂 SLOW 与 PURPOSE。

## 验证

`node test/period-run-r201.mjs` 全过（默认14行、在跑组3条、周期组3条都画、两组同屏、在跑5、
普通在跑未挤掉、收起周期组仍生效）。
