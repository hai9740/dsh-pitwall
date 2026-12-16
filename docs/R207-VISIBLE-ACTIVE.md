# R207 — 「在跑」组被周期任务组吞掉 + 跨区活跃/周期标签被本工作区筛没（第 207 轮，先生）

来源：先生 00:15 看完 00:12 的截图后——「现在的对话看板里面根本就没有显示真实在跑的任务，还缺了一些内容，还有周期。我之前打的周期标签怎么不见了？比如季度那个任务。」

## 截图读数（00:12，状态快照 at 19:33:02，build 2026-12-16.02）

- 顶部筛选片写着「在跑 2」，但整个列表没有一条「正在跑」组头。
- 周期任务组写 5 条，可 `dsh-pitwall:period-tags` 里是 7 条——少的两条恰好是
  `session-a8587a4d…`（quarter，「🗓️ 12月交通安全学习会议议程」）和 `session-d118bb57…`（week，「群报数小程序」）。
- 这两条和「我开发 Magpie 性能跟踪插件」「这个看板对话」两个 cwd 都是
  `D:\Documents\deepseek-harness\default-workspace`；当时当前会话是「月度会议」，cwd `D:\Documents\车辆管理工作`。
  在「本工作区」的 cwd 过滤下，这一批全被滤掉。周期标签没丢，是看不见。

## 两个真因

1. `periodAll = allRows.filter(row => !pinIdSet.has(row.id) && isPeriodicRow(row))` 把**活跃**的周期行
   也从 `normalRowsAllNonPeriod` 里整条摘走（`periodAllIdSet`）。当时 2 条在跑（月度会议 / 整理ETC发票台账(1)）
   恰好都带周期标签 → `groupRows(restRows)` 里没有 `run` → 「在跑 2」的 chip 有数、没有组。
   这是 R201/R202 预算修复没覆盖到的一层：预算够了，行被归错组。
2. `buildRows` 的 cwd 过滤是 `if (!showAll && summary.cwd !== cwd) continue`，对**活跃行**和**带周期
   标签的行**也一律滤掉 → 别区的「Magpie」「对话看板」在跑看不见，季度标签、群报数小程序也一起消失。

## 修了什么

- `client.js` 新增 `isActiveGroupRow(row)`（`groupPhase` ∈ wait / fail / run）：
  `periodAll` 只收 `isPeriodicRow(row) && !isActiveGroupRow(row)` 的**非活跃**周期行。
  活跃的周期行回状态组（仍在 `allRows`，行内周期胶囊照旧），不在周期组重复。
- `buildRows(..., prevOrder, periodTagIds)` 第 13 个可选参数（旧调用不传即 undefined，行为不变）：
  `!showAll` 时 cwd 不同时，若 `effectivePhaseOf` 是 wait/fail/run 或 `periodTagIds.has(id)` 就**不 continue**。
  Board 把 `periodTags` 里非 none 的 id 组成 `Set` 传进去。
- `otherScopeCount` 同步扣掉这些已被本区放行的别区活跃/周期行（否则「其他工作区 N」还是点全部才多出来的旧数）。

## 验证

- 新增 `test/visible-active-r207.mjs`（9 条，PORT 9147）：在跑组 4 条（2 本区周期在跑 + 2 别区活跃）、
  周期组 5 条（3 本区 + 季度/周）、活跃周期行不重复、`其他工作区 3`、总行数 11。
- `test/period-run-r201.mjs` 按新口径改：在跑组 5 条（3 普通 + 2 周期在跑）、周期组 1 条（只剩周期空闲）。
- 同轮回归：period-budget-r202 / period-cap / period-fold / period-count / other-scope-r206 / jitter / smoke 全过。
