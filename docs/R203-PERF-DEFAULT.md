# R203 — 全场景性能：默认 lite 档 + lite 档再降 dot 动效（第 203 轮）

## 背景

「全场景性能真正优化（不能只靠静置休眠，活跃开销也要降）」——R199 的静置休眠只在 60s 无输入后生效，
活跃时默认 `full` 档 deepseek 皮肤仍约 2314ms TaskDuration/10s。

## 做了什么

- `readFx()` 无存储时的默认值 `'full'` → `'lite'`（显式存过 full 的用户仍走保存值，不覆盖）。
- lite 档下点名停掉剩余最贵的 dot 循环动画
  `.dsh-pitwall-node[data-fx="lite"] .dsh-pitwall-dot{animation:none!important}`、
  `.dsh-pitwall-dot::before`、`.dsh-pitwall-dot[data-run="1"] > i`（dotcore 262ms、bio-blink-soft 175ms、
  bio-wave）——状态仍由静止形状/颜色表达。
- 同步 README / DETAIL 的「默认 full」表述。

## 验证

同机 10s 窗口 `perf_probe.mjs deepseek lite`：改前 411ms → 改后 157–167ms；
相对改前默认 full 2314ms → **14.7×**（anims 41→14，nodes 266→244，recalc 552→50）。
`node test/meta.mjs` 全过（96 个 @keyframes 等约束），`node test/smoke.mjs` 全过。
