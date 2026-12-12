# 第 180 轮：七家评审 + 兼容/产品 mustFix 修复

发版前评分：视觉 78 / 交互 84 / 无障碍 84 / 性能 84 / 工程 86 / 测试 87 / 文档 82 / 兼容 82 / 产品 84。
没有一家到 90。本轮只修「评审给了具体位置和后果」的项，不重做布局。

## 一、视觉
- 底栏换肤入口**没有 CSS**：`.dsh-pitwall-skin` 在 `client.js:10697` 是个 18×18 的裸 `button`，在皮肤行里会缩成「◐」两个字。补 `.dsh-pitwall-skin` 的盒模型、边框、悬停/聚焦态；`-foot-break` 里保持顺序 5。
- **浅色模式菜单不可读**：旧 `[data-skin]:not([data-skin="none"]) .menu` 规则把背景做成深色渐变，但浅色分支没有对应覆盖。补 `html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme])` 下的菜单背景/文字/按钮颜色。
- **周期标签太薄太小**：`-ptag` 高 14px、字 9.5px、色 `--bio-ink-2`。改高 16px、字 10px、色 `--bio-ink`，并让浅色下用更深的墨。
- **紧凑行标题发灰**：`.row[data-compact="1"] .ttl{opacity:.84}` 对 11px 小字实际对比度不足；调到 `.92`。
- 八套皮肤的浅色适配统一走 `html:not([style*="color-scheme: dark"])`，不再只认 `[data-ds-dark-theme]`——只认后者时，DSH 用 `color-scheme` 声明浅色会被误判成深色。

## 二、交互
- **键盘焦点丢失**：菜单项执行后 `closeMenu()` 默认 `restoreFocus=false`，焦点掉到 body。改成 `restoreFocus !== false`，凡是键盘触发的路径都回原行/原按钮。
- **点外关闭会穿透**：菜单外 `pointerdown` 之前只调 `closeMenu()`，同一次手势的 `click` 还会打到下面的行。现在 `pointerdown` 时 `preventDefault()` + `stopPropagation()`，并挂一次性 capture `click` 吞掉这一下。
- **滚动/改窗口菜单留在原地**：菜单位置是一次性 `getBoundingClientRect` 算的。新增 effect：`window` 的 `scroll`（菜单内部滚动除外）和 `resize` 直接关菜单。
- **子按钮 Enter 会打开父会话**：行 `onKeyDown` 之前不判 `event.target`，焦点在「展开 N 个子会话」按钮上按 Enter 会冒泡到行。开头加 `if (event.target !== event.currentTarget) return`。

## 三、无障碍
- 行从 `role="button"` 改成 `role="listitem"`：行内本来就有真按钮（子会话、停止），按钮套按钮不合法。行仍 `tabIndex=0`、保留 `aria-label` 与回车打开。
- 窄条外层 `role="group"`（原来也是 `button`，里面还套 `button`）；主数字 `.railstat` 是唯一展开按钮，`tabIndex=0` + `aria-expanded` + 名字「展开 · 点数字展开面板」。
- 窄条主数字补 `Enter/Space` 展开；收起面板后 30ms 焦点回主数字，不丢到 body。
- 周期菜单项 `role="menuitemradio"` + `aria-checked`（六个周期都有值）。
- 小触点统一加 `::before{inset:-9px}` 的透明命中区（18×18 → 36×36），视觉尺寸不变。
- 组标题/选中筛选/失败副标题在浅色下补对比度：8.64 / 5.27~6.77 / 深红。

## 四、性能
- `streamWhole` 原来是「读到 EOF 再统一 decode」，单个 194MB 日志实测 10.4 秒常驻内存 194MB。加 `STREAM_BUDGET_MS = 1500`：超时后只 decode 尾部 `tailText`，返回 `scope:'tail'`，不再全量。
- `scanLogs` 原来每次轮询扫 805 个日志的 stat（269~467ms），且不区分当前会话。改为只扫 `sessions` 里存在的会话，其它沿用 memo。
- `scanFiles` 冷启动要读 3436ms；改为按 mtime 排序 + `SCAN_FILES_READ_BUDGET = 80`，其它沿用上次结果。
- `collect()` 的 `underPressure` 分支原来直接 throw，导致整个 `/state` 空响应；改为复用 `logScanResult`，不再在压力下丢数据。
- 滚动同步从每个 scroll 事件都 `snapshotLayout()`（会 `querySelectorAll`+`getBoundingClientRect`）改为 rAF 合帧 + 120ms 防抖快照。
- `deepseek` 皮肤不再渲染 `bio-corner/bio-beam/bio-ring` 装饰（纯 CSS 渐变），其它皮肤保留。

## 五、兼容
- 主题信号双读：`html[style*="color-scheme: dark"]` 与 `body[data-ds-dark-theme]` 任一为深色即深色；浅色规则只在两者都不成立时生效。旧宿主没有 `color-scheme` 也不会误判。
- 旧宿主暗色菜单回退：在 `SKIN:END` 前补 `[data-skin]:not([data-skin="none"]) .menu` 的 surface/ink/hair 变量，旧版菜单也有底色。
- 新增 `test/compat-fallback.mjs` 10 条：两种信号 × 深/浅、旧宿主菜单、`prefers-color-scheme`。

## 六、产品
- **只剩一个会话且它在等我/挂了，看板整块消失**：`others === 0` 时原来直接 `return null`。改为 `chipCounts.wait + chipCounts.fail > 0` 时保留窄条，并显示「1 个要你管」。
- **首装没有展开按钮就什么都看不见**：新增 `autoEmpty`（无行、无搜索、无筛选、非窄条）时 `cardVisible` 为真，首装直接看到宽卡片和空态出口。
- **首用提示没有说右键**：提示文案改成「可拖动 · / 搜索 · Esc 收起 · 右键表头：导出 / 换肤 · 右键会话行：周期标签」。
- **空态没有一键出口**：`empty-state` 现在 3 条断言，清空搜索/看全部都真能点。

## 七、文档与测试
- `README.md:21`、`docs/SKIN-BIOTECH.md:669`：把「插件停用→启用只重载客户端」这句话补全成「host 改动必须整体重启 DSH；停用→启用只重载 client，不换宿主模块」。
- `tools/check-delivery.mjs`：文件数正则支持生成器实际写的「本目录共 N 个文件」；`tools/gen-delivery-readme.mjs` 加一行「一键重打：powershell -NoProfile -ExecutionPolicy Bypass -File tools\ship.ps1」。
- `tools/test-all.mjs`：空测试守卫：`pass < 1`（0 条断言）直接判红，不再能靠退出码 0 混过去。
- 新增 `test/menu-a11y.mjs`（16 条）、`test/only-session-alert.mjs`（4 条）；`test/theme-adapt.mjs` 扩到 56 条（八套皮肤 × 浅色七项，含右键菜单对比度）。
- `tools/port-map.mjs` 62 组 102 端口全部有唯一归属（menu-a11y 8992、only-session-alert 9013）。

## 八、验证
- `node test/theme-adapt.mjs`：56 条全绿，八套皮肤浅色标题 16.00、组标题 8.64、选中筛选 5.27~6.77。（32 条是第 180 轮前的历史值）
- `node tools/doc-health.mjs`：文档体检通过（正文断言数 = 实测）。
- `node test/port-map.mjs`：102 个端口无冲突（实测 62 组）。
- 全量 `node tools/test-all.mjs`：86 组 / 1346 条全绿（见 `test/last-run.json`）。

## 九、第181轮补强（对抗性评审 P0 / P1）
- **P0 浅色右键菜单白底白字**：菜单是 React portal，不在 `.dsh-pitwall-node` 里，浅色变量挂不到它；`[data-skin]:not([data-skin="none"]) .menu` 的深色渐变把它画成深底，但菜单项沿用了浅色主题的深墨。现在给菜单自己补一组浅色令牌（surface/ink/ink-2/ink-3/mint/mint-2/hair），8 套皮肤都过对比度。
- **P1 周期组折叠时「另有 N」被周期条数顶住**：`hiddenCount` 原来按 `allRows - rows` 算，折叠的周期行不计入 `rows`，于是「另有 6 · 展开」永远消不掉。改为折叠时减去 `periodAll.length`，组头自己的计数负责说明周期条数。
- **验证**：`test/theme-adapt.mjs` 56 条全绿，浅色菜单按钮文字 `rgb(22,33,58)` 对 `rgba(255,255,255,.984)` = 16.00；`test/period-count.mjs` 6 条全绿（30 条普通 + 6 条周期，折叠前后「另有」都 = 22，不再多算 6）；`test/period-fold.mjs` 20 条仍全绿。
- **P1 扫描预算不是永久截断**：把 `scanFiles` 的读盘循环抽成可测试的 `scanCacheDir(dir, memo, budget)`；`test/scan-budget.mjs` 用 120 个真投影文件跑两轮，第一轮 memo=80、第二轮 memo=120，第三轮全命中缓存。证明 80 份预算只是「下一轮继续」，不是第 81 个以后永不读。
