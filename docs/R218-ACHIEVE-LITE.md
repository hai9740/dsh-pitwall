# R218 — 达成动画在默认 lite 档也激发（第 218 轮，先生反馈）

来源：先生「达成动画好像不会激发了」。

## 先查证：不是 R217 的锅

- R217 给紧凑行开了 `content-visibility:auto`；达成行（`done + unread`）判据里就不紧凑（`shouldCompactRow` 对 `done && unread` 返回 false），实测达成行 `cv=visible`，与 CV 无关。
- 对照实验（同一个刚完成的会话夹具）：
  - full 档：16 个动画 / 14 个 running，有 `.bio-ultra` + `.bio-burst`；
  - lite 档：1 个动画 / **0 个 running**，没有 ultra/burst 元素。

## 真因

`doneFresh = eff === 'done' && row.waitMs <= 90000 && fx === 'full'` —— 只有 full 档才生成达成特效。
而 R203 起默认档位就是 **lite**（活宿主实测 `data-fx="lite"`），所以默认配置下达成动画从来不激发。

## 修了什么（client.js 一行）

```
- const doneFresh = eff === 'done' && row.waitMs <= 90000 && fx === 'full'
+ const doneFresh = eff === 'done' && row.waitMs <= 90000 && fx !== 'off'
```

- `off` 档仍不激发（尊重用户主动关动画的意图）。
- lite 档的 CSS 里 `animation:none` 只作用于行自身的扫光/星点伪元素；
  `.bio-ultra` / `.bio-burst` 是独立子节点，不受影响，仍会跑一次性达成动画。
- **无限循环动画**（`bio-burst-loop`）：R218 时 lite 档仍 `display:none`；**R271 起改为在默认 lite 档也可见并常驻运行**（先生：「鱼的动画怎么不会一直循环放」），上限仍是 `loopIds` ≤3、只动 transform/opacity；`off` / 减少动态不渲染循环。

## 结果

lite 档复测：刚完成的会话 `data-fresh=1`、ultra/burst 都在、14 个动画 running；一小时前完成的会话不激发（90 秒窗口正确）；循环动画仍关。

## 验证

- 新增 `test/achieve-lite-r218.mjs` 6 条（PORT 9166）。
- 关联组：perf-default-r203 4 ✓、perf-r217 10 ✓、idle-pause-r199 7 ✓、acceptance 9 ✓。
- 同步改了两处旧口径的静态守卫（不改它们会预检失败）：`smoke.mjs` 的 doneFresh 正则（`fx==='full'`→`fx!=='off'`）、以及 9b6 段「lite 档不该有 bio-ultra」改成「lite 档也应有达成演出」；`audit.mjs` 的 doneFresh 变异用例跟着新判据仍然有效（37 项断言全有效）。

## 边界

- 达成动画仍只在**完成 90 秒内**激发（`waitMs <= 90000`），超时不算新达成 —— 这是原口径，没改。
- 要完全关掉动画仍可切 `fx=off`。
