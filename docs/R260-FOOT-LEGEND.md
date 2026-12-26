# R260（P1-5）— 在跑指标「图例」浮层：点一下就知道每个数是什么

先生选做 P1-5（2026-12-26，已批准）：四枚 8px 图标（`bolt`/`timer`/`stack`/`users`）要猜；点一下 runbar 弹出小图例，
给四项全称 + 当前值 + 口径说明。不常驻、不占位、不改宽高。

## 一、做成什么样

点底栏左侧的在跑指标组（`[data-r253-runbar]`，或聚焦后按 Enter / Space）→ 在底栏上方弹出一块浮层：

```
在跑指标说明                                  知道了
[users] 子智能体  1（1 在跑）
        当前在跑会话的子智能体数，括号内是在跑数
[bolt]  速度      268 tok/s
        解码速度 = 输出 token ÷ 解码耗时（sessionStats 累计均值，不含首字等待与缓存读）
[timer] 平均首字  ≈8.4s
        当前步没有首字时间时，显示本会话历史已完成步骤的平均值（带 ≈）
[stack] 总 token  134.7M
        本会话累计 token（含缓存读）
```

- 文案走 DICT（zh / en 各一套：`legendTitle/legendClose/legendOpenHint/legendFirstLabel/legendSubDesc/legendSpeedDesc/legendFirstAvgDesc/legendFirstDesc/legendTotalDesc`）。
- **内容与可见项一致**：子智能体 = 0 时不列子项（3 项）；首字若是当前步精确值，标签用「首字耗时」+ 精确口径说明，不再写「平均」。
- 全部内联样式，**0 新增 CSS 规则**（仍 947 条 < 950）；颜色用宿主主题变量（`--dsw-alias-card-fill,#fff` 等，fallback 与全文件一致，`meta` 主题变量守卫通过）。

## 二、交互与无障碍

| 操作 | 结果 |
|---|---|
| 点 runbar | 开 / 再点一次关（`aria-expanded` 同步 true/false，`aria-controls` 指到图例 id） |
| 聚焦 runbar + Enter / Space | 开 / 关（`onKeyDown` 里 preventDefault + stopPropagation，不触发滚动/宿主快捷键） |
| Esc（焦点在 runbar 或图例内任意处） | 关闭，**焦点回到 runbar** |
| 点图例外面（面板内其它地方，如底栏计数/某一行/空白） | 关闭（`document` capture `pointerdown`，排除图例与 runbar 自身） |
| 点「知道了」 | 关闭，焦点回到 runbar |
| 离开窄版 / 没有在跑行 | 自动关闭（state 复位，不留「开着」的残影） |

- runbar 元素从 `role="group"` 改为 `role="button"`、`tabIndex=0`、`aria-haspopup="dialog"`、`aria-expanded`、`aria-controls`（打开时）；`aria-label` 与 `title` 仍是完整一句话，末尾追加「 · 点击查看指标说明」（两者保持相等）。图例 `role="dialog"`、`aria-label="在跑指标说明"`、`data-r259-legend="1"`。
- **仍可拖动**：`startDrag` 的排除表是 `button, input, textarea, select, a`，runbar 是 `role="button"` 的 `<span>` 不在表里 → 按住 runbar 拖仍会拖卡片（R259 的计数按钮是 `<button>`，不可作拖动起点；底栏空白/边缘与 runbar 仍可拖）。拖完由已有的 `suppressClick`（120ms）压掉 click，**不会误开图例**。
- 图例盖在列表行上方（有意）：打开时点不到被它盖住的行；点底栏或图例外的可见区域会先关掉它。

## 三、几何

- 一开始把图例放在卡片内 → 被 `.dsh-pitwall-card{overflow:hidden}` 裁掉顶（图例 186px 高，卡片只有 183px）。
  改为 **`.node` 的直接子元素**（与 `.shell` 并列，`position:absolute; left:6px; right:6px; bottom:30px`）→ 不受卡片裁切，可浮到卡片顶上方。
- 实测（1200×760 视口、窄版 264×183 卡片、4 项）：图例 252×185.6，水平落在卡片内（933..1183 ⊂ 926..1190），
  底边 442 < 底栏顶 447，命中测试落在图例内，无内部滚动裁切；打开时底栏仍 24px、卡片高度不变（绝对定位不撑高）。
- 已知边角：面板若被拖到窗口**最顶上**（如右上角停靠、top≈10），185px 高的图例可能顶出视口上沿一点点；居中停靠/靠下时不会。需要的话后续可做「上方放不下就翻到下方」。

## 四、验证

`test/foot-legend-r260.mjs`（独立端口 9502，`@browser-group`）**13/13 通过**：

1. 初始：runbar `role=button`、`tabIndex=0`、`aria-haspopup=dialog`、`aria-expanded=false`、无 `aria-controls`，`title===aria` 且末尾「点击查看指标说明」、含完整全称；无图例节点。
2. 点 runbar：图例出现（`role=dialog`、`aria-label=在跑指标说明`、`id=dsh-pitwall-legend`）；`aria-expanded=true`、`aria-controls=dsh-pitwall-legend`、`data-legend-open=1`。
3. 图例 4 项（sub,speed,first,total）：子智能体 1（1 在跑）· 速度 268 tok/s · 平均首字 ≈8.4s · 总 token 134.7M。
4. 口径说明：解码速度（累计均值、不含首字/缓存读）；历史均值（带 ≈）；累计（含缓存读）；子智能体数（括号是在跑）。
5. 几何（见上）+ 底栏 24px、卡片高度不变。
6. 再点 runbar：收起，属性复位。
7. 键盘 Enter 打开、Esc 关闭并回焦 runbar。
8. Space 同样可开/关。
9. 点外面（底栏的「等1」按钮——图例盖住了列表行，底栏没被盖）：图例关闭，面板仍在窄版、`aria-expanded=false`。
10. 点「知道了」：关闭 + 焦点回 runbar。
11. 切到无子智能体的在跑会话 R2：图例只有 3 项（speed/first/total），不出现「子智能体」，值 `— / — / 0`。
12. 拖动（**新挂载一块面板**）：从 runbar 按住拖到左半边，卡片左缘 926 → 62，拖完图例没开。
13. CSS 规则仍 947（0 新增）、全程 0 pageerror / 0 console.error。

**反假对照**：`PITWALL_CLIENT` 指向部署前（R259）的线上 client → 第 1、2、3 条红（`role=group`、`tabIndex=-1`、无 `aria-haspopup`；点 runbar 后无图例），随后抛错，exit 1。

**受影响回归（无窗口单组，全部 exit 0）**：`foot-display-r255`、`foot-actions-r259`、`meta`、`hooks-order-r232`、`smoke`、`a11y-semantics`、`key-nav`、`menu-keyboard`、`intent-opt-r238`、`run-data-accuracy-r254`、`run-metrics-r253`、`compact-row-r239`、`foot-slim-r241`、`no-head-r240`、`anim-alive-r255`、`lite-spin-r257`、`panel-scope-r256`、`view-tab-r258`。
（期间 `meta` 报过一次「`--dsw-alias-card-fill` 有两种 fallback」——图例初版写了 `#1e1e21`，改回全文件统一的 `#fff` 后通过。）

## 五、部署与线上取证

覆盖 `~\.dsh\profiles\desktop\node_modules\dsh-pitwall\client.js`（sha256 前缀 `362E7ACE217C7F9A`，与工作区一致）。
HMR 重建后新 rev **`7309a6e3c113`**，`GET /plugins/??dsh-pitwall/client.js&rev=7309a6e3c113` → **200 / 601353 字节**；
内容含 `data-r259-legend`、`legendTitle`，以及 R259 的 `data-r241-jump`、R258 的 `readChatTab`、R255 的 `actActive`。

在 DSH 窗口按 **Ctrl+R**（或关窗重开）即生效；没有改宿主 `index.js`，**不需要重启 DSH**。

## 六、顺带修好的工程项（为「A 全量」做准备）

- `tools/test-all.mjs` 的 `spawn(NODE, …)` 之前**没带 `windowsHide: true`** —— 隐藏父进程下每个子测试会弹一个控制台窗（就是先生看到「黑窗一个接一个」的来源之一）。已加 `windowsHide: true`（含末尾 `execFileSync` 的 gen-test-table / build-toc）；全量用普通后台命令跑，不再用 detached/WMI/计划任务。
- 全量前把 `foot-legend-r260` 登记进 `tools/test-all.mjs`（SLOW）与 `tools/gen-test-table.mjs`（PURPOSE）。

## 七、全量回归记录（先生批准的 A，2026-12-26 17:15–17:28）

用普通后台命令跑 `node tools/test-all.mjs`（**非 detached、非 WMI、非计划任务**；`spawn` 子进程已带 `windowsHide: true`，
Chrome 全部 headless，全程无黑窗、无弹窗）；耗时：快组 55s + 慢组 700.7s ≈ **12.6 分钟**。

- `test/last-run.json`：**154 组 / 2415 条断言通过 / 2 组红**（跑于 2026-12-26T09:28:07.813Z）。
- 2 组红都是本机渲染阈值（旧 client 同样复现、非本轮引入）：
  - `chevron-ink` 4/5：三角墨迹纵向 5px < 6px；
  - `skin-texture-r189` 23/24：`light indigo` 蓝图网格 lap 5.34 < 5.5。
- 其余 152 组全绿，包括之前因硬编码路径失败、本轮已改成吃 `PITWALL_PLAYWRIGHT/PITWALL_CHROME` 的 `cyber`（11/11）与 `regression`（10/10），
  以及全部新组：`foot-display-r255` 15/15、`anim-alive-r255` 7/7、`panel-scope-r256` 6/6、`lite-spin-r257` 9/9、`view-tab-r258` 8/8、
  `foot-actions-r259` 10/10、`foot-legend-r260` 13/13、`run-loader` 23/23。
- `test-all` 末尾自动重生：`test/last-run.json`、`docs/SKIN-BIOTECH.md` 测试表（154 行 / 合计 154 组 / 2415 条断言）与目录；`node tools/doc-health.mjs` 通过（清单 154 行 / 154 组，缺说明 0 行，端口 170 个各有唯一归属）。
- 说明：`doc-health` 因上一轮有失败组把「断言数核对」显示为跳过（总数不可比）——这是它既有的保守行为，不代表数字对不上。
