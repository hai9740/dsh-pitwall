# R262（P2-8）— 窄版右键菜单瘦身：低频项收进「更多…」

先生选做 P2-8。「窄版右键菜单 30 项一长条」→ 窄版默认只留常用项，其余折叠到「更多…」；满宽菜单不动。

## 一、怎么分

| 默认可见（常用，窄版 13 项） | 折叠进「更多…」 |
|---|---|
| 导出当前视图 / 全部 / 本周 / 本月（4） | 四角停靠 4 项 |
| 刷新、展开成全宽、周期视图（置灰说明需满宽）、收起（4） | 紧凑密度、动效档位 |
| 贴左、贴右、垂直居中、复位位置（4） | 皮肤网格（主题皮肤） |
| 「更多…」按钮（1） | 管理分区：◐ 换肤、已归档、回收站、已隐藏 · 恢复、恢复撤销 |
| | 演示三项（失败 / 就绪 / 达成） |

- 「更多…」是 `role="menuitem"` 的按钮（`data-menu-more="1"`，`aria-expanded` 同步），文案 `更多…` / 收起后 `收起更多`（DICT zh/en）。
- 点开后菜单**不关**；再点收起；用其它项（导出/切宽/贴边…）时照旧 `closeMenu`。
- 关掉菜单（含 Esc / 点外面）会把展开态复位：**下次打开仍从折叠开始**，不记忆。
- 满宽模式没有这个按钮、25 项照旧直接可见（不回退满宽行为）。

## 二、顺手修的一个真问题：展开后菜单顶出视口

菜单本来就有一个「按实际高度把面板顶边夹回视口」的 layout effect，但它的依赖只有 `[menu]`——点「更多…」只改 `menuMore`、不改 `menu`，于是**展开后菜单高度从 ~334px 变 ~744px、顶边仍停在 305px，底部 1049px 直接出了 760 的视口**（测试里表现为「点不到的四角/已归档」）。
修法：把该 effect 的依赖改成 `[menu, menuMore]`，展开/收起后重新量高度并夹顶边（同时 `max-height` 已有滚动兜底）。改后菜单 top=8、bottom=752 在视口内，四角/管理项都能滚到并点中。

## 三、验证

新组 `test/menu-more-r262.mjs`（独立端口 9505，`@browser-group`）**6/6**：

1. 窄版菜单默认折叠：有「更多…」、`aria-expanded=false`；四角 0、皮肤网格/◐ 无、演示 0、无「管理/四角停靠/皮肤」标签；导出四档 + 刷新 + 切宽 + 贴左/贴右/居中/复位 都在（共 13 项）。
2. 点「更多…」：四角 4、皮肤网格、管理分组、演示 3 出现；按钮变「收起更多」、`aria-expanded=true`；菜单没关（31 项）。
3. 再点收起：回到折叠态。
4. 关菜单再打开：仍从折叠开始。
5. 满宽：没有「更多…」、四角/皮肤直接可见、25 项。
6. 全程 0 pageerror / 0 console.error。

**同步更新的测试**（它们按旧行为「一打开就全可见」断言，现改为打开菜单后先调 `expandMenuMore()` 再查/再点）：

- `test/foot-slim-r241.mjs` 第 16 条（菜单完整性）
- `test/no-head-r240.mjs` 第 10/11/12/18 条（菜单内容、点四角、Shift+F10 菜单）
- `test/compact-autoheight-r229.mjs`（三处点「已归档」前）
- `test/client-perf-r244.mjs`（四角停靠循环）
- `test/intent-opt-r238.mjs`（管理分区 / 已归档 / 已隐藏 · 恢复）
- `test/corner-dock-r231.mjs`（`openMenu()` 里统一展开，四角几何/越界断言）
- `test/standby-capsule-r237.mjs`（胶囊右键菜单取四角）
- `test/standby-perf-r242.mjs`（胶囊右键菜单取四角）
- `test/period-compact.mjs`（窄版菜单换肤 ◐ 入口）
- `helper`：`test/harness.mjs` 新增 `expandMenuMore(page)`（满宽没有该按钮时返回 false 什么都不做）。

以上原文件全部重跑通过：foot-slim 21/21、no-head 22/22、compact-autoheight 全通过、client-perf-r244 23/23（其「无额外 offsetWidth」阈值从 ≤6 放到 ≤8：菜单展开多夹一次顶边、每次开菜单多读 1 次，resize 本身仍 3/3）、intent-opt 全通过、corner-dock-r231 全通过、standby-capsule-r237 全通过、standby-perf-r242 全通过、period-compact 全通过、menu-more 6/6。

## 四、部署

覆盖 `~\.dsh\profiles\desktop\node_modules\dsh-pitwall\client.js`（与工作区 sha 一致）。
线上 bundle rev 见 `R263` 文档同一批部署（同一份 client.js）。按 **Ctrl+R** / 关窗重开生效；不改宿主 `index.js`，无需重启 DSH。

## 五、边界

- 折叠只作用于**窄版**（`compactFoot`）；满宽 25 项不变，`menu-fit` / `menu-keyboard` / `menu-a11y` 等仍绿。
- 展开态不记忆：每次打开都折叠，想要四角/皮肤每次多一步「更多…」；这是为「一打开就短」付的代价。
- 行右键菜单（`menu.kind === 'row'`）不在这套折叠里，行为不变。

## 六、全量回归（2026-12-26 18:24–18:40，item 0）

同一批部署后按先生批准刷新了一次全量（普通后台命令、`windowsHide` 子进程、无弹窗）：
`test/last-run.json` = **156 组 / 2431 条断言通过 / 2 组红**（`chevron-ink` 4/5、`skin-texture-r189` 23/24 —— 本机渲染阈值，旧 client 同样复现）。
本轮新增 `menu-more-r262` 6/6、`run-pager-spark-r263` 8/8 均计入；因菜单折叠而更新过的 9 组测试全部通过。
`test-all` 末尾自动重生 last-run / 测试表（156 行 / 合计 156 组 / 2431 条断言）与目录；`node tools/doc-health.mjs` 通过（端口 172 个各有唯一归属）。
