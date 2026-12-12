# 启用 / 回退：dsh-pitwall（会话看板）

> 2026-12-04 第 151 轮修复配套。**两个方向都必须能一键跑通**，这是交付的一部分。

## 背景一句话

`dsh-pitwall` 每 30 秒扫一遍活跃会话日志（`LOG_SCAN_MIN_MS = 30000`；21 秒是第 151 轮的历史值，`CACHE_TTL_MS = 21000` 只是 /state 缓存）。旧法对每份日志 `readFile` 整份读入，
真机实测一轮读 216MB 压缩体；2026-12-04 17:00 宿主因此 OOM（exit 134）被杀。
第 151 轮改成「只读尾部 + 流式全解」，一轮峰值 external 124MB → 33MB。

## 启用（把 pitwall 加回加载）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "D:\Documents\deepseek-harness\default-workspace\dsh-pitwall-src\tools\enable-rollback.ps1" -Action enable
```

脚本做三件事：备份 package.json → 把 `dsh-pitwall` 插回 bundles（位置与崩溃前一致）→ 打印结果。
**改完要退出 DSH 重开**（宿主半边必须整体重启才生效）。

## 回退（认为它还是有问题时）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "D:\Documents\deepseek-harness\default-workspace\dsh-pitwall-src\tools\enable-rollback.ps1" -Action disable
```

从 bundles 里摘掉 `dsh-pitwall`，dependencies 一行不动（源码还在，随时能加回来）。

## 若整个 profile 又被压成最小集合

崩溃时宿主会把 `C:\Users\Administrator\.dsh\profiles\desktop\package.json`
的 bundles 压成 `["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app"]`，27 个插件全丢。恢复源：

- `C:\Users\Administrator\.dsh\profiles\desktop\_bak-crash-20261204-1740\package.json.before`
- 已验证的 28 项版本：`C:\Users\Administrator\.dsh\profiles\desktop\package.json.bak-sessicon-20261204-0949`

自检：`node "C:\Users\Administrator\.dsh\profiles\desktop\_bak-crash-20261204-1740\verify-config.mjs"`
