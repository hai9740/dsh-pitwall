# R233 窄版 readingReady 阅读基线防闪烁

## 先生选择的范围（严格只做这一项）

先生针对「本插件针对新版 dsh 可以优化吗」只勾选「**优化 1：readingReady 基线防闪烁**」。
本次不做其他优化项：不推送 git、不碰其它插件代码或 profile 配置、不改 `BUILD` / `HOST_BUILD`、不调 `plugin_manager`、不重启 DSH、不跑 `test-all` / `finalize` / `bump-build`。

## 官方接口形状与语义来源

来源：DSH `0.4.0-alpha.1` 包源码 `dsh-client-ui-session-status/src/client/status.ts`（第 66、81–84 行）与官方 README：

- `ctx.uiSession.sessionStatus` 上暴露 `readonly readingReady: HostObservable<boolean>`，结构为：
  `{ getSnapshot: () => boolean, subscribe: (listener: () => void) => () => void }`。
  **它不是直接 boolean**（测试也专门验证了传裸 `boolean` 时按无 `getSnapshot` 回退 true）。
- `readingReady === false` 表示宿主阅读记录基线尚未完整下发或正在流重连重建：此时快照里的 `completionUnread` / `completionFailed` 可能尚未填充或刚被清空。若窄版直接按当前快照算，会先闪一下「当前没有进行中或待处理的对话」，随后基线下发又冒出未读行；重连时也会把原有未读列表塌成空白，行高随之跳变。
- `mark(sessionId, unread)` 在基线未同步时会 reject；因此在 UI 禁用与 `markSessions` 实时拦截两层同时兜底。

## 兼容测试桩的默认处理逻辑（向后兼容红线）

纯 helper `readReadingReady(svc)`（`client.js` 约 45–52 行，并加进 `__test` 导出约 4989 行）：

- `svc == null` → 返回 `true`；
- `svc.readingReady == null` 或 `typeof rr.getSnapshot !== 'function'` → **一律返回 `true`**（所有老测试桩、旧宿主没有 `readingReady` 时照常工作）；
- 有 `getSnapshot` 时返回 `rr.getSnapshot() !== false`（**严格 `false` 才算未就绪**；`getSnapshot` 抛错兜底回退 `true`）。

## 实现要点与位置

1. **订阅 Hook（`Board` 内约 2742–2751 行，位于所有条件 return 之前，满足 R232 hooks 顺序守卫）**：
   - `const [readingReady, setReadingReady] = React.useState(() => readReadingReady(sessionStatusService))`（首帧即按快照初始化，避免挂载首帧闪安静空态）。
   - `useEffect(..., [sessionStatusService])`：先 `setReadingReady(readReadingReady(sessionStatusService))` 同步一次；若 `rr` 有 `subscribe` 函数则 `rr.subscribe(() => setReadingReady(readReadingReady(sessionStatusService)))` 并在返回值为函数时作为清理函数返回（非函数不返回清理）。无常驻 rAF/轮询循环，订阅数实测为 1。
2. **`markSessions` 实时兜底（约 2751–2756 行）**：
   在调用 `svc.mark` 前加 `if (readReadingReady(svc) === false) return Promise.resolve(false)`——**每次直接调 `getSnapshot()` 读实时值**，不依赖闭包 state；专门测了「React 闭包 state 仍是 true、未发通知但 `getSnapshot` 已为 false」时点按钮也不调 `mark`。保留原 `const markSessions = React.useCallback(` 与 `svc.mark(id, unread)` 静态断言子串。
3. **窄版缓存与同步提示（约 3599–3633、3652–3653、4638 行）**：
   - 缓存 `narrowCacheRef` 只存窄版 `compactRow` 标记连同项 `{ row, compactRow }`（保留 A 完整行 / B 紧凑行形态不闪变）；**满宽 / 窄条既不读也不写缓存**（满宽行为零变化）。
   - 缓存判定用 `narrowLiveReady = readReadingReady(sessionStatusService)`（**读实时快照而非仅 React state**）——调试中实测到：若重连时同步先清 statusMap 再更新 React state，外部 store（`useSyncExternalStore`）的渲染可能先跑一帧 `state` 仍为 `true` 的帧，把空结果写进缓存（实测 `cacheLen` 曾从 2 变 0）。改成读实时快照后，`getSnapshot()` 一旦为 `false` 就绝不覆盖缓存，重连高度实测稳定 `221 → 221px`。
   - `readingReady` 就绪时更新缓存并渲染当前 `compactTiers`；未就绪时用上次就绪缓存，并按当前 `allRows` 现存 `id` 集合过滤（已删除会话不残留死行）。
   - 未就绪且无缓存可用（列表仍为空）时，渲染与安静态完全同一个 `<div class="dsh-pitwall-quiet">`（加 `data-syncing="1"`，**不新增任何 CSS 规则**），文案取新增 `DICT` 键 `readingSyncing`（zh `正在同步阅读状态…` / en `Syncing reading status…`）；就绪后才显示 `compactQuiet`。实测卡高 **145px**（≤175px），CSS 规则数保持 **948**（`<950`）。
4. **「一键已完成」`gack` 按钮防误点（约 4731 行）**：
   `disabled: !readingReady`，`aria-label` 仍为原 `t('ackAllDoneAria')`（`done-clear-r222` 等原断言原样通过），`title` 未就绪时用 `t('readingSyncing')`、就绪时用原 `t('ackAllDoneTip')`。

## 测试与端口

- 新增专项 `test/reading-ready-r233.mjs`，端口 **9267**（`Number(process.env.R233_PORT || 9267)`，`port-map.mjs` 实跑识别、无撞车、无孤儿；跑前均检查对应端口 Listen 空闲）。
- 已加入 `tools/test-all.mjs` 的 `SLOW` 数组与 `tools/gen-test-table.mjs` 的 `PURPOSE`。
- 专项共 **16 条断言**（≥10），覆盖：
  - 初始 `readingReady=false` 无缓存显示 `readingSyncing`（`data-syncing="1"`）而非安静空态，卡高 145px（≤175px）；
  - 就绪后显示 2 条 A 层 `done` 未读完整行；用 `MutationObserver` 记录从挂载到就绪全过程，「当前没有进行中或待处理的对话」出现次数为 **0**（证明没有先报安静再改口）；
  - 重连 `true → false` 且 `status` 清空时行不塌空（仍 `u1/u2`）、卡高 `221 → 221px` 不变；未就绪期间从 `allRows` 删除的 id 不残留；恢复 `true` 立即呈现最新未读；
  - 订阅数为 1（无常驻循环）；
  - `gack` 未就绪 `disabled=true`、点击与派发事件 `mark` 计数为 0；闭包 state 未刷新但实时快照 false 时 `mark` 仍为 0；就绪后解禁并正常 `mark(id, false)`；
  - 无 `readingReady` 老桩：窄版全 idle 照常显示安静空态、满宽 `gack` 照常可用并调 `mark`；纯函数 `readReadingReady` 各兜底分支核对。
- **反假测试对照**：用 `PITWALL_CLIENT` 指向 `git show HEAD:client.js` 基线副本跑同一测试 → exit **1**，**9 条关键断言变红**（`quietSeen=2` 闪了安静空态、重连 `h 221→145` 塌空、`gack` 未禁用且误调 `mark` 4–6 次、`subCount=0` 等）；工作区 `client.js` 全程未被改动。

## 实跑结果（worktree 内逐个串行跑完，均核对真实 `$LASTEXITCODE`，跑前检查端口 Listen 空闲）

| 命令 | 结果 |
|---|---|
| `node --check client.js` | exit **0** ✅ |
| `node test/reading-ready-r233.mjs` | exit **0**，**16/16** ✅（基线对照 9 红） |
| `node test/compact-focus-r230.mjs` | exit **0**，**24/24** ✅ |
| `node test/compact-autoheight-r229.mjs` | exit **0**，**16/16** ✅ |
| `node test/done-clear-r222.mjs` | exit **0**，**18/18** ✅ |
| `node test/unread-native-r227.mjs` | exit **0**，**12/12** ✅ |
| `node test/gack-pos-r223.mjs` | exit **0**，**7/7** ✅ |
| `node test/perf-r216.mjs` | exit **0**，**15/15** ✅（CSS `rules = 948 < 950`） |
| `node test/hooks-order-r232.mjs`（顺手加测，因 Board 加了 hooks） | exit **0**，**30/30** ✅ |
| `node test/smoke.mjs` | exit **0**，全部通过 ✅ |
| `node test/port-map.mjs` | exit **0**，**6/6** ✅（101 组、141 端口两两不交，无孤儿） |
| `node test/meta.mjs` | exit **0**，**23/23** ✅ |
| `node test/robust.mjs` | exit **0**，全部通过 ✅（新增 DICT 键未破回落测试） |
| `node test/statemap-fields.mjs`（因 `__test` 加了导出顺手加测） | exit **0**，全过 ✅ |
| `node tools/gen-test-table.mjs` + `node tools/build-toc.mjs` + `node test/doc-health.mjs` | 三者均 exit **0** ✅（`doc-health` 显示 `测试清单 125 行 / 127 组，缺说明 0 行`，含我们刚加尚未跑全量的 1 组差行属官方明确允许的正常中间态，全部绿） |

`docs/SKIN-BIOTECH.md` 与 `test/last-run.json` 未被改动（跑完 `git status` 只有本任务预期文件）。

## 预览截图（存 `%TEMP%\r233-shots\`，不入 git）

- `C:\Users\Administrator\AppData\Local\Temp\r233-shots\syncing-compact.png`：未就绪同步提示态（264px 窄版显示「正在同步阅读状态…」，卡片高 145px，底栏完整）。
- `C:\Users\Administrator\AppData\Local\Temp\r233-shots\ready-unread-compact.png`：就绪后窄版未读行正常显示态（A 层未读完成完整行带副标题 + 在跑重点行，卡片贴合内容高 269px）。
