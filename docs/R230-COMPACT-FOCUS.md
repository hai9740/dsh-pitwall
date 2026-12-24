# R230 窄版显示内容聚焦（两层结构：A 类重点 + B 类 1 小时内紧凑单行）

## 先生原话

> 帮我再优化一下窄版的显示内容，窄版的目的就是作为dsh原版对话列表的补充，将正在进行的任务和需要用户看和介入的对话以合适的方式展示。

> （追加补充，优先级更高）还可以显示1小时内的对话，以单行紧凑显示。

## 产品定位与两层口径

窄版（`mode === 'compact'`，宽 `COMPACT_W = 264`）是 DSH 原版侧边栏对话列表的**补充**，不是缩小版全量列表。原版列表已经能看全部历史会话，窄版不再拿旧会话凑数（废弃窄版列表对 `active+2` / 最少 3 行的凑数取行；`compactRowLimit` 函数与 `__test` 导出原样保留，避免砸掉 `dock.mjs` 等纯函数测试）。

### A 类：重点完整行（排前，保持原有优先级顺序）

- 判定：`row.phase === 'run' || row.phase === 'wait' || row.phase === 'fail' || row.phase === 'done'`。
  其中 `phaseOf` 保证 `done` 是 `status.completionUnread === true` 且非 `failed` 的「原版未读完成」（`pendingInteraction` → `wait`、`running` → `run`、失败 → `fail` 优先级均在其前）。
- 展示：完整行，**不挂 `data-compact="1"`**，副标题 `.sub` 正常显示（`待批准 · 目录`、报错、进展摘要、`等了…` 等），有子会话 `subCounts` 时 `.kidbtn` 计数按钮照常显示与交互。
- 超过 1 小时的 A 类会话依然保留在 A 类（不按时长剔除）。

### B 类：1 小时内动态（排 A 类后，紧凑单行）

- 判定：不在 A 类中（主要是普通已读 `idle`），且 `now - row.at <= 3600000`（含恰好 60 分钟边界；`row.at` 即 `summary.updatedAt`，与 `buildRows` / 时间标签同一 `Date.now()` 时钟源）。
- 排序与去重：保持 `allRows` 内 idle 的时间近远顺序，排在所有 A 类之后；A/B 由同一个纯函数一次筛出，同一 `id` 绝不重复。
- 展示：复用现有 `.row[data-compact="1"]` 紧凑样式（实测行高 **19.6–20px**，而 A 类完整行高 **44px**；CSS 已有 `.row[data-compact="1"] .sub{display:none}` 自动隐藏副标题），不另造行高，不影响 `content-visibility` 基线。
- 满宽隔离（关键坑已避开）：`Row` 的 `narrow: mode !== 'rail'` 在**满宽也是 true**，所以**没有改 `shouldCompactRow`**。改为给窄版 B 类 `grouped` 项打 `compactRow: true`，通过新增的 `Row` prop `compactRow` 只在窄版该项生效（`data-compact` 取 `'1'` 的条件为 `compactRow === true || shouldCompactRow(row, narrow)`）。满宽项 `compactRow` 恒为 false，满宽行为零影响。
- 时间推移自动过期：Board 原有 30s 时间滴答 `setTick` 会触发重渲染，`compactTierRows(allRows, Date.now())` 每次渲染按最新时间重算；B 类超过 1 小时且仍非 A 类时自动从窄版掉出（专项测试用纯函数推进 `nowMs` 验证，无需真等 1 小时）。

### 隐藏筛选 chip 不干扰窄版

窄版 CSS 把 `.filters` 和搜索框设为 `display:none`。若用户在满宽点了 `fail`/`today` 等筛选 chip 再切窄版，旧 `filter` 状态会把窄版的 `run`/`wait` 暗中滤掉。
实现：把 `const mode = modeOf(...)` 提到 `buildRows(...)` 之前，`buildRows` 的 `filter` 参数在窄版固定传 `'all'`（`mode === 'compact' ? 'all' : filter`）；满宽照旧传 `filter`。`scope`（`showAll` 本工作区/全部）与 `search` 在窄版仍照常生效；窄版的 `pinRows` 与周期分组仍只对满宽生效。

### 精简安静态（A 类为空 且 B 类也为空才显示）

- 窄版 `rows.length === 0` 时改渲染 `<div class="dsh-pitwall-quiet" data-compact-quiet="1" role="status">`，文案取内置 `DICT` 新增键 `compactQuiet`：
  - zh：`当前没有进行中或待处理的对话`
  - en：`No running or pending conversations`
- 样式 `.prefix-quiet` 为 `flex:none; padding:9px 12px; font-size:11px; line-height:15px; text-align:center` 轻提示；**不渲染 `.dsh-pitwall-empty` 大插画容器、`.emptyart` 与「开个新会话」引导文案**。
- 底栏照常保留（在跑 0 / 空闲 / 定位当前等入口可用），配合 R229 自动高度实测整张卡片高 **145px**（≤175px 目标）。
- 只要 A 类或 B 类任意一层非空就正常渲染列表、不出现安静态。
- 满宽空态完全不变（实测验满宽空列表仍有 `.empty`、`.emptyart` 与「这里还很安静 —— 开个新会话…」）。

### 与 R229 自动高度、点行切换、原版未读已读的协同

- 窄版仍走 `style.height = ''` 按内容自动高，不吃历史 `dragh`（也不删 `dragh` 键值）。14 个活跃行在 480px 高视口下全部渲染进 DOM，卡片高度封顶为 `vh - 20 = 460px`（底边 470 ≤ 480、顶边 10 ≥ 0），`.body` `overflow-y:auto` 内滚到底（`scrollHeight 685 / clientHeight 348`，`scrollTop` 到顶差 0）。
- 点击窄版行仍走 `openSession`（专项验证 `window.__opened` 收到对应 id）。
- 原版未读完成标已读（`completionUnread` → false，`phase` 变 `idle`）后的行为按两层规则自然落点：
  - 若该会话 `updatedAt` 距今 **>1 小时**：掉出 A 也进不了 B → 从窄版消失，卡片自动收缩、顶边不动（专项实测 413.3 → 340.9px）。
  - 若距今 **≤1 小时**：按先生新补充的「1 小时内动态紧凑显示」规则，从 A 层完整行**降级为 B 层紧凑单行**，只出现一次、不重复；再过 1 小时后（30s 滴答刷新）自动掉出。

## 改动清单（未改 BUILD / HOST_BUILD）

1. `client.js`
   - 顶部新增 `COMPACT_RECENT_MS = 3600000` 与纯函数 `compactTierRows(rows, nowMs)`（返回 `{ a, b }` 两个数组），并加进 `__test` 导出；`compactRowLimit`、`shouldCompactRow` 原样保留。
   - `DICT.zh` / `DICT.en` 增加 `compactQuiet`；CSS 增加 `.prefix-quiet` 一条。
   - `Board` 内 `mode` 上移至 `allRows = buildRows(...)` 之前，窄版 `filter` 传 `'all'`；原 `rowLimit` 行未动（兼容 `scroll-body.mjs` 的静态守卫）。
   - `restRows`：窄版分支优先于 `periodView`，走 `compactTiers.a.concat(compactTiers.b)`，不吃 `limit`/`moreStep` 截断；满宽截取与分组分支一字未改。
   - `grouped`：窄版单独分支给 B 类项标 `compactRow: true`；`Row` 新增可选 prop `compactRow` 控制该项 `data-compact`。
   - 空态渲染：`rows.length === 0` 时窄版走 `.quiet`，满宽走原 `boot` / `empty` 分支。
2. `test/compact-focus-r230.mjs`（新增）：专项端口 **9233**（`const PORT = Number(process.env.R230_PORT || 9233)`，`port-map.mjs` 已识别并与全套件其它 137 个端口两两不交、无孤儿）。
3. `tools/test-all.mjs`：`SLOW` 数组加入 `'compact-focus-r230'`（仅字符串，未运行 `test-all.mjs`）。
4. `tools/gen-test-table.mjs`：`PURPOSE` 新增 `'compact-focus-r230'` 两行层口径说明，避免后续全量后重生表出「—」行触发 `doc-health` 红。

## 本轮实跑通过的验证（均在 worktree 内，避开主目录全量端口）

| 命令 | 结果 |
|---|---|
| `node --check client.js` / `node --check test/compact-focus-r230.mjs` | exit 0 ✅ |
| `node test/compact-focus-r230.mjs`（端口 9233） | **24/24 全绿 ✅**（exit 0，无 pageerror，覆盖 A/B 集合与顺序、59/60/61 分边界、紧凑行高 19.6 vs 完整行高 44、副标题与审批提示、kidbtn、点行 openSession、标已读掉出/降级、纯函数边界与跨 1h 过期、预置 `filter=fail` 与满宽点「失败」chip 后切窄版、A 空 B 有纯紧凑列表、A/B 皆空 145px 安静态、满宽空态不变、14 活跃行超视口封顶与 `.body` 滚到底、窄版 scope 按钮） |
| `node test/port-map.mjs` | 6/6 全绿 ✅（98 组、138 端口两两不交、无孤儿） |
| `node test/statemap-fields.mjs`（已先 grep 无 `startServer`/`listen(`） | 14/14 ✅ |
| `node test/dock.mjs`（离线纯函数，`compactRowLimit` / `shouldCompactRow` 等） | 全绿 ✅（含 `窄版 + 更早空闲 → 仍缩略`，证明未误改 `shouldCompactRow`） |
| `node test/jitter.mjs`（离线纯源码检查，无端口监听） | 全绿 ✅ |
| `node test/robust.mjs`（离线纯函数，`DICT` / `makeLocalizer`） | 全绿 ✅ |

按纪律在主目录全量 `test-all` 运行期间**没有**跑任何老的有固定端口浏览器测试，也没有改老断言。

## 全量回归后追加收口（period-compact / visual-r184 / CSS 规则预算）

- `test/period-compact.mjs`：原紧凑行夹具 `OLD`/`AUTO` 是 26–30 小时前 idle（R230 已剔出窄版），改为 **20 / 25 分钟前 idle**（落入 B 层紧凑行，`data-compact="1"`）；`NEW` 改为 `running: true`（A 层完整行，`compact=null`、`h=51`）。原 10 条 `check` 全部未改，实测 B 层紧凑行 `.ptag` 正常可见（`display:flex`、`h=13`，手动「每月」`data-src=manual`、自动「每周」文字对、不撑高行高 `h=18`、不横向溢出 `overflow=0`）。10/10 exit 0。
- `test/visual-r184.mjs`：原 `11-5` 用 `vw=520 + width:full` 被 `modeOf` 判进 `compact`（usable < 344）。把原 `11-5` 放到视口 800（确为 `mode === 'full'`）下照常断言 `.emptyart` 三点与主文案不放宽，另新增窄版 compact 空态 2 条断言（`.quiet` 在、无 `.empty`/`.emptyart` 大插画且卡高 ≤175）。共 **12/12** exit 0。
- `client.js` CSS 规则数预算（未动 `test/perf-r216.mjs` 阈值与 `.quiet` 规则本身）：把两组声明完全相同的相邻规则合并为选择器列表（`.kidbtn:hover` + `.kidbtn[data-open="1"]` 2→1；`.dot[data-run="1"]::after` / `> i` / `> i::before` 的 `animation-duration` 3→1），净减 3 条 CSS 规则，选择器与声明一字未变、任何元素计算样式不变。运行时 `sheet.cssRules.length` 由 951 降到 **948**（<950、≤949 达标），`perf-r216` **15/15** exit 0。`.quiet` 计算样式浏览器实测保持 `padding: 9px 12px`、`font-size: 11px`、`line-height: 15px`、`text-align: center`、`flex: 0 0 auto`、元素高 33px、卡片高 145px 不变。

## 早前全量/老测试适配与合并前串行验证结果

- **`test/scroll-body.mjs` 场景 D（约 167–229 行）已适配**：拆成 D①（40 个超过 1 小时的全 idle 进窄版 → `.dsh-pitwall-quiet` 在、0 行、卡片与底栏正常不白屏；注意原夹具 0–39 分钟前 idle 在先生补充后属 B 层，因此安静态块显式用 90 分钟前起的旧 idle）与 D②（40 个在跑 A 类重点行进窄版 → 40 行全渲染、`scrollHeight > clientHeight`、`overflow-y: auto`、`flex 1 1 auto / min-height:0`、表头 <60px、底栏在卡片内且不被挤缩、设 `scrollTop` 真滚到底且末行完整进视口）。原 `setup` 与其它场景及 `rowLimit` 静态守卫未动。
- **`test/provider-icon.mjs` ⑥（418–430 行）已适配**：夹具 `ageMs` 从 40 小时前改为 30 分钟前 idle（落入 R230 窄版 B 层紧凑单行，`data-compact="1"`），原 4 条图标 10px / 真解码 / 每行代价 ≤10px 断言一字未改，全部通过。
- 已按顺序在 worktree 逐个串行实跑并核对 `$LASTEXITCODE`（其余 6 个加适配后复跑）：`scroll-body`（21 条断言全绿）、`provider-icon`（26 条全绿）、`compact-autoheight-r229`（16 条全绿）、`compact-width-r215`（8 条全绿）、`scroll-anchor`（14 条全绿）、`compact-focus-r230`（24 条全绿）、`port-map`（6 条全绿）、`meta`（23 条全绿，无需改其它文档或阈值）。

## 早前预判受影响清单（已由上面适配覆盖的注明「已适配」）

1. **`test/scroll-body.mjs` 场景 D（已适配，见上节）**：已拆为 D①（超 1 小时全 idle 出安静态 0 行）与 D②（40 个在跑重点行真溢出内滚到底），串行复跑全绿。
2. **`test/provider-icon.mjs` ⑥（已适配，见上节）**：`ageMs` 改为 30 分钟前 idle（B 层紧凑行），原 10px 图标断言口径未放宽，串行复跑全绿。
3. **`test/compact-autoheight-r229.mjs`（本轮未跑以免撞主目录 9190 端口）——数值变化但阈值预期可过，建议串行复跑确认**：
   夹具 `mkData(2, 6)` 以前窄版出 4 行（2 run + 2 旧 idle），现在只出 2 行 run，初始卡高会从 269.3px 降到约 191–230px（断言是 `< 360` 上限，向下兼容）；增到 5 行后高度仍增加 `>20px`；超高用例 12 个 run 全渲染比原来更容易超视口。阈值本身未与新口径冲突，但需统筹实跑确认。
4. **低概率观察项 `test/scroll-anchor.mjs` E1（228–235 行）**：E 段直接改 localStorage `width='compact'` 再 dispatch `resize`，Board 的 `widthPref` 是 React state（同窗口写 localStorage 不触发 `storage` 监听）大概率仍留在满宽；即使真进窄版，`push` 的新会话都是刚更新会进 B 层，`rows > 0` 预计仍过。一并由统筹串行确认。
5. **预期不受影响已核对**：`test/pin-visible.mjs` 场景 D（只比较窄档有无置顶行数相等，窄版仍不出置顶组）、`test/compact-width-r215.mjs`（只测宽度与模式）、`test/a11y-semantics.mjs` compact 段（只测表头按钮 24×24 与溢出）、`test/dock.mjs`（已实跑绿）。

## 顺带发现的既有问题（非 R230 引入，未在本分支修改，供统筹单独立项）

测试期间在 harness 点击 `本工作区` scope 时出现 React `Rendered fewer hooks than expected` 导致根节点卸载。用**基线 `HEAD:client.js`** 重跑同样复现，原因是 `Board` 在 `client.js:4375`（`others === 0 && !keepAlive && chipCounts.wait + chipCounts.fail === 0` → `return null`，即「只剩当前会话时不占地方」）处提前 return，而它位于一部分 hooks（约 4375 行之前的 `useState`/`useMemo` 等）之后、另一部分 hooks（约 4380 行之后的 `useLayoutEffect` / `useCallback` 等）之前；当列表从「有多行」切到「只剩当前会话」时 hooks 数量减少，React 判定非法。产品修复方式是把该 `return null` 移到 `Board` 所有 hooks 调用完之后（或改由变量决定内容而非早退）。R230 的 scope 测试通过让本工作区保留 ≥2 个非当前会话绕开触发条件验证了 scope 过滤本身正常。
