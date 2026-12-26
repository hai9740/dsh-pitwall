# R257 — 默认动效档（lite）下在跑的点不动：把主环 + 中心核还给 lite

先生原话（2026-12-26，R255 修复上线后）：

> 「那为什么动画还是不会动呢？」

## 一、真因：默认档就是 lite，而 lite 把在跑点也关了

`readFx()`（client.js）：

```js
function readFx() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'off'
  const raw = localStorage.getItem('dsh-pitwall:fx')
  if (raw === 'off' || raw === 'lite' || raw === 'full') return raw
  return 'lite'          // R203 起：没存过档 = lite
}
```

R203 为了弱机性能把默认档从 `full` 改成 `lite`，并在 lite 里加了两条规则：

```css
.node[data-fx="lite"] .dot::before{animation:none!important}        /* 主环（转圈） */
.node[data-fx="lite"] .dot[data-run="1"] > i{animation:none!important} /* 中心核 */
```

再叠上 lite 早已停掉的轨道弧 `::after`、冲击波 `> i::before`、仪表环 `> i::after`、行横扫 `row::before`
（`.node[data-fx="lite"] .dot[data-run="1"]::after, … > i::before, … > i::after, … .row::before{animation:none!important;opacity:0!important}`），
结果是：**默认设置下，在跑的点六层一层都不动**。

这与 R255 修的「耗时误判卡住 → `data-stall` 停六层」是**两个独立问题**：
- R255 管的是「跑久了被判卡住」——只在 old `activityOf` 的 90s/240s 逻辑下出现；
- R257 管的是「根本不动」——任何时刻、任何在跑行，只要动效档是默认的 lite 就发生。
- 之前的 `anim-alive-r255` / `run-loader` 测试都在 **fx=full** 下跑，所以没抓到默认档这个洞；
  `perf-default-r203` 甚至把「lite 不挂 dotcore」写成了预期——测试锁住了错误行为。

## 二、修复

1. 删掉上面两条 lite 停止规则（`.dot::before` 主环、`.dot[data-run="1"] > i` 中心核），
   lite 恢复为 DETAIL 原本写的语义「**在跑状态点只留主环 + 中心核**」。
2. 保留：
   - `.node[data-fx="lite"] .dot{animation:none!important}`（等我/失败的呼吸仍停，省电）；
   - lite 下 `::after`（轨道弧）、`> i::before`（冲击波）、`> i::after`（仪表环）、`row::before`（行横扫）仍全停；
   - `off` 档 / `prefers-reduced-motion: reduce` 仍然 `animation:none` 全部关闭（`readFx` 逻辑未动）；
   - `full` 档六层不变（R255 的动画存活不回退）。
3. CSS 规则数 949 → **947**（仍 < 950）。

## 三、验证（全部无窗口单组跑，Chrome headless）

`test/lite-spin-r257.mjs`（独立端口 9498，`@browser-group`，**不写 fx 存储**，走真实默认路径）：

| # | 断言 | 实测 |
|---|---|---|
| 1 | 不存 fx → 默认档 `lite`，在跑行 `phase=run`、无 `data-stall` | ✓ `fx=lite phase=run stall=null` |
| 2 | lite 在跑点主环 `::before` + 中心核 `>i` 动画在（`dsh-pitwall-spin` / `dsh-pitwall-dotcore`，时长 0.78s / 1.15s） | ✓ |
| 3 | lite 其余四层仍停：轨道弧 / 冲击波 / 仪表环 / 行横扫 `animationName=none` | ✓ |
| 4 | 主环 Web Animations `currentTime` 真推进（200ms 一档，实测一档 +216.8ms） | ✓ `[1999.9, 2216.7]` |
| 5 | 中心核也在 running 列表里 | ✓ |
| 6 | CSS 规则数 947 < 950 | ✓ |
| 7 | `off` 档六层全停（不偷动） | ✓ |
| 8 | `full` 档六层仍在（R255 不回退） | ✓ |
| 9 | 全程 0 pageerror / 0 console.error | ✓ |

**9/9 通过**。**反假对照**：`PITWALL_CLIENT` 指向 R255 部署前的备份 client 跑同一组 → 第 1/2/4/5 条红
（`data-stall=1`、`dot=none core=none`、`currentTime` 采样全 null、无 running 动画），证明本组真能抓住"默认档不动"。

同步更新的测试口径（原先锁住了旧行为）：

- `test/run-loader.mjs`：lite 档断言从「动画全停」改为「主环 + 核心仍在转」+「横扫与三圈弧都停了」。实跑通过（lite：`dot=spin, core=dotcore, orbit/shock/dash/sweep=none`）。
- `test/perf-default-r203.mjs`：从「lite 不挂 dotcore」改为「lite 保留 `spin` + `dotcore`，仍不挂 `bio-blink-soft`」；默认档仍为 lite、基础动效仍在、lite 动画数 n=8 ≤ 14。实跑通过。
- `test/meta.mjs` / `hooks-order-r232` / `foot-display-r255` / `anim-alive-r255` / `workspace-env-r235` / `panel-scope-r256` 复跑全绿。

## 四、部署与线上取证

覆盖 `~\.dsh\profiles\desktop\node_modules\dsh-pitwall\client.js`（sha256 前缀 `0A458A528259C917`，与工作区一致）。
宿主的 client-modules HMR watch 自动重建了 bundle：

- 新 rev = `9aab088cc52b`，`GET /plugins/??dsh-pitwall/client.js&rev=9aab088cc52b` → **200 / 587743 字节**；
- 内容含 R256 的 `activePanelId !== undefined` guard、R255 的 `actActive`；
- **不含** lite 的 `dot::before{animation:none}` 与 `dot[data-run="1"] > i{animation:none}` 两条规则。

所以界面里只需在 DSH 窗口按 **Ctrl+R**（或关窗重开）就会加载到新代码；本轮没有改宿主 `index.js`，**不需要重启 DSH**。

## 五、边界

- 默认 lite 下能看到的是**主环旋转 + 中心核脉冲**两层；轨道弧/冲击波/仪表环/行横扫这些更贵的层仍只在「动效：完整」里出现（右键表头 → 动效）。想要全部效果把手动档位切到 `full` 即可（会持久化到 `dsh-pitwall:fx`）。
- 系统开了「减少动态效果」（`prefers-reduced-motion: reduce`）时 `readFx` 仍直接返回 `off`，全部不动——这是有意保留的无障碍行为。
- 60 秒静置休眠（`dsh-pitwall-idle`，R199/R220）逻辑未动：有在跑/等我/失败行时不睡；一旦睡了都是 `animation-play-state:paused`，任意输入/鼠标移动即醒。
- 与 R255 相同：改动在工作树（未 commit），真实界面靠 profile 副本；没有重启/杀死 DSH 进程。
