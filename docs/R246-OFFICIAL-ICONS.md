# R246 — 供应商图标改用官方原始素材（替换 R245 自绘图标）

先生 2026-12-25：「商汤小浣熊和蚂蚁数科 的图标是错误的你用的emoji？你没听清楚我要求吗？必须用官方的。」

R245 用自绘近似 SVG（橙色卡通浣熊、蓝色线条蚂蚁等）——不合格。R246 把 R245 新加的 7 枚图标全部换成官方原始素材：**原始文件字节原样 base64 嵌入**，不再绘制任何图形；原有 9 枚与全部映射/名称不变。

## 来源与校验（SHA-256 为嵌入前官方源文件）

| key | 供应商 | 官方素材 | 来源 | 源文件 SHA-256 | 处理 |
|---|---|---|---|---|---|
| `raccoon` | 商汤小浣熊 | 96×96 PNG（透明底深蓝浣熊脸+白描边，magpie `plate:dark`） | magpie 官方仓库 `packages/page-model-pricing/page/channel-logos.js` → `CHANNEL_LOGOS.raccoon.src`（`source: https://xiaohuanxiong.com/`）；issue #2740 要求小浣熊自己的图标 | `05c3f9a63ba6864d11e259e0b7bea456ea7a4a306f47ca7032e4c890ce0840be` | 原字节 `data:image/png;base64`，5505 bytes |
| `dtmaas` | 蚂蚁数科 | SVG（AntGroup 官方渐变） | 官网 `https://maas.antdigital.com/favicon.svg` 实际下发的 `mdn.alipayobjects.com` SVG | `9b3efb867cdf5df7d215000660155f568fc099153857a0ee91bdae4f0c310bfc` | 原字节 `data:image/svg+xml;base64`，2461 bytes |
| `glm` | 智谱 GLM | SVG（含官方色 `#3859FF`） | magpie `packages/free-tokens/page/brand/zhipu-color.svg` | `8174e65ff71647d5c705c920c953a82bd723d9e3e42887bdd4ffc9dfe51207a0` | 原字节 |
| `hy4` | 腾讯混元 Hy4 | SVG（含官方蓝 `#0055E9` 等） | magpie `packages/free-tokens/page/brand/hunyuan-color.svg` | `510e7bb438506b5aadfaf8b9551d1606efd5b4171161a64a64204c72a453658a` | 原字节 |
| `kimi` | 月之暗面 Kimi | SVG 官方路径（`<title>Kimi</title>`） | magpie `packages/chat/chat/icons/models/kimi.svg` | `ed08131b46acf70e6e2144eceb775e74098b58ea65fa21eaee04be7b05cfe63b` | 仅 `currentColor`→`#8A8F98`，path 原样 |
| `claude` | Anthropic Claude | SVG 官方路径（`<title>Claude</title>`） | magpie `packages/chat/chat/icons/models/claude.svg` | `365a70a7eb3956d9b9a96086058ebe04e1dbd8e291a756ad964e8a283fbd6d38` | 仅 `currentColor`→`#D97757`，path 原样 |
| `gpt` | OpenAI GPT | SVG 官方路径（`<title>OpenAI</title>`） | magpie `packages/chat/chat/icons/models/openai.svg` | `a595df6b423920c67a7f8f73c063e4bfb72d415948097b6cac063a2366bb5186` | 仅 `currentColor`→`#10A37F`，path 原样 |

说明：Kimi / Claude / OpenAI 在 magpie 里是 `fill="currentColor"` 的单色官方矢量；作为 `<img src="data:image/svg+xml...">` 不会继承页面颜色，未固定时会默认渲染成黑色、深色主题不可见。因此只把颜色值固定为可读色，**矢量路径一个字符未改**——把固定色换回 `currentColor` 后与 magpie 源文件 SHA-256 完全一致（测试逐枚验证）。

## 测试

- 新增 `test/official-icons-r246.mjs`（纯离线、不占端口）：逐枚解码 `PROVIDER_IMG` data URI 与官方源字节/SHA-256 对比；raccoon 为真实 96×96 PNG 且非 SVG 自绘；dtmaas 含 `<title>AntGroup</title>`；glm/hy4 官方品牌色；kimi/claude/gpt 去色还原后与源哈希一致；旧 R245 自绘特征色/路径全部清除；16 枚 data URI 两两不同、原 9 枚齐全。
- `test/provider-icons-r245.mjs` 只改第 3 条 MIME 断言：小浣熊允许 `data:image/png;base64`（原先错误假设所有新图标都是 SVG），其余 20 条不动；窄版 A 层 12px / B 层 10px 真解码、位置、行高、读屏名照常验证。
- 回归：`official-icons-r246`、`provider-icons-r245`、`provider-icon`、`compact-row-r239`、`no-head-r240`、`workspace-label-r243`、`perf-r216`（rules 949<950）、`hooks-order-r232`、`audit` 37/37、`meta`、`port-map`、`doc-health`。
