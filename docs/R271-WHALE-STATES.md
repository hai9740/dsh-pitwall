# R271 鲸鱼状态动画（循环 / 等待悬停 / 失败落水）

## 为什么做

用户原话：「鱼的动画怎么不会一直循环放呀？我觉得『等待』和『失败』也可以有鱼的动画：
1. 等待：鱼的动画就是跳上来就被暂停了。2. 失败：就是鱼跳失败了。」

## ① 达成未读：鲸鱼循环一直播（默认 lite 也可见）

- 根因：`doneFresh`（90 秒窗口）以内只渲染一次性 `.bio-burst`（跃起一次就停）；90 秒后才渲染
  `.bio-burst-loop`，而默认 `lite` 档有一条 `.dsh-pitwall-node[data-fx="lite"] .bio-burst-loop{display:none}`
  —— 循环鲸鱼在默认档位永远看不到。
- 改法：
  1. 删除 lite 档对 `.bio-burst-loop` 的 `display:none`。`loopIds`（done && unread && loopCount<3 && fx !== 'off'）
     保持不变，所以默认 lite 与 full 都可见，最多 3 条；`off` / `prefers-reduced-motion` 不渲染 loop（无动画）。
  2. **loop 与一次性并行**：Row/CompactRow 的循环层渲染条件去掉 `!doneFresh` / `!compactDoneFresh`，
     `doneUnread && loopFx` 即渲染（key `sk-burst-loop` 固定）。90 秒处 `doneFresh` 由 true→false 只会移除
     一次性 clear/ultra/burst 层，loop 节点因同 key 被 React 保留、动画不重挂不中断 → 切换无跳变/不中断。
  3. 行上同时挂 `data-loop="1"`；CSS 在 `[data-loop="1"]` 时隐藏一次性 `.bio-burst:not(.bio-burst-loop) .b-whale`，
     避免开场两只鲸鱼叠加（一次性层的 wave/splash/star 仍保留）。
  4. 循环 keyframes `bio-whale-loop` / `bio-whale-loop-narrow` 重写为**整周期可见**的水面起伏：
     0% 在水面（opacity .6、下沉）→ 22% 跃起最高（opacity 1，translateY -15）→ 46% 侧落（+4）→ 58% 沉到水面下（.7，+10）
     → 84% 再次跃起（1，-12）→ 100% 回到起点；3.6s `linear infinite`。只动 transform / opacity。
     （原 keyframes 只有 33% 时间可见、00%–33% 之外完全透明；现在每个采样点（含 t=0/1.2/2.4/3.6/4.8s）
     都能看到鲸鱼且位置/透明度在变，证明是周期循环而非一次性。）
  5. 循环的 wave/splash 动画保持原 3.6s 循环（无延迟）；一次性 burst 的其余层原样保留。

## ② wait：跃起后被暂停（悬停）

- 新增 `.bio-whale-state[data-state="wait"]`（Row + CompactRow；`aria-hidden`，绝对定位 `inset:0`、`z-index:3`、
  `overflow:hidden` 复用 `.bio-burst` 的容器规则；不改布局/行高）。
- 鲸鱼复用既有 SVG（白蓝 `#EAF7FF`）；`.b-whale` 定位在行右下（`right:6px; bottom:3px`，compact 22×14 / 满宽 26×17）。
- 动画 `bio-whale-wait .9s var(--bio-ease-out) 0s 1 forwards`：
  0% 水下（opacity 0，translateY +10）→ 8% 浮出 → 40% 上升（-10）→ 64% 最高点微过冲（-14, rotate -5deg）
  → 80% 落定（-13, rotate -8deg）→ 100% 保持同一姿态。
  **0.9s 播完停在半空（forwards），1.0s 之后姿态/位置/透明度完全不变**；不整行晃动。
- 琥珀色点缀：`--pw-whale-c:245,165,36` 的水花线 + 3 圈扩散波纹（1s 一次性淡出，1.0s 后消失）+ 鲸鱼 drop-shadow 琥珀光晕。
- 名额：Board 的 `whaleStateIds`（wait/fail 合并）按**实际渲染行**显示顺序最多 3 条
  （`if (whaleStateIds.size < 3) whaleStateIds.add(item.row.id)`）；与 `alertPulseIds` 同口径但不要求提醒 ack。

## ③ fail：跳失败了

- `.bio-whale-state[data-state="fail"]`：与 wait 同一只鲸鱼、同一个容器。
- 动画 `bio-whale-fail .95s var(--bio-ease-out) 0s 1 forwards`：
  0% 水下（opacity 0）→ 24% 跃起但只到 -11px（比 wait 的 -14 更低，蓄力不足）
  → 38% 在低位顿住（rotate -2deg）→ 52% 侧翻（rotate 88deg）→ 66% 翻肚落回（rotate 168deg，translateY -1）
  → 76%～100% 停在水面仰翻（rotate 172deg，translateY -4，opacity .85；旋转后的整只鲸鱼仍完整在行内，不裁切）。
  与 wait 的区别：wait 是**直立悬停半空**（rotate -8deg、上浮 -13px）；fail 是**仰翻在水面**（rotate 172deg、贴近行底），
  加上玫瑰色（`--pw-whale-c:229,72,77`）水花线与扩散波纹，一眼能分辨。
- 鲸鱼本体仍沿用白蓝配色 + 加深描边（`rgba(52,92,118,.85)`）+ 深色投影，深浅皮肤背景都能看清；只在光晕/水花上区分 wait 琥珀 / fail 玫瑰。
- 这是**一次性**动画（forwards），不常驻呼吸；`off` / reduced-motion 下 `animation:none`，基础样式就是终态
  （wait 停在半空 / fail 仰翻在底部），静态仍可分辨。

## 不改动 / 约束

- 不改 R270 的按行高亮（`.rowalert` / `.remind` / 小计数徽标）、R269 持久化（`pending-done` / `alert-ack` / `restoredDone`）、
  K3 ack 清理、focus/aria 结构、行高/宽高、`index.js`。
- wait/fail 鲸鱼只在 `eff === 'wait' | 'fail'`（含 `groupPhase` 子会话聚合）的行渲染；done 循环沿用 `loopIds`（≤3）。
- 所有新动画只动 transform / opacity；无新增网络请求/host 字段。
- `test/meta.mjs`：无限动画白名单无需新增（新规则是有限动画；loop 走既有 `.bio-*` 放行），
  另在「无限动画必须限额」里加了 `whaleStateIds.size < 3` 断言；`alertPulseIds.size < 3` 等既有断言保留。
- 浏览器测试同步：`achieve-lite-r218` 的 lite 循环断言从「display:none」改为「可见并在跑」；
  `compact-anim-r265` 的 fresh 行由「无 loop」改为「有可见 loop」、lite 行由「loop display:none」改为「可见并在跑」，
  CSS 规则数改成本机实测 980（原 947 在 R269/R270 合并后已过期）。本机无 playwright，未实跑这两组。
  后续 V1a 又新增 2 条标题色规则 → 实测 **982**，R272 已把本组与 R252 的断言按 982 同步并实跑通过。
