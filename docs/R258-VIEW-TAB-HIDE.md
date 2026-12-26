# R258 — 会话内切到「上下文 / 编队 / 统计 …」等非对话标签页也要隐藏看板

先生原话（2026-12-26，附截图停在「编队」页、看板盖住它）：

> 「切换到除了对话的其他标签页也要隐藏插件窗口」

## 一、为什么 R256 没拦住

R256 的 guard 看的是 layout 的 `activePanelId`：

- `null` = 会话视图（不管会话内停在哪一页）；
- 非 null = 插件页 / 设置页等 MainPanel。

而**会话内的标签页**（对话 / 上下文 / 编队 / 统计 …）是 DSH 的 `conversation.view` 槽位
（`dsh-client-ui-chat` 注册 `order: 0` 的 `chat` = 「对话」；`dsh-context` 注册 `context` / `fleet`；
`dsh-client-ui-trajectory`、`dsh-client-ui-tool` 的 todo-history 等也注册在这里）。
切到它们时只是会话 store 的 `view` 字段变了，`activePanelId` 仍是 `null` —— R256 自然拦不住，看板照样挂在 `shell.overlay` 上盖住页面。

`shell.overlay` 是 **root 作用域**，props 里拿不到会话内的 `useConversation` / `useStore` 等 hook，也不暴露会话 store 的 `view`。

## 二、修法：读 DSH 自己渲染的视图标签条

`dsh-client-ui-conversation` 的 `ConversationSession.tsx` 把标签条渲染成：

```tsx
<div className={css.tabs}>
  <div className={css.viewTabs} role="tablist" data-conversation-tabs="">
    {visibleTabs.map(viewTab => (
      <button role="tab" aria-selected={viewTab.id === active?.id} …>{viewTab.label}</button>
    ))}
  </div>
```

源码注释说明 `data-conversation-tabs` 是 DSH 自己用于窗口 chrome 几何/覆盖测试的锚点。据此在 `PitwallOverlay` 里：

```js
const readChatTab = () => {
  const strip = document.querySelector('[data-conversation-tabs]')
  if (strip) {
    const tabs = strip.querySelectorAll('[role="tab"]')
    if (tabs.length > 0) return tabs[0].getAttribute('aria-selected') === 'true'
  }
  return true        // 没有标签条（空白新会话 / 只有对话一个视图 / 夹具）一律按对话页处理
}
```

- **「对话」= DSH 的 `chat` 视图（`order: 0`）→ 永远是第一个可见标签**；第一个标签不是 `aria-selected="true"` ⇒ 当前不在对话页 ⇒ `return null`（**整块不渲染**，不是透明）。
- 用 `React.useState(readChatTab)` + `React.useEffect` 订阅 `MutationObserver`（`document.body`、`subtree`、`childList`、`attributes` 且只过滤 `aria-selected`），rAF 合帧里重算一次 —— 切标签、切会话、标签条出现/消失都会即时更新。不读 store、不发请求、不新增 CSS 规则。
- 隐藏仍旧是**卸载整块**（无 `.dsh-pitwall-node` / 卡片 / 待机胶囊 / 窄条 / 空 `#overlay` 容器），定时器随 effects 清理；切回对话重新挂载，状态在 localStorage 不丢。
- 没有标签条时按对话页显示（宁可不隐藏，也不把空白新会话的看板误杀）。

## 三、验证

`test/view-tab-r258.mjs`（独立端口 9499，`@browser-group`）。夹具在 `document.body` 放一条与 DSH 同构的标签条
（`[data-conversation-tabs]` + 四个 `role="tab"`：对话 / 上下文 / 编队 / 统计，初始第一个选中），用改 `aria-selected` 模拟切页：

| # | 断言 | 实测 |
|---|---|---|
| 1 | 对话标签选中：看板照常显示 | ✓ `node=2 card=1 child=5` |
| 2 | 切「编队」：完全不渲染 | ✓ `node=0 card=0 child=0` |
| 3 | 切「上下文」：同样不渲染（不是只对编队特判） | ✓ 全 0 |
| 4 | 切「统计」：同样不渲染 | ✓ 全 0 |
| 5 | 切回「对话」：看板自动回来，localStorage 未清 | ✓ `node=2 card=1 child=5` |
| 6 | 标签条消失（空白新会话/仅对话视图）：按对话页显示，不误伤 | ✓ `selected=null node=2` |
| 7 | R256 不回退：`activePanelId="plugins"` 时即便对话标签选中也不渲染 | ✓ 全 0 |
| 8 | 全程 0 pageerror / 0 console.error | ✓ |

**8/8 通过**。**反假对照**：`PITWALL_CLIENT` 指向部署前（R257）的线上 client 跑同一组 → **5/8，3 条红**：
切到 编队 / 上下文 / 统计 时各留下 `node=2 card=1 child=5`，正是截图里看板盖住页面的情形。

受影响回归（无窗口单组，全部 exit 0）：`panel-scope-r256`、`hooks-order-r232`、`meta`、`foot-display-r255`、`anim-alive-r255`、`lite-spin-r257`。

## 四、部署与线上取证

覆盖 `~\.dsh\profiles\desktop\node_modules\dsh-pitwall\client.js`（sha256 前缀 `B626DE46DEC64129`，与工作区一致）。
宿主 client-modules 的 HMR watch 自动重建 bundle：

- 新 rev `e19d8e75bbbc`，`GET /plugins/??dsh-pitwall/client.js&rev=e19d8e75bbbc` → **200 / 590105 字节**；
- 内容含 `readChatTab` / `data-conversation-tabs`（本轮）、`activePanelId !== undefined`（R256）、`actActive`（R255），
  **不含** lite 的两条停用规则（R257）。

在 DSH 窗口按 **Ctrl+R**（或关窗重开）加载到新代码即可；没有改宿主 `index.js`，**不需要重启 DSH**。

## 五、边界与依赖

- 判定依赖 DSH 的标签条 DOM 契约：`[data-conversation-tabs]` 里的 `role="tab"` 与 `aria-selected`，以及「对话 = chat 视图 = order 0 的第一个可见标签」。DSH 若改这套结构，最坏情况是回退为「始终显示」（不会把对话页误隐藏）；届时同步改 `readChatTab` 即可。
- 如果用户把「对话」标签取消固定、收进「更多」菜单：选中对话时第一个可见标签不是 chat（`aria-selected` 都不为 true），会误隐藏——罕见操作；真遇到再按 `ViewsMoreMenu` 补判。
- 与 R256 互补：R256 管 MainPanel（插件页/设置页），R258 管同会话内的非对话视图标签；两者任一判定「不在对话」就整块不渲染。
- 与之前相同：改动只在工作树（未 commit），真实界面靠 profile 副本；没有重启/杀死 DSH 进程，也没有弹窗/跑全量。
