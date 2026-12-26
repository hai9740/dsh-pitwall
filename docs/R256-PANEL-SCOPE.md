# R256 — 浮层只在对话主视图显示（插件页 / 设置页不再被盖住）

先生原话（2026-12-26）：

> 「插件窗口在非对话界面不应该显示，比如说插件页面不应该显示，反而产生了遮挡」

## 一、真因

插件把看板注册在 DSH 的 `shell.overlay` 槽位上：

```js
ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'dsh-pitwall', order: 60, locale: NS }, …))
```

`shell.overlay` 是**常驻**的，不区分主视图。DSH 0.4 的 layout 用一个字段表示当前位置：

```ts
// @deepseek-ai/dsh-client-ui-layout  src/client/service.ts
readonly activePanelId: MainPanelId | null
```

- `activePanelId === null` → 会话 / 对话视图（layout 的 `DocumentTitle` 也是拿它判「该显示会话标题」）；
- `activePanelId` 非 null → 插件页、设置页、用量页等 **MainPanel**。

原先插件从不读这个字段，所以切到插件页/设置页时浮层还挂着，直接盖在页面上。

## 二、修复

`client.js` 的 `PitwallOverlay`（`shell.overlay` 注册入口）在渲染前读 `usePanelInfo`：

```js
const info = typeof usePanelInfo === 'function' ? usePanelInfo((value) => value) : null
const panelId = info !== null && typeof info === 'object' && info.activePanelId !== undefined
  ? info.activePanelId : null
if (panelId !== null && panelId !== '') return null   // 插件页/设置页：一个节点都不建
return h(Panel, …)
```

- **非 null 直接 return null**：不是「透明/隐藏」，而是整块不创建 —— 没有 `.dsh-pitwall-node` / `.shell` / 卡片 / 待机胶囊 / 窄条，`#overlay` 容器为空，也不会启动任何轮询或求值。
- **兼容**：老宿主 / 测试桩只给 `activePanel`（会话 id）、没有 `activePanelId`，undefined 按「对话视图」处理，所以旧版与夹具都不被误伤。
- 切回对话视图时 `usePanelInfo` 的快照变化会触发重渲染，浮层照原样出现（状态都在 localStorage，不丢）。

## 三、验证

`test/panel-scope-r256.mjs`（独立端口 9497，`@browser-group`）：

| # | 断言 | 结果 |
|---|---|---|
| 1 | client.js 的 overlay 入口按 `activePanelId` 判主视图，guard 在 `return h(Panel…)` 之前 | ✓ |
| 2 | `activePanelId=null`（对话视图）：浮层照常渲染（节点/卡片/窄条/overlay 内容都在，0 boot 报错） | ✓ `node=2 card=1 overlayChildren=5` |
| 3 | `activePanelId="plugins"`：完全不渲染 —— node/shell/card/standby/rail 全 0、`#overlay` 子节点 0 | ✓ |
| 4 | `activePanelId="settings"`：同样完全不渲染（不是只对 plugins 特判） | ✓ |
| 5 | 没有 `activePanelId`（老宿主/桩）：按对话视图正常显示 | ✓ |
| 6 | 三种视图切换全程 0 pageerror、0 console.error | ✓ |

**6/6 通过**。**反假对照**：`PITWALL_CLIENT` 指向 R255 部署前的备份 client（无 guard）跑同一组 → **4/6，2 条红**：`plugins` 与 `settings` 场景各留下 `node=2 / overlayChildren=5`，正是用户看到的遮挡。

配套夹具 `test/fixtures/boot-flip.js` 的 `__usePanelInfo` 桩补了 `activePanelId`（默认 null，用例用 `window.__panelId` 模拟切页），保证「桩也有真实宿主的字段」。

## 四、部署与线上取证

真实界面加载的是 profile 里的**副本**（详见 `docs/R255-FOOT-DISPLAY.md` 第五节）：
`C:\Users\asus\.dsh\profiles\desktop\node_modules\dsh-pitwall\client.js`。本轮已覆盖并核对 sha256 与工作区一致
（`DFC1BF9DDDC5D4DC`）。

`dsh-client-modules` 的 HMR watch 会自动发现 bundle 文件变化并重建（`clientModules.rebuilt` → rev 更新）：

- 部署后按文件 `mtime/ctime/size` 算出的新 rev = `5ded1a5f4fc7`；
- 请求 `http://127.0.0.1:<当前端口>/plugins/??dsh-pitwall/client.js&rev=5ded1a5f4fc7`
  返回 **200 / 587917 字节**，内容**含 `activePanelId !== undefined` 的 guard、也含 R255 的 `actActive`**。
- 结论：宿主已经在提供新代码；在 DSH 窗口按 **Ctrl+R**（或关窗重开）即生效，**不需要重启 DSH**
  （本轮没有改动宿主 `index.js`）。

## 五、已知边界

- 判定依据是 layout 的 `activePanelId`：只要是非 null 的 MainPanel（插件页、设置页、用量页、任何第三方面板）都会隐藏；
  若日后 DSH 新增「对话内的子面板」也占用 `activePanelId`，需要按具体 id 白名单放行——目前没有这种面板。
- 「隐藏」是整块不渲染，不是保留占位；因此从插件页切回对话视图时是重新挂载（动画会重新入场，属预期）。
- 与 R255 相同：改动只在工作树（未 commit），真实界面靠 profile 副本；本会话没有重启/杀死 DSH 进程。

## 六、后续（R258）：会话内的其它标签页也算「非对话」

R256 只按 `activePanelId` 判 MainPanel；同一个会话里的「上下文 / 编队 / 统计 …」是 `conversation.view` 标签页，
切换时 `activePanelId` 仍为 null，R256 拦不住（先生截图：停在「编队」页被盖住）。
R258 在 `PitwallOverlay` 里再读 DSH 的视图标签条 `[data-conversation-tabs]` 的第一个 `role="tab"` 的
`aria-selected`（「对话」= chat 视图 order 0 = 第一个）；第一个未选中就整块不渲染。详见 `docs/R258-VIEW-TAB-HIDE.md`。
