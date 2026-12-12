# R174 主题皮肤：深海（DeepSeek 品牌皮）+ 八套补纹理

## 先生的要求

1. 原版主题皮肤不好看，重新设计，不符合 DeepSeek 风格。
2. 把皮肤主题改得更有心意。

## 结论

- **原版灰色皮肤不再作为菜单项存在**。菜单第一格改为「深海」，它是 DeepSeek 品牌皮肤：深海蓝黑底、品牌蓝 `#4D6BFE`、蓝发丝边、右下角静态声呐环。
- 老用户浏览器里存的 `dsh-pitwall:skin = none` 在打开时**自动升级为深海**，不会继续停在先生嫌丑的灰底上。
- 另外七套皮肤全部补了各自 themes 的静态纹理，不再是「同一种深色玻璃只换颜色」。

## 深海的设计

| 项 | 值 |
|---|---|
| 背景 | `linear-gradient(160deg, rgb(15,23,44) 0%, rgb(8,13,28) 46%, rgb(3,6,14) 100%)` |
| 主强调色 | `#4D6BFE`（DeepSeek 品牌蓝） |
| 次强调色 | `#8FA3FF` |
| 文字 | `#EAF0FF` / `#9AA8C8` / `#5C6A88` |
| 圆角 | 12 / 9 / 6 px |
| 装饰 | 右下角 `repeating-radial-gradient` 声呐环 + 顶部蓝色柔光 + 底部一根 1px 蓝线 |

深海是纯 CSS：零图片、零动画、零额外 DOM。信创弱机上不会多一帧合成。

## 八套皮肤与纹理

| 菜单 | 键 | 纹理 |
|---|---|---|
| 深海 | `deepseek` | 声呐环 + 蓝色柔光 |
| 薄荷 | `biotech` | 培养皿点阵 |
| 深绿 | `jade` | 玉石细纹 |
| 赛博 | `cyber` | 扫描线（原有） |
| 安全 | `safety` | 黄黑警示条（顶部） |
| 铜绿 | `patina` | 氧化斑 |
| 夜巡 | `night` | 星点 + 地平线 |
| 靛蓝 | `indigo` | 蓝图纸格 |

全部纹理都是 `::before` 的静态 CSS 渐变，不抢正文阅读。

## 兼容与测试

- `readSkin()`：`none` → `deepseek`（老值自动升级）；`neutral` 是**测试专用**内部键，只在夹具里用来要无皮肤的中性布局，真实菜单里选不到。
- `test/skin-cycle.mjs`：33 条断言，覆盖 8 格顺序、色点、逐项落盘、深海三要素、旧 `none` 自动升级。
- `test/visual-skins.mjs` / `test/cyber.mjs`：皮肤独有标识互不串。
- 截图证据：`_scratch/r174/skins-8.png`（1500×976，八套总览）、`_scratch/r174/skins/deepseek.png`（696×840，深海单卡 2x）。

## 回退

改回旧菜单：把 `SKIN_LIST` 首项换回 `{ key: 'none', labelKey: 'skinNone' }`，并删掉 `readSkin()` 里的 `none → deepseek` 升级分支即可。CSS 变量与纹理都是新增块，可按 `R174` 注释整段移除。
