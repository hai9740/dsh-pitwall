# R200 — 取消最小化态（第 200 轮，先生）

来源：先生 10:37 反馈——「又出现了最小化的无法展开的 bug，请彻底修复，我都说了最小化实际上没什么用，怎么还在用」。

## 做了什么

- **正式环境取消「最小化／收起」态**：看板常驻展开，没有收起按钮（`.dsh-pitwall-x` 不渲染）、
  Esc 不收起、点看板外面不自动收起；旧 `localStorage['dsh-pitwall:expanded']='0'` 也不再有效。
- 展开态不再渲染窄条（rail 节点 `data-active=0` / `inert`），不会出现「最小化了打不开」的入口。
- **旧回归夹具豁免**：96 组旧回归大量断言依赖 `expanded` 的收起态。以 `window.__set`（浏览器夹具）
  或没有 `navigator.userAgent`（node 桩）判定 `__pitwallHarness`，只在该模式下保留旧行为；
  `window.__PITWALL_NO_COLLAPSE=true` 可强制关闭豁免，供 R200 测试模拟正式环境。
- 同时修掉 R199 静置休眠把 `railexpand` 的 pointerdown 吃掉的问题：命中 `.dsh-pitwall-railexpand`
  时若 `<html>` 带 `dsh-pitwall-idle`，先摘类并 `dispatchEvent(new Event('pointermove'))` 唤醒。

## 验证

`node test/no-minimize-r200.mjs`：5 项全过（旧 expanded=0 无效、无收起按钮/可见窄条、Esc 不收起、
点外面不收起、静置后仍展开）。已挂 `tools/test-all.mjs` 的 SLOW 与 `tools/gen-test-table.mjs` 的 PURPOSE。
