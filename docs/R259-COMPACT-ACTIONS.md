# R259 — 窄版底栏 P0-1 + P0-2：计数可点跳转、指标更大更好读

先生选做（2026-12-26）：先做 **P0-1 + P0-2**（消息末尾被截断成「P0-1 + P0-」，按 P0-2 执行）。
两项都只在窄版底栏（`compactFoot`）与底栏指标，不动数据口径、不动满宽下原有的徽章计数。

## 一、P0-1：「跑 / 等 / 败」从只读数字变按钮

**之前**：三组状态计数是 `<span>`，只能看；想找那条等我的会话得回列表里翻（窄版还没有搜索框）。

**现在**（`client.js` `compactStatusNode`）：

- 每个非 0 的档渲染成 `<button type="button" data-r241-k="wait" data-r241-jump="wait">等2</button>`（跑/等/败同理；`闲` 仍是 `<span>`，无跳转目标）。
- 点击 → **跳到下一条同状态会话**，再点下一条，走完一圈回到第一条：
  - 候选 = 当前 `allRows` 里有效相位（`groupPhase ?? phase`）等于该状态的会话，顺序同列表；
  - 游标 `jumpCursorRef.current[key]` 记「上次跳到的 id」，下一次取它后面一条；没有游标时从当前会话之后开始；
  - 走同一个 `openRow(id)` → `openSession(id)`，所以 R248 的「当前完成行保持」、不可切换时的 flash 都一致；打开会话＝切到它（与点行一样）。
  - 每点一次只前进一格，不会因为重新渲染/游标丢失而卡住。
- 外观不变：仍是 9px 语义色单字（跑/等/败）+ 9px 数字，`margin/padding/border/background` 清零、`font:inherit`、`cursor:pointer`，宽度与之前一致（`appearance` 由浏览器默认按钮？不，显式清零了）。
- 无障碍：原生 `<button>`（Tab 可到、Enter / Space 触发）；状态组 `role="group"`；
  `title` 与 `aria-label` 都写成 `2 待处理 · 点击跳到下一条`（zh）/ `Click to jump to next`（en，DICT 新增 `jumpNextHint`）；组的 `aria-label` 仍是全称计数「2 在跑 2 待处理 1 失败」。
- 按键事件 `onClick` 里 `stopPropagation`，不会冒泡到表头/底栏的 dblclick 复位；底栏整体仍是拖动把手，拖拽越过阈值才算拖，不会误触发跳转（与范围微标同一套已有机制）。

## 二、P0-2：指标字号更大、零值不占位、挤时自动小一号

**字号**：

- 平时：指标数值 `b` **9 → 10px**；速度单位 `tok/s` **7 → 8px**（图标仍 8px、状态计数仍 9px）。
- 实测（Chromium headless，264px 卡片）：
  | 场景 | 9/7 时 spare | 10/8 时 spare |
  |---|---|---|
  | 正常（子2·268 tok/s·≈8.4s·134.7M） | 62.4px | **51.31px** |
  | 三态（跑1等1败1） | 27.65px | **16.56px** |
  | 最坏（子12·1035 tok/s·≈10.0s·999.9M·12跑3等2败） | 6.16px | 会溢出 6.72px → **自动退回 9/7，spare 6.16px、0 裁切** |
- **自动回退**（`footFitRef` + 一个 `React.useLayoutEffect`）：先按 10/8 量，若 runbar 或 foot 的 `scrollWidth > clientWidth + 0.5`（注意 runbar 是 `flex:0 1 auto + overflow:hidden`，挤的时候是它自己被压缩，所以两处都看），在绘制前把 runbar 里的 `b`/`em` 字号改回 9px/7px —— **不隐藏任何指标、不换行、不撑高**。内容签名（foot 的 textContent + mode）没变时不重复量、不动 DOM。
- 结果：日常/三态字大一号；只有极端数据才回到原来的字号，仍然 24px 单行。

**零值不占位**：

- `subs === 0` 时 **不渲染子智能体那一项**（图标 + 数字都不建），`aria-label`/`title` 也省掉「子智能体 0」这段；其余三项照常（速度 `—`、首字 `—`、总 `0` 都保留）。
- 依据：与「底栏只画非 0 的档」同一原则 —— 0 不占位；子智能体在多数会话里是 0，省下的宽度给速度和首字。
- 缺数据实测：runbar 只剩 3 枚图标，文本 `——0`，spare 从 128px 级升到 **142.94px**（同级三态 fixture）。

## 三、验证

新组 `test/foot-actions-r259.mjs`（独立端口 9500，`@browser-group`，**10/10 通过**）：

1. 夹具：2 等我 / 2 在跑 / 1 失败 → 计数 `跑2等2败1`，三枚都是 `BUTTON` 且带 `data-r241-jump`；状态组 `role="group"`。
2. 文本/顺序不变（跑2|等2|败1），title 与 aria-label 均为「N 全称 · 点击跳到下一条」。
3. 点「等2」三次：`W2 → W1 → W2`（按列表顺序循环）；计数不变。
4. 点「跑2」两次：`R1 → R2`，不会误入等我/失败。
5. 点「败1」：`F1`。
6. 键盘：聚焦「等2」按 Enter、再按 Space，各前进一条（`W1 → W2`）。
7. 三态下底栏仍 24px 单行、`footOverflow=0`、`barOverflow=0`、runbar 未被压缩。
8. 平时字号：speed/total/sub 的 `b` 为 10px，速度单位 `em` 为 8px。
9. 切到无子智能体的在跑会话 R2：`[data-r253-k="sub"]` 不存在、3 枚图标、文本 `——0`、aria 不再出现「子智能体」。
10. 全程 0 pageerror / 0 console.error。

**反假**：`PITWALL_CLIENT` 指向部署前（R258）的线上 client 跑同一组 → 第 1、2 条红（`tag: SPAN`、`jump: null`、title 无提示），点按钮超时 → 第 10 条红，exit 1。

**同步更新的测试口径**：

- `test/foot-display-r255.mjs`：三态/最坏 title 断言改为带「· 点击跳到下一条」；缺数据场景由「子0」改为「子项不渲染、3 枚图标、文本 `——0`、aria 不含子智能体 0」；新增字号断言（正常 10/8；worst 退回 9/7）+ 保留最坏 spare ≥ 0。15/15。
- `test/run-metrics-r253.mjs`：缺数据场景同步「子=0 不渲染」。11/11。
- **R257 遗留的口径**：`compact-row-r239`、`foot-slim-r241`（两处）、`no-head-r240`、`provider-icons-r245`、`workspace-label-r243` 的「无无限循环动画」收集器此前没算到 R257 恢复的「在跑点中心核 `dotcore`（infinite）」，R259 期间复跑暴露出来；已改成「除在跑点（`.dsh-pitwall-dot[data-run="1"]`）之外不许有其它无限循环动画」，并在断言名里注明。五组重跑全绿（R239 25/25、R241 21/21、R240 22/22、R245 21/21、R243 23/23）。

**其它受影响回归（全部无窗口单组，exit 0）**：`meta`、`hooks-order-r232`、`smoke`、`intent-opt-r238`、`run-data-accuracy-r254`、`anim-alive-r255`、`lite-spin-r257`、`panel-scope-r256`、`view-tab-r258`、`compact-focus-r230`、`compact-autoheight-r229`、`compact-width-r215`、`workspace-env-r235`、`a11y-semantics`、`key-nav`、`menu-keyboard`、`dock-reset`、`standby-capsule-r237`、`standby-perf-r242`、`client-perf-r244`。未跑全量（按先生要求，不自动整套跑）。

## 四、部署与线上取证

覆盖 `~\.dsh\profiles\desktop\node_modules\dsh-pitwall\client.js`（sha256 前缀 `8390AB01981540F4`，与工作区一致）。
client-modules HMR 重建后：

- 新 rev **`1c6293f84c18`**，`GET /plugins/??dsh-pitwall/client.js&rev=1c6293f84c18` → **200 / 594108 字节**；
- 内容含 `data-r241-jump`、`jumpNextHint`、`footFitRef`，以及 R258 的 `readChatTab`、R255 的 `actActive`。

在 DSH 窗口按 **Ctrl+R**（或关窗重开）即生效；未改宿主 `index.js`，**不需要重启 DSH**。没有弹窗、没有重启、没有跑全量。

## 五、边界

- 点「等2」→ 直接打开那条会话（与点行一致），会切换当前会话；不想切走可以用键盘/鼠标悬停看 title，但按钮本身没有「只高亮不切换」模式（先生当时倾向直接切）。
- 跳转游标按状态各记一个，刷新页面后重置为「从当前会话之后的第一条」；会话消失/列表变化时自然回退到第一条匹配项。
- 满宽模式不在这轮范围：满宽的徽章计数仍是只读 span（`runBadgeNode` / 徽章们未改）。
- 字号自动回退是「内容签名变了才量」；如果外部 CSS 覆盖了 runbar 内 `b/em` 的字号（现在没有），以外部为准。
- 子智能体=0 时 aria 也不再提它；若需要「明确告知 0」的场景请用 `data-run-sub="0"`（属性仍在）或从会话面板看。
- 改动只在工作树（未 commit）；真实界面靠 profile 副本。
