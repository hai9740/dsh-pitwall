# R188 三个真实交互缺陷

## 为什么做

第 185 轮十人评审的产品/交互清单里，有三条不是“审美”，而是按得下去会出错或会丢反馈的硬缺陷：

1. 行内「允许 / 拒绝」两颗 18px 按钮，看上去中间有 3px 空隙；实际 `::before` 各向左右外扩 3px，两枚 28×28 的命中区在空隙里重叠 7px。点「允许」的右缘会落到「拒绝」上。
2. 在列表底部右键「置顶」，行被搬到顶部，但 `scrollTop` 不动 —— 用户眼前什么都没变，像按钮坏了。
3. 搜索/筛选把周期组强制展开时，组头仍按 `collapsible: true` 渲染；点它不会收起（因为 `periodFilterActive` 会再展开），却会静默改写持久化的 `period-group` 偏好。

## 怎么修

### ① 命中区只在各自外侧扩

视觉尺寸、字号、3px 间距全部不动。两颗按钮的伪元素改成不对称：

```css
.${PREFIX}-ans .${PREFIX}-ansy::before{inset:-3px 0 -3px -6px}
.${PREFIX}-ans .${PREFIX}-ansn::before{inset:-3px -6px -3px 0}
```

实测：视觉 gap 仍为 3px；允许击中区 24×24（636..660），拒绝 24×24（663..687），overlap 0px。修复前同为 28×28、overlap 7px。

### ② 置顶后回到列表顶部

置顶项一定 prepend 到 `pinned` 首位，也就是列表第一行。置顶后等 React 提交完成（首行 `data-rowid` 真的变了），把 `.dsh-pitwall-body` 的 `scrollTop` 置 0，并把焦点交给新首行。用轮询等提交，不猜固定延时；取消置顶不滚动。

实测：列表原本 `scrollTop=174`（到底）→ 置顶后 `scrollTop=0`，目标行 `rowIndex=0`、完整落在视口内。

### ③ 强制展开时组头不是按钮

`buildRows` 里 `collapsible` 改成 `!periodFilterActive`：搜索/筛选期间组头 `role=presentation`、无 `data-fold`、无 `tabindex`、无 `aria-expanded`；清空搜索后恢复可折叠，原手动折叠状态不丢。

## 测试

新增 `test/interaction-r188.mjs`，6 条断言：

1. 允许/拒绝都有 ≥24×24 命中区；
2. 两枚命中区不相交；
3. 夹具里列表确实在底部；
4. 置顶目标行滚进视口且成为第一行；
5. 搜索期组头不是可操作按钮；
6. 全程无 pageerror。

修复前实测 ①b overlap=7px、②b 行不可见 → 2 条红；修复后 6 条全绿。`test/period-fold.mjs` 的搜索断言同步改为“强制展开且组头不可点”，21 条全过。

## 影响面

- `client.js`：三处小改（CSS 两条、置顶动作、周期组 collapsible 表达式）。
- 未改宿主协议、未改布局宽度/行高、未改皮肤变量。
- 相关回归：`actions` 25 条、`menu-a11y` 16 条、`menu-fit` 13 条、`menu-keyboard` 9 条、`pin-visible` 18 条、`rename` 18 条、`period-fold` 21 条、`period-cap` 9 条等全部通过。
