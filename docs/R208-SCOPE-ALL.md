# R208 — 点开别区会话，置顶和更早的整组消失；像是「两个会话版本」（第 208 轮，先生）

来源：先生 12-17 09:06 两张截图（「本工作区」在车辆管理工作 70 条 / 在 default-workspace 144 条）→
11:4x 追加「点击修复会话看板插件 对话，置顶 和 更早 的分组消失了」+ 截图（只剩周期任务 6、正在跑 3，
底栏「其他工作区 234」）。

## 根因

「本工作区」范围取的是 `byId[currentId].cwd`，cwd 又是 `findCurrentId()` 从**当前会话**反查的。
所以它跟着「刚点开的那条会话」走：

- 截图①（本工作区 4+7+59，其他工作区 171）= 当前会话在车辆管理工作：70 + 171 = **241**；
- 截图②（本工作区 1+7+5+131，其他工作区 97）= 当前会话在 default-workspace：144 + 97 = **241**。
- 同一份 241 条可见会话按当前会话所在目录切成两个「版本」，不是两套记录（R206 已证 934 个
  session 目录 = 272 非子代理 + 662 子代理，无重 id）。
- 点开「修复会话看板插件」（本会话，cwd `D:\dsh插件开发`，这一区只有 2 条）后，`!showAll` 的
  cwd 过滤把别区的置顶与更早整组筛掉；R207 只放行了活跃行与周期标签行，所以屏幕上只剩
  「周期任务 6」「正在跑 3」——置顶、更早两组消失。

## 修了什么

- `client.js`：`showAll` 默认从 `false` 改 `true`（`readFlag(SCOPE_KEY, true)`）→ 首屏「全部」，
  点任何会话名单都不再变。表头两个范围按钮补 `title` 说明（「本工作区」= 当前会话所在目录）。
- 迁移：旧版隐式默认会写 `dsh-pitwall:showall=0`；挂载时 `migrateScopeDefaultV2()` 一次性翻成
  `1`，写标记 `dsh-pitwall:scope-default-v2`；之后用户手动点「本工作区」写回的 `0` 不再被改。
  测试夹具（`window.__set` 存在）不迁移，它们显式种 `showall=0` 是在测本工作区口径。
- `buildRows`：`!showAll` 的 cwd 过滤再放行**置顶行**（`pinnedNow`，置顶是跨工作区的全局选择）；
  `otherScopeCount` 同步扣掉被放行的置顶行；`@pin` 过滤复用 `pinnedNow`。
- `test/other-scope-r206.mjs` 显式种 `showall=0`（它测的就是本工作区口径下的「其他工作区 N」）。

## 验证

- 新增 `test/scope-all-r208.mjs`（15 条，PORT 9148）：
  迁移函数 3 条（旧 0 → 1、只迁移一次、新用户不写死）；浏览器 12 条——
  默认「全部」12 条全会话、置顶组 2 条跨区置顶、更早在且含别区旧会话、无「其他工作区」按钮；
  `window.__current` 换到别区后名单不变；点「本工作区」：置顶组仍在、8 条、其他工作区 4；
  点回「全部」恢复 12 条。
- 反证：旧版 client（`git show HEAD:client.js`）跑同一测试 **9 条红**（默认只画 6 条、置顶组没有、
  更早只有本区 2 条、其他工作区 6、跨区置顶丢 1 条）。
- 同轮回归：visible-active-r207 / period-run-r201 / period-budget-r202 / show-all-r204 / pin-visible /
  r194-polish / period-count / period-fold / period-cap / other-scope-r206 全过。
