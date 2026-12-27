# R268 达成 / 阻塞的整卡提醒

## 为什么做

用户反馈：「新合并的完成动画效果我觉得不是很明显……如果有一个任务完成了，或者任务阻塞需要用户介入，它应该有比较醒目的提醒，就像微信有人发消息那样，让用户知道要过去点它。」

原有动效都在 264px 窄卡的**行内一个小点/一个扫光**上（`bio-burst / bio-clear / bio-ultra` 在默认 `lite` 档多数被关掉），眼睛在屏幕中间时几乎看不见角落的变化。R268 把提醒提到**整张卡片**这一层，并持续到用户点开那一行。

## 触发与「已确认」

| 事件 | 判定（只读客户端已有字段） | 清除条件 |
|---|---|---|
| 达成（未读） | `eff === 'done' && row.unread === true`（`unread` 来自 DSH `completionUnread`） | 点行（本地 `kind|id` 确认）**或** DSH 标已读后相位变 idle |
| 阻塞等我 | `eff === 'wait'`（`pendingInteraction`，含子会话聚合后的 `groupPhase`） | 点行确认；相位离开 `wait` 时清掉确认，下次再来重新提醒 |
| 失败待看 | `eff === 'fail'` | 同上 |

- `eff = row.groupPhase ?? row.phase`，与行内/底栏/窄条用同一口径。
- 点行：只有 `openSession(id)` 未返回 `false`（宿主有该方法且调用未抛异常）才把 `kind|id` 加入组件内存的 `alertAcks`（`Set`）；打不开会话（返回 `false` / 抛异常）不记确认、保留提醒。点**别的行**不会清掉本行提醒。
- 清理（K3 修复）：看**未过滤的全量相位表** `livePhaseById`（由 `list / statusMap / stateMap` 按与 `buildRows` 相同的 `phaseOf` + 子会话聚合优先级算），不看被 `filter / showAll / search / hidden / 折叠 / limit` 截过的 `allRows`。相位变了或会话不在了即使行不在 `allRows` 也删确认；只是切 filter/搜索隐藏而相位没变 → 保留确认（不误清用户刚点过的、也不重复弹）。这样「点开 → 相位离开 → 在筛选视图里看不到行 → 同 kind 再回来」不会因旧 ack 残留而漏提醒。
- 卡片层级：`wait > fail > done`；徽标显示当前最高优先级的标签与数量（「待处理 1」/「失败 1」/「新达成 2」），其余提醒行各自有行内徽标。
- 持久性：仅组件内存，刷新页面后重新提醒（「还没点开就是没看过」）。不写 localStorage、不发网络请求、不加 host 字段。

## 视觉层

1. **整卡高亮环** `.dsh-pitwall-cardalert`（`.node` 的直接子元素，绝对定位 `inset:0`，不进 `.card` 的 `overflow:hidden`）：
   - 2px 描边 + 外发光 + 内发光 + 顶部 9% 同色渐隐底；颜色按 kind：done = `--bio-celebrate`（跟随皮肤的 celebrate 色；默认 deepseek 皮肤下是蓝色 rgb(122,170,255)，jade 等皮肤各自随主题），wait = warn，fail = error。
   - 动画：强闪 `alert-strong` 0.55s × 5（约 2.75s，透明度 1↔0.3、缩放 1↔1.022）→ 在 3s 起转低频 `alert-breath` 2.8s 无限（透明度 1↔.55、缩放 1↔1.012；0% 起点对齐强闪终点 1/1，接续无跳变）。
   - 只动 `transform` / `opacity`，全屏只有 1 层。
2. **顶部计数徽标** `.dsh-pitwall-cardbadge`：挂在卡片顶边中点外侧（`top:-10px; left:50%`，不占布局、不改宽高），实心胶囊（celebrate / 琥珀 / 红底 + 深色或白色字），`alert-pop` 0.5s × 3 后静止。
3. **行内亮框** `.dsh-pitwall-rowalert`：绝对定位 `inset:0`、1.5px 同色描边 + 左浓右淡的同色底色 + 内发光，不占布局、不改行高、不抢点击（`pointer-events:none`）。
   - 带 `data-alert-pulse="1"` 的行：`rowalert-strong` 0.55s × 4 → `rowalert-breath` 3s 无限（起点同样是 opacity 1）；**最多 3 行**（`if (alertPulseIds.size < 3) alertPulseIds.add(item.row.id)`），按**实际渲染行**的显示顺序取前 3 个提醒行（折叠组 / 被 limit 截断的行不占名额）。
   - 其余提醒行：静态亮框，不常驻动画。
4. **行内徽标** `.dsh-pitwall-remind`：标题**前** 14px 高小胶囊（达成「新」、wait/fail「!」），同色底，不撑高行；首帧 `remind-pop` 一次（只对 pulse 行）。
5. 不改 `.dsh-pitwall-row` 的 border/border-radius 定义；不改既有 `data-fresh / bio-* / pixel-fill / failflash` 动画，新层叠加在其上。

## 三档 fx 与 reduced-motion

| 档位 | 表现 |
|---|---|
| `full` | 与下列相同：整卡环强闪→呼吸、徽标、行内亮框/徽标全开 |
| `lite`（默认） | **有意保留**提醒层（用户抱怨的正是 lite 下看不见）；只动 transform/opacity，1 个整卡层 + ≤3 个行内层；原有 `bio-burst-loop` / `bio-rowbeam` 的 lite 隐藏不变 |
| `off` | 全站 `animation:none` 兜底 → 只保留静态描边环、静态计数徽标、静态行内亮框/徽标，不播任何动画 |
| `prefers-reduced-motion: reduce` | `readFx()` 直接返回 `off` → 同 `off`，保留静态高亮 |

## 性能与重渲染

- 新层只动 `transform` / `opacity`（`test/meta.mjs` 全量校验 keyframes）。
- 提醒聚合在 Board 渲染时 O(n) 一次（n = allRows）+ ack 清理用的全量相位表 O(n + 子会话)，只在轮询/状态变化时重算，与 60fps 轮询无关；不新增定时器、请求、订阅。
- CSS 动画挂在稳定的 DOM 节点（`data-alert` / `data-alert-pulse` 属性不变）上；React 重渲染不改属性值就不会重启动画。
- 无限动画上限：整卡环 1 层；行内呼吸 ≤3 行（按实际渲染行取前 3）；徽标只做有限次 pop。`test/meta.mjs` 的白名单收紧为两条精确选择器正则，并断言 `if (alertPulseIds.size < 3) alertPulseIds.add(item.row.id)` 上限保护存在。
- 隐藏的另一个 node（rail 与 card 同时挂载）不渲染提醒层；rail 可见时提醒层改挂在 rail node 上，保证全屏仍只有一套。

## 取舍 / 已知边界

- 强闪只在提醒**首次出现**（或从一种 kind 变为另一种、确认后再次出现）时播一次；同 kind 仍在提醒期间又来一条新事件，只更新计数与行内徽标，整卡不重新强闪——避免 60s 内反复闪。
- 同一会话连续两次 `wait` 而中间未离开 `wait` 相位（例如连续审批）不会重新强提醒（`kind|id` 未变）；用户既已点开看过该会话，可接受。
- 提醒的 done 也接受「点行即确认」：即使 DSH 暂未把 `completionUnread` 置 false，本地也已视为看过；DSH 标读后相位变化会清掉本地确认。
- 卡片被筛选/搜索/本工作区范围暂时隐藏的行：只要相位没变就保留本地确认（切回来不重复提醒、也不误清刚点过的确认）；相位变了则即使行不在当前 `allRows` 也会清掉旧确认（K3）。刷新页面后全部重置。
- 所有确认/清理由客户端本地维护，不改 DSH 的 `completionUnread` 等宿主状态；提醒只读现有 `row / row.state / row.status` 字段。
- 浏览器用例（含 `compact-anim-r265` 等）本机未跑：无 playwright-core，本次以 CDP 渲染截图 + 纯 node 测试验证。
