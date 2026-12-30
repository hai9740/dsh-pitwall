// 按 last-run.json 自动生成测试清单表，写进文档（替换 <!-- TESTTABLE --> 标记之间的内容）
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
// ⚠ fileURLToPath，不是 pathname（第 86 轮，工程八审）：
// pathname 不做 URL 解码 —— 中文变成 %E5%B7%A5…、~ 变成 %7E，fs 必然 ENOENT。
// 交付包正好解到 E:\工作DSH\数智化\（中文路径），一撞就崩。
const ROOT = fileURLToPath(new URL('../', import.meta.url))
const DOC = ROOT + 'docs/SKIN-BIOTECH.md'
const LAST = ROOT + 'test/last-run.json'

if (!fs.existsSync(LAST)) { console.log('还没有 last-run.json，先跑一次 test-all'); process.exit(1) }
const last = JSON.parse(fs.readFileSync(LAST, 'utf8'))

const PURPOSE = {
  'doc-health': '文档/编号/目录/断言数自查',
  'compat-dsh-04': 'DSH 0.4 兼容声明与注入键离线核验：engines.dsh 同时兼容 0.3.0-rc.4 与 0.4.0-alpha.1、inject 用冒号键 uiSession:sessionStatus 且保留 uiSession 根键、属性访问仍为点号',
  'check-delivery-poison': '交付一致性检查的**反例**：毒包（包内旧、sidecar 新）/ 包内缺文件 / 树上不符 / zip 截断，五种坏法都必须被抓住（第 140 轮）',
  'log-tail-window': '日志扫描别全解：尾部窗口逐档放大，结论必须与全解一致、真没解整份、找不到时不许编、作用域要标 tail/whole（第 150 轮）',
  meta: '元数据、CSS 规范、皮肤特异性、阈值钉死',
  sparkline: '时间窗 20 格、空窗可见、固定标度、hover 提示（第 76 轮）',
  'sparkline-window': '按 ctx.window 分档的**行为**断言：112k=9px / 423k=12px（第 93 轮）',
  'dedup-by-id': '去重按 part 身份不按段文本：事件正文含「待批准」且被 · 夹住时不许被删（第 133 轮）',
  'kid-unknown-honest': '未知孩子不说成完成（1 ?）/ 败孩子不冒充等待（12m 不是 3h）/ 无时间戳不借父行时长（第 131 轮）',
  'title-fallback': '会话标题兜底：DSH useSessions 给 null 时必须吃宿主 title 投影（否则整板「新会话」）+ summary 优先 + 零 token 会话不许被丢掉 + 搜索同一判据（第 139 轮）',
'rename': '右键改名：走 sessions.using(id,{source},ref=>ref.binding.session.rename(t))，不是 sessions.rename(id,t)；四条分支（成功/宿主拒绝/回调抛错/无 using）都要看行标题真的变没变（第 139 轮）',
  'focus-offset': '焦点环偏移只有两档且都来自变量：Tab 走查读 computed style，证明兜底规则真的生效（第 138 轮写死 3px 时实测全是 2px，而静态正则照样全绿）（第 139 轮）',
  'raildot-phase': '窄条方点与主数字同一判据，三组夹具（全今天/混合/全昨天）方点数都必须等于主数字（第 130 轮）',
  'visual-readability': '面板**真的**不透底：同一夹具渲两遍，唯一变量是面板背后有没有铺聊天正文，面板矩形内最大级差必须 ≤8（旧版实测 17、外层 opacity 变异实测 59）（第 129 轮）——⚠ 它**只**管透底，不管 N ▾；「N ▾ 够不够大」见 chevron-ink',
  'chevron-ink': '「N ▾」那个三角形**量屏幕像素**：同一夹具渲两遍，唯一变量是三角画不画，量它纵向墨迹必须 ≥6px（评审线 5px + 1px 余量；12px 盒子恰好 5px 压在线上必红、10px 实测 4px 必红、当前 13px 实测 7px）+ 数字仍在文本里 + 可访问名带数字 + aria-expanded（第 141 轮）',
  'port-discovery': '端口发现**真的能找到宿主**：不再暴力扫 50000-65535（冷启动 /state 实测 59142ms，每口 120ms 必然全 miss），改成问进程表 + netstat；找不到时不许说成「一切正常」（第 141 轮）',
'panel-opacity': '面板不透底**量像素**：同一夹具渲染两遍，唯一变量是面板背后有没有铺聊天正文，面板矩形内变化像素必须 <1%（旧版实测 49.03%，负控会红）（第 140 轮）',
  'provider-icon': '会话行上的提供商图标：先认 model 前缀再认 provider（303/411 行 provider 是网关 magpie，只看 provider 会全画成同一个 Magpie）；<img> 必须真的解码出来（naturalWidth > 0，缺 xmlns 时 12x12 破图框照样绿）；位置在圆点与标题之间、不许进 -ttl/-sub（会污染 9 个测试读的 textContent）；认不出的不编假 logo；代价每行 11px 已量（第 143 轮）',
  'pv-fail-slot': '预览面板标题说几个就要能点到失败那一类，且 fail 仍排在 wait 之后（第 122 轮）；**「要你管的没列出」必须自己一行说清楚**，不许靠「还有 N」兜底（第 142 轮，可观测十二审的「标题 4 / 列表 3」）',
  'press-feedback': '按压/回弹/焦点环三件套（参考 ui-moments）：45ms 按压 + 1.16 过冲回弹 + 3px 焦点环兜底，且位置过渡仍不过冲（第 138 轮）',
  'after-restart-selfcheck': '重启后验收工具本身不假绿：五种宿主状态（全对/版本串不同/index不同/client不同/老宿主不报）都判对（第 136 轮）',
  'host-hash-mismatch': 'host-live-check 能抓「版本串一样但代码不同」：index.js 那一半 + client.js 那一半都要验（第 126 / 135 轮）',
  'toc-halfbroken': 'TOC 标记半损必须报错（只剩 BEGIN / 只剩 END / END 在 BEGIN 前），正常态仍幂等（第 125 轮）',
  'kid-done-visible': '孩子干完了要发得出去、且不抢「等我」的预算（3 成 vs 1 等，第 121 轮）',
  'kid-wait-age': '孩子在等的等待时长发得出去、且不报错源（45m vs 父行 5m / 15m vs 父行 45m，第 120 轮）',
  'collapsed-fail': '收起态冷启动的失败维（无缓存 + 孩子挂了，窄条必须报 1 不是 0，第 119 轮）',
  'visibility-compact': '窄档 264px 下的可见性扫描（同一套断言，另一个世界，第 99 轮）',
  'gray-dot': '孩子挂了（status 无条目）时父行圆点必须玫红、落在失败组、能被筛出来（第 94 轮）',
  dock: '贴边计算、卡住两级判定（边界两侧）',
  smoke: 'DOM 渲染、分组、结算行、等待标签、搜索高亮',
  host: '宿主半边：路由、权限、缺 hook 兜底',
  'host-cancel': '写路由 /cancel（405/空id/非字符串/服务未挂/error.code/4096上限）',
  robust: '异常输入不崩、文案回落',
  preview: '预览页产物内容（五档/三宽/皮肤块/浮层样式）',
  jitter: 'FLIP 位移、换屏不位移、档内次序',
  audit: '测试有效性（mutation 能否被抓）',
  events: '最近事件提取（三类事件/取尾部/脏输入/无时间戳）',
  'events-ui': '最近事件上屏（run 行也显示 / 空行不受影响 / 无异常）',
  'actions': '三个动作（要批什么 / 批准拒绝 / 停止 POST）',
  'visibility-scan': '副标题可见性（scrollWidth > clientWidth 即被裁）',
  cyber: '赛博皮肤逐项生效',
  regression: '10 项功能（筛选/周期/置顶/撤销/确认/定位/滚动/导出/收起）',
  'visual-skins': '三套皮肤独有标识互不串',
  acceptance: '六步日常用法',
  'collapsed-rail': '收起态待办分级（1 条慢 / 5 条快）',
  'export-periods': '本周/本月导出只含对应周期',
  'search-prefix': '@pin / @done 前缀（含大小写与关键字组合）',
  'skin-cycle': '皮肤菜单 8 格直选 + 深海品牌皮（鲸鱼水印/选中行左轨）+ 旧 none 升级',
  'skin-contrast': '第185轮八套皮肤浅色可读性：标题/组头/菜单/菜单段标题均 >=4.5、窄条宽 44px 且不裁大鲸鱼',
  'visual-r184': '第184轮视觉 7 条：组头单行、标题不按状态染色、空态三点信号、赛博扫描线底层 6px、浅色危险菜单深红、窄条右键皮肤入口',
  'interaction-r188': '第188轮交互 6 条：允许/拒绝命中区不重叠、置顶滚进视口、搜索期周期组头不可点',
  'skin-texture-r189': '第189轮视觉 24 条：四套皮肤纹理可见且互不相同（安全警示带、铜绿细砂、夜巡星点、靛蓝网格）',
  'r193-a11y-visual': '第193轮交互/视觉 11 条：浅色危险/完成底色、紧凑 padding、标题和菜单命中区、搜索焦点、列表语义',
  'r194-polish': '第194轮打磨 15 条：列表语义、标题 pointer/右键回焦、第一次↓移动、八皮肤菜单实色、周期 chip/归档按钮 24px、重命名分组、紧凑 34px、浅色选中筛选对比度、清空搜索回焦',
  'dock-reset': '真实双击表头复位',
  'dock-toggle': '一键换边按钮：方向、往返、记住、几何、读屏',
  'key-nav': '↑↓ / Home / End 列表导航',
  'esc-priority': 'Esc 先关浮层、再收起',
  'copy-title': '右键复制标题内容正确',
  'host-trash': '回收站路由（宿主侧）：真搬不是重建（原字节逐字比）、两种会话目录命名都认、文件不在就不许报成功、还原回原位、坏 meta 不猜位置、越权 origin 拒绝、路径穿越拒绝、目标已存在不覆盖（第 151/183 轮）',
  'host-archive': '归档路由（宿主侧）：真调到 workspaceRegistry、不带 stopActivity 会被拒、在跑不许归档、服务未挂要说清「不具备」而不是「失败」、error.code 要透出来（第 151 轮）',
  'archive-trash': '右键删除和归档（客户端）：归档/取消归档只发一次 POST 不乐观更新、被拒时行还在且说清为什么、移入回收站两步确认、底栏两个入口可点、404 与拒绝各有各的提示（第 151 轮）',
  'run-loader': '在跑加载动画：六层都在动（主环/轨道弧/中心核/冲击波/仪表环/当前行横扫）、没被皮肤各写一套几何、像素实测够夸张（半径与墨迹）、stall 六层全停、lite 只留环+核、off 零动画（第 152 轮）',
  'statemap-fields': 'stateMap 的每个字段要么进指纹、要么写明为什么不进：正则数 entry 字段与 sameStateMap 比对项、豁免表必须带理由且不许过期，再离线喂两份只差一个字段的载荷验证指纹真认得出（第 156 轮）',
  'port-map': '没有两组测试抢同一个端口：从 startServer/shoot/listen/port:/常量+偏移/env 默认值五类写法里数出每个文件实际监听的端口，两两求交集；再反过来查「起服务器却数不出端口」「占端口却没进套件」（第 157 轮）',
'live-verdict': '活宿主探测的判定分成五种状态：只有「改了没 bump」会拦发版，「宿主还没重启」不报警，「探不到」说成没测；三个消费方（发版脚本 / 交付 README / 探测工具）共用一份实现（第 159 轮）',
'two-tools-agree': '两个「核对」工具不许各说各的：起假宿主、把 host-live-check 与 after-restart-check 都真跑一遍，比它们对同一台宿主给出的判定码是否一致；并钉死「宿主数据面空」不许冒充「源码没上屏」（旧版说 ❌ 有 2 项没到位 exit 1，现在 exit 3 且判定仍是 verified）（第 160 轮）',
  'run-speed': '在跑动画的速度跟着任务吞吐走：tok/s 怎么算（EMA 涨落不对称、不算负速度）、五档边界两侧逐条对、喂两帧 /state 看档位掉下来、档位→CSS 变量→六层真实 animation-duration、赛博皮肤也生效、换档不改布局、重开面板首屏不被 localStorage 旧快照污染、几小时的间隔不算一窗（第 152 轮后半 / 第 155·156 轮）',
  'scroll-body': '列表可滚动（第 161 轮）：满宽渲染 MAX_ROWS=14 行而不是一屏 6 行、body 真溢出、overflow-y:auto、flex:1 1 auto + min-height:0、滑条 ::-webkit-scrollbar 规则与主题变量、隐藏原生滑条时改查规则、设 scrollTop 与真滚轮都能滚、滚到底最后一行进视口、点「展开」追加后仍能滚到新底部、head/foot 不被挤缩、窄档仍按高度收',
  'scroll-reset': '滚动位置复位（第 163 轮）：滚到半截再搜索/换筛选/切范围必须回到顶部（否则新结果少于一屏时停在尾巴上，看着像搜不到）、清空搜索也回顶部、轮询重渲染与点「展开」加载更多绝不许把人弹回顶部（只做前半句会写成每次重渲染都归零、更糟）',
  'rail-provider': '窄条（收起态）来源图标（第 165 轮）：每颗方点画的是「哪一家的会话」而不是阶段、同一排里 8 家颜色两两能分开（最小指纹差 ≥12%）、16×16 不许缩水、阶段与未读改成右下角小徽章（颜色实测为实色）、读屏说的是来源不是阶段、「今天」不额外挂徽章',
'rail-overflow': '窄条一排画不下时不许悄悄吞（第 166 轮）：12 条要你管 → 10 个槽位、最后一颗是「＋3」且不是会话、前 9 颗里失败没被全挤掉、芯片与方点同尺寸同轴、点它/按 Enter 只展开面板、正好 10 条与 4 条都不画芯片',
  'rail-a11y': '窄条键盘与命中区（第 167 轮）：16px 视觉外有 24×24 命中区、相邻中心距 ≥24、整条只有 1 个 Tab 停靠点、↑/↓ 循环与 Home/End 到首尾（芯片在链尾）、读屏先念状态再念来源和位置（第 n/m）、芯片文字不溢出',
  'scroll-anchor': '滚动视野钉住（第 164 轮）：同一内容里轮询来了新会话（插在当前这行上面）时，正在读的那一行必须留在原地、scrollTop 按差值补回；本来就在顶部则不补（让新东西自己进视口）；换内容仍必须回顶部（第 163 轮的纪律不许退化）；连续来多条、锚点那行被挤出列表时不许崩',
  'pin-visible': '置顶显示（第 162 轮）：历史置顶的老会话必须被画进 ★置顶 组（不能因为排在第 14 行之外就消失）、置顶行不重复、展开只追加非置顶行、「另有 N」与非置顶行同口径、失效置顶不画空组、窄档不被置顶撑高、满 8 条再置顶要说出来（不许悄悄顶掉最早一条）',

  'review-fixes': '评审修复回归：keepAlive / 重命名失败提示 / 调宽档位',
  'scan-budget': '投影缓存扫描预算逐轮推进（第181轮，对抗性评审）：120 个投影文件、单轮预算 80，第一轮读 80、第二轮继续读到 120，不是「第 81 个以后永不读」',
  'scan-id-variants': '日志扫描认两种 id 前缀（第183轮，工程评审）：`session-*` 与历史目录 `会话-*` 都能扫到、结果 key 用会话表 id、历史目录不读、非法 key 忽略',

  'menu-keyboard': '菜单键盘完整路径（第 177 轮，可访问性评审）：Shift+F10 打开后焦点进入首项、↑↓/Home/End 在菜单内移动、Esc/Tab 关闭并把焦点还给原行，菜单根有可读名称',
  'a11y-semantics': '无障碍语义：按钮里不许套按钮（第 178 轮，可访问性评审）：展开态行是 listitem 且保留可聚焦与真子按钮、收起态窄带是 group 且主数字是唯一 Tab 入口、整个面板不存在 button button 嵌套',
  'perf-r178': '默认皮肤不背装饰债（第 178 轮，性能评审）：deepseek 默认皮肤不渲染 4 层 blur/无限动画装饰、生物皮肤仍有装饰；60 个 scroll 事件只触发 1 次组查询（rAF 合并生效）',
  'theme-adapt': 'DSH 明暗主题适配（第 179/185 轮）：8 套皮肤浅色下标题深墨且对白底 >=4.5、卡片与 body 面八套各不相同、深色卡片八套各不相同、菜单与菜单段标题 >=4.5、强调色浅色下更深',
  'compat-fallback': '跨 Chromium 回退与极窄窗口（第 179 轮，兼容性评审）：color-mix 前必须有实体色回退；180/240px 展开也退回窄条、280px 卡片 >=200px 且不超窗口',
  'period-compact': '紧凑行上的周期标签（第 169 轮）：先生给旧「车辆维修」会话打标后看不见——非今天的行被压成 22px 时，第 168 轮 CSS 把 .ptag 直接 display:none；现在只缩小不隐藏，手动与自动两种标签都要可见、落在卡片内、不把行撑高、今天的正常行不受影响',
'menu-fit': '右键菜单完整显示（第 173 轮）：先生截图菜单从行中间弹出、底部「管理/归档」被截。判据不是有没有 max-height 声明，而是真开一次菜单量外接矩形：上下左右都在视口内、内容超高时菜单自己能滚、滚到底最后一项真的露出、表头菜单同样受约束',
  'period-fold': '周期任务单独成组并折叠（第 170 轮）：按状态视图里所有带周期标签的非置顶行集中到「周期任务」组，置顶周期行留在置顶组不重复；组头可点可键盘折叠、计数始终是总条数、状态跨刷新记住；按周期视图仍是六段周期分组',
  'period-count': '周期组折叠不占「另有 N」（第 180 轮，对抗性评审）：收起周期任务组后，底栏「另有 N」不许把周期组条数算进去，否则点「展开」永远消不掉；折叠前后计数必须一致',
'period-cap': '周期行也吃 limit 预算（第 177 轮，对抗性评审）：40 条周期会话时默认只画一屏、组头仍报 40；底栏「另有 N · 展开」能继续加；另一个窗口置顶后本窗口即时同步（storage 事件）',
'empty-state': '零会话空态（第 177/180 轮，产品评审）：首次安装一个会话都没有、且从没按过展开时，也要直接看到宽卡片和「这里还很安静」，不再整块 return null，也不许只剩 44px 窄条',
'r177-hardening': '第 177 轮硬化：CSV 公式注入（= + - @ 前导单引号）、周期行 limit 预算、storage 多窗口同步、焦点用 navRows、零会话 keepAlive 六项离线/静态双验',
  'period-tag': '周期标签与周期分组（第 168 轮）：右键六档手工打标与清除墓碑（机器不许把用户清掉的标签再贴回来）、宿主从日志原文识别周期性任务并写明整句依据（助手不能单独贴标）、周期视图按 每天→每周→每月→每季→每年→自定义 分段、胶囊在标题之后且自动虚线手工实线、localStorage 跨刷新仍在',
  'menu-a11y': '菜单与行交互联合回归（第 180 轮，无障碍/交互评审）：菜单项执行后焦点回行、列表滚动/窗口变化关菜单、点菜单外不穿透到下一行、子按钮 Enter 不打开父会话且真展开子会话、窄条主数字 Enter 可展开、收起后焦点回窄条、六个周期项 role=menuitemradio 且 aria-checked 都有值',
'ui-r182': '第 182/185 轮 UI 评审：表头是 role=toolbar、内部标题是 role=button 的菜单触发器，Shift+F10 打开、Esc/执行菜单项后焦点回表头；? 浮层 aria-modal=true、打开即聚焦关闭按钮、Tab 六次不跑出、Esc 关闭回原行；停止两段确认由 actions 守，周期组折叠不计入「另有」由 period-fold 守',
  'only-session-alert': '唯一会话告警（第 180 轮，产品评审）：只剩 1 个会话且它在等我/挂了时，看板不能整块消失；窄条必须保留并说清「1 个要你管」',
  'narrow-cover-r196': '窄窗不盖正文（第 196 轮，先生截图）：看板给窗口阅读区留 ≥200px，留不出就退窄条或压缩卡片；425px 现场退回窄条、760px 卡片右侧至少留 200px 正文、600px 退中间态',
  'list-manage-r197': '列表管理（第 197 轮，先生）：置顶/周期/状态组可折叠并记忆、折叠时组头报在跑数、组内加载更多、搜索清除按钮、窄条展开按钮',
  'list-r198': '对话列表对标（第 198 轮，先生）：多词 AND 搜索、多词命中高亮、PageUp/PageDown 整屏翻页',
  'idle-pause-r199': '静置休眠（第 199 轮）：60 秒无输入或窗口切后台后暂停本插件全部 CSS 动画，鼠标/键盘一动立即恢复；不影响未静置时动画',
  'no-minimize-r200': '取消最小化态（第 200 轮，先生）：看板常驻展开，无收起按钮、Esc 不收起、点外不收起，旧 expanded=0 无效',
  'period-run-r201': '周期任务×在跑组同屏（第 201 轮，先生）：14 条预算下周期组只剩光组头、一条不显示；普通活跃保底后剩余空位优先周期组，两组同屏都有行，在跑 5 不变',
  'period-budget-r202': '周期组不能再把普通会话挤没（第 202 轮，先生）：R201 把 11/14 预算给周期组，20 条普通空闲全消失；恢复 1/4 上限（≤3 条）后普通空闲仍可见、在跑 3 条与周期组同屏',
  'perf-default-r203': '全场景性能默认档（第 203 轮）：无存储默认 lite、lite 再停 dot 最贵循环，同机 2314→157ms（14.7×）',
  'show-all-r204': '取消普通视图的 40 行封顶（第 204 轮，先生）：120 条会话连点「另有 N · 展开」能到全部，不再卡在 40 行',
  'quiet-poll-r205': '正式界面不再自动轮询（第 205 轮，先生）：首次加载后静置不 fetch、无 30 秒重渲染，点「刷新」按钮仍可手刷；旧夹具轮询不变',
  'other-scope-r206': '「其他工作区 N」= 点「全部」后真会多出来的可显示会话数（第 206 轮，先生）：不再把 subagent/归档/空白算进来（旧 795 vs 实际 133），归档不再 +1',
  'visible-active-r207': '在跑组被周期组吞掉 / 跨区活跃和周期标签被本工作区筛没（第 207 轮，先生截图）：在跑 2 但无在跑组、季度周期标签不见；活跃周期行归状态组，别区活跃/周期行保留，其他工作区计数扣平',
  'scope-all-r208': '点开别区（新目录）会话把置顶/更早整组筛没（第 208 轮，先生截图）：默认范围改全部工作区 + 旧 showall=0 一次性迁移 + 置顶行不受 cwd 过滤，切会话名单不再变',
  'interaction-r209': '拖动/调宽/贴边吸附交互（第 209 轮，先生）：整条表头（含标题）都能起拖、目标侧提示线按中线判、Esc 取消拖动、调宽把手 12px 可键盘/双击回自动宽；列表改滚动条全量渲染（不再「另有 N·展开」）',
  'height-resize-r210': '面板上下高度可调（第 210 轮，先生）：底部 5px 高度把手（role=separator/键盘可聚焦）、拖底边改高且顶边钉住、写盘 dragh、↑/↓ ±16 / End 最高 / Home·双击回自动、最小 220',
  'unread-native-r227': 'R227 未读（已达成）改回 DSH 原版 SessionStatus.completionUnread：无本地 unread/doneAck 账本、无事件监听；滚动/focus 不再当已读；running 真→假不自行补记；一键已完成走 sessionStatus.mark(id,false)',
  'unread-fail-r228': 'R228 DSH 原版 completionFailed→fail（不是达成）；等待/在跑仍按 pendingInteraction/running；失败用插件失败动画(sbar pixel-blink/glitch)、等待用 pixel-fill、达成才用鲸鱼循环',
  'perf-r213': 'R213 流式性能：place 的 useLayoutEffect 有了依赖数组且不再在 place 里读 offsetWidth；useSessions / useSessionStatus 带相等函数——快照换了内容没变不重渲染（0 次 DOM 变更 / 0 次 offsetWidth 读）',
  'compact-width-r215': 'R215 窄版宽度口径（先生）：满宽拖宽 420 再拖窄跨 344 → 窄版宽度按 min(COMPACT_W=264, room)，不继承 dragW；满宽自定义 420 仍有效、窄版窗口 460→250、按钮切回满宽 344',
  'compact-autoheight-r229': 'R229 窄版自动高度贴合内容（先生）：不继承满宽 dragH 撑出大片空白（localStorage 记录保留）、底栏紧贴末行、增删行/归档弹层/flash 跟随伸缩且顶边稳定、超高封顶且 .body 可滚到底不出屏、切回满宽 R210 拖高/键盘/Home 正常',
  'compact-focus-r230': 'R230 窄版聚焦两层（先生）：A 类 run/wait/fail/done(原版未读) 完整行带副标题在前，B 类 1 小时内动态(含59分边界/不含61分)紧凑单行在后且满宽不误伤；隐藏 filter 不干扰、A空B有出B列表、两层皆空精简安静态≤175px、超视口封顶内滚、切回满宽不受影响',
  'reading-ready-r233': 'R233 readingReady 基线防闪烁（先生只选此项）：无 readingReady 老桩默认就绪；窄版未就绪无缓存显示 readingSyncing 轻提示不出安静空态、有缓存保行保高防重连塌空并按存活 id 过滤；gack 未就绪禁用且 markSessions 实时读 readReadingReady 拦截 mark；满宽不受影响',
  'pin-unread-r234': 'R234 会话行右键「标为未读 / 标为已读」（先生勾选项）：manual unread 走 mark(id,true) 钉住窄版 A 层完整行并同步原版未读点、已读切标已读按 R230 退层；readingReady=false 原生 disabled，老桩无 mark 不抛错；不新增 CSS 规则',
  'perf-r216': 'R216 整页重算降本：摘掉误注入运行时的皮肤预览页 CSS（106 条，含 html,body / h2 / * 全局污染；1048→943 条规则）＋ box-sizing 只作用本插件节点/菜单；idle 类从 <html> 改挂 .dsh-pitwall-node（静置/唤醒不再触发整页重算）',
'perf-r217': 'R217 满宽列表紧凑行 content-visibility:auto（离屏跳过样式/布局）：fallback 用内容盒 15.6 / 18（带 kidbtn）精确对齐 19.6 / 22 行高；开/关 CV scrollHeight 一致、80 行仍在 DOM；实测活宿主整页重算 224.5→132ms',
'achieve-lite-r218': '达成动画在 lite 档也激发（先生反馈不激发）：doneFresh 判据 fx===full→fx!==off；刚完成会话渲染 ultra/burst 且动画 running>0，90 秒窗口正确，off 档仍不激发、无限循环动画仍关',
'time-label-r219': 'R219 看板行补「默认会话列表那种时间」：token 后 .dsh-pitwall-time 相对时间（刚刚/5 分钟前/2 小时前/3 天前），悬停 title 给精确时间；紧凑行也有、不撑高行；aria-label 不重复喊',
'idle-active-r220': 'R220 有活跃会话（在跑/等我/失败）时不做静置休眠：activeNow=chipCounts.run+wait+fail>0 时到点再等；活跃一出现立刻醒（依赖 activeNow 重跑 idle effect）；活跃结束照常 600ms 后休眠',
'done-clear-r222': 'R222 一键已完成：已达成组头后 1 个原生 button（aria-label/title）→ 一次 ack 整个 done 组（doneAck+unread 清），3 条 done→idle、bio-burst-loop 3→0；4 秒可撤销；不触折叠；只 1 个 DOM 不多挂每行',
'gack-pos-r223': 'R223 一键已完成按钮归位：与「✦ 已达成」组头同一行、靠右（负 margin −19px+margin-left auto）；不压文字、不加高、不添 DOM；移位后点击仍可清空',
'dsh-official-r224': 'R224 深海改版：DSH 官方暗色令牌（bg-layer-1 #232324 / link #7AAAFF / label #F9FAFB）+ dsh-go Mist Glass（14px、顶边水线、轻外影）——旧亮面 #4D6BFE/声呐环/鲸鱼水印清零；浅色晨雾',
'whale-back-r225': 'R225 鲸鱼标保留：深海 ::before 的鲸鱼 data SVG 回（fill #7AAAFF/.18），与 link 蓝顶边水线并存；浅色同有 whale；5条',
  'hooks-order-r232': 'R232 条件 return 移至全部 hooks 之后：满宽/窄版只剩当前会话与多行反复切换不触发 Rendered fewer hooks than expected 白屏；wait/fail 显隐口径不变；含 Board hooks 顺序静态守卫',
  'corner-dock-r231': 'R231 四角停靠（先生：调整插件窗口位置，左下和右下，左上和右上）：表头右键菜单四角预设（选中态/键盘可达/不出视口），左贴会话栏右线不挡列表、下边角底边锚定 vh−EDGE 随内容伸缩向上长，拖离退出、单击保留、双击复位、刷新恢复、旧 localStorage 无 corner 兼容',
  'workspace-env-r235': 'R235 本工作区筛选对齐 0.4 多目录工作区环境：注入 shell.overlay 标准 props 的 useWorkspaces，按工作区 sessionIds 账目/默认环境 resources 目录集合判定同工作区会话；大小写斜杠归一、子目录与前缀边界；无 prop 或空/异常快照回退旧 cwd 口径；窄版与满宽均生效（独占端口 9288）',
  'esc-corner-r236': 'R236 Esc 优先级与四角避让 0.4 右栏：菜单/快捷键浮层 Esc 只关自身不收起看板、不冒泡宿主、焦点归还；输入法组字与输入框编辑不抢 Esc；无浮层 Esc 照常收起并拦下事件；右上/右下避让右栏且无读数回退 R231、左角不动、展开收起跟随不抖动',
  'standby-capsule-r237': 'R237 窄版空闲待机胶囊（先生：设计一个待机精美的待机态，选 A 胶囊徽章）：无任务且 readingReady=true 时 104×32 胶囊替整张窄卡，静态柔光点+「空闲」+Hover 轻提示+点击展开完整卡片，四角/右键菜单/右栏避让沿用同一几何，任务出现自动展开、清空回待机，同步态与满宽不变，CSS 规则 <950，独占端口 9307',
  'intent-opt-r238': 'R238 窄版意图优化（先生拍板三项）：① A 层紧迫度排序（等我久→等我短→失败→在跑→未读完成，纯函数 sortCompactUrgent 不改满宽排序）；② 底栏瘦身只留状态计数+定位当前+异常提示，已归档/回收站/换肤/隐藏恢复/撤销/其他工作区收进表头右键菜单「管理」分区；③ A/B 层极细分界线+「最近 1 小时」小标（复用 .group 样式，0 新增 CSS 规则）；R237 待机态与满宽全部不变，CSS 规则 <950，独占端口 9317',
  'compact-row-r239': 'R239 窄版专属 CompactRow 与表头精简（先生：明确元素该显示/不该显示、行动按钮收进菜单、切换按钮不占地方）：A 层只留 sbar+dot+ttl+一条介入理由 .sub（wait 待批准·等了2h / fail 报错摘要 / run 当前活动·一句话待办 / done 留空+静态 bio-unread），B 层只留 dot+ttl+相对时间；不渲染 tok/spk/ctx/avatar/kidbtn/ptag/ans/stop/ProviderIcon/满宽特效层；允许一次/拒绝/停止这一轮收进行右键菜单；窄版表头移除 pv/rf/dock/w/x/grip、标题旁仅 1 枚 34px 范围切换钮、被移入口全在表头右键菜单；满宽一字不动，CSS 规则 <950，独占端口 9327',
  'no-head-r240': 'R240 窄版彻底移除整条 .head 表头（先生：按钮删了还留那么大一个脑袋占空间）：窄版不渲染 .head 及其内部全部元素，省下 44px（334.3→290.3）；范围切换以 1 枚 34px「全/本」微型钮并入单行底栏（≤34px、不溢出），菜单/拖动/双击复位/键盘入口全部迁至底栏且菜单向上弹不越界；待机胶囊与 CompactRow A/B 层、满宽表头一字不动，CSS 规则 <950，独占端口 9337',
  'foot-slim-r241': 'R241 窄版底栏极简紧凑化（先生：定位当前有什么用、下边太宽不够紧凑、切换按钮太板正）：窄版删「定位当前」满宽不动；底栏压薄到 24px（32→24）单行细状态带，状态计数改语义色小圆点+数字+单字短标「1跑·1等·1败」且读屏给全称（R301 方案D 起单字隐藏、改纯数字着色，数字按语义色着色）；范围切换去按钮感改 20×14px「全/本」无边框无实心背景轻量微标（hover 才轻亮），保留 2 枚隐藏兼容钮；底栏右键菜单/双击复位/拖动/CompactRow/R237 待机胶囊不受影响，CSS 规则 <950，独占端口 9347',
  'standby-perf-r242': 'R242 窄版待机态性能优化（先生：优化窄版待机时的性能，信创弱机）：待机胶囊去 backdrop-filter 与模糊阴影改零模糊静态细描边/柔光环；待机停 30s setTick、/state 轮询对齐宿主扫描（40s，失焦仍 60s），有事/点开立刻 load 并切回 8s；待机跳过 idle-pause DOM 遍历；hook setInterval/fetch/querySelectorAll 实测基线对照，快速唤醒 ≤1.5s，点击/Esc/右键四角/readingReady/满宽不损失，CSS 规则 <950，独占端口 9357',
  'workspace-label-r243': 'R243/R247 窄版 A 层工作区名覆盖式小标签（先生：放后面有点low，做成小字附在对话上、打标签那样、可覆盖）：数据直取 R235 已订阅 useWorkspaces 快照 items[].title，按 sessionIds 反查 0 额外请求，sameWorkspaces 补 title 比较使改名即刷新；仅 A 层在对话行右上角绝对定位覆盖（8px、opacity .92、主题淡底圆角 4px、无边框、maxWidth 64px、允许压标题尾部、pointer-events none），B 层不显示；不撑行高、0 新增 CSS 规则，独占端口 9367',
  'provider-icons-r245': 'R245 窄版恢复供应商图标并补全常用品牌（先生：「窄版供应商图标不需要删除，很紧凑不占位置，帮我去magpie找到常用的供应商图标补全插件显示，特别是商汤小浣熊 和 蚂蚁数科」）：CompactRow A/B 层在 dot 后标题前恢复 12px/10px ProviderIcon（沿用现有 CSS、0 新增规则、行高不变、标题不污染）；按 magpie BRAND 与 DSH profile 真实标识补全 raccoon（商汤小浣熊）/dtmaas（蚂蚁数科）/glm/kimi/claude/gpt/hy4 共 7 枚（图标素材已由 R246 全部换成官方原图）；未知走 ?、无 model 不画、CC/MM 与已有 9 枚不变；R240–R243 与满宽不受影响，CSS 规则 949<950，独占端口 9377',
  'official-icons-r246': 'R246 改用官方供应商图标（先生：R245 自绘错误，必须用官方的）：raccoon=magpie CHANNEL_LOGOS.raccoon 官方 96x96 PNG（xiaohuanxiong.com）；dtmaas=蚂蚁数科官网 favicon SVG（AntGroup 官方渐变）；glm/hy4=magpie free-tokens zhipu-color/hunyuan-color 官方 SVG；kimi/claude/gpt=magpie 模型图标官方路径（仅 currentColor 固定为可读色）。纯离线字节 SHA-256 校验，原有 9 枚与映射不动，CSS 949<950。',
  'current-done-r248': 'R248 当前选中的已完成会话不消失（先生：「当前选中的已完成会话不应该消失」）：点开 >1h 未读完成行后原版自动标已读 done→idle，旧 A/B 两层都不收导致消失甚至进待机；Board ref 记录点击时/当前为 done 的会话，当前选中期间变 idle 也保留为 A 层完整行（排在 done 后、B 前、不重复），切走即释放；非当前旧完成标已读照旧消失、从未完成过的当前旧 idle 不保留（R237 待机胶囊仍触发）；0 新增 CSS，独占端口 9417',
  'client-perf-r244': 'R244 纯客户端深度性能优化（先生：「针对 dsh0.4 最新版，深度优化插件性能」，只动客户端不动 index.js/不整体重启；R242 待机专项不回退）：窄版 useSessions 相等函数按 mode 选 2s 桶量化 updatedAt（满宽严格口径一字不改、相等函数引用稳定），流式 40 次同桶快照 Board 重渲染 41→1 次、DOM 变更 163→1 条；侧栏兜底轮询 10s→20s 且待机停、place 依赖 17→15、applyWidth 依赖 7→5 且值未变不写；真变必刷新（标题/跨桶/phase/新会话/顺序）、B 层 1h 边界与时间标签、满宽行为、R242 待机收益、四角/缩放、跨标签页 storage 同步全实测，CSS 规则 949<950，独占端口 9387',
  'rail-perf-r249': 'R249 rail 折叠窄条流式去抖（继续优化性能与流畅度）：rail 只用 updatedAt 判今天、不显示相对时间，却仍走满宽严格比较；40 次同 2s 桶流式快照触发 40 次 rail 重渲染/80 次节点创建。把 R244 的窄版 2s 桶口径从 compact 扩到 rail（mode !== full），实测重渲染 40→1、节点创建 80→2；满宽严格不动，标题/跨桶/状态/新会话/顺序真变仍立即刷新，0 offsetWidth/0 请求/0 新 CSS，独占端口 9427',
  'full-perf-r250': 'R250 满宽模式也按 2 秒桶去抖（继续优化性能与流畅度）：R244 只给 compact、R249 扩到 rail，满宽仍严格导致 40 次同桶流式快照重渲染 40 次；满宽时间标签同为分钟级、updatedAt 只影响排序/今日筛选且午夜对齐 2s 桶，现全模式统一量化、strict 保留对照。实测满宽重渲染 40→1、节点创建 80→2、DOM 变更 0；标题/跨桶/状态/新会话/顺序真变仍立即刷新，R244/R249 断言同步，0 新 CSS，独占端口 9437',
  'workspace-perf-r251': 'R251 workspace 比较器只比较 Board 真正使用的字段（继续优化性能与流畅度）：Board 只用 items 的 workspaceId/defaultEnvironmentId/path/title/sessionIds 与 environments 的 environmentId/resources，却严格比较 updatedAt/state/phase/error/archived/pinned，宿主刷新这些未使用字段也会整块重渲染。现忽略未使用字段、保留使用字段严格比较：20 次未使用字段刷新 Board 重渲染 10→0，title/sessionIds/resources 真变仍立即刷新；真实 useWorkspaces 注入实测，0 新 CSS，独占端口 9447',
  'workspace-colors-r252': 'R252 窄版每个工作区按多色色盘染色（先生：「用一个种类很多的色系，给窄版每个工作区染色」）：360 色相 × 3 明度档 = 1080 种稳定颜色，按 workspaceId 哈希（缺失回退 path/title，改名不变色）；A/B 行 1px 同色左边框 + 极淡同色底（非皮肤 --pw-tint-soft、皮肤 --bio-row/--bio-row-hover，不改 padding/行高），A 层标签同色淡底+彩色文字，B 层无标签但有左条/底色，无工作区行不染色；8 工作区 8 色、A/B 同色、深浅主题实测，0 新 CSS/0 额外请求，独占端口 9457',
  'run-metrics-r253': 'R253 窄版在跑指标带（先生：「窄版下方还是有空间，可以放当前在跑的对话的子智能体数，放token速度和首字速度，还有总token数，合理优化各控件布局和元素形式」）：只在 compact 且有在跑行时、列表与 24px 底栏之间显示 20px 指标带；当前会话在跑优先否则第一枚在跑行；子智能体 total、token 速度（两次 /state total 差算）、首字 TTFT（firstTokenAt-startedAt）、总 token；缺数据 —/0 不写假 0；底栏/行高/CSS 949 不动，0 新请求，独占端口 9467',
  'run-data-accuracy-r254': 'R254 在跑指标数据准确性（decode 速度取代总量差；首字回退历史均值）：宿主 entryOf 透传 sessionStats.decodeTokens/decodeMs 与 ttftMs/ttftSteps；客户端 decode 速度优先、total 暴涨不虚高、decode 增长跟随；无 decode 回退旧总量差；firstTokenAt=0 回退 ≈历史均值并标「平均」；指纹认 decode/ttft；11 条离线 + 4 条渲染，独占端口 9477',
  'foot-display-r255': 'R255 窄版底栏重做（先生：「底栏显示不全，再优化，以更好的形式展示，能看懂，精简文字信息，采用合适元素」）：24px 底栏四指标由文字标签改为 8px 图标+9px 数值（速度带 tok/s、首字 ≈ 保留），状态计数去圆点改语义色单字「跑/等/败」；R301 方案D 起改纯数字着色（只显示数字、数字按语义色着色、单字隐藏），264 普通值 fit=2 四枚指标小图标 4/4 可见，最坏单条 1/12 停在第 3 级四枚数值全留；范围微标贴右；正常/三态/极端值（子12·1035 tok/s·≈10.0s·999.9M·三态数字 12|3|2）/缺数据/无在跑全部单行 0 裁切，全称留 title/aria，右键与 Shift+F10 菜单、隐藏兼容钮、持久化不回归，CSS 949 条不增，独立端口 9487',
  'anim-alive-r255': 'R255 在跑动画存活回归（先生：「动画好像都停止了，修复这个问题，任务在进行的也不会转圈动画了」）：DSH 0.4 的 sessionStats.openStep.firstTokenTime 正常步骤恒 null（仅失败重试/中断的 assistant/attempt 写），旧 activityOf 把缺首字时间当「还没吐字」按 90s/240s 判 slow/stalled → data-stall=1 停掉六层动画。修复后缺首字时间只报「进行中 Ns」；浏览器实测 5 分钟长步骤行无 data-stall、文案「进行中 5m」、六层 animation-name 全在、Web Animations currentTime 真推进；输出中/跑工具/非当前行照旧；旧 client 反假 6 条红；独立端口 9488',
  'panel-scope-r256': 'R256 非对话界面隐藏浮层（先生：「插件窗口在非对话界面不应该显示，比如说插件页面不应该显示，反而产生了遮挡」）：DSH 0.4 layout 的 activePanelId 为 null 才是会话视图，插件页/设置页等 MainPanel 为非 null；PitwallOverlay 读 usePanelInfo，非 null 直接 return null（不建节点、不求数据），老宿主/桩只有 activePanel 时按对话视图处理。浏览器组实测对话视图照常渲染、plugins/settings 下 node/shell/card/standby/rail 全为 0、overlay 容器为空、0 pageerror；旧 client 反假 2 条红；独立端口 9497',
  'lite-spin-r257': 'R257 默认档转圈恢复（先生：「那为什么动画还是不会动呢？」）：readFx 无存储默认 lite（R203 起），而 lite 的 CSS 把 .dot::before（主环）和 .dot[data-run] > i（中心核）也 animation:none，默认设置下在跑点六层全不动。修复：把主环+核心还给 lite（只动 transform/opacity），轨道弧/冲击波/仪表环/行横扫仍停；off/prefers-reduced-motion 仍全关；full 不变。浏览器实测默认档 fx=lite、dot=spin、core=dotcore、currentTime 推进 216ms、其余四层 none、off 全 none、full 六层在；旧 client 反假 4+ 条红；run-loader 与 perf-default-r203 口径同步；独立端口 9498',
  'view-tab-r258': 'R258 会话内其它标签页也隐藏浮层（先生：「切换到除了对话的其他标签页也要隐藏插件窗口」，截图停在「编队」页被盖住）：R256 的 activePanelId 在会话内仍为 null，拦不住 conversation.view 的标签页（上下文/编队/统计…，dsh-context 等注册）。shell.overlay 拿不到会话 hook，改读 DSH 的视图标签条 [data-conversation-tabs] 里第一个 role=tab 的 aria-selected（对话=chat 视图 order 0=第一个）；第一个未选中即整块不渲染，无标签条时按对话页显示。浏览器实测 对话可见 → 编队/上下文/统计全零节点 → 切回对话恢复 → 去标签条恢复 → R256 插件页仍隐藏；线上旧版反假 3 条红；独立端口 9499',
  'foot-actions-r259': 'R259 窄版底栏 P0-1 + P0-2（先生选做）：①三态计数（R301 方案D 起纯数字着色、单字隐藏）从只读数字变按钮——点一下用同一个 openRow 跳到下一条同状态会话、再点下一条循环，Enter/Space 可触发，title/aria 带「点击跳到下一条」，外观/宽度不变；②指标数值 9→10px、单位 7→8px（日常 spare 62→51px、三态 28→17px），最坏宽度自动整组退回 9/7（spare 6.16px 不裁，不隐藏任何指标）；③子智能体=0 时整项不渲染（aria 也不报子智能体 0，图标 4→3）；浏览器实测 10/10，线上旧版反假红；同步 foot-display-r255/run-metrics-r253 口径与 R257 遗留的「无无限循环动画」断言（在跑点主环/核心除外）；独立端口 9500',
  'foot-legend-r260': 'R260 在跑指标图例浮层（先生选做 P1-5）：四枚 8px 图标要猜——点 runbar（或聚焦后 Enter/Space）弹小图例，列四项全称+当前值+口径（速度=输出 token÷解码耗时累计均值、首字≈历史均值、总 token 累计含缓存读、子智能体数含在跑数）；Esc/点外面/再点一次/「知道了」关闭，Esc 与「知道了」把焦点还给 runbar；子=0 不列子项；图例挂在 .node 下（不受 .card overflow:hidden 裁切）、绝对定位在底栏上方、不占布局不撑高；runbar 为 role=button span，拖它仍能挪卡片且拖完不误开图例；全部内联样式 0 新 CSS 规则（947）；浏览器组 13/13，线上旧版反假红；独立端口 9502',
  'menu-more-r262': 'R262 窄版右键菜单瘦身（先生选做 P2-8）：30 项一长条 → 窄版默认只留常用项（导出四档/刷新/切宽/收起/贴左贴右居中复位），四角停靠/紧凑密度/动效档/皮肤网格/管理（归档·回收站·隐藏·撤销）/演示三项收进「更多…」；点开 aria-expanded=true 且菜单不关，再点收起；关菜单后下次仍从折叠开始（不记忆）；满宽不受影响（无「更多…」、25 项全可见）。浏览器组 6/6；独立端口 9505',
  'run-pager-spark-r263': 'R263 多跑切主体 + 速度趋势火花（先生选做 P0-3 / P1-4）：底栏指标列出所有在跑行（当前排第一），多枚时出「1/N」微标，点一下切到下一个在跑会话的指标（只切指标不切走当前会话，Enter 可触发）；速度后加 18×8 静态小火花，最近 8 次内存采样、0 新请求，title 给 最近/峰值/均值，换主体即换曲线不混用别人历史；两者都是附加物——挤时先藏附加物保住 10/8 字号、仍挤再退 9/7（worst 场景由 R255 组守 pager/spark 必藏）。浏览器组 8/8；独立端口 9504',
  'run-waiting-r264': 'R264 在跑但尚无 token/首字时显示「等待首字…」（先生截图：在跑绿点但 — — 0 像坏了）：核实为刚起步会话 projection total/decode/ttft 全 0；修法是在 total=0 且无 speed/ttft/avg 时不再渲染三枚空指标，保留绿色运行点与子智能体数，显示等待首字…，数据一出现立即恢复四枚指标；只有 total 时不误判等待；aria/title 同步；0 新 CSS/0 新请求，底栏 24px 一行，独占端口 9507',
  'compact-anim-r265': 'R265/R266 窄版 CompactRow 补回状态动效层（先生：「窄版也需要达成动画，以及其他状态的动画」）：与满宽 Row 共用触发条件与 DOM——达成行 data-fresh + bio-clear/bio-ultra/bio-burst；未读 done 行 bio-burst-loop；在跑行 bio-rowbeam；wait pixel-fill 与 fail failflash 既有 CSS 保留；R266 起窄版结算文字只用既有 bio-settle-in 短时显示 2.4 秒后淡出、off 不显示，避免压住长标题；lite 默认档一次性达成仍演出、循环/光束按既有 display:none；off 不渲染不播放；0 新 CSS/0 新 hook，行高/0 溢出不变，独占端口 9517',
  'rail-tick-r267': 'R267 rail 折叠态不再每 30 秒重渲染隐藏卡片（性能复核：240 会话 rail 30s tick 实测约 147ms 长任务）：rail 只排本地午夜 tick（doneToday/今天圆点跨日），悬停/聚焦预览补一次 tick，非 rail 仍保留 30s tick；0 新 CSS/0 新 hook；R267 专项 7 条（端口 9547）',
'unread-persist-r269': 'R269 持久「待读达成 / 已确认」纯离线回归：localStorage key 与 {v:1} 结构、坏 JSON/坏结构/读写抛错一律当空表不崩、上限 200/400、buildRows 把持久表里的 idle 恢复成 done+unread（isCurrent 不恢复、旧 13 参调用不变）、持久化段无网络请求',
'anim-unread-persist': '达成/中断动画未读持久记忆纯离线回归：key 命名与坏数据兜底、200 条截断、7 天 TTL、computeAnimUnreadNext 防误标、已读/切换信号与重启基线不误删、旧 pending-done 迁移、buildRows 恢复 done/fail/abort（22 项）',
'anim-restart-persist': '达成/中断动画记忆跨重启端到端：关闭旧 BrowserContext、开新上下文注入 localStorage 快照模拟重启后完成/失败/中断动画记忆仍在，点看后持久消失；含同页断流重连场景（21 项，独立端口 9681）',
'compact-eff-key': 'R280/R281 窄版排序/分层/行数预算/底栏在跑指标候选与渲染同源（eff = groupPhase ?? phase）：R280 三处 + R281 底栏候选与右侧「跑 N」计数同一批行、自身在跑优先于只有子会话在跑、纯子会话精简形态不落 waiting。纯 Node 12 项，不起浏览器',
'foot-runbar-eff': 'R281 窄版底栏在跑指标与「跑 N」计数同源：自身 idle/done + 子会话在跑的行进入候选（1/N 可切）；这种行只显示子会话总数与其中在跑数，不报速度/首字/token、不落「等待首字…」、不画火花、图例只列子会话一项；自身在跑四枚指标与图例四项不变。浏览器组 6 项，独立端口 22851',
  'idle-subagent': 'R281 子会话漏判回归（纯 Node）：byId-only 子会话（DSH subagentCatalog / retained fallback，不进 ids）在跑/在等时父行必须上浮——groupPhase、tally、subCounts、children、窄版 A 层与行数预算同一口径；statusMap 缺项或 running===undefined 时回退 byId 行 running（statusMap 明确 false 优先）；非 subagent 的 byId-only 行、无 parentId/孤儿、父自身在跑不重复计票；!showAll 工作区过滤下范围外父行按 hot 保留；sameBoardList / narrow / strict 比较器覆盖 byId-only 子行变化（非子行变化不触发）；源码守卫 childrenOf 与 livePhaseById 都全量扫 byId',
  'drag-smooth': 'R301 窄版拖动三件事（先生：拖不动 / 会卡一下 / 不流畅）：窄卡顶部 6px 拖动条 + 整颗待机胶囊可拖（行/右键/文本选择不受影响）；startDrag 排除 role=button 与 [data-hit]，runbar / 三态数字计数 / pager / 范围微标按下不起拖，窄版不渲染 resizer，命中扩展层只保留上下 ±7px、不再横向溢出；拖动期本面板动画 animation-play-state:paused，图标重吸限定本面板不再全量扫 document',
  'foot-aggregate': 'R281 窄版底栏在跑指标默认全量汇总（Σ）：Σ 显示行「在跑子智能体数 / 总速度 / 平均首字（缺当前步回退历史均值带 ≈）/ 总 token」；Σ → 1/N 单条 → 回 Σ 循环；统计范围只看窄版实际显示行（A+B，>1h 空闲行不计）；只有子会话在跑的行速度/首字记 0 显示 —、不出「等待首字…」；264 宽最坏值（子12 / 1234 tok/s / ≈10.0s / 999.9M + 三态数字）停在第 3 级（胶囊 18×18、图标隐藏、四枚数值全留），压窄逐级退化、底栏 24px 单行 0 溢出，CSS 规则 998',
  'icon-rotate': 'R301 图标风格自动轮换：5 套风格全参与、每 60 秒整板统一换一套（不补跳、不累计），开关默认关；窄版轮换胶囊在「全」左边，宽版在表头右键菜单风格五宫格下方；手动选风格即关掉轮换；切换那一拍胶囊描边亮约 1.2 秒（title 给当前/下一套）；淡入淡出 WAAPI 只动 opacity（140+180ms），只对视口内行、fx=off（含 reduced-motion）不播、fx=lite 播、拖动那拍跳过且不补跳；定时器仅在「开 + 非 hidden + 非待机 + 卡片可见」时启用',
}
const lines = []
lines.push('## 测试清单（自动生成）')
lines.push('')
lines.push('数字来自 `test/last-run.json`（`test-all` 每次跑完落盘），**不是手写的**。')
lines.push('')
lines.push('| 组 | 断言 | 结果 | 管什么 |')
lines.push('|---|---|---|---|')
for (const g of last.perGroup) {
  lines.push('| `' + g.name + '` | ' + g.pass + ' | ' + (g.ok ? '✅' : '❌') + ' | ' + (PURPOSE[g.name] || '—') + ' |')
}
lines.push('')
lines.push('合计 **' + last.perGroup.length + ' 组 / ' + last.pass + ' 条断言**，跑于 ' + last.at + '。')
lines.push('')
const block = lines.join('\r\n')

const src = fs.readFileSync(DOC, 'utf8')
const begin = '<!-- TESTTABLE:BEGIN -->'
const end = '<!-- TESTTABLE:END -->'
let out
if (src.indexOf(begin) >= 0 && src.indexOf(end) > 0) {
  const a = src.indexOf(begin) + begin.length
  const b = src.indexOf(end)
  out = src.slice(0, a) + '\r\n' + block + src.slice(b)
} else {
  out = src + '\r\n' + begin + '\r\n' + block + end + '\r\n'
}
fs.writeFileSync(DOC, out, 'utf8')
console.log('已生成测试清单：' + last.perGroup.length + ' 组 / ' + last.pass + ' 条')
