# R242 — 窄版待机态性能优化

## 一、先生需求

先生：「优化窄版待机时的性能」。本机是信创弱机（海光 C86-3G 8 核 + 芯动 4GB 显卡，GPU/CPU 余量极小），待机胶囊常驻屏幕，须把待机时的常驻开销降到最低，同时**不损失「有事自动展开」「点击展开」「右键四角/菜单」「阅读基线防闪烁」任何功能，视觉质感几乎不变**。

## 二、待机开销的代码依据（基线 master `176e01a`）

| # | 位置 | 基线写法 | 待机时的浪费 |
|---|---|---|---|
| 1 | `client.js:253` | `.dsh-pitwall-standby` 带 `backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px)` 与 `0 4px 14px` 模糊外影 | 常驻 GPU 合成模糊，弱机每帧负担 |
| 1b | `client.js:254` | `.standby-dot` 带 `box-shadow:0 0 0 3px var(--pw-tint-soft),0 0 8px var(--pw-tint-line)` | 8px 模糊光晕常驻重绘 |
| 2 | `client.js:4001` | `window.setInterval(() => setTick((n) => n + 1), 30000)` 无条件起拍 | 待机态无 B 层 1h 动态需超时剔除，30s 强制 Board 重渲染纯属空转 |
| 3 | `client.js:1755` / `3042` / `3789` | `TOKEN_REFRESH_IDLE_MS = 20000`，轮询仅按活跃度/失焦分档 | 20s 轮询几乎每次穿透宿主 `CACHE_TTL_MS=21000`，触发 12 投影折叠 + 日志尾扫描 + git 只读（宿主扫描才是重头） |
| 4 | `client.js:4841-4869` | 各输入事件 `arm()` → `setIdle(false)` → `document.querySelectorAll('.dsh-pitwall-node')` + `classList.remove`，60s 后再查一遍 | 待机胶囊本无动画可暂停，这组 DOM 查询与 classList 写入是空转 |
| 5 | `place()` / `applyWidth` | 已有「值没变不写 DOM」守卫、`ResizeObserver` 尺寸稳定后不触发 | 非常驻热点，未改动 |

宿主常量（`index.js:173/272/275`）：`CACHE_TTL_MS=21000`、`LOG_SCAN_MIN_MS=30000`、`GIT_TTL_MS=60000`，本轮**不改宿主**。

## 三、优化落点

1. **去 GPU 合成模糊（0 新增 CSS 规则）**：改 `client.js:253-255` 现有规则体——去掉 `backdrop-filter` / `-webkit-backdrop-filter`；胶囊外影 `0 4px 14px` → `0 2px 0`（零模糊）、Hover 外影 `0 6px 18px` → `0 3px 0`；沿用 `color-mix(in srgb, var(--dsw-alias-card-fill,#fff) 76%, transparent)` + `1px solid var(--pw-tint-line)` 保住「柔光细描边」；`.standby-dot` 去掉 `0 0 8px` 模糊光晕，留 `0 0 0 3px var(--pw-tint-soft)` 静态环与品牌色点。规则数仍 `949 < 950`。
2. **待机停 30s 时间滴答**：`client.js:3998` tick effect 依赖 `[standby]`，`start()` 在 `standbyRef.current === true` 时不起拍；`visibilitychange` 监听照常保留；`standby` 由 true→false 时补一次 `setTick` 并重启 30s 定时器。非待机态行为一字不变。
3. **轮询对齐宿主扫描 + 快速唤醒**：新增 `TOKEN_REFRESH_STANDBY_MS = 40000`（> 宿主 21s 缓存、贴合 30s 日志扫描下限、与 60s git 缓存交替命中）；`nextPollMs()` 优先级 `blurredRef ? 60000 : standbyRef ? 40000 : pollMsRef`；`load()` 轮询 effect 依赖 `[expanded, standby]`，一有活跃/未读行导致 `standby` 变 false，立即重跑 effect → 当次 `load()` + `setTimeout(tick, 8000)` 高频起拍；`visibilitychange` 回前台与手动刷新仍立即 `load()`。
4. **待机跳过 idle-pause DOM 遍历**：`client.js:4841` effect 在 `standby === true` 时直接 `return undefined`，依赖 `[activeNow, standby]`；退出待机重挂，R199/R220 休眠唤醒逻辑不变。
5. **未动**：CompactRow、窄版无表头、细底栏、四角停靠、R233 readingReady、R234 标未读、R235 工作区口径、满宽 Row/表头/底栏、`index.js` 宿主路由与 TTL 常量。

## 四、优化前后实测对比（同一脚本、同一 31s 窗口、真实 hook 计数）

测量方法：`test/standby-perf-r242.mjs` 在 `client.js` 注入前 hook `window.setInterval` / `window.setTimeout` / `window.fetch` / `Document.prototype.querySelectorAll` / `DOMTokenList.add/remove`；基线副本来自 `git show 176e01a:client.js`（放 `%TEMP%` 并用 `PITWALL_CLIENT` 指定，用完删除），与优化版各跑 `R242_MEASURE=1`，同一端口 9357。

| 指标 | 优化前（基线 `176e01a`） | 优化后（R242） | 变化 |
|---|---|---|---|
| 胶囊 `backdropFilter` | `blur(8px)` | `none` | 去常驻 GPU 合成模糊 |
| 胶囊 `box-shadow` 模糊半径 | `14px` | `0px`（`0 2px 0` 零模糊） | 零模糊静态柔光 |
| 柔光点 `box-shadow` 模糊半径 | `8px` | `0px`（`0 0 0 3px` 静态环） | 零模糊静态环 |
| 待机 31s `setTick` 触发次数 | **1** | **0** | −1 次强制 Board 重渲染 |
| 待机 31s `/state` 请求次数 | **2**（20s 间隔） | **1**（40s 间隔） | −50% 宿主扫描触发 |
| 待机 31s idle-pause `.dsh-pitwall-node` 查询次数 | **1**（`idleWrites=2`） | **0**（`idleWrites=0`） | −100% 空转 DOM 遍历 |
| 待机 CSS 规则数 | 949 | 949 | 0 新增，`<950` |
| 待机 31s pageerror / console error | 0 / 0 | 0 / 0 | 无异常 |
| 快速唤醒延迟（注入 `running=true` → 完整卡片出现、胶囊消失） | — | **43ms**（≤1500ms） | `stateGets +1`、`setTimeout(8000) +1`、`setInterval(30000) +1` |

## 五、视觉保真

待机胶囊保持 104×32 圆角、品牌色 6px 静态柔光点、「空闲」文案、低透明卡片底色 + 细描边与 hover 轻亮。前后对照截图（不入 git）：

- 优化前：`%TEMP%\r242-shots\before.png`
- 优化后：`%TEMP%\r242-shots\after.png`

两图仅外影与点的光晕收敛一档，尺寸、字色、底色、描边与质感一致。

## 六、测试与回归

专项组 `test/standby-perf-r242.mjs`（**独占端口 9357**，`Number(process.env.R242_PORT || 9357)`，20 条断言）已登记到 `tools/test-all.mjs` SLOW 与 `tools/gen-test-table.mjs` PURPOSE。覆盖：0 模糊、零模糊阴影、31s 0 tick、31s ≤1 次 `/state`、31s 0 次 idle DOM 查询、快速唤醒毫秒数/立即 load/8s 轮询/30s tick 恢复、点击展开、Esc 回待机、右键四角菜单与停靠、readingReady 防闪烁、非待机窄版与满宽、CSS 规则 <950、0 pageerror / 0 hooks 报错 / 无无限动画、失焦 60s 长间隔。

关键回归（逐组串行实测，端口冲突时单独重跑确认）：`standby-capsule-r237`（22/22）、`reading-ready-r233`、`idle-pause-r199`、`idle-active-r220`、`perf-r213`、`perf-r216`、`audit`（37/37）、`doc-health`、`port-map`、`meta`、`smoke`。

> 注：`idle-active-r220.mjs` 的源码形状守卫同步从 `}, [activeNow])` 更新为 `}, [activeNow, standby])`，以允许本轮新增的 standby 依赖；其余业务断言未动。
