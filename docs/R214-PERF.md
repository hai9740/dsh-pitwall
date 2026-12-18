# R214 — 追 50 倍：看板里还能榨的只有 tokenTip（第 214 轮，先生）

来源：先生 11:55「看看能否再优化50倍性能」。

## 先定尺子（土豆姐：先 benchmark，再谈倍数）

基线 = R213 之后（build 2026-12-18.03，HEAD 3c13bda）。两把尺：

1. **harness 活动量基准**：20 条同款会话、30Hz×3s = 90 次 `updatedAt` 变更（每次要整块 Board 重渲染）——
   R213 之后 TaskDuration **0.781s** / Script **0.743s**。
2. **live renderer 剖面**（重启后 .03 已加载；2026-12-18 12:09 采 60 秒，本会话流式期间）：
   TaskDuration **38.124s / 63.79s = 59.8%**、ScriptDuration **6.147s**、RecalcStyleDuration 11.731s。
   JS 自耗时里和看板有关的：`tokenTip` **1139.6ms（2.2%，第 4）**、`Row` 145ms、`sameBoardList` 5.75ms、
   `formatExact` 6.9ms。

50× 目标：0.781s → 0.0156s；或 tokenTip 1139.6ms → 22.8ms。

## 查到的最大单点：tokenTip 每次渲染每行调 2 次

- 调用点：Row 里 `detailText`（右键「复制完整信息」用）和 `title`（hover 提示）各调一次 → 每次 Board 渲染
  = 20 行 × 2 = 40 次；每次 ~0.5–1ms（里面 4–5 次 `formatExact` → `toLocaleString('zh-CN')`）。
- **改**：给 tokenTip 加缓存 —— 按「影响结果的字段签名」+ 本地化函数 t（WeakMap）缓存；
  签名覆盖 total / spdRate / spd / failed / endedAtSeq / plan / buckets 四项 / ctx 两项 / model+provider /
  goal.objective+phase / todos.done+total。最多 400 条，超了清空。
- 临时插桩实测（30s，已撤）：tokenTip 调用 **2480 次**，命中 **1980 次（80%）**，t 身份 2 个。
- 护栏：	est/perf-r213.mjs 加 ⑧（同内容新对象 → 同一结果；total/todos/buckets/ctx/spdRate 任一变了必须重算）→ 该文件 **14 条**。

### 结果

| 尺 | 改前 | 改后 |
|---|---:|---:|
| harness activity TaskDuration | 0.781s | **0.714s**（−8.6%） |
| harness activity ScriptDuration | 0.743s | **0.671s** |
| live 60s `tokenTip` 自耗时 | **1139.6ms（top 4）** | **不在 top 30**（<~6ms）→ 该函数 ≥50× |
| live 60s TaskDuration | 38.124s（12:09 那次） | 16.972s（12:31 那次）⚠️ 不可比 |

⚠️ live 两次采样流式强度不同（我这两段思考/工具调用的密度不一样），**不能拿 38.1→17.0 当 2.2×**。
严格对照只看 harness 那行（同一份夹具、同一个脚本、只改 tokenTip）。

## 为什么整体 50× 做不到（Amdahl）

同一个 12:09 的 live 剖面里，**看板能影响到的 JS 自耗时加起来 ~1.3–1.5s**（tokenTip 1.14 + Row .145 +
其它零碎），占 63.8s 的 ~2%。就算全砍成 0，TaskDuration 也只是 38.1→36.8s。剩下的大头在同一剖面里：

| 大头 | 自耗时 / 60s | 归属 |
|---|---:|---|
| `magpie-monitor` 的 `useAnchorRect.measure`（getBoundingClientRect） | **3221ms（useEffect mount 首次）+ 1538ms（定时/root）≈ 4.7s** | magpie 插件（不是 pitwall） |
| 聊天区 `scrollMetrics` | 987ms | DSH 聊天 |
| RecalcStyleDuration | 11.7s / 2393 次 | 流式 DOM 更新的样式重算 |
| `(program)` | 24.3s | 原生：样式/布局/绘制/合成 |

- magpie 的 `measure` 栈：`getBoundingClientRect ← measure @ client.js:1856 ← commitHookEffectListMount`
  和 `← (root)`（它 `useAnchorRect` 里 `setInterval(measure, 500)` 的定时器）。**这一项约 4.7s，比整个
  看板的 1.4s 还大 3 倍**。它是另一个项目（`default-workspace\dsh-magpie-monitor`），本轮没动。

## 结论

- 50×（整体再快 50 倍）**做不到**：看板已只剩 ~2% 的份额，Amdahl 上说不过去。
- 能榨的最后一处（tokenTip）已榨：该函数 ≥50×；整机在受控基准上 1.09×。
- 要继续压：先动 magpie-monitor 的 `useAnchorRect`（500ms 轮询 getBoundingClientRect / mount 首次量），
  再是 DSH 聊天流式渲染 + 样式重算（本体，不在插件范围）。

### 全量\n\n全量 **110 组 / 1706 条**全过（ship exit 0）；build **2026-12-18.04**。\n\n## 未验证 / 缺口

- live 数值随流式强度大幅波动（同一天 25.1 / 38.1 / 41.1 / 17.0s 都有），没有稳定 A/B 的 live 对照。
- magpie 的 4.7s 是剖面归因，**没改、没复测**；它是不是"卡"的主因还需要停用 magpie 做对照。
- tokenTip 缓存的 80% 命中来自 30s 插桩一次；换会话/换语言时的失效逻辑只经过代码检查 + 全量测试。
