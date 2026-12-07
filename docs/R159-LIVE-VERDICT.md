# 第 159 轮：活宿主探测的判定（把一句话拆成五种状态）

## 一、先说结论

`ship.ps1` 里那条活宿主探测，**在发版流程里永远不可能通过**：

```
① 推进构建号（bump-build）      ← 盘上的 build 变成新的
② 全量测试
④a 活宿主探测                  ← 宿主还是上一次重启时的那份，build 更早
```

bump 跑在探测之前，所以探测永远看到「盘上新、宿主旧」。于是每一轮发版都以这句话收尾：

```
发版完成（但有一条检查没生效）⚠
  ↑ 活宿主探测这次没通过：真机上跑的是不是这份代码，本次未经验证。
```

说了几十次之后，这句话实际上已经不是信息了。而它其实把三件完全不同的事
压成了同一句：

| 真实情况 | 是不是缺陷 | 该做什么 |
|---|---|---|
| 宿主是更早的一次构建（改了还没重启）| **不是**，是发版常态 | 重启 DSH，再跑一次探测 |
| 版本串一样、代码不一样（改了没 bump）| **是**（重启也解不掉）| 先 bump 再重启 |
| 探不到宿主（DSH 没开 / 冷启动没起来）| **不是**，是「没测」 | 开着 DSH 重跑探测 |

## 二、改法：判定抽成纯函数，三处共用

新增 `tools/live-verdict.mjs`：

```js
verdictOf(probe) → { code, ok, blocksShip, title, detail, action }
```

五个判定码：

| code | 含义 | `blocksShip` |
|---|---|---|
| `verified` | 内存里跑的就是这份源码（`exact:false` 时降级为「只证明了版本串」）| 否 |
| `changed-without-bump` | 版本串一样、代码不一样 | **是** |
| `needs-restart` | 宿主是更早的一次构建 | 否 |
| `unreachable` | 探不到宿主 —— 是「没测」，不是「不一致」 | 否 |
| `no-result` | 这次发版没跑探测 | 否 |

三个消费方都改成读它，不再各写一份 `if/else`：

- `tools/host-live-check.mjs`：`--json` 输出里多一个 `verdict` 字段；人类可读模式最后多一行「判定：code —— title / detail / 下一步」。
- `tools/ship.ps1`：读 `verdict`，`blocksShip` 才 `throw`（真拦发版），其余按 code 打不同颜色的行；收尾那句按 code 分三种说法，`needs-restart` **是绿色 ✅**。
- `tools/gen-delivery-readme.mjs`：交付 README 的「本次探测结果」改成一张带 **判定** 行的表 + 下一步 + 一段「bump 先跑，所以这一条必然成立」的说明。

## 三、为什么 `needs-restart` 判绿色而不是黄色

因为它**不包含信息**：发版流程决定了它必然成立，与代码好坏无关。
一个永远为真的告警不是告警，是噪音。真正需要人做的动作写在下面那行：

```
发版完成 ✅（真机未核对：宿主是更早的一次构建）
  ↑ 不是失败。重启 DSH 后跑一次 node tools/host-live-check.mjs，判成 verified 才算真机核对过。
```

而 `changed-without-bump` 是**唯一**会拦住的：它意味着「改了代码但版本号没动」，
重启之后症状依旧（版本串相同、内容不同），是货真价实的缺陷。

## 四、测试（`test/live-verdict.mjs`，17 条，离线约 20ms）

- 五个判定码**都能被到达**（没有死分支），且夹具名字必须等于它判出来的码；
- **只有 `changed-without-bump` 会拦发版**（这条是核心：重启能解的不许拦）；
- 每种状态的措辞要说到点上：`verified` 不许冒充「浏览器那份也验了」；宿主不报 codeHash 时必须写「只证明了版本串」；`needs-restart` 必须出现「必然」并念出两边 build；`changed-without-bump` 必须写「重启也解不掉」并给出「先 bump 再重启」；`unreachable` 必须把 `how` 与 `error` 都带出来；
- 三个消费方**用的是同一份实现**：`ship.ps1` 读 `.verdict` 且那句「但有一条检查没生效」已经消失、`blocksShip` 后面必须跟 `throw`、README 生成器从 `./live-verdict.mjs` 导入、探测工具必须写 `out.verdict = verdictOf(out)`。

**变异验证**：把 `needs-restart` 的 `blocksShip` 改成 `true`（先确认 sha256 变了），
两条断言当场红（「只有一种会拦发版」判出 `[changed-without-bump,needs-restart]`、
「needs-restart 说出发版时必然成立」同时红）；还原后 sha256 与改动前一致（`934EA9CF…`），复跑全绿。

## 五、教训

- **「永远为真的检查」等于没有检查。** 这条探测每一次发版都在跑，但从第 141 轮接上之后
  每一次都是同一个结果 —— 它没有在验证，只是在重复一句免责声明。判断一个告警有没有价值，
  先看它在**正常流程**里会不会绿。
- **同一件事写两遍一定漂。** 这个状态原本在 `host-live-check.mjs`（人类可读）、
  `ship.ps1`（退出码 if/else）、`gen-delivery-readme.mjs`（又一套 if/else）各说一遍。
  第 157 轮端口那次也是这个形状。现在只有一份判定，消费者只负责排版。
- **措辞错就是判定错。** 把「宿主还没重启」写成「检查没生效」，等于把常态说成异常；
  把「探不到」写成「不一致」，等于把没测说成有结论。这两种都是漏报方向的谎。
