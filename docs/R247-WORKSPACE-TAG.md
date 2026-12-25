# R247 — 工作区名改为覆盖在对话上的小标签

> 2026-12-25 R252 起，窄版按工作区多色染色：A/B 行加同色 1px 左条与极淡同色底，A 层覆盖标签改为同色淡底+彩色文字；几何/位置/尺寸/可覆盖不变。详见 `docs/R252-WORKSPACE-COLORS.md`。

先生 2026-12-25：「我觉得把工作区名放后面有点low，不如做成小字附在对话上，打标签那张，可覆盖」

R243 把工作区名以内联微标放在标题行尾（`.ttlrow` 内紧跟 `.ttl`，`margin-left:4px`），先生认为「放后面有点 low」。R247 改为**覆盖式小标签**：

- 仍只加在窄版 **A 层重点行**，B 层 1 小时内紧凑行不显示；
- DOM 节点仍是 `.dsh-pitwall-wslabel`（保留在 `.ttlrow` 内、`.ttl` 之后），但改为 `position:absolute; top:2px; right:0`，**叠在对话行右上角**；
- 8px 小字、淡灰主题色（`--dsw-alias-label-secondary`）、`opacity:.92`、无边框、**主题淡底小标签**（`color-mix(card-fill 86%, brand-primary 14%)`）、圆角 4px、padding `1px 4px`、13px 高；
- 允许覆盖标题尾部（`pointer-events:none` 不挡点击）；长名最多 6 字 + `…`（maxWidth 64px），完整名在 hover `title` 与行 `aria-label`（只念一次）；
- 不新增 CSS 规则（全部内联样式，`perf-r216` 仍 949<950）；不撑行高（A 层 44/44/44/31px、B 19.6px 不变）；不改 `workspaceNameOf` / `sameWorkspaces` / `shortWorkspaceLabel` / R243 无额外请求口径。

## 测试

`test/workspace-label-r243.mjs` 同步到覆盖式规格（23 条保持）：
1. A 层四类行都有 `.dsh-pitwall-wslabel` 且 `position:absolute`；
2. computed：8px / opacity .92 / 主题淡色 / 无边框 / 非透明主题底 / maxWidth 64px / 圆角 4px / 高 ≤16px；
3. nowrap/ellipsis/pointer-events none/无 aria-hidden 与 aria-label，且实际矩形与 `.ttl` 标题区相交（覆盖）且不出行界；
4. 长名 6 字 + `…`、width ≤64px；短名原样；B 层无标签；R239/R240/R241/R242 全部不受影响。

截图：`%TEMP%\r247-shots\01-compact-ab-wslabel.png`（不入 git）。
