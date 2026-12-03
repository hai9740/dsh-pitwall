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
