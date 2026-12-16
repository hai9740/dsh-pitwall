# R199 — 静置休眠（第 199 轮，先生）

来源：先生转来「插件管理对话」的差评——「6.0MB，34 rAF、22 个 setInterval、22 个观察器、
1169 个 CSS 动画，immediately:true 开机即挂，动画声明量全场第一」。R198 已把对话列表对标的三项
（多词搜索 / 命中高亮 / PageUp·PageDown）补上；本轮处理它剩下的硬伤：**开机之后一直动**。

## 做了什么

看板全屏动画在静置时也永远转着（弱机 TaskDuration 实测 3.5–5.3 s/10 s）。本轮加**静置休眠**：

- `client.js` 的 Board 挂载 effect 里注册 `pointermove / pointerdown / keydown / wheel / input`
  的捕获监听（`window`，passive 不阻塞）和一个 60 秒定时器。
- 连续 60 秒没有输入，给 `<html>` 挂 `dsh-pitwall-idle` 类；CSS 只对本插件节点
  （`.dsh-pitwall-idle .dsh-pitwall-node ...`）设 `animation-play-state:paused!important`，
  并对同一范围设 `transition:none!important`（CSS transition 也进 `document.getAnimations()`）。
- 任一输入立刻摘类，动画从暂停点接着走；`visibilitychange` 到 `document.hidden` 也立即休眠。
- 不需要重渲染，不改 `data-fx` 设置，不动任何静止画面。
- 测试用 `window.__PITWALL_IDLE_MS` 可把 60 秒改短（生产为 60000）。

## 实测（同机、同 payload，TaskDuration CDP，10 秒窗口）

| 状态 | TaskDuration /10s | 说明 |
|---|---:|---|
| full 默认、无休眠（改前） | 3.5–5.3 s | 多次复测波动大 |
| 60 秒静置后（改后，新效果） | **62 ms** | idle 类生效，28/28 动画 paused |
| 参照：lite 档 | 435–442 ms | 手动切档才有效 |
| 参照：off 档 | 122 ms | 手动切档 |

静置时较改前中位 3.5 s 约 **56 倍**（2.8–5.3 s 区间为 45–85 倍）——**不是 100 倍，不夸**。
用户一动动画就恢复，活跃时没动任何画面，所以只省「挂着不用」的常驻消耗。

## 验证

`node test/idle-pause-r199.mjs`：6 项全过（未到时间不挂类、到时全 paused、鼠标/键盘唤醒、
再次静置）。已挂 `tools/test-all.mjs` 的 SLOW 清单与 `tools/gen-test-table.mjs` 的 PURPOSE。
