# R252 — 窄版每个工作区按多色色盘染色

先生 2026-12-25：「用一个种类很多的色系，给窄版每个工作区染色。」

## 一、色盘与映射

- **360 色相 × 3 明度档 = 1080 种稳定颜色**；明度/饱和度三档：
  - 0：`hsl(h 82% 54%)`
  - 1：`hsl(h 72% 60%)`
  - 2：`hsl(h 64% 66%)`
- 颜色 key 优先 `workspaceId`，缺失回退规范化 `path`，再回退 `title`；**同一工作区稳定同色，改名不变色**；
- 哈希：FNV-1a + 两轮雪崩混合（`0x7feb352d` / `0x846ca68b`），顺序工作区 id 也能把色相打散；
- 查不到工作区返回 `null`，该行保持原样（不染色、不占位）。

纯函数 `workspaceColorOf(snapshot, sessionId, cwd)`：按 `sessionIds` 反查；无 `sessionIds` 时按 cwd 最长目录回退；导出到 `__test`。

## 二、窄版染色位置（只改客户端）

1. **A/B 行都染色**：
   - `--ws-color` 写入行内联样式；
   - 1px 同色左边框（不改变 border/padding 宽度，行内容不位移、行高不变）；
   - `--pw-tint-soft`（非皮肤行）与 `--bio-row`/`--bio-row-hover`（皮肤行）按工作区色做 **10% / 16% 极淡底**。
2. **A 层覆盖标签**：
   - 文字：`color-mix(label-primary 46%, 工作区色 54%)`；
   - 底色：`color-mix(card-fill 76%, 工作区色 24%)`；
   - 内描边：`color-mix(工作区色 40%, transparent)` + 原阴影；
   - 位置/尺寸/8px/opacity .92/圆角 4px/≤64px/可覆盖标题尾部/pointer-events none 全部沿用 R247。
3. **B 层**：不新增工作区名标签，仍只有“点 + 标题 + 时间”，但左边框/行背景同色，能看出属于哪个工作区。
4. **无工作区行**：不染色、不占位，保持默认 1px 边框与内边距。

## 三、R252 实测（`test/workspace-colors-r252.mjs`，独占端口 9457）

夹具：compact，w1=者海（A1 在跑 + B1 动态）、w2=虹桥（A2 等我 + B2 动态）、ORPHAN 无工作区。

| 断言 | 结果 |
|---|---|
| 8 个工作区 → 8 种不同颜色（色相 0..359、明度档 0..2） | ✅ |
| 同一工作区 A/B `--ws-color` 相同，两工作区互不相同 | ✅（A1/B1 `hsl(90 72% 60%)`，A2/B2 `hsl(260 82% 54%)`） |
| A1/A2 标签文字与底色都不同，且都不是旧淡灰文字 | ✅ |
| A/B 行 1px 同色左边框、padding 不变；B 层无标签、行高 19.6px | ✅ |
| B1/B2 行背景按工作区极淡染色且不同；A1/A2 行高 44px、标签宽度 ≤64px | ✅ |
| 无工作区行保持默认（无 `--ws-color`、无标签、1px 边框、内边距不变） | ✅ |
| 纯函数确定性、改名不变色、空快照/查不到返回 null、cwd 回退 | ✅ |
| 浅色主题标签仍彩色/非透明且两工作区不同，B 层左条仍染色 | ✅ |
| CSS 规则仍 949<950、0 额外 workspace 网络请求 | ✅ |
| 0 pageerror、0 hooks 报错 | ✅ |

截图：`%TEMP%\r252-shots\01-compact-workspace-colors-dark.png`、`02-compact-workspace-colors-light.png`、`03-zoom-dark.png`（不入 git）。

## 四、回归与反假

- 新增 `test/workspace-colors-r252.mjs`：**12/12**；
- `test/workspace-label-r243.mjs` 同步 R247→R252 标签颜色规格（不再要求淡灰文字）；几何/行高/B 层无标签/无工作区行断言不变；
- 基线反假（`PITWALL_CLIENT=master client.js` 副本）：旧版标签统一淡灰、A/B 行无 `--ws-color`、B 背景相同，关键断言变红；
- 重点回归：workspace-label-r243、workspace-env-r235、workspace-perf-r251、compact-row-r239、no-head-r240、foot-slim-r241、R244/R249/R250、R248、standby、perf-r216、hooks-order、audit、meta、port-map、doc-health。

## 五、边界与不做

- 不改 `index.js`、不新增请求、不新增 CSS 规则（949<950）；
- 不改 A/B 层语义、行高、无工作区行、满宽模式（满宽 `Row` 未染色）；
- 不改工作区名反查口径（`workspaceNameOf` 保持原样）；染色只影响窄版 `CompactRow` 与 A 层标签。
