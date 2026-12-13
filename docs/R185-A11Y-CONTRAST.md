# R185 · 十人评审后的可读性与无障碍修复

本轮针对 185 轮十人评审（视觉 78 / 无障碍 72 / 交互 76 / 产品 78 / 测试 87 / 兼容 64 / 工程 72 / 性能 84 / 文档 72 / 对抗 64）的 mustFix 做第一批修复。目标不是「把分数刷上去」，而是把评审能截图、能复现的缺陷改掉。

## 一、视觉：浅色主题不再是「一张白纸」

| 编号 | 问题 | 修法 | 证据 |
|---|---|---|---|
| V1 | 八套皮肤浅色卡片/面板共用同一层白底 | 浅色下 `--bio-well` 改回各自 `--bio-light-bg`，body 面也从同一张白底改为皮肤自己的渐变 | `test/theme-adapt.mjs`：浅色卡片 unique=8、浅色 body unique=8 |
| V2 | jade / cyber 深色卡面与 deepseek 差不多 | 深色专用后置规则覆盖 jade/cyber 的深色背景（只对 `body[data-ds-dark-theme]` / `color-scheme: dark` 生效，浅色不动） | `theme-adapt`：深色卡片 unique=8 |
| V3 | 皮肤预览是黑色小方块 | 预览底色改用该皮肤主色 20%→5% 的渐变 | `_scratch/r185/skins-light-185.png` |
| V4/V5 | 空态文字、组标题在浅色下对比度不足 | 改用 `--bio-ink-2`（浅色下是深墨） | `theme-adapt` 组标题/筛选对比度全 ≥4.5 |
| V6 | 菜单段标题浅色下太淡 | 字号 8.2→9px、颜色 `--bio-ink-3`、opacity .5→.92 | `theme-adapt`：八套浅色菜单段标题均 5.60:1 |
| V7 | 浅色右键菜单看不清 | 浅色菜单底色/文字单独适配 | `_scratch/r185/menu-light-185.png` |

## 二、无障碍：把「能点到」变成「读屏也能用」

| 编号 | 问题 | 修法 |
|---|---|---|
| A1 | 读屏只播报待处理数，完成数不播报 | `-sr` 的 aria-live 串增加完成数；失败数仍在 |
| A2 | 皮肤菜单色弱模式下选中态只靠颜色 | 已有 `aria-checked`（复核确认） |
| A3 | 浅色菜单文字对比度 | 同 V7，菜单专用浅色变量 |
| A4 | 只有图标的按钮没有名字 | 表头按钮已有 aria-label；重命名 Esc 补焦点归还 |
| A5 | `role=list` 的直接子节点是 button | body `role=group` + aria-label；Row `role=group`，不再伪造 list |
| A6 | 失败数变化不播报 | aria-live 串包含 `counts.realFail` |
| A7 | 皮肤菜单项缺 `aria-checked` | 已有，八套菜单项均为 `menuitemradio` + aria-checked |
| A8 | 选中行 keyboard focus 看不见 | 既有 focus-visible 规则保留，行仍可 Tab 进入 |
| A9 | 18px 小按钮触控目标太小 | 用透明 `::before` 把 ans/stopb/kidbtn 的可点区扩到 24×24，视觉尺寸不变 |

## 三、交互与产品

- 表头从「button 套 7 个 button」改为 `role=toolbar`；标题 `-h` 单独是 `role=button`，右键/Shift+F10 可开菜单。
- 筛选片补 `aria-pressed` 与分组名。
- 隐藏 / 归档 / 回收站 / 改名取消后，焦点回到相邻行（`focusRowNear`），不再掉到 BODY。
- 认不出的 provider 不再空白：给中立 `?` + 原始 provider 名进 title。
- 皮肤预览、菜单、浅色面板的视觉已截图。

## 四、验证

- 全量：`node tools/test-all.mjs` → **89 组 / 1403 条全绿，exit=0**（2026-12-13T00:28:28Z）。
- `node test/theme-adapt.mjs`：8 套 × 明暗全部通过（67 条，含新增 body unique、深色 unique、菜单段标题 3 组）。
- `node test/skin-contrast.mjs`：全部通过。
- `node test/skin-cycle.mjs`：全部通过。
- `node test/rail-a11y.mjs`：全部通过。
- `node test/menu-a11y.mjs`：16 条全部通过（角色改为 group 后同步断言）。
- `node test/ui-r182.mjs`：8 条全过。
- `node test/review-fixes.mjs`：42 条全过。
- `node test/period-fold.mjs`：21 条全过。
- `node test/smoke.mjs`：全部通过。

## 五、还没做的（留给下一轮）

1. V8「八套皮肤不像八套」的差异化还需把 safety/patina/night/indigo 的纹理再拉开，不能只靠背景色。
2. A4 图标按钮的名字只覆盖了表头；列表里 stop/answer 还需逐项补 aria-label（当前有 title）。
3. U2 菜单在窗口 resize/滚动时的位置还依赖现有 close-on-scroll；可再做定位重算。
4. 产品 P1 的「单击默认展开面板」尚未改，保留现有单击开会话语义，等先生确认交互取向。
5. 工程/性能的 P0 已做（scanFiles 预算、streamWhole 截断、scanLogs 限会话），但还没有独立 perf 测试。

## 六、回退

本轮没有数据迁移。回退到 R184：`git revert` 本轮提交即可；`client.js` 的改动集中在样式与 aria，不影响会话数据。

## 七、重启

宿主 `index.js` 本轮未改；客户端 `client.js` 变更由 HMR 接管。若面板没变化，按 `docs/RESTART-2026-11-30.md` 重启 DSH。
