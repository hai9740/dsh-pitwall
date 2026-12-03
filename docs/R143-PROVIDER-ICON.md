# 第 143 轮：会话行上的提供商图标

> 先生的原话（m04354）：「学习模型列表插件中获取的提供商图标，将对话的提供商图标以合适的尺寸显示到对话上合适位置。」
>
> 这份记录不是「我做了什么」的流水账，是**每个数是怎么量出来的、哪一步我先错了**。
> 审图的人最容易问的两句话是「你凭什么说它合适」和「这条断言凭什么有效」，
> 所以下面每一段都以「先量了什么 → 发现什么 → 因此改成什么」的结构写。

## 一、结论先摆

| 项 | 值 |
|---|---|
| 图标尺寸 | 12px（缩略行 10px） |
| 位置 | 阶段圆点与标题之间，行内不吃额外空隙（净代价 11px 标题宽） |
| 认来源的判据 | 先认 `model` 前缀，再认 `provider` id，两者都不认得就给两字母 |
| 覆盖的 9 个场景 | opencode-go / workbuddy / opendesign / trae-cn / bailian-token-plan / qwen / deepseek / auto(magpie) / qoder |
| 兜底 | commandcode → `CC`，minimax-cn → `MM`（**不编假 logo**） |
| 对比度 | 全部 ≥ 3.75，最高 6.66，极差 1.78 倍 |
| 发白占比 | 全部 ≤ 47%，最高的是 qoder 的 47%（透明底翻白环） |
| 断言 | `test/provider-icon.mjs` 23 条，51 组里最快 46.9s |

## 二、为什么「先认 model 前缀」不是多余的一步

`/state` 回来的 `entry.model` 长这样：

```
{ provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' }
{ provider: 'magpie', model: 'trae-cn/deepseek-v4.1-flash-max' }
{ provider: 'magpie', model: 'bailian-token-plan/deepseek-v4.1-flash-1017' }
```

`magpie` 是网关，**后面那个前缀才是真来源**。只看 `provider` 的话，
本机 303 行里会有一大片全画成同一只鸟。这不是推测 —— 真机 `/state` 拔下来数过：
「正在跑」4 行是 `trae-cn ×3` + `opendesigner ×1`，它们 `provider` 全是 `magpie`。

反过来，`workbuddy` / `qwen-token-plan-cn` / `deepseek-official` 这类**没有 model 前缀**，
`provider` 本身就是品牌，所以第二步要认 `provider`。

**第三档**：`commandcode` / `minimax-cn` 没有官方图标。这时给两字母缩写，
和 sigil 自己的 mono 兜底同一个做法 —— 编一个假 logo 比给缩写糟得多。

## 三、我先错的一次：把「层级倒挂」判错了

第一版我用不透明像素算亮度，得出 opencode / trae「和标题一样亮 235.9」，
以为图标压过了标题。**这个算法漏了一步：没把图标合成到面板底色上**。
补上合成后实为 39% / 36%，本来就合适。

记下来是因为这个错误很容易再犯：量「图标在深色面板上多亮」，
必须先把它的透明区域填成面板底色，否则算的是「图标自己的色」而不是「它在屏幕上的色」。

## 四、真问题一：qoder 原样等于隐形

`qoder` 是「透明底 + 黑线」。合成到面板底后墨迹亮度 −6% —— **比底还黑**，等于没画。

修法只有翻转：`invert(1) brightness(1.05)`，落地后 4.71。

## 五、真问题二：magpie 原来是白底方块，把图标修成了隐身

magpie 我当时用的是 `icons-raster/magpie.png`（32x32 白底方块 + 黑鸟）。
怕它刺眼，给它加了 `brightness(.7);opacity:.85`，量出 40% 以为对了。

**错在只看了一个数字。** 那个 40% 是「整张图」的平均亮度，
白底方块被压暗后仍然是**一块**，不是线条。翻回去看真的图：白底方块压在深色面板上，
像贴了一张便签纸。

真正的解不是调滤镜，是**换素材**。`dsh-model-sigil-src/icons-svg/magpie.svg` 一直放着没被用过：

```
viewBox="0 0 44 44"   path: 1   rect: 0   circle: 0   根标签无 fill
```

单条 path 的线稿鸟，**没有白底**。换上以后发白占比从 76% 降到 22%。

## 六、这个教训变成了两条断言

「对比度」只防「太暗」，防不了「太亮」——
把 magpie 的压暗去掉，对比度反而从 3.83 涨到 **7.81**，因为白底方块把「底色」换成了它自己的白底，
算式更「合格」了。所以另加一条只针对面积的判据：

**在页面里算饱和度**（`mx = max(r,g,b)`、`mn = min(r,g,b)`、`sat = (mx-mn)/mx`），
只把「亮 + 无彩」（`v > bgL + 0.10 && sat < 0.12`）算作发白块。

为什么不是简单的「亮块占比」：workbuddy 是一块**饱和绿底**（67% 都亮，但它是品牌色，看着舒服）；
magpie 是一块**白底**（76% 都亮，几乎无彩）。差在饱和度，不在亮度。

实测：opencode 0% / qoder 47% / magpie 22% / deepseek 0% / workbuddy 3% / bailian 0%。

## 七、这条断言真的有判别力（变异测过）

按行索引把 magpie 换回旧的白底 PNG，先确认 sha256 变了，再跑：

| | 对比度 | 发白占比 | 第 1 条 | 第 4 条 |
|---|---|---|---|---|
| 线稿版（当前） | 5.47 | 22% | ✅ | ✅ |
| 白底 PNG（旧） | **7.81** | **83%** | ✅ 仍绿 | **✗ 红了** |

对比度变高、新判据变红 —— 正好证明两条量的是不同的东西，缺一条就漏。

恢复后 sha256 与变异前逐字节一致。

## 八、12px 这个数是怎么定的

行内没有免费空隙。量下来：图标净吃 **17px 标题宽**（≈1.3 个汉字），
所以用负边距把两侧 gap 各收回一点：`8(多出的那个 gap) + 12 - 4 - 5 = 11px`。

缩略行只有 20px 高、标题 11.5px，12px 图标会比字还抢眼 → 收到 10px。

## 九、dpr 必须与测试一致（踩过）

同一个墨色 `#8fa79a`：

- 3 倍 dpr 下量出 **4.14**
- 1 倍 dpr 下量出 **3.23**

取样密度变了，抗锯齿的稀释程度就变了。所以调参脚本必须和 `test/provider-icon.mjs`
用同一个 `deviceScaleFactor: 1`，否则调出来的墨色装回测试里会掉档。

magpie 最终定 `#e6edf3`（1x 实测 5.47），与 opencode 5.19 / workbuddy 6.66 同档。

## 十、这一轮留下的东西

- `client.js`：`PROVIDER_IMG` 9 个 data URL、`providerOf()` 三档判定、`ProviderIcon`、4 条 CSS 规则
- `test/provider-icon.mjs`：23 条（新增第 4 条「白底片」判据 + 修一条假绿）
- 证据图：`_scratch/r143/icons-8x.png`（9 个图标 8 倍逐个截图）、`all-providers.png`（11 行一屏）

## 十一、还欠的

- `data-dim` 已删干净（CSS 规则 + 属性都清），`data-inv` / `data-bright` 各留一个真实用途
- 图标是 `aria-hidden`，名字由行 `aria-label` 承载 —— 读屏能听到「来源 · 模型」
- 未做：图标在**收起态窄条**上的显示（那处只有 5px 圆点，没有图标位）
