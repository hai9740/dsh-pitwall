# R232：Board 条件提前 return 导致 React hooks 数量不一致白屏

## 1. 问题现象与触发路径

- **现象**：看板原本有多行会话，当只剩当前会话且满足「不占地方就隐藏」条件时，Board 切到 `return null`，React 抛出：
  `Error: Rendered fewer hooks than expected. This may be caused by an accidental early return statement.`
  异常发生在 `renderWithHooks`（`test/fixtures/react-dom.development.js:15572`），无错误边界兜底，整棵 React 根被卸载：`.dsh-pitwall-node`、`.dsh-pitwall-rail` 全部消失，后续再切回多会话也不会恢复（白屏/整块永久消失）。
- **触发路径**：
  1. 看板处于满宽或窄版展开态，多行会话正常渲染（Board 执行完全部组件级 hooks，含第 4826 行的 `keysOpen` `useEffect`）。
  2. 用户切 scope 到「本工作区」（`showAll=false`，其余会话都在别的工作区目录且非 run/wait/fail 热态），或用夹具 `__set` 把列表改成只剩当前会话；同时 `keepAlive=false`（无搜索、筛选为 `all`、无隐藏/归档/回收站条目）且 `chipCounts.wait + chipCounts.fail === 0`。
  3. 触发 `if (others === 0 && !keepAlive && chipCounts.wait + chipCounts.fail === 0) return null` 提前返回。本轮比上一轮少执行了末尾的 `keysOpen` `useEffect`，React 在收尾检查 `currentHook !== null && currentHook.next !== null` 判定少渲染了 hook，直接抛错并卸载根节点。
- **基线影响面**：基线提交 `b8736d3`（含 R230 之前的 master）即存在该隐患；窄版筛选后更容易只剩当前会话，触发概率更高。`only-session-alert.mjs` 只覆盖了「唯一会话但有 wait」分支（`chipCounts.wait > 0` 不 return null），所以一直没抓到清掉 wait/fail 后的这条路。

## 2. 根因

`Board(props)`（`client.js:2621` 起）内最后一个组件级 hook 是第 4831 行（修复前基线行号）的：

```js
React.useEffect(() => { if (!keysOpen) return undefined ... }, [keysOpen])
```

在此 hook **之前**存在三处组件主体层级的条件返回（修复前基线行号）：

1. 第 4343–4346 行：`if (booting) { const bootInner = ...; return h('div', ...) }`
   - 说明：因 `booting` 条件里含 `allRows.length === 0`，而第 4342 行 `keepAlive` 含 `|| allRows.length === 0`，`!keepAlive` 与 `allRows.length === 0` 互斥，当前 `booting` 恒为 `false`（死分支）。但它仍属于「最后一个 hook 之前的条件 return」，且内部含 `return h(...)`，一并移走最干净，也防以后有人改 `keepAlive` 定义把它激活成雷。
2. 第 4347 行：`if (allRows.length === 0 && !keepAlive) return null`
3. 第 4351 行：`if (others === 0 && !keepAlive && chipCounts.wait + chipCounts.fail === 0) return null`
   - `others` 在 4348–4350 行统计 `allRows` 中非当前会话（`!isCurrent`）的行数。这是实际触发白屏的分支。

逐一核查：第 4831 行之后至主 `return`（原第 4898 行）之间没有任何组件级 hook（`React.useState/useEffect/useLayoutEffect/useCallback/useMemo/useRef`），也没有未带 `React.` 前缀的 hook 调用（含子函数内 hook 调用）；`keysNode`（4846）与 `menuNode`（4868）都只是普通常量 JSX 构造。`useSessions`/`useSessionStatus`/`usePanelInfo` 等订阅 hook 均在 Board 顶部（2634–2637 行）无条件调用。

## 3. 修法（最小改动、纯位置移动、行为不变）

只移动三处 `return` 语句块的位置，**判断条件一字不改、boot 分支返回 JSX 一字不改、主 return 一字不改**：

- 原位置保留纯计算（非 hook）：
  - `const keepAlive = ...`（4340–4342 行）、`const booting = ...`（4343 行）保留原处；
  - `let others = 0` 统计循环保留在原处（4344–4346 行），仅把第 4351 行的 `if (others === 0 ...) return null` 挪走。
- 新位置放在最后一个组件级 hook（`keysOpen` 的 `useEffect`，修复后第 4826–4840 行，`}, [keysOpen])`）**之后**、普通变量 `keysNode`（第 4847 行）与主 `return`（第 4899 行）**之前**，即第 4841–4846 行，并加注释：
  `// R232：所有 hooks 之后再做条件 return，避免 hooks 数不一致白屏`
- 移动后变量可访问性核对：
  - 三个返回块引用的 `booting`、`allRows`、`keepAlive`、`others`、`chipCounts` 均为 `const`/`let` 且在移动位置**之前**已声明；`bootInner` 仍在 `if (booting) { ... }` 块内部自声明自使用。
  - `boot` 块引用的 `nodeHandlers`（3998）、`cardRef`（2747）、`mode`（3160）、`dock`（2645）、`skin`（2669）、`fx`（2663）等均在原 4344 行之前声明，移动后更在其后，无 TDZ 或未声明风险（`node --check client.js` 通过，运行时实测全绿）。
  - 原位置之后（4344–4898）全是纯数据加工、普通函数定义与 JSX 元素构造（`cardW`、`previewRows`、`railNode`、`cardNode`、`rowMenuNode`、`keysNode`、`menuNode` 等），不依赖「提前 return 跳过副作用」；且在真正触发 `others === 0 && !keepAlive` 时 `allRows` 至少含当前会话一行（非空数组），与平时 `keepAlive=true` 只剩当前会话的渲染走同一条安全路径。
- 严格遵守边界：未动 `DICT`、`__test` 导出对象、`BUILD`/`HOST_BUILD`，未碰窄版筛选/空态（`restRows`/`compactRowLimit`/`shouldCompactRow`）及 `place`/`readDock`/表头菜单。

## 4. 防再犯静态守卫规则

在 `test/hooks-order-r232.mjs` 中实现 `boardLayout(src)`，用轻量行正则 + 缩进规则（零新增依赖）：

1. **区间定位**：取 `function Board(props)` 到下一个 `function Panel(props)` 之间的源码行。
2. **hook 行识别**：`/React\.use(?:State|Effect|LayoutEffect|Callback|Memo|Ref)\s*\(/`，收集所有 hook 行号并取最大行号 `lastHook`。
3. **组件主体层级 return 识别**：`/^\s{0,6}(?:if\s*\(.*\)\s*)?return\s+(?:null|h\s*\()/`。Board 主体语句标准缩进为 6 空格（兼容偶发 2 空格缩进行），8 空格及以上属于内层函数/回调体，不误伤嵌套工具函数里的 `return null`。
4. 三条静态断言：
   - 静态①：Board 区间内扫到的组件级 hook ≥ 40 个（当前 144 个，防正则失效空转假绿）；
   - 静态②：主体层级 `return null` / `return h(...)` 非空且最小行号 > `lastHook`；
   - 静态③：`if (booting) {` 行号 > `lastHook`，且最后 hook 之后仍存在两条原样条件判断 `if (allRows.length === 0 && !keepAlive) return null` 与 `if (others === 0 && !keepAlive && chipCounts.wait + chipCounts.fail === 0) return null`。

## 5. 测试与端口纪律

- 新测试：`test/hooks-order-r232.mjs`，固定独占端口 **9259**（跑前用 `Get-NetTCPConnection -LocalPort 9259 -State Listen` 确认空闲，并 grep 全 `test/*.mjs` 无 9259 及偏移占用）。已把 `'hooks-order-r232'` 追加到 `tools/test-all.mjs` 的 `SLOW` 数组，并在 `tools/gen-test-table.mjs` 的 `PURPOSE` 补说明（未运行 `test-all`，`gen-test-table` 待统筹全量跑完后统一重生清单）。
- 原生行为回归：`test/only-session-alert.mjs`（端口 **9013**，原样未改一字，跑前确认空闲）。
- 静态检查：`node --check client.js`、`node test/port-map.mjs`（纯静态不占端口）。
- 未运行 `smoke.mjs` 及工人 A/B 的任何测试文件，未重启 DSH、未 push。

## 6. 实测结果（修复前红 ↔ 修复后绿对照）

修复前对照方式：先把未修复的基线 `client.js` 备份到 `%TEMP%\pitwall-client-r232-orig.js`，用 `PITWALL_CLIENT=<该路径>` 跑最终版 `test/hooks-order-r232.mjs`；跑完已删除 `%TEMP%` 备份，仓库内无残留临时文件。

| 检查项 | 修复前（未修复基线副本） | 修复后（工作区 `client.js`） |
|---|---|---|
| `node --check client.js` | —（基线本身语法通过） | ✅ 通过（exit 0） |
| `node test/port-map.mjs` | — | ✅ 6 项全过（98 组、138 个端口两两不交，9259 已登记无孤儿） |
| `test/hooks-order-r232.mjs`（共 30 条断言） | ❌ **7 过 / 23 失败（exit 1）** | ✅ **30 过 / 0 失败（exit 0）** |
| 其中静态守卫（3 条） | ❌ 静态②③红（主体 return 在 4347/4351 早于最后 hook 4831；boot 在 4344） | ✅ 3 条全绿（最后 hook 在 4826，主体 return 在 4845/4846/4899，boot 在 4842） |
| 场景①满宽 scope 切换只剩当前会话 | ❌ 捕获 3 次 `Rendered fewer hooks than expected` pageerror；恢复多会话后 `node=false` 永久白屏 | ✅ 隐藏时 `node/rail` 均无、0 hooks 报错、0 pageerror；恢复本工作区 3 行满宽正常渲染；点「全部」恢复 6 行 |
| 场景②只剩当前会话 wait/fail 显隐 | ❌ 清掉 wait 隐藏时抛 hooks 错误并白屏，后续 fail 与恢复多行全部不渲染 | ✅ wait=1 显示、清掉后隐藏、fail=1 重新显示、恢复 3 行多会话正常；全程 0 hooks 报错、0 pageerror |
| 场景③窄版（`width: compact`）6 轮往返 | ❌ 第 1 轮即抛 hooks 错误，12 条窄版断言全红（`mode=null rows=0`） | ✅ 6 轮（12 条断言）全部：切只剩当前会话隐藏不崩、切回多行恢复 `data-mode=compact` 4 行，0 hooks 报错、0 pageerror |
| `node test/only-session-alert.mjs`（9013） | 原生口径（未改动） | ✅ 4/4 全过（exit 0） |

修复前 stderr 实测栈（节选）：

```text
[pageerror] Error: Rendered fewer hooks than expected. This may be caused by an accidental early return statement.
    at renderWithHooks (.../test/fixtures/react-dom.development.js:15572:13)
    at updateFunctionComponent (.../test/fixtures/react-dom.development.js:19627:22)
```
