# R264 — 在跑但尚无 token/首字时显示「等待首字…」

先生截图反馈：「好像有bug」：窄版底栏是绿色在跑点，但速度 `—`、首字 `—`、总 token `0`，像坏了。

## 一、核实（不是取数错误）

截图对应的是刚起步的在跑会话 `Super-agent Lead 提示词 v3.1`。本机 projection 实测：

- 截图时：`total=0`、`outputTokens=0`、`decodeTokens=0`、`ttftMs=0`、`openStep=true`
- 约 11 秒后同一条会话：`total=78,766`、`outputTokens=689`、`ttftMs=5,781 / 2 步 ≈ 2.9s`

所以 `— — 0` 是“尚无数据”的旧占位，不是指标组件没渲染，也不是算错；但新会话首字前看起来确实像故障。

## 二、修法（只改客户端）

`client.js` `runBarNode`：

- 新增 `waiting = total === 0 && speed === null && ttft <= 0 && avgTtft <= 0`；
- 满足时：绿色运行点保留；**有子智能体仍显示子数**；不再渲染速度/首字/总 token 三枚空指标，改为一段 `等待首字…`（`data-run-wait="1"`）；
- aria/title 也改为「当前在跑会话指标 <标题> · [子智能体 N（M 在跑）] · 等待首字…」，不再念「速度 — · 总 token 0」；
- 数据一出现（`total > 0` 或 decode/ttft 任一有值）立即恢复四枚指标，`data-run-wait` 消失；
- 只有 total、还没有 decode/ttft 时**不误判等待**，仍显示总 token 与速度/首字占位（速度可走旧总量差回退）；
- 字典新增 `runWaiting`：中文 `等待首字…`，英文 `Waiting for first token…`；
- 不新增 CSS 规则（949<950）、不新增请求、底栏仍 24px 一行；R255 的图标/字号/图例/分页/火花逻辑不动。

## 三、测试

新增 `test/run-waiting-r264.mjs`（独占端口 **9507**，5 条）：

1. 在跑但 total=0、无 decode/ttft：显示「等待首字…」、无 `— — 0`、子智能体 1 仍显示、底栏 24px、0 溢出；
2. 等待态 aria 明确说明当前会话、子智能体 1（1 在跑）、等待首字…，不再念速度 —/总 token 0；
3. 数据到达（total 5000、decode 1000/4s=250 tok/s、ttft 8000ms/2=4.0s）：等待态消失，恢复子1 / 250 tok/s / ≈4.0s / 5k；
4. 只有 total=6000、无 decode/ttft：不误判等待，仍显示总 6k、首字 —（速度走总量差回退）；
5. 0 pageerror / 0 未捕获 console.error。

同步旧测试：

- `foot-display-r255.mjs` missing 场景：由 `——0` 改为「等待首字…」，0 枚空指标图标、0 溢出；
- `foot-actions-r259.mjs` R2 零值场景：改为等待文案；
- `run-metrics-r253.mjs` 缺数据场景：改为等待文案；
- `foot-legend-r260.mjs` 的 R2 图例仍保留速度/首字/总三项占位（图例逻辑不动）。

截图：`%TEMP%\r264-shots\01-waiting.png`（等待首字…）、`02-data.png`（数据到达后）。

## 四、边界

- 只影响「在跑且所有指标均无数据」的可见态；有数据时与 R253–R263 完全一致；
- 不改宿主 `index.js`、不改 `/state` 口径、不新增请求、不新增 CSS；
- 等待文案只在 compact 底栏 runbar 内；满宽/rail/待机不受影响。
