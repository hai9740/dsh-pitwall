# 第 161 轮：列表可滚动（先生原话「增加可滚动的滑条功能」）

## 一、为什么改 —— 不是「没做滚动」，是「滚了也看不见」

改之前先量了真身（`_scratch/r161/probe-scroll.mjs`，40 条会话、760×640）：

| 量到的东西 | 值 |
|---|---|
| 渲染出来的行数 | **6 行**（40 条里只画 6 条）|
| `.body` 的 `scrollHeight / clientHeight` | **322 / 322（相等）** |
| `.body` 的 `overflow-y` | `hidden` |
| 设 `scrollTop = 200` | 还是 **0**（maxScroll = 0）|
| 派发 wheel | 不动 |
| 底栏 | `另有 34 · 展开` |

也就是说：**列表本身不是滚动容器**，行数按窗口高度砍（`rowsByHeight = floor((innerHeight-340)/44)`），所以永远刚好放得下、永不溢出。真正的毛病在「另有 N · 展开」——`MORE_BATCH = 10`，点一次多 10 行，可多出来的行比一屏高，`overflow:hidden` 把它裁掉：**既看不见，也滚不到**。用户点三下「展开」，后两批是彻底够不着的。

## 二、改法（三处，缺一处就滚不动）

### 1. `client.js` `.dsh-pitwall-body`
```css
.body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden; …}
```
- `flex:1 1 auto` + `min-height:0` —— **这两个缺一不可**。父级是 `display:flex;flex-direction:column` 的卡片，子项默认 `min-height:auto` 会拒绝收缩，于是内容多高就多高、永远不溢出（第 152 轮的同一个坑：声明了 overflow 却不滚）。
- `overflow-x:hidden`：只竖向滚，横向不许出现第二条滑条。

### 2. `.head` / `.hint` / `.foot` 加 `flex:none`
只让 body 参与伸缩。否则卡片到 `max-height` 时，表头和底栏也会被压扁（`flex-shrink` 默认 1）。

### 3. `rowLimit`：满宽/中间态不再按高度砍
```js
const rowLimit = mode === 'compact' ? Math.min(compactRowLimit(allRows), rowsByHeight) : MAX_ROWS
```
旧写法是 `Math.min(MAX_ROWS, rowsByHeight)`，注释写着「卡片封顶后如果还按固定 14 行，多出的行会被裁掉」——**那个前提是 overflow:hidden**。现在能滚了，前提消失，铺到 14 行、剩下交给滑条；超过 14 的仍由「另有 N · 展开」每批 10 条追加。窄档（compact 264px）不动：那里只有几条、不滚。

### 4. 滑条样式
```css
.body{scrollbar-width:thin;scrollbar-color:var(--pw-scroll-thumb,rgba(140,150,160,.42)) transparent}
.body::-webkit-scrollbar{width:8px;height:8px}
.body::-webkit-scrollbar-track{background:transparent}
.body::-webkit-scrollbar-thumb{background-color:var(--pw-scroll-thumb,rgba(140,150,160,.42));border-radius:4px;border:2px solid transparent;background-clip:padding-box}
.body::-webkit-scrollbar-thumb:hover{background-color:var(--pw-scroll-thumb-hover,rgba(140,150,160,.68));background-clip:padding-box}
```
`--pw-scroll-thumb` 定义在 `.dsh-pitwall-node`：`color-mix(in srgb, var(--dsw-alias-label-secondary,#8a8f98) 42%, transparent)` —— 从**二级文字色**派生，深/浅主题自己适配。**不写死 rgba 白**：浅色主题下白拇指等于没有。

> **坑（本轮真踩）**：拇指最初写成 `background: var(--pw-scroll-thumb, color-mix(…))` 简写。Chromium 把整条声明判成不可用，`cssText` 展开成一片空的 longhand（`background-image: ; background-position-x: ; …`），拇指**一点颜色都没有**。改成 `background-color` 单属性才生效。判断依据不是看代码，是把 `document.styleSheets` 里的 `cssText` 打出来看。

## 三、量到的结果

`test/scroll-body.mjs`（21 条，端口 9040）在 headless 里全绿：

| 断言 | 实测 |
|---|---|
| 40 条会话渲染 14 行（不是一屏 6 行） | 14 |
| body 真溢出 | `scrollHeight 706 vs clientHeight 431` |
| 设 `scrollTop=200` 真滚 | `0 → 200`（max 275）|
| **真滚轮** `mouse.wheel(0,240)` | `scrollTop 0 → 240` |
| 滚到底最后一行进视口 | `visible: true`（14 行）|
| 点「展开」追加后仍能滚到新底部 | 14 → 24 行，max 755，top 755 |
| 表头/底栏不被挤缩 | head 52px / foot 62px，foot 仍在卡片内 |
| 窄档仍按高度收 | 6 行（vs 满宽 14），`data-mode=compact` |

**两个量法上的坑（都写进测试注释了）**
1. headless Chromium 默认带 `--hide-scrollbars`，`offsetWidth - clientWidth` **恒为 0**，拿它当「滑条在不在」的判据必假红。测试改成从 `document.styleSheets` 里找 `::-webkit-scrollbar` 规则（宽 8px + 拇指用 `--pw-scroll-thumb`）。要看真滑条得去掉那个 flag：`chromium.launch({ignoreDefaultArgs:['--hide-scrollbars']})` → 实测 `offsetWidth-clientWidth = 10`（`scrollbar-width:thin` 在 Chromium 上给到 10px）。
2. **合成 `WheelEvent` 不滚**（不受信任事件不触发默认行为）。必须 `page.mouse.move()` 到列表中心再 `page.mouse.wheel(0,240)`。

## 四、成本：滚动容器到底多花多少

旧注释（`client.js` 原来那行）写着「注意别用 overflow:auto 去滚动补偿——实测滚动容器要多花约 15ms/帧（33ms vs 17ms）」。这句必须重新验，否则就是我拿旧结论糊弄。

`_scratch/r161/bench-scroll.mjs`：CDP `Performance.getMetrics`，各跑 3 秒，取 `TaskDuration` 增量 ÷ 墙钟。三档同一份代码、同一批会话，各跑 3 次：

| 配置 | busy% 三次 | 中位 |
|---|---|---|
| A 现在（`overflow-y:auto`，14 行）| 22.0 / 33.9 / 26.6 | **26.6%** |
| B 同 DOM 但 `overflow-y:hidden`（等于不能滚）| 26.2 / 27.2 / 31.5 | **27.2%** |
| C 旧口径（6 行 + hidden）| 27.2 / 22.3 / 41.6 | **27.2%** |

**结论：这三档在这台机器上测不出差别（中位 26.6 / 27.2 / 27.2，散布比差值大）。那条「15ms/帧」在本轮复现不出来**——大概率是旧版在「正在滚动的过程中」测的，本轮量的是静置。要不要更保守，就看先生真机用起来卡不卡；卡的话我有两条后路：把 `MORE_BATCH` 调小、或把默认行数从 14 降到 10。**不砍任何现有动画。**

## 五、验收

- 真机必须复核（`host-live-check` 判 `verified` 之后）：14 行、右侧细滑条、滚到底能看见第 14 行、底栏固定不动。
- 夹具截图：`_scratch/r161/out/scroll-top.png` / `scroll-bottom.png`（去掉 `--hide-scrollbars`，2 倍，可见滑条）。
