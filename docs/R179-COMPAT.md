# 第179轮：兼容性评审三条（明暗主题 / 极窄窗口 / color-mix 回退）

> 评审：`rev177-compat` 不达标 64 分，三条 mustFix。
> 结论：三条全部落地并有真挂载断言；**没有靠「声明了变量」过关**。

## 一、DSH 明暗主题

### 问题
`client.js` 全文件没有读取 `body[data-ds-dark-theme]`（grep 0 命中），`readSkin()` 对空值和旧值一律回落 deepseek，8 套皮肤卡面色全部写死深色。DSH 浅色主题下，看板仍是一块深色浮层，和 `docs/DETAIL.md`「颜色完全跟随 DSH 主题、深浅两主题验证过」相反。

### DSH 的真实机制（asar 源码实测）
- `DARK_ATTRIBUTE = 'data-ds-dark-theme'`
- `if (scheme === 'dark') body.setAttribute(DARK_ATTRIBUTE, '') else body.removeAttribute(DARK_ATTRIBUTE)`
- 浅色时属性**不存在**，所以选择器用 `body:not([data-ds-dark-theme])`。

### 实现
在 `client.js` 的 `SKIN:END` 之前加一层「浅色主题覆盖」：
- 通用：`body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"])` 重定义
  `--bio-void / --bio-surface / --bio-well / --bio-row / --bio-hair / --bio-ink / --bio-ink-2 / --bio-ink-3 / --bio-mint*`；
- 卡/窄条浅色底 `linear-gradient(160deg,#FFFFFF,#F7FAFF 46%,#EDF3FC)`，浅色描边与阴影；
- 8 套皮肤各给一组深色强调色（保证白底上 ≥ 4.5:1）：
  biotech `#16765C` / jade `#0E7A63` / cyber `#0B6E97` / deepseek `#2F4FD8` /
  safety `#5B7208` / patina `#8A4E1A` / night `#7A5410` / indigo `#345EA8`；
- 浅色装饰层 `opacity:.22`，标题/副标题改 `--bio-ink / --bio-ink-2`。

### 验证（`test/theme-adapt.mjs`，32 条）
对 8 套皮肤各起两次真挂载（深色带属性 / 浅色移除属性），量 computed style：
- 浅色标题必须是深墨：`rgb(22,33,58)`，相对亮度 `< .35`；
- 浅色标题对白底对比度 `16.00:1`（WCAG AA 4.5 门槛）；
- 卡片底色确实由深转浅，浅色 `linear-gradient` 含 `rgb(255,255,255)`；
- 强调色浅色比深色更深（如 deepseek `#2F4FD8` vs `#4D6BFE`、biotech `#16765C` vs `#7FD9B4`）。
- 截图：`_scratch/r179/light-deepseek.png`（344×396，浅色真挂载）与 `dark-deepseek.png` 对照。

## 二、极窄窗口不画残卡

### 问题
`modeOf` 在 `available < 200` 时仍返回 80px 宽的卡；compact 表头固定项约 250px，80–200px 会被裁掉一截，与 `CARD_MIN_W=200` 和「任何窗口宽度下都不会被裁」的承诺矛盾。

### 实现
- `modeOf()`：先算 `available`；`if (available < CARD_MIN_W) return 'rail'`。窄到放不下最小卡时回窄条，不画残卡。
- 渲染：新增 `const cardVisible = expanded && mode !== 'rail'`
  （`client.js` 主渲染，`railNode` 之前）；`railNode` 与 `cardNode` 的
  `data-active / aria-hidden / inert` 全部改读 `cardVisible`，避免展开态 + 极窄窗口时两套外壳同时 active。
- `booting` 冷启动占位加 `mode !== 'rail'`，否则极窄下会先画一张全宽加载卡。

### 验证（`test/compat-fallback.mjs`，10 条）
- 180px：active 节点是窄条，`hasCard=false`；
- 240px：仍退回窄条（侧栏收起最小 52 + 左右边距后只有 168px，放不下 200px 卡）；
- 280px：卡片 208px（≥200 且 ≤280）；
- 300px：卡片 228px（≥200 且 ≤300）。

## 三、color-mix 无回退

### 问题
`--pw-tint / --pw-tint-soft / --pw-tint-line / --pw-scroll-thumb` 全部由 `color-mix()` 生成，Chromium <111 时变量为 guaranteed-invalid → transparent，行底色、边框、焦点环、滚动条直接消失。原注释还写着「退化为 transparent 不影响可读」——这是错的。

### 实现
在 `.dsh-pitwall-node` 规则里，每条 `color-mix()` **之前**先声明实体色：
```css
--pw-tint:rgba(20,118,255,.14);
--pw-tint-soft:rgba(20,118,255,.07);
--pw-tint-line:rgba(20,118,255,.28);
--pw-scroll-thumb:rgba(138,143,152,.42);
--pw-scroll-thumb-hover:rgba(138,143,152,.68);
```
后面的 `color-mix()` 覆盖声明；老浏览器忽略 color-mix 时保留前面的 rgba。注释同步改成「这是回退，不是装饰」。

### 验证
`test/compat-fallback.mjs` 静态断言：
- 四条回退声明存在；
- `--pw-tint` 声明位置在 `var(--pw-tint)` 消费之前；
- `--pw-scroll-thumb` 声明位置在 `var(--pw-scroll-thumb` 消费之前；
- `color-mix(` 新路径仍在（不是把新能力删掉）。

## 四、测试基础设施
- `test/harness.mjs`：`openBoard` 默认给 `body` 加 `data-ds-dark-theme`，模拟 DSH 深色真实状态；
  浅色用例自己 `removeAttribute`。否则新浅色规则会让 80 组老测试全部换主题。
- `tools/test-all.mjs`：新增 `theme-adapt`、`compat-fallback` 两组到 SLOW。
- `tools/gen-test-table.mjs`：补两条 PURPOSE。

## 五、备注
- 本轮只做了**模拟 DSH 浅色主题**的真挂载（harness 移除属性），尚未在 DSH 主程序里切浅色主题实拍；真机当前是深色，切换会影响先生使用，留到先生允许时再验。
- 浅色截图里标题、副标题、行底、强调色都正常；无透白、无裁切。
