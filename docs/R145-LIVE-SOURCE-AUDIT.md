# 第 145 轮：把「真机反查判据」从一次性脚本固化成常驻工具

## 结论

第 144 轮靠一份 `_scratch` 临时脚本抓到了 7 条 commandcode 会话的图标认错 bug。但那份脚本有个**自我印证盲点**，这一轮把它补掉，固化成 `tools/live-source-audit.mjs`，让它成为「重启后巡检」的常驻一环。

## 一、第 144 轮脚本的盲点：两边用同一张表

`_scratch/audit-providers.mjs` 的做法是：

- 从 client.js 括号平衡提取真实的 `providerOf` + 三张表（这一步零复刻偏差，是对的）；
- 但「期望值」`expectedKey()` **复刻了 client.js 的判据顺序和同一张表**——网关看 mid 前缀、原生看 provider 自身，查的还是 `PROVIDER_BY_PREFIX` / `PROVIDER_BY_ID` / `PROVIDER_MONO`。

问题：如果表里某条映射本身就是错的（比如有人把 `deepseek` 误映射到别的品牌），actual 和 expected 会**一起错**，审计照样全绿。这不是「两个独立来源互相校验」，是「同一份答案抄了两遍」。

## 二、修法：人工真值表，独立于代码判据

`tools/live-source-audit.mjs` 把「什么是对的」和「代码怎么判」拆到两个独立的地方：

| | 来源 | 作用 |
|---|---|---|
| 实际值 | 括号平衡提取的真实 `providerOf`（零复刻） | 代码当前认成哪家 |
| 真值 `TRUTH` | **人工逐条标注**、写在工具里的常量表（29 条，对着真机 528 会话核过） | 这家到底该显示哪家，跟代码无关 |

判定：

- 真机组合在 `TRUTH` 里 → 比对实际 vs 人工真值，不一致就是认错来源（exit 1）；
- 真机冒出 `TRUTH` 没有的新组合 → 报「未标注」，提示人工补，**不拿算法猜**（猜就回到自我印证）；
- `TRUTH` 里标注过、真机已无的组合 → 报「陈旧」，提示清理（不算失败）。

工具只读：不改 client.js、不改线上、不写文件。端口复用 `ds-port.mjs` 的 `discoverPort`。

## 三、变异验证（证明它不是「永远说好话」）

按项目纪律，判据类工具必须变异验证。把 client.js 里两行改成 `undefined`（= 退回第 144 轮修复前的旧判据），工具必须报错：

| 真机条数 | provider \| model | 修复前画成 | 应为 |
|---|---|---|---|
| 4 | `magpie \| commandcode/deepseek/deepseek-v4.1-flash` | Magpie 鸟 | `CC` |
| 3 | `commandcode \| deepseek/deepseek-v4.1-flash` | DeepSeek 鲸鱼 | `CC` |
| 2 | `minimax-cn \| MiniMax M3.1-Flash-Preview` | 无图标 | `MM` |

变异后 `exit=1`、明确列出 3 组认错；恢复后 sha256 逐字节回到 `881683699CDEE6DC…`。

**额外发现**：第 144 轮文档只记了 commandcode 2 组，但变异证明那一轮改的「provider 自身优先」判据**同时修好了 minimax-cn 渠道**（旧判据下它画不出图标）。工具不依赖文档记忆，把这条也照出来了。

## 四、为什么不接进 ship.ps1

- 当前宿主是旧 build，/state 冷启动实测 59 秒；ship 里已有 `host-live-check` 拉过一次，再接一个会拖慢发版、且把审计绑死在活宿主可用性上。
- client.js 本轮没改，重跑 ship 只会无意义地 bump 版本。
- 改为「重启后巡检」一环：先生重启 DSH 后，一条命令同时完成三件事——① build / codeHash / clientHash 双向一致（`host-live-check`）；② 真机 29 种组合来源识别全对（`live-source-audit`）；③ 面板截图确认 commandcode 行画出 `CC`。

```powershell
node tools/host-live-check.mjs        # 代码版本对不对
node tools/live-source-audit.mjs      # 来源判据认得对不对
```

## 五、留下的东西

- `tools/live-source-audit.mjs`：常驻只读审计工具（重启后巡检用）。
- `docs/R145-LIVE-SOURCE-AUDIT.md`：本记录。
- 未提交时 `client.js` sha = `8816836…`（与第 144 轮发版一致，本轮未动代码）。

## 六、第 146 轮：TRUTH 自己凭什么可信——拉 sigil 做第三方交叉

评审员会追问第二节的真值表：`TRUTH` 是你自己标的，凭什么信？如果标注依据和 client.js 是同一套逻辑（第二节只做到了「独立于代码判据」，没做到「独立于标注者的大脑」），那只是换了个地方自我印证。

真独立需要**第三个来源**。`dsh-model-sigil`（模型列表插件）是图标的真正权威源，它的 `resolveSource(pid, pname, mid)` 走完全不同的代码路径（PREFIXES → SOURCES 正则 → 网关前缀兜底 → PROVIDER_FALLBACK → MODEL_VENDOR），和 pitwall 的 `providerOf` 无一行共享。新建 `tools/crosscheck-sigil.mjs` 把三方摆在一起，**只报数、不判对错**（判断哪条是谁的问题由人做，是设计判断不是断言）。

实测（真机 build `2026-12-03.06`，29 种组合）：**一致 15 / 不一致 14 / TRUTH 未覆盖 0**。逐条归因——**没有一条说明 TRUTH 错**：

| 类 | 条数 | 组合举例 | sigil 认成 | 归因 |
|---|---|---|---|---|
| A | 9 | `opencode-go\|deepseek-v4.1-flash`、`od\|…`、`workbuddy\|step-5-preview`、`minimax-cn\|…` | `null` | 这些是**原生 provider 直连**，sigil 的 `PROVIDER_FALLBACK` 正则里没有 opencode-go/od/workbuddy/minimax-cn（sigil 主要为网关场景设计）。TRUTH 标 opencode/opendesign/workbuddy/minimax-cn 是对的：provider 自己就是厂商。 |
| B | 3 | `magpie\|opendesigner/deepseek-v4.1-flash`、`magpie\|commandcode/deepseek/…` | `?Opendesigner`、`?Commandcode` | 网关前缀兜底把前缀当新 provider（L131-135），没查别名表——sigil 的 PREFIXES 没有 opendesigner/commandcode。TRUTH 合并到 opendesign/commandcode 是对的（opendesigner 与 opendesign 同一家、commandcode 是渠道）。 |
| C | 1 | `qwen-token-plan-cn\|qwen3.8-flash` | `bailian` | **粒度取舍**：sigil 把 qwen/bailian 合并成阿里一家（PROVIDER_FALLBACK 里 `qwen|bailian|aliyun|dashscope → bailian`），pitwall 分两个品牌图标。TRUTH 标 qwen 符合 pitwall 的品牌体系。 |
| D | 1 | `commandcode\|deepseek/deepseek-v4.1-flash` | `deepseek` | **sigil 有和第 144 轮我修的同款 bug**：它把 mid 第一段 `deepseek` 当来源，而 `commandcode` 才是渠道。这恰好印证第 144 轮的结论——sigil 不能当「正确答案」，它自己就在同一处错。 |

结论：14 条不一致分属 A/B/C/D 四类，全部能归因到 sigil 的覆盖盲点、别名缺失、粒度取舍或同款 bug；**没有一条是「TRUTH 标错、sigil 对」**。所以 15 条一致 + 14 条可解释的不一致，构成 TRUTH 站得住的证据链——比「29 条全一致」更可信（全一致反而可疑，说明两边可能抄了同一份答案）。

工具事实：`tools/crosscheck-sigil.mjs` 只读；sigil 路径可用 `SIGIL_CLIENT` 环境变量覆盖，默认试 3 个候选路径（已安装 lib / 源码 template），找不到 exit 2 明说「本次无第三方交叉，不是没问题」；端口复用 `discoverPort`。按项目纪律只报数不判对错。
