# 第 151 轮 · 右键删除和归档

> 先生 m07517 原话：「增加右键删除和归档」。
> 口径是先生定的：删除 = **移入回收站，可还原**；归档 = **面板消失 + 底栏「已归档 N」**。

## 一、先说清楚一件事：删除这件事 DSH 自己不做

翻了宿主源码与协议，**没有**能调的删除接口：

| 查的地方 | 结论 |
|---|---|
| DSH 原生会话菜单 | 只有 `pin / rename / fork / id / archive`，**没有删除** |
| `ISessions` / `ISession` 接口 | 没有 `delete` / `purge` / `remove` 任何形态 |
| ACP 协议 | 有 `session/delete` 这个方法名，但本宿主不声明 `sessionCapabilities.delete` |
| 全库搜 `purgeSession` / `removeSession` / `deleteSessionFile` | 0 命中 |

所以「删除」只能由 pitwall 自己搬文件。**搬不是抹** —— 这就是「移入回收站」这个形态的由来，
不是妥协，是唯一能保证可还原的做法。

归档相反：它是 DSH 的**原生能力**，服务名叫 `workspaces`（`WorkspaceController`），
有 `archiveSession() / unarchiveSession() / list.getSnapshot()`。
所以归档走原生，真归档，DSH 左侧列表跟着消失 —— 不是面板本地藏起来。

## 二、做了什么

### 宿主半边（`index.js`）

两条新写路由：`/plugin/dsh-pitwall/trash`、`/plugin/dsh-pitwall/archive`。

| 能力 | 实现 | 关键约束 |
|---|---|---|
| 移入回收站 | 文件搬到 `~/.dsh/_pitwall_trash/<会话id>/session/`，写 `meta.json`（原组目录、目录名、投影路径、标题、时间） | 搬的是**原文件本身**（`rename`），不是重建；磁盘上找不到就不许报成功 |
| 还原 | 按 `meta.json` 搬回原位 | **不猜位置**：`meta.json` 缺了或读不出来就报 `meta-missing` / `meta-incomplete`，不硬塞进某个组目录 |
| 归档 / 取消归档 | `ctx.get('workspaceRegistry')` → `archiveSession(id)` | **不带 `stopActivity`**：在跑的会话必须被拒（`workspace/session-active`），不许悄悄把它杀掉 |
| 能力探测 | `GET /archive` 回 `{ok, available, ids}` | 老宿主不认这条路由时客户端说「不具备」，不说「失败」 |

会话目录名有两种（`session-<uuid>` 和裸 `<uuid>`），`idVariants()` 两种都试。

`/state` 的 `features` 从 `{cancel}` 扩成 `{cancel, archive}`，另加顶层 `archived` id 数组。
**没有塞进每条 entry**：565 条会话 × 一个布尔，白占约 300KB 载荷。

### 客户端半边（`client.js`）

右键菜单在「危险操作」组之后新增「归档 / 清理」组，两项：

- **归档这条 / 取消归档** —— 按当前状态切换
- **移入回收站 / 再点一次移入回收站** —— 两步确认，第一下只改按钮文案、**不发请求**

底栏新增两个入口：`已归档 N · 取消归档`、`回收站 N · 全部还原`。

三条不显眼但踩过的规矩：

1. **先请求、成功了才移出列表**。不做乐观更新 —— 归档被拒（还在跑）时那一行必须还在，
   提示条说清「这个会话还在跑」。
2. **三个跳过集合不能混**。`hiddenIds` 是**偏好**（底栏「已隐藏 · 恢复」只清本地标记、不搬文件），
   `archivedIds` / `trashedNow` 是**事实**。混在一起会造出点了没反应的假入口。
   `skipIdsOf()` 把三者合成一个集合传给 `buildRows` —— 跳过分支只能有一条，漏一条就藏不住。
3. **`keepAlive` 要认这两个集合**。原来只看 `rows.length`，归档完列表全空、面板整个消失，
   底栏那个「取消归档」入口就点不到了。

## 三、测试

| 组 | 断言 | 管什么 |
|---|---|---|
| `host-trash` | 31 | 真搬不是重建（原字节逐字比）、两种目录命名都认、文件不在不许报成功、还原回原位、坏 meta 不猜位置、越权 origin 拒绝 |
| `host-archive` | 23 | 真调到 `workspaceRegistry`、不带 `stopActivity`、在跑不许归档、服务未挂说「不具备」、`error.code` 要透出来 |
| `archive-trash` | 28 | 菜单项位置、归档只发一次 POST 且不乐观更新、被拒时行还在、两步确认、底栏两入口可点、404 与拒绝各有各的提示 |

**变异验证**（用 Node 版脚本，不用 PowerShell 版 —— 见下）：

| 变异 | 结果 |
|---|---|
| `index.js` 回收站搬改成「rm + 建空目录」 | 2 条红 ✅ |
| `index.js:986` 归档那次调用整句删掉 | 6 条红 ✅（`③真调到 registry` / `③不带 stopActivity` / `③返回集合里有它` / `⑧在跑不许归档` / `⑧带 message` / `⑧集合不变`） |
| `action` 写死成 `'archive'` | 6 条红 ✅ |

## 四、踩过的坑

| 坑 | 教训 |
|---|---|
| 同一个变异字节，**PowerShell 版跑两次结果相反**（一次全绿一次全绿），Node 版稳定红 | 变异验证本身不可靠时，它给的「GOOD」也不可信。判据是「同一字节两次跑必须同结果」 |
| 断言查了 `.dsh-pitwall-foot`，提示条其实在 `.dsh-pitwall-flash` | 两条红不是代码错，是**看错了元素**。写断言前先确认文案渲染在哪 |
| 为合成跳过集合用了 `React.useMemo` | 测试桩的假 React 没这个方法 → `smoke` / `jitter` / `audit` 里 **26 条用例崩溃**。改成纯函数 `skipIdsOf()`，不为一个集合合并去扩 hook 面 |
| `test/jitter.mjs` 的静态判据写死 `hiddenIds, doneAck, orderIds.current` | 变量改名（hiddenIds → skipIds）把对的实现判红。判据改成「传了 doneAck、末位是 orderIds.current」 |
| `gen-test-table.mjs` 的 PURPOSE 漏结尾逗号 / 写成双逗号 | 都会 `SyntaxError`。第二次踩，已记进第 150 轮 |

## 五、成品清单

- `index.js`：两条写路由 + 回收站/归档实现 + `features.archive` + 顶层 `archived`
- `client.js`：菜单组、两步确认、底栏两入口、`doArchive` / `doTrash` / `restoreTrash` / `unarchiveAll`、`skipIdsOf`
- `test/host-trash.mjs`、`test/host-archive.mjs`、`test/archive-trash.mjs`
- `docs/R151-ARCHIVE-TRASH.md`（本文）、`docs/DETAIL.md` 右键菜单与底栏段落同步
