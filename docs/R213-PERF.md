# R213 — 流式卡顿修因：place() 每帧强排样式 + Board 整快照订阅（第 213 轮，先生）

来源：先生 23:52「💬 为什么dsh还是卡 你看一下这个会话的结论，然后看一下怎么优化，用土豆姐的标准验收」。

## 会话结论（session-61e891ca「💬 为什么dsh还是卡」，22:14 收尾）

- 150 秒 renderer CPU 剖面：TaskDuration **104.9s / 155s (68%)**、RecalcStyle **53.8s / 4,160 次**、
  JS 16.5s；单项最大 `get offsetWidth` **29.0s（18.7%）**，栈是 `get offsetWidth ← place ←
  commitHookEffectListMount (useLayoutEffect)`。
- A/B（停用 dsh-pitwall 再采 60 秒）：TaskDuration 68% → **29.5%**，RecalcStyle 53.8s → **2.1s**，
  JS 16.5s → 3.6s，元素 7,985 → 5,087；`tokenTip`、`offsetWidth` 都不见了。
- 结论（已由剖面证）：**dsh-pitwall 的 Board 每次渲染都跑无依赖数组的 useLayoutEffect → place()
  里先写 style.width 立刻读 offsetWidth → 强制同步整页样式重算；同时它订阅整个 useSessions /
  useSessionStatus 快照 → 流式每帧新快照都整块重渲染。**

## 改了什么（client.js）

1. **place 的 useLayoutEffect 补依赖数组**：
   `[expanded, mode, vw, vh, dock.side, dock.center, dock.top, dragW, sidebarEdge, sizes.rail, sizes.card, placeTick]`
   （effect 闭包里读到的值全列上；尺寸变化走 ResizeObserver→sizes，窗口走 vw/vh，贴边/居中走 dock.*）。
2. **place 里不再读 el.offsetWidth**：普通渲染 `liveW = nw`（宽度就是刚设的 nw）；**拖宽中**实际宽
   不是 nw（onMove 直接写 style.width）→ 用 `resizeWRef`（onMove 记的 lastW）；只有这个分支
   在用户拖宽时才生效。
3. **两个订阅带相等函数**（SnapshotSelectorHook 本来就支持第二参 equal）：
   - `useSessions(s => s, sameBoardList)`：只比 `ids` 顺序 + byId 里 buildRows/phaseOf/titleOf/
     findCurrentId 真正读的字段（`id title cwd updatedAt blank origin running parentId`）；
   - `useSessionStatus(s => s, sameBoardStatus)`：只比 `running / pendingInteraction /
     completionUnread / completionFailed`（pendingInteraction 用 JSON 比较）。
   快照对象换了但内容没变 → 相等函数 true → selector 结果不变 → Board 不重渲染。
4. **对抗审查抓回来的两个回归（已修 + 已焊测试）**：
   - **拖完松手回位**：`endDrag` 算出的 dock 数值可能和拖前一样（居中带内水平拖）→ 依赖数组
     不变、effect 不跑，卡片停在拖放处。修：`placeTick` state 在 `endDrag` 末尾 `+1`，
     并加进 place effect 的依赖 → 强制定位一次。（旧代码靠「每帧都跑 effect」白捡回位）
   - **拖宽中越窗**：拖宽中途若 `sizes.card` 变（快照加行）→ effect 被触发，`liveW = nw` 是旧宽 →
     右贴边算到窗外（实测右缘 1106 > 窗口 1000）。修：`resizeWRef` 记 onMove 的 lastW。
5. **夹具 `boot-flip.js`**：`__useSessions/__useSessionStatus` 原来忽略第二参 equal（优化被桩吞掉就
   测不出来）→ 实现和 `useSyncExternalStoreWithSelector` 一样的 selector 缓存 + 相等判定。
6. **`test/list-manage-r197.mjs`** 一处原地改 `byId['DONE20'].updatedAt` → 改成换新对象
   （真宿主就是 `{...summary, updatedAt}` 换对象；原地改后还传同一对象，equal 判没变 → 不重渲染）。

## 证据（土豆姐：实证 / 对抗 / 真实路径 / 护栏）

### ① 确定性对照基准（harness，20 条同款会话，约 30Hz 喂 3 秒 = 90 次）

| 场景 | offsetWidth 读 | TaskDuration | ScriptDuration | RecalcStyle |
|---|---:|---:|---:|---:|
| 旧 client · 快照换对象但内容相同（equal） | 178 次 | 0.843s | 0.770s | 0.019s / 145 次 |
| 新 client · equal | **0 次** | **0.021s** | 0.009s | 0.001s / 12 次 |
| 旧 client · updatedAt 每 tick 变（activity） | 178 次 | 0.836s | 0.767s | 0.018s / 151 次 |
| 新 client · activity | **0 次** | 0.781s | 0.743s | 0.004s / 12 次 |

（activity 场景仍是真重渲染（DOM 有变更），所以脚本时间降得少；但 offsetWidth 读与强排没了。）
复跑：`BENCH_CLIENT=… / BENCH_MODE=equal|activity node _scratch/bench-r213.mjs`

### ② 新增回归护栏 `test/perf-r213.mjs`（13 条，PORT 9156）

源码形状：place layout effect 有依赖数组（含 placeTick）、place 无 offsetWidth、两个 hook 带相等函数；
运行时：equal 抖动 40 次 → 0 次 offsetWidth 读 + 0 次 DOM 变更；activity 抖动 40 次 → 有重渲染
但 0 次 offsetWidth 读；抖动后行数 20 不变、B1 更新后确实被排到前面；
⑥ 居中带内水平拖 60px 松手（dock 值没变）→ 回到原位 406；⑦ 拖宽中途加 20 行 → 右缘 750 ≤ vw−EDGE。

### ③ 全量测试

`node tools/test-all.mjs` **110 组 / 1705 条**全过（见 test/last-run.json）；ship exit 0。

### ④ 真实路径（live DSH renderer 重采，headless 同源页面 + CDP Profiler）

| 指标 | 修前（会话「为什么dsh还是卡」150s） | 修后（本会话 60s） |
|---|---:|---:|
| TaskDuration | 104.874s / 155s（68%） | **25.102s / 62.1s（40.4%）** |
| ScriptDuration | 16.536s | **1.722s** |
| RecalcStyleDuration / 次数 | 53.8s / 4160 | **8.350s / 3123** |
| LayoutDuration / 次数 | — | 0.305s / 154 |
| 自耗时 top `get offsetWidth` | **29.0s（18.7%，第 1）** | **不在 top 80**（0 条） |
| `tokenTip` / `formatExact` / `Row` | 3.2+1.7 / 1.5 / 0.3+0.3s | 都不在 top 80 |
| 文件自耗时 client.js（pitwall） | 9230ms | **440ms** |

⚠️ 口径：两次不是同一份会话内容（修前 150s 是「为什么dsh还是卡」在 goal 循环里；修后 60s 是本会话恢复后
的做题过程，流式密度不同）——这是「真实路径的旁证」，不是严格 A/B。严格对照看上面 ① 的 harness 基准
（同一份 20 条夹具、同一脚本、只换 client）。修后 `RecalcStyle` 还有 8.35s，来自哪没细分（未验证）。
（这次 live 重采前临时加过 `welcomeNoticeVersion` 压掉「预览版说明」弹窗，测完已按备份还原
`cordis.patch.yml`（SHA256 与备份一致、只读属性也还回去了）。）

### ⑤ 对抗审查（独立 subagent，只读；给出 diff + 可跑命令）

第一任 subagent 中途 SERVER 失败（没结论）；第二任跑了 8 组现有测试 + 两个自写 repro：

- 实锤 1：居中带内水平拖 90px 松手 → 新代码停在拖放处（left 646→556），旧代码回位 646。
  原因是依赖数组让「dock 值没变」的那次渲染不再重跑 place。→ 已修（placeTick），复跑 repro：
  `leftBefore=646 leftAfter=646 shiftedPx=0`。
- 实锤 2：拖宽中途快照加行 → 新代码右缘 1106 > vw 1000；旧代码 990。原因是拖宽中 liveW=nw 是旧宽。
  → 已修（resizeWRef），复跑 repro：`MID drag after snapshot adds rows … rightGap=10`。
- 没发现：sameBoardList / sameBoardStatus 漏比字段（grep 过 Board 里所有 byId/status 读取）；
  status 只用到 pendingInteraction（completionFailed 未用）；非 resizing 路径 offsetWidth 等价。
- 这条两个回归都已写进 `test/perf-r213.mjs` 的 ⑥⑦，复跑全过。

### 未验证 / 缺口

- 没有在「同一会话同一负载」下做严格 A/B（见 ④ 口径）；harness 基准是合成的 30Hz 快照抖动。
- 修后 RecalcStyle 8.35s 的来源未细分（怀疑是 chat 自己的流式渲染，未证实）。
- 真机用户窗口要加载新 client 需关窗重开/重启 DSH（模块缓存）。
