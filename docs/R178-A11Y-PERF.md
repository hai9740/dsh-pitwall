# 第 178 轮：无障碍语义 + 默认皮肤性能

十人评审里 a11y（62）和 perf（62）并列最低。这一轮只处理两件不涉及视觉风格的事：
**按钮里不许再套按钮**、**默认皮肤不该背装饰层的债**。

## 一、无障碍语义：三层嵌套按钮

原实现：

| 位置 | 原来 | 问题 |
|---|---|---|
| 展开态会话行 | `role="button"`，行内 `.dsh-pitwall-kidbtn` 也是 `<button>` | button 里套 button 是无效 ARIA，读屏会把子会话按钮当装饰吞掉 |
| 收起态窄带 | `.dsh-pitwall-rail` 是 `role="button"`，里面 10 颗 `.dsh-pitwall-raildot` 和 `.dsh-pitwall-railstat` 也是按钮 | 三层嵌套，读屏只认最外层，方点全不可达 |

改法：

- 行容器 → `role="listitem"`，保留 `tabIndex=0` / `aria-label` / `onClick` / `onKeyDown`，整行仍可聚焦、回车仍能打开；子按钮恢复为合法后代。
- 窄带外层 → `role="group"`（真正的 flex 容器 `.dsh-pitwall-rail` 上），去掉 `tabIndex`、`aria-expanded`、`onKeyDown`。
- 唯一键盘展开入口 → `.dsh-pitwall-railstat`：`tabIndex=0` + `aria-expanded` + `aria-label="展开 · 点数字展开面板"`；鼠标点窄带空白仍展开（保留原手感）。
- `test/a11y-semantics.mjs` 新增 **11 条**：展开态行 role/tabIndex/aria、子按钮可读、面板内 `button button` 与 `[role=button] [role=button]` 均为 0；收起态窄带 group、主数字唯一 Tab 入口、方点独立、Tab 从主数字进方点、点主数字展开。

## 二、默认皮肤性能：deepseek 不再挂装饰层

`client.js` 原来只要 `skin !== 'none'` 就渲染 `.bio-corner ×4`、`.bio-holo`、`.bio-gloss`、`.bio-aurora` 四层；这些层带 blur/无限动画，对默认 `deepseek`（鲸鱼水印 + 光带全是 CSS）零贡献。现改为 `skin !== 'none' && skin !== 'deepseek'`，默认态装饰节点数为 **0**，生物仪表仍为 **7**（`test/perf-r178.mjs` 实测）。

滚动同步原来每个 scroll 事件 `querySelectorAll` 全表 + 读 `offsetTop/offsetHeight`。现改为：

- `syncAtGroup` 用 `requestAnimationFrame` 合并，一帧最多算一次；
- 布局快照 `snapshotLayout` 只在滚动停下 120ms 后补一次（字体晚到仍能兜住）；
- 实测 60 个同步 scroll 事件 → 组查询 **1 次**（旧实现 60 次）。

宿主 `index.js` 的 `scanLogs` 每 21 秒 stat 780 个日志文件（862MB，只有 12 个是两小时内动过）。新增 `LOG_SCAN_MIN_MS = 30000`，30 秒扫一次，周期标签最多晚半分钟；中间请求复用上次结果。

## 三、判据与证据

| 测试 | 条数 | 结果 |
|---|---|---|
| `test/a11y-semantics.mjs` | 11 | 全过（展开/收起/键盘/Tab） |
| `test/perf-r178.mjs` | 6 | 全过（deco=0 vs 7、60 事件→1 次查询） |
| `test/smoke.mjs` | — | 全过（行右键/键盘断言改按 className 认行） |
| `test/actions.mjs` / `key-nav` / `focus-offset` / `review-fixes` / `visibility-scan` / `rail-a11y` / `rail-provider` / `scroll-anchor` / `scroll-reset` / `scroll-body` | — | 全过 |

## 四、回退

- 语义：把行容器 `role: 'listitem'` 改回 `'button'`，窄带外层恢复 `role: 'button'`/`tabIndex:0`/`aria-expanded`，`railstat` 恢复 `tabIndex:-1` 即回到第 177 轮。
- 性能：装饰条件恢复 `skin !== 'none'`；滚动 effect 恢复直接 `box.addEventListener('scroll', syncAtGroup)` 并在 `syncAtGroup` 内调 `snapshotLayout`；`LOG_SCAN_MIN_MS` 改 0 或删节流分支。
