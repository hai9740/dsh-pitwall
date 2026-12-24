# R235 「本工作区」筛选对齐 0.4 多目录工作区环境

## 目标与边界

先生针对新版 DSH `0.4.0-alpha.1` 的看板优化清单勾了本项。旧口径在 `client.js` 的 `buildRows` 里只比单目录 `summary.cwd !== current.cwd`，0.4 工作区升到 v3 环境后同工作区其他目录的会话会被漏掉。

严格只做这一项：不推送 git、不碰其它插件或其它 worktree、不改 `BUILD` / `HOST_BUILD`、不改 `DICT`、不调 `plugin_manager`、不重启 DSH、不跑 `test-all` / `finalize` / `bump-build`、不动窄版 A/B 层 / 右键菜单 / `place()` 定位。

## 0.4 官方依据与实核字段（本机安装包源码，只读）

来源：`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar` 内：

- `dsh/desktop-runtime.json` 对应的 0.4 升级指南 `workspace-environment/guide.zh.md`：`workspace` 存储域升到 v3；一个工作区拥有环境 `defaultEnvironmentId`，环境资源是一组有序 `{ kind: 'dir', path }`（第一个是主目录）；`WorkspaceView.path` 只表示默认环境主目录；会话归属不再只看会话 `cwd`。
- `@deepseek-ai/dsh-api-workspace-controller/src/client/model.ts`（40–49、482–491 行）实核 `WorkspaceSnapshot`：

```ts
export interface WorkspaceSnapshot {
  readonly items: readonly WorkspaceView[]
  readonly archivedSessionIds: readonly SessionId[]
  readonly pinnedSessionIds: readonly SessionId[]
  readonly state: 'idle' | 'loading' | 'error'
  readonly phase: 'pending' | 'ready'
  readonly error: RemoteFailure | null
}
```

- 同包 `src/types.ts`（18–47、221–228 行）实核 `WorkspaceView` 与 `EnvironmentView`：

```ts
WorkspaceView = { workspaceId, defaultEnvironmentId, path, title, sessionIds, createdAt, updatedAt }
EnvironmentView = { environmentId, resources: readonly EnvironmentResource[], createdAt, updatedAt }
EnvironmentResource = { kind: 'dir', path }
WorkspaceBaseline = { items, environments, archivedSessionIds, pinnedSessionIds }
```

**关键实核结论（与预估不同，按真实结构落地）**：

1. `WorkspaceSnapshot` **不含 `environments` / `resources`**；工作区行不内嵌它的环境。README.zh.md 第 47 行明确：`ctx.workspaces.environments` 是已下发环境的裸可观察源，独立于 `WorkspaceSnapshot`，消费方用行的 `defaultEnvironmentId` 找到该 Workspace 的环境。
2. `cordis_inspect`（client / Slots / `shell.overlay`）实核 `standardProps` 只有 `useWorkspaces: SnapshotSelectorHook<WorkspaceSnapshot>`，**没有** `useEnvironments`；另有 `useWorkspaceAccess` 等，不含环境目录列表。
3. `@deepseek-ai/dsh-workspace/README.zh.md` 第 94 行：「会话属于记着它 id 的那个项目：会话的目录不决定任何事」。所以真实 0.4 下 `WorkspaceView.sessionIds` 才是同工作区多目录会话的权威账目（不管该会话当前 cwd 在环境的哪个目录）；`path` 只是主目录。

## 实现位置与判定口径

`client.js`（CRLF 保持）：

1. **纯函数块**（`sameBoardStatus` 之后约 1180–1287 行，并随 `__test` 导出）：
   - `normWorkspacePath`：`/` 与 `\` 归一、小写（`Windows` 大小写不敏感）、去末尾分隔符。
   - `pathInsideWorkspace(cwd, dir)`：`cwd === dir` 或 `cwd` 以 `dir + '/'` 开头（带分隔符边界，避免 `D:/work` 误匹配 `D:/work2`）。
   - `sameWorkspaces(a, b)`：引用稳定相等函数，仿 `sameBoardList` / `sameBoardStatus` 只比 `items` 的关键字段、`archivedSessionIds`、`pinnedSessionIds`、`state`、`phase`、`error`（及可选 `environments`），流式每帧快照换新但内容没换时不让 Board 重渲染。
   - `workspaceScopeOf(snapshot, currentId, cwd, environments)`：
     - 找当前会话所属工作区：**优先**按 `item.sessionIds` 含 `currentId` 判定；**无 `sessionIds` 时回退**按目录匹配（`cwd` 等于或位于 `item.path` 子目录，取最长/最具体者）。
     - 构造 `{ sessionIds: Set, dirs: string[] }`：`dirs` 取该工作区 `item.path`，再按 `defaultEnvironmentId` 从可选 `snapshot.environments` / `props.workspaceEnvironments`（`EnvironmentView[]`）收集 `resources` 里 `kind === 'dir'` 的 `path`。认不出快照或找不到所属工作区时返回 `null`。
   - `inWorkspaceScope(summary, id, scope, currentCwd)`：`scope === null` 时严格返回 `summary.cwd === currentCwd`；否则命中 `scope.sessionIds` 或 `summary.cwd` 落在 `scope.dirs` 内（含子目录、大小写/斜杠归一）即算本工作区。
2. **`Board`**（约 2770–2796 行）：从 `props.useWorkspaces` 取 `shell.overlay` 标准 props；`PitwallOverlay` 原本就 `Object.assign({}, props, ...)` 整包透传给 `Panel → Board`。`const workspaceSnapshot = typeof useWorkspaces === 'function' ? useWorkspaces((snapshot) => snapshot, sameWorkspaces) : null` 放在 `useSessions` / `useSessionStatus` 两个 hook 之后、**任何条件 return 之前**（R232 静态守卫通过）；`props` 在组件生命周期内不变，hook 数量稳定；不传该 prop 恒为 `null`。
3. **`buildRows`**（约 1995、2066 行）：新增可选第 13 参 `workspaceScope`，只把 `!showAll` 条件从 `summary.cwd !== cwd` 换成 `!inWorkspaceScope(summary, id, workspaceScope, cwd)`；三处调用点（主渲染、导出 CSV）透传 `workspaceScope`。

## 兼容回退红线

以下任一情形 `workspaceScopeOf` 返回 `null`，`buildRows` 完全回退到旧 `summary.cwd === current.cwd` 口径：

- `useWorkspaces` 未传 / 非函数（老测试桩、旧宿主）；
- 快照为空、`items` 不是数组或没有有效 `workspaceId` 行；
- `snapshot` 为 `null` / 数字 / 异常结构；
- 找不到当前会话所属工作区（既无 `sessionIds` 命中也无目录命中）。

因此 `scope-all` / `acceptance` / `hooks-order-r232` 等老测试一字不改照常通过；不新增端口外的运行时依赖。

## 专项测试与反假对照

- 新增 `test/workspace-env-r235.mjs`，独占端口 **9288**（`Number(process.env.R235_PORT || 9288)`），已加入 `tools/test-all.mjs` 的 `SLOW` 与 `tools/gen-test-table.mjs` 的 `PURPOSE`。
- 注入方式：不改共用夹具 `test/fixtures/boot-flip.js`，在页面内安装与 `boot-flip.js` 同构的 `useWorkspaces` selectorHook，并在 `ReactDOM.createRoot().render` 时把该标准 prop 注入 `Panel`；`withWorkspaces: false` 即模拟老桩。
- 实跑结果：**25 过 / 0 失败，exit code = 0**；覆盖真实 `WorkspaceSnapshot`（5 行齐）、前缀陷阱 `D:/work2/c` 与无关 `D:/other/d` 排除、子目录归属、`d:\work\B\` 大小写斜杠差异、切回「全部」7 行齐、默认环境 `resources` 两目录回退、不传 prop 回退（`CUR/SAME` 2 行）、空/异常快照 5 种回退不崩、窄版 `data-mode=compact` 与满宽、纯函数边界、全程 0 hooks 报错 / 0 pageerror。
- 离线兼容核验 `test/compat-dsh-04.mjs`：**13 过 / 0 失败，exit code = 0**。
- 反假对照：用 `git show HEAD:client.js` 副本经 `PITWALL_CLIENT` 跑同一组，结果 **13 过 / 12 失败（共 25 条），exit code = 1**——关键断言源码①②③、A1/A5、B1、D6、E1 与纯函数四项全部变红（基线只显示 `CUR/SAME`，漏掉同工作区另一目录与子目录会话），证明新测试确实咬住本次修复。
