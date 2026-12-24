# R237：窄版空闲待机胶囊（A 形态）

## 1. 先生原话与选型

- 先生原话：「当前没有进行中或待处理的对话 时，不需要全部显示窗口，设计一个待机精美的待机态」。
- 形态选型：**A. 胶囊徽章** —— 约 100×32px 圆角胶囊，贴停靠线；一枚柔和状态点 +「空闲」小字；Hover 显示轻提示，点击展开完整看板，右键仍可选四角。体量小但一眼认得出是会话看板。
- 视觉语法按 `ui-taste-skill`（产品面、不堆装饰、刻度收进体系）执行，但严格受本插件既有视觉体系约束：沿用主题令牌、静态形状优先、不写死深色背景。

## 2. 待机触发条件与状态机

触发条件：

```js
standby = mode === 'compact'
  && narrowLiveReady === true          // readReadingReady(sessionStatusService) 实时快照
  && compactTiers.a.length === 0       // A 类：run/wait/fail/done(原版未读)
  && compactTiers.b.length === 0       // B 类：1 小时内 idle
  && !standbyDismissed
```

| 当前态 | 事件 | 下一态 | 说明 |
|---|---|---|---|
| 完整窄版卡片 | 无行且 `readingReady=true`、未手动展开过 | 待机胶囊 | `.node` 内只留 `.standby` 按钮，`.card` 不渲染；安静空态文案不在 DOM |
| 待机胶囊 | 点击胶囊 | 完整窄版卡片（`standbyDismissed=true`） | 恢复原有 `.quiet`「当前没有进行中或待处理的对话」（实测 145px 高）；不切 `expanded` |
| 卡片（已手动展开） | 无任务停留 | 保持卡片 | 用户主动看看时不会被收走 |
| 任意态 | 窄版出现任意 A 或 B 行 | 完整窄版卡片，`standbyDismissed=false` | `standbyHasRows` effect 复位；任务清空后自动回胶囊 |
| 任意态 | Esc / 收起按钮（`expanded=false`） | 复位 `standbyDismissed=false` | 下次展开若仍无任务，直接待机胶囊 |
| 待机胶囊 | `readingReady` 翻 `false` | 同步提示态 `.quiet[data-syncing="1"]` | 保持 R233 同步提示「正在同步阅读状态…」，不进待机，避免同步闪烁来回跳 |
| 待机/卡片（compact） | 切满宽 `mode='full'` | 满宽卡片 | 满宽与窄条一字不改 |
| 待机胶囊 | 收起态（`mode='rail'`） | 窄条 | 原行为不变 |

- **不新增按钮**：不破坏按钮计数测试与布局；回待机靠「任务生命周期」与「Esc/收起再展开」两条自然路径。
- 文案：`DICT.zh.standbyLabel='空闲'` / `en='Idle'`；`standbyAria` 说明「会话看板待机态 · 当前没有进行中或待处理的对话，点击展开完整看板」；`title` 复用 `t('compactQuiet')` 作 Hover 轻提示。

## 3. 四角、右键与 `place()` 几何

- 胶囊与卡片**共用同一个 `.dsh-pitwall-node`（`ref: cardRef`）与 `.shell`**：待机时 `.shell` 内渲染 `.standby` 按钮，否则渲染 `.card`。`cardRef` 元素身份恒定，`ResizeObserver` 不需要重建，切态时高度变化被自动观测到。
- 新增常量 `STANDBY_W = 104`、`STANDBY_H = 32`；`standby` 与 `placeCardW` 在 `allRows` 之后、`place()` 之前算好。`place()` 调用改为：
  `place(cardRef.current, standby ? STANDBY_W : cardW, standby ? STANDBY_H : sizes.card, 'card')`，
  依赖数组加入 `standby`、`placeCardW`；`applyWidth` 的 layoutEffect 同步用 `standby ? STANDBY_W : placeCardW`。
  **完全不读 `offsetWidth`**（R213 性能口径），四角 x/y 仍走 `cornerPosOf` / `rightLine` / `leftLine`，右上/右下继续按 R236 避让右栏。
- 右键 `onContextMenu: onHeadMenu` 挂在胶囊按钮上，菜单按鼠标坐标夹紧视口内；四角预设 `tl/tr/bl/br` 选中后立即生效，胶囊即时跟到新角；R231 存盘格式与 R236 Esc 优先级均未动。
- 实测四角：左上 `left=250, top=10`；右上（右栏左边界 660）`right=650, top=10`；左下 `left=250, bottom=750`；右下（无右栏）`right=1190, bottom=750`；右栏展开/收起即时跟随，底/顶边不漂移。

## 4. 配色继承与动效克制

- 胶囊底色：`rgba(128,128,128,.14)` 实体色回退 + `color-mix(in srgb, var(--dsw-alias-card-fill,#fff) 76%, transparent)`；字色 `var(--dsw-alias-label-primary,#222)`；细边 `var(--pw-tint-line)`（由 `--dsw-alias-brand-primary` 派生）；6px 状态点用品牌色 + `--pw-tint-soft` / `--pw-tint-line` 静态柔光。深色与浅色主题自动跟随，绝不写死深色底。
- **零常驻 rAF、零无限循环动画**：状态点静态不闪；仅复用已有 `${PREFIX}-cardin` 关键帧做开机一次性淡入（`1 both`），`fx=off` 由既有 `[data-fx="off"] *{animation:none!important}` 兜底关闭。Hover 只做细边与阴影微抬，沿用既有按钮 120ms/180ms 过渡。

## 5. CSS 规则预算

- 基线运行时样式表 `sheet.cssRules.length = 948`，红线 `< 950`（`test/perf-r216.mjs` 守卫）。
- 合并等价声明腾预算：原来的 3 条 `.card` 规则（旧 95 行 `position:relative`、224 行 `max-height`、225 行 `display:flex...`）合并成 1 条，释放 2 条；新增 `.standby`、`.standby-dot`、`.standby:hover` 共 3 条；淡入复用于既有选择器（加一个选择器，不增规则）。
- **实测 `rules = 949 < 950`**，无新增 `@keyframes`，无 `will-change` 常驻。

## 6. 三种质感变体与一键切换

并排真机效果图：`C:\Users\Administrator\AppData\Local\Temp\r237-shots\r237-variants.png`（同 104×32 胶囊、同「空闲」内容、同右下停靠角，只变材质/光影）。主推 **① 已写入 `client.js`**；先生若挑中 ② 或 ③，只需在 `client.js` 的 CSS 里替换 `.dsh-pitwall-standby` 与 `.dsh-pitwall-standby-dot` 对应声明即可（不影响 JS/几何/测试）。

**② 实心低饱和雾蓝胶囊 + 内高光**

```css
.dsh-pitwall-standby{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 20%,var(--dsw-alias-card-fill,#fff));border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 42%,transparent);box-shadow:inset 0 1px 0 rgba(255,255,255,.24),inset 0 -1px 0 rgba(0,0,0,.14),0 4px 12px rgba(0,0,0,.22);backdrop-filter:none;-webkit-backdrop-filter:none}
.dsh-pitwall-standby-dot{opacity:.88;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 18%,transparent),0 0 8px var(--pw-tint-line)}
```

**③ 极简线框 + 单点柔光**

```css
.dsh-pitwall-standby{background:color-mix(in srgb,var(--dsw-alias-card-fill,#fff) 12%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-label-secondary,#8a8f98) 34%,transparent);box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none}
.dsh-pitwall-standby-dot{opacity:.92;box-shadow:0 0 0 3px var(--pw-tint-soft),0 0 10px var(--pw-tint-line)}
```

「待机 → 有任务自动展开」对照图：`C:\Users\Administrator\AppData\Local\Temp\r237-shots\r237-standby-to-active.png`（含胶囊与展开卡片局部放大）。

## 7. 测试与实测

- 新专项 `test/standby-capsule-r237.mjs`，独占端口 **9307**（`Number(process.env.R237_PORT || 9307)`），**22 条运行断言 / 23 条静态 check 口径**，覆盖：待机尺寸与 `.card` 不渲染、状态点与文案/title/aria、四角坐标与右栏避让、右键菜单在视口内并换角、点击展开与 Esc 回待机、A 类 run / completionUnread 与 B 类 1 小时内 idle 生命周期、readingReady=false 同步态、满宽不变、CSS 规则 <950 / 0 pageerror / 0 hooks 报错 / 无无限循环动画。
- 已加入 `tools/test-all.mjs` 的 `SLOW` 与 `tools/gen-test-table.mjs` 的 `PURPOSE`。
- 实测（跑前 `Get-NetTCPConnection -LocalPort 9307 -State Listen` 确认空闲）：

| 项目 | 结果 | exit code |
|---|---|---|
| `node test/standby-capsule-r237.mjs` | ✅ 22/22 通过 | 0 |
| `PITWALL_CLIENT=<HEAD:client.js>` 反假对照 | ❌ 1a/1b/1c 红、缺胶囊后中断，关键断言变红 | 1 |
| 25 个纯离线测试（含 `meta` / `audit` / `doc-health`） | ✅ 全过 | 各 0 |
| `node --check client.js`、CSS 规则数 | ✅ 949 < 950 | 0 |

- 老测试适配：R230 / R184 / R233 中 4 处断言「窄版全 idle 直接显示 `.quiet` 安静态」，按 R237 新行为在断言前先点开待机胶囊（若存在），保留原断言语义（`.quiet` 文案、高度、无 `.empty` 大插画、同步态区分）；老有端口回归由统筹合并后串行跑，本分支未执行、未跑 `test-all.mjs` / `finalize.mjs` / `bump-build.mjs`，未改 `BUILD`/`HOST_BUILD`、未调 `plugin_manager`、未重启 DSH、未 push。
