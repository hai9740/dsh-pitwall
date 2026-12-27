# R268 / R270 达成 / 阻塞提醒（R270 起只高亮目标行）

## 为什么做

用户反馈：「新合并的完成动画效果我觉得不是很明显……如果有一个任务完成了，或者任务阻塞需要用户介入，它应该有比较醒目的提醒，就像微信有人发消息那样，让用户知道要过去点它。」

原有动效都在 264px 窄卡的**行内一个小点/一个扫光**上（`bio-burst / bio-clear / bio-ultra` 在默认 `lite` 档多数被关掉），眼睛在屏幕中间时几乎看不见角落的变化。R268 先把提醒提到整张卡片这一层；**R270 返工**：用户验收后指出「为什么你整个窗口都亮了？但是哪一个对话完成了不是很清楚啊。你要有区分」——整卡环/外发光/内发光让整张卡（像整个窗口）都亮了，行内的高亮被淹没。R270 撤掉整卡环与整卡发光，把提醒力量集中到**目标行本身**（2px 内圈 + 浅色底 + inset 光晕 + 放大徽标），顶部只保留一个 16px 高、无光晕/无动画的小计数徽标。

## 触发与「已确认」

| 事件 | 判定（只读客户端已有字段） | 清除条件 |
|---|---|---|
| 达成（未读） | `eff === 'done' && row.unread === true`（`unread` 来自 DSH `completionUnread`）；**或** `id` 在 pitwall 持久待读表里（重启后 DSH 报 idle 也恢复成 done，见下「持久化」） | 点行（本地 `kind|id` 确认）**或** DSH 标已读后相位变 idle；重启后的持久待读按 R269 的清理条件移除 |
| 阻塞等我 | `eff === 'wait'`（`pendingInteraction`，含子会话聚合后的 `groupPhase`） | 点行确认；相位离开 `wait` 时清掉确认，下次再来重新提醒 |
| 失败待看 | `eff === 'fail'` | 同上 |

- `eff = row.groupPhase ?? row.phase`，与行内/底栏/窄条用同一口径。
- 点行：只有 `openSession(id)` 未返回 `false`（宿主有该方法且调用未抛异常）才把 `kind|id` 加入 `alertAcks`（`Set`，R269 起同步持久化到 localStorage）；打不开会话（返回 `false` / 抛异常）不记确认、保留提醒。点**别的行**不会清掉本行提醒。
- 清理（K3 修复）：看**未过滤的全量相位表** `livePhaseById`（由 `list / statusMap / stateMap` 按与 `buildRows` 相同的 `phaseOf` + 子会话聚合优先级算），不看被 `filter / showAll / search / hidden / 折叠 / limit` 截过的 `allRows`。相位变了或会话不在了即使行不在 `allRows` 也删确认；只是切 filter/搜索隐藏而相位没变 → 保留确认（不误清用户刚点过的、也不重复弹）。这样「点开 → 相位离开 → 在筛选视图里看不到行 → 同 kind 再回来」不会因旧 ack 残留而漏提醒。
- 卡片层级：`wait > fail > done`；徽标显示当前最高优先级的标签与数量（「待处理 1」/「失败 1」/「新达成 2」），其余提醒行各自有行内徽标。
- 持久性（R269 改）：**「待读达成」与「已确认」都跨 DSH 重启 / 页面刷新保留**。DSH 的 `completionUnread` 是宿主内存里的阅读记录、宿主启动前已有的历史按已读处理，重启后旧会话 unread 全是 false —— 所以必须由 pitwall 自己用 localStorage 记住「哪些达成还没被读过」。读写全部 try/catch，坏数据/不可用当空表；不写 `index.js`、不发网络请求、不加 host 字段。详见下节。

## 视觉层（R270 返工：只高亮目标行）

1. **整卡环已移除**：不再渲染 `.dsh-pitwall-cardalert`（无边框/外发光/内发光/渐变底，也无 `alert-strong / alert-breath / alert-pop` keyframes）。`node[data-alert]` 只作为状态属性和徽标取色用，不再产生整卡视觉。
2. **顶部计数小徽标** `.dsh-pitwall-cardbadge`：挂在卡片顶边中点外侧（`top:-8px; left:50%`，不占布局、不改宽高），16px 高、9.5px 字、实心小胶囊，**无光晕/无描边扩散/无动画**；只汇总计数（如「新达成 2」「待处理 1」），不替代行标识。颜色：done = `--bio-celebrate`（跟随皮肤的 celebrate 色；默认 deepseek 皮肤下是蓝色 rgb(122,170,255)，jade 等皮肤各自随主题），wait = warn 橙，fail = error 红。
3. **目标行高亮** `.dsh-pitwall-rowalert`（只有提醒行才渲染）：绝对定位 `inset:0`、**2px alert 色描边** + 左浓右淡的同色浅底（26%→10%→4%）+ inset 光晕；**圆角 = `calc(var(--bio-r-md, 8px) - 1px)`**（与行 1px 边框的内圆角同心，修掉上一轮 `border-radius:inherit` 的 10px 对 9px 不同心）。全部画在行的 border-box 内，不占布局、不改行高、不抢点击（`pointer-events:none`）。
   - 带 `data-alert-pulse="1"` 的行：`rowalert-strong` 0.55s × 4（opacity 1↔.3）→ `rowalert-breath` 3s 无限（opacity 1↔.42）；**最多 3 行**（`if (alertPulseIds.size < 3) alertPulseIds.add(item.row.id)`），按**实际渲染行**的显示顺序取前 3 个提醒行（折叠组 / 被 limit 截断的行不占名额）。
   - 其余提醒行：静态高亮（2px 描边 + 底 + inset 光晕），不常驻动画；off 档同样能看清是哪条。
4. **行内徽标** `.dsh-pitwall-remind`：标题**前** 16px 高、10.5px 字、最小 18px 宽的实心小徽标（达成「新」、wait/fail「!」），同色底，不撑高行；首帧 `remind-pop` 一次（只对 pulse 行）。
5. 不改 `.dsh-pitwall-row` 的 border/border-radius 定义；不改既有 `data-fresh / bio-* / pixel-fill / failflash` 动画，新层叠加在其上。非目标行没有任何新增元素/样式 → 像素 0 变化。
6. 为什么能一眼看出哪条：颜色（蓝/橙/红）直接落在**那一行**的 2px 内圈 + 整行底色 + inset 光晕 + 标题前放大的「新 / !」上；多条提醒各自行内成立，互不借用整卡光晕；整卡除顶边 16px 小徽标外不发光。

## 三档 fx 与 reduced-motion

| 档位 | 表现 |
|---|---|
| `full` | 与下列相同：目标行 2px 内圈 / 浅色底 / inset 光晕强闪→呼吸、行内徽标、顶部小计数徽标 |
| `lite`（默认） | **有意保留**提醒层（用户抱怨的正是 lite 下看不见）；只动 transform/opacity，≤3 个行内脉冲层（无整卡层）；`bio-rowbeam` 的 lite 隐藏不变；`bio-burst-loop`（达成循环鲸鱼）自 R271 起在 lite 可见（≤3 条） |
| `off` | 全站 `animation:none` 兜底 → 只保留静态描边环、静态计数徽标、静态行内亮框/徽标，不播任何动画 |
| `prefers-reduced-motion: reduce` | `readFx()` 直接返回 `off` → 同 `off`，保留静态高亮 |

## 性能与重渲染

- 新层只动 `transform` / `opacity`（`test/meta.mjs` 全量校验 keyframes）。
- 提醒聚合在 Board 渲染时 O(n) 一次（n = allRows）+ ack 清理用的全量相位表 O(n + 子会话)，只在轮询/状态变化时重算，与 60fps 轮询无关；不新增定时器、请求、订阅。
- CSS 动画挂在稳定的 DOM 节点（`data-alert` / `data-alert-pulse` 属性不变）上；React 重渲染不改属性值就不会重启动画。
- 无限动画上限：行内呼吸 ≤3 行（按实际渲染行取前 3）；行内徽标只做有限次 pop；整卡无动画。`test/meta.mjs` 的白名单收紧为一条精确选择器正则（`rowalert`），并断言 `if (alertPulseIds.size < 3) alertPulseIds.add(item.row.id)` 上限保护存在。
- rail（窄条）不做整卡提醒；card 与 rail 同时挂载时也只有可见卡片里的目标行高亮（rail 无额外提醒 DOM）。

## 取舍 / 已知边界

- 强闪只在提醒**首次出现**（或从一种 kind 变为另一种、确认后再次出现）时播一次；同 kind 仍在提醒期间又来一条新事件，只更新顶部小徽标计数与对应行的行内高亮，已在高亮的行不重新强闪——避免 60s 内反复闪。
- 同一会话连续两次 `wait` 而中间未离开 `wait` 相位（例如连续审批）不会重新强提醒（`kind|id` 未变）；用户既已点开看过该会话，可接受。
- 提醒的 done 也接受「点行即确认」：即使 DSH 暂未把 `completionUnread` 置 false，本地也已视为看过；DSH 标读后相位变化会清掉本地确认。
- 卡片被筛选/搜索/本工作区范围暂时隐藏的行：只要相位没变就保留本地确认（切回来不重复提醒、也不误清刚点过的确认）；相位变了则即使行不在当前 `allRows` 也会清掉旧确认（K3）。R269 起确认与待读都持久化，刷新页面后不再重置；相位变化后重入仍会重新提醒。
- 所有确认/清理由客户端本地维护，不改 DSH 的 `completionUnread` 等宿主状态；提醒只读现有 `row / row.state / row.status` 字段。
- 浏览器用例（含 `compact-anim-r265` 等）本机未跑：无 playwright-core，本次以 CDP 渲染截图 + 纯 node 测试验证。

## 持久化（R269）

**为什么要插件自己存**：DSH `completionUnread` 只活在宿主进程里；DSH 升级文档写明「宿主启动前已有的历史按已读处理」。DSH 一重启，之前没点开的达成行就全变 idle，「达成标记」会凭空消失。用户要求：标记要在，直到用户读过那条会话才消失。

### 两个 localStorage key（源：DSH 桌面窗口稳定的 `dsh-app://app`，跨重启保留）

| key | 结构 | 写 | 读 |
|---|---|---|---|
| `dsh-pitwall:pending-done` | `{ v: 1, map: { [sessionId]: 记录时刻(ms) } }` | 本次运行里看到 DSH 报 `completionUnread=true`（`livePhaseById` 相位 `done`）且不在主视图当前会话、也没有已确认的 id → 记入；**已在表里不重写**（写入前还比对 localStorage 原文相同则跳过）。清空/清掉最后一条时删 key | 读取时校验 `v`/对象/时间戳是有限数字，坏的条目丢弃；整块坏 JSON/权限异常 → 当空表 |
| `dsh-pitwall:alert-ack` | `{ v: 1, list: [ 'kind|id', ... ] }`（`kind ∈ done/wait/fail`，与内存 `alertAcks` 同一个 `sig`） | 点行成功记 ack、K3 清理删旧 ack 后，effect 同步写盘（内容相同跳过） | 启动用它初始化 `alertAcks`；读时校验 `kind|id`、去重 |

**上限**：待读表最多 200 条（写盘时按记录时刻留最新 200）；已确认表最多 400 条。防 localStorage 无限增长。

### 重启后如何恢复

- `buildRows` 多收一个可选参数 `pendingDone`（`Set<sessionId>`）：行本相是 `idle`、不是当前会话、`id` 在持久表里 → 该行 `phase='done'` 且 `unread=true`（进已达成组、排序、窄版 A 层、未读点、`data-alert`/「新」徽标/顶部「新达成 N」小徽标/行内高亮全部按既有口径走）。
- 关键点：提醒不依赖「DSH 这次报 `unread=true`」；重启后 DSH 报 idle，持久表补回 done+unread。DSH 仍报 unread=true 的会话照旧（两套判定结果一致，不会重复计）。
- 主视图当前打开的那条（`isCurrent`）不恢复成待读（读过了）。
- `buildRows` 第 14 参可选：旧的 13 参调用（测试/导出等）行为不变。

### 清除（读过了）条件

满足任一即从 `pending-done` 移除（并触发重渲染）：

1. **点开该行**：`openRow` 里 `openSession(id)` 未返回 `false`（打不开不删）；若 DSH 当前相位（或演示态）确实处在该提醒 `kind`，同时记 `kind|id` 到持久 ack（重启恢复出的 done 行 DSH 侧是 idle，只清待读、不记 ack）。
2. **`isCurrent === true`**：该会话就是主视图当前打开的会话（含刷新/重启后恢复出的当前会话）→ effect 清掉。
3. **同一运行期亲眼看到 DSH `unread` true→false**：全量相位表里该 id 从 `done` 变 `idle`（DSH 侧标已读）→ 清。**重启后一开始就是 idle 不算**（没有观察到 true→false，不能把旧历史误判成已读）。
4. **`markSessions(ids, false)` 成功**：一键已完成 / 右键「标为已读」走 `sessionStatus.mark(id,false)`，成功后立刻清这些 id（不等相位变化）。
5. **该 id 已不在会话列表**：`livePhaseById`（未过滤全量）里找不到该 id → 清，避免垃圾。
6. **相位离开 `done`/`idle`**：会话又变成 `run`/`wait`/`fail`（重新跑、新阻塞）→ 旧的待读达成标记不再适用，清掉（之后若再达成会按新事件重新提醒）。

**守卫**：冷启动时 `readingReady === false`（DSH 阅读状态尚未载入）或会话列表还没加载到（`useSessions` 空快照）时，记录/清理/ack 清理都先不跑 —— 否则第一帧的空相位表会把持久表和持久 ack 全误清。见过非空列表后变空（最后一个会话被删）仍按就绪处理。

### 边界 / 已知取舍

- **已确认表也持久**：DSH 仍残留 `unread=true` 时点开行并 ack，立刻刷新 / 重启也不会再提醒（ack 从 localStorage 载回）；等相位真的变化（如重新在跑）K3 会清掉旧 ack 并写回，之后再达成会重新提醒。相位没变只切过滤/搜索不会误清。**只对 DSH 当前相位（或演示态）确实处在该提醒 kind 的行记 ack**：重启恢复出来的 done 行 DSH 侧其实是 idle，点开只从待读表移除、不写 `done|id` ack，避免留下一个压住之后「标为未读 / 再达成」的旧确认（之后右键标回未读会重新提醒）。
- **多窗口**：同一浏览器 profile 的窗口共享这份 localStorage；`storage` 事件会同步另一窗口的 `pending-done` / `alert-ack` 到内存。但两个窗口各自维护内存表，若并发写入仍按「最后写入者生效」，没有做跨窗口锁/合并；极端并发下可能互相覆盖一条。不同浏览器或不同 profile 不共享（localStorage 各管各的）。
- **localStorage 被清空 / 换机器 / 重装**：待读与确认都丢，回到「DSH 报什么就是什么」的行为（重启后的历史会显示为已读）。这是本地方案的边界，不做服务端同步。
- **上限淘汰**：待读超过 200 条时淘汰最旧的记录（可能让很久以前的未读达成在重启后不再提醒）；正常使用远到不了。
- **坏数据/被禁用**：读取校验结构、读写 try/catch；损坏或抛错一律当空表，退回「只跟 DSH 当前上报」的行为，不抛错、不白屏。
- **隐藏/归档/筛选**：持久待读行若被隐藏、归档或被当前 filter（today/week/month 或状态筛选）截掉，就不在 `allRows` 里、当帧不参与提醒（与 R268 对 fresh 未读行的口径一致）；但这些会话仍在会话列表里（`livePhaseById` 看未过滤全量列表）→ 持久记录不删，取消隐藏/归档或切回全部后照常提醒。只有「会话不在列表里」才删持久记录。
- **不恢复 R211 的本地未读账本**：显示仍以 DSH `completionUnread` 为第一来源；持久表只是在 DSH 重启丢失历史未读时把它补回来，且点开/读过即删，不参与 `phaseOf` 的 run/wait/fail 判定。
- **性能**：新增 effect 只在 `alertAckKey`（全量相位表签名）/ `currentId` / `alertAcks` / `readingReady` / `sessionsReady` 变化时跑，O(n) 一次；本地表最多 200 条；写盘只在确实变化时发生（且与现有原文相同则跳过），不新增定时器、请求、订阅。
