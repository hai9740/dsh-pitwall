# R224 — 深海皮肤改版：DeepSeek 官网 CSS + dsh-go 雾蓝玻璃（第 224 轮，先生）

来源：先生「现在这种界面，这个亮色的质感不符合这个 DeepSeek 的这个设计元素。你去看看 DeepSeek 官方网站的这个 CSS 样式，然后去看一下 dsh go 这个设计样式，参考一下他们，我喜欢他们的风格，不喜欢现在这种亮面的风格。」

## 参考到的事实

### DeepSeek 官网 CSS（www.deepseek.com，2026-12-20 抓的 3 个 next CSS）

- `:root` 品牌：`--ds-color-bg-page:#f9f8f8`、`--ds-color-text-primary:#1e232c`、`--ds-color-text-primary-bluish:#152443`、`--ds-color-brand:#4d6bfe`、`--ds-color-brand-deep:#3a65c2`、`--ds-color-border-subtle:rgba(0,0,0,.06)`、`--ds-color-border-default:rgba(0,0,0,.1)`、`--ds-color-border-divider:rgba(0,0,0,.08)`
- 圆角阶梯：`--ds-radius-pill:100px`、`--ds-radius-card:24px`、`--ds-radius-panel:16px`、`--ds-radius-media:12px`、`--ds-radius-input:10px`、`--ds-radius-sm:8px`
- 字体 `--ds-font-body:"DM Sans",system-ui,...,"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`；`--ds-blur-glass:12px`；`--ds-shadow-card:0 0 0 1px #f1f5f9,0 2px 4px rgba(0,0,0,.05),0 12px 24px rgba(0,0,0,.05)`
- 首页：浅冷白地面 + 极淡蓝雾 + 很淡的方格，一块白雾玻璃 composer（头发丝描边、大圆角），蓝只作点睛。

### dsh-go（ccch1mneyyy/dsh-Go，app/lib/themes/palette.dart · surfaces.dart · shapes.dart）

「雾蓝玻璃 Mist Glass」：70% 中性面 / 25% 文字与细线 / ≤5% 强调色；浅色晨雾 `#EBF1FE→#F6F7FC`，
深色「深海石板」`#1D222C→#1B1C23` / night `#1C1F28` / nightContainer `#272C36` / paper `#E6E9F0` / paperMuted `#B6BBC5` / ruleDark `#343841`；
圆角阶梯 xs6 / sm10 / md14 / lg20 / xl28（卡片 14）；玻璃 = 半透明填充 + 发丝描边 + 顶边高光 + 轻外影。
「亮色不是靠发光」：没有彩色投影、没有大面积发光渐变。

### 当前暗色 DSH 官方令牌（design-platform.css，body[data-ds-dark-theme]）

bg-base `#151517` / bg-layer-1 `#232324` / bg-layer-2 `#2C2C2E` / card-fill `#212123`；label `#F9FAFB` `#CFD3D6` `#ADB2B8`；
border-l1 `rgba(255,255,255,.06)` / border-l2 `rgba(255,255,255,.12)`；`--dsw-alias-link`=#7AAAFF / deepseek-450=#5686FE。
**`--dsw-alias-brand-primary` 是白不是蓝**（不用）。当日 magpie 同口径：走 --dsw-alias-*，不另起一套色。

## 实际改动（client.js 的「深海」皮肤）

- 底色 token 全部换成 DSH 暗色真值：`--bio-void:#151517`、`--bio-surface:rgba(35,35,36,.86)`、`--bio-ink:#F9FAFB`、`--bio-ink-2:#CFD3D6`、`--bio-ink-3:#ADB2B8`、`--bio-mint:#7AAAFF`、`--bio-mint-soft:rgba(122,170,255,.14)`、`--bio-r-lg:14px`…
- 卡面：`radial-gradient(顶部 7% link 蓝微光) + linear-gradient(180deg, var(--dsw-alias-bg-layer-1,#232324) → var(--dsw-alias-card-fill,#212123) → var(--dsw-alias-bg-base,#151517))`，border 发丝，`inset 0 1px 0 rgba(255,255,255,.06)` 顶光 + 轻外影 `0 12px 32px rgba(0,0,0,.34)`。
- 旧亮面全删：旧蓝黑渐变(#0f172c→#03060e)、声呐环（`repeating-radial-gradient`）、`bio-brand::after` 圆环、`data-cur` 品牌蓝渐变+发光（改成 link 蓝淡染 + 2px 左轨）、旧 `--bio-mint:#4D6BFE`/`#2F4FD8`。鲸鱼水印 data SVG 在 R224 曾删，**R225 按先生「鲸鱼标可以保留」已恢复**（见 docs/R225-WHALE-BACK.md）。
- `::before` 改成**顶边 1px link 蓝水线**（`linear-gradient(90deg,transparent,var(--dsw-alias-link,#7AAAFF) 50%,transparent) top/100% 1px`，opacity .55）。
- 浅色：晨雾蓝纸面 `#EBF1FE→#F6F7FC`，文字 #1E232E / 强调 #3B5EAE（比深色深）；浅色外影轻量 12/24。
- SKIN_LIST：dot #7AAAFF / dot2 #5686FE / bg layer 渐变。
- 没改：布局/字号/功能/其他 7 套皮肤。

## 自测

新增 `test/dsh-official-r224.mjs` 17 条：旧色清零 / 令牌入场 / 14px 圆角 / 顶边水线+轻外影 / 深色层渐变 + label + 强调 / 浅色晨雾 + 深 ink + 深 accent。
既有 `skin-cycle` 旧深海断言按新设计更新（13 条）；`skin-contrast` `theme-adapt` `skin-texture-r189` `r194-polish` 全过。
