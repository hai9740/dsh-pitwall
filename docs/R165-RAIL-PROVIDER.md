# 第 165 轮：收起态那条窄栏，也要认得出是哪一家的会话

## 一句话

第 143 轮给展开态的行加了来源图标，窄条（收起态）只留一个 14px 的方点表示阶段。
本轮把方点改成「16px 来源图标 + 右下角 7px 阶段徽章」：**图标回答「谁的」，徽章回答「急不急」**，
两个信息走两个通道，不再互相挤。

## 为什么上一轮没做

`docs/R143-PROVIDER-ICON.md` §12 明确写了「窄条不加图标」：当时只有一个位置，
塞图标就会把阶段灯（今天/未读/等我/失败）的语义顶掉——一个 14px 的方块没法同时说两件事。
本轮换个拆法：**位置够大就不抢**。方点从 14px 长到 16px，阶段缩成右下角的小圆徽章，
来源图标占满主面。既不丢阶段，也认得出是谁。

## 改法（`client.js`）

1. `ProviderIcon` 接受 `rail` 参数：

```js
className: PREFIX + '-pico' + (props.rail === true ? ' ' + PREFIX + '-pico-rail' : '')
...
className: PREFIX + '-pmono' + (props.rail === true ? ' ' + PREFIX + '-pmono-rail' : '')
```

2. 窄条方点的样式（`client.js:810` 起的 `.${PREFIX}-raildot` 块）：

```css
.dsh-pitwall-raildot{position:relative;width:16px;height:16px;border-radius:4px;...}
.dsh-pitwall-raildot .dsh-pitwall-pico-rail{width:16px;height:16px;margin:0;border-radius:4px;opacity:1}
.dsh-pitwall-raildot .dsh-pitwall-pmono-rail{width:16px;height:16px;margin:0;border-radius:4px;font-size:8.5px}
.dsh-pitwall-railbadge{position:absolute;right:0;bottom:0;width:7px;height:7px;border-radius:50%;
  box-shadow:0 0 0 1px rgba(0,0,0,.35)}
```

3. 每颗点先算来源，再画：

```js
const prov = providerOf(r.state)
...
title: (prov ? prov.name + ' · ' : '') + r.title + (isUnread ? ' · ' + t('previewDone') : ''),
'aria-label': (prov ? prov.name + ' · ' : '') + r.title,
...
prov ? h(ProviderIcon, { provider: prov, rail: true }) : h('i', { className: PREFIX + '-railgen', 'aria-hidden': 'true' }),
h('i', { className: PREFIX + '-railbadge', 'aria-hidden': 'true' }),
```

这样读屏念的是「来源 · 标题」，不再是只有标题（图标本身 aria-hidden）；
阶段由 `data-dot` + 徽章颜色承载，不冒充来源。

## 判据与测试（`test/rail-provider.mjs`，20 条）

| 组 | 内容 | 实测 |
|---|---|---|
| ① | 10 颗点对应 10 家来源、`aria-label` 以「来源 · 」开头 | 10/10 |
| ② | 同一排 8 家颜色两两能分开（指纹两两最小差） | 最小 15.6% ≥ 12% |
| ③ | 图标不缩水（16×16、pitch 21px） | rail 44×272 |
| ④ | 阶段与未读是右下角实色徽章，不是整块变色 | wait rgb(201,139,35)、fail rgb(191,67,70)、unread rgb(199,172,94) |
| ⑤ | 「今天」不额外挂徽章（不是每条都闪） | 0×0、display:none |
| ⑥ | 读屏不把阶段说成来源 | WorkBuddy/Trae/OpenCode/DeepSeek |

变异验证：把 `rail: true` 去掉 → 第 ①/③ 组红（图标退回 12px、aria 不含来源）；
把徽章底色改成 `background:none` → 第 ④ 组红（实色像素变成透明）。

## 三个坑

- **夹具里一有 wait/fail 就会自动展开**：窄条挂载后，`wait`/`fail` 会触发「自动展开」逻辑，
  `mount()` 必须先把那张卡片 `click()` 掉（`.dsh-pitwall-x`），否则量的是展开态。
  卡片此时带 `inert`，`page.click` 点不动，要 `page.evaluate` 里 `closest('[inert]')` 后直接 `dispatchEvent`。
- **窄条按「最急」排序，不按夹具顺序**：同档内按 `updatedAt` 倒序，夹具给的 `Date.now()` 毫秒会让最后一条排最前。
  测试里把 `updatedAt` 按索引递减 60s 铺平，断言用 `aria-label` 找位置，不写死下标。
- **徽章底色不能用 `getComputedStyle().backgroundColor` 判**：未读徽章是 `linear-gradient`，
  `backgroundColor` 恒为 `rgba(0,0,0,0)`。要读 `backgroundImage` 或直接量像素。

## 真机/成品图

- `_scratch/r165/rail-real.png`（232×1132）：10 颗点一屏，来源各不相同，像一排 app dock。
- `_scratch/r165/rail-el.png`、`full-rail.png`：单颗 8 倍与整条 4 倍，用来看徽章边。
- `_scratch/r165/hermes-rail.png`：与 Hermes 侧栏同框对照（同样的「图标 + 角标」语法）。
