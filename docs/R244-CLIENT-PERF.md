# R244 — 纯客户端深度性能优化

> 2026-12-25 R249 起，窄版 2 秒桶口径从 `compact` 扩展到 `rail` 折叠窄条（`mode !== 'full'`），满宽仍严格；详见 `docs/R249-RAIL-PERF.md`。

> 2026-12-25 R250 起，满宽也走 2 秒桶去抖（全模式统一）；`sameBoardListStrict` 保留给对照/回归，满宽时间标签仍为分钟级、排序/今日筛选最多延迟 2 秒；详见 `docs/R250-FULL-PERF.md`。

> 2026-12-27 R267 起，rail 折叠态不再跑 30 秒 tick（240 会话实测约 147ms 长任务），改为只在本地午夜补一次、悬停/聚焦预览补一次；非 rail 仍保留 30 秒 tick。详见 `docs/R267-RAIL-TICK.md`。

先生 2026-12-25：「针对 dsh0.4 最新版，深度优化插件性能」

范围：**只改客户端 `client.js`**，不动 `index.js`、不整体重启 DSH、不改 CSS 规则数、不改功能与布局。R242 待机专项收益不回退。

## 一、改了什么

### 1. 窄版流式快照按 2 秒桶去抖（满宽严格口径不动）

`client.js`：

- `sameBoardList` 拆成 `sameBoardListStrict`（原严格口径，一字不改）与 `sameBoardListNarrow`（窄版专用）。
- 模块级 `boardListNarrowMode` 在 `Board` 里按 `mode === 'compact'` 镜像；`sameBoardList` 引用保持稳定，不新建闭包。
- 窄版只把 `updatedAt` 量化到 2 秒桶：`Math.floor(v / 2000)`；其余 7 个字段（`id / title / cwd / blank / origin / running / parentId`）与 `ids` 顺序仍严格比较。
- 满宽继续走原严格比较；`mode` 为 `rail` 等非 compact 也走严格口径。

理由：流式输出时宿主每帧刷新 `updatedAt`（±1s 抖动），但窄版时间标签是分钟级，B 层 1 小时边界容差 ≤2s；同桶快照不重渲染。标题、跨桶时间、phase、新会话、顺序等真变化仍立即刷新。

### 2. 侧栏兜底轮询 10s → 20s，待机完全停

- `startPoll()` 在 `standbyRef.current === true` 时直接不启动；
- 兜底间隔 `10000` → `20000`；
- effect 依赖增加 `standby`，待机/唤醒时立即停启；
- 侧栏 `ResizeObserver` / `visibilitychange` 仍实时生效；跨标签页同步走 `storage` 事件，不依赖该定时器。

### 3. 布局 effect 依赖瘦身

- `place` 依赖 `17 → 15`：去掉 `expanded`（已由 `mode` 编码）与 `dragW`（已由 `placeCardW` 编码）；
- `applyWidth` effect 依赖 `7 → 5`：去掉 `expanded` 与 `vw`；保留 `mode / vh / dragH / standby / placeCardW`；
- `applyWidth` 值未变时不写 `el.style.width`，避免无意义样式写入。

## 二、实测（`test/client-perf-r244.mjs`，独占端口 9387，23 条）

全部为真实 `page.addInitScript` hook：`fetch`、`setInterval`、`setTimeout`、`MutationObserver`、`offsetWidth` getter、`React.createElement`，不是写死假数字。

| 场景 | 基线（父提交，含 R246–R248、无 R244） | R244 | 说明 |
|---|---|---|---|
| 窄版 40 次流式同桶快照 → Board 重渲染 | 41 次 | **1 次** | 减少 40 次整块 Board 重渲染 |
| 窄版 40 次流式同桶快照 → DOM 变更 | 163 条 | **1 条** | 减少 162 条 MutationObserver 记录 |
| 窄版 40 次快照 → `offsetWidth` 同步布局读取 | 0 次 | **0 次** | 不新增布局读取 |
| 窄版 40 次快照 → `/state` 请求 | 0 次 | **0 次** | 不额外请求宿主 |
| 满宽 40 次流式抖动 → Board 重渲染 | 41 次 | **41 次** | 严格口径一字不改（测试允许 40–42） |
| 满宽 40 次抖动 → DOM 变更 | 323 条 | **323 条** | 与基线一致 |
| 常驻定时器 | `10000ms + 30000ms` | **`20000ms + 30000ms`** | 侧栏兜底减半；30s 时间滴答保留 |
| 待机 31s 内 30s tick | 0 次 | **0 次** | R242 不回退 |
| 待机 31s 内 `/state` | ≤1 次 | **1 次** | R242 不回退 |
| 待机态侧栏轮询定时器 | 0 个 | **0 个** | 待机完全停 |
| `place` / `applyWidth` effect 依赖数 | 17 / 7 | **15 / 5** | 去掉冗余依赖 |
| 待机唤醒耗时 | ≤1500ms | **10ms（实测）** | 自动展开、胶囊消失 |

功能与边界：

- 标题变化、跨 2s 桶、`phase` 转 wait、新会话加入、`ids` 顺序变化均立即重渲染并同步 DOM；
- B 层 1 小时边界：59 分钟在 B、61 分钟不入 B；时间标签 5 分钟前 / 59 分钟前准确；
- 跨标签页 `storage` 事件仍即时隐藏/恢复行；
- 四角停靠 `tl/tr/bl/br` 位置实测准确、不越视口；窗口缩放 3 次后卡片仍在视口内，`offsetWidth` 读取 4 次 ≤6；
- 待机 31s：`backdropFilter=none`、0 `offsetWidth`、CSS 规则 949<950、0 无限动画；
- 全程 0 pageerror、0 hooks 报错、0 未捕获 console.error（排除基线已有的 React key 警告）。

## 三、测试与反假

```text
node test/client-perf-r244.mjs
# 23 / 23 通过

# 反假对照：用父提交 client.js 副本（去掉 R244 优化）跑同一测试，
# 关键性能断言必须变红、功能类仍绿
PITWALL_CLIENT=<父提交 client.js 副本> R244_MEASURE=1 node test/client-perf-r244.mjs
```

已登记 `tools/test-all.mjs` 慢组与 `tools/gen-test-table.mjs` PURPOSE。

## 四、边界与不做

- 不改 `index.js`、不改宿主扫描/轮询口径、不新增请求、不整体重启 DSH；
- 不新增 CSS 规则（949<950），不动 A/B 层语义、待机胶囊、四角停靠与满宽严格比较；
- 窄版 `updatedAt` 2s 桶意味着 1 小时边界最多有 ≤2s 的量化容差；实际 B 层成员判定仍用真实 `at`，只影响“同桶内不重渲染”的时机；
- R248 当前完成会话保留、R246 官方图标、R247 覆盖式工作区标签均保留，不冲突。
