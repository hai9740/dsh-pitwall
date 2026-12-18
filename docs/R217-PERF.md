# R217 — 满宽列表的离屏紧凑行不再参与整页样式重算（content-visibility）（第 217 轮，先生）

来源：先生 17:53「继续优化性能」。
R216 之后的新基线（DSH 17:52 重启，61715 端口，build 2026-12-18.07）：
安静 45s 的 CPU 剖面只剩 Task 4.723s（idle 90%），重算 0.626s；
但**只要页面在流式更新**，每次整页样式重算（DSH 聊天 `:has()` 失效触发）就是 200ms+。本轮就减这个。

## 实测

活宿主（61715，deepseek 皮肤，fx lite）页面内的定量：

| 项 | 值 |
|---|---|
| 文档元素 | 4998（本插件 `[class*="dsh-pitwall-"]` 2491，**约一半**） |
| 看板行 | 254 行（全部在 DOM：满宽全量渲染口径） |
| 行高分布 | 19.6px × 207（紧凑行）、22px × 33（紧凑行 + kidbtn）、44px × 14（非紧凑：在跑/等我/今日） |
| 整页重算基准（html 类切换 + 一条 `html.x *{--x:1}` 规则，7 次中位） | **224.5ms** |
| 注入 `.dsh-pitwall-row{content-visibility:auto; contain-intrinsic-size:auto 14px}` 后 | **129.7ms（−42%）**，但 scrollHeight 6478→6178（fallback 不准，不能直接这样上） |

## 改了什么（client.js）

1. 只给**紧凑行**开 `content-visibility:auto`（离屏内容跳过样式/布局，元素仍在 DOM、仍可被数到/滚动到）：

```
.${PREFIX}-row[data-compact="1"]{content-visibility:auto;contain-intrinsic-size:auto 15.6px}
.${PREFIX}-row[data-compact="1"][data-kids="1"]{contain-intrinsic-size:auto 18px}
```

   fallback 是**内容盒**尺寸：Chrome 的 `contain-intrinsic-size` 按 content box 算，行是 border-box 19.6 / 22，
   减去上下 padding 2 + border 2 = **15.6 / 18**。（第一版直接写 19.6/22 → 离屏行变 23.6px，历史分布被撑爆，量到后改对。）
   非紧凑的 44px 行（在跑/等我/今日）不动。

2. 给行加 `data-kids="1"`（onToggleKids 可用且 `row.subCounts.total > 0`，就是有 kidbtn 的那 33 行）——
   用属性而不是 `:has()`，不让自己的 CSS 再多一个 :has 失效源。

## 结果（同一活宿主再实测）

| 项 | 之前 | 之后 |
|---|---|---|
| 行高分布 | 19.6×207 / 22×33 / 44×14 | **19.6×207 / 22×33 / 44×14（一致）** |
| scrollHeight | 6478 | 6474（差 4px 是会话行内容变化） |
| 整页重算基准 | 224.5ms | **132ms（−41%）** |
| 样式表规则 | 943 | 945（新增 2 条） |
| DOM 行数 | 254 | 254（全量列表口径不变） |

## 验证

- 新增 `test/perf-r217.mjs` 10 条（PORT 9164）：源码形状 4 条（CV 规则 / 18px / data-kids / 不给非紧凑行开）；
  运行时 6 条：80 条旧会话全为紧凑行、`content-visibility:auto` + `auto 15.6px`、行高 19.625 不变、
  开/关 CV 的 scrollHeight 相同（1922）、DOM 仍 80 行、去掉覆盖后回到 auto。
- 关联组：perf-r216 15 ✓、perf-r213 14 ✓、idle-pause-r199 7 ✓。
- 顺手稳住一个计时测试：`test/log-tail-window.mjs` 的「扩窗比全解快一半以上」在并行跑全量套件满载时偶发假红（178→102ms，只省 42%）；单独跑 184→55ms（省 70%）。阈值不放宽，改成最多重试 2 次、3 次里取省得最多的一次。

## 边界

- fallback 值按当前默认字号与皮肤（行 border-box 19.6 / 22）实测定；换字体/浏览器缩放时，没渲染过的离屏行可能略偏，
  `auto` 关键字会在行被渲染一次后记住真实高度。窗口改宽走 `data-compact` 变化（不再紧凑时该行不参与 CV）。
- 非紧凑的 44px 行（最多 14 行）没开 CV，保持原样。
- content-visibility 只影响渲染/样式，DOM 里 254 行都在；全量列表、find/滚动/键盘导航的测试全量回归覆盖。
