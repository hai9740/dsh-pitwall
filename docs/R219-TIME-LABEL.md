# R219 — 看板行补上「默认会话列表那种时间」（第 219 轮，先生）

来源：先生 23:02「没有默认会话列表的那种时间，请加上」。

## 默认会话列表的时间是什么样

DSH 默认的会话列表（左侧栏 `dsh-client-ui-workspace`）每行最右边有一个相对时间戳：
`timeLabel(updatedAt, now, t)` → `relativeTime` → 刚刚 / {n}分钟 / {n}小时 / {n}天 / {n}个月 / {n}年
（悬停显示 `{t}前`）。截图实测：`579.3M 5分钟`、`364.3M 6分钟`、`1.8M 2小时`。

## 看板缺什么

看板的 `row.time` 早就用 `timeLabel(summary.updatedAt, now, t)` 算好了（`刚刚` / `5 分钟前` / `2 小时前` / `3 天前`），
但只出现在 `aria-label`（`shownTag`）和「要你管的」预览弹层的 `-pv-age` 里——**列表行上没有任何可见的时间**。
（30 秒时间滴答 `setTick(n => n + 1)` 一直在，相对时间本来就会自己走。）

## 改了什么（client.js）

1. `Row` 在标题行 `-ttlrow` 里（`-ttl` / `-ptag` 之后）加一个 span：

```
row.time !== '' ? h('span', { className: PREFIX + '-time', key: 'sk-time',
  title: t('timeTip') + ' ' + new Date(row.at).toLocaleString('zh-CN', { hour12: false }) }, row.time) : null
```

   文案直接用 `row.time`（与预览弹层同一口径，和默认列表一样是相对时间）；悬停 `title` 给精确时间
   （「最后更新 2026/12/18 23:15:59」）。字典加 `timeTip: '最后更新'` / `'Last updated'`。

2. CSS：

```
.${PREFIX}-time{flex:none;font-size:9.5px;line-height:1;color:var(--dsw-alias-label-tertiary,#9aa0a8);
  font-variant-numeric:tabular-nums;white-space:nowrap;letter-spacing:.1px}
```

   位置：标题行右侧（紧跟在标题后面），不是行尾——放行尾（tok 后面）会把 `.txt` 的宽度挤掉 50px，`test/actions.mjs`
   的副标题保底位用例当场红（client=138 scroll=144）。放进 `-ttlrow` 后 `.txt` 宽度不变，副标题一个字不少。
   紧凑行（data-compact=1）也有，不撑高（仍 19.6px / 44px）。`aria-label` 里本来就有 `shownTag` 的时间，没重复加。

## 验证

- 新增 `test/time-label-r219.mjs` 12 条（PORT 9167）：源码形状 5 条 + 运行时 7 条
  （四档时间 `刚刚` / `5 分钟前` / `2 小时前` / `3 天前`、每行都有、紧跟 tok、title 有「最后更新」、
  紧凑行也有、不撑高行、aria-label 仍带时间）。
- 顺带把两处用 `[class*="-ttl"]` 模糊选择器的测试改成精确 `.dsh-pitwall-ttl`（`title-fallback.mjs` 的 ttl 读取、`provider-icon.mjs` 的 `one('-ttl')`）：新加的 `-ttlrow` 子 span 会让这类子串匹配读到「标题+时间」。
- 过零点时全量还红了 3 组（rail-a11y 的 120 条「今天」、rail-provider 的 10 条、show-all-r204 的 120 条：夹具 updatedAt 都是「now − 60s×i」，跨过 00:00 就落成昨天 → 不再进「今天」档）：把这三组夹具的间隔改成秒级（400ms / 1000ms / 200ms），不再看钟点。与本次改动无关的既有时间炸弹。
- 回归：smoke ✓、audit 37 项 ✓、review-fixes 42 ✓、acceptance 9 ✓、list-r198 7 ✓、scroll-anchor 14 ✓、
  visual-readability 2 ✓、narrow-cover-r196 8 ✓、r194-polish 15 ✓、perf-r217 10 ✓、perf-r216 15 ✓、achieve-lite-r218 6 ✓。
- 活宿主 50596 截图：行右侧出现 `751.4k 3 分钟前`、`590M 14 分钟前`、`1.8M 2 小时前` 等，标题仍正常省略。

## 边界

- 时间文本用的是看板自己的 `timeLabel`（`N 分钟前`带「前」），与预览弹层一致；默认列表的可见标签是不带「前」的 `N分钟`。
- 时间随 30 秒那一次滴答更新（已有机制，未新增定时器）。
