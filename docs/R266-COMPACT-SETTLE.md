# R266 — 窄版结算文字短时显示，避免遮挡标题

先生「继续」：按 R265 后建议 B，窄版达成只保留动效，结算文字不再在 90 秒内一直压在行右侧。

## 一、问题

R265 把满宽达成结算文字原样搬到窄版：`+4.5k tok · 23%` 在达成后 90 秒内一直绝对定位在行右下。窄版行只有约 30px 高、标题占满整行，标题较长时会被结算文字持续遮住；鲸鱼跃起瞬间也会穿过文字。

## 二、修法（只改 `CompactRow` 与测试）

- 窄版 `bio-ultra` 内不再放 `bio-settle`；
- `settleFresh` 时只挂一个 `bio-settle-lite`，用既有 `@keyframes bio-settle-in`：
  `animation: bio-settle-in 2.4s var(--bio-ease-out) 1 forwards`；
- 2.4 秒后 `opacity:0`，标题完整露出；`data-settle="1"` 保留（数据仍可读，供调试/兼容）；
- `off` 档：不渲染结算文字、不置 `data-settle`；`data-fresh` 仍不置位；
- `full` / `lite` 的达成一次性动画（clear/ultra/burst）不变；未读循环、在跑光束、wait/fail 不变；
- **0 新 CSS 规则**（复用既有 `bio-settle-in`，仍 947<950）、0 新 hook、行高不变。

## 三、测试

`test/compact-anim-r265.mjs` 升到 **16 条**（仍独占端口 9517）：

- full：结算文字出现时使用 `bio-settle-in`；2.4 秒后 `opacity=0`，`data-settle` 仍在；
- lite：同样走短时演出；
- off：`data-settle` 不置位、无结算文字、无动效层、无运行中动画；
- 其余 R265 断言（达成/循环/光束/wait/fail/行高/溢出/CSS 规则/0 报错）保持。

结果：R265 专项 **16/16**；全量 `test-all` **158 组 / 2454 条断言全绿**。

截图（`%TEMP%\r265-shots\`）：

- `02-full-settle.png` — 结算文字短时演出
- `02b-full-settle-faded.png` — 2.4 秒后淡出，标题完整
