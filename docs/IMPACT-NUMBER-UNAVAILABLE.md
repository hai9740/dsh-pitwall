# 「影响面数字」为什么在 DSH 架构下不可得

> 对标评审 2026-11-30 第 50 轮要求：「超标准不要你硬做，要你**留档**：写明『该格在 DSH 架构下不可得』，给替代口径。」
> 这份文档就是那份留档。写于 build `2026-11-30.45`。

## 一、需求是什么

对标评审的原话（第 32 轮）：

> **「『一句话』的预算是 12 个字，而全文没有出口。批准『删除 6 个包内 147…』时，后面那 6 个字和范围你是看不见的。这时候『147 个文件 / +120 −45』不是代码 diff，是一个数字——行内放得下，宿主从 tool args 抽得出来，比一个 diff 视图便宜两个数量级。」**

想要的：**行内显示「删了 147 个文件」这种影响面数字**。

## 二、查证过程（不凭记忆）

### 第一步：看 `PendingApproval` 有没有 `args`

从 `app.asar` 抽出 `dsh-client-ui-approval/lib/client.js`，类的完整字段是：

```js
var PendingApproval = class {
  sessionId;   // 会话 id
  kind;        // 'approval'
  key;         // 'approval:N'，单调递增
  toolName;    // 'Bash'
  callId;      // 调用 id
  reason;      // 说明
  displayReason; // { en, zh } 本地化说明
  result;      // 结果
}
```

**没有 `args` / `input` / `target` / `params`。**

### 第二步：影响面的正文是不是别的地方？

不是数据，是**渲染槽**：

```js
const detail = props.callId === void 0 ? null
  : props.renderSlot('conversation.approval.detail', { callId: props.callId })
```

**关键**：`renderSlot` 是前端渲染函数，**它渲染出来的文本不在 `PendingApproval` 对象里**。

后台浮层（这个插件）拿到的是那个对象，**拿不到渲染槽的输出**，也拿不到渲染槽的输入（`callId` 之外的任何东西）。

### 第三步：还有别的投影吗

查了 `/state` 返回的全部字段（`index.js` 的 `KEYS` 常量 + `collect`）：

```
at / source / build / features / sessions / totals
sessions[id] = {
  total, failed, turnOpen, lastStepKind, step, tools,
  verify, events, git, cwd, plan, goal, todos, model, ctx
}
```

**没有一处带工具参数。**

## 三、结论

**这个数字在 DSH 架构下不可得。**

前置条件是要改 DSH 本体（让 `PendingApproval` 带上 `args`，或让后台能读到渲染槽的输出）——**那是宿主的事，不是插件的事**。

**所以：查证下来做不了 = 规格改写，不是欠账。**

（这句是评审自己说的：「欠账的定义要守住：说好要做没做才是欠账。」）

## 四、替代口径（评审要求的）

**能做的三件事，按信息量排序：**

### ① `displayReason` 的完整原文可达（已做，第 40 轮）

宿主自己写的那句话就是它自己的影响面描述。我们能做的是**让它完整可达**：

- 副标题保留 12 字（受 133~189px 像素预算限制，实测过的硬约束）
- **`title`（悬停）= 完整原文**，第 40 轮做了 `waitDetailFull`
- 实测：`可见: 删除 6 个包内 147… · 待批准` / `title: 删除 6 个包内 147 个文件，然后发布到 npm`
- 断言：`test/actions.mjs` 的 `①d 悬停 title 里有完整原句`

**这是当前唯一能拿到的「影响面文本」。**

### ② 「待审阅 N 项」这类派生计数（**未做**，可做）

从**已有的**投影派生，不需要 `args`：

| 可用数据 | 能派生的 |
|---|---|
| `sessions[id].tools.count` | 「本会话累计 N 次工具调用」 |
| `sessions[id].todos` | 「N/M 待办」 |
| `sessions[id].events`（最近 3 条） | 「最近一次工具：`Bash`」 |

**但这些都不是「这次调用删了几个文件」**——它们是会话级统计，不是单次调用的影响面。

**所以这个口径能给出「量级感」，给不出「影响面」。** 我判断价值有限，没有实现。

### ③ 从 `toolName` 推断动作类型（**未做**，价值低）

`Bash` / `Write` / `Edit` / `Delete` 这类工具名能给出「这是写动作还是读动作」的粗略分类。

**但工具名到影响面之间没有可靠映射**（`Bash` 可能是 `rm -rf` 也可能是 `ls`），**推断出来的数字会是假的**。

**结论：不做。给假数据比不给更糟。**

## 五、给以后的人

**如果你想做这件事，只有两条路**：

1. **改 DSH 本体**：给 `PendingApproval` 加 `args`，或在 `/state` 里暴露渲染槽的输出
2. **放弃单次影响面，改做会话级量级**（上面 ② 那套）

**不要再试第三条路**（从 `displayReason` 里抠数字）：
- 「删除 6 个包内 147 个文件」能抠出来
- 「合并到 main 还是先开分支」抠不出来
- 「跑一遍测试」抠不出来
- **正则会在能抠的地方成功、在不能抠的地方静默给假数据**

**这是我在第 33 轮查证后决定不做的事，第 50 轮把它写成档。**
