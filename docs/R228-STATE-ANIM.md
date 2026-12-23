# R228 — 原版未读判定 + 插件状态动画（第 228 轮，先生）

来源：先生「用原版的逻辑，但是动画要用插件的。现在插件里失败和等待等状态的动画都没有做，有时候失败怎么能用达成的动画呢？这是不对的。」

## 问题

DSH `SessionStatus.completionUnread` 对**失败/取消**的完成也是 true（另给 `completionFailed=true`）。
R227 后 `phaseOf` 只判 `completionUnread === true` → 失败完成被塞进「已达成」组、挂上鲸鱼循环的达成动画。错。

## 改法（client.js）

- `phaseOf` 在 completionUnread 之前加：`status.completionFailed === true → 'fail'`（同时保留 state.failed）。
- `kidFailedOf`：子会话 `status.completionFailed === true` 也当失败（原来只看 state.failed）。
- wait/run/done 仍是各自原版字段：pendingInteraction → wait；running → run；只 completionUnread 且非 failed → done。
- 动画不动，全部沿用插件自己的 `data-phase` CSS：fail → sbar `dsh-pitwall-pixel-blink` + ttl `bio-glitch`；wait → sbar::after `dsh-pitwall-pixel-fill` + dot data-ping；run → 在跑动画；只有 done 才用 bio-burst-loop 鲸鱼循环 + bio-unread。
- `sameBoardStatus` 早已比 completionFailed，不需要改。

## 验证

`test/unread-fail-r228.mjs` 9 条（PORT 9179）：源码 phaseOf completionFailed 在 completionUnread 之前、kidFailedOf 同改；
completionUnread+completionFailed → phase=fail（不是 done）、普通 completionUnread → done、pendingInteraction → wait、running → run；
fail 组 1 / done 组 1；失败行 loop=0/unread=0，只有 f2 有 1 条鲸鱼循环；失败行 sbar pixel-blink/ttl glitch 在、等待行 pixel-fill 在。
