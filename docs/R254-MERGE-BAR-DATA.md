# R254 — 底栏与在跑指标合并成一行 + 数据准确性

先生原话（2026-12-26）：「最下面两栏合并一下成一个栏，并修复数据准确性」「我说的是插件，底栏和状态栏不需要用两行，一行就够了」。

## 一、两行变一行

R253 的窄版在跑指标带（20px，占独立一行，插在列表与 24px 底栏之间）并入底栏：

- `.dsh-pitwall-runbar` 从 `div` 改为 `span`，直接作为 `.dsh-pitwall-foot` 的第一个子节点；
  与范围钮 / 状态计数同一行（底栏仍 24px，不新增行高与 CSS 规则）。
- 有在跑行时：`[runBar, 范围钮, 状态计数...]`；无在跑行时：`[范围钮, 状态计数...]`（与 R241 一致）。
  有在跑时范围钮仍在（`全 / 本`），只是让位到指标后面。
- 指标自己的边框/底色/20px 高度去掉，融入底栏 24px 一行，文字 8/9px 不变。
- 卡片在有在跑行时比无在跑行时只多出 20px（少掉的是原本加在前面多出的 20px 独立指标带；
  实测卡片高 171.3 vs 133.5 —— 一行底栏代替两行）。
- 留下 `data-r253-runbar` / `data-r253-k` 属性名不动（测试与样式引用），类名 `.dsh-pitwall-runbar` 仍在。

### 同步修改的测试口径

| 测试 | 改动 |
|---|---|
| `run-metrics-r253.mjs` | 断言从「独立 20px 带在底栏上方」改为「指标在 `.dsh-pitwall-foot` 内、与底栏同一行、底栏仍 24px」；无在跑时底栏回到范围钮 |
| `compact-autoheight-r229.mjs` / `compact-focus-r230.mjs` | `tail = runbar \|\| foot` 改为 `tail = foot`（不再有独立带） |
| `no-head-r240.mjs` | 省高口径不再把 `runbarH` 加回（原 20px 独立带消失），省 52px 仍成立；范围钮在指标后面仍可点 |

## 二、数据准确性（实测根因）

真实会话 projection（`~/.dsh/storages/session_projcache/sessions/*.json`）里的证据：

1. **速度虚高**：R253 的 `spdRate` = 两次 `/state` 的 `total` 差 ÷ 间隔。
   `total` 是 `tokenUsage.totals` 四个桶之和，**含 cacheReadTokens**（当前会话 total≈1.35 亿，其中 cacheRead≈1.33 亿）。
   缓存读暴涨时 total 差被放大成上万 tok/s（先生截图里 11701 tok/s），不是真实解码速度。
   真实可用的：`sessionStats.decodeTokens`（与 outputTokens 一致，实测 25/25 个会话相等）与
   `sessionStats.decodeMs` → 真实 decode 速度 ≈ 250–270 tok/s。
2. **首字永远 —**：`sessionStats.openStep.firstTokenTime` 在 DSH 0.4 实测恒为 `null`
   （5 个活跃会话投影全是 null；宿主 `entryOf` 把它当 0），所以 `firstTokenAt` 永远走不到。
   可用的回退：`sessionStats.ttftMs / ttftSteps`（历史已完成步骤的平均首字耗时，实测 ~10s）。

### 改动

- **宿主 `index.js` `entryOf`**：新增转发 `decode: { tokens: decodeTokens, ms: decodeMs }`（两值 >0 才写）
  与 `ttft: { ms: ttftMs, steps: ttftSteps }`（两值 >0 才写）。
- **客户端 `readStatePayload`**：
  - 新增 `decodeObjOf(raw.decode)` / `decodeRateOf(raw.decode)`；有 decode 数据时
    `spdRate = round(decodeTokens / (decodeMs/1000))`、`spd = runSpeedLevel(decodeRate)`；
    无 decode（旧宿主 / 缺字段）时回退旧的 `speedRateOf` 总量差 EMA（不回归）。
  - entry 新增 `decode`、`decodeRate`、`ttft` 字段；`sameStateMap` 增加了它们的比较
    （只改 decode/ttft 也算变了 → React 不会 bail out 停旧值）。
- **客户端 `runBarNode`**：首字仍优先用 `step.firstTokenAt - step.startedAt`；为 0 时回退
  `ttft.ms / ttft.steps` 四舍五入，显示 `≈8.4s`，title/aria 用「平均首字（历史步骤均值）」；
  工具提示 `firstTokenAvgTip`（中英）。
- 总 token 口径不变：仍是会话累计 total（含 cacheRead），`formatTokens` 显示 `M`。
- 未新增 CSS 规则；未加网络请求；未改布局高度目标（底栏 24px）。

### 验证

- 新测试 `test/run-data-accuracy-r254.mjs`（15 条，独占端口 9477）：
  - 宿主 entryOf 转发 decode/ttft（不造 0、脏值不炸）
  - decode 速度 = 268 tok/s；total 暴涨 900k 时速度不被带飞；decode 增长速度跟随
  - 无 decode 回退总量差 100 tok/s（不回归）
  - 指纹认 decode/ttft
  - 浏览器渲染：指标在底栏内一行（inFoot），速度 268 tok/s（不是 total 差虚高），
    首字 ≈8.4s + aria「平均首字」，总量 134.7M 正确
- 受影响测试：run-speed、run-metrics-r253、statemap-fields、host、smoke、meta、
  compact-autoheight-r229、compact-focus-r230、no-head-r240 全部通过；
  port-map / doc-health / after-restart-selfcheck 通过。
- `test/last-run.json` 更新：147 组 2349 条（R254 新增 15）。

### 边界与已知

- decode 是宿主 `sessionStats` 的累计均值（decoded tokens ÷ decode ms，含历史所有已完成步骤），
  是「平均解码速度」而非瞬时；它不含首字等待（TTFT），与先生说的「首字速度」是两个数。
- 首字回退是历史均值（≈ 标记），不是当前步；DSH 哪天把 `firstTokenTime` 回写就会自动优先走精确值。
- 极慢的 decode（<0.5 tok/s）四舍五入为 0 → 显示 —（不写假 0 的既有约定）。
- `spd` 档位只在有 decode 数据时用 decode 速度；动画档位与文字数字同源（无回归）。
