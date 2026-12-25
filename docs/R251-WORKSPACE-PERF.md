# R251 — workspace 比较器只比较 Board 真正使用的字段

目标：继续优化本插件的性能和流畅度，直到完全不可能优化。

## 一、发现

Board 订阅 `useWorkspaces((snapshot) => snapshot, sameWorkspaces)`。但 `sameWorkspaces` 之前严格比较：

- `items[].updatedAt`、`environments[].updatedAt`；
- `snapshot.state` / `phase` / `error`；
- `archivedSessionIds` / `pinnedSessionIds`。

而 Board 实际只用：

- `workspaceNameOf`：`items[].title`、`path`、`sessionIds`；
- `workspaceScopeOf`：`workspaceId`、`defaultEnvironmentId`、`path`、`sessionIds`、`environments[].resources`（kind/path）。

这些未使用字段只要变化，就会绕过 sessions 的 2 秒桶去抖，导致整块 Board 重渲染。

## 二、改法（只改客户端）

`sameWorkspaces` 删除对以下字段的比较：

- items/environments 的 `updatedAt`；
- `state` / `phase` / `error`；
- `archivedSessionIds` / `pinnedSessionIds`。

继续严格比较：

- `workspaceId` / `defaultEnvironmentId` / `path` / `title` / `sessionIds`；
- `environments[].environmentId` / `resources[].kind` / `resources[].path`；
- `items` 与 `environments` 的长度/顺序。

## 三、R251 实测（`test/workspace-perf-r251.mjs`，独占端口 9447）

真实注入 `useWorkspaces`（与 R235 同构的 selectorHook），compact 本工作区模式，3 行（CUR/SAME/WB），CUR 当前行带 `Workspace A` 标签。

| 场景 | 基线（master 4814032，含 R250） | R251 |
|---|---:|---:|
| 20 次只刷新 items/environments updatedAt + state/phase/error + archived/pinned | **10 次 Board 重渲染**（部分批处理）/ 20 次 node 创建 | **0 次 / 0 次** |
| `offsetWidth` 同步读取 | 0 | **0** |
| workspace title 真变 | 立即刷新 | **立即刷新，标签 title 同步 Workspace A2** |
| sessionIds 真变（WB 移出） | 立即刷新 | **立即刷新，本工作区 3→2 行** |
| environment resources 真变 | 立即刷新 | **立即刷新** |
| 纯函数：未使用字段变化 | false（误报变化） | **true（不触发）** |
| 纯函数：title/sessionIds/resources 变化 | false | **false（仍严格）** |
| 全程 pageerror / console.error / hooks 报错 | 0 | **0** |

## 四、测试与反假

- 新增 `test/workspace-perf-r251.mjs`：**8/8** 通过；
- 基线反假（`PITWALL_CLIENT=master client.js` 副本）：**5/8**，静态口径、churn 重渲染、纯函数 3 条变红；基线 churn 实测 `cardCreates=10, nodeCreates=20`；
- R235 workspace-env 回归仍覆盖真实 0.4 快照、空/异常快照回退、本工作区/全部、窄版 A/B 层。

## 五、边界与不做

- 不改 `index.js`、不新增请求、不新增 CSS 规则（949<950）；
- 不改 `workspaceNameOf` / `workspaceScopeOf` / `inWorkspaceScope` 的匹配语义；
- 不改 R242 待机、R244 compact、R249 rail、R250 full 的 2 秒桶口径；
- 若未来 Board 开始使用 workspace `state/phase/error/archived/pinned`，需要把这些字段加回比较器。
