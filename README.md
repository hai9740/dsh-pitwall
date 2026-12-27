# dsh-pitwall — 会话看板

DeepSeek Harness 插件：在会话栏右侧外的浮窗里盯住所有工作区的会话（默认「全部」；表头可切回只看当前会话所在目录的「本工作区」），谁在跑、谁在等你、谁挂了、谁刚跑完、各自烧了多少 token、上下文快满了没，点一行切过去。
浮窗可以拖，松手自动吸附到「会话栏右边 / 窗口右边」这两条线（左边那条贴着左侧会话栏的右边框，不压会话列表），靠近垂直中线会带动画回中；双击表头复位，右键表头出停靠菜单。

每行右侧有上下文占用圆环（>80% 橙、>95% 红），表头下方可按状态筛（全部 / 等我 / 在跑 / 失败）。满宽列表**全量渲染、滚动条上下滚**（第 209 轮起不再有「另有 N · 展开」分批）。拖表头任意空白/标题处可换边（拖动中提示线亮起目标侧，Esc 取消），调宽把手 12px 热区（键盘 ←/→、双击回自动宽）；底边 5px 高度把手上下拖可调高（键盘 ↑/↓、End、双击回自动，第 210 轮）。

动效只动 transform / opacity，三档开关（`full / lite / off`，默认 `lite`；系统开了「减少动态效果」时默认 `off`），不随运行中帧时自动降档；键盘 `↑↓` 选行、`Enter` 切过去、`Esc` 收起、看板内按 `/` 聚焦搜索框。窄条悬停能看合计 token，不用展开。

灵感来自 macOS 上的 [Pitwall](https://pitwall.oasislab.dev)，但落点不同：那边是菜单栏 App，
这边是 Web GUI 的 `shell.overlay` 插槽，数据走宿主已有的 Client 服务与本插件自己的宿主路由，不扫侧栏 DOM；宿主侧在 Client 服务缺失时会读投影缓存与会话日志尾部（日志扫描 30 秒节流），只用于判定回合是否干净结束，不做全文索引。

「✦ 已达成」组头右侧有「一键已完成」：一下把整个已达成组标为已读并清空（4 秒内可撤销）。默认「深海」皮肤是 DSH 官方暗色 + dsh-go 雾蓝玻璃（14px 圆角、link 蓝顶边水线、鲸鱼标）。

## 安装

```
dsh plugin --profile desktop add github:hai9740/dsh-pitwall
```

（npm 包发布后也可 `dsh plugin --profile desktop add dsh-pitwall`）也可以在 DSH 的「插件」页 →「发现」里搜「会话看板」安装。

装上后在插件页启用。**client.js 改动关闭窗口重开可让界面先看到，但正式生效（含宿主路由与回退包一致性）必须整体重启 DSH；index.js（host 路由）改动必须整体重启 DSH**，停用→启用只重载客户端，不换宿主模块。

## 结构

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 半边：`GET /plugin/dsh-pitwall/state` 一次快照读 12 个投影（用量/上下文/续跑/计划/目标/待办/模型/会话元数据/turn 边界/统计/工作目录/标题）；另有 `GET /tokens`（旧版兼容）、`GET|POST /trash`、`GET|POST /archive`（返回 `ids` + 带标题的 `items`）、`POST /cancel`（可选能力） |
| `client.js` | 全部界面逻辑：浮窗组件、排序、token 显示、切换会话、样式、内置中英文字典 |
| `cordis.patch.yml` | 插入 `dsh-pitwall` 一行 |
| `locale/*.json` | 插件市场与插件页显示的标题、说明、详情页指向 |
| `docs/DETAIL.md` | 插件详情页正文 |
| `docs/VERIFY-AFTER-RESTART.md` | 批量改动后的真机对照清单（客户端模块缓存换不掉，改完要重启才看得到；照这张表逐项对） |
| `docs/R183-HOST-HARDENING.md` | 第 183 轮宿主数据安全：回收站回滚、还原冲突、路径穿越、id 变体扫描、单组超时 |
| `docs/R187-ARCHIVE-LIST.md` | 第 187 轮已归档会话逐条恢复：宿主 `items` 协议、标题回退、面板交互与测试 |
| `test/smoke.mjs` | 客户端离线测试（渲染 / 排序 / 拖动 / 搜索 / 演示等） |
| `test/host.mjs` | 宿主半边投影折叠测试 |
| `test/dock.mjs` | 贴边纯计算测试（展开 / 收起 / 量不到 / 兜底） |
| `test/audit.mjs` | **回退审计**：逐个回退关键修复，验证断言真的会变红（防假测试）；`from` 对不上原文时按**失败**算，不会静默跳过 |
| `test/preview.mjs` | 预览页自检：CSS 抽得出、五档状态齐全、深色变量注入、无残留模板插值 |
| `test/jitter.mjs` | **抖动回归**（10 道防线）：位置/宽度写入守卫、侧栏阈值、不过冲缓动、ResizeObserver 单次、stateMap 复用、FLIP 用 offsetTop 量位置、换一屏不位移、居中态定心高度、档位内次序粘着、关滚动锚定 |
| `docs/loading-gallery.html` | 动画图标选择画廊（R/D/P/X/Y/S 六类 27 款），先生选中的会做进看板 |
| `test/meta.mjs` | 元数据一致性：版本 / 描述 / DETAIL 章节 / 调试残留 / README 同步 |
| `test/robust.mjs` | 异常输入：宿主服务返回脏数据时插件不抛错（抛错会白屏） |
| `test/host-trash.mjs` | 回收站路由（宿主侧）：真搬不是重建、两种目录命名、还原回原位、坏 meta 不猜位置、路径穿越拒绝、目标已存在不覆盖 |
| `test/scan-id-variants.mjs` | 日志扫描只认两种 id 前缀：`session-*` 与历史目录 `会话-*` 都能扫到，结果 key 用会话表 id，历史目录不读 |
| `test/host-archive.mjs` | 归档路由（宿主侧）：真调 `workspaceRegistry`、不带 `stopActivity`、在跑不许归档 |
| `test/archive-trash.mjs` | 右键删除和归档（客户端）：不乐观更新、被拒要说清原因、两步确认、底栏入口可点 |
| `test/run-loader.mjs` | **在跑加载动画**（第 152 轮）：六层都在动、皮肤只换色不换几何、逐相位像素实测够夸张、stall/lite/off 该停的都停 |
| `test/run-speed.mjs` | **在跑动画的速度跟着任务吞吐走**（第 152 轮后半）：tok/s 算法与五档边界、喂两帧 `/state` 看掉档、档位→CSS 变量→六层真实时长、赛博皮肤、换档不改布局 |
| `docs/R152-RUN-LOADER.md` | 第 152 轮「在跑动画更夸张」的设计与实测：六层表、像素幅度、成本 A/B、踩坑 |
| `test/statemap-fields.mjs` | **stateMap 的字段与指纹对不对得上**（第 156 轮）：数 entry 字段与 sameStateMap 比对项，没比的必须写进豁免表并给理由，再离线喂「只差一个字段」的载荷验证指纹真认得出 |
| `test/unread-persist-r269.mjs` | **达成提醒跨重启持久化**（第 269 轮）：localStorage 两张表（`pending-done` 待读达成 / `alert-ack` 已确认）的 key 与 `{v:1}` 结构、坏数据/权限异常兜底、上限 200/400、`buildRows` 把持久表里的 idle 会话恢复成 done+unread（当前会话不恢复、旧 13 参调用不受影响） |
| `docs/R156-STATEMAP-FIELDS.md` | 同一个坑摔两次（`spd`、`title`/`events`）之后，把「字段清单」交给机器数：豁免表要写理由、变异验证、以及那条偶发红的断言是怎么修好的 |
| `test/port-map.mjs` | **没有两组测试抢同一个端口**（第 157 轮）：从五种写法里数出每个文件实际监听的端口、两两求交集；再反过来查「起服务器却数不出端口」和「占端口却没进套件」。这个坑摔过三次，每次都是「单跑全绿、全量偶发红」 |
| `docs/R157-PORT-MAP.md` | 三次端口撞车的同一副面孔（一句无关的版本号）、为什么静态数比人记可靠、两份真撞车是怎么被这一组当场抓出来的 |
| `docs/R158-THROUGHPUT-AND-FLAKE.md` | 吞吐数字的两处出口（复制信息 / 读屏标签）与「0 = 没测出来」；发版时 `copy-title` 整组红的真因是 Playwright 的「等稳定」而不是功能，9 处真实指针右键统一改走 `contextMenu` 兜底 |
| `test/live-verdict.mjs` | **活宿主判定分五种状态**（第 159 轮）：只有「改了没 bump」会拦住发版，「宿主还没重启」判绿不报警，「探不到」说成没测；并核验发版脚本 / 交付 README / 探测工具三处用的是同一份实现 |
| `tools/live-verdict.mjs` | 判定本身（纯函数 `verdictOf(probe)`）：`verified` / `changed-without-bump` / `needs-restart` / `unreachable` / `no-result`，每种都带 title、detail、下一步 |
| `docs/R159-LIVE-VERDICT.md` | 为什么这条探测在发版流程里**永远不可能通过**（bump 跑在探测之前），以及把一句话拆成五种状态之后，谁该红、谁该绿 |
| `test/two-tools-agree.mjs` | **两个核对工具不许各说各的**（第 160 轮）：起假宿主把 `host-live-check` 与 `after-restart-check` 都真跑一遍比判定码；钉死「宿主数据面空」不许冒充「源码没上屏」（旧版 `❌ 有 2 项没到位` exit 1 → 现在 exit 3 且判定仍 `verified`）|
| `docs/R160-TWO-TOOLS-AGREE.md` | 同一台宿主上两个工具的相反结论、两层判断混进一个计数器的根因、退出码四档，以及「统一了实现不等于统一了结论」 |
| `test/scroll-body.mjs` | **列表可滚动**（第 161 轮）：40 条会话渲染 14 行而不是 6 行、body 真溢出、`overflow-y:auto` + `flex:1 1 auto` + `min-height:0`、滑条规则与主题变量、`scrollTop` 与真滚轮都滚得动、滚到底最后一行进视口、「展开」追加后仍能滚到新底部、head/foot 不被挤缩 |
| `docs/R161-SCROLL.md` | 为什么「不能滚」的真因是 `overflow:hidden` 把展开出来的一批行裁掉、三处改动各自缺了会怎样、`background` 简写吞掉 `var()` 的坑、headless 隐藏滑条与合成 `WheelEvent` 两个量法坑，以及滚动容器的成本复测 |
| `test/pin-visible.mjs` | **置顶显示**（第 162 轮）：历史置顶的老会话必须被画进 ★置顶 组（原来是从截过的前 14 行里筛，排在第 14 行之外就消失）、置顶行不重复、展开只追加非置顶行、失效置顶不画空组、窄档不被置顶撑高、满 8 条再置顶要说明白 |
| `docs/R162-PIN-VISIBLE.md` | 「历史置顶丢失」真因：置顶行原来从 `rows`（已按 limit 截成前 14 行）里筛；为什么预算给了 `allRows`；满 8 条不许悄悄顶掉；变异验证与复现夹具 |
| `test/scroll-reset.mjs` | **滚动位置复位**（第 163 轮）：滚到半截再搜索 / 换筛选 / 切范围必须回到顶部（新结果少于一屏时浏览器把 scrollTop 夹到新的 scrollHeight，人停在列表尾巴上，看着像「搜不到」）；反向还守着「轮询重渲染与点『展开』加载更多绝不许把人弹回顶部」 |
| `docs/R163-SCROLL-RESET.md` | 滚动容器带来的新坑：实测 scrollTop 131 = max、第一行 top = −104px 的复现；为什么复位要挂在 search/filter/showAll/mode 上而不是「每次重渲染」；变异验证（把 `box.scrollTop = 0` 改掉 → 4 条红，且「展开」两条仍绿） |
| `test/scroll-anchor.mjs` | **滚动视野钉住**（第 164 轮）：同一内容里轮询来了新会话、且插在正在读的那一行上面时，那一行必须留在原地（scrollTop 按差值补回一行）；本来在顶部则不补；换内容仍必须回顶部；连续来多条、锚点行被挤出列表时不许崩 |
| `docs/R164-SCROLL-ANCHOR.md` | 「看着看着跳一下」的真因：`overflow-anchor:none` 是为位移动画关的，关掉之后浏览器不再代我们钉住视野；为什么锚点要在 scroll 里记「id + 相对偏移」；为什么判「视野动没动」不能量「第一条可见行」（新行插在上面会露出半截） |
| `tools/preview.mjs` | 从 `client.js` 抽 CSS 生成**静态预览页**：不用重启 DSH 就能看四种状态（改视觉时用它迭代，比真机截图快得多） |
| `tools/skin-biotech.mjs` | 生成**生物科技皮肤样张**（`_shots/skin-biotech.html`）：令牌、四种状态形态、12 枚图标、动效、特效开关全在一页上；样式规范见 [docs/SKIN-BIOTECH.md](docs/SKIN-BIOTECH.md) |
| `icon.svg` | 插件图标 |

跑法（在插件目录下）：

```
node test/meta.mjs    # 元数据一致性
node test/dock.mjs    # 贴边与宽度纯计算
node test/smoke.mjs   # 客户端渲染与交互
node test/host.mjs    # 宿主半边投影折叠
node test/robust.mjs  # 异常输入不崩
node test/preview.mjs # 预览页生成自检
node test/jitter.mjs  # 抖动回归（位置写入守卫 + 缓动不过冲）
node test/audit.mjs   # 回退审计（会临时改写 client.js，结束自动恢复）
node tools/test-all.mjs  # 全套（快组顺序 + 慢组并行，结果落 test/last-run.json）
```

改视觉时的循环（几秒一轮，不用重启 DSH）：

```
node tools/preview.mjs        # 生成 _shots/pitwall-preview.html
```

> 那台机器换不掉客户端模块缓存，真机截图永远滞后一版；**预览页是唯一能立刻看到效果的途径**。
> 所以它自己也有自检（`test/preview.mjs`）——它坏了会直接报红，不会让人拿着错的预览页调设计。

## 依赖的外部接口

- `shell.overlay` 插槽（`@deepseek-ai/dsh-client-ui-layout`，root / list）
- 根插槽 hooks `useSessions`、`useSessionStatus`（`@deepseek-ai/dsh-client-ui-session`）
- 根插槽 hook `usePanelInfo`（`@deepseek-ai/dsh-client-ui-layout`）
- Client 服务 `uiWorkspace.openSession`（`@deepseek-ai/dsh-client-ui-workspace`）
- Host 服务 `webServer`（注册 token 用量路由；会话用量来自 `sessionQuery` / `sessionProjections` / `sessionProjectionCache`）

都存在时正常工作；`uiWorkspace` 取不到时看板只显示、点了不跳，不报错。

详细边界见 [docs/DETAIL.md](docs/DETAIL.md)。
