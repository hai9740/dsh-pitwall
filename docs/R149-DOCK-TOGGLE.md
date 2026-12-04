# 第 149 轮：一键左右贴边 + 图标 12px 可读性返工

> 一句话：表头多了个「换边」按钮，点一下面板从右贴变左贴（或反向），不用再翻右键菜单。

## 一、先生的原话

> 在面板增加一个快捷按钮，可以一键将会话面板调整到左边或者右边贴边

## 二、做了什么

| 层 | 改动 | 位置 |
|---|---|---|
| 图标 | 新增 `IconDock`：目标边竖线 + 指向它的箭头，按 `side` 反向 | `client.js` `function IconDock` |
| 按钮 | 表头刷新键之后、宽度键之前插一个 24×24 按钮，`data-side` 标当前边 | `client.js` 表头 JSX |
| 语义 | `title` 写「挪到左边（一键换边）」，`aria-label` 同步 | 同上 |
| 状态 | 点击 = 切对侧；**保留** `center` / `top` | `onClick` |
| 持久化 | 走既有 `writeDock`，刷新与重启都记住 | — |
| 样式 | 沿用 `-w` / `-rf` 的 24×24 三件套，hover / 焦点环 / 生物皮肤配色同步 | CSS 三处 |
| 词条 | `menuDockToggle` / `menuDockToLeft` / `menuDockToRight`（中英各一套） | 词条表 |

## 三、图标为什么返工（这一轮最值得记的一条）

第一版画的是「外框 + 实心块 + 箭头」三个图形元素 —— 语义上是齐的：框是窗口、块是面板、箭头是要挪去的方向。**实机上不像。**

真机截图 4 倍放大看，那个按钮的主视觉是个「星形/闪光」，认不出是换边。回到量化：

| 候选 | 图形元素 | 12px 墨迹 | 占比 |
|---|---|---|---|
| A（第一版） | 外框 + 实心块 + 箭头 | 96px | **37.5%** |
| D（最终） | 目标边竖线 + 箭头 | 44px | **17.2%** |
| W（现有宽度图标，对照） | 两条竖线 + 三角 | 52px | 20.3% |

A 的墨迹占比接近 D 的两倍。12px 见方只有 144 个像素，37.5% 意味着 54 个像素要承载三个元素的分界 —— 分界没了，就糊成一块方砖。

**教训**（和 `IconCaret` 第 127 轮那次是同一个）：**画图标前先算 12px 下还剩多少可见像素，别只想着语义齐全。** 已写进 `docs/DESIGN-SPEC.md` 第八节。

还量了两件事，用来确认 D 不会被认成隔壁的宽度图标：
- 与宽度图标的像素差：D 是 35/144（24%），F（实心厚边条）只有 22/144（15%）—— F 更接近宽度图标，所以没选 F。
- 双向交换箭头（⇄ 语言）G 版 43/144，可区分性最好，但 12px 下两条反向箭头会互相咬住，形不成清晰的「两个方向」。

## 四、测试怎么守住的

`test/dock-toggle.mjs`，23 条断言，五个维度：

| 维度 | 断言 |
|---|---|
| 存在与可点 | 在表头里、可见、24×24、有 `title` / `aria-label` / `data-side` |
| 点了确实换边 | 卡片几何真的从左到右（不是只改了状态位） |
| 方向正确 | 贴左时图标「竖线在右 · 箭头指右」，贴右时反过来 |
| **往返** | 再点一下必须回原位，且 `center` / `top` 仍保留 |
| 记住 | 写进 `localStorage`，重新挂载后仍在左 |

### 变异验证抓到的是**测试自己的漏洞**

把 `onClick` 里的 `side: dock.side === 'right' ? 'left' : 'right'` 写死成 `side: 'left'`（按钮变单向：挪过去就回不来）：

- 第一版测试：**19 pass / 0 fail**，`VERDICT=BAD-ASSERTIONS-DID-NOT-CATCH` —— 因为只点了**一下**，从 right 点成 left 恰好符合预期。
- 补四条往返断言后：同一变异 **20 pass / 3 fail**、`test-exit=1`、`VERDICT=GOOD-ASSERTIONS-CAUGHT-IT`，恢复后 sha256 逐字节一致（`RESTORE=EXACT`）。

**「点一下能换边」和「换边是往返的」是两件事。** 一个单向按钮看起来完全正常，只有点第二下才露馅。

### 左缘判据也踩过一次

第一版断言「卡片左缘 ≤ 60」判红，实测 62。真相是 `leftLine` 要让开左侧会话栏（`sidebarEdge` 兜底 52 + `EDGE` 10 = 62）。**红的是判据不是代码** —— 改成「≈ 会话栏 52 + 边距 10」且「在窗口左半边」。

## 五、踩坑记录

| 坑 | 真相 |
|---|---|
| `page.screenshot({clip})` 传 `{x,y,w,h}` | 报 `clip.width: expected float, got undefined`，必须 `{x,y,width,height}` |
| `page.evaluate` 里传函数 | 报 `Attempting to serialize unexpected value`；函数要在页面内定义 |
| 截图脚本输出目录 | `import.meta.dirname` 已含 `r149`，又拼了一次 `'r149'` → 成品落到 `_scratch/r149/r149/` |
| `_scratch/r149/` 里 import 测试桩 | 要写 `'../../test/harness.mjs'`（比 `_scratch/` 多一层） |
| 新测试组没登记说明 | `doc-health` 红：`测试清单 52 行 / 52 组，缺说明 1 行`，要在 `tools/gen-test-table.mjs` 的 `PURPOSE` 补一行 |

## 六、成品

- 代码：`client.js`（IconDock + 按钮 + 词条 + 三处 CSS）
- 测试：`test/dock-toggle.mjs`（新增，23 条），注册进 `tools/test-all.mjs` 慢组
- 文档：`docs/DESIGN-SPEC.md` 图标表加 `IconDock` 与「12px 只容许两个图形元素」；`docs/DETAIL.md` 停靠段落加「一键换边」
- 对照图：`_scratch/r149/r149/dock-D-vs-F-in-header.png`、`dock-DGHW.png`、`cands-12px-10x.png`
