# R249 — rail 折叠窄条流式去抖

> 2026-12-25 R250 起，满宽（full）也纳入 2 秒桶量化，全模式统一；本文“满宽仍严格”的描述为 R249 当时口径，最新以 `docs/R250-FULL-PERF.md` 为准。

目标：继续优化本插件的性能和流畅度，直到完全不可能优化。

R244 已把 **compact 窄版**的 `useSessions` 相等函数按 2 秒桶量化 `updatedAt`，但 **rail 折叠窄条**仍走满宽严格比较。rail 不显示相对时间，只用 `updatedAt` 判断“是否今天”（`at >= dayStart`），流式快照每秒抖动时仍会整块 Board 重渲染。

## 一、基线实测（master 420e2f6，R249 之前）

真实 rail 夹具：`expanded=0`，仅“在跑 + 未读完成”（不含 wait/fail，避免自动展开成 compact），8 个会话，当前 s0，dock 右下。

40 次流式快照，只改 `updatedAt`（同一 2 秒桶内 ±600ms 抖动）与 token：

| 指标 | 基线 |
|---|---:|
| rail 重渲染（`.dsh-pitwall-rail` 创建） | **40 次** |
| `.dsh-pitwall-node` 创建 | **80 次** |
| DOM 变更 | 0 条（DOM 无变化，但 React 仍整块重渲染） |
| `offsetWidth` 同步读取 | 0 次 |
| `/state` 请求 | 0 次 |

## 二、改法（只改客户端，一行条件 + 注释）

`client.js`：

```js
boardListNarrowMode = mode !== 'full'
```

- `compact` 与 `rail` 都用 R244 的 2 秒桶量化口径；
- `full` 满宽仍走 `sameBoardListStrict` 严格口径，一字不改；
- 相等函数引用保持模块级稳定（不新建闭包），切模式后下一拍生效；
- rail 的 `updatedAt` 只用于 `isToday`；2 秒桶不会吞掉跨午夜（Unix 午夜是 2000ms 的整数倍，午夜必跨桶）。

## 三、R249 实测结果（`test/rail-perf-r249.mjs`，独占端口 9427）

| 场景 | 基线 | R249 |
|---|---:|---:|
| 40 次同 2s 桶流式快照 → rail 重渲染 | 40 次 | **1 次** |
| 40 次同桶快照 → `.dsh-pitwall-node` 创建 | 80 次 | **2 次** |
| 40 次同桶快照 → DOM 变更 | 0 条 | **0 条** |
| 40 次同桶快照 → `offsetWidth` / `/state` | 0 / 0 | **0 / 0** |
| 40 次快照后 rail 状态 | 折叠、7 枚点 | **折叠、7 枚点** |
| 标题真变 | 立即刷新 | **立即刷新（rail 点 title 同步）** |
| `updatedAt` 跨 2s 桶 | 立即刷新 | **立即刷新** |
| 状态变化（s0 在跑→未读完成） | 立即刷新 | **立即刷新（2 枚 unread 点）** |
| 新会话加入 | 立即刷新 | **立即刷新（rail 点阵出现）** |
| ids 顺序变化 | 立即刷新 | **立即刷新** |
| 全程 pageerror / console.error / hooks 报错 | 0 | **0** |

## 四、测试与反假

- 新增 `test/rail-perf-r249.mjs`：**10/10** 通过；
- 基线反假（`PITWALL_CLIENT=master client.js` 副本）：**8/10**，关键 2 条（源码口径、40 次重渲染）变红，基线实测 `railCreates=40, nodeCreates=80`；
- R244 专项的源码形状断言同步为 `boardListNarrowMode = mode !== 'full'`；R244 的 compact/full 实测断言不变。

## 五、边界与不做

- 不改 `index.js`、不新增请求、不新增 CSS 规则（949<950）；
- 不改 rail 的 DOM、点阵、折叠/展开、wait/fail 自动展开、右键/键盘/拖拽；
- 不改满宽严格比较；不改 R242 待机、R244 compact 收益、R246 官方图标、R247 工作区标签、R248 当前完成会话保留。
