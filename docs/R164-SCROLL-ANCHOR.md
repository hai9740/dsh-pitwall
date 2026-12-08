# 第 164 轮：滚到中间时，别把正在读的那一行顶走

## 一句话

`overflow-anchor: none` 是第 46 轮为位移动画关掉的，关掉之后浏览器不再替我们钉住视野；
于是轮询来了一条新会话、它插在当前这行上面时，整块内容下移一行，用户正在读的那行就跳了。
本轮把锚点自己记起来：滚动时存「顶部第一条可见行的 id + 相对偏移」，行集一变按差值把 `scrollTop` 补回去。

## 先复现，再改

夹具：40 条会话（`s0..s2` 失败、其余 idle），视口 760×640，满宽 14 行。

```
滚到 scrollTop = 150（max 275），视口顶部是「会话 3」（top = −27）
推一条最新会话 fresh（idle 档 → 插在 idle 档最前）
修复前：scrollTop 仍 150，视口顶部变成「会话 2」→ 内容整体下移 48px，正在读的那行跳走
修复后：scrollTop 150 → 198，视口顶部仍是「会话 3」，top 仍是 −27
```

为什么浏览器不自己处理：`client.js` 的 `.dsh-pitwall-body` 上有 `overflow-anchor: none`
（第 46 轮加的，位移动画要它），浏览器因此完全不做滚动锚定补偿。

## 改法

1. 行上补稳定身份：`'data-rowid': row.id`（渲染在 `client.js` 的行属性段）。
2. `syncAtGroup`（滚动监听）里顺手记锚点：

```js
anchorRef.current = { id: idAttr, top: Math.round(rect.top - boxTop) }
```

（`scrollTop <= 2` 时清空 —— 在顶部不需要锚点。）

3. 一个 `useLayoutEffect` 同时管两条纪律（挂在 `const rows = pinRows.concat(restRows)` 之后）：

```js
if (keyPrev !== contentKey) {          // ① 换了内容：回顶部（第 163 轮）
  box.scrollTop = 0; setAtGroup(''); setFarScrolled(false); anchorRef.current = null; return
}
if (sigPrev === '' || sigPrev === rowsSig) return
if (anchor === null || box.scrollTop <= 2) return
const drift = (el.getBoundingClientRect().top - box.getBoundingClientRect().top) - anchor.top
if (Math.abs(drift) >= 1) box.scrollTop = box.scrollTop + drift   // ② 同内容行集变了：钉住
```

`contentKey = search│filter│showAll│mode`，`rowsSig = rows.map(r => r.id).join(',')`。
上一轮那个 `useEffect` 因此整段下移到 `rows` 之后（依赖数组在渲染期求值，`rows` 声明在后面会 TDZ）。

## 为什么判据不能量「第一条可见行」

第一版测试就栽在这里：新会话插在锚点上面时会露出半截（bottom 已进视口、top 在视口上方），
「第一条可见行」当场换人，测试报红但视线其实没动。改成**按 id 量那一行**：

```js
document.querySelector('.dsh-pitwall-row[data-rowid="' + rid + '"]')
```

## 测试（`test/scroll-anchor.mjs`，14 条）

| 断言 | 内容 | 实测 |
|---|---|---|
| A1–A2 | 能滚到半截；视野顶部那条是 idle 行（不是最前三条失败） | top=180、id=s3 |
| A3–A6 | 新会话插入后：行数/可滚量不变、锚点行仍在原位（±2px）、`scrollTop` 补了正好一行（Δ48）、新行确实插在锚点上面 | s3 18→18、180→228 |
| A7 | 新会话真的进了列表（不是靠不刷新糊过去） | — |
| B1–B2 | 本来在顶部：`scrollTop` 保持 0，新会话直接进视口 | 0→0、visible=true |
| C1 / D1–D2 | 换搜索 / 换筛选仍必须回顶部（第 163 轮不退化） | 150→0 |
| E1 | 切窄档不崩、`scrollTop` 不为负 | rows=14 |
| F1 | 连续来 3 条、锚点行被挤出列表时不崩、不甩回顶部 | 200→302 |

## 变异验证（两侧都试）

| 变异 | 结果 |
|---|---|
| 去掉补偿（`box.scrollTop = box.scrollTop + drift` → `void drift`） | **A4 / A6 红**（s3 18→66、Δ0），其余全绿 —— 有判别力 |
| 让内容复位失效（`if (keyPrev !== contentKey)` → `if (false)`） | **C1 红**（150→54）—— 说明「换内容回顶部」这条纪律也被守着 |

两次变异都先核 `Get-FileHash` 变了才跑，跑完 `Copy-Item` 还原并复核 sha256 一致。

## 锚点不能只靠 scroll 事件记 —— 弱机上它会迟到
第一版只在 `scroll` 监听里记锚点。满核压测（六核占满 + 三十个并行浏览器）时，
全量里偶发 `s3 12 → 66`、`scrollTop 180 → 180（Δ0）`：一行都没补。原因是主线程被占住，
`scroll` 事件迟迟不派发，等新会话进来时 `anchorRef` 还是 `null`，整段直接 return。
修法：把记录抽成 `recordAnchor(box)`，**除了 scroll 之外，再加一个无依赖的
`React.useEffect(() => { recordAnchor(bodyEl.current) })`**，每次提交后补记一次
（代价只是一次 `querySelector`）。改完压满六核跑 12 页 ×2 轮 + 测试连跑 3 次全绿。

## 判据必须用布局坐标，不能用 rect —— 这一条是靠「机器一忙就红」逼出来的
第一版实现记的是 `getBoundingClientRect().top - box.top`。单跑 8/8 全绿，可 ship 的全量里
（六核并行、机器压满）**同一段代码报 `s3 12 → -9`、`Δ75`**，另一次压测报 `12 → 18`（差 6px）。
真因：行的重排是靠 **transform 过渡**做的（`.row{transition: …, transform var(--pw-dur-2)}`），
动画途中 `getBoundingClientRect()` 把正在飞的 transform 也算进去，于是量到的位移是 75/42 而不是真实的 48。
修法：**记录与补偿都改用 `offsetTop`（布局位置，不含 transform）**；
测试端 `posOf()` 也改成 `offsetTop − scrollTop`，否则断言量的是「动画途中」的假值。
改完压 6 核连跑 4 次、每次 14 条全绿。

## 顺带记下的四个环境事实

- 排序是**先按档位、同档内粘住上次次序**（`client.js:5414` 一带），新行在 idle/run/done 档放本档最前。
  所以「新会话」不一定在第一行 —— 夹具里 `s0..s2` 是失败档，永远在最前。
- headless 里 `--hide-scrollbars` 让滑条占 0 布局宽 → **滑条视觉/占宽类断言在 headless 不可信**
  （本轮探针 B 实测三种状态下 `bodyClientW` 恒为 342，得不出任何结论，故没有据此改代码）。
- 面板是 fixed 覆盖层 + 宿主 `html{overflow:hidden}`，滚动穿透（scroll chaining）在本机不成立，
  故**没有**加 `overscroll-behavior: contain`（探针 A 实测面板滚到底后窗口与背景都不动）。
- **新测试挑端口要连「别人的偏移」一起避开**：本轮先把 `PORT` 定为 9051，全量里
  `doc-health` / `port-map` 报「scroll-anchor × two-tools-agree 都占 9051」—— 因为
  `two-tools-agree` 把 9050~9056 全用了（9050/9051/9052/9053/9054/9055/9056）。
  更要紧的是：**同端口跑起来的两组会互相喂数据**，于是本组 A4/A6 以「Δ75、锚点 −9」假红，
  单跑 8/8 全绿（`_scratch/r164/repeat-anchor.mjs`：每次 Δ48、off 18→18）。
  教训：新组端口别只看 `const PORT = N` 唯一，要跑一遍 `test/port-map.mjs`。
