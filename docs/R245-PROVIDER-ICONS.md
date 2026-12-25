# R245 — 窄版恢复供应商图标 + 补全商汤小浣熊/蚂蚁数科等常用图标

> ⚠️ 2026-12-25：R245 的 7 枚自绘图标被先生指出错误，**已由 R246 全部替换为 magpie / 官网官方原始素材**；图标来源与校验以 `docs/R246-OFFICIAL-ICONS.md` 为准，本文关于「自绘 SVG」的描述仅保留为当时记录。

## 一、先生原话与对 R239 的修正

先生：「窄版供应商图标不需要删除，很紧凑不占位置，帮我去magpie找到常用的供应商图标补全插件显示，特别是商汤小浣熊 和 蚂蚁数科」

这是对 R239 窄版元素清单的修正：R239 在 `CompactRow` 的 A/B 层都删掉了 `ProviderIcon`，R245 **恢复显示**，并按 magpie 常用品牌与 DSH profile 真实标识补全图标表，重点补 **商汤小浣熊** 与 **蚂蚁数科**。

## 二、真实标识与素材依据（不编来源）

| 依据 | 原文/内容 | 落地映射 |
|---|---|---|
| DSH profile `C:\Users\Administrator\.dsh\profiles\desktop\cordis.patch.yml` | `- id: raccoon/sn-deepseek-v4-1-flash-1214`、`name: DeepSeek-V4.1-Flash-1214 · 商汤小浣熊` | `PROVIDER_BY_PREFIX.raccoon = 'raccoon'`、`PROVIDER_BY_ID.raccoon = 'raccoon'`、`PROVIDER_NAME.raccoon = '商汤小浣熊'` |
| 同上 | `- id: dtmaas/deepseek-v4.1-flash-1214`、`name: DeepSeek V4.1 Flash 1214 · 蚂蚁数科 DTMaaS` | `PROVIDER_BY_PREFIX.dtmaas = 'dtmaas'`、`PROVIDER_BY_ID.dtmaas = 'dtmaas'`、`PROVIDER_NAME.dtmaas = '蚂蚁数科'` |
| magpie `client.js` 约 3000 行 `BRAND` | `{ deepseek:'DeepSeek', glm:'GLM', qwen:'Qwen', kimi:'Kimi', claude:'Claude', gpt:'GPT', hy4:'Hy4' }` | 补 `glm / kimi / claude / gpt / hy4` 五枚常用品牌（`deepseek`、`qwen` 看板已有，一字不动） |

magpie 本身**没有供应商 logo SVG 资源**（只有状态图标 Phosphor 路径），因此本轮 7 枚新图标全部为**自绘内联 SVG**（`data:image/svg+xml;base64,...`、24×24 viewBox、全内联、离线零依赖），风格沿用已有 9 枚：简洁几何、主题友好色、12px/10px 下可辨认、不写死粗重阴影。

## 三、补全图标清单与真实标识映射表

| key | 中文名（`ProviderIcon.title`） | 触发前缀（`PROVIDER_BY_PREFIX`） | 兜底 id（`PROVIDER_BY_ID`） | 自绘图形 |
|---|---|---|---|---|
| `raccoon` | 商汤小浣熊 | `raccoon` | `raccoon` | 暖橙浣熊脸 + 深色眼罩 + 奶油色眼/口鼻 |
| `dtmaas` | 蚂蚁数科 | `dtmaas` | `dtmaas` | 蓝色三点线蚂蚁（头/胸/腹 + 触角与四足） |
| `glm` | 智谱 GLM | `glm` / `zhipu` / `zhipuai` | 同左 | 靛蓝圆角底 + 白色 G 形缺口环 |
| `kimi` | 月之暗面 Kimi | `kimi` / `moonshot` | 同左 | 紫色弯月 + 暖黄小星 |
| `claude` | Anthropic Claude | `claude` / `anthropic` | 同左 | 陶土橙放射星芒 |
| `gpt` | OpenAI GPT | `gpt` / `openai` | 同左 | 绿色双层六边形结 |
| `hy4` | 腾讯混元 Hy4 | `hy4` / `hunyuan` | 同左 | 蓝底 + 白色双弧回环 |

`providerOf(state)`（client.js:1757）判定顺序一字未改：`PROVIDER_MONO[providerId]` → model 前缀 `PROVIDER_BY_PREFIX[prefix]` → `PROVIDER_BY_ID[low]` → unknown `'?'`。因此 `raccoon/sn-deepseek-v4-1-flash-1214`、`dtmaas/deepseek-v4.1-flash-1214` 走前缀命中，若 provider id 恰为 `raccoon`/`dtmaas` 则由 `PROVIDER_BY_ID` 兜底。已有 9 枚与 `PROVIDER_MONO`（`commandcode:'CC'`、`minimax-cn:'MM'`）行为一字不变。

## 四、代码改动位置

| 位置 | 改动 |
|---|---|
| `client.js:1752` `PROVIDER_IMG` | 原 9 枚之后追加 7 枚自绘 SVG data URI（共 16 枚） |
| `client.js:1753` `PROVIDER_BY_PREFIX` | 追加 7 组新品牌前缀映射（含 zhipu/moonshot/anthropic/openai/hunyuan 别名） |
| `client.js:1754` `PROVIDER_BY_ID` | 追加同组兜底 id 映射 |
| `client.js:1756` `PROVIDER_NAME` | 追加 7 个中文/品牌显示名（用于 `ProviderIcon.title` 与 `aria-label`） |
| `client.js:3013` `CompactRow` | A/B 层均在 `.dot` 之后、`.txt` 之前恢复 `h(ProviderIcon, { provider: prov, rail: false })` |

**0 新增 CSS 规则**：沿用 `.dsh-pitwall-pico { width:12px;height:12px }` 与 `.dsh-pitwall-row[data-compact="1"] .dsh-pitwall-pico { width:10px;height:10px }`（A 层无 `data-compact` → 12px；B 层 `data-compact="1"` → 10px），实测 `sheet.cssRules.length = 949 < 950`。**0 常驻 rAF、0 无限动画**（窄版实测 `infinite = []`）。满宽 `Row`、表头、底栏、R242 待机性能、R243 工作区名微标、CompactRow 其他元素一字未动。

## 五、老测试适配清单（先查后动、仅放宽硬冲突项）

| 文件 / 行 | 改动摘要 |
|---|---|
| `test/provider-icon.mjs:69-70` | `shoot()` 支持可选 `status` 注入（不改 ①~⑤ 满宽断言） |
| `test/provider-icon.mjs:418-478` | ⑥b 由「窄版不画图标」改回「B 层 10px 真解码 + 代价 ≤10px」，新增 ⑥c「A 层 12px 真解码」，端口 9113 |
| `test/compact-row-r239.mjs:65 / 115` | 两处 `FORBIDDEN` 均移除 `.dsh-pitwall-pico`/`.dsh-pitwall-pmono`，其余选择器全部保留 |
| `test/compact-row-r239.mjs:136-140` | `rowOf` 新增 `icon` 字段（宽/高/naturalWidth/title） |
| `test/compact-row-r239.mjs:241-244 / 259-264` | 断言 9 / 13 改为 A 层 12px、B 层有来源行 10px 图标断言，其余元素清单断言不动 |
| `test/no-head-r240.mjs:142` | `FORBIDDEN` 移除 `.dsh-pitwall-pico`/`.dsh-pitwall-pmono`；:391-392 的 `forbidden.length === 0` 断言本身不动 |
| `test/workspace-label-r243.mjs:74` | `FORBIDDEN` 移除 `.dsh-pitwall-pico`/`.dsh-pitwall-pmono`；:326 的 `forbidden.length === 0` 断言本身不动 |

新增 `test/provider-icons-r245.mjs` 已登记到 `tools/test-all.mjs` SLOW 与 `tools/gen-test-table.mjs` PURPOSE。

## 六、专项测试与实测

`test/provider-icons-r245.mjs`（**独占端口 9377**，`Number(process.env.R245_PORT || 9377)`，**21 条断言**）覆盖：商汤小浣熊与蚂蚁数科（img 真解码 `naturalWidth>0`、`title`/`aria-label` 中文名正确、两枚不同 SVG）、glm/kimi/claude/gpt/hy4 五枚均命中已解码图标（不落 `'?'`）、窄版 A/B 层 12px/10px 实测且行高未变、标题不污染、未知 provider  `'?'` 兜底、无 model 不画、满宽 12px 图标不动、R240 无表头 / R241 24px 细底栏 / R242 待机胶囊 / R243 工作区名微标（0 额外请求）不受影响、CSS 规则 `<950`、0 pageerror / 0 hooks 报错、窄版 0 无限动画。

真实实测（`node test/provider-icons-r245.mjs`，**`exit code = 0`**）：

- **21 / 21 条断言通过**；7 枚新图标与老 OpenCode 共 8 枚 `src` 两两不同，全部 `naturalWidth = 150`。
- 窄版 computed 尺寸：**A 层 12×12px、B 层 10×10px**，每行恰 1 枚图标、位于 dot 之后标题之前、不进 `ttl`/`txt`；宽度代价 9px/行（`provider-icon.mjs` ⑥b 实测）。
- 窄版行高：**A 层 wait/fail/run = 44px、done 未读 = 31px、B 层 = 19.6px**（与 R239/R243 基线一致）。
- CSS 规则数：**949**（0 新增，`< 950`）；窄版无限动画 **0**；0 pageerror / 0 hooks 报错。

**反假对照**：`git show HEAD:client.js` 基线副本经 `PITWALL_CLIENT` 跑同一组 → **9 / 21 通过、12 条关键断言变红**（`exit code = 1`），窄版 1–6、11–14、16 全红，满宽 17 显示基线把新来源错认成 `Magpie` / `'?'`。

**相关回归（全部真实 `exit code = 0`）**：`provider-icon`（含新增 ⑥c）、`compact-row-r239`（25/25）、`no-head-r240`（22/22）、`workspace-label-r243`（23/23）、`foot-slim-r241`（21/21）、`standby-perf-r242`（20/20）、`rail-provider`、`perf-r216`（rules 949）、`audit`（37/37 断言有效）、`meta`、`doc-health`、`port-map`（112 组 155 端口两两不交、无孤儿）。

效果图（窄版带商汤小浣熊 + 蚂蚁数科图标真机同屏，存 `%TEMP%\r245-shots\`，不入 git）：

- `%TEMP%\r245-shots\01-compact-raccoon-dtmaas.png`
- `%TEMP%\r245-shots\02-card-zoom.png`
