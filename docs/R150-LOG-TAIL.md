# 第 150 轮 · 流畅度：日志扫描不再全解整份

> 先生 m06742 原话：「朝着优化流畅度方面优化，需要砍东西的时候必须先问问我。」
> 这一轮**一个功能都没砍**，只改了一处「怎么读文件」。

## 一、问题：每 21 秒要烧掉 11 秒 CPU

看板每 21 秒轮询一次 `/state`（`CACHE_TTL_MS` 必须略大于最长轮询间隔 20s，见 index.js:81 注释）。
冷启动一次实测 **37.5 秒**，而热缓存只要 9~31 毫秒 —— 用户感受到的「卡」，就发生在这条路径上。

把 37.5 秒拆开量（`_scratch/r150/probe-cold-split.mjs`）：

| 环节 | 耗时 | 说明 |
|---|---|---|
| readdir 565 个投影文件 | 4ms | 不是问题 |
| stat 全部（串行 / 并行） | 153 / 62ms | 不是问题 |
| readFile 全部（串行 / 并行） | 491 / 127ms | 48.5MB |
| JSON.parse 全部 | 1235ms | 是最大的一笔，但只有 1.2 秒 |
| 取 12 个字段 | 2ms | 几乎免费 |

**读盘 + 解析整条链只有约 2.3 秒**，解释不了 37.5 秒。差异在宿主进程里，不在磁盘上。

## 二、真正的主因：`verifyFromLog` 的前身会「全解整份日志」

`index.js` 里 `scanLogs()` 要处理「最近 2 小时动过的会话日志」。原逻辑是：

```js
let text = decodeLog(buf, LOG_TAIL_FRAMES)   // 先解尾 20 帧
let got = verifyOf(text)
if (got.lastEnd === '') {                    // 尾 20 帧没找到 turn/end
  text = decodeLog(buf, 0)                   // ← 就全解整份
  got = verifyOf(text)
}
```

真机日志规模（2026-12-04 实测）：

| 会话日志 | 体积 | 全解耗时 | 解出文本 |
|---|---|---|---|
| `session-10563b6a…` | 63.0MB | **4769ms** | 192.6MB |
| `session-695b692c…` | 56.2MB | **3825ms** | 170.1MB |
| `session-4b0394ff…` | 41.7MB | **2729ms** | 125.1MB |
| 0.9 / 0.7 / 0.6MB 三个 | 小 | 36 / 29 / 35ms | 2~3MB |

**14 个活跃日志的全解兜底合计 11424ms** —— 每 21 秒轮询一次就烧一遍，而且是在宿主进程里（会连带卡住其他插件路由）。

## 三、但结论其实就在尾部

`_scratch/r150/probe-tail-window.mjs` 从尾部逐档扩大窗口，找 `turn/end` 在哪：

| 日志 | 体积 | 需要多大的尾部窗口 | 折合压缩字节 |
|---|---|---|---|
| `session-10563b6a…` | 63.0MB | 400 帧 | 0.55MB |
| `session-695b692c…` | 56.2MB | 800 帧 | 0.89MB |
| `session-4b0394ff…` | 41.7MB | 1600 帧 | 2.04MB |

63MB 的日志只需要读尾部 0.55MB。原来那 4.7 秒，99% 是白烧的。

## 四、改法：窗口逐档放大，不全解

`index.js` 新增三处（都在 `LOG_MAGIC` 附近）：

```js
const LOG_TAIL_TIERS = [LOG_TAIL_FRAMES, 400, 800, 1600, 3200]

function frameStarts(buf)              // 按 magic 切帧，返回所有帧起始偏移
function decodeFrames(buf, starts, from, to)   // 解某一段帧
function decodeLog(buf, tailFrames)    // 保持原签名（tailFrames<=0 = 全解，兜底用）
function verifyFromLog(buf)            // 新：逐档放大，最后一档仍不够才全解
```

`scanLogs()` 改成调用 `verifyFromLog(buf)`，不再自己写「先 20 帧、不行就全解」。

**关键点：最后一档（3200 帧）仍解不出 `turn/end` 时，保留全解兜底。**
理由与原来那条注释一致：「宁可慢这一次，也不能把『不知道』当成结论」。
兜底不是被砍掉，而是变成了最后一档 —— 绝大多数日志根本走不到那里。

## 五、真机 18 份日志的前后对照

`_scratch/r150/compare-verdict.mjs`（用真实 `session.v4.jsonl.zstd`，不造假数据）：

| 指标 | 旧法 | 新法 |
|---|---|---|
| 18 份日志总耗时 | **23548ms** | **2054ms**（省 91%） |
| 界面结论 `verdict.kind` 不一致 | — | **0 个** |
| 错误码 `code` 不一致 | — | **0 个** |

**界面上能看到的结论一个都没变**，这是这一轮唯一有资格叫「优化」的证据。

## 六、顺带发现的假信号（这才是真正的收益）

逐字段比对时发现三个大日志的 `lastEnd` 完全一致，但 `toolErrors/toolTotal` 差很多：

| 会话 | 全解统计 | 窗口统计 |
|---|---|---|
| `session-4b0394ff…` | 95 个错误 / 7917 次调用 | 14 / 485 |
| `session-695b692c…` | 45 / 10394 | 2 / 218 |
| `session-10563b6a…` | 38 / 9211 | 3 / 227 |

旧法一旦走全解兜底，`toolErrors` 就变成**整个会话历史**的累计。
`client.js:4841-4843` 的判据是：

```js
if (end === 'completed') return { kind: toolErrors > 0 ? 'errored' : 'clean', ... }
```

也就是说：**一个五百轮以前报过一次错、这一轮干得干干净净的会话，会被标成「报过错」。**
这是第 39 轮我自己点名过的「乐观方向的谎」的反面 —— 一个「悲观的谎」。

修法：`verifyFromLog` 返回 `scope: 'tail' | 'whole'`，明确告诉调用方这两个数管多宽。
`test/log-tail-window.mjs` 的 [7] 组专门守这条：

- 全解：`toolErrors=34` → 判 `errored`（假信号）
- 窗口：`toolErrors=0` → 判 `clean`（这一轮确实干净）

## 七、测试：`test/log-tail-window.mjs`（24 条）

八组，每组守一件事：

| 组 | 守什么 | 实测 |
|---|---|---|
| [1] | 扩窗结论 == 全解结论 | completed / completed，`frames=1600` |
| [2] | turn/end 在尾部时只解 20 帧 | `frames=20` |
| [3] | 整份都没有时不许编 | 两法都返回 `""` |
| [4] | 层级单调：越往前需要越大窗口 | 倒数 10/300/700/1500 帧 → 20/400/800/1600 |
| [5] | 大日志上真要更快 | 269ms → 78ms（省 71%） |
| [6] | 空文件 / 坏帧不许崩 | 不抛异常 |
| [7] | 作用域：不许把历史错误算到这一轮 | 全解 errored / 窗口 clean |
| [8] | 兜底后 scope 必须诚实标 whole | `scope=whole`、`frames=600/600` |

### 变异验证（证明判据有判别力）

`_scratch/r150/mut-tail-tiers.ps1` 把 `LOG_TAIL_TIERS` 退化成 `[LOG_TAIL_FRAMES]`（等于取消扩窗）：

```
before-sha=A6C143B1A5C718D02F8A32D511976270585B9A900135A6E90FBCAF638C962C21
target-line-index=302
after-sha=E006FC67DFEB1905F209E7F43E6992690165F173F0304635ABA3D691EC810C8C
test-exit=1  → 3 条红
VERDICT=GOOD-ASSERTIONS-CAUGHT-IT
restored-sha=A6C143B1A5C718D02F8A32D511976270585B9A900135A6E90FBCAF638C962C21  RESTORE=EXACT
```

## 八、没做什么（先生定的边界）

- **没砍任何功能**：所有字段、所有会话、所有面板数字都还在。
- **没缩短 `LOG_FRESH_MS`**（仍是 2 小时）—— 缩短它会改变「最近的会话」口径。
- **没动 `CACHE_TTL_MS`**（仍是 21000）—— 它已经按最长轮询 20s 定过。
- **没改前端**：`client.js` 一行未动，只把 `scope` 字段往后传（前端暂时不用它，也不受影响）。

## 九、成品清单

| 文件 | 改动 |
|---|---|
| `index.js` | 新增 `frameStarts` / `decodeFrames` / `verifyFromLog` / `LOG_TAIL_TIERS`；`scanLogs` 改用它；`__internals` 多导出三个 |
| `test/log-tail-window.mjs` | 新增，24 条 |
| `tools/test-all.mjs` | FAST 组加 `log-tail-window` |
| `tools/gen-test-table.mjs` | `PURPOSE` 加一行 |
| `docs/R150-LOG-TAIL.md` | 本文 |

探针脚本（都在 `_scratch/r150/`，是本轮全部结论的来源）：
`probe-cold-split.mjs`（拆 37.5 秒）、`probe-cold-why.mjs`（冷热与并发）、`probe-decodelog.mjs`（复刻 decodeLog）、`probe-fallback.mjs`（**量出 11.4 秒**）、`probe-tail-window.mjs`（**算出需要多大窗口**）、`real-logs-compare.mjs`（前 18 份日志逐份对照）、`compare-verdict.mjs`（**界面结论一致性**）、`debug-mismatch.mjs`（查不一致到底差在哪）。
