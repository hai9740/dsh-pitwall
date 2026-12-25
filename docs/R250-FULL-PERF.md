# R250 — 满宽模式也按 2 秒桶去抖

目标：继续优化本插件的性能和流畅度，直到完全不可能优化。

R244 只给 compact 上 2 秒桶，R249 扩到 rail；**满宽（full）仍走严格比较**，40 次同桶流式快照会整块重渲染 40–41 次。

## 一、为什么满宽也可以量化 `updatedAt`

- 满宽时间标签 `timeLabel` 是 **分钟级**（刚刚 / N 分钟前 / N 小时前 / N 天前），不是秒级；
- `updatedAt` 只用于：相对时间标签、排序/分组、`today/week/month` 筛选、`isToday`；
- 2 秒桶最多让这些可见变化延迟 ≤2 秒；
- Unix 午夜是 2000ms 的整数倍，跨午夜必跨 2 秒桶；
- 标题、cwd、blank、origin、running、parentId、ids 顺序、status 仍严格比较，真变化立即刷新。

## 二、改法（只改客户端）

`client.js`：

- `sameBoardList(a, b)` 直接返回 `sameBoardListNarrow(a, b)`；
- 删除 `boardListNarrowMode` 与每 render 的模式镜像赋值；
- `sameBoardListStrict` 保留给对照与回归（不再用于订阅）；
- 全模式（compact / rail / full）统一 2 秒桶量化 `updatedAt`，其余 7 个字段与 ids 顺序仍严格比较。

## 三、R250 实测（`test/full-perf-r250.mjs`，独占端口 9437）

满宽夹具：`expanded=1`、`width=full`、8 个会话、当前 s0、在跑 + 未读完成；40 次同 2 秒桶流式快照（只改 `updatedAt` ±600ms 与 token）：

| 指标 | 基线（master 73804d5，含 R249） | R250 |
|---|---:|---:|
| 满宽重渲染（`.dsh-pitwall-card` 创建） | **40 次** | **1 次** |
| `.dsh-pitwall-node` 创建 | **80 次** | **2 次** |
| DOM 变更（MutationObserver） | 0 条 | **0 条** |
| `offsetWidth` / `/state` | 0 / 0 | **0 / 0** |
| R244 专项满宽 40 次抖动 | 41 次（R244 时） | **1 次** |

真变化（全部立即刷新）：

- 标题变化 → 行文案同步；
- `updatedAt` 跨 2 秒桶 → 重渲染；
- 状态变化（s0 在跑→未读完成）→ 行 `data-phase=done`；
- 新会话加入 → 8→9 行，`new1` 出现；
- ids 顺序变化 → 行序随之变化；
- 满宽时间标签仍为“刚刚”，8→9 行稳定；全程 0 pageerror / 0 未捕获 console.error。

## 四、测试与反假

- 新增 `test/full-perf-r250.mjs`：**10/10** 通过；
- 基线反假（`PITWALL_CLIENT=master client.js` 副本）：**8/10**，关键 2 条（源码口径、40 次重渲染）变红；基线实测 `cardCreates=40, nodeCreates=80`；
- `test/client-perf-r244.mjs` 的源码口径与满宽断言同步到 R250（满宽重渲染 40~42 → ≤4）；compact 断言不变；
- `test/rail-perf-r249.mjs` 的源码口径断言同步到全模式量化；rail 实测不变。

## 五、边界与不做

- 不改 `index.js`、不新增请求、不新增 CSS 规则（949<950）；
- 不改满宽 DOM/表头/底栏/分组/筛选/排序逻辑本身，只减少同桶内的重复重渲染；
- 不改 R242 待机、R244 compact、R249 rail、R246 官方图标、R247 工作区标签、R248 当前完成会话保留；
- `sameBoardListStrict` 保留，便于对照测试与未来需要严格口径时回退。
