# R220 — 有活跃会话时不做静置休眠（第 220 轮，先生）

来源：先生 02:17「排查会话看板有时候会所有的动画静止的 bug」。

## 排查：不是新 bug，是 R199 的静置休眠在按设计工作

live 复现（50596 端口，Playwright 同源页，`__PITWALL_IDLE_MS` 用生产 60000）：

| 时刻 | idle 节点 | 全页动画 |
|---|---:|---|
| 刚打开 | 0 | 26 个，running 24 |
| **62 秒没动之后** | **2 / 2** | 28 个：**paused 4**、running 22 |
| 鼠标一动 | 0 | 31 个，running 31 |
| 再等 61 秒 | 2 / 2 | paused 4、running 22 |

给节点手动加 `dsh-pitwall-idle` 看细节：**本插件 4 个动画 100% 被 paused**
（`dsh-pitwall-breathe` 1 + `dsh-pitwall-raildot-pulse` 3），DSH 自己的 22 个动画照跑（我们只管自己的）。
→ 「所有动画静止」就是 **R199 的静置休眠**：连续 60 秒没有 `pointermove/pointerdown/keydown/wheel/input`
就给 `.dsh-pitwall-node` 挂 `dsh-pitwall-idle` → `animation-play-state:paused`；任一输入会立刻摘类恢复
（上面第 3 行已验证：鼠标一动 31 个 running）。它不改 `data-fx`、不动静止画面。

## 真正的毛病：有「在跑」的会话也睡

R199 的判据只有「有没有输入」，没看「有没有活跃会话」。**正在跑的会话 60 秒没人动也会一起睡**——
这时候动画就是「它还在动」的信儿（breathe 在跑条 / raildot pulse），画面一停就像卡死。这就是「有时候」。

## 修（client.js）

- 加：`const activeNow = (chipCounts.run || 0) + (chipCounts.wait || 0) + (chipCounts.fail || 0) > 0`
  （chipCounts 是 allRows.tally，全局未过滤的 run/wait/fail 计数）。
- 到点先看 activeNow：

```
const sleep = () => { if (activeNow) { timer = window.setTimeout(sleep, idleMs); return }
  setIdle(true) }
const arm = () => { setIdle(false); window.clearTimeout(timer); timer = window.setTimeout(sleep, idleMs) }
```

  有活跃 → 这轮不睡，再等一个 idleMs 再看。
- idle effect 的依赖从 `[]` → `[activeNow]`：活跃一出现立刻重跑（cleanup setIdle(false) → arm 重新计时）→ 立刻醒；
  活跃结束 → 照常 600ms（生产 60s）后休眠。

## 验证

新增 `test/idle-active-r220.mjs` 11 条（PORT 9169）：

- 源码形状 3 条：activeNow 的算法 / effect 依赖 `[activeNow]` / sleep 看 activeNow。
- 运行时：a0 在跑 → 过 600ms 也不休眠（idleNodes 0，17 个 running）；
  活跃结束 → 600ms 后正常休眠（paused=9=total）；休眠中来在跑 → 200ms 内立刻醒；
  活跃再结束 → 再休眠；鼠标一动仍立刻唤醒。
- `idle-pause-r199` 原 7 条继续全过（它的夹具本来全是 idle）。

## 边界

- `wait` / `fail` 也算活跃（有等我/失败的不睡）。
- 无活跃（全部 idle）时 60 秒静置休眠照旧（R199 的省电收益在）。
- 若想彻底不要静置休眠，可再说（现在没有单独开关；`fx=off` 是关全部动画，不是这个）。
