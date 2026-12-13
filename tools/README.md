# tools 脚本说明

> 这些是**常驻**能力（跟仓库走、换机器也能用）。每次交付跑 `node tools/finalize.mjs`。
> 一次性的补丁脚本不放这里，在 `_scratch\pitwall-jitter-20261120\`。

## 交付 / 自检（平时只用这几个）

| 文件 | 用途 | 何时跑 |
|---|---|---|
| `finalize.mjs` | **一键收尾**：刷目录 → 跑测试 → 生成清单 → 文档体检（**不跑交付一致性**） | 交付前必跑 |
| `finalize.mjs --quick` | 同上但跳过测试（实测约 55 秒；旧注释的 0.7 秒是错的） | 只改文档时 |
| `test-all.mjs` | 跑全部测试组（当前 91 组），并发上限 2（LIMIT = 2） | 改代码后 |
| `doc-health.mjs` | 文档体检：编号连续 / 目录对齐 / 断言数 / 浏览器组数 / 清单完整性 / 快照新鲜度 | finalize 自动调 |
| `check-delivery.mjs` | 交付一致性：README 数字、HTML 与快照逐字节、自检报告、回退包哈希 | **ship.ps1 打包后调用；finalize 不调** |
| `gen-test-table.mjs` | 用 `test/last-run.json` 生成测试清单表写进文档 | finalize 自动调 |
| `build-toc.mjs` | 生成文档目录（扫描 `##` 标题，先删后写） | finalize 自动调 |

## 皮肤 / 样张

| 文件 | 用途 |
|---|---|
| `skin-biotech.mjs` | 生成皮肤样张 HTML + CSS（每次**重读 client.js 真身 CSS**，样张永不脱节） |
| `apply-skin.mjs` | 把生成的皮肤 CSS 幂等注入 `client.js` 的 `SKIN:BEGIN` 标记之前 |
| `preview.mjs` / `preview-styles.mjs` | 预览页的生成与样式（`test/preview.mjs` 会验产物内容） |

## 变异与演练（证明"测试真能拦"）

| 文件 | 用途 |
|---|---|
| `mutate-meta-thresholds.mjs` | 把 6 条源码层阈值各改坏一次，确认 `meta` 都拦住 |
| `mutate-doc-health.mjs` | 把 5 类文档问题各造一次，确认体检都红 |
| `regression-drill.mjs` | 三处改坏 + 还原，确认回归能被拦 |
| `perf-baseline.mjs` | 采样 rAF 帧耗时，与基线比（安静 / 在跑两种负载） |

## 历史/辅助（很少用）

| 文件 | 说明 |
|---|---|
| `shoot-done.mjs` / `shoot-page.mjs` | 早期截图脚本，现多用 scratch 里的 `shoot-*` |
| `status-lab.mjs` | 状态视觉实验台（调色/对比度时用） |

## 三条约定

1. **长期有用的能力必须进这里**，并注册进 `finalize`——别让它烂在 scratch；
2. 新增脚本请在本文件补一行（否则下一个人只能靠文件名猜）；
3. 会改 `client.js` 的脚本（`apply-skin`）**必须幂等**，重复跑不能叠加。
