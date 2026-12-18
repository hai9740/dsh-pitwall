# R216 — 整页样式重算降本：摘掉误注入的预览页 CSS，idle 类不再挂 `<html>`（第 216 轮，先生）

来源：先生 16:11「根据 session-61e891ca-41f9-48e1-8f00-604b894c5747 的结论继续帮我优化到不卡」。
R213（place 依赖数组 / 相等函数）、R214（tokenTip 缓存）、R215（窄版宽度）之后，本轮重新 live 采样，找剩下的大头。

## 一、重新量：JS 已经不是主因

60s CDP CPU Profiler（61890 端口，另开 Playwright 页打开本会话）：

| 指标 | 值 |
|---|---|
| TaskDuration | 41.267s / 67s（≈61.6%） |
| ScriptDuration | 5.224s |
| RecalcStyleDuration | 8.345s / 1660 次 |
| LayoutDuration | 0.676s / 160 次 |
| 自身耗时第一 | `(program)` 33.56s（50%） |
| 其次 | idle 26.99s（40%）、GC 0.474s、scrollMetrics 0.325s |
| 本插件函数 | Board 44ms self / 85ms inclusive（**60 秒总共**）；CPU 剖面里找不到 `pitwall` 的脚本帧 |

R213/R214 之后看板自己的 JS 已经只剩 ~85ms/60s，**大头在原生（program）+ RecalcStyle 8.3s**。

## 二、原生成本拆到谁头上

CDP Trace（15s，devtools.timeline + invalidationTracking）：

- `UpdateLayoutTree` 共 117 次 4.196s，其中 **4 次整页重算**（elementCount 7539~7540）就占 3.72s：
  521ms / 1571ms / 752ms / 878ms。
- 这 4 次前面都是 React 的 `performWorkUntilDeadline` → `commitDeletionEffectsOnFiber`（聊天删/换 flowItem），
  invalidation 理由 `Affected by :has()`、子节点失效 → Chrome 把整个文档的 `:has()` 锚点都判脏 → **全量 UpdateLayoutTree**。
- 小重算 113 次共 474ms，主要是 CSS 动画：`Animation` 失效最多的是 DSH 的 spinner/shimmer/bead，以及本插件两个无限动画
  （`dsh-pitwall-breathe` 的 `B`、`dsh-pitwall-railbadge` 的 `I`，12s 各 642 次）。

结论：整页重算由 DSH 聊天自己的 `:has()` 失效触发，改不掉触发源；**能改的是每次整页重算有多贵**。

## 三、本插件在整页重算里占了多少

页面里直接量：288 个样式表、10866 条规则（其中 **dsh-pitwall 1048 条，单表最大**）、
10929 个元素（本插件 `[class*="dsh-pitwall-"]` 2475 个；满宽面板 `.dsh-pitwall-node` 子树 2816 个、252 行 × 8~9 个 span）。

| 实验（页面内，5 次中位数） | 时间 |
|---|---|
| `html` 上加/摘 `dsh-pitwall-idle` 类（现行为：静置 60s + 鼠标一动各一次） | **517ms**（442~670） |
| 同上，先禁用 dsh-pitwall 样式表 | 207ms（194~213） |
| 给深层元素加一个新 class（没有规则匹配） | 0ms |
| 强制 `html.__bench *{--x:1}` 全量重算：本表开 / 关 | 676~830ms / 399~835ms（噪声大，只作参考） |

两处实打实的浪费：

1. **预览页 CSS 被一起注进了运行时样式表**。`client.js` 第 901~1005 行是独立「皮肤预览页」的样式
   （`.wrap/.hero/.grid/.swatch/.skintabs/.skintest.../.footnote`，106 条），里面还有裸的
   `html,body{...font:13px/1.62...}`、`body{overflow-x:hidden;background:...}`、`h2{...}`、`*{box-sizing:border-box}`。
   宿主应用页面被一起染了：body/html 被改成 13px 字体、页面里的 `<h2>` 会被套上 `letter-spacing:.16em` 等。
2. **静置类挂在 `<html>` 上**：`html.dsh-pitwall-idle [class*="dsh-pitwall-"] ...` 这类后代选择器 →
   加/摘这个类就触发**整页** 7500 元素重算（实测 517ms，其中本插件样式表贡献 ~310ms）。
   静置 60s 加一次、之后鼠标一动摘一次，每次都是一下卡顿。

## 四、改了什么（client.js）

1. 删掉 901~1005 行的预览页 CSS 整块（106 条规则，含全部全局元素选择器）；
   `*{box-sizing:border-box}` 改成
   `.dsh-pitwall-node, .dsh-pitwall-node *, .dsh-pitwall-menu, .dsh-pitwall-menu *{box-sizing:border-box}`，
   只作用本插件节点/菜单。运行时样式表 **1048 → 943 条**。
2. idle 规则改成 `.${PREFIX}-node.dsh-pitwall-idle, ... *`；JS 的 `setIdle` 改为遍历
   `document.querySelectorAll('.' + PREFIX + '-node')` 加/摘类（原来 `document.documentElement.classList`）。
   静置/唤醒只让本插件子树（~2800 元素）重算样式，不再整页。
   拦路的 `-railexpand` 唤醒分支同步改成检查节点上的 idle 类（原来查 `documentElement`）。

行为不变：静置 60s（测试值 `window.__PITWALL_IDLE_MS`）暂停本插件全部动画，任意输入立刻恢复。

## 五、验证

- 新增 `test/perf-r216.mjs` **15 条**（PORT 9161）：源码形状 7 条（预览页 CSS 已删、无裸 `html,body`/`h2`/`*`、box-sizing 作用域、idle 作用域、源码不给 html 挂 idle）
  + 运行时 8 条：规则数 1048→**943**；往页面里造一个 `<h2>`，`letter-spacing` 回到 `normal`；
  body/html 字号回到默认 **16px**（不再是预览页的 13px）；本插件节点仍 `border-box`；
  静置后 idle 类在全部 `.dsh-pitwall-node` 上且 `<html>` 没有（总动画 11 个全部 paused）；鼠标一动摘掉、恢复 running。
- `test/idle-pause-r199.mjs` 快照改成查 `.dsh-pitwall-node` 上的 idle 类，并加一条「`<html>` 不带 idle」——7 条全过（原 6 + 新 1）。
- 关联组：perf-r213 14 ✓、perf-default-r203 4 ✓、compact-width-r215 8 ✓、review-fixes 42 ✓。

## 六、还没改的（诚实说明）

- **触发整页重算的是 DSH 本体的 `:has()` + React 节点删除**（聊天更新时每 1~3s 一次），插件改不了触发源。
  本轮只把「每次重算」里本插件的份额降下来（规则 1048→943、idle 不再整页）。
- 满宽列表仍是 252 行全量渲染（第 209 轮口径：满宽列全部）；本轮没做虚拟滚动（改动面大，留待下轮）。
- 本插件两个无限动画（rail 的 breathe / 未读 pulse）每帧会产生 Animation 失效（小重算 ~1ms/次）；
  要彻底停只有 `fx=off`（第 203 轮口径允许的选项里已有）。
- 被测的 61890 端口页面是 Playwright 另开的同源页（不是先生桌面窗口），时间受同期其他会话流式更新影响，数字取的是多次中位数/单次剖面，不是承诺值。

## 七、回退

`git revert` 本轮提交即可（只动 client.js 的 CSS 段 / idle 逻辑 + 测试 + 文档）；无数据迁移、无宿主改动。
