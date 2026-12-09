# 第 166 轮：窄条一排画不下时，不许悄悄吞掉

## 一句话

收起态窄条一排最多画 10 个槽位，第 11 条起原来被 `picked.slice(0, 10)` **无声丢弃**——
主数字可能写着「12」，下面只有 10 颗点，看的人没有任何线索知道少了两条。
本轮把最后一格改成「＋N」芯片：**9 颗会话点 + 1 颗告示**，N = 没画出来的条数，点它展开面板。

## 为什么先做这个

第 165 轮把方点换成来源图标后，窄条从「一排同色点」变成了「一排品牌图标」，
一眼能认出谁是谁；但**排面本身没有变宽**——44px 窄条还是只放得下一列 10 颗。
12 条要你管时（比如 8 个班组同时交件），最后两条在界面上完全不存在，
而顶部红色数字仍写着 12。这是「说的和画的不一致」，比画得丑更严重。

## 改法（`client.js`）

1. 顶层常量（`client.js:96`）：

```js
const RAIL_MAX_DOTS = 10
```

2. 选取逻辑（`client.js:9055` 起）：先按原有顺序取满，再决定要不要留最后一格：

```js
const over = picked.length > RAIL_MAX_DOTS
const shown = over ? picked.slice(0, RAIL_MAX_DOTS - 1) : picked
const hidden = picked.length - shown.length
const dots = shown.map(function (r) { ... })
```

3. 芯片本身（不是会话，只说一件事）：

```js
dots.push(h('button', {
  key: 'rd-more', type: 'button',
  className: PREFIX + '-raildot ' + PREFIX + '-railmore',
  'data-dot': 'more',
  title: t('railMoreTip') + '（' + hidden + '）',
  'aria-label': t('railMoreAria') + '（' + hidden + '）',
  onClick: (event) => { event.stopPropagation(); toggle() },
  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') e.stopPropagation() },
}, '+' + hidden))
```

4. 样式：16px 和方点同尺寸、虚框、灰字；hover 变薄荷色提示可点。
   虚框是故意的——**长得像会话就会点错**（点方点是切会话，点芯片只是展开面板）。

## 判据与测试（`test/rail-overflow.mjs`，12 条）

| 组 | 内容 | 实测 |
|---|---|---|
| ① | 12 条：主数字 12、槽位 10、最后一颗是「＋3」 | 12 / 10 / `+3` |
| ② | 前 9 颗仍是真会话（8 等我 + 1 失败，失败没被全挤掉） | `wait×8, fail` |
| ③ | 芯片不是会话：无来源图标、无阶段徽章 | img=false / badge=false |
| ④ | 同尺寸 16×16、横向中心与方点对齐 | 16×16 / cx 84 = 84 |
| ⑤ | 虚框、读屏名说「还有 3 条」且不冒充会话 | dashed / 含「3」「点开」无「·」 |
| ⑥ | 点芯片 / 键盘 Enter 都只展开面板 | cardW 344 / x 可见 |
| ⑦ | 边界：正好 10 条不画芯片（最后一条真会话不许被挤掉） | 10 颗全 wait，无芯片 |
| ⑧ | 边界：4 条不画芯片 | 4 颗，无芯片 |

变异验证：把 `picked.length > RAIL_MAX_DOTS` 改成 `false` → 6 条红（槽位 12、无芯片），还原后全绿。

## 两个坑

- **不能把芯片算进 10 颗里再切**：先 `slice(0, 10)` 再替换最后一颗会得到 9 颗真会话 + 1 颗芯片，
  和「正好 10 条」时 10 颗真会话不等长。必须按「留一格」先减一。
- **芯片要自己吃掉 Enter/Space**：node 级 `onKeyDown` 会把它们 `preventDefault + toggle()`，
  Tab 到芯片按 Enter 会变成「展开面板 + 焦点掉回 body」；方点第 165 轮踩过同一个坑。

## 成品

`_scratch/r166/rail-overflow.png`：12 要你管（8 等 1 败可见 + 3 条未画）→ 顶部 12、下面 9 颗真点 + `+3`。
