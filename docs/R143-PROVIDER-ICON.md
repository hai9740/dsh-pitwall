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
| 认来源的判据 | provider 自身是无图标渠道 → 直接用它；否则认 `model` 前缀，再认 `provider` id（第 144 轮修正见十三） |
| 覆盖的 9 个场景 | opencode-go / workbuddy / opendesign / trae-cn / bailian-token-plan / qwen / deepseek / auto(magpie) / qoder |
| 兜底 | commandcode → `CC`，minimax-cn → `MM`（**不编假 logo**） |
| 对比度 | 全部 ≥ 3.75，最高 6.66，极差 1.78 倍 |
| 发白占比 | 全部 ≤ 47%，最高的是 qoder 的 47%（透明底翻白环） |
| 断言 | `test/provider-icon.mjs` 26 条，51 组里最快 53s |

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

### 但「看得清」还不等于「认得出是哪家」：第二条变异揪出的漏

上面四条判据（尺寸 / 位置 / decode / 对比度 / 白底片）全部满足时，
**如果所有来源都拿到同一张图，六条会全绿，而屏幕上其实是 30 行一模一样的 logo。**
这不刺眼、不破版、不像 bug —— 恰恰是最难被注意的那种错。

所以加了一条形状指纹：把图标压成 12x12 的「有墨 / 没墨」掩膜，两两算不同格占比。

**第一版做错了**，记下来：我存的是「0..15 的绝对亮度格」，然后把 bailian 换成 deepseek 的图 ——
两两差只有 **1.22**（阈值 1.0 放行，测试仍绿）。
原因是 deepseek 带 `brightness(1.5)`、bailian 不带，**同一张图被滤镜拉成不同的亮度曲线**，
那个 1.22 量的是滤镜差，不是形状差。

改成二值掩膜后（每格只记「够不够亮」，阈值取本图峰值的一半），
同一个变异变成 **2.1%**、被 15% 的阈值抓住。残留的 2.1% 是 `brightness(1.5)`
把几个边缘格推过了阈值 —— 也就是「同图在不同滤镜下必然趋于 0，但不严格等于 0」。

正常六张图的两两不同格在 **24%~41%**，重复图接近 0 —— 15% 落在两者中间且离 0 很远。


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
- `test/provider-icon.mjs`：24 条（新增第 4 条「白底片」判据 + 形状指纹判据 + 修一条假绿）
- 证据图：`_scratch/r143/icons-8x.png`（9 个图标 8 倍逐个截图）、`all-providers.png`（11 行一屏）

## 十一、真机取证：不是「看起来有」，是数出来的

代码上线、重启、活宿主 `codeHash/clientHash` 双向对上之后（build `2026-12-03.06`），
从 DSH 主窗口实拍 1936x1176 一张（`live-06.png`）。问题来了：**怎么证明图标真的画出来了，
而且是「按来源画不同图」？** 肉眼只能说「好像有」，不能作数。

三次探针，前两次废掉，记下为什么：

1. **特征色数命中**（`probe-live-icons.mjs`）：取 9 个图标的量化特征色去截图里数。
   结果 `trae 71832 / magpie 63888` —— 这种七万级命中只可能是背景自己。
   trae / magpie / opendesign 的特征色都是灰调，和面板底色撞。**量的是「背景有多少灰」，不是图标。**
2. **行剖面**（`probe-live-rows.mjs`）：按行心统计彩色 / 白亮带，给出候选带但没和品牌对上。
3. **定位错两次**：环在 x88..98、图标在 x103..113（几何由 `getBoundingClientRect()` 给，不靠估）。
   第一次按「最亮块起点」找图标，x 在 81..125 之间乱跳；改在固定列 x100..118 数像素才稳。

**定案判据**（`live-icon-proof.mjs`）：在图标框里数「绿像素」(`g>r+18 && g>b+10 && g>70`)。
workbuddy 是绿色块，opendesigner 是深底白圈。数出来：

| 行 | 来源（活宿主 /state 实测） | 绿像素 |
|---|---|---|
| 了解并关闭此功能 684k | workbuddy/hy4flash-free | 84 |
| quotahud进化方案 2.43B | workbuddy/hy4flash-free | 84 |
| 优化车辆月度看板插件 223M | workbuddy/deepseek-v4.1-flash | 84 |
| 查找模型质量实时速度监控插件 3.53B | opendesigner/…flash-eco | **0** |
| 修复会话看板插件抖动Bug 3.16B | opendesigner/…flash-eco | **0** |
| today开发2026年11月18日 2.26B | workbuddy/hy4flash-free | 83 |

**workbuddy 4 行全 84/84/84/83（同图），opendesigner 2 行全 0（不同图），差 83.8。**
这就是「同一来源同一张图、不同来源不同图」的真机证据。
证据图：`_scratch/r143/live-icon-proof.png`（六行图标放大 12 倍 + 来源 + 绿像素数并排）。
原图模式：`_scratch/r143/live-06.png`。取数全用 Playwright 把 PNG 载进 canvas 读像素
（比 PowerShell `GetPixel` 快两个数量级，且逻辑是 JS 不是拼字符串）。

## 十二、还欠的

- `data-dim` 已删干净（CSS 规则 + 属性都清），`data-inv` / `data-bright` 各留一个真实用途
- 图标是 `aria-hidden`，名字由行 `aria-label` 承载 —— 读屏能听到「来源 · 模型」
- ~~未做（有意不做）：收起态窄条只有 14px 方点，塞图标会破坏「这是阶段灯不是来源」的语义~~ —— **第 165 轮已补上**：方点放大到 16px 画来源图标、阶段改挂右下角 7px 徽章，身份与阶段各占一层，见 `docs/R165-RAIL-PROVIDER.md`

## 十三、第 144 轮：测试全绿 ≠ 真机对

第 143 轮收口时 24 条断言全绿、真机证据也齐了。但我把**真机全部 29 种 `(provider, model)` 组合**倒进 `providerOf` 一一核对，发现两条判据错：

| 真机条数 | provider \| model | 第 143 轮画成 | 应该画 |
|---|---|---|---|
| 3 | `commandcode \| deepseek/deepseek-v4.1-flash` | 🐳 DeepSeek 鲸鱼 | `CC` 缩写 |
| 4 | `magpie \| commandcode/deepseek/deepseek-v4.1-flash` | 🐦 Magpie 鸟 | `CC` 缩写 |

**根因**：`commandcode` 是**渠道**，`deepseek` 只是它调用的模型家族。旧判据「先看 model 前缀」把模型家族当成了来源。
更值得记的是——第 143 轮我**已经撞见过这个 bug**：写夹具时 commandcode 被认成 deepseek，我当时把它的 `model` 改成空串绕过去了，测试就此全绿。
**测试绕过 bug ≠ 修好 bug。真机上那 7 条会话一直在画错图标。**

这也是 sigil 的盲点：它的 `PREFIXES` 里也有 `deepseek`、`commandcode` 同样不在任何表，所以不能拿 sigil 当「正确答案」——两个插件共用「mid 第一段 = 真来源」这个假设，对渠道类会话一起失效。

**修法**（`providerOf` 判据顺序）：
1. provider 自身在 `PROVIDER_MONO`（commandcode / minimax-cn）→ 它就是来源，直接用缩写，**排在前缀判定之前**
2. 网关前缀也查 MONO（`magpie || commandcode/...` → `CC`）
3. 其余不变

改完把真机 29 种组合重跑：**误认 0/29**。

**测试补法**：把 T8/T9 两条**真实 model**还原进夹具（`commandcode` 的 model 不再改空串），新增 ⑨ 组两条断言。
变异验证（把那两行改回 `undefined` = 旧判据）：direct 会话画出 DeepSeek 鲸鱼、经网关画出 Magpie 鸟，两条断言全红 `exit=1`；恢复后 sha256 逐字节一致。断言 24 → 26 条。

**留给下一轮的教训**：审计脚本 `_scratch/audit-providers.mjs` 从 `client.js` 括号平衡提取真实的 `providerOf` + 三张表来 eval（零复刻偏差），喂真机全部组合比对「实际 vs 期望」。这套「拿真机全量组合反查判据」的做法，比再写十条夹具更能抓「测试绕过的 bug」。
