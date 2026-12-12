# R183 宿主数据安全加固（回收站/归档）

> 来源：第 182 轮工程评审 72 分（最低分）的四条硬伤 —— 还原会丢数据、回收站回滚报成功、id 变体扫不到、路径穿越。本轮只动宿主 `index.js`，不改界面布局与行高。

## 1. 回收站：先写 meta 再搬，失败按已搬列表逆序回滚

`trashOne(id)` 原实现是「搬会话 → 搬投影 → 写 meta」：写 meta 失败时会话已经离开原目录，函数却只返回 `{ok:false}`，用户看到「删除失败」但会话没了。现在：

1. `isSafeSegment(id)` 校验 id；目标名取磁盘真实 `found.name`，不拿请求里的 id 拼路径。
2. 目标已存在直接 `already-trashed`（不许覆盖旧回收站）。
3. 先写 `meta.json`（含 `id/group/name/proj/title/at`），再搬 `sessions/<group>/<name>` → `trash/<name>/session`。
4. 投影逐个搬，搬成功的名字记进 `projMoved`；最后重写 meta 的 `proj` 字段。
5. 任一步抛错：按 `projMoved` 逆序搬回，`sessionMoved` 时把 `session` 搬回原目录，`rm(dest)`，返回 `trash-failed`。**失败后原会话仍在原位。**

## 2. 还原：先查目标再搬，冲突不覆盖，投影失败保留现场

`restoreOne(id)`：

- `isSafeSegment(id)`；`meta.group` / `meta.name` 任一不安全 → `meta-incomplete`（防旧 meta 里的 `../../escape`）。
- 目标 `sessions/<group>/<name>` 已存在 → `target-exists`，**绝不覆盖现役会话**。
- 先搬 `session`，再按 `meta.proj` 过滤安全名后搬投影；只有 `ENOENT` 算「本来没有投影」，其它错误 `projFailed=true` 且**不删回收站目录**，保留 meta 供下次重试。
- 全部成功才 `rm(src)`；投影部分失败返回 `{ok:true, partial:true}`，界面可提示「已还原，投影待补」。

## 3. 扫描：只认当前会话表里的两种 id

`scanLogs()` 的 `only` 过滤原来直接比 `s.name`，但日志目录可能是 `session-<id>` 也可能是历史的 `会话-<id>`，且调用方传的是会话表 id。现在用 `idVariants(key)` 展开两种前缀塞进 `onlySet`，再建 `dirToId` 反查；结果 key 统一用会话表 id。非法 key 跳过。既修「扫不到」，也防「拿用户可控 id 拼路径」。

## 4. 测试

| 组 | 条数 | 证明什么 |
| --- | --- | --- |
| `host-trash` | 40+ | 真搬不是重建、两种目录命名、还原回原位、坏 meta 不猜位置、越权 origin 拒绝、路径穿越拒绝（`../../evil`/`..`/`../../escape`）、目标已存在不覆盖且现役目录不丢、清冲突后可还原 |
| `scan-id-variants` | 7 | 两种前缀方向都能扫到、结果 key 用会话表 id、历史目录不读、非法 key 忽略 |
| `scan-budget` | 3 | 120 个投影、单轮 80，分两轮读完，不是「第 81 个以后永不读」 |
| `host` | 既有 | 投影折叠、状态快照不回退 |

## 5. 验证与回退

- `node --check index.js`、`node --check tools/test-all.mjs` 均为 0。
- 上述四组单独跑全部 exit=0；全量套件与发版包见本轮交付 README。
- 回退：`git checkout -- index.js`（本文件不新增依赖、不改数据结构）；回收站/归档原有目录格式仍兼容，旧 meta 缺 `proj` 时按空数组处理。
- `tools/test-all.mjs` 新增 `GROUP_TIMEOUT_MS`（默认 300000，可用 `PITWALL_TEST_TIMEOUT_MS` 覆盖）：单组超时会被 SIGKILL 并判 `ok=false`，不再让挂死的测试拖垮整轮。

## 6. 发版链两处收紧

- `tools/ship.ps1 -SkipPack` 不再推进构建号：这一档只跑测试与收尾；若顺手 bump 而不重打 zip，交付包立刻比树旧，下一次 `check-delivery` 必报「回退包过期」。
- 打包 robocopy 增加 `/XF`：`last-run.json`、`.suite.lock`、`.fail-*.log`、`host-manifest.json`、`host-live-result.json` 不进回退包。它们都是跑测产生的一次性现场，不是源码；`功能自检脚本.mjs` 的「包 == 树」反向检查已按同名/前缀跳过，不会因此报红。
