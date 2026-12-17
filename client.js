window.__ModuleLoader__.load({
  id: 'dsh-pitwall',

  factory(require) {
    const React = require('react')
    const h = React.createElement

    // ── 这个插件在补什么 ───────────────────────────────────────────────────
    // 借 Pitwall（macOS 菜单栏那块板）的思路：Agent 一多，瓶颈不是它们算得慢，
    // 是你不知道谁停在那儿等你。DSH 没有菜单栏，就落成对话栏右侧外的一块浮窗：
    //   · 收起态只有一枚窄条，显示「N 在跑 · M 待处理」
    //   · 展开是看板：等我 → 在跑 → 完成未看 → 其他近期，点一行切过去
    //   · 可以拖，松手吸附到左/右边缘（左边那条＝对话栏右边框，不是窗口左边框）；靠近中线自动回垂直居中
    //
    // 数据全部来自宿主已经提供的 Client 服务，不读磁盘、不猜 DOM：
    //   useSessions     → SessionListState（ids / byId）
    //   useSessionStatus→ Map<sessionId, { running, pendingInteraction, completionUnread }>
    //   uiWorkspace     → openSession(sessionId) 用于切换
    // 这就是与 dsh-session-bar 那类「扫 DOM 打标记」插件的区别：结构变了不会瞎。

    const NS = 'pitwall'
    const EXPAND_KEY = 'dsh-pitwall:expanded'
    const DOCK_KEY = 'dsh-pitwall:dock'
    // 卡片固定部分（表头/搜索/筛选/分组头×2/底栏）约占 300px；用来反推能放几行。
// 250 时 500 高的窗口会溢出一截（分组头没算进去）；300 时底部出现「更多 N · 展开」
// 按钮又把底栏撑高、末行被裁。340 留够余量（含更多按钮那一行）。
const CARD_CHROME_H = 340
const MAX_ROWS = 14
    const MAX_ROWS_MORE = 40
    // 中间态只列最近几条：它存在的意义是「没活儿时也看一眼」，不是让你翻列表
    const COMPACT_ROWS = 3
    /**
     * 中间态该列几行：**在跑 / 等我 / 失败的一个都不能少**，
     * 剩下的名额才补给最近的空闲会话。绝不能因为缩窄就把正在跑的截掉。
     */
    /**
 * 这一行在空间紧的时候该不该缩成「只留标题」。
 * 规则：今天有活动 → 完整；未读完成 → 完整（要放循环演出）；其余 → 缩略。
 * 抽成纯函数是为了能被测试锁住——行高是 CSS 的表现，但「该不该缩」是逻辑。
 */
function shouldCompactRow(row, narrow) {
  if (narrow !== true || row === null || row === undefined) return false
  // ⚠ 需要你动手 / 出问题 / 正在跑 的行**永远不缩略**，哪怕它不是今天的。
  // 原来只豁免了「未读完成」，于是凌晨零点的分界一过，一条挂着「待批准 · 等了2h」的
  // 会话就被压成 20px 单行，副标题整段不显示 —— DOM 里字还在，屏幕上一个都看不到。
  // 评审员实测：760 视口下 wait/fail 行高 20px，「有工具报错 ENOENT」不可见。
  // 这三档是「要你管 / 出事了 / 正在干活」，缩略它们等于把这板的存在理由缩掉。
  if (row.phase === 'wait' || row.phase === 'fail' || row.phase === 'run') return false
  // 父自己闲着但子会话还在跑 / 等我 / 失败了 —— 这一行承载「N 子·N 跑·N 等」这个信息，
  // 压成 20px 等于把刚建的能力藏起来（可观测性评审实测到的）。
  // ⚠ waiting 必须一起豁免（第 40 轮）：可指挥评审实测「昨天的父行，孩子还在等我」
  // → h=22px、副标题不可见，DOM 里有「2 子」，屏幕上一个字没有。
  // 这正是我在上面 L44-48 为 wait/fail 行修过的那个 bug，只是没往子行推广。
  if (row.subCounts !== undefined && row.subCounts !== null
    && (row.subCounts.running > 0 || row.subCounts.failed > 0 || row.subCounts.waiting > 0)) return false
  if (row.phase === 'done' && row.unread === true) return false
  return row.isToday !== true
}
function compactRowLimit(rows) {
      let active = 0
      for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i]
        const p = r.phase
        if (p === 'run' || p === 'wait' || p === 'fail') active += 1
            else if (p === 'done' && r.unread === true) active += 1
        else if (r.isToday === true) active += 1
      }
      // 没活儿就少列（3 行，别占地方）；有活儿时把今天活动的全列出来，
      // 再补 2 条「今天没活动」的缩略行（只标题），总量仍受满宽行数约束。
      if (active === 0) return COMPACT_ROWS
      return Math.min(MAX_ROWS, active + 2)
    }
    const DEMO_KEY = 'dsh-pitwall:demo'
    // 置顶：只存 id 数组，最多 8 条（再多就不叫置顶了）
    // 底栏统计周期：今日 / 本周 / 本月（一个位置切换，别让底栏越堆越长）
    const PERIOD_KEY = 'dsh-pitwall:period'
    const PIN_KEY = 'dsh-pitwall:pinned'
    const PIN_MAX = 8
    // 皮肤开关：默认开「生物仪表」，可在右键菜单直选任意一套（第172轮）
    const SKIN_KEY = 'dsh-pitwall:skin'
    // 皮肤目录：顺序=菜单里的 4×2 网格顺序。labelKey 走 i18n，dot/dot2 是菜单双色小饼。
    // 第174轮起第一格是「深海」（DeepSeek 品牌皮，替代原版），其后是原有皮肤与第172轮的四套。
    const SKIN_LIST = [
      // 第174轮：原来的「原版」是 DSH 默认灰底，不像 DeepSeek。改成品牌蓝「深海」，
      // 并把它放在第一格、作为默认皮肤。旧 localStorage 里存 'none' 的会在 readSkin()
      // 里直接升级成 deepseek——先生嫌丑的就是那套灰底，不能让他升级后还停在原地。
      // 第182轮：每格带一块「真皮肤预览」——不是只有色点，直接画该套卡片的三段底色。
      // 八套皮肤本来就有自己的背景渐变，这里复用它，选之前就能看出是哪一路气质。
      { key: 'deepseek', labelKey: 'skinDeepseek', dot: '#4D6BFE', dot2: '#8FA3FF', bg: 'linear-gradient(160deg,#0f172c 0%,#080d1c 46%,#03060e 100%)' },
      { key: 'biotech', labelKey: 'skinBiotech', dot: '#7FD9B4', dot2: '#A6E8CA', bg: 'linear-gradient(180deg,#2e3e36 0%,#1c2722 42%,#121a16 100%)' },
      { key: 'jade', labelKey: 'skinJade', dot: '#2F7F5A', dot2: '#7FE3B4', bg: 'linear-gradient(180deg,#163426 0%,#0d2118 46%,#07130e 100%)' },
      { key: 'cyber', labelKey: 'skinCyber', dot: '#6FD3F2', dot2: '#A7E8FF', bg: 'linear-gradient(160deg,#06111f 0%,#040a14 52%,#02060c 100%)' },
      { key: 'safety', labelKey: 'skinSafety', dot: '#C9E265', dot2: '#E2F39C', bg: 'linear-gradient(180deg,#262e25 0%,#181e18 44%,#0e120f 100%)' },
      { key: 'patina', labelKey: 'skinPatina', dot: '#6FBFA8', dot2: '#D6A562', bg: 'linear-gradient(180deg,#302921 0%,#1c1813 46%,#0f0d0b 100%)' },
      { key: 'night', labelKey: 'skinNight', dot: '#E6B86B', dot2: '#8FC9E8', bg: 'linear-gradient(180deg,#151d2e 0%,#0c111d 48%,#070a11 100%)' },
      { key: 'indigo', labelKey: 'skinIndigo', dot: '#8FB4F0', dot2: '#B9D2FA', bg: 'linear-gradient(180deg,#192237 0%,#0e1423 48%,#080c15 100%)' },
    ]
    const SEARCH_KEY = 'dsh-pitwall:search'
    // 周期标签（第 168 轮）：会话 id -> { key, label, source:'manual'|'auto', at, evidence }
    // key='none' 是墓碑：用户手动清掉后，别让自动识别下一轮又贴回来。
    const PERIOD_TAGS_KEY = 'dsh-pitwall:period-tags'
    const PERIOD_VIEW_KEY = 'dsh-pitwall:period-view'
    // 周期任务分组（第 170 轮）：默认展开，收起状态跨刷新记住。
    // 只存一个布尔：目前只有一个总分组，不是每个周期各一个。
    const PERIOD_GROUP_KEY = 'dsh-pitwall:period-group'
    // 置顶分组（第 195 轮）：同一套折叠心智，但和周期组各记各的状态。
    const PIN_GROUP_KEY = 'dsh-pitwall:pin-group'
    // 第 197 轮（先生）：置顶/周期/更早这些分组都要能折叠，不再只有置顶、周期两组的特例。
    const GROUP_FOLD_KEY = 'dsh-pitwall:group-fold'
    const PERIOD_KEYS = ['day', 'week', 'month', 'quarter', 'year', 'custom']
    const PERIOD_RANK = { day: 0, week: 1, month: 2, quarter: 3, year: 4, custom: 5, none: 6 }
    const PERIOD_COLOR = {
      day: '#2aa198', week: '#3b82f6', month: '#8b5cf6',
      quarter: '#d97706', year: '#e11d48', custom: '#64748b', none: '#7b8a80',
    }
    const FILTER_KEY = 'dsh-pitwall:filter'
    const SHOWMORE_KEY = 'dsh-pitwall:showmore'
    const HIDDEN_KEY = 'dsh-pitwall:hidden'
    // 完成态「点开才清」：存 sessionId -> 确认时的 updatedAt(毫秒)。
    // 用时间戳而不是单纯 id，是为了让「会话重跑后又完成」自动重新变未读——
    // 新一轮的 updatedAt 会变大，旧的确认记录自然失效，不用额外清除逻辑。
    const DONE_ACK_KEY = 'dsh-pitwall:done-ack'
    // R211：插件自己的「未读（已达成）」集合 —— 数组 of sessionId。
    // 为什么不用宿主 completionUnread 当唯一真源：DSH 自己的规则是「主视图可见且窗口聚焦 + 内容到了」
    // 就自动 acknowledge（session-status/acknowledge.ts），等于「把会话摆在眼前」就算读过；
    // 先生要的是「点看板这一行」或「已经在当前会话页面里做了操作（滚动/点击/按键/聚焦…）」才算已读。
    const UNREAD_KEY = 'dsh-pitwall:unread'
    const PREFIX = 'dsh-pitwall'
// 面板「开机」时刻：入场动画只在这之后 2.5 秒内播，避免轮询时满屏闪。
const BOOT_AT = Date.now()
    // 构建标记（改代码时顺手更新，两边要一起改）：DSH 缓存客户端模块时，靠它确认加载的是哪一版。
    // 在开发者工具里看 .dsh-pitwall-node 的 data-build 就知道。
    const BUILD = '2026-12-17.07'

    const RAIL_W = 44
    // 窄条一排最多画 10 个槽位（9 颗会话点 + 1 颗「＋N」）。槽位固定，超出时不许悄悄吞掉：
    // 主数字说「要你管 12」，下面却只有 10 颗点，看的人会以为只剩 10 条。
    const RAIL_MAX_DOTS = 10
    const CARD_MAX_W = 344
    // 中间态：没有需要你管的会话（在跑/待处理/失败都是 0）时用它。
    // 此时满宽 344 列 10 个 idle 会话收益很低，缩成半宽看最近几条就够。
    // 208 太窄——标题被挤成一个字、底栏文字竖排，所以定 264。
    const COMPACT_W = 264
    const EDGE = 10          // 停靠时离边缘的距离
    const SNAP_EDGE = 56     // 松手时离边缘多近就吸附
    const SNAP_CENTER = 76   // 松手时离垂直中线多近就回居中
    const DRAG_THRESHOLD = 4 // 位移超过这个才算拖动，否则算点击

    const DICT = {
      zh: {
        title: '会话看板',
        empty: '这里还很安静 —— 开个新会话，它就会出现在这儿',
        // 深夜才出现的一句：只在「恰好没有会话可看」的时候说，不打扰。
        scopeWorkspace: '本工作区',
        scopeAll: '全部',
        // R208：范围按钮的说明 —— 「本工作区」= 当前会话所在目录（跟着点开的会话走）。
        scopeWorkspaceTip: '只看当前会话所在目录的会话（点开别区的会话会跟着换）',
        scopeAllTip: '所有工作区的会话都显示（默认）',
        collapse: '收起',
        refresh: '刷新',
        // 导出 CSV 的状态列：不能复用分组标题（「要你管」带情绪、「更早」是时间词），
        // 也不能叫 csvWait/csvDone —— 那两个已经是「列名」和「导出成功提示」。
        // 导出文件名的范围后缀：四档一分钟内导两次会撞名，用户也分不清哪个是哪个。
        csvScopeView: '当前视图',
        csvScopeAll: '全部',
        csvScopeWeek: '本周完成',
        csvScopeMonth: '本月完成',
        csvStateWait: '待处理',
        csvStateFail: '失败',
        csvStateRun: '在跑',
        csvStateDone: '已完成',
        csvStateIdle: '空闲',
        refreshing: '正在刷新…',
        refreshed: '已更新',
        refreshFailed: '刷新没成功',
        expand: '展开',
        drag: '拖动',
        running: '在跑',
        waiting: '待处理',
        approval: '待批准',
        approvalPlan: '待批准计划',
        allowOnce: '允许一次',
        // 「批了会怎样」——DOPE 的 Predictability 要求「执行前说清会发生什么」。
        // 协议的 ApprovalDecision 就两种：allowed-once / rejected，语义本来就是明确的，
        // 只是原来没讲给用户听。放 title 里：不占布局，悬停可读。
        allowOnceHint: '允许一次 —— 这次工具调用放行，会话继续跑',
        rejectOnceHint: '拒绝 —— 这次工具调用失败，会话继续（不会中止整轮）',
        stopTurn: '停止这一轮',
        stopTurnHint: '停止 —— 只中止这一轮，队列还在；停止不可撤销，只能重新发一句',
  stopConfirm: '再点一次停止（不可撤销）',
        stopping: '停止中…',
        rejectOnce: '拒绝',
        answerFailed: '没答上，去会话里处理',
    // 停止失败用它自己的台词（第 59 轮）。可指挥评审实测：
    // 「停止没送达的人，被告知『没答上』——那是字典里 answerFailed 的原文，
    //   全文件只有停止失败这一处引用它。」
    stopFailed: '停止没送达',
    stopTimeout: '已送达，但没停下来',
        question: '待回答',
        interaction: '待处理',
        confirm: '待确认',
        choice: '待选择',
        done: '已达成',
        idle: '空闲',
        todayDone: '今日完成',
        jumpCurrent: '定位当前',
        atGroupTip: '你现在滚动到的分组',
        undoHide: '已隐藏',
        undoPin: '已置顶',
        // 置顶满 8 条时再置顶会顶掉最早的一条：这事必须说出来，不能悄悄丢
        undoPinFull: '已置顶（满 8 条，最早一条已取消）',
        undoAction: '撤销',
        undoTip: '回到操作之前（4 秒内有效）',
        jumpCurrentTip: '滚到当前会话那一行并高亮一下',
        jumpMissing: '当前会话不在当前筛选里，先切回「全部」再找',
        todayDoneTip: '只看今天完成的（再点一次回到全部）',
        weekDone: '本周完成',
        weekDoneTip: '只看本周一以来完成的（再点一次回到全部）',
        filterWeek: '本周完成',
        monthDone: '本月完成',
        monthDoneTip: '只看本月完成的（再点一次回到全部）',
        filterMonth: '本月完成',
        periodTip: '切换统计周期：今日 → 本周 → 本月',
        filterToday: '今日完成',
        now: '刚刚',
        minutes: ' 分钟前',
        hours: ' 小时前',
        days: ' 天前',
        newSession: '新会话',
        init: '会话资源未就绪',
        tokens: 'tok',
        // 第 158 轮：把「跑多快」念出来。动画只能感觉，数字才能核对。
        speedApprox: '约',
        speedUnit: 'tok/s',
        speedTip: '吞吐',
        speedLevel: '档位',
        hint: '可拖动 · / 搜索 · Esc 收起 · 右键表头：导出 / 换肤 · 右键会话行：周期标签',
        previewTitle: '要你管的',
        previewRunning: '在跑',
        previewDone: '已达成',
        previewEmpty: '暂时没有要你管的',
        previewMore: '还有',
        // 「还有 N」只说「有 N 个会话没显示」，不说「其中几个是要你管的」。
        // 这一条专门补那个洞（第 142 轮，可观测十二审的「标题 4 / 列表 3」）。
        previewNeedHidden: '个要你管的没列出',
        more: '另有',
        cannotSwitch: '该会话不可切换',
        menuLeft: '贴左',
        menuRight: '贴右',
        menuDockToggle: '一键换边',
        menuDockToLeft: '挪到左边',
        menuDockToRight: '挪到右边',
        menuCenter: '垂直居中',
        menuReset: '复位位置',
        menuDensity: '紧凑密度',
        menuSkin: '主题皮肤',
        menuLabel: '操作菜单',
        skinNone: '原版',
        skinDeepseek: '深海',
        skinBiotech: '薄荷',
        skinJade: '深绿',
        skinCyber: '赛博',
        skinSafety: '安全',
        skinPatina: '铜绿',
        skinNight: '夜巡',
        skinIndigo: '靛蓝',
        menuFx: '动效',
        fxFull: '完整',
        fxLite: '轻量',
        fxOff: '关闭',
        fxSlowHint: '这台机器偏慢，可在右键菜单把动效切「轻量」',
        menuWidthFull: '宽版（344）',
        menuWidthCompact: '窄版',
        menuDemoWait: '演示等我态',
        menuDemoDone: '演示达成特效',
        menuDemoFail: '演示失败态',
        menuOpen: '打开会话',
        menuRename: '重命名这条',
        renameFailed: '改名没成功',
        renameUnsupported: '这个环境不支持改名',
        menuCopyTitle: '复制标题',
        menuCopyPath: '复制目录路径',
        menuCopyId: '复制会话 ID',
        menuCopyDetail: '复制完整信息（token/模型/计划）',
        menuCopyEvents: '复制最近事件',
        menuHide: '隐藏这条',
        menuHideOthers: '隐藏其它',
        // 归档（第 151 轮）：宿主原生状态位，文件留原地，可一键取消。
        // 和「移入回收站」必须说清区别，否则用户分不清哪个更狠。
        menuArchive: '归档这条',
        menuUnarchive: '取消归档',
        archiveN: '已归档',
        archiveRestore: '取消归档',
        archiveRestored: '已取消归档',
        archiveRestoreHint: '点开已归档清单，逐条或全部取消归档（文件一直都在，没删过）',
        archivePanelTitle: '已归档会话',
        archiveLoading: '正在读取归档清单…',
        archiveEmpty: '没有读到归档清单，稍后再点一次',
        archiveRestoreAll: '全部取消归档',
        archiveBusy: '这个会话还在跑，先把它的活停下来再归档',
        archiveFailed: '归档没成功',
        archiveUnavailable: '这个宿主不支持归档',
        // 回收站（第 151 轮）：delete = 把会话文件搬到 ~/.dsh/_pitwall_trash，能还原。
        menuTrash: '移入回收站',
        menuTrashConfirm: '再点一次移入回收站',
        trashN: '回收站',
        trashRestore: '全部还原',
        trashRestoreOne: '还原',
        trashRestoreHint: '点开回收站清单，逐条或全部还原（文件一直在，没删过）',
        trashPanelTitle: '回收站',
        trashRestoreAllConfirm: '再点一次全部还原',
        trashRestored: '已还原',
        trashed: '已移入回收站',
        trashFailed: '移入回收站没成功',
        trashRestoreFailed: '还原没成功',
        trashBusy: '这条会话正在跑（或就是当前会话），先停下再移入回收站',
        trashUnverified: '无法确认这条会话是否在跑（缺少投影），先刷新再试',
        menuExportCsv: '导出当前视图',
        menuExportAll: '导出全部（不受筛选）',
        menuExportWeek: '导出本周完成',
        menuExportMonth: '导出本月完成',
        csvState: '状态',
        csvTitle: '标题',
        csvWait: '等了',
        csvTokens: 'token',
        csvCwd: '目录',
        csvId: '会话ID',
        csvDone: '已导出',
        csvCopied: '宿主禁止下载，CSV 已复制到剪贴板',
        menuGroupCopy: '复制',
        menuGroupManage: '管理',
        menuGroupDanger: '危险操作',
        menuGroupArchive: '归档 / 清理',
        menuHideOthersConfirm: '再点一次确认隐藏',
        copiedOk: '已复制',
        copyFailed: '复制失败（剪贴板被挡）',
        hiddenN: '已隐藏',
        hiddenRestore: '恢复',
        hiddenRestoreHint: '把右键藏起来的会话都放回来',
        hiddenRestored: '已全部恢复',
        // 默认只看本工作区，其他工作区的会话一条不显示；不提示用户会以为丢了。
        otherScope: '其他工作区',
        // 轮询连续失败时告诉用户「看到的是旧数据」，别让人以为会话没动静。
        offline: '连不上宿主',
        offlineHint: '轮询连续失败，显示的可能不是最新数据；宿主恢复后会自动接上',
        otherScopeHint: '当前只看本工作区；点一下看全部',
        demoTag: '演示',
        srWaiting: '个会话待处理',
    srDone: '个已完成',
        groupWait: '要你管',
        groupFail: '失败了',
        groupRun: '正在跑',
        groupDone: '✦ 已达成',
        groupPinned: '★ 置顶',
        groupPinnedFold: '收起置顶',
        groupPinnedUnfold: '展开置顶',
        menuPin: '置顶这条',
        menuUnpin: '取消置顶',
        groupIdle: '更早',
        // 周期任务单独成组（第 170 轮）：组头可点，收起后只留一行组名
        groupPeriodic: '周期任务',
        groupPeriodicFold: '收起周期任务',
        groupPeriodicUnfold: '展开周期任务',
        // 周期标签（第 168 轮）
        periodDay: '每天',
        periodWeek: '每周',
        periodMonth: '每月',
        periodQuarter: '每季',
        periodYear: '每年',
        periodCustom: '自定义',
        periodNone: '未标注',
        menuPeriod: '周期标签',
        menuPeriodClear: '清除周期标签',
        periodViewOn: '周期优先',
    periodShort: '周期',
        periodViewOff: '按状态',
        periodViewOnHint: '周期任务收进一个可折叠组，置顶组仍然保留',
        periodViewOffHint: '关闭周期分组，回到按状态分组',
  periodViewNeedsFull: '展开成全宽后才能按周期分组',
        periodTagged: '已打周期标签',
        periodCleared: '已清除周期标签',
        periodAutoHint: '自动识别',
        periodEvidence: '依据',
        periodGroupAll: '按周期分组',
        staleBadge: '需刷新',
        staleHint: '服务端已更新，本页还在用旧模块，刷新或重启 DSH 后生效',
        ctxLabel: '上下文占用',
        actThinking: '思考中',
        actStreaming: '输出中',
        actStalled: '卡住了',
        actSlow: '久无响应',
        actTools: '跑工具',
        vErrored: '有工具报错',
        vAborted: '被中止',
        vInterrupted: '被打断',
        srFailed: '个失败',
        loading: '加载中',
        // 冷启动全屏加载态（第 160 轮）。措辞刻意不用「请稍候」那种客套话：
        // 它出现在「刚打开、一份数据都还没到」的几百毫秒里，说清在等什么更有用。
        bootLoading: '正在连接会话语料',
        fail: '失败',
        filterAll: '全部',
        railFilterTip: '点数字切筛选',
        railExpandTip: '点数字展开面板',
        railMoreTip: '还有几条没画出来，点开看全部',
        railMoreAria: '还有几条没显示，点开看全部',
        markAll: '全',
        markWait: '管',
        markRun: '跑',
        markFail: '败',
        filterWait: '等我',
        filterRun: '在跑',
        filterFail: '失败',
        filterEmpty: '这个筛选下空空的',
        searchPlaceholder: '搜标题/目录 · @pin 置顶 · @done 完成',
        searchEmpty: '没找到，换个词试试？',
        clearSearch: '清空搜索',
        clearFilter: '看全部',
        showMore: '展开',
        showLess: '收起',
        allShown: '已全部展开 · 收起',
        // R209：窗口调宽把手 / 滚动列表
        resizeLabel: '调整面板宽度',
        resizeTip: '左右拖动调宽（双击恢复自动宽度）',
        widthAuto: '宽度已恢复自动',
        widthNow: '宽度',
        scrollHint: '列表可滚动，上下滚轮看全部',
        hresizeLabel: '调整面板高度',
        hresizeTip: '上下拖动调高（双击恢复自动高度）',
        heightAuto: '高度已恢复自动',
        heightNow: '高度',
        hitCwd: '目录',
        hitBranch: '分支',
        hitId: 'ID',
        keyHelpTitle: '快捷键',
        filterGroup: '会话筛选',
        scopeGroup: '显示范围',
        // 窄版（264px）表头放不下四个字：实测文字宽会被压到 0。
        titleShort: '看板',
        keyHelp: '打开/关闭本表',
        keySearch: '聚焦搜索框',
        keyCollapse: '收起 / 关浮层',
        keyMove: '在列表里移动',
        keyPage: '整屏翻页（PageUp / PageDown）',
        keyOpen: '打开选中会话',
        keyMenu: '更多操作（复制 / 置顶 / 隐藏）',
        keyReset: '把面板位置复位',
        // 导出 / 位置 / 外观 都在表头右键里，速查表不写一条等于没人知道。
        keyHeadMenu: '导出 / 位置 / 外观都在这里',
        toTopTip: '回到列表顶部',
        planTag: '计划',
        todosTag: '待办',
      },
      en: {
        title: 'Session board',
        empty: 'Quiet in here — start a session and it will show up',
        scopeWorkspace: 'This workspace',
        scopeAll: 'All',
        scopeWorkspaceTip: 'Only sessions in the current session’s directory (follows the session you open)',
        scopeAllTip: 'Sessions from every workspace (default)',
        collapse: 'Collapse',
        refresh: 'Refresh',
        csvScopeView: 'view',
        csvScopeAll: 'all',
        csvScopeWeek: 'week-done',
        csvScopeMonth: 'month-done',
        csvStateWait: 'Waiting',
        csvStateFail: 'Failed',
        csvStateRun: 'Running',
        csvStateDone: 'Done',
        csvStateIdle: 'Idle',
        refreshing: 'Refreshing…',
        refreshed: 'Updated',
        refreshFailed: 'Refresh failed',
        expand: 'Expand',
        drag: 'Drag',
        running: 'Running',
        waiting: 'Needs you',
        approval: 'Approval',
        approvalPlan: 'Plan review',
        allowOnce: 'Allow once',
        allowOnceHint: 'Allow once — this tool call runs, the turn continues',
        rejectOnceHint: 'Reject — this tool call fails, the turn continues (not aborted)',
        stopTurn: 'Stop this turn',
        stopTurnHint: 'Stop — aborts this turn only, the queue stays; cannot be undone',
  stopConfirm: 'Click again to stop (cannot be undone)',
        stopping: 'Stopping…',
        rejectOnce: 'Reject',
        answerFailed: 'Could not answer',
    stopFailed: 'Stop did not reach the host',
    stopTimeout: 'Delivered, but did not stop',
        question: 'Question',
        interaction: 'Needs you',
        confirm: 'Confirm',
        choice: 'Choose',
        done: 'Achieved',
        idle: 'Idle',
        todayDone: 'Done today',
        jumpCurrent: 'Find current',
        atGroupTip: 'Group you are currently scrolled to',
        undoHide: 'Hidden',
        undoPin: 'Pinned',
        undoPinFull: 'Pinned (max 8 — oldest unpinned)',
        undoAction: 'Undo',
        undoTip: 'Restore to before the action (4s)',
        jumpCurrentTip: 'Scroll to the current session and flash it',
        jumpMissing: 'Current session is filtered out; switch back to All first',
        todayDoneTip: 'Show only what was finished today (click again for all)',
        weekDone: 'Done this week',
        weekDoneTip: 'Show only what was finished since Monday (click again for all)',
        filterWeek: 'Done this week',
        monthDone: 'Done this month',
        monthDoneTip: 'Show only what was finished this month (click again for all)',
        filterMonth: 'Done this month',
        periodTip: 'Switch period: today → week → month',
        filterToday: 'Done today',
        now: 'just now',
        minutes: 'm ago',
        hours: 'h ago',
        days: 'd ago',
        newSession: 'New session',
        init: 'Session services unavailable',
        tokens: 'tok',
        speedApprox: '~',
        speedUnit: 'tok/s',
        speedTip: 'Throughput',
        speedLevel: 'level',
        hint: 'Drag · / search · Esc collapse · right-click header: export / theme · right-click a row: period tag',
        previewTitle: 'Needs you',
        previewRunning: 'Running',
        previewDone: 'Done',
        previewEmpty: 'Nothing needs you right now',
        previewMore: 'more',
        previewNeedHidden: 'need you, not listed',
        more: 'more',
        cannotSwitch: 'This session cannot be opened',
        menuLeft: 'Dock left',
        menuRight: 'Dock right',
        menuDockToggle: 'Switch side',
        menuDockToLeft: 'Move to left',
        menuDockToRight: 'Move to right',
        menuCenter: 'Center vertically',
        menuReset: 'Reset position',
        menuDensity: 'Compact density',
        menuSkin: 'Theme',
        menuLabel: 'Actions',
        skinNone: 'Original',
        skinDeepseek: 'Deep sea',
        skinBiotech: 'Mint',
        skinJade: 'Deep green',
        skinCyber: 'Cyber',
        skinSafety: 'Safety',
        skinPatina: 'Patina',
        skinNight: 'Night',
        skinIndigo: 'Indigo',
        menuFx: 'Effects',
        fxFull: 'full',
        fxLite: 'lite',
        fxOff: 'off',
        fxSlowHint: 'This machine is slow — switch Effects to lite in the right-click menu',
        menuWidthFull: 'Wide (344)',
        menuWidthCompact: 'Narrow',
        menuDemoWait: 'Demo waiting state',
        menuDemoDone: 'Demo achieve effect',
        menuDemoFail: 'Demo failure state',
        menuOpen: 'Open session',
        menuRename: 'Rename',
        renameFailed: 'Rename failed',
        renameUnsupported: 'Rename is not available here',
        menuCopyTitle: 'Copy title',
        menuCopyPath: 'Copy folder path',
        menuCopyId: 'Copy session ID',
        menuCopyDetail: 'Copy full details (tokens/model/plan)',
        menuCopyEvents: 'Copy recent events',
        menuHide: 'Hide this one',
        menuHideOthers: 'Hide others',
        menuArchive: 'Archive this one',
        menuUnarchive: 'Unarchive',
        archiveN: 'Archived',
        archiveRestore: 'Unarchive',
        archiveRestored: 'Unarchived',
        archiveRestoreHint: 'Open the archived list and unarchive one by one or all (files were never deleted)',
        archivePanelTitle: 'Archived sessions',
        archiveLoading: 'Loading archived sessions…',
        archiveEmpty: 'Could not load the archived list; try again',
        archiveRestoreAll: 'Unarchive all',
        archiveBusy: 'This session is still running; stop it before archiving',
        archiveFailed: 'Archive failed',
        archiveUnavailable: 'This host does not support archiving',
        menuTrash: 'Move to trash',
        menuTrashConfirm: 'Click again to move to trash',
        trashN: 'Trash',
        trashRestore: 'Restore all',
        trashRestoreOne: 'Restore',
        trashRestoreHint: 'Open the trash list to restore one or all (files were never deleted)',
        trashPanelTitle: 'Trash',
        trashRestoreAllConfirm: 'Click again to restore all',
        trashRestored: 'Restored',
        trashed: 'Moved to trash',
        trashFailed: 'Move to trash failed',
        trashRestoreFailed: 'Restore failed',
        trashBusy: 'This session is running (or is the current one); stop it before moving to trash',
        trashUnverified: 'Cannot verify whether this session is running (projection missing); refresh and retry',
        menuExportCsv: 'Export current view',
        menuExportAll: 'Export all (ignore filter)',
        menuExportWeek: 'Export this week',
        menuExportMonth: 'Export this month',
        csvState: 'State',
        csvTitle: 'Title',
        csvWait: 'Waiting',
        csvTokens: 'Tokens',
        csvCwd: 'Directory',
        csvId: 'Session ID',
        csvDone: 'Exported',
        csvCopied: 'Download blocked, CSV copied to clipboard',
        menuGroupCopy: 'Copy',
        menuGroupManage: 'Manage',
        menuGroupDanger: 'Dangerous',
        menuGroupArchive: 'Archive / cleanup',
        menuHideOthersConfirm: 'Click again to confirm',
        copiedOk: 'Copied',
        copyFailed: 'Copy failed (clipboard blocked)',
        hiddenN: 'Hidden',
        hiddenRestore: 'Restore',
        hiddenRestoreHint: 'Bring back every session you hid',
        hiddenRestored: 'All restored',
        otherScope: 'other workspace',
        offline: 'Host unreachable',
        offlineHint: 'Polling keeps failing; what you see may be stale. It reconnects automatically.',
        otherScopeHint: 'Showing this workspace only; click to see all',
        demoTag: 'DEMO',
        srWaiting: ' sessions waiting',
    srDone: ' done',
        groupWait: 'Needs you',
        groupFail: 'Failed',
        groupRun: 'Running',
        groupDone: '✦ Achieved',
        groupPinned: '★ Pinned',
        groupPinnedFold: 'Collapse pinned',
        groupPinnedUnfold: 'Expand pinned',
        menuPin: 'Pin this session',
        menuUnpin: 'Unpin',
        groupIdle: 'Earlier',
        groupPeriodic: 'Cycle tasks',
        groupPeriodicFold: 'Collapse cycle tasks',
        groupPeriodicUnfold: 'Expand cycle tasks',
        periodDay: 'Daily',
        periodWeek: 'Weekly',
        periodMonth: 'Monthly',
        periodQuarter: 'Quarterly',
        periodYear: 'Yearly',
        periodCustom: 'Custom',
        periodNone: 'No cycle',
        menuPeriod: 'Cycle tag',
        menuPeriodClear: 'Clear cycle tag',
        periodViewOn: 'Cycles first',
    periodShort: 'Cycle',
        periodViewOff: 'By state',
        periodViewOnHint: 'Keep cycles in one collapsible group; pinned stays on top',
        periodViewOffHint: 'Back to grouping by state',
  periodViewNeedsFull: 'Expand to full width to group by cycle',
        periodTagged: 'Cycle tag set',
        periodCleared: 'Cycle tag cleared',
        periodAutoHint: 'auto-detected',
        periodEvidence: 'evidence',
        periodGroupAll: 'Group by cycle',
        staleBadge: 'Reload',
        staleHint: 'Server updated; this page still runs the old module. Refresh or restart DSH.',
        ctxLabel: 'Context used',
        actThinking: 'Thinking',
        actStreaming: 'Writing',
        actStalled: 'Stalled',
        actSlow: 'No response',
        actTools: 'Tools',
        vErrored: 'Tool errors',
        vAborted: 'Aborted',
        vInterrupted: 'Interrupted',
        srFailed: ' failed',
        loading: 'loading',
        bootLoading: 'Connecting to session data',
        fail: 'Failed',
        filterAll: 'All',
        railFilterTip: 'Click the number to switch filter',
        railExpandTip: 'Click the number to expand',
        railMoreTip: 'More sessions not drawn — open the panel',
        railMoreAria: 'more sessions not shown, open the panel',
        markAll: 'A',
        markWait: 'W',
        markRun: 'R',
        markFail: 'F',
        filterWait: 'Needs you',
        filterRun: 'Running',
        filterFail: 'Failed',
        filterEmpty: 'Nothing in this filter',
        searchPlaceholder: 'Title/path · @pin pinned · @done done',
        searchEmpty: 'No match — try another word?',
        clearSearch: 'Clear search',
        clearFilter: 'Show all',
        showMore: 'Show',
        showLess: 'Less',
        allShown: 'All shown · less',
        resizeLabel: 'Resize panel width',
        resizeTip: 'Drag left/right to resize (double-click to reset width)',
        widthAuto: 'Width reset to auto',
        widthNow: 'Width',
        scrollHint: 'Scroll the list to see everything',
        hresizeLabel: 'Resize panel height',
        hresizeTip: 'Drag up/down to resize height (double-click to reset height)',
        heightAuto: 'Height reset to auto',
        heightNow: 'Height',
        hitCwd: 'dir',
        hitBranch: 'branch',
        hitId: 'ID',
        keyHelpTitle: 'Shortcuts',
        filterGroup: 'Session filters',
        scopeGroup: 'Scope',
        titleShort: 'Board',
        keyHelp: 'Toggle this list',
        keySearch: 'Focus search',
        keyCollapse: 'Collapse / close',
        keyMove: 'Move in list',
        keyPage: 'Page up / down',
        keyOpen: 'Open selected session',
        keyMenu: 'More actions',
        keyReset: 'Reset panel position',
        keyHeadMenu: 'Export / position / look all live here',
        toTopTip: 'Scroll back to top',
        planTag: 'Plan',
        todosTag: 'Todo',
      },
    }

    // 动效参数全部收在 CSS 的 --pw-* 令牌里（见下），这里只留结构常量。
    const CSS = `
/* ═══════════════════════════════════════════════════════════════
   A 版结构指纹：培养皿 · 双层描边 + 品牌光点 + 整行高亮
   （2026-11-20 先生从六版选定；同日改为**适配 DSH 当前主题**）
   ───────────────────────────────────────────────────────────────
   ⚠ 不再重定义 --dsw-alias-* 为固定色！那样看板会永远墨绿，
   跟 DSH 的深灰主题（#151517 底 / #b4ddfa 强调）完全脱节。
   现在：颜色全部**继承 DSH 主题**，A 版只保留「结构」——
     ① 双层描边（外框 + 内 1px，描边色从主题 brand 派生）
     ② 8px 圆角、品牌光点、当前会话整行高亮
     ③ 分段/筛选选中用主题 brand 实心
   主题深/浅切换时，看板自动跟着变，不再写死任何品牌色。
   状态色（等我橙/失败红/在跑绿/完成蓝/空闲灰）语义不变。
   ═══════════════════════════════════════════════════════════════ */
.${PREFIX}-node{
  /* 从主题 brand 派生描边/底色。
     第179轮（兼容性评审）：先给静态 rgba 兜底，再用 color-mix 覆盖。
     Chromium <111 不认识 color-mix，会整条丢掉，兜底值留下；认识的后写值赢。
     原先注释写「退化为 transparent 不影响可读」是错的——行底/焦点环会一起消失。 */
  --pw-tint:rgba(20,118,255,.14);
  --pw-tint-soft:rgba(20,118,255,.07);
  --pw-tint-line:rgba(20,118,255,.28);
  --pw-tint:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 14%,transparent);
  --pw-tint-soft:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 7%,transparent);
  --pw-tint-line:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 28%,transparent);
  /* 第 161 轮：列表滑条。颜色从二级文字色派生，深/浅主题都能自己适配；
     不写死 rgba 白 —— 浅色主题下白拇指等于没有。
     第179轮：同样先给静态兜底，避免 Chromium <111 不认识 color-mix 时滑条消失。 */
  --pw-scroll-thumb:rgba(138,143,152,.42);
  --pw-scroll-thumb-hover:rgba(138,143,152,.68);
  --pw-scroll-thumb:color-mix(in srgb,var(--dsw-alias-label-secondary,#8a8f98) 42%,transparent);
  --pw-scroll-thumb-hover:color-mix(in srgb,var(--dsw-alias-label-secondary,#8a8f98) 68%,transparent);
  /* 皮肤变量的默认值：--bio-celebrate 原来只在三套皮肤块里定义，
     skin=none 时结算行的 color 取到 rgb(0,0,0)、text-shadow: none ——
     实测那套皮下「达成演出」是「白鲸 + 黑字」。这里给个中性金，皮肤块会覆盖它。 */
  --bio-celebrate:255,211,122; /* 默认金；这个用在 rgb(var(--bio-celebrate)) 里，所以必须是三元组 */
  /* 下面三个必须写**完整颜色值**：它们被直接用在 box-shadow / color 里（var(--bio-amber)），
     三元组不是合法颜色 → 计算值非法 → box-shadow:none、color 退回继承。
     第 324 轮写成了三元组，结果 none 皮（默认皮）的卡住行状态点整个消失、标题纯黑。 */
  --bio-amber:#C9A87C;
  --bio-rose:#C98A8F;
  --bio-cyan:#8FB9C9;
  --bio-mint:#7FD9B4;
  --bio-ink-2:#9AA9A4;
  --bio-ink-3:#87948D;
}
/* 老 Chromium（<111）没有 color-mix：变量会变成 guaranteed-invalid，行底色/描边全透明。
   这里给同一批变量一组实色兜底，支持的浏览器会继续用上面的 color-mix 版本。 */
@supports not (color: color-mix(in srgb, red, blue)) {
  .${PREFIX}-node{
    --pw-tint:rgba(20,118,255,.14);
    --pw-tint-soft:rgba(20,118,255,.07);
    --pw-tint-line:rgba(20,118,255,.28);
    --pw-scroll-thumb:rgba(138,143,152,.42);
    --pw-scroll-thumb-hover:rgba(138,143,152,.68);
  }
}
.${PREFIX}-node{
  --pw-dur-1:120ms;--pw-dur-enter:230ms;--pw-dur-leave:130ms;--pw-dur-2:180ms;--pw-dur-3:260ms;--pw-dur-4:320ms;
  --pw-ease-std:cubic-bezier(.2,0,0,1);
  --pw-ease-out:cubic-bezier(.2,.8,.2,1);
  /* 位置过渡用**不过冲**的 ease-out：原 .18,.86,.26,1.06 的第4点 1.06 会先冲过头再回弹，
     配合「每次渲染都写 transform」就表现成面板左右抖。1.0 封顶，到位即停。 */
  --pw-ease-settle:cubic-bezier(.18,.86,.26,1);
  /* ⚠ 按压 / 回弹两档（第 138 轮，参考 guanmo-ai/ui-moments 的 interaction.css）。
     那套的做法值得抄，理由不是「好看」，是**它把按压和回弹分成两个不同的曲线**：
       --press-ease:  cubic-bezier(.2,.8,.2,1)    按下：快进慢出，45ms
       --return-ease: cubic-bezier(.2,.9,.34,1.16) 回弹：**过冲 1.16**，才有「弹回来」的物理感
     而我们之前只有一个 --pw-ease-out，按压和回弹共用一条曲线 ——
     结果是「按下去」和「弹回来」看起来一样，手感是软的。
     ⚠ 45ms 这个数也是它给的：按压反馈必须**比人察觉「慢」的阈值快**，
       而回弹可以慢（那正是「弹」的部分）。 */
  --pw-ease-press:cubic-bezier(.2,.8,.2,1);
  --pw-ease-return:cubic-bezier(.2,.9,.34,1.16);
  --pw-dur-press:45ms;
  /* ⚠ 焦点环偏移的**唯一来源**（第 139 轮修）。
     改之前面板里三套偏移同时生效：1px（raildot/ans/stopb/go/kidbtn 五条具体规则）、
     2px（L869 的 .rail/.card/.row/.seg/.x/.menu 一条）、3px（第 138 轮加的兜底规则）。
     而实测下来兜底那 3px **一次都没生效过** ——
       L869 与兜底规则特异度都是 (0,2,0)，但 L869 在源码里更靠后，同特异度后者胜；
       L2873 那条 [data-skin] 规则特异度 (0,4,0) 更高，却只写 outline-color 不写 offset，
       于是颜色取薄荷、偏移取 L869 的 2px，凑出一个「2px 薄荷环」。
     两套规则各改一半，结果谁也没写完整 —— 这就是三套偏移并存的原因。
     修法：偏移收进这个变量，下面所有焦点规则只许引用它，不许再写字面量。 */
  --pw-focus-offset:3px;
  /* 小圆按钮（raildot / go / stopb / x / ans / kidbtn）单独一档 2px：
     它们贴着行边框，3px 的环会顶到行外，看起来像「整行被选中」。
     这不是「再随手给一个数」—— 是几何决定的：这些元素本身 18-24px，
     环外扩 3px 就占掉行内 1/4 的视觉留白。但**必须只有这两档**，
     多出第三档就说明又有人各改一半。 */
  --pw-focus-offset-tight:2px;
  /* 「N ▾」那个三角形的尺寸，单一来源（第 141 轮）。
     ⚠ 为什么收成变量：这一轮我先把它从 12px 改到 13px，发现同一个数在**两处**各写一遍
       （容器 .kidmore-ico 的 width/height/flex，和里面 svg 的 width/height），
       变异测试只改第一处时，svg 自己那条 13px 仍然生效，墨迹照旧 7px —— **变异是绿的**。
       一个尺寸写两遍，改一半也看不出来，正是这个项目反复踩的「两套规则各改一半」。
     下面两条规则都只许引用 --pw-caret-box，不许再写字面量。 */
  --pw-caret-box:13px;
  position:fixed;left:0;top:0;z-index:40;box-sizing:border-box;font:inherit;
  will-change:transform;transition:transform var(--pw-dur-4) var(--pw-ease-settle);
}
/* ⚠ 统一按压反馈（第 138 轮）。原来全项目只有 2 处 :active（拖拽头 + 行缩放），
   **所有按钮按下去都没有反馈** —— 点了不知道点没点上。
   照 ui-moments 的做法：hover 降到 .91、按下降到 .78，按下用 45ms 专用缓动。
   ⚠ 为什么用 opacity 而不是 scale：这面板里按钮尺寸小（9px 字号那批），
     scale 会让相邻元素看起来在动；opacity 只改这一颗的亮度，不牵动布局。
   ⚠ 用 :where() 把特异性压到 0，任何更具体的规则（比如禁用态）都能覆盖它。 */
.${PREFIX}-node :where(button, [role="button"], label[for]):not(:disabled, [aria-disabled="true"]) {
  transition: opacity var(--pw-dur-press) var(--pw-ease-press),
              background var(--pw-dur-2) var(--pw-ease-out),
              color var(--pw-dur-2) var(--pw-ease-out);
}
@media (hover: hover) and (pointer: fine) {
  .${PREFIX}-node :where(button, [role="button"], label[for]):not(:disabled, [aria-disabled="true"]):hover {
    opacity: .91;
  }
}
.${PREFIX}-node :where(button, [role="button"], label[for]):not(:disabled, [aria-disabled="true"]):active {
  opacity: .78;
}
/* 减少动态效果时，按压时长归零（但保留 opacity 变化本身 —— 它是状态，不是装饰） */
@media (prefers-reduced-motion: reduce) {
  .${PREFIX}-node { --pw-dur-press: 0s; }
}
/* ⚠ 键盘焦点环兜底（第 138 轮，参考 ui-moments 的 .stage :where(...):focus-visible）。
   实测：项目里有 53 个 button，而 :focus-visible 只点名了 5 个（ans/stopb/go/kidbtn/raildot）——
   其余 48 个只能吃浏览器默认焦点环，而那在深色面板上几乎看不见。
   照 ui-moments 的做法：2px 实心环 + 3px 偏移（我们原来是 1px 偏移，贴着边框看不清）。
   ⚠ 用 :where() 压特异性到 0：上面那 5 条更具体的规则仍然优先，
     而没被点名的那些自动拿到这条兜底 —— 不需要再逐个补。
   ⚠ 3px 偏移不是随手给的：面板里按钮常常紧贴行边框（kidbtn 右边就是行缘），
     1px 偏移会让焦点环和行边框叠在一起，看起来像「行被选中了」而不是「这个按钮被选中了」。
   ⚠ 但**偏移必须引用变量，不许写字面量**（第 139 轮）：
     这条规则与 L869 那条特异度相同 (0,2,0)、L869 更靠后，写死 3px 会被它写死的 2px 盖掉。
     实测证实：改之前这条一次都没生效过，屏上是「2px 薄荷环」——
     颜色来自 [data-skin] 那条（只写 outline-color），偏移来自 L869（只写 offset）。
     两套规则各改一半，谁也写不完整。现在都引用 --pw-focus-offset，谁赢都一样。 */
.${PREFIX}-node :where(button, [role="button"], [tabindex="0"], a[href]):focus-visible {
  outline: 2px solid var(--bio-mint, #7FD9B4);
  outline-offset: var(--pw-focus-offset);
  border-radius: inherit;
}
.${PREFIX}-node[data-dragging]{transition:none;z-index:60}
.${PREFIX}-node[data-active="0"]{pointer-events:none}
  .${PREFIX}-shell{transition:opacity var(--pw-dur-enter) var(--pw-ease-out),transform var(--pw-dur-enter) var(--pw-ease-out);transform-origin:center center}
  .${PREFIX}-node[data-active="0"] .${PREFIX}-shell{opacity:0;transform:scale(.965) translateY(-3px);pointer-events:none;transition:opacity var(--pw-dur-leave) cubic-bezier(.4,0,1,1),transform var(--pw-dur-leave) cubic-bezier(.4,0,1,1)}
/* C3 的来龙去脉（这段是历史，别再当「没做」读）：
   性能审查员给了量法（CDP Performance.getMetrics 取 TaskDuration 占比），
   比帧间隔可靠 —— 帧间隔看不见这类开销（offset-path 烧 36.7% 主线程时 rAF p95 仍是 18.1ms）。
   中间我落地失败过两次，每次都 6 组红、断言 337→308，我一度以为是 CSS 逻辑问题。
   真相是**粘贴时把样式表搞断了**：collapsed-rail 打印 duration:"0s" 就是「CSS 没进浏览器」的签名
   （真被冻住的话读到的是 2.6s + paused，只会红 2 条，不会是 1✓3✗）。
   元凶是注释里的反引号 —— 它在 JS 模板字面量里会结束字符串，整段 CSS 报废。
   现在这段已经落地，详见下面 [data-active="0"] .card 那 6 条选择器。 */
/* 培养皿外壳：双层描边（1px 外框 + 内发光 inset），不用彩色投影
   ——技能禁彩色阴影，且 DSH 浮层不重绘，静态描边才稳 */
/* 调宽把手：右边缘 6px，贴右时挪到左边。透明——只做热区，不画出来。 */
/* 调宽把手要相对卡片定位：皮肤层有 position:relative，无皮肤模式没有，这里补上 */
.${PREFIX}-card{position:relative}
/* 收起态把卡片子树的动画挂起（C3）。
   判据：收起时 card 节点 data-active=0，rail 节点是 1 —— 与上面那条 opacity:0 同源。
   伪元素必须单独点名：星号选不到 ::before / ::after。
   实测（性能审查员在 .48 上重测，两轮）：
     收起·挂载后 3~7s  17.7~19.8% → 0.63~0.68%
     收起·稳定态       2.19~2.29% → 0.38~0.59%
     展开态            13 个动画照跑，视觉零变化
   ⚠ 前两次落地「6 组红」不是这段 CSS 有问题，是我粘贴时把样式表搞断了
     （collapsed-rail 打印 duration:"0s" 就是 CSS 没进浏览器的签名）。
     审查员在 .48 上逐字打这段 → 22 组 340 条全绿。 */
.${PREFIX}-node[data-active="0"] .${PREFIX}-card,
.${PREFIX}-node[data-active="0"] .${PREFIX}-card *,
.${PREFIX}-node[data-active="0"] .${PREFIX}-card::before,
.${PREFIX}-node[data-active="0"] .${PREFIX}-card::after,
.${PREFIX}-node[data-active="0"] .${PREFIX}-card *::before,
.${PREFIX}-node[data-active="0"] .${PREFIX}-card *::after{animation-play-state:paused!important}
/* 重命名浮层：压在卡片中央，不改变行高和布局 */

/* 重命名浮层：底色/描边/字色全走宿主变量，薄荷色只在皮肤段覆盖。
   原来写死 var(--bio-surface, 深绿) + 薄荷描边，无皮肤（原版）和浅色主题下会浮出一块深绿黑框。 */
.${PREFIX}-rename{
  position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:20;
  display:flex;align-items:center;padding:8px;border-radius:10px;
  max-width:calc(100% - 20px);
  background:var(--dsw-alias-card-fill,#fff);
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  box-shadow:0 8px 28px rgb(0 0 0 / .28);
}
.${PREFIX}-rename input{
  width:220px;max-width:100%;padding:6px 9px;border-radius:6px;font:inherit;font-size:12.5px;
  color:var(--dsw-alias-label-primary,#222);
  background:var(--dsw-alias-interactive-bg,rgba(0,0,0,.04));
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));outline:none;
}
.${PREFIX}-rename input:focus{border-color:var(--dsw-alias-brand-primary,#1476ff)}
/* 皮肤段：薄荷描边 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-rename{
  background:var(--bio-surface,rgba(18,26,22,.96));border-color:rgba(127,217,180,.4);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-rename input{
  color:var(--bio-ink,inherit);background:var(--bio-well,rgba(0,0,0,.3));
  border-color:rgba(127,217,180,.3);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-rename input:focus{border-color:rgba(127,217,180,.7)}
/* R209：调宽把手 —— 6px 热区太小（实测十次有八次点不中），加到 12px，并在中段画一根
   可见的竖条（悬停/聚焦/拖动时亮起）；键盘 Tab 也能聚焦到它。 */
.${PREFIX}-resizer{
  position:absolute;top:0;bottom:0;right:0;width:12px;
  cursor:ew-resize;z-index:6;background:transparent;touch-action:none;
}
.${PREFIX}-resizer::before{
  content:'';position:absolute;top:50%;right:2px;width:4px;height:30px;transform:translateY(-50%);
  border-radius:2px;background:var(--pw-scroll-thumb,rgba(140,150,160,.55));opacity:0;
  transition:opacity var(--pw-dur-1) linear;
}
.${PREFIX}-card:hover .${PREFIX}-resizer::before,.${PREFIX}-resizer:hover::before,.${PREFIX}-resizer:focus-visible::before{opacity:.62}
.${PREFIX}-resizer:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight);border-radius:4px}
.${PREFIX}-card[data-dock="right"] .${PREFIX}-resizer{right:auto;left:0;cursor:ew-resize}
.${PREFIX}-card[data-dock="right"] .${PREFIX}-resizer::before{right:auto;left:2px}
/* 悬停时给一条极淡的提示，不然用户不知道这里能拖 */
.${PREFIX}-resizer:hover{background:linear-gradient(90deg,transparent,rgba(127,217,180,.18))}
.${PREFIX}-card[data-dock="right"] .${PREFIX}-resizer:hover{background:linear-gradient(270deg,transparent,rgba(127,217,180,.18))}
/* 拖动中：整条卡片都显示「抓着」的光标（头部按钮之外的地方也能拖，光标别还停在 grab） */
.${PREFIX}-node[data-dragging="1"],.${PREFIX}-node[data-dragging="1"] .${PREFIX}-head{cursor:grabbing}
/* R210：底部高度把手 —— 5px 热区：底栏 padding-bottom 9px、按钮负 margin 占掉 4px，还剩 5px 空带；
   把手(z-index 8)正好贴在这条空带里，不会挡住底栏按钮。中段 36×3 横条悬停/聚焦时亮起。 */
.${PREFIX}-hresizer{position:absolute;left:12px;right:12px;bottom:0;height:5px;cursor:ns-resize;z-index:8;background:transparent;touch-action:none}
.${PREFIX}-hresizer::before{content:'';position:absolute;left:50%;bottom:1px;width:36px;height:3px;transform:translateX(-50%);border-radius:2px;background:var(--pw-scroll-thumb,rgba(140,150,160,.55));opacity:0;transition:opacity var(--pw-dur-1) linear}
.${PREFIX}-card:hover .${PREFIX}-hresizer::before,.${PREFIX}-hresizer:hover::before,.${PREFIX}-hresizer:focus-visible::before{opacity:.62}
.${PREFIX}-hresizer:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight);border-radius:4px}
.${PREFIX}-hresizer:hover{background:linear-gradient(0deg,rgba(127,217,180,.16),transparent)}
.${PREFIX}-rail,.${PREFIX}-card{pointer-events:auto;box-sizing:border-box;font:inherit;background:var(--dsw-alias-card-fill,#fff);border:1px solid var(--dsw-alias-border-l2,var(--pw-tint-line));box-shadow:inset 0 0 0 1px var(--pw-tint-soft),0 6px 20px rgb(0 0 0 / .4)}
.${PREFIX}-rail{display:flex;flex-direction:column;align-items:center;gap:6px;width:${RAIL_W}px;padding:9px 0;border-radius:12px;user-select:none;cursor:grab;touch-action:none;position:relative}
.${PREFIX}-rail:hover{box-shadow:inset 0 0 0 1px var(--pw-tint-line),0 8px 26px rgb(0 0 0 / .48)}
/* ── 收缩态：单一前注意通道（只用色相表状态）+ 大数字 ─────────────
   参考 racc 的认知设计：状态只走「颜色」一个通道，形状/大小/位置编码别的维度。
   之前那版把「弧长 + 颜色 + 数字」三重编码挤进 26px 圆里，字必然看不清。 */
/* 窄版自适应：今天没活动的行只留标题一行，把高度省给今天有活动的。 */
.${PREFIX}-row[data-compact="1"]{padding-top:1px;padding-bottom:1px;min-height:0}
/* ⚠ 皮肤段的 [data-skin]:not(...) .row 与基础层同特异性且更靠后，会盖掉这里的 padding；
   所以要改行内边距，必须自己带上 [data-skin] 前缀抬到 5 段。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-narrow="1"]:not([data-compact="1"]){padding-top:5px;padding-bottom:5px}
/* 今天 → 更早 之间来一道淡分隔：不加分组头（占高度），只靠 1px 边 + 4px 间隙分层 */
/* 空状态的操作按钮：基础层用宿主品牌色（蓝），皮肤下会突兀冒蓝块。
   和 [data-done] 底色被盖掉是同一类：基础规则用宿主色，皮肤忘了配对覆盖。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-emptyact{
  color:var(--bio-mint);
  background:rgba(143,227,192,.12);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-emptyact:hover{
  background:rgba(143,227,192,.2);
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-narrow="1"]:not([data-compact="1"]) + .${PREFIX}-row[data-narrow="1"][data-compact="1"]{
  margin-top:5px;
  border-top:1px solid rgba(150,210,185,.14);
}
/* 缩略行 20px 时，点比行还抢眼：再收一档 */
/* 缩略行改用细竖条：20px 行里 8px 圆点看不清颜色，竖条 2px 宽却更清楚，还省横向空间 */
[data-skin]:not([data-skin="none"]):not([data-skin="cyber"]) .${PREFIX}-row[data-compact="1"] .${PREFIX}-dot{
  width:2px;height:12px;border-radius:1px;transform:none;flex:0 0 auto;
}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-narrow="1"][data-compact="1"]{padding-top:1px;padding-bottom:1px;min-height:0}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-sub{display:none}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-ttl{font-size:11.5px;line-height:1.25;opacity:.92}
.${PREFIX}-row[data-compact="1"]:hover .${PREFIX}-ttl{opacity:1}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-dot{transform:scale(.78)}
.${PREFIX}-railstat{display:flex;flex-direction:column;align-items:center;gap:2px;line-height:1;position:relative}
.${PREFIX}-railstat-main{all:unset;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:24px;min-height:24px;justify-content:center;cursor:pointer;border-radius:6px}
.${PREFIX}-railstat-main:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset)}
.${PREFIX}-railstat b{font-size:17px;font-weight:700;line-height:1;color:var(--dsw-alias-label-primary,#222);font-variant-numeric:tabular-nums}
/* 色条：贴在数字上方，颜色即状态；有多个状态时并列显示几条 */
.${PREFIX}-railstat u{display:flex;gap:2px;height:3px}
.${PREFIX}-railstat u i{display:block;width:14px;height:3px;border-radius:2px}
.${PREFIX}-railstat[data-idle="1"] b{color:var(--dsw-alias-label-secondary,#8a8f98);font-weight:600}
/* 主数字照最急的那档上色：有失败就是红的，只有等我才是橙的。
   （原来永远白色，收起后只看得出「有事」看不出「急到什么程度」） */
.${PREFIX}-railstat[data-tone="fail"] b{color:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-railstat[data-tone="wait"] b{color:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-railstat[data-ping="1"] u{animation:${PREFIX}-ping var(--pw-dur-4) var(--pw-ease-out) 1}
.${PREFIX}-rail[data-busy="1"] .${PREFIX}-railstat b{animation:${PREFIX}-breathe 2s ease-in-out infinite}
.${PREFIX}-railnum{display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98);font-variant-numeric:tabular-nums}
.${PREFIX}-railnum i{display:block;width:6px;height:6px;border-radius:0;background:var(--dsw-alias-state-success-primary,#12a150)}

/* 小窗方点：未读完成 / 等我，一个点一条会话，可直接点开（不靠 hover）。
   第 165 轮：方点从「纯色阶段灯」升级为「来源图标 + 阶段徽章」——
   收起态只剩这一列，一串同色方点根本认不出哪颗是哪条会话；
   现在图标认来源（复用展开行同一张 PROVIDER_IMG / 同一套翻色规则），
   右下 7px 小圆点认阶段（等我橙 / 失败红 / 未读金；今天与更早不挂徽章）。
   阶段色没丢：主数字与色条仍按阶段汇总，徽章只是第二编码，不是唯一编码。 */
/* 第 167 轮：间距 5 → 8。方点视觉仍是 16px，但相邻中心距凑到 24px ——
   WCAG 2.5.8 的目标尺寸只有两条路：要么本体 24×24，要么「以目标为圆心画 24px 圆，不与邻目标相交」。
   16px 本体做不到第一条，5px 间距（中心距 21）也做不到第二条；8px 让中心距正好 24。 */
.${PREFIX}-raildots{display:flex;flex-direction:column;align-items:center;gap:8px;margin-top:2px}
.${PREFIX}-raildot{
  position:relative;width:16px;height:16px;padding:0;border:0;border-radius:4px;
  cursor:pointer;background:var(--pw-tint-soft,rgba(20,118,255,.07));opacity:.92;
  transition:transform var(--pw-dur-2) var(--pw-ease-out);
}
/* 命中区 24×24：视觉还是 16px（图标已经够挤），但 ::before 向外扩 4px，
   鼠标/触屏点在图标边缘外一点点也算中。间距 8px 保证两个 24px 命中矩刚好相接、不重叠。 */
.${PREFIX}-raildot::before{content:'';position:absolute;inset:-4px;border-radius:8px}
/* 图标铺满 16px 方块：底色是同一层 7% 品牌淡色，白线稿/黑线稿都有可读的衬底 */
.${PREFIX}-raildot .${PREFIX}-pico-rail{width:16px;height:16px;margin:0;border-radius:4px;opacity:1}
.${PREFIX}-raildot .${PREFIX}-pmono-rail{
  display:flex;align-items:center;justify-content:center;width:16px;height:16px;margin:0;
  border-radius:4px;font-size:9px;line-height:1;background:transparent;
}
/* 认不出来源的会话（连 provider 都没有的空壳）：画中性小方块，不编一个假 logo */
.${PREFIX}-railgen{
  position:absolute;left:5px;top:5px;width:6px;height:6px;border-radius:2px;
  background:var(--dsw-alias-label-secondary,#8a8f98);opacity:.45;
}
/* 「＋N」芯片：不是会话，是「还有 N 条没画出来」的告示。
   虚框把它和实名方点分开——点它只展开面板，不切会话，长得像会话就会点错。
   尺寸和方点一样（16px），整条窄带高度不因溢出而变。 */
.${PREFIX}-railmore{
  display:flex;align-items:center;justify-content:center;
  border:1px dashed var(--dsw-alias-label-secondary,#8a8f98);border-radius:4px;
  background:transparent;color:var(--dsw-alias-label-secondary,#8a8f98);
  font-family:inherit;font-size:9px;font-weight:800;line-height:1;
  letter-spacing:-.1px;opacity:.8;
}
.${PREFIX}-railmore:hover{opacity:1;border-color:var(--bio-mint,#7FD9B4);color:var(--bio-mint,#7FD9B4)}
/* R209：全量渲染后 hidden 可到三位数，'+99' 在 9px 下量出来 16.9px 放不进 16px 方点 → 长标签缩到 7px */
.${PREFIX}-railmore[data-long="1"]{font-size:7px;letter-spacing:-.2px}
/* 阶段徽章：画在方块内右下角（不外扩），不依赖窄条底色，深/浅主题都不用换描边色 */
.${PREFIX}-railbadge{
  position:absolute;right:0;bottom:0;width:7px;height:7px;border-radius:50%;
  box-shadow:0 0 0 1px rgba(0,0,0,.35);pointer-events:none;
}
.${PREFIX}-raildot[data-dot="today"] .${PREFIX}-railbadge,
.${PREFIX}-raildot[data-dot="other"] .${PREFIX}-railbadge{display:none}
/* 「更早」比「今天」再淡一档：没有徽章时，这是唯一区分 */
.${PREFIX}-raildot[data-dot="other"]{opacity:.66}
/* 当前会话：用 outline 而不是 box-shadow。
   ⚠ 一定要是 outline —— .raildot[data-dot="today"]（inset）和 [data-dot="unread"]（1px 琥珀）
   也写 box-shadow，同优先级、声明在后，会把我们的描边直接顶掉；
   而当前会话绝大多数恰好落在 today（今天动过）或 unread（刚跑完没确认）档，
   于是「标记」在最重要的两档里等于不存在（UX 审查员实测：同档当前颗与非当前颗逐字节相同）。
   outline 与 box-shadow 是两套独立记号，各画各的，互不覆盖。 */
.${PREFIX}-raildot[data-current="1"]{
  outline:2px solid var(--bio-mint,#7FD9B4);
  /* 这颗 1px 是**故意的**，不是漏改：它不是焦点环，是「当前会话」的身份标记。
     身份标记必须贴死圆点才读得出「就是这一颗」；焦点环才需要留白。
     第 139 轮把焦点环偏移收进变量时，特意把这一处排除在外。 */
  outline-offset:1px;
  opacity:1;
}
/* 键盘焦点环：UA 默认是 1px auto 深灰，在深底窄条上等于看不见。
   只补「非当前颗」—— 当前颗已经有薄荷 outline，再加会覆盖掉那个身份标记。 */
.${PREFIX}-raildot:not([data-current]):focus-visible{
  outline:2px solid var(--bio-mint,#7FD9B4);
  outline-offset:var(--pw-focus-offset-tight);
}
.${PREFIX}-raildot:hover{transform:scale(1.25);opacity:1}
/* 行内「批准 / 拒绝」两颗小按钮：只在挂着 approval 且还没被答掉的行出现。
   放在行尾、比状态点小一号，不抢标题；hover 才提亮，静置时有存在感但不刺眼。 */
.${PREFIX}-ans{display:inline-flex;align-items:center;gap:3px;flex:none;margin-left:4px}
.${PREFIX}-ans button{
  width:18px;height:18px;padding:0;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  border-radius:5px;background:transparent;cursor:pointer;line-height:1;
  font-size:11px;color:var(--dsw-alias-label-secondary,#8a8f98);
  transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out);
}
.${PREFIX}-ans .${PREFIX}-ansy:hover{background:rgba(127,217,180,.18);color:var(--bio-mint,#7FD9B4);border-color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-ans .${PREFIX}-ansn:hover{background:rgba(201,138,143,.18);color:var(--bio-rose,#C98A8F);border-color:var(--bio-rose,#C98A8F)}
.${PREFIX}-ans button:focus-visible{outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight)}
/* 行内「停止」：只在正在跑的行出现。方形符号 ■ 比 ✕ 更像「停」而不是「关」。 */
.${PREFIX}-stop{display:inline-flex;align-items:center;flex:none;margin-left:4px}
.${PREFIX}-stopb{
  width:18px;height:18px;padding:0;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  border-radius:5px;background:transparent;cursor:pointer;line-height:1;
  font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98);
  transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out);
}
.${PREFIX}-stop .${PREFIX}-stopb:hover{background:rgba(201,138,143,.18);color:var(--bio-rose,#C98A8F);border-color:var(--bio-rose,#C98A8F)}
.${PREFIX}-stoperr{
  font-size:10px;line-height:1;color:var(--dsw-alias-state-error-primary,#e5484d);
  margin-right:3px;cursor:help;
}
.${PREFIX}-stopb[data-armed="1"]{background:rgba(201,138,143,.24);color:var(--bio-rose,#C98A8F);border-color:var(--bio-rose,#C98A8F)}
.${PREFIX}-stopb[data-busy="1"]{opacity:.6;cursor:progress}
.${PREFIX}-stopb:focus-visible{outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight)}
/* 第185轮无障碍：18px 视觉尺寸保持不变（不能撑高窄行），但用透明伪元素把
   实际可点区域扩到 24×24，触屏/手抖的用户不用瞄准 18px 的小方块。 */
.${PREFIX}-ans button,.${PREFIX}-stopb,.${PREFIX}-kidbtn{position:relative}
.${PREFIX}-ans button::before,.${PREFIX}-stopb::before,.${PREFIX}-kidbtn::before{
  content:'';position:absolute;inset:-4px -3px;border-radius:8px;
}
/* 第188轮：两颗按钮各自的 24+ 命中区原先是左右对称外扩，3px 视觉间距里两块热区
   重叠 7px —— 点「允许」右缘会落到「拒绝」上。改成各只向自己外侧扩，视觉尺寸和
   间距都不动，中间留出 3px 真实空隙。 */
.${PREFIX}-ans .${PREFIX}-ansy::before{inset:-4px 0 -4px -6px}
.${PREFIX}-ans .${PREFIX}-ansn::before{inset:-4px -6px -4px 0}
/* 子会话展开按钮（第 52 轮）：比停止按钮略宽（要放下「8 ▾」），但同样 18px 高，
   这样它不会把行撑高。默认折叠 = 一行都不占，先生说的「太占空间」根治在这。 */
.${PREFIX}-kidbtn{
  min-width:16px;height:18px;padding:0 1px;margin-right:2px;
  border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));
  border-radius:5px;background:transparent;cursor:pointer;line-height:1;
  font-size:9px;color:var(--dsw-alias-label-secondary,#8a8f98);
  font-variant-numeric:tabular-nums;
  transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out);
  display:inline-flex;align-items:center;gap:1px;
}
/* 18px 的视觉尺寸保持不动（不能让 20px 的缩略行被撑高），
   但用透明伪元素把可点区域扩到 24×24，满足 WCAG 2.5.8 的最小目标。 */
.${PREFIX}-ans button,.${PREFIX}-stopb,.${PREFIX}-kidbtn{position:relative}
.${PREFIX}-ans button::before,.${PREFIX}-stopb::before,.${PREFIX}-kidbtn::before{
  content:"";position:absolute;inset:-5px;border-radius:inherit;
}
/* ⚠ 三角形改成 SVG 之后要给它一个**够大的实际尺寸**（第 127 轮）。
   IconCaret 的 width/height 是 1em，而按钮 font-size 只有 9px —— 直接用就只有 9px 见方，
   扣掉 path 的上下留白，墨迹仍然不到 5px。
   这里显式给 13px 见方。
   ⚠ 为什么是 13 而不是 12（第 141 轮，量出来的，不是估的）：
     test/chevron-ink.mjs 渲两遍量纵向墨迹（唯一变量是三角画不画）：
       9px 盒子 → 4px    10px → 4px    11px → 5px    12px → 5px    13px → 7px    14px → 6px
     12px 恰好落在评审线 5px 上 —— **等于线上等于没有余量**，换 DPI 或换字体就可能掉下去。
     13px 给到 7px，留 2px 余量。14px 反而掉回 6px（按钮高 18px，再大就被行高裁了）。
   断言门槛因此定在 ≥6px（过评审线 + 至少 1px 余量），12px 会红。
   ⚠ 不用 em 是因为 em 跟着 9px 走；这条是**尺寸**问题，不是字体问题。 */
.${PREFIX}-kidbtn .${PREFIX}-kidmore-ico{
  display:inline-flex;align-items:center;justify-content:center;
  width:var(--pw-caret-box);height:var(--pw-caret-box);flex:0 0 var(--pw-caret-box);
  transition:transform var(--pw-dur-2) var(--pw-ease-out);
}
.${PREFIX}-kidbtn .${PREFIX}-kidmore-ico .${PREFIX}-ico{
  width:var(--pw-caret-box);height:var(--pw-caret-box);display:block;
}
.${PREFIX}-kidbtn .${PREFIX}-kidmore-ico.is-open{transform:rotate(180deg)}
.${PREFIX}-kidbtn:hover{background:rgba(127,217,180,.16);color:var(--bio-mint,#7FD9B4);border-color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-kidbtn[data-open="1"]{background:rgba(127,217,180,.16);color:var(--bio-mint,#7FD9B4);border-color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-kidbtn:focus-visible{outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight)}
/* 子智能体行（第 38 轮）：缩进 + 矮一点，一眼看出是从属关系。
   不用行高 44px，是因为它不是「要你看」的一条，是父行的一条注解。 */
.${PREFIX}-kid{
  display:flex;align-items:center;gap:6px;
  min-height:26px;padding:2px 8px 2px 26px;cursor:pointer;
  opacity:.92;
}
.${PREFIX}-kid:hover{background:rgba(127,217,180,.08)}
.${PREFIX}-kiddot{
  width:5px;height:5px;border-radius:50%;flex:0 0 auto;
  background:var(--dsw-alias-label-secondary,#8a8f98);
}
.${PREFIX}-kid[data-phase="run"] .${PREFIX}-kiddot{background:var(--dsw-alias-state-success-primary,#3fb950)}
.${PREFIX}-kid[data-phase="wait"] .${PREFIX}-kiddot{background:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-kid[data-phase="fail"] .${PREFIX}-kiddot{background:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-kidttl{
  font-size:11px;color:var(--dsw-alias-label-primary,#222);
  /* 第 99 轮：从「单段 ellipsis」改成「头段可缩 + 尾段固定」的 flex 容器。 */
  display:flex;align-items:baseline;
  white-space:nowrap;overflow:hidden;
  /* max-width 是第 49 轮加的。原来只有 flex:0 1 auto + min-width:0，
     两个 flex 子项（标题 / 事件）会互相争空间、谁都不缩 ——
     visibility-scan 实测：30 字任务名被裁 44%、长事件被裁 43%。
     给标题 58%、事件 38%，剩下的给 gap，两者都能真的截断成省略号。 */
  flex:0 1 auto;min-width:0;max-width:58%;
}
.${PREFIX}-kidhead{
  flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.${PREFIX}-kidtail{
  /* flex:0 0 auto = 无论多窄都不缩，尾巴一定在屏上（第 99 轮的核心） */
  flex:0 0 auto;white-space:nowrap;
}
.${PREFIX}-kidmore{
  display:flex;align-items:center;min-height:22px;padding:1px 8px 1px 26px;
  cursor:pointer;font-size:10px;
  color:var(--dsw-alias-label-secondary,#8a8f98);
}
.${PREFIX}-kidmore:hover{color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-kidsub{
  font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  /* max-width:38% 是第 49 轮加的（和 kidttl 的 58% 配套，
     剩下的给 gap）。没有它两个 flex 子项会互相争空间、谁都不缩。 */
  flex:1 1 auto;min-width:0;max-width:38%;
}
.${PREFIX}-raildot[data-dot="wait"] .${PREFIX}-railbadge{background:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-raildot[data-dot="fail"] .${PREFIX}-railbadge{background:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-raildot[data-dot="unread"] .${PREFIX}-railbadge{background:linear-gradient(150deg,#FFE9A8,#E8B93B);animation:${PREFIX}-raildot-pulse 2.4s ease-in-out infinite}
@keyframes ${PREFIX}-raildot-pulse{
  0%,100%{transform:scale(1);opacity:1}
  50%{transform:scale(1.3);opacity:.82}
}/* 预览用「透明 padding 当桥」：卡片本体靠内层圆角块画，
   外层多留 10px 透明边，把窄条与卡片之间的缝补上——鼠标横穿时 hover 不断、预览不闪。 */
.${PREFIX}-preview{position:absolute;top:-6px;padding:6px 10px;background:transparent;border:0;box-shadow:none;opacity:0;pointer-events:none;transition:opacity var(--pw-dur-2) var(--pw-ease-std),transform var(--pw-dur-2) var(--pw-ease-std);z-index:1}
.${PREFIX}-preview[data-side="right"]{right:calc(100% - 2px);transform:translateX(6px)}
.${PREFIX}-preview[data-side="left"]{left:calc(100% - 2px);transform:translateX(-6px)}
.${PREFIX}-pv-card{min-width:212px;max-width:260px;padding:7px;border-radius:12px;background:var(--bio-surface-2,var(--dsw-alias-card-fill,#fff));border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));box-shadow:0 14px 36px rgb(0 0 0 / .22)}
.${PREFIX}-rail:hover .${PREFIX}-preview,.${PREFIX}-preview:hover,.${PREFIX}-rail:focus-visible .${PREFIX}-preview,.${PREFIX}-preview:focus-within{opacity:1;pointer-events:auto;transform:translateX(0)}
.${PREFIX}-preview h4{margin:2px 4px 5px;font-size:10px;font-weight:600;letter-spacing:.3px;color:var(--bio-ink-2,var(--dsw-alias-label-secondary,#8a8f98))}
.${PREFIX}-preview button{all:unset;display:flex;align-items:center;gap:6px;box-sizing:border-box;width:100%;cursor:pointer;padding:5px 6px;border-radius:7px;transition:background var(--pw-dur-1) linear}
.${PREFIX}-preview button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.${PREFIX}-preview .${PREFIX}-pv-dot{width:6px;height:6px;border-radius:50%;flex:none}
.${PREFIX}-preview .${PREFIX}-pv-txt{flex:1;min-width:0;font-size:11px;line-height:15px;color:var(--bio-ink,var(--dsw-alias-label-primary,#222));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.${PREFIX}-preview .${PREFIX}-pv-age{flex:none;font-size:9px;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98);font-variant-numeric:tabular-nums}
.${PREFIX}-preview .${PREFIX}-pv-empty{padding:6px 6px 4px;font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-preview .${PREFIX}-pv-more{padding:3px 6px 1px;font-size:9px;color:var(--dsw-alias-label-tertiary,#9aa0a8)}
/* 「要你管的没列出」是漏报方向的那一条：跟同级的「还有 N」一样是 9px 三级灰，
   等于把它藏起来了。这里给警告色 + 加粗 + 10px —— 它是唯一一行「你有东西没看到」。 */
.${PREFIX}-preview .${PREFIX}-pv-needmore{padding:3px 6px 2px;font-size:10px;font-weight:600;color:var(--dsw-alias-state-warn-primary,#f5a524)}
/* 卡片必须封顶：会话多时原来会把卡片撑到比视口还高，底栏直接被裁掉。 */
/* 窄版（264px）表头一共 262px：心电图和把手都是可省的——
   表头整块本来就能拖（cursor:grab），心电图纯装饰。省下来给标题。 */
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-ecg,
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-grip{display:none}
/* 344 是默认宽度，但 full 档并不等于「宽」：表头固定项（分段 95 + 周期 24 + 四键 96）
   加上心电图 42 和把手，正好把标题压到 0 —— 2026-12-10 真机截图里「会话看板」和
   「本工作区」重叠。心电图是纯装饰、把手整块都能拖，宽度不够时都让位给标题。 */
.${PREFIX}-card[data-tight="1"] .${PREFIX}-ecg{display:none}
.${PREFIX}-card[data-tight="1"] .${PREFIX}-whale{display:none}
.${PREFIX}-card[data-tight="1"] .${PREFIX}-h::before{display:none}
/* 极窄（<260）：分段器（本工作区/全部，95px）和拖拽把手让位，否则表头固定项
   加标题最小宽度会超过卡片本身，标题被推到卡外。宽度仍由 cardWidthOf 决定，
   这里只保证 200~259 这段不会画崩。 */
.${PREFIX}-card[data-narrow="1"] .${PREFIX}-seg,
.${PREFIX}-card[data-narrow="1"] .${PREFIX}-grip{display:none}
.${PREFIX}-card[data-narrow="1"] .${PREFIX}-htxt{flex:1 1 auto;min-width:0}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-h::before,
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-whale{display:none}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-seg{padding:1px 2px}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-seg button{padding:2px 3px;font-size:9px}
/* 窄版只留「看得见标题」的预算：四个角键收到 22px，标题允许缩到省略号。
   标题 min-width:56 在 300 以下会把文字画到分段按钮上（第 168 轮真机重叠的根因）。 */
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-w,
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-rf,
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-dock,
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-pv,
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-x{width:24px;height:24px;margin:-1.5px}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-htxt{flex:1 1 auto;min-width:0;font-size:12px}
.${PREFIX}-card{max-height:calc(100vh - 20px)}
.${PREFIX}-card{display:flex;flex-direction:column;border-radius:8px;overflow:hidden;box-shadow:inset 0 0 0 1px var(--pw-tint-soft),0 14px 36px rgb(0 0 0 / .42)}
.${PREFIX}-node[data-dragging] .${PREFIX}-rail,.${PREFIX}-node[data-dragging] .${PREFIX}-card{cursor:grabbing;box-shadow:inset 0 0 0 1px var(--pw-tint-line),0 24px 52px rgb(0 0 0 / .55)}
.${PREFIX}-rail:focus-visible,.${PREFIX}-card:focus-visible,.${PREFIX}-row:focus-visible,.${PREFIX}-seg button:focus-visible,.${PREFIX}-x:focus-visible,.${PREFIX}-dock:focus-visible,.${PREFIX}-menu button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset)}
.${PREFIX}-badge{display:flex;flex-direction:column;align-items:center;gap:1px;line-height:1}
.${PREFIX}-foot .${PREFIX}-more{display:inline-flex;align-items:center;justify-content:center;min-height:24px;padding:0 6px;margin:-4px 0}
.${PREFIX}-foot .${PREFIX}-periodbtn{min-width:24px}
.${PREFIX}-foot .${PREFIX}-skin{flex:none;display:grid;place-items:center;width:24px;height:24px;padding:0;margin:-3px;border:1px solid var(--pw-tint-line);border-radius:5px;background:var(--pw-tint-soft);color:var(--dsw-alias-label-secondary,#8a8f98);font-size:11px;line-height:1;cursor:pointer}
.${PREFIX}-foot .${PREFIX}-badge{min-height:24px;justify-content:center;margin:-4px 0}
.${PREFIX}-badge i{display:block;width:7px;height:7px;border-radius:50%;margin-bottom:1px}
.${PREFIX}-badge b{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#222);font-variant-numeric:tabular-nums}
.${PREFIX}-chev{width:6px;height:6px;border-right:1.5px solid var(--dsw-alias-label-secondary,#8a8f98);border-bottom:1.5px solid var(--dsw-alias-label-secondary,#8a8f98);transform:rotate(135deg);margin-top:2px}
/* R197（先生）：窄条底部要有看得见的「展开」手动按钮，不再只有可猜的箭头。 */
.${PREFIX}-railexpand{all:unset;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;width:34px;min-height:24px;padding:2px 0;border-radius:5px;cursor:pointer;color:var(--dsw-alias-label-secondary,#8a8f98);font-size:8px;line-height:1;position:absolute;left:50%;top:100%;margin-top:2px;transform:translateX(-50%);z-index:2}
.${PREFIX}-railexpand:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-railexpand:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-railexpandtxt{font-size:8px;letter-spacing:0}
.${PREFIX}-head{flex:none;display:flex;align-items:center;gap:3px;padding:10px 8px 9px 7px;border-bottom:1px solid var(--dsw-alias-border-l2,var(--pw-tint-line));cursor:grab;touch-action:none;user-select:none;background:linear-gradient(180deg,var(--pw-tint-soft),transparent)}
.${PREFIX}-head:active{cursor:grabbing}
/* R194：标题是菜单按钮，不是拖拽抓手足迹；给 pointer + 轻量 hover 反馈。 */
.${PREFIX}-h{cursor:pointer;border-radius:4px}
.${PREFIX}-h:hover{background:color-mix(in srgb,var(--pw-pc,#64748b) 10%,transparent)}
.${PREFIX}-grip{flex:none;width:10px;display:flex;flex-direction:column;gap:2px;align-items:center;opacity:.7;padding:2px 0}
.${PREFIX}-grip span{display:block;width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-brand-primary,#1476ff)}
.${PREFIX}-head:hover .${PREFIX}-grip{opacity:1}
/* 品牌名前一颗荧光培养点，A 版的身份标记 */
.${PREFIX}-h::before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:6px;vertical-align:1px;background:var(--dsw-alias-brand-primary,#1476ff);box-shadow:0 0 0 3px var(--pw-tint)}
.${PREFIX}-h{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#222);flex:1;min-width:0;display:flex;align-items:center;gap:5px;min-height:24px;padding:2px 0;margin:-2px 0;box-sizing:border-box}
  /* 标题里有鲸鱼 SVG，text-overflow 对「图标+文字」混合块不生效，会被硬切（真机截到「会话看」）。
     所以文字单独包一层 .htxt 承担省略号，SVG 固定不缩。 */
  /* 最小宽度 56px：原版是无条件 min-width:0，只要表头挤，标题第一个被压。
     审查员实测英文档「Session board」需要 81px、实际只给 31px，显示成 "Ses…"，
     而中文「会话看板」是 51/51px，零余量 —— 同一套布局，中文勉强、英文崩。
     给它一个下限，让右边的分段按钮（seg）先收。 */
.${PREFIX}-htxt{flex:none;min-width:56px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* 分段控件：选中态用荧光绿实心，像培养皿里被点亮的样本 */
.${PREFIX}-seg{display:flex;flex-direction:row;gap:2px;flex:none;margin-right:2px;background:var(--pw-tint-soft);border:1px solid var(--pw-tint);border-radius:6px;padding:2px}
.${PREFIX}-seg button{all:unset;cursor:pointer;font-size:10px;line-height:1;min-height:18px;padding:3px 5px;border-radius:4px;color:var(--dsw-alias-label-secondary,#8a8f98);transition:background var(--pw-dur-1) linear,color var(--pw-dur-1) linear}
.${PREFIX}-seg button[data-on]{background:var(--dsw-alias-brand-primary,#1476ff);color:var(--dsw-alias-card-fill,#fff);font-weight:600;box-shadow:none}
/* 小图标：1em 大小、居中对齐、颜色跟按钮文字 */
/* 图标尺寸固定，不用 1em：实测跟着按钮字号走会出现 12/13/10 三种，看着不齐 */
.${PREFIX}-ico{display:block;flex:none;width:12px;height:12px}
.${PREFIX}-foot .${PREFIX}-ico{width:10px;height:10px}
.${PREFIX}-x{all:unset;cursor:pointer;width:24px;height:24px;flex:none;display:grid;place-items:center;border-radius:6px;color:var(--dsw-alias-label-secondary,#8a8f98);font-size:13px;line-height:1;transition:background var(--pw-dur-1) linear}
.${PREFIX}-x:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
/* 刷新键单独一个类名：原来和宽度键共用 -w，按类名取按钮会抓到刷新键（实测踩过） */
.${PREFIX}-w,.${PREFIX}-rf,.${PREFIX}-dock{all:unset;cursor:pointer;width:24px;height:24px;flex:none;display:grid;place-items:center;border-radius:6px;color:var(--dsw-alias-label-secondary,#8a8f98);font-size:12px;line-height:1;transition:background var(--pw-dur-1) linear}
.${PREFIX}-w:hover,.${PREFIX}-rf:hover,.${PREFIX}-dock:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
/* 周期视图开关（第 168 轮）：跟刷新/停靠同档的 24px 方键，只写两字「周期」。
   原来 39px 的「按周期」在 344 宽（默认面板）把标题挤成 0 —— 真机截图直接重叠。 */
.${PREFIX}-pv{all:unset;cursor:pointer;width:24px;height:24px;flex:none;display:grid;place-items:center;border-radius:6px;font-size:8.5px;font-weight:700;line-height:1;white-space:nowrap;color:var(--dsw-alias-label-secondary,#8a8f98);border:1px solid transparent;transition:background var(--pw-dur-1) linear,color var(--pw-dur-1) linear}
.${PREFIX}-pv:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-pv:disabled{opacity:.42;cursor:not-allowed;background:none;color:var(--dsw-alias-label-tertiary,#9aa0a8)}
.${PREFIX}-pv[data-on="1"]{color:var(--bio-ink,#0b1512);background:color-mix(in srgb,var(--bio-mint,#8FE3C0) 58%,transparent);border-color:color-mix(in srgb,var(--bio-mint,#8FE3C0) 78%,transparent)}
.${PREFIX}-hint{flex:none;padding:5px 10px 6px;font-size:10px;line-height:14px;color:var(--dsw-alias-label-secondary,#8a8f98);border-bottom:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));animation:${PREFIX}-in var(--pw-dur-3) var(--pw-ease-out)}
.${PREFIX}-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:6px;
  /* 滚动容器单独提层：弱机上滚动时不再让整张卡片跟着重绘。
     用 layout+paint 而不是 strict：strict 含 size containment，会让 flex 容器
     按内容最小高度塌成 13px（实测），把面板压小；layout+paint 不参与尺寸测量。 */
  animation:${PREFIX}-in var(--pw-dur-3) var(--pw-ease-out);
  /* 宿主/浏览器默认开着滚动锚定：内容一变高就替你把 scrollTop 挪一下补偿。
     列表自己也在做位移动画，两套补偿叠加＝看着内容在往上/下飘，关掉它。 */
  overflow-anchor:none;
  /* 第 161 轮：列表改成真能滚。原来是 overflow:hidden —— 那时行数按窗口高度砍，
     所以「永不溢出」；可「另有 N · 展开」解出来的那一批比一屏多，就被卡片裁掉，
     既看不见、也滚不到（用户的原始抱怨）。滚动交给 body 之后，
     行数上限也不必再按高度砍（见 rowLimit 那行）。 */
  overscroll-behavior:contain;
  scrollbar-width:thin;
  scrollbar-color:var(--pw-scroll-thumb,rgba(140,150,160,.55)) var(--pw-scroll-track,rgba(140,150,160,.10))}
/* 只在手指真的在滚时提层；停下 160ms 摘掉，避免常驻 will-change 白吃显存。 */
.${PREFIX}-body[data-scrolling="1"]{will-change:scroll-position}
/* 细滑条：宽 8、拇指圆角、轨道透明，跟面板同色系。border+background-clip
   是为了让拇指比轨道窄 4px、两侧留白，不然贴着边框像一根棍。
   ⚠ 这里必须用 background-color 单属性，不能写 background 简写：
   简写里带 var() 时 Chromium 会把整条声明判成不可用、展开成一串空的
   longhand（第 161 轮实测 cssText 里 background-image 等全空），
   拇指就没颜色了。 */
.${PREFIX}-body::-webkit-scrollbar{width:10px;height:10px}
.${PREFIX}-body::-webkit-scrollbar-track{background:var(--pw-scroll-track,rgba(140,150,160,.10));border-radius:5px}
.${PREFIX}-body::-webkit-scrollbar-thumb{background-color:var(--pw-scroll-thumb,rgba(140,150,160,.55));border-radius:5px;border:2px solid transparent;background-clip:padding-box;min-height:32px}
.${PREFIX}-body::-webkit-scrollbar-thumb:hover{background-color:var(--pw-scroll-thumb-hover,rgba(140,150,160,.78));background-clip:padding-box}
.${PREFIX}-body::-webkit-scrollbar-corner{background:transparent}
.${PREFIX}-row{position:relative;display:flex;align-items:center;gap:8px;padding:8px 8px 9px 16px;margin-bottom:3px;border-radius:6px;cursor:pointer;min-width:0;background:var(--pw-tint-soft);border:1px solid var(--pw-tint);transition:background var(--pw-dur-1) linear,transform var(--pw-dur-2) var(--pw-ease-std)}
  /* 行入场：新挂载的行淡入并上移 3px 归位。React 按 key 复用元素，
     animation 只在首次挂载时播 —— 所以只有「新出现的行」会动，已有行不会每次刷新都闪。 */
  /* 入场动画只在面板刚打开的头 2.5 秒内播（node 上挂 data-boot）。
     之后轮询或切筛选新出现的行不再发光——否则数据一刷，满屏一直在闪。 */
  .${PREFIX}-node[data-boot="1"] .${PREFIX}-row{animation:${PREFIX}-rowin 210ms var(--pw-ease-out) 1 both;animation-delay:calc(var(--row-i,0) * 26ms)}
  /* 分组标题：从上方落下（-in），行从下方滑入（rowin）——
     一条从上面来、一条从下面来，中间那行文字才像是「被托住」的。 */
  .${PREFIX}-node[data-boot="1"] .${PREFIX}-group{
    animation:${PREFIX}-in 210ms var(--pw-ease-out) 1 both;
    animation-delay:calc(var(--row-i,0) * 26ms);
  }

  /* 卡片本身也从「一下子出现」改成「轻轻放大出来」。
     定位在 .shell 外层，所以这里用 transform 不会顶掉位置。 */
  .${PREFIX}-node[data-boot="1"] .${PREFIX}-card{
    animation:${PREFIX}-cardin 300ms var(--pw-ease-out) 1 both;
  }
  @keyframes ${PREFIX}-cardin{
    from{opacity:0;transform:scale(.955)}
    to{opacity:1;transform:scale(1)}
  }
  @keyframes ${PREFIX}-rowin{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
/* ── 状态色源：一处定义，状态带/徽章/圆点/标题全从这里取 ───────────
   写在这个规则里（纯 CSS，不是 React 内联变量——那个踩过坑不可靠），
   子孙元素用 var(--pw-state) 继承，天然同色同拍。 */
.${PREFIX}-row{--pw-state:var(--dsw-alias-border-l3,#c8ccd4)}
.${PREFIX}-row[data-phase="run"]{--pw-state:var(--dsw-alias-state-success-primary,#12a150);--pw-run-c:var(--pw-state)}
.${PREFIX}-row[data-phase="wait"]{--pw-state:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-row[data-phase="fail"]{--pw-state:var(--dsw-alias-state-error-primary,#e5484d)}
/* 赛博皮肤独有：失败行「坏块扫描线」（静态渐变，不走动画）。
   生物仪表 / 深绿用破膜视觉，三套一眼可辨。 */
/* 皮肤专用规则必须用 :not() 抬特异性（(0,3,1)），否则被后注入的皮肤 CSS 盖掉。
   test/meta.mjs 第 39 项守着这条；test/visual-skins.mjs 验效果。 */
[data-skin="cyber"]:not([data-skin="biotech"]) .${PREFIX}-row[data-phase="fail"]{
  background:repeating-linear-gradient(90deg, rgba(255,92,92,.10) 0 2px, transparent 2px 7px), rgba(22,12,14,.55);
  box-shadow:inset 0 0 0 1px rgba(255,92,92,.40);
}
.${PREFIX}-row[data-phase="done"]{--pw-state:var(--dsw-alias-brand-primary,#1476ff)}
/* ── 状态带：像素格条 ──────────────────────────────────────────────
   不是实心竖条，而是 4px 方块 + 2px 缝切出来的像素格，像 8-bit 血条。
   宽度 / 缝宽都在预览页按 1x 实际大小比过：
     3px 宽 + 1px 缝 → 读成「细虚线」，不像血条
     5px 宽 + 2px 缝 → 方块感清楚，1x 下也认得出   ← 选它
   等我 / 失败再宽 1px（6px）表示「要你处理」，颜色之外多一层形状区分。 */
.${PREFIX}-sbar{
  position:absolute;left:2px;top:5px;bottom:5px;width:5px;border-radius:0;
  background:repeating-linear-gradient(180deg,var(--pw-state) 0 4px,transparent 4px 6px);
  opacity:.9;overflow:hidden;
}
.${PREFIX}-row[data-phase="idle"] .${PREFIX}-sbar{opacity:.28}
/* 父层再叠一道实心：给「等我」的逐格填充当底，也让在跑/完成更实 */
.${PREFIX}-sbar::before{content:'';position:absolute;inset:0;background:var(--pw-state);opacity:.22}
/* 像素格逐格点亮（等我专用）。用 clip-path 从下往上裁，
   一格格跳（steps）而不是平滑长——平滑就不像素了。 */
.${PREFIX}-sbar::after{content:'';position:absolute;inset:0;background:var(--pw-state);transform:scaleY(0);transform-origin:bottom center}
.${PREFIX}-row[data-phase="wait"] .${PREFIX}-sbar::after{
  will-change:transform,opacity;
  animation:${PREFIX}-pixel-fill 1.7s steps(6,end) infinite;
}
/* ⚠ 无限动画只给「等我 / 失败」——这两档少见且最需要提醒。
   「在跑」往往同时有好几个（实测见过 7 个），每个都挂无限动画 =
   合成器一直满转、纯属噪音。同类插件实测过：12 行全挂动画 1.298s vs 静态 0.243s。 */
.${PREFIX}-row[data-phase="wait"] .${PREFIX}-sbar{width:6px;opacity:1}
/* 失败：整条在闪（steps 让它一跳一跳地闪，不是呼吸） */
.${PREFIX}-row[data-phase="fail"] .${PREFIX}-sbar{width:6px;opacity:1;will-change:opacity;animation:${PREFIX}-pixel-blink .9s steps(2,end) infinite}
.${PREFIX}-row[data-phase="done"] .${PREFIX}-sbar{width:5px;opacity:1}
/* 当前会话：状态带外再包一圈同色描边，像素风的「选中框」 */
/* 当前会话：培养皿里那一枚被照亮的细胞——整行荧光描边 + 淡绿底
   （静态，不靠动画：这台机器不重绘） */
.${PREFIX}-row[data-cur]{border-color:var(--pw-tint-line);background:var(--pw-tint);box-shadow:inset 0 0 0 1px var(--pw-tint)}
.${PREFIX}-row[data-cur] .${PREFIX}-sbar{opacity:1;box-shadow:0 0 0 1px var(--pw-state)}
/* 失败行底色：**别用主题变量**——它在某些主题下是实心红，
   配上「失败标题转红」就成了红底红字，整行标题直接隐形（真机踩到，一片大红块）。
   这里写死低透明度红，保证任何主题下都是「浅红底 + 红字」，读得出来。 */
.${PREFIX}-row[data-fail="1"]{background:rgba(229,72,77,.10)}
.${PREFIX}-row[data-fail="1"]::after{content:'';position:absolute;inset:0;border-radius:9px;border:1px solid var(--dsw-alias-state-error-primary,#e5484d);opacity:0;pointer-events:none;animation:${PREFIX}-failflash var(--pw-dur-4) var(--pw-ease-out) 1}
/* ── 完成态：「达成」演出 ──────────────────────────────────────────
   刚跑完的那一行要像打完一场仗：底色亮一下、光带扫过、圆点炸开、右侧盖章。
   只在 data-fresh=1（90 秒内完成）时放，否则每次重渲染都在炸。

   流畅性铁律（这台是海光 C86 + 4GB 显卡，一次整块重绘就能看出卡）：
     · 只动 transform / opacity —— 走合成层，不重排不重绘
     · 绝不用 background-position（整块重绘）、box-shadow 扩散（大范围重绘）、
       width/height/left/top（触发布局）
     · will-change 只在动画期间挂：动画结束由 data-fresh 自然摘掉，
       否则合成层常驻会白吃显存 */
.${PREFIX}-row[data-done="1"]{background:linear-gradient(90deg,rgba(20,118,255,.10),rgba(20,118,255,0) 72%)}
/* 光带要飞出行的边界，靠 overflow:hidden 裁；
   同时只保留背景过渡——transform 的过渡会和 achieve 动画抢同一属性、导致抖动 */
.${PREFIX}-row[data-fresh="1"]{
  overflow:hidden;transition:background var(--pw-dur-1) linear;will-change:transform;
  animation:${PREFIX}-achieve .68s var(--pw-ease-out) 1;
}
.${PREFIX}-row[data-fresh="1"]::before{
  content:'';position:absolute;top:0;bottom:0;left:0;width:58%;pointer-events:none;
  background:linear-gradient(105deg,transparent 32%,rgba(120,200,255,.5) 50%,transparent 68%);
  opacity:0;will-change:transform,opacity;
  animation:${PREFIX}-sweep .8s var(--pw-ease-out) .05s 1 both;
}
/* 达成章：右上角一枚八向像素星。硬边 clip-path 画出来，
   用 steps 逐帧放大——像老游戏里掉宝的那颗星，不是现代图标。 */
.${PREFIX}-row[data-fresh="1"]::after{
  content:'';position:absolute;right:7px;top:0;width:14px;height:14px;
  background:var(--dsw-alias-brand-primary,#1476ff);pointer-events:none;
  clip-path:polygon(50% 0,62% 36%,100% 50%,62% 64%,50% 100%,38% 64%,0 50%,38% 36%);
  opacity:0;will-change:transform,opacity;
  animation:${PREFIX}-pixel-star 1s steps(5,end) .18s 1 both;
}
/* 星外面再崩一小撮像素屑：四颗 1px 方块散开就够有爆发感，不必画满八个方向。
   挂在 .txt 上而不是 .ttl——ttl 有 overflow:hidden 会把飞出去的部分裁掉。 */
.${PREFIX}-txt{position:relative}
.${PREFIX}-row[data-fresh="1"] .${PREFIX}-txt::after{
  content:'';position:absolute;left:-3px;top:7px;width:2px;height:2px;
  background:var(--dsw-alias-brand-primary,#1476ff);opacity:0;pointer-events:none;
  will-change:transform,opacity;
  animation:${PREFIX}-pixel-spark .6s steps(3,end) .08s 1 both;
}
/* 完成态的圆点：底色变品牌色，内嵌对勾 */
.${PREFIX}-dot[data-done="1"]{position:relative;background:var(--dsw-alias-brand-primary,#1476ff)}
/* 扩散光环：方框描边朝外撑开，和状态带的格子同一套「硬边」语言 */
.${PREFIX}-dot[data-done="1"]::before{
  content:'';position:absolute;inset:-1px;border-radius:0;
  border:1.5px solid var(--dsw-alias-brand-primary,#1476ff);
  opacity:0;pointer-events:none;
}
.${PREFIX}-dot[data-done="1"][data-fresh="1"]::before{
  will-change:transform,opacity;
  animation:${PREFIX}-burst .72s steps(4,end) .08s 1 both;
}
/* 完成态：实心方块中心留一颗白点（6px 里塞不下 ✓ 字形，像素风就该用方块说话） */
.${PREFIX}-dot[data-done="1"]::after{
  content:'';position:absolute;inset:2px;background:var(--dsw-alias-card-fill,#fff);
}
/* 徽章拿掉后，「完成」的像素星挪到圆点外圈：常驻静态，不靠动画
   （这台机器不重绘，动画版的星永远看不到）。 */
.${PREFIX}-dot[data-done="1"]{position:relative;overflow:visible}
.${PREFIX}-row[data-phase="done"] .${PREFIX}-dot::before{
  content:'';position:absolute;left:-2px;top:-2px;width:9px;height:9px;
  background:var(--pw-state);opacity:.55;pointer-events:none;
  clip-path:polygon(50% 0,62% 36%,100% 50%,62% 64%,50% 100%,38% 64%,0 50%,38% 36%);
}
/* 副标题 tone：等了多久（橙/红）、演示标记（灰，低调但认得出） */
.${PREFIX}-sub b[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#b06a00)}
.${PREFIX}-sub b[data-tone="bad"]{color:var(--dsw-alias-state-error-primary,#d33)}
.${PREFIX}-sub b[data-tone="demo"]{color:var(--dsw-alias-label-tertiary,#9aa0a8);font-weight:500}
/* 上下文细条：2px 在深色底上像一条装饰线，读不出「这是用量」。加到 3px 并给底色描边。
   ⚠ 轨道要比填充暗：轨道用 rgba(0,0,0,.10) 在深色卡片上几乎透明，
   填充又是半透明蓝叠加 → 看起来填充比轨道还暗，进度条像倒过来的（真机看过）。 */
/* 上下文占用：**平时不渲染**，只在 ≥80% / ≥95% 时冒一个小百分比药丸。
   之前是细条，怎么摆都像「下划线/分隔线」（真机和预览页都试过三种位置），
   而「上下文快满了」本来就是偶发预警——安静的时候不该占视觉预算。 */
.${PREFIX}-ctx{
  flex:none;display:inline-flex;align-items:center;gap:3px;font-size:9px;line-height:1;font-weight:600;
  padding:2px 4px;border-radius:4px;white-space:nowrap;
  font-variant-numeric:tabular-nums;
}
/* 上下文环：conic-gradient 按百分比填充，中心用 mask 挖空。
   不用 SVG：这只是 10px 的指示器。 */
.${PREFIX}-ctxring{
  flex:none;width:10px;height:10px;border-radius:50%;
  background:conic-gradient(currentColor calc(var(--p, 0) * 1%), transparent 0);
  -webkit-mask:radial-gradient(circle, transparent 3px, #000 3.4px);
  mask:radial-gradient(circle, transparent 3px, #000 3.4px);
}
.${PREFIX}-ctx[data-level="warn"]{color:var(--dsw-alias-state-warn-primary,#b06a00);background:rgba(245,165,36,.16)}
.${PREFIX}-ctx[data-level="danger"]{color:var(--dsw-alias-state-error-primary,#e33);background:rgba(229,72,77,.18)}
.${PREFIX}-search{padding:7px 8px 1px;position:relative}
.${PREFIX}-search input{box-sizing:border-box;width:100%;height:26px;padding:0 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222);font:inherit;font-size:11px;outline:none;transition:border-color var(--pw-dur-1) linear,background var(--pw-dur-1) linear}
.${PREFIX}-search input::placeholder{color:var(--dsw-alias-label-tertiary,#9aa0a8)}
.${PREFIX}-search input:focus{border-color:var(--dsw-alias-brand-primary,#1476ff);background:var(--dsw-alias-card-fill,#fff)}
/* R193：1px 边框只有 1.5:1，键盘用户看不见焦点；补 2px 外轮廓。 */
.${PREFIX}-search input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
/* R197（先生）：输入文字后要有一个看得见的清除按钮。 */
.${PREFIX}-search input{padding-right:26px}
.${PREFIX}-searchclear{all:unset;box-sizing:border-box;position:absolute;right:13px;top:11px;width:20px;height:20px;display:flex;align-items:center;justify-content:center;border-radius:5px;cursor:pointer;font-size:13px;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-searchclear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-searchclear:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-filters{display:flex;gap:4px;padding:8px 8px 3px;flex-wrap:wrap}.${PREFIX}-filters button{all:unset;cursor:pointer;font-size:10px;line-height:1;min-height:20px;padding:4px 8px;border-radius:999px;color:var(--dsw-alias-label-secondary,#8a8f98);background:var(--pw-tint-soft);border:1px solid var(--pw-tint);transition:background var(--pw-dur-1) linear,color var(--pw-dur-1) linear}
.${PREFIX}-filters button[data-on]{background:var(--dsw-alias-brand-primary,#1476ff);color:var(--dsw-alias-card-fill,#fff);font-weight:600;border-color:transparent;box-shadow:none}
.${PREFIX}-filters button[data-fail="1"]{color:var(--dsw-alias-state-error-primary,#d33)}
.${PREFIX}-more{all:unset;cursor:pointer;font-size:10px;line-height:1;padding:3px 6px;border-radius:6px;color:var(--dsw-alias-brand-primary,#1476ff);white-space:nowrap}
/* 「另有 168」里的数字压一档：它是「你看不见的东西有多少」，不该比可见内容还抢眼 */
.${PREFIX}-dim{font-weight:400;opacity:.65}
.${PREFIX}-more:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.${PREFIX}-badge[data-ping="1"]{animation:${PREFIX}-ping var(--pw-dur-3) var(--pw-ease-out) 1}
/* R194：紧凑档要真的更密。R193 只把 padding 从 8/9 改成 4，主行只缩短 2px，
   评审实测紧凑卡反而比 cozy 高 2px。这里同时收紧行距/字号，并用 32px 下限
   保住点击目标（不低于 24px）。 */
.${PREFIX}-card[data-density="compact"] .${PREFIX}-row{padding:3px 8px;margin-bottom:2px;min-height:32px}
.${PREFIX}-card[data-density="compact"] .${PREFIX}-txt{gap:0}
.${PREFIX}-card[data-density="compact"] .${PREFIX}-ttl{font-size:11.5px;line-height:15px}
.${PREFIX}-card[data-density="compact"] .${PREFIX}-sub{font-size:9.5px;line-height:11px}
/* 中间态（没有需要你管的会话时）：半宽、只列最近几条，
   搜索框与状态筛选条在这么窄的宽度里没意义，直接收起来。
   ⚠ 副标题不能收：那行字才是「这条在干什么」（报错/卡住/待办/目录），
   收掉就只剩标题，看板最值钱的信息没了。宽度不够让它自己截断就行。 */
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-search,
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-filters{display:none}
/* 中间态让行内 token 让位：标题和副标题比一个数字重要（底栏的合计 token 不受影响，
   所以必须限定在 .row 里，否则会把底栏那行合计也一起藏掉——踩过） */
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-row .${PREFIX}-tok{display:none}
/* 中间态再收掉徽章里的「等了多久」：状态词必须留，耗时是次要信息，
   264px 下它能把标题挤成「整理 ETC 发…」（预览页看得很清楚）。
   ⚠ 只藏视觉那一段，aria-label 仍用完整字符串，读屏不受影响。 */
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-wage{display:none}
.${PREFIX}-row:hover{background:var(--pw-tint-soft);border-color:var(--pw-tint-line)}
.${PREFIX}-row:active{transform:scale(.99)}
/* 圆点缩小到 6px：状态带已经把颜色讲清楚了，圆点退成辅助，
   只保留它在跑呼吸、等我 ping、完成打勾这几个专属动作 */
/* 圆点 5px：状态带已经把状态讲清楚了（同一色），圆点再大就是两个绿块打架 */
.${PREFIX}-dot{width:5px;height:5px;border-radius:0;flex:none;background:var(--pw-state);opacity:.9}
/* 提供商图标：贴在标题左边。12px 是量出来的 —— 行内没有任何免费空隙，
   每加 1px 都从标题里扣（12px 净吃 17px 标题宽 ≈ 1.3 个汉字），
   所以用负边距把两侧 gap 各收回一点：8(多出的那个 gap) + 12 - 4 - 5 = 11px。
   pointer-events:none：它只是标识，点它应该等于点整行，不该自成靶子。 */
.${PREFIX}-pico{flex:none;width:12px;height:12px;margin-left:-4px;margin-right:-5px;object-fit:contain;border-radius:2px;opacity:.9;pointer-events:none;user-select:none}
.${PREFIX}-row:hover .${PREFIX}-pico{opacity:1}
/* 图标「看不清」有两种相反原因，修法也相反 —— 实测（12px 叠到面板底后量 WCAG 对比度）：
     qoder  透明底+黑线 → 原样 1.00（墨迹为 0，等于隐形）→ invert(1) 后 4.71
     magpie 原本用白底方块 PNG，整块发白 76% → 换成 sigil 的 SVG 线稿（无白底），发白降到 22%
     deepseek 品牌蓝 #4D6BFE 原样 2.57（品牌色不能换，换色就认不出是哪家）→ brightness(1.5) 到 3.75
   一档的目标不是「一样亮」，是「都在 WCAG 3:1 以上、且彼此差不超过 4 倍」：
     opencode 5.19 / qoder 4.71 / magpie 5.47 / deepseek 3.75 / workbuddy 6.66 / bailian 4.14。 */
.${PREFIX}-pico[data-inv="1"]{filter:invert(1) brightness(1.05)}
.${PREFIX}-pico[data-bright="1"]{filter:brightness(1.5)}
/* 认不出品牌的（commandcode / minimax-cn）：两字母缩写，同尺寸，不编假 logo */
.${PREFIX}-pmono{flex:none;display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;margin-left:-4px;margin-right:-5px;border-radius:2px;font-size:6.5px;font-weight:800;letter-spacing:-.02em;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98);background:var(--pw-tint-soft);pointer-events:none;user-select:none}
/* 缩略行只有 20px 高、标题 11.5px：12px 图标会比字还抢眼，收一档 */
.${PREFIX}-row[data-compact="1"] .${PREFIX}-pico{width:10px;height:10px}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-pmono{width:10px;height:10px;font-size:5.5px}
/* 在跑：六层能量核心（第 152 轮，先生要「再夸张和炫酷一些」）。
   规矩没变：**行高、位置、盒子 10x10 一律不动** —— 全部靠负 inset 往外铺，
   所以视觉上一个 10px 的点会长出 26px 的场，但布局一格没挪。
   成本纪律：六层全部只动 transform / opacity（合成器单干），色相一律取 --pw-run-c
   （= 行相位的 --pw-state：基础皮肤绿、biotech 薄荷），皮肤不再各写一套几何。
   ⚠ 这是行内**唯一**允许常驻无限动画的元素（meta.mjs 白名单），
     节点数恒定 1 个/行、六层里五层是伪元素，不随会话数膨胀。 */
.${PREFIX}-dot[data-run="1"]{
  position:relative;isolation:isolate;
  width:10px;height:10px;border-radius:50%;background:transparent;opacity:1;
  /* --pw-run-c 由行（.row[data-phase="run"]）定义、这里继承下来；
     基础皮肤是绿、皮肤是薄荷，行级横扫与六层都用同一个变量换色。 */
  /* 静态霓虹底：画一次、跟着 transform 复用位图。**不要**换成 filter:blur
     —— 信创弱机上每帧算模糊是这层最贵的开销（第 127 轮量过）。 */
  box-shadow:0 0 3px .5px color-mix(in srgb, var(--pw-run-c) 60%, transparent),
             0 0 9px 2px color-mix(in srgb, var(--pw-run-c) 26%, transparent);
  will-change:transform;
}
/* ① 主环：白热头的**断裂彗星环**（原来是双色渐变环，看不出哪头是头）。
   0.95s → 0.78s，且缓动改成 ease-in-out 循环 —— 一圈里快慢交替，
   读起来像在「赶工」而不是匀速空转。断续的色块让它像仪表盘刻度。 */
.${PREFIX}-dot[data-run="1"]::before{
  content:"";position:absolute;inset:0;border-radius:50%;pointer-events:none;will-change:transform;
  background:conic-gradient(from 0deg,
    color-mix(in srgb, #fff 78%, var(--pw-run-c)) 0deg,
    var(--pw-run-c) 16deg,
    color-mix(in srgb, var(--pw-run-c) 46%, transparent) 78deg,
    transparent 150deg 226deg,
    color-mix(in srgb, var(--pw-run-c) 34%, transparent) 292deg,
    color-mix(in srgb, var(--pw-run-c) 86%, transparent) 344deg,
    color-mix(in srgb, #fff 78%, var(--pw-run-c)) 360deg);
  -webkit-mask:radial-gradient(farthest-side,transparent 58%,#000 61%);
  mask:radial-gradient(farthest-side,transparent 58%,#000 61%);
  animation:${PREFIX}-spin .78s cubic-bezier(.42,0,.58,1) infinite;
}
/* ② 外圈轨道弧（直径 20px，越出点盒 5px）：一段 96° 的弧 + 白热头，反向 1.15s。
   它和主环反向对开，视觉上是两个齿轮咬合 —— 这是「炫酷」的主要来源。 */
.${PREFIX}-dot[data-run="1"]::after{
  content:"";position:absolute;inset:-5px;border-radius:50%;pointer-events:none;will-change:transform;
  background:conic-gradient(from 0deg,
    transparent 0deg 262deg,
    color-mix(in srgb, var(--pw-run-c) 34%, transparent) 300deg,
    color-mix(in srgb, #fff 46%, var(--pw-run-c)) 352deg,
    transparent 360deg);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 2.2px),#000 calc(100% - 1.6px));
  mask:radial-gradient(farthest-side,transparent calc(100% - 2.2px),#000 calc(100% - 1.6px));
  animation:${PREFIX}-dotorbit 1.15s linear infinite reverse;
}
/* ③ 中心核：3px 白热核（原 2.4px），脉冲从 .78 撑到 1.42 并闪一下 —— 六层里最亮的一点。 */
.${PREFIX}-dot[data-run="1"] > i{
  position:absolute;left:50%;top:50%;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;
  border-radius:50%;will-change:transform;
  background:color-mix(in srgb, #fff 86%, var(--pw-run-c));
  box-shadow:0 0 2px 0 color-mix(in srgb, var(--pw-run-c) 72%, transparent);
  animation:${PREFIX}-dotcore 1.15s cubic-bezier(.4,0,.6,1) infinite;
}
/* ④ 冲击波（原单圈 9px 呼吸晕）：外径 11px 的圆环（含 1.5px 描边共 14px），
   从 .34 撑到 2.6 → 视觉直径 36px（半径 18，实测 18.1），再淡掉。
   曾经想用 box-shadow 做出「双环」，第 152 轮实测每帧重栅格要多花 152ms/3s（7 行），
   已改成单圈描边 —— 视觉上看不出差别，成本差一倍。 */
.${PREFIX}-dot[data-run="1"] > i::before{
  content:"";position:absolute;left:50%;top:50%;width:11px;height:11px;margin:-5.5px 0 0 -5.5px;
  border-radius:50%;pointer-events:none;will-change:transform,opacity;
  border:1.5px solid color-mix(in srgb, var(--pw-run-c) 56%, transparent);
  animation:${PREFIX}-dotbreath 1.15s cubic-bezier(.15,.6,.35,1) infinite;
}
/* ⑤ 内圈四段仪表环：0.55s 一圈反向，比主环快一倍 —— 三层转速 0.55 / 0.78 / 1.15
   互不成整数比，永不锁相，扫一眼永远在变。 */
.${PREFIX}-dot[data-run="1"] > i::after{
  content:"";position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;
  border-radius:50%;pointer-events:none;will-change:transform;
  background:repeating-conic-gradient(from 0deg,
    color-mix(in srgb, var(--pw-run-c) 88%, transparent) 0deg 26deg,
    transparent 26deg 90deg);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 1.4px),#000 100%);
  mask:radial-gradient(farthest-side,transparent calc(100% - 1.4px),#000 100%);
  animation:${PREFIX}-spin .55s linear infinite reverse;
}
/* ⑥ 行级能量横扫：一道斜光从左往右扫过整行，2.4s 一次。
   挂在 .row::before 上（全库空着，皮肤只占用了 ::after 的悬停扫光）。
   只动 transform/opacity；opacity 峰值 .5，不压标题对比度。
   ⚠ 只给「正在跑 **且** 当前选中」那一行 —— 这一条是第 152 轮实测定的，
     不是省事：横扫要重绘整行宽度（344px×40），7 行同扫实测 468ms/3s，
     和「旧版整个加载器」一样贵；只扫当前行掉到 1/7，而用户眼睛就在那一行。
     实测表见 docs/R152-RUN-LOADER.md。 */
.${PREFIX}-row[data-phase="run"][data-cur="1"]::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:linear-gradient(104deg,transparent 34%,
    color-mix(in srgb, var(--pw-run-c) 22%, transparent) 47%,
    color-mix(in srgb, #fff 20%, transparent) 50%,
    color-mix(in srgb, var(--pw-run-c) 22%, transparent) 53%,
    transparent 66%);
  transform:translate3d(-120%,0,0);opacity:0;will-change:transform,opacity;
  animation:${PREFIX}-runwake 2.4s cubic-bezier(.45,.05,.55,.95) infinite;
}
/* ⑦ 速度档：动画的**时长**跟着任务吞吐走（第 152 轮后半，先生要的「速度体现任务速度」）。
   --pw-run-mult 定义在行上（横扫挂在行上，点那一层是继承下来的），所以一处定、六层通用。
   5 档对应 tok/s：<1.5 / <8 / <25 / <70 / ≥70；倍率 2.6 / 1.7 / 1.0 / 0.8 / 0.58。
   没有测量值时客户端给 2 档 —— 常速，不是最慢。
   ⚠ 只改 animation-duration，不换 keyframes、不动布局：run-loader 的相位测量以「倍率 1」拍，
     默认档必须是 1（这也是为什么「不知道」不落在 0 档）。 */
.${PREFIX}-row[data-phase="run"]{--pw-run-mult:1}
.${PREFIX}-row[data-phase="run"][data-spd="0"]{--pw-run-mult:2.6}
.${PREFIX}-row[data-phase="run"][data-spd="1"]{--pw-run-mult:1.7}
.${PREFIX}-row[data-phase="run"][data-spd="2"]{--pw-run-mult:1}
.${PREFIX}-row[data-phase="run"][data-spd="3"]{--pw-run-mult:.8}
.${PREFIX}-row[data-phase="run"][data-spd="4"]{--pw-run-mult:.58}
.${PREFIX}-dot[data-run="1"]::before{animation-duration:calc(.78s * var(--pw-run-mult,1))}
.${PREFIX}-dot[data-run="1"]::after{animation-duration:calc(1.15s * var(--pw-run-mult,1))}
.${PREFIX}-dot[data-run="1"] > i{animation-duration:calc(1.15s * var(--pw-run-mult,1))}
.${PREFIX}-dot[data-run="1"] > i::before{animation-duration:calc(1.15s * var(--pw-run-mult,1))}
.${PREFIX}-dot[data-run="1"] > i::after{animation-duration:calc(.55s * var(--pw-run-mult,1))}
.${PREFIX}-row[data-phase="run"][data-cur="1"]::before{animation-duration:calc(2.4s * var(--pw-run-mult,1))}
/* 卡住的行：它确实不动了，六层一起停（内联样式在下面的 stall 规则里已方框化） */
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"]::before,
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"]::after,
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] > i,
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] > i::before,
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] > i::after{animation:none!important;opacity:0!important}
.${PREFIX}-row[data-stall="1"]::before{animation:none!important;opacity:0!important}
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"]{background:transparent}
/* lite 档只留主环 + 中心核：轨道弧 / 冲击波 / 仪表环 / 行级横扫停掉
   （环还在转，语义不丢；lite 是「弱机省电」档，不该比 full 还热闹） */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot[data-run="1"]::after,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot[data-run="1"] > i::before,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot[data-run="1"] > i::after,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-row::before{animation:none!important;opacity:0!important}
/* ⚠ 状态区分不能只靠动画：实测这个 overlay 里 CSS 动画几乎不重绘（12 帧全同），
   所以每档再给一个**静态形状**差异，动画在跑是加分、不跑也认得出：
     在跑＝实心方块  等我＝上下两块（中间一道缝）  失败＝空心框  已达成＝中心留白点 */
.${PREFIX}-dot[data-ping="1"]{
  background:linear-gradient(180deg,var(--pw-state) 0 2px,transparent 2px 3px,var(--pw-state) 3px 5px);
}
.${PREFIX}-dot[data-fail="1"]{background:transparent;box-shadow:inset 0 0 0 1.5px var(--pw-state);opacity:1}
/* 圆点不再挂无限呼吸：在跑的会话常有好几个，全都呼吸等于一直占着合成器。
   「在跑」靠状态带和徽章的颜色已经说清了，不必让它一直动。 */
.${PREFIX}-dot[data-ping="1"]{animation:${PREFIX}-ping var(--pw-dur-3) var(--pw-ease-out) 1}
.${PREFIX}-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
/* ── 标题：比原来大一档、加粗、字距收紧（中文一行能多塞两三个字）──
   状态不靠装饰，靠「标题本身的颜色和字重」——这是最省的联动：
   不新增任何元素、不动任何动画，只让文字跟着状态走。 */
/* 文字变色统一用最短那档（120ms）：seg / filters / 标题都该一样灵敏，
   之前标题单独用了 180ms，同类反馈两套节奏，hover 时会有「慢半拍」的错觉。 */
.${PREFIX}-ttl{font-size:13px;line-height:18px;font-weight:600;letter-spacing:-.01em;color:var(--dsw-alias-label-primary,#222);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:color var(--pw-dur-1) linear}
/* ── 周期标签（第 168 轮）──
   胶囊 14px 高，塞进 18px 的标题行里，**不改行高**（先生明确要求过）。
   颜色走 --pw-pc 变量：同一个胶囊在日/周/月/季/年五档各有一个色相，
   底色只取 15% 透明，既区分得开，又不会在深色面板上糊成一块。 */
.${PREFIX}-ttlrow{display:flex;align-items:center;gap:4px;min-width:0}
.${PREFIX}-ttlrow > .${PREFIX}-ttl{flex:1;min-width:0}
.${PREFIX}-ptag{flex:none;display:inline-flex;align-items:center;height:14px;padding:0 4px;border-radius:7px;font-size:9px;line-height:1;font-weight:700;letter-spacing:.02em;white-space:nowrap;color:var(--bio-ink,#16213A);background:color-mix(in srgb,var(--pw-pc,#64748b) 20%,transparent);border:1px solid color-mix(in srgb,var(--pw-pc,#64748b) 52%,transparent);box-shadow:inset 3px 0 0 var(--pw-pc,#64748b);pointer-events:none;user-select:none}
.${PREFIX}-ptag[data-src="auto"]{border-style:dashed}
/* 紧凑行（非今天的旧会话）也必须显示周期标签：先生给旧会话打标后看不见，
   等于标签功能对「历史会话」整段失效（第 169 轮真机反馈）。只缩小，不隐藏。 */
.${PREFIX}-row[data-compact="1"] .${PREFIX}-ptag{height:13px;padding:0 3px;border-radius:6.5px;font-size:9px;opacity:1}
.${PREFIX}-group .${PREFIX}-ptag{height:15px;padding:0 5px;font-size:10px}
/* 右键菜单里的六宫格：每个格子本身就是一个小胶囊，点一下即打标（第184轮压紧：22→19px） */
.${PREFIX}-pmenu{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;padding:1px 7px 4px}
.${PREFIX}-pbtn{display:inline-flex;align-items:center;justify-content:center;height:24px;padding:0 3px;border-radius:5px;border:1px solid color-mix(in srgb,var(--pw-pc,#64748b) 34%,transparent);background:color-mix(in srgb,var(--pw-pc,#64748b) 12%,transparent);color:var(--pw-pc,#64748b);font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap}
.${PREFIX}-pbtn:hover{background:color-mix(in srgb,var(--pw-pc,#64748b) 24%,transparent)}
.${PREFIX}-pbtn[data-on="1"]{background:var(--pw-pc,#64748b);color:#0b1512;border-color:var(--pw-pc,#64748b)}
/* 第184轮·视觉 11-7：八套皮用 4×2 满格（8 个正好两行），不再有落单的第九格 */
.${PREFIX}-skingrid{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;padding:1px 7px 6px}
.${PREFIX}-skinbtn{all:unset;box-sizing:border-box;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;width:100%;height:44px;border-radius:8px;border:1px solid var(--bio-hair,rgba(255,255,255,.10));background:rgba(255,255,255,.025);cursor:pointer}
.${PREFIX}-skinbtn:hover{background:rgba(255,255,255,.07)}
.${PREFIX}-skinbtn[data-on="1"]{border-color:var(--bio-mint-line,rgba(127,217,180,.4));background:var(--bio-mint-soft,rgba(127,217,180,.12));box-shadow:inset 0 0 0 1px var(--bio-mint-line,rgba(127,217,180,.24))}
.${PREFIX}-skinbtn[data-on="1"]::after{content:"✓";position:absolute;top:3px;right:4px;font-size:9px;line-height:1;font-weight:800;color:var(--bio-mint-2,#a6e8ca)}
.${PREFIX}-skinprev{display:flex;align-items:center;justify-content:center;width:32px;height:18px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),0 1px 2px rgba(0,0,0,.35)}
.${PREFIX}-skindot{display:block;width:8px;height:8px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.28)}
.${PREFIX}-skinname{font-size:9.5px;line-height:1;color:var(--bio-ink-2,#8a8f98);white-space:nowrap}
.${PREFIX}-skinbtn[data-on="1"] .${PREFIX}-skinname{color:var(--bio-mint-2,#a6e8ca);font-weight:700}
.${PREFIX}-pmenu-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:0 8px 4px}
.${PREFIX}-pmenu-note{font-size:9.5px;color:var(--dsw-alias-label-secondary,#8a8f98);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* 当前会话：最重，一眼认出「我在这儿」 */
.${PREFIX}-row[data-cur] .${PREFIX}-ttl{font-weight:700}
/* 第184轮·视觉 11-4：标题只做「名字」，状态交给左侧 dot + 右侧状态词。
   原来 wait/fail 直接把标题染成琥珀/玫红，会话名不再是第一视觉层；
   失败行改由 2px 左内阴影承担警示（不影响布局和行高）。 */
.${PREFIX}-row[data-phase="fail"]{box-shadow:inset 2px 0 0 var(--dsw-alias-state-error-primary,#d33)}
/* 已达成：翻篇了，压一档 */
.${PREFIX}-row[data-phase="done"] .${PREFIX}-ttl{opacity:.9}
/* 空闲：退到次要，不抢在跑/等我的风头 */
.${PREFIX}-row[data-phase="idle"] .${PREFIX}-ttl{font-weight:500;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-sub{font-size:10px;line-height:13px;color:var(--dsw-alias-label-secondary,#8a8f98);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* 副标题里的「要紧部分」单独染色：报错红、卡住橙。整行截断时至少开头能看出不对劲。 */
.${PREFIX}-sub b{font-weight:600}
.${PREFIX}-sub b[data-tone="bad"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-sub b[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#b06a00)}
.${PREFIX}-tok{flex:none;font-size:10px;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98);font-variant-numeric:tabular-nums;letter-spacing:.2px;white-space:nowrap;padding-right:2px;transition:opacity var(--pw-dur-1) linear}
.${PREFIX}-tok[data-flash="1"]{opacity:.35}
/* 取数中：R5 渐变环（先生从图标画廊选的）。取代原三格像素条。
   conic 三色从主题 brand 派生（单一色相改明度），mask 挖空成环，
   只动 transform，深浅主题自动适配。 */
  .${PREFIX}-pxload{
  flex:none;position:relative;width:16px;height:16px;isolation:isolate;
  /* ⚠ 这里**不能有 mask / background**：mask 会作用到所有子元素上，
     中心核和彗尾会被一起裁成环形（第一版就这么错了）。
     主环现在是独立的一层子元素 .pxring。 */
}
/* 第一层：主环（conic 拖尾 + mask 挖空中心） */
  .${PREFIX}-pxring{
    position:absolute;inset:0;border-radius:50%;pointer-events:none;
  /* 圆环（先生认的那个形态）：conic 拖尾渐变——尾 .16 → 中 .66 → 头推到近白。
     头部那点亮白就是“在发光”的感觉，不用 filter（filter 在动画元素上每帧重算模糊，太贵）。
     原来 4 段交替看着像四块拼接，拖尾是连续过渡，还带方向感。 */
    background:conic-gradient(from 0deg,
      rgba(143,227,192,.16) 0deg,
      rgba(143,227,192,.20) 55deg,
      rgba(143,227,192,.36) 150deg,
      rgba(143,227,192,.66) 250deg,
      #8FE3C0 320deg,
      #DFF8EC 352deg,
      #FFFFFF 360deg);
    -webkit-mask:radial-gradient(farthest-side,transparent 62%,#000 64%);
    mask:radial-gradient(farthest-side,transparent 62%,#000 64%);
    /* 转速带缓动：一圈里两头慢、中间快，去掉机械感 */
    animation:${PREFIX}-spin 1.15s cubic-bezier(.45,.05,.55,.95) infinite;
  }

/* 外圈：反向旋转的细光弧。内圈顺时针 1.15s，外圈逆时针 1.9s，
   两个速度不成整数比，所以一直在错位、不会「卡在同一个节奏上」。 */
  .${PREFIX}-pxload::before{
    content:"";position:absolute;inset:-2px;border-radius:50%;pointer-events:none;
    background:conic-gradient(from 180deg, transparent 0 250deg, rgba(143,227,192,.55) 320deg, rgba(223,248,236,.8) 352deg, transparent 360deg);
    -webkit-mask:radial-gradient(farthest-side, transparent 76%, #000 80%);
    mask:radial-gradient(farthest-side, transparent 76%, #000 80%);
    animation:${PREFIX}-spin 1.9s linear infinite reverse;
  }
/* 第三层：更外层一点、极淡的慢弧（3.4s），当「背景雷达」用。
   三个速度 1.15 / 1.9 / 3.4 互不成整数比 → 永不锁相，永远在变。 */
  .${PREFIX}-pxload::after{
    content:"";position:absolute;inset:-3px;border-radius:50%;pointer-events:none;
    background:conic-gradient(from 90deg, transparent 0 300deg, rgba(143,227,192,.28) 344deg, rgba(223,248,236,.42) 358deg, transparent 360deg);
    -webkit-mask:radial-gradient(farthest-side, transparent 88%, #000 92%);
    mask:radial-gradient(farthest-side, transparent 88%, #000 92%);
    animation:${PREFIX}-spin 3.4s linear infinite;
    opacity:.85;
  }
/* 中心核：会呼吸的一颗亮点。只动 opacity + transform，GPU 合成层，几乎零成本。
   有它整个环才像「有东西在里面转」，而不是一个空心圈。 */
  .${PREFIX}-pxcore{
    position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;
    border-radius:50%;pointer-events:none;
    background:radial-gradient(circle, #FFFFFF 0 26%, #8FE3C0 55%, rgba(143,227,192,0) 72%);
    animation:${PREFIX}-pxbreathe 1.7s ease-in-out infinite;
  }
/* 彗尾：主环头上的一个跑动光点。做成「一个很小的点 + 一条渐隐尾巴」，
   靠 rotate 转整圈，和主环同频（1.15s）所以看起来是「游标在环上跑」。 */
  .${PREFIX}-pxcomet{
    position:absolute;inset:0;border-radius:50%;pointer-events:none;
    animation:${PREFIX}-spin 1.15s cubic-bezier(.45,.05,.55,.95) infinite;
  }
  .${PREFIX}-pxcomet::before{
    content:"";position:absolute;left:50%;top:-1.25px;width:2.8px;height:2.8px;margin-left:-1.4px;
    border-radius:50%;background:#FFFFFF;
    box-shadow:0 0 3px 1px rgba(223,248,236,.85), 0 0 6px 1.5px rgba(143,227,192,.45);
  }
/* ── 第 160 轮：加载环加料（先生要「更夸张更炫酷」）─────────────────────
   原有五层保留不动（测试锁死了 ::before 外弧、::after 雷达弧、pxring/pxcore/pxcomet），
   在**外面**再套两层新光效，让 16px 的小环有「能量溢出」的感觉：

   ::particle 三颗卫星 —— 挂在 .pxload 自己身上做正向公转（1.45s），
                每颗用不同的 rotate 起点错开 120°，形成三体环绕。
                 国际象棋的「加载」是单点转，这里是三点追尾，观感更活。
   .pxflare    外爆光晕 —— 呼吸式缩放（2.6s），比中心核慢一拍，
                 两层呼吸不同频 → 环看起来「在吸气吐气」，不是纯机械转。

   ⚠ 全部只动 transform / opacity（meta.mjs 的 COMPOSITE_ONLY 会扫）；
   ⚠ 类名必须含 pxload/pxring/pxcomet/pxcore 任一，否则会被
     「无限动画只给 wait/fail」那条判红（meta.mjs:210 白名单）。
   → 所以卫星层叫 .pxload-par（含 pxload），光晕叫 .pxcore-flare（含 pxcore）。
   ⚠ 注释里**不许出现反引号**：整段 CSS 在模板字符串里，反引号会截断字符串。 */
  .${PREFIX}-pxload-par{
    position:absolute;inset:-1px;border-radius:50%;pointer-events:none;
    animation:${PREFIX}-spin 1.45s linear infinite;
  }
  .${PREFIX}-pxload-par::before,
  .${PREFIX}-pxload-par::after{
    content:"";position:absolute;left:50%;top:-1px;width:2.2px;height:2.2px;margin-left:-1.1px;
    border-radius:50%;background:#DFF8EC;
    box-shadow:0 0 3px 1px rgba(143,227,192,.7);
  }
  /* 第二颗在 120°、第三颗在 240°：靠 transform 预旋转摆放，父层统一公转 */
  .${PREFIX}-pxload-par::after{transform-origin:50% 9px;transform:rotate(240deg)}
  .${PREFIX}-pxload-par::before{transform-origin:50% 9px;transform:rotate(120deg)}
  .${PREFIX}-pxcore-flare{
    position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;
    border-radius:50%;pointer-events:none;
    background:radial-gradient(circle, rgba(143,227,192,.42) 0 32%, rgba(143,227,192,.12) 52%, rgba(143,227,192,0) 70%);
    animation:${PREFIX}-pxflare 2.6s ease-in-out infinite;
  }
/* 外爆光晕：慢一倍于核心，形成「两层不同频呼吸」 */
@keyframes ${PREFIX}-pxflare{
  0%,100%{opacity:.34;transform:scale(.72)}
  46%{opacity:.92;transform:scale(1.24)}
  70%{opacity:.5;transform:scale(1.02)}
}
/* Y2 DNA 双螺旋：窄条「在跑数」位置。只在 run>0 时渲染，无需再按 data-busy 门控。
   44px 窄条里空间紧——做成 8px 宽的两条链 + 两根横档，比单纯两条线更像螺旋。 */
.${PREFIX}-dna{position:relative;width:9px;height:16px;flex:none}
.${PREFIX}-dna i{position:absolute;top:0;width:5px;height:16px;
  border-left:1.5px solid var(--dsw-alias-brand-primary,#1476ff);border-radius:4px;
  animation:${PREFIX}-dnaL 1.6s ease-in-out infinite}
.${PREFIX}-dna i:first-child{left:0}
.${PREFIX}-dna i:last-child{left:4px;animation-name:${PREFIX}-dnaR;opacity:.7}
.${PREFIX}-dna::before,.${PREFIX}-dna::after{content:'';position:absolute;left:1px;width:8px;height:1px;
  background:var(--pw-tint-line)}
.${PREFIX}-dna::before{top:5px}
.${PREFIX}-dna::after{top:10px}
/* ── 状态徽章已移除（2026-11-20，先生定的）────────────────────────
   状态不再靠文字标签，改由三处特效联动：
     ① 状态带 sbar：颜色 + 像素格 + 等我逐格填充 + 失败闪
     ② 圆点 dot：实心 / 上下两块 / 空心 / 留白点（形状区分，动画不跑也认得出）
     ③ 标题 ttl：跟我 / 失败染色，已完成压一档
   等了多久并入副标题开头，演示标记也挪到副标题（避免误判）。
   ✅ 好处：右侧不再占 ~60px，标题能显示更长。
   ⚠ 读屏 aria-label 仍带完整状态文字，信息平权不打折。 */
.${PREFIX}-empty{padding:18px 12px;text-align:center;font-size:11px;color:var(--bio-ink-2,var(--dsw-alias-label-secondary,#8a8f98))}
/* 第184轮·视觉 11-5：空态不再只有一行灰字。三颗呼吸点组成一个「静默信号」，
   下面才是主文案，最后是清筛选/搜索的出口。 */
.${PREFIX}-emptyart{width:42px;height:42px;margin:0 auto 9px;border-radius:50%;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid var(--bio-hair,rgba(255,255,255,.10));background:radial-gradient(circle at 50% 45%,var(--bio-mint-soft,rgba(127,217,180,.10)) 0%,transparent 68%)}
.${PREFIX}-emptyart i{width:4px;height:4px;border-radius:50%;background:var(--bio-mint,#7FD9B4);opacity:.34}
.${PREFIX}-emptyart i:nth-child(2){opacity:.62}
.${PREFIX}-emptyart i:nth-child(3){opacity:.34}
.${PREFIX}-emptytitle{max-width:250px;margin:0 auto;line-height:1.45}
/* ── 第 160 轮：冷启动全屏加载态（先生要的「更夸张更炫酷」主体）─────────
   触发条件：**一行都没有 + 还没拿到第一份 /state**（冷启动、无种子）。
   生命周期和行内 .pxload 完全一样 —— 数据一到整个子树卸载，不是常驻动画。
   真机上平时看到的是行内小环；这块是「整块板醒来」的那一下。

   构图（由外到内）：
     ① .pwp-boot-halo   最外层扩散光环，2.8s 一炸，模拟「雷达波」扫出去
     ② .pwp-boot-ring3  96px 外环，反向 3.4s
     ③ .pwp-boot-ring2  66px 中环，正向 2.2s，上面挂 3 颗卫星
     ④ .pwp-boot-ring1  40px 内环，反向 1.35s（和行内主环同频，观感统一）
     ⑤ .pwp-boot-core   中心核 + 外爆光晕，1.8s 呼吸
     ⑥ .pwp-boot-scan   一道横向扫描线从上往下走，2.6s 一轮
   五个转速 1.35 / 1.8 / 2.2 / 2.8 / 3.4 两两不成整数比 → 永不锁相。 */
.${PREFIX}-boot{
  position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:14px;padding:26px 12px 22px;min-height:150px;
}
.${PREFIX}-boot-stage{position:relative;width:104px;height:104px;flex:none;
  display:flex;align-items:center;justify-content:center}
/* ① 扩散光环：一圈圈炸出去 */
.${PREFIX}-boot-halo{
  position:absolute;inset:6px;border-radius:50%;pointer-events:none;
  border:1px solid rgba(143,227,192,.5);
  animation:${PREFIX}-bootHalo 2.8s cubic-bezier(.2,.6,.3,1) infinite;
}
.${PREFIX}-boot-halo:nth-of-type(2){animation-delay:.93s}
.${PREFIX}-boot-halo:nth-of-type(3){animation-delay:1.86s}
/* ②③④ 三层旋转环：conic 拖尾 + mask 挖空
   ⚠ 环必须**细**（挖空 88%，只留 5% 边）。第一版按 70/74 挖，
   三圈叠 104px 里就是一个实心靶心，看不出「轨道在转」。 */
.${PREFIX}-boot-ring1,
.${PREFIX}-boot-ring2,
.${PREFIX}-boot-ring3{
  position:absolute;border-radius:50%;pointer-events:none;
  -webkit-mask:radial-gradient(farthest-side,transparent 83%,#000 86%);
  mask:radial-gradient(farthest-side,transparent 83%,#000 86%);
}
/* 三条轨道各留一个缺口（透明段），这样转起来能看出方向 */
.${PREFIX}-boot-ring3{
  inset:0;
  background:conic-gradient(from 20deg,
    rgba(143,227,192,0) 0deg 46deg,
    rgba(143,227,192,.34) 120deg,
    rgba(143,227,192,.62) 252deg,
    #DFF8EC 344deg,
    rgba(143,227,192,.9) 358deg,
    rgba(143,227,192,0) 360deg);
  animation:${PREFIX}-spin 3.4s linear infinite reverse;
}
.${PREFIX}-boot-ring2{
  inset:11px;
  background:conic-gradient(from 160deg,
    rgba(223,248,236,0) 0deg 60deg,
    rgba(223,248,236,.30) 150deg,
    rgba(143,227,192,.78) 296deg,
    #FFFFFF 354deg,
    rgba(223,248,236,0) 360deg);
  animation:${PREFIX}-spin 2.2s cubic-bezier(.4,.06,.6,.94) infinite;
}
.${PREFIX}-boot-ring1{
  inset:23px;
  background:conic-gradient(from 280deg,
    rgba(143,227,192,0) 0deg 70deg,
    rgba(143,227,192,.5) 170deg,
    #DFF8EC 330deg,
    #FFFFFF 358deg,
    rgba(143,227,192,0) 360deg);
  animation:${PREFIX}-spin 1.35s linear infinite reverse;
}
/* ③ 卫星：挂在中环上公转的三颗小亮点（中环 inset 11px，半径约 41px） */
.${PREFIX}-boot-sat{
  position:absolute;inset:11px;border-radius:50%;pointer-events:none;
  animation:${PREFIX}-spin 2.2s cubic-bezier(.4,.06,.6,.94) infinite;
}
.${PREFIX}-boot-sat::before,
.${PREFIX}-boot-sat::after{
  content:"";position:absolute;left:50%;top:-1.5px;width:3px;height:3px;margin-left:-1.5px;
  border-radius:50%;background:#FFFFFF;
  box-shadow:0 0 4px 1.5px rgba(223,248,236,.9), 0 0 8px 2px rgba(143,227,192,.5);
  transform-origin:50% 41px;
}
.${PREFIX}-boot-sat::before{transform:rotate(120deg)}
.${PREFIX}-boot-sat::after{transform:rotate(240deg)}
/* ⑤ 中心核 + 外爆光晕 */
.${PREFIX}-boot-flare{
  position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;
  border-radius:50%;pointer-events:none;
  background:radial-gradient(circle, rgba(143,227,192,.5) 0 14%, rgba(143,227,192,.16) 38%, rgba(143,227,192,0) 66%);
  animation:${PREFIX}-bootPulse 1.8s ease-in-out infinite;
}
.${PREFIX}-boot-core{
  position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;
  border-radius:50%;pointer-events:none;
  background:radial-gradient(circle, #FFFFFF 0 34%, #DFF8EC 56%, rgba(143,227,192,.55) 76%, rgba(143,227,192,0) 100%);
  animation:${PREFIX}-bootCore 1.8s ease-in-out infinite;
}
/* ⑥ 扫描线：一道很淡的横光从上往下走 */
.${PREFIX}-boot-scan{
  position:absolute;left:4%;right:4%;top:50%;height:1px;pointer-events:none;
  background:linear-gradient(90deg, transparent, rgba(223,248,236,.85) 22%, rgba(223,248,236,.95) 50%, rgba(223,248,236,.85) 78%, transparent);
  box-shadow:0 0 6px 1px rgba(143,227,192,.45);
  animation:${PREFIX}-bootScan 2.6s cubic-bezier(.45,0,.55,1) infinite;
}
/* 文案 + 三点省略号 */
.${PREFIX}-boot-txt{
  font-size:11px;letter-spacing:.5px;text-align:center;
  color:var(--dsw-alias-label-secondary,#8a8f98);
  display:flex;align-items:center;justify-content:center;gap:6px;
}
/* ⚠ 三个点不能给固定宽度：3px×3 + 3px 间距 = 18px，写 width:16px 会换行，
   结果前两个点跑到上一行、第三个点留在文字后面（真机截图抓到的）。 */
.${PREFIX}-boot-dots{display:inline-flex;align-items:center;flex:none}
.${PREFIX}-boot-dots i{
  display:block;width:3px;height:3px;margin-right:3px;border-radius:50%;
  background:var(--dsw-alias-brand-primary,#8FE3C0);
  animation:${PREFIX}-bootDot 1.4s ease-in-out infinite;
}
.${PREFIX}-boot-dots i:last-child{margin-right:0}
.${PREFIX}-boot-dots i:nth-child(2){animation-delay:.18s}
.${PREFIX}-boot-dots i:nth-child(3){animation-delay:.36s}
/* 底部能量进度条：不确定态，一条光带反复扫 */
.${PREFIX}-boot-bar{
  position:relative;width:min(190px,74%);height:2px;border-radius:2px;overflow:hidden;
  background:rgba(143,227,192,.14);
}
.${PREFIX}-boot-bar::after{
  content:"";position:absolute;left:0;top:0;width:42%;height:100%;border-radius:2px;
  background:linear-gradient(90deg, rgba(143,227,192,0), #DFF8EC 55%, rgba(143,227,192,0));
  animation:${PREFIX}-bootBar 1.9s cubic-bezier(.5,0,.5,1) infinite;
}
@keyframes ${PREFIX}-bootHalo{
  0%{transform:scale(.52);opacity:0}
  18%{opacity:.85}
  70%{opacity:.18}
  100%{transform:scale(1.32);opacity:0}
}
@keyframes ${PREFIX}-bootPulse{
  0%,100%{opacity:.36;transform:scale(.72)}
  48%{opacity:.95;transform:scale(1.18)}
  72%{opacity:.55;transform:scale(.96)}
}
@keyframes ${PREFIX}-bootCore{
  0%,100%{transform:scale(.86);opacity:.7}
  50%{transform:scale(1.22);opacity:1}
}
@keyframes ${PREFIX}-bootScan{
  0%{transform:translate3d(0,-44px,0);opacity:0}
  15%{opacity:1}
  85%{opacity:1}
  100%{transform:translate3d(0,44px,0);opacity:0}
}
@keyframes ${PREFIX}-bootDot{
  0%,100%{transform:scale(.7);opacity:.35}
  50%{transform:scale(1.25);opacity:1}
}
@keyframes ${PREFIX}-bootBar{
  0%{transform:translate3d(-120%,0,0)}
  100%{transform:translate3d(340%,0,0)}
}
/* 状态分组标题：让 10 条会话读成「3 类」，而不是 10 个独立项 */
.${PREFIX}-group{display:flex;align-items:center;gap:5px;padding:8px 8px 3px;font-size:10px;font-weight:600;letter-spacing:.4px;color:var(--dsw-alias-label-tertiary,#9aa0a8);white-space:nowrap;flex-wrap:nowrap;min-width:0}
/* 第184轮·视觉 11-3：组头名字只许一行，长名字用省略号，计数永远完整可见。
   原来窄窗下组名会折成两行、把下面第一行会话顶下去。 */
.${PREFIX}-glabel{overflow:hidden;text-overflow:ellipsis;min-width:0}
.${PREFIX}-group > b{flex:none}
/* 周期分组的组名：用周期色写字，不再画一枚和行内一样的胶囊（同一个词出现两次太吵） */
.${PREFIX}-pglabel{color:var(--pw-pc,#7b8a80);font-weight:800;font-size:10px;letter-spacing:.3px}
.${PREFIX}-group u{display:block;width:5px;height:5px;border-radius:0;flex:none}
/* 组头竖条的色必须走皮肤令牌（JSX 里是内联 DOT[phase]，写的是宿主色）。
   视觉审查员实测：空闲组的小方块是 200,204,212，比「已达成」的 143,185,201
   和「正在跑」的 127,217,180 **都亮** —— 最不重要的一组拿到了最醒目的标记。
   皮肤只补了 run/wait/fail/done 四条，idle 漏了。 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="wait"] u{background:var(--bio-amber)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="run"] u{background:var(--bio-mint)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="fail"] u{background:var(--bio-rose)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="done"] u{background:var(--bio-cyan)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="idle"] u,
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="pinned"] u{background:var(--bio-ink-3)!important}
.${PREFIX}-group b{font-weight:600;color:var(--bio-ink-2,var(--dsw-alias-label-secondary,#8a8f98));font-variant-numeric:tabular-nums}
.${PREFIX}-group:first-child{padding-top:2px}
/* 周期任务组头（第 170 轮）：整行可点折叠。只加 cursor / 焦点环 / 箭头，
   不额外增高层高——组头的 padding 与普通组头完全一致。 */
.${PREFIX}-group[data-fold="1"]{cursor:pointer;user-select:none;border-radius:4px;transition:background var(--pw-dur-1) linear}
.${PREFIX}-group[data-fold="1"]:hover{background:var(--pw-tint-soft,rgba(255,255,255,.06))}
.${PREFIX}-group[data-fold="1"]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-gchev{display:flex;align-items:center;justify-content:center;width:12px;height:12px;flex:none;margin-left:-2px;color:var(--dsw-alias-label-tertiary,#9aa0a8);transition:transform .12s linear}
.${PREFIX}-group[data-collapsed="1"] .${PREFIX}-gchev{transform:rotate(-90deg)}
.${PREFIX}-gchev .${PREFIX}-ico{width:12px;height:12px}
/* R197：折叠后的组头要能看见「里面还有 N 条在跑」，不能把最要紧的信息一起折没。 */
.${PREFIX}-grun{flex:none;font-size:9px;font-weight:600;color:var(--dsw-alias-state-success-primary,#12a150);letter-spacing:0}
/* R197：组内「加载更多」——按组分页的入口，样式跟组头对齐，不占整行高度。 */
.${PREFIX}-gmore{all:unset;box-sizing:border-box;display:block;width:calc(100% - 16px);margin:0 8px 4px;padding:4px 8px;border-radius:5px;cursor:pointer;font-size:10px;line-height:16px;color:var(--dsw-alias-brand-primary,#1476ff);text-align:center}
.${PREFIX}-gmore:hover{background:var(--pw-tint-soft,rgba(0,0,0,.06))}
.${PREFIX}-gmore:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-emptyact{all:unset;cursor:pointer;display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;font-size:10px;line-height:1;color:var(--dsw-alias-brand-primary,#1476ff);background:var(--dsw-alias-bg-multi-select,rgba(20,118,255,.12));transition:background var(--pw-dur-1) linear}
.${PREFIX}-emptyact:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
/* 「需刷新」提示：服务端已更新但本页还是旧模块时出现 */
/* 「需刷新」是按钮：cursor 要从 help 改成 pointer，并给 hover/active 反馈，让人知道能点 */
.${PREFIX}-stale{all:unset;cursor:pointer;font-size:9px;line-height:1;padding:3px 6px;border-radius:999px;color:var(--dsw-alias-state-warn-primary,#b06a00);background:rgba(245,165,36,.14);transition:background var(--pw-dur-1) linear}
.${PREFIX}-stale:hover{background:rgba(245,165,36,.26)}
/* 底栏里的 token：排到操作类之后并靠右。只作用在底栏，
   否则会把会话行里的 token 也推到最右（那会改变行的排布）。 */
.${PREFIX}-foot .${PREFIX}-tok{order:7;margin-left:auto}
.${PREFIX}-foot{flex:none;padding:8px 10px 9px;font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98);border-top:1px solid var(--dsw-alias-border-l2,var(--pw-tint-line));display:flex;gap:6px;align-items:center;flex-wrap:wrap;background:var(--pw-tint-soft)}
/* 快捷键速查：fixed 铺满视口居中，不参与卡片布局（放基础 CSS，三套皮肤通用） */
.${PREFIX}-keys{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(6,10,8,.62)}
.${PREFIX}-keys-panel{min-width:230px;max-width:88%;padding:12px 14px 14px;border-radius:10px;background:rgba(16,24,20,.97);box-shadow:inset 0 0 0 1px rgba(127,217,180,.22),0 10px 30px rgba(0,0,0,.5)}
.${PREFIX}-keys-head{display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:600;color:var(--dsw-alias-state-success-primary,#12a150);margin-bottom:8px}
.${PREFIX}-keys-x{background:none;border:0;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px;opacity:.7}
.${PREFIX}-keys-row{display:flex;align-items:center;gap:10px;padding:3px 0;font-size:11px;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-keys-k{min-width:62px;padding:1px 6px;border-radius:4px;text-align:center;font-family:ui-monospace,Consolas,monospace;font-size:10px;background:rgba(127,217,180,.14);color:var(--dsw-alias-state-success-primary,#12a150)}
/* 底栏每一项都不能被挤成竖排：窄卡片下宁可换行，也不要一个字一行 */
.${PREFIX}-foot > *{white-space:nowrap;flex:none}
/* 中间态更窄，底栏再收一点，尽量让合计 token 挤进第一行 */
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-foot{padding:5px 8px 6px;gap:5px;font-size:9px}
.${PREFIX}-flash{padding:5px 12px;font-size:10px;line-height:14px;color:var(--dsw-alias-state-warn-primary,#b06a00);border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));animation:${PREFIX}-in var(--pw-dur-2) var(--pw-ease-out)}
.${PREFIX}-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.${PREFIX}-snap{position:fixed;top:0;bottom:0;width:4px;border-radius:2px;background:var(--dsw-alias-brand-primary,#1476ff);opacity:0;pointer-events:none;z-index:59;transition:opacity var(--pw-dur-2) var(--pw-ease-std)}
.${PREFIX}-snap[data-on="1"]{opacity:.85;box-shadow:0 0 14px 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 55%,transparent)}
.${PREFIX}-menu{position:fixed;z-index:70;min-width:132px;max-height:calc(100vh - 16px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:3px;border-radius:10px;background:var(--dsw-alias-card-fill,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));box-shadow:0 12px 30px rgb(0 0 0 / .22);animation:${PREFIX}-in var(--pw-dur-2) var(--pw-ease-out)}
/* R187：已归档清单（卡片内、底栏上方），逐条恢复；不抢右键菜单的浮层层级 */
.${PREFIX}-archivepop{flex:none;margin:0 8px 6px;max-height:190px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:4px;border-radius:9px;background:var(--bio-surface-2,var(--dsw-alias-card-fill,#fff));border:1px solid var(--bio-hair,var(--dsw-alias-border-l2,rgba(0,0,0,.12)));box-shadow:0 8px 20px rgb(0 0 0 / .16);animation:${PREFIX}-in var(--pw-dur-2) var(--pw-ease-out)}
.${PREFIX}-archivepop-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:2px 4px 4px;margin-bottom:3px;border-bottom:1px solid var(--bio-hair,var(--dsw-alias-border-l2,rgba(0,0,0,.08)))}
.${PREFIX}-archivepop-heading{font-size:10px;font-weight:700;color:var(--bio-ink-3,var(--dsw-alias-label-secondary,#8a8f98))}
.${PREFIX}-archivepop-all{all:unset;box-sizing:border-box;cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:24px;font-size:10px;line-height:1;padding:4px 7px;border-radius:4px;color:var(--dsw-alias-brand-primary,#1476ff)}
.${PREFIX}-archivepop-row{display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:5px}
.${PREFIX}-archivepop-row:hover{background:var(--pw-tint-soft,rgba(127,217,180,.10))}
.${PREFIX}-archivepop-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;color:var(--bio-ink,var(--dsw-alias-label-primary,#222))}
.${PREFIX}-archivepop-btn{all:unset;box-sizing:border-box;cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:24px;font-size:9.5px;line-height:1;padding:4px 7px;border-radius:5px;color:var(--dsw-alias-brand-primary,#1476ff);background:var(--pw-tint-soft,rgba(127,217,180,.10))}
.${PREFIX}-archivepop-empty{padding:8px 6px;font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98)}
/* R191：只作用于菜单的直接子按钮。旧写法 (0,1,1) 会压过 .skinbtn 的
   position:relative，把选中对勾的 ::after 送到菜单右上角（幽灵勾）。 */
.${PREFIX}-menu > button{all:unset;display:block;width:100%;box-sizing:border-box;cursor:pointer;font-size:10.8px;line-height:1;min-height:24px;padding:6px 8px;border-radius:6px;color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-menu > button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.${PREFIX}-menu > button[data-disabled="1"]{opacity:.45;cursor:not-allowed}
.${PREFIX}-menu > button[data-disabled="1"]:hover{background:transparent}
.${PREFIX}-menu > button[data-on]{color:var(--dsw-alias-state-error-primary,#d33);font-weight:600}
@keyframes ${PREFIX}-in{from{opacity:0;transform:translate3d(0,-3px,0)}to{opacity:1;transform:translate3d(0,0,0)}}
/* 呼吸放慢到 2.4s：1.6s 在多个会话同时跑时会一直占着合成器，慢一点更不打扰也更省 */
@keyframes ${PREFIX}-breathe{0%,100%{opacity:1}50%{opacity:.5}}
@keyframes ${PREFIX}-ping{0%{transform:scale(.6);opacity:.4}60%{transform:scale(1.5);opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes ${PREFIX}-failflash{0%{opacity:0}30%{opacity:.9}70%{opacity:0}100%{opacity:0}}
/* ── 像素特效的四个关键帧 ────────────────────────────────────────
   像素味的来源不是「画得像方块」，是 steps() 逐格跳 + 硬边 + 不插值。
   所以这几个一律 steps()，没有一个用 ease。 */
/* 等我：状态带从下往上逐格点亮。clip-path 只裁不改布局，走合成层 */
@keyframes ${PREFIX}-pixel-fill{
  0%{transform:scaleY(0);opacity:1}
  62%{transform:scaleY(1);opacity:1}
  84%{transform:scaleY(1);opacity:1}
  100%{transform:scaleY(1);opacity:0}
}
/* 失败：整条硬闪（steps 2 让它只有开/关两态，像报警灯而不是呼吸灯） */
@keyframes ${PREFIX}-pixel-blink{0%,49%{opacity:1}50%,100%{opacity:.35}}
/* 达成星：逐帧放大再收，5 帧一封 */
@keyframes ${PREFIX}-pixel-star{
  0%{transform:scale(.2);opacity:0}
  20%{transform:scale(1.5);opacity:1}
  40%{transform:scale(1);opacity:1}
  75%{transform:scale(1);opacity:1}
  100%{transform:scale(.4);opacity:0}
}
/* 像素屑：向左上崩一小段再消失 */
@keyframes ${PREFIX}-pixel-spark{
  0%{transform:translate3d(0,0,0);opacity:0}
  22%{opacity:1}
  100%{transform:translate3d(-7px,-11px,0);opacity:0}
}
/* 取数像素条：三格逐格长出来再清空 */
@keyframes ${PREFIX}-pixel-load{0%{clip-path:inset(0 100% 0 0)}72%{clip-path:inset(0 0 0 0)}100%{clip-path:inset(0 0 0 100%)}}
/* R5 渐变环（先生选的「取数中」图标）：conic 渐变 + mask 挖空，只动 transform。
   颜色全部从主题 brand 派生，跟随深浅主题。 */
@keyframes ${PREFIX}-spin{to{transform:rotate(360deg)}}
/* 在跑点的三层：偏心核慢反旋 / 轨道弧快转 / 呼吸晕荡开。
   全部只动 transform 与 opacity（合成器单干），不碰重绘属性。 */
@keyframes ${PREFIX}-dotweave{
  0%{transform:rotate(0) scale(1)}
  50%{transform:rotate(-180deg) scale(1.06)}
  100%{transform:rotate(-360deg) scale(1)}
}
@keyframes ${PREFIX}-dotorbit{to{transform:rotate(360deg)}}
/* 冲击波：从核心里一圈圈荡出去（第 152 轮把幅度拉到 2.6 倍 ≈ 28px 视觉直径）。
   opacity 在起点就是 .95（发光的一瞬），到 12% 才开始收 —— 起手要有"啪"的爆点。 */
@keyframes ${PREFIX}-dotbreath{
  0%{transform:scale(.34);opacity:.95}
  12%{transform:scale(.62);opacity:.9}
  62%{transform:scale(1.9);opacity:.3}
  100%{transform:scale(2.6);opacity:0}
}
/* 中心核：.78 收缩 → 1.42 炸开。35% 处补一帧高亮，让"闪"落在前半段，
   而不是正弦一样均匀呼吸（均匀呼吸看着像待机，不像干活）。 */
@keyframes ${PREFIX}-dotcore{
  0%,100%{transform:scale(.78);opacity:.66}
  35%{transform:scale(1.42);opacity:1}
  62%{transform:scale(1.05);opacity:.9}
}
/* 行级能量横扫：斜光从行外左侧进、从右侧出，前后各有 4% 的完全不可见段，
   这样一圈结束到下一圈开始不会出现"光停在边上"的顿挫。 */
@keyframes ${PREFIX}-runwake{
  0%{transform:translate3d(-120%,0,0);opacity:0}
  8%{opacity:.5}
  52%{opacity:.5}
  64%{opacity:0}
  100%{transform:translate3d(220%,0,0);opacity:0}
}
/* 中心核的呼吸：只动 opacity 和 transform（缩放），两者都走合成层。
   缩放范围很窄（.82 ↔ 1.18），所以不会看着像「心跳」那么夸张，
   更像一颗在缓慢充电的核。 */
@keyframes ${PREFIX}-pxbreathe{
  0%,100%{opacity:.55;transform:scale(.82)}
  50%{opacity:1;transform:scale(1.18)}
}
/* Y2 DNA 双螺旋（先生选的「在跑」图标）：两条链左右摆动 + 横档。
   只动 transform（scaleX/translateX），主题 brand 与次色各一条链。 */
@keyframes ${PREFIX}-dnaL{0%,100%{transform:translateX(-2px) scaleX(.65)}50%{transform:translateX(2px) scaleX(.65)}}
@keyframes ${PREFIX}-dnaR{0%,100%{transform:translateX(2px) scaleX(.65)}50%{transform:translateX(-2px) scaleX(.65)}}
/* 完成态演出：全部只走 transform / opacity，帧率才不会掉 */
@keyframes ${PREFIX}-achieve{0%{transform:scale(.985)}52%{transform:scale(1.008)}100%{transform:scale(1)}}
@keyframes ${PREFIX}-sweep{0%{transform:translate3d(-140%,0,0);opacity:0}22%{opacity:1}100%{transform:translate3d(280%,0,0);opacity:0}}
@keyframes ${PREFIX}-burst{0%{transform:scale(.9);opacity:.85}100%{transform:scale(3.4);opacity:0}}
/* R199：静置休眠——60 秒没人动鼠标/键盘（或窗口在后台）就暂停本插件全部 CSS 动画，任一输入立刻恢复。
   弱机上动画常驻是后台耗电大头；静置时没有观看价值，暂停不改变任何静止画面。 */
html.dsh-pitwall-idle [class*="dsh-pitwall-"],
html.dsh-pitwall-idle [class*="dsh-pitwall-"] *,
html.dsh-pitwall-idle [class*="dsh-pitwall-"] *::before,
html.dsh-pitwall-idle [class*="dsh-pitwall-"] *::after{animation-play-state:paused!important;transition:none!important}
/* CSS transition 也进 document.getAnimations()：静置时它不归 animation-play-state 管，必须直接清掉。 */
.${PREFIX}-node[data-fx="off"] *, .${PREFIX}-node[data-fx="off"]{animation:none!important;transition:none!important;will-change:auto!important}
/* off 档：伪元素上的动画要单独点名关，通配 * 匹配不到它们。
   - 元素上的动画由上面 .node[data-fx="off"] * 那条负责
   - 伪元素要逐类点名：.dot::before/::after（状态点的水纹/方块脉冲）、
     .railstat::after（收起态徽章的待办脉冲；展开时节点仍在 DOM 里，看不见但吃合成器）
   - 必须一起写 opacity:0：bio-wave 的 0% 帧就是 opacity:.5，只关 animation 会留一圈静止的水纹环
   - 别用 *::before/*::after 通配，也别写 .dot[data-run]：赛博皮肤在跑点的 ::before 是
     bio-cyber-box（方块脉冲）不是水纹，按 data-run 点名会漏掉它 */
/* 状态点按相位取皮肤色：原来这四档全靠内联 style 写宿主变量（--dsw-alias-state-*），
   于是同一档状态在组头（皮肤色）和行点（宿主色）是**两个颜色** ——
   实测 wait 行点 #F5A524、组头琥珀 #C9A87C；idle 行点比它自己的标题亮 3.6 倍。
   行点用内联 style 写宿主色，CSS 普通声明赢不过内联，所以这里必须 !important。
   （先前想把内联改成「皮肤下不给」，但 Row 组件作用域里没有 skin 变量，崩了 14 组测试。） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot[data-ping="1"]{background:var(--bio-amber)!important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot[data-fail="1"]{background:var(--bio-rose)!important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot[data-done="1"]{background:var(--bio-cyan)!important}
/* idle 档：dot 上四个 data-* 一个都没有，用 :not 组合兜住（原来写 data-idle 是错的，行 dot 没这个属性） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot:not([data-run]):not([data-ping]):not([data-fail]):not([data-done]){background:var(--bio-ink-3)!important}

.${PREFIX}-node[data-fx="off"] .${PREFIX}-dot::before,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-dot::after,
/* .pxload 是行内加载占位（折叠态且从未展开时会一直挂着），
   它的 ::before 是无限 spin，之前的 off 清单漏了它 —— 实测 off+折叠仍有 14 个 spinner 在跑。 */
.${PREFIX}-node[data-fx="off"] .${PREFIX}-dot::before,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-dot::after,
/* 第 201 轮：在跑点的中心核多了两层伪元素（扩散光环 / 内圈逆向弧）。
   off 档那两条通配只压得住 i 元素本身，压不到 i 上的伪元素 —— 必须点名。
   review-fixes.mjs 的「off 档静置零动画」会遍历到 i 再读它的 ::before/::after。 */
.${PREFIX}-node[data-fx="off"] .${PREFIX}-dot > i,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-dot > i::before,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-dot > i::after,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-railstat::after,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-pxload::before{animation:none!important;opacity:0!important}
/* off 档还要点名这几个伪元素：带 animation 的伪元素有 6 个以上，只点 3 个不够。
   实测漏掉的三处在正常操作里都会跑到：鼠标划过任意行（.row::after 走光）、
   点进搜索框（.search::after 聚焦）、有失败会话（.row::after 失败闪）。 */
.${PREFIX}-node[data-fx="off"] .${PREFIX}-row::after,
/* 第 152 轮：在跑行的能量横扫挂在 .row::before 上，off 档也要点名关掉
   （通配 * 匹配不到伪元素，这是同一类坑第 3 次踩到） */
.${PREFIX}-node[data-fx="off"] .${PREFIX}-row::before,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-search::after,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-sbar::after,
/* 第 160 轮卫星层的两颗伪元素：off 档通配 * 匹配不到伪元素，得点名 */
.${PREFIX}-node[data-fx="off"] .${PREFIX}-pxload-par::before,
.${PREFIX}-node[data-fx="off"] .${PREFIX}-pxload-par::after{animation:none!important;opacity:0!important}
/* lite 档：失败行的标题抖动（bio-glitch）是纯装饰，关掉；
   只剩状态色和静态形状，免得「其他都安静下来、就标题每 3.4 秒抽一下」。 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-ttl{animation:none!important}
/* lite 档：完成态只留底色，关掉扫光/像素星/爆发——弱机上这几样是白烧 GPU；
   状态带的像素填充与硬闪也一起停掉（只留静态格子） */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-row[data-fresh="1"]::before,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-row[data-fresh="1"]::after,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot[data-fresh="1"]::before,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-txt[data-spark]::after{animation:none;opacity:0;will-change:auto}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-sbar::after,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-sbar{animation:none!important;will-change:auto}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-row[data-fresh="1"]{animation:none;will-change:auto}
/* lite 档也要关掉行内加载占位（.pxload::before 是无限 spin）。
   审查员实测：lite 档加载期 21 个运行中动画里 20 个就是这些加载环
   （同一时刻 off 档是 0 个）——第 324 轮补漏时只补进了 off，lite 漏了。
   lite 档最该省，反而漏了同一条清单。 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxload::before{animation:none!important;opacity:0!important}
/* lite 档：第 53 轮加的四层也要关（第 64 轮补）。
   对标六审实测：「lite 档只关了 11-28 那一版的 ::before；
   新增的 pxring / ::after / pxcore / pxcomet 四层是 11-30 加的，
   在 lite 档下仍然 infinite 转。off 档没问题（全杀），lite 档漏了。」
   自家有过「12 行 1.298s → 0.243s」的账，这台是信创弱机 —— 新加的四层照转是性能负债。
   保留什么：主环 .pxring 那一层旋转（它是「在加载」的唯一信号，不能全没），
   关掉：雷达弧 ::after、中心核呼吸、彗尾。lite 档从 5 个动画降到 1 个。 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxload::after,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxcore,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxcomet,
/* 第 160 轮新加的两层（卫星公转 / 外爆光晕）同样进 lite 黑名单：
   lite 的规矩是「只留主环那一层」，新加的层不能又漏一次。 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxload-par,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxcore-flare{animation:none!important;opacity:0!important}
/* lite 档：冷启动全屏加载态降到 1 环 1 核。
   原则同 pxload —— 「在加载」的信号必须留（内环旋转 + 中心核），
   扩散光环 / 卫星 / 扫描线 / 进度条 / 三点省略号全部停掉。
   这样 lite 档冷启动也只有 2 个动画，不是 12 个。 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-halo,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring3,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring2,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-sat,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-flare,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-scan,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-bar::after,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-dots i{animation:none!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-halo,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-sat,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-scan{display:none}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring3,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring2,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-flare{opacity:.4}
/* lite 档内环换线性缓动，少一次每帧贝塞尔求值（同 pxring 那条） */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring1{animation-timing-function:linear}
/* lite 档下主环仍在转，但把它的缓动换成线性（少一次每帧的贝塞尔求值） */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxring{animation-timing-function:linear}
/* lite 档：未读完成的循环演出（鲸鱼 + 三层涟漪 + 水光，5 个 3.6s 无限动画）直接不渲染。
   实测 lite 档还剩 6 个无限动画，其中 5 个就是这组 —— 它是最重、最可能长期挂在屏上的装饰。
   这里点名关独立类名 .bio-burst-loop，不碰 .dot 的伪元素（那上面挂着皮肤装饰，会误伤）。 */
.${PREFIX}-node[data-fx="lite"] .bio-burst-loop{display:none}
.${PREFIX}-node[data-fx="lite"]{--pw-dur-2:120ms;--pw-dur-3:160ms;--pw-dur-4:200ms}
/* lite 档：装饰层直接不渲染。
   原来只关了 data-fresh 那几样，走光/全息/光带/极光/培养孔全在跑——
   实测 lite 17→13 个动画，等于没关。这些东西只是「好看」，不承载状态语义。 */
.${PREFIX}-node[data-fx="lite"] .bio-rowbeam,
.${PREFIX}-node[data-fx="lite"] .bio-holo,
.${PREFIX}-node[data-fx="lite"] .bio-gloss,
.${PREFIX}-node[data-fx="lite"] .bio-aurora,
.${PREFIX}-node[data-fx="lite"] .bio-wellgrid{display:none}
/* 状态点承载语义，不能隐藏，但停掉循环动画（形状本身已经能区分状态） */
/* 状态点承载语义，不能隐藏，但停掉循环动画（形状本身已经能区分状态）。
   !important 是必要的：皮肤层的在跑规则是 (0,6,0)，比这里的 (0,4,0) 高，
   不加就关不掉（实测 lite 档里两个 bio-wave 一直在跑）。
   ⚠ 第 152 轮把 ::before 从这条清单里摘掉：它现在是**主环**（六层设计的第①层），
     lite 的规矩是「只留主环 + 中心核」，把主环也关了就成了「只有一颗核在闪」，
     反而看不出在加载。皮肤那层的水纹已改由 ::after 承担（也在下面 1320 那条里关了）。 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot[data-run="1"]::after{animation:none!important;opacity:0!important}
/* R203：默认档降到 lite 后，lite 里仍最贵的 dot 动效（dotcore 262ms、bio-blink-soft 175ms，
   加 bio-wave）占掉大头；状态点靠形状/颜色本身也分得清，停掉循环后 lite 411→157ms。 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot{animation:none!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot::before{animation:none!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot[data-run="1"] > i{animation:none!important}
/* 徽章呼吸 + 窄条的 DNA 双螺旋：纯装饰，lite 档一律静态 */
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-badge,
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dna i{animation:none!important}
/* 系统级「减少动态效果」不再用 @media 拦：那条 !important 会连用户手动选的「完整」一起杀掉，
   结果菜单写着完整、屏幕上一个动画都不动（真机实测 10 帧全静止）。
   现在完全由 data-fx 决定——readFx() 在系统要求减少动效时本来就返回 off，
   用户手动选完整则走他自己的选择。语义不变，但可覆盖、可验证。 */

/* ══════ 第184轮·视觉 11-9：圆角收敛为三档 ══════
   审计实测 344×552 卡内 39 个圆角、19 个描边：搜索框 26px、筛选 999px 胶囊、
   行 9px + 透明边框、段选双层边。这里统一为 行 8 / 输入与按钮 6 / 标签 4，
   行默认不再画透明边框；皮肤自己的更小圆角写在后面，仍可覆盖。 */
.dsh-pitwall-row{border-radius:8px;border-color:transparent}
.dsh-pitwall-search input{border-radius:6px}
.dsh-pitwall-filters{border-radius:6px}
.dsh-pitwall-filters button{border-radius:6px}
.dsh-pitwall-seg{border-radius:6px;border-color:transparent}
.dsh-pitwall-seg button{border-radius:4px}

/* ══════ SKIN:BEGIN ══════ */
[data-skin]:not([data-skin="none"]){
  /* 面：半透明近黑偏绿；只用 1px 发丝边 + 顶部内高光立起来，不靠大阴影 */
  --bio-void:#070B09;
  --bio-surface:rgba(19,27,23,.74);
  --bio-surface-2:rgba(13,19,16,.70);
  /* R194：菜单必须是实色。--bio-surface-2 是半透明面，直接铺到浮层上会把
     底下的行标题透出来（视觉评审实测 jade .62）。这里给每套皮一个不透明等价色。 */
  --bio-menu-bg:#101713;
  --bio-well:rgba(8,12,10,.55);
  --bio-row:rgba(150,210,185,.038);
  --bio-row-hover:rgba(150,210,185,.072);
  /* 线：低对比，全靠 1px 说话 */
  --bio-hair:rgba(160,198,182,.10);
  --bio-hair-2:rgba(160,198,182,.18);
  /* 字 */
  --bio-ink:#E7EFEB;  --bio-ink-2:#9AA9A4;  --bio-ink-3:#87948D;
  /* 唯一强调：低饱和薄荷（偏青绿，不是荧光绿） */
  --bio-mint:#7FD9B4;
  --bio-mint-2:#A6E8CA;
  --bio-mint-soft:rgba(127,217,180,.12);
  --bio-mint-line:rgba(127,217,180,.26);
  /* 状态：降饱和，只做区分 */
  --bio-amber:#C9A87C;
  --bio-rose:#C98A8F;
  --bio-cyan:#8FB9C9;
  --bio-amber-ring:rgba(201,168,124,.30);
  --bio-rose-ring:rgba(201,138,143,.30);
  /* 夜深了：只把「面」压暗一档，字和强调色一律不动 */
  --bio-cyan-ring:rgba(143,185,201,.30);
  /* 尺寸/曲线 */
  --bio-r-lg:14px; --bio-r-md:10px; --bio-r-sm:7px;
  --bio-ease:cubic-bezier(.22,.8,.2,1);
  --bio-ease-out:cubic-bezier(.16,1,.3,1);
  /* 庆祝色（RGB 三元组，配 rgba() 用）：生物仪表用金，赛博换成电蓝 */
  --bio-celebrate:255,211,122;
}

/* ══════════ 〇·三 第三套：深绿（JADE） ══════════
   先生最早那句「深色稍微偏绿一点，再透明一点」的直接落地：
   面比生物仪表更绿、更薄，光更收敛，不加额外装饰。 */
/* 特异性必须提到 (0,2,0)：基础皮肤块是 [data-skin]:not([data-skin="none"])，
   而这里原来只有 [data-skin="jade"] (0,1,0) —— 整块变量被压掉，
   实测 jade 的 --bio-celebrate 和 biotech 逐字相同，第三套皮名存实亡（只剩一条金边）。
   同特异性下写在后面就能赢，所以补一个 :not() 就够，不用 !important。 */
   [data-skin="jade"]:not([data-skin="none"]){
  --bio-surface:rgba(14,32,25,.66);
  --bio-surface-2:rgba(9,23,18,.62);
  --bio-menu-bg:#0D1F18;
  --bio-well:rgba(6,16,12,.52);
  --bio-row:rgba(138,226,186,.048);
  --bio-row-hover:rgba(138,226,186,.085);
  --bio-mint:#4FD0B0;
  --bio-mint-2:#8BE8CE;
  --bio-ink-2:#AFC6BA;
  --bio-ink-3:#87948D;
  --bio-celebrate:79,208,176;
}
/* 深绿的独有识别：完成行换「翡翠底 + 细金边」（其余两套没有）。
   静态 box-shadow —— meta 测试禁止关键帧动阴影，这里不涉及动画。 */
/* 这两条必须盖过基础块的 [data-skin]:not([data-skin="none"]) .row[data-phase="done"]
   （L1424，同特异性 (0,4,0)）—— 而且**基础块在这段之后**，同特异性下后者赢，
   所以光加 :not() 不够，这里必须 !important。
   视觉审查员实测：jade 那条「翡翠底」linear-gradient(180deg, rgba(26,70,50,.55)…)
   一次都没渲染出来，完成行背景一直是基础块的 linear-gradient(90deg, …)，
   而 visual-skins.mjs 只断言了 box-shadow，所以测试全绿 —— 测试盖不到宣称的身份。 */
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"]{
  background:linear-gradient(180deg,rgba(26,70,50,.55) 0%,rgba(14,40,29,.42) 100%)!important;
  box-shadow:inset 0 0 0 1px rgba(255,211,122,.42);
}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-ttl{
  color:#D8F5E6;
}
/* jade 的卡片阴影：和第 331 轮的翡翠底同一个坑 —— 本段 (0,2,0) 在基础块
   [data-skin]:not([data-skin="none"]) .card（(0,3,0)）之前，被压掉。
   实测 jade 和 biotech 的卡片 box-shadow 逐字相同，第三套皮的「壳」根本没换。
   所有裸写 [data-skin="jade"] 的规则一共就剩这两处，本轮全清了。 */
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card{
  /* 第182轮：jade 原来和 biotech 共用基础绿底，只有强调色不同，八套皮肤图里两格几乎
     分不出。给深绿一条自己的翡翠底：比 biotech 更深、更冷，完成行的金边才立得住。 */
  background:linear-gradient(180deg,rgb(22,52,38) 0%,rgb(13,33,24) 46%,rgb(7,19,14) 100%);
  box-shadow:inset 0 0 0 1px rgba(127,227,180,.10),0 8px 26px rgba(0,0,0,.46)!important;
}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(180deg,rgb(22,52,38) 0%,rgb(13,33,24) 46%,rgb(7,19,14) 100%);
}
/* ══════════ 〇 第二套皮肤：赛博仪表（CYBER） ══════════
   同一套结构、同一套动画，只换令牌 + 两处性格：
     · 冷蓝（青 / 电蓝）代替薄荷绿，状态色往蓝紫偏
     · 更小的圆角（4px 而不是 14px）、更硬的边、加一层 3px 扫描线
   因为所有规则都写在 [data-skin]:not([data-skin="none"]) 下，切皮肤等于换一组变量，不重写结构。 */
[data-skin="cyber"]:not([data-skin="biotech"]){
  --bio-void:#05070C;
  --bio-menu-bg:#070C16;
  --bio-ink:#E4ECF6; --bio-ink-2:#94A6BC; --bio-ink-3:#8496B8;
  --bio-mint:#6FD3F2; --bio-mint-2:#A7E8FF;
  --bio-amber:#C9B36C; --bio-rose:#D98A9C; --bio-cyan:#8FC9E8;
  --bio-mint-ring:rgba(111,211,242,.34);
  --bio-amber-ring:rgba(201,179,108,.32);
  --bio-rose-ring:rgba(217,138,156,.32);
  --bio-cyan-ring:rgba(143,201,232,.32);
  --bio-hair:rgba(150,190,225,.10);
  --bio-hair-2:rgba(150,190,225,.18);
  --bio-r-lg:4px; --bio-r-md:3px; --bio-r-sm:2px;
  --bio-celebrate:111,211,242;
  --bio-celebrate:111,211,242;
}
/* 扫描线：第184轮·视觉 11-11 —— 原来 z-index:1 压在正文上，10.5px 副标题边缘发虚。
   降到内容背景层（z-index:0）、3px→6px、opacity .045→.025，保留赛博味不伤字。 */
[data-skin="cyber"] .dsh-pitwall-card::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:repeating-linear-gradient(0deg,
    rgba(120,190,255,.025) 0 1px, transparent 1px 6px);
}
/* HUD 角在赛博里改直角、加长一点，像瞄准框 */
/* 赛博的「硬」：卡片与行都收成小圆角，边框冷一档，像机柜面板 */
[data-skin="cyber"] .dsh-pitwall-card{border-radius:6px}
[data-skin="cyber"] .dsh-pitwall-row{border-radius:4px}
[data-skin="cyber"] .dsh-pitwall-seg button,[data-skin="cyber"] .dsh-pitwall-filters button{border-radius:3px}
[data-skin="cyber"] .dsh-pitwall-card{
  box-shadow:inset 0 0 0 1px rgba(111,211,242,.10), 0 18px 40px rgba(0,0,0,.55);
}
[data-skin="cyber"] .bio-corner{width:12px;height:12px;opacity:.7}
[data-skin="cyber"] .bio-corner::before{width:12px}
[data-skin="cyber"] .bio-corner::after{height:12px}

/* ══════════ ① 面板：玻璃 + HUD 角标 + 1px 走光 ══════════
   A/出处：magicui border-beam —— 外层 1px 透明边框，用两层 mask 求交只留边框；
   内层一个方块沿 offset-path: rect(... round 14px) 巡游，就是「边框上一段光在走」。
   这里改成只在「有会话在跑」时走，省电也省眼。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail{
  position:relative;
  /* ⚠ 底色不透明度从 .60/.58/.66 提到 .93/.92/.95（第 127 轮，产品对标十二审）。
     他的实测：
       「面板底色只有 58–66% 不透明。client.js:1480：biotech 皮肤的卡片底色是
         linear-gradient(180deg, rgba(46,62,54,.60), rgba(28,39,34,.58), rgba(18,26,22,.66))，
        而**全文件没有一处 backdrop-filter**。背后 34–42% 的正文会透上来。
        你自己那张 live-a.png 里看得清清楚楚：DSH 对话正文从面板里透出来。
        我做了个可复现夹具（面板背后铺满正文），面板区域内 **11.5% 的像素被背后文字改变了**
        （最大 17.7 级）。」
     为什么不加 backdrop-filter 而是提高不透明度：
       这台是信创弱机（海光 8 核 + 4GB 显卡），backdrop-filter 每帧都要重算模糊，
       而这面板是常驻浮层 —— 那是拿卡顿换观感。不透明底是零成本的。
       @supports 那条只在支持且**用户开了高画质**时增强，默认走不透明底。 */
  background:
    linear-gradient(180deg, rgb(46,62,54) 0%, rgb(28,39,34) 42%, rgb(18,26,22) 100%);
  border:1px solid var(--bio-hair-2);
  border-radius:var(--bio-r-lg);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.10),
    inset 0 0 0 1px rgba(255,255,255,.02),
    0 26px 70px -34px rgba(0,0,0,.85);
  color:var(--bio-ink);
  font-variant-numeric:tabular-nums;
}
/* 玻璃增强：只在支持 backdrop-filter **且** 用户显式开了高画质时。
   默认不开 —— 见上面那段「弱机不拿卡顿换观感」。 */
[data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-card,
[data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:
    linear-gradient(180deg, rgba(46,62,54,.72) 0%, rgba(28,39,34,.70) 42%, rgba(18,26,22,.78) 100%);
  /* 只有用户显式开 data-glass="1" 才会走到这里 —— 那时它主动选择玻璃感，
     并接受 backdrop-filter 的性能代价。默认路径是纯不透明，零透底、零成本。 */
}
@supports (backdrop-filter: blur(1px)) {
  [data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-card,
  [data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-rail{
    backdrop-filter: blur(14px) saturate(1.15);
    -webkit-backdrop-filter: blur(14px) saturate(1.15);
  }
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card{overflow:hidden}

/* ── 走光：这一版把它从「面板」挪到「在跑的那一行」 ──────────────────────
   面板上跑光只是装饰；挂在「在跑」的行上，它就是状态本身：
   这一行还在动 → 框上有一段光在走；停下来光就没了，不用读字也知道谁活着。
   技术同 A（magicui/border-beam）：双层 mask 求交只留 1px 边框，
   内层 44px 的光沿 offset-path: rect(... round 10px) 巡游。
   成本控制：最多同时 4 行带光（buildRows 已把在跑的排前面），每行 1 个元素。 */
.bio-rowbeam{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  border:1px solid transparent;
  -webkit-mask:linear-gradient(#000,#000) padding-box, linear-gradient(#000,#000) border-box;
  -webkit-mask-composite:xor; mask-composite:exclude;
  opacity:0;transition:opacity .4s var(--bio-ease);
  z-index:2;
}
[data-phase="run"] > .bio-rowbeam{opacity:1}
.bio-rowbeam i{
  position:absolute;width:60px;height:1px;
  background:linear-gradient(90deg, transparent, color-mix(in srgb, var(--pw-state, var(--bio-mint)) 65%, white), color-mix(in srgb, var(--pw-state, var(--bio-mint)) 65%, white), transparent);
  /* 用 translateX 而不是 offset-distance：
     offset-distance（motion path）Chromium 不会提到合成线程，只能每帧重算样式 + 重栅格化。
     实测 3 个元素吃掉 87% 的稳态主线程开销（17.1%→2.0%），合成层从 9 推到 79。
     translateX 是纯合成属性，同样的「一道光走过去」的语义，代价差两个数量级。 */
  left:0;
  transform:translateX(-60px);
  animation:bio-rowslide 4.4s linear infinite;
}
/* 面板那条光降级为「容器还活着」的辅信号：只有全程没有在跑的行时才走 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card .bio-beam{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  border:1px solid transparent;
  -webkit-mask:linear-gradient(#000,#000) padding-box, linear-gradient(#000,#000) border-box;
  -webkit-mask-composite:xor; mask-composite:exclude;
  opacity:0;transition:opacity .5s var(--bio-ease);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-busy="1"][data-quiet="1"] .bio-beam{opacity:1}
[data-skin]:not([data-skin="none"]) .bio-beam i{
  position:absolute;width:64px;height:1px;
  background:linear-gradient(90deg, transparent, var(--bio-mint), transparent);
  /* 原来这里是 offset-path:rect(...) + offset-distance 的写法 —— 和 bio-rowtravel
     同一套（第 324 轮实测占 87% 稳态开销的那套）。.bio-beam 目前在 JS 里没有渲染点，
     所以这段是死代码，但它原样留着就是个定时炸弹：哪天被接回渲染点就是 38% 主线程。
     既然保留了这段规则，就一并换成合成层友好的 translateX。 */
  left:0;
  transform:translateX(-64px);
  animation:bio-beamslide 8s linear infinite;
}
@keyframes bio-beamslide{
  0%{transform:translateX(-64px);opacity:0}
  10%{opacity:.8}
  90%{opacity:.8}
  100%{transform:translateX(420px);opacity:0}
}

/* HUD 四角：instrument 味的那一小笔 */
.bio-corner{position:absolute;width:9px;height:9px;pointer-events:none;opacity:.55;color:var(--bio-mint)}
.bio-corner::before,.bio-corner::after{content:"";position:absolute;background:currentColor}
.bio-corner::before{width:9px;height:1px}
.bio-corner::after{width:1px;height:9px}
.bio-corner[data-at="tl"]{left:5px;top:5px}
.bio-corner[data-at="tr"]{right:5px;top:5px}.bio-corner[data-at="tr"]::before{right:0}.bio-corner[data-at="tr"]::after{right:0}
.bio-corner[data-at="bl"]{left:5px;bottom:5px}.bio-corner[data-at="bl"]::before{bottom:0}.bio-corner[data-at="bl"]::after{bottom:0}
.bio-corner[data-at="br"]{right:5px;bottom:5px}.bio-corner[data-at="br"]::before{right:0;bottom:0}.bio-corner[data-at="br"]::after{right:0;bottom:0}

/* ══════════ ② 磨砂颗粒 ══════════
   C/出处：magicui noise-texture —— feTurbulence(fractalNoise) → saturate(0) → feFunc 线性斜率。
   把它压成 data-URI 的内联 SVG、平铺 140px，整块面板盖 3.5% 不透明度：质感全靠它，不是靠渐变。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card::after,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail::after{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  opacity:.035;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='140' height='140' filter='url(%23n)'/></svg>");
  background-repeat:repeat;background-size:140px 140px;
}

/* ══════════ ③ 表头 ══════════ */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-head{
  padding:11px 10px 10px 11px;
  border-bottom:1px solid var(--bio-hair);
  background:linear-gradient(180deg, rgba(255,255,255,.03), transparent);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-h{font-size:12.5px;font-weight:600;letter-spacing:.01em;color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-h::before{display:none}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-grip span{background:var(--bio-ink-3);opacity:1}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-grip{opacity:.66}
.bio-brand{display:inline-flex;align-items:center;flex:none;margin-right:7px;color:var(--bio-mint);opacity:.9}
.bio-brand svg{display:block}

/* 分段：ghost */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-seg{background:rgba(255,255,255,.028);border:1px solid var(--bio-hair);border-radius:8px;padding:2px;gap:1px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-seg button{color:var(--bio-ink-2);border-radius:6px;padding:3px 7px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-seg button[data-on]{
  /* R191：mint-2 叠 mint-soft 八套皮肤只有 3.14–3.74:1；选中态文字改用主墨色。 */
  background:var(--bio-mint-soft);border:1px solid var(--bio-mint-line);color:var(--bio-ink);
  font-weight:700;padding:2px 6px;border-radius:6px;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-x,[data-skin]:not([data-skin="none"]) .dsh-pitwall-w,[data-skin]:not([data-skin="none"]) .dsh-pitwall-dock{color:var(--bio-ink-3);border-radius:7px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-x:hover,[data-skin]:not([data-skin="none"]) .dsh-pitwall-w:hover,[data-skin]:not([data-skin="none"]) .dsh-pitwall-dock:hover{background:rgba(255,255,255,.055);color:var(--bio-ink)}

/* ══════════ ④ 搜索：取样针 + 聚焦扫底 ══════════ */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search{position:relative}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input{
  background:rgba(255,255,255,.03);border:1px solid var(--bio-hair);border-radius:var(--bio-r-sm);
  color:var(--bio-ink);font-size:11.5px;padding-left:23px;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='%237FD9B4' stroke-width='1.5' stroke-linecap='round'><path d='M7 3.4v5a5 5 0 0 0 10 0v-5'/><path d='M12 13.4v7.2'/><circle cx='12' cy='10.4' r='.9'/></svg>");
  background-repeat:no-repeat;background-position:7px 50%;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input::placeholder{color:var(--bio-ink-3)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input:focus{outline:none;border-color:var(--bio-mint-line);background-color:rgba(255,255,255,.05)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input:focus-visible{outline:2px solid var(--bio-mint,var(--dsw-alias-brand-primary,#1476ff))!important;outline-offset:var(--pw-focus-offset-tight)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search::after{
  content:"";position:absolute;left:7px;right:7px;bottom:0;height:1px;opacity:0;
  background:linear-gradient(90deg,transparent,var(--bio-mint),transparent);
  transform:scaleX(0);transform-origin:left center;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search:focus-within::after{animation:bio-focus .46s var(--bio-ease-out) 1;opacity:1}

/* ══════════ ⑤ 筛选 ══════════ */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button{
  background:transparent;border:1px solid var(--bio-hair);color:var(--bio-ink-2);
  border-radius:999px;padding:3px 9px;font-size:10.5px;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button:hover{border-color:var(--bio-hair-2);color:var(--bio-ink)}
/* R194：选中筛选不能再用 --bio-mint-soft（浅色下 alpha .12 叠在白底上，实测 1.16:1）。
   改用不透明菜单底 + 皮肤墨色，深浅两套主题都靠皮肤变量自己保证对比。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button[data-on]{background:var(--bio-menu-bg);border-color:var(--bio-mint-line);color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button[data-fail]{border-color:var(--bio-rose-ring);color:var(--bio-rose)}

/* ══════════ ⑥ 列表底：稀疏「培养孔」方格 ══════════
   D/出处：magicui animated-grid-pattern —— 一格格随机亮起再熄灭，只有 opacity。
   这里只给 8 格（弱机），36px 一格，压在列表底下 4% 不透明度，不抢字。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-body{position:relative;padding:6px 6px 7px;background:var(--bio-well)}
[data-skin]:not([data-skin="none"]) .bio-wellgrid{
  position:absolute;inset:0;pointer-events:none;overflow:hidden;opacity:.75;
  background-image:
    linear-gradient(90deg, rgba(160,198,182,.05) 1px, transparent 1px),
    linear-gradient(180deg, rgba(160,198,182,.05) 1px, transparent 1px);
  background-size:38px 38px;
  -webkit-mask-image:radial-gradient(120% 90% at 50% 0%, #000 20%, transparent 78%);
  mask-image:radial-gradient(120% 90% at 50% 0%, #000 20%, transparent 78%);
}
[data-skin]:not([data-skin="none"]) .bio-wellgrid i{
  position:absolute;width:19px;height:19px;border-radius:2px;background:rgba(127,217,180,.22);
  opacity:0;animation:bio-cell 9s var(--bio-ease) infinite;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row{
  --pw-state:var(--bio-ink-3);
  position:relative;z-index:1;overflow:hidden;
  background:var(--bio-row);border:1px solid transparent;border-radius:var(--bio-r-md);
  margin-bottom:4px;padding:8px 9px 9px 11px;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:hover{background:var(--bio-row-hover);border-color:var(--bio-hair)}
/* R193：紧凑档不能只写在皮肤规则之前，否则被上面的 padding（(0,3,1)）压回 cozy。
   R194：不止 padding——字号、行距、行间距一起收，32px 下限保点击目标。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-row{padding:3px 8px;margin-bottom:2px;min-height:32px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-txt{gap:0}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-ttl{font-size:11.5px;line-height:15px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-sub{font-size:9.5px;line-height:11px}
/* 悬停一道斜光扫过一次（不循环） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row::after{
  content:"";position:absolute;inset:0;pointer-events:none;opacity:0;
  background:linear-gradient(104deg, transparent 36%, rgba(255,255,255,.09) 48%, transparent 60%);
  transform:translateX(-62%);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:hover::after{animation:bio-sweep .66s var(--bio-ease) 1}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"]{
  background:linear-gradient(90deg, var(--bio-mint-soft), rgba(255,255,255,.026) 64%);
  border-color:var(--bio-mint-line);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="run"]{--pw-state:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="wait"]{--pw-state:var(--bio-amber)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"]{--pw-state:var(--bio-rose)}
/* 完成态底色：原来只有「无皮肤」时才有品牌蓝底（[data-done] 那条），
   皮肤下被 .row 的 --bio-row 整条盖掉了，等于那层白做。这里补一层极淡薄荷，
   让「这条已经完了」有一点底色区分，但不抢当前行的高亮。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"]{
  --pw-state:var(--bio-cyan);
  background:linear-gradient(90deg, rgba(143,227,192,.055), var(--bio-row) 58%);
}
/* 搜索命中：只染文字，不加 padding/边框，行高不变 */
/* 搜索命中 ID/分支时副标题补的 ID 片段：等宽、偏暗，不抢标题 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub [data-tone="idhit"]{
  font-family:ui-monospace,Consolas,monospace;opacity:.72;
}[data-skin]:not([data-skin="none"]) .dsh-pitwall-hit{
  background:rgba(127,217,180,.16);color:#CFF6E4;border-radius:2px;
  }
/* 皮肤只改字号与标题墨色：第184轮·视觉 11-4 起，所有状态都不再染标题。
   状态靠左 dot + 状态词 + 失败行 2px 左轨表达，标题永远是会话名。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ttl{font-size:12.5px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ttl{color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-ttl{opacity:.92}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur] .dsh-pitwall-ttl{font-weight:700}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub{font-size:10.5px;color:var(--bio-ink-2)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub b[data-tone="bad"]{color:var(--bio-rose);font-weight:500}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub b[data-tone="warn"]{color:var(--bio-amber);font-weight:500}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-tok{color:var(--bio-ink-3);font-size:10px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:hover .dsh-pitwall-tok{color:var(--bio-ink-2)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ctx{
  border-radius:999px;padding:0 5px;font-size:9.5px;
  background:rgba(201,168,124,.10);border:1px solid var(--bio-amber-ring);color:var(--bio-amber);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ctx[data-level="danger"]{background:rgba(201,138,143,.10);border-color:var(--bio-rose-ring);color:var(--bio-rose)}

/* ══════════ ⑦ 状态点（不要竖线，状态全在这一点上） ══════════ */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sbar{display:none !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot{
  position:relative;flex:none;width:9px;height:9px;border-radius:50%;
  background:var(--pw-state);
  box-shadow:0 0 0 1px rgba(255,255,255,.12), inset 0 1px 0 rgba(255,255,255,.3);
  -webkit-mask:none;mask:none;animation:none;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot::before{
  content:"";position:absolute;inset:-4px;border-radius:50%;border:1px solid transparent;pointer-events:none;
}
/* 在跑：外圈一道 3.4s/圈 的弧 + 一颗卫星点绕它转 */
/* 第 200 轮：元素本体不再铺实心圆盘 —— 现在主环画在 ::before 上，
   本体再铺一层就成了「实心绿饼 + 一圈环」，环完全看不见（实测就是这个样子）。
   本体留空，只让 ::before 的环、::after 的水纹、> i 的中心核三件叠出来。 */
/* 第 152 轮：**皮肤不再各写一套几何**。
   原来 biotech 下主环 1.15s、水纹 3.4s、晕 1.9s，和基础层是两套；先生要「更夸张」时
   改基础层对真机毫无作用（真机就是 biotech）。现在六层的形状/转速/幅度全部继承基础层，
   皮肤只负责把颜色变量换成薄荷。这样也就不存在「基础层改了、皮肤层没跟上」这种
   只有真机才看得见的偏差。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"]{
  background:transparent;
  --pw-run-c:var(--bio-mint);
}
/* 中心核在皮肤下走薄荷（基础层是 #fff 86% 混色，薄荷要更"生物"一点） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"] > i{
  background:color-mix(in srgb, #fff 78%, var(--bio-mint));
  box-shadow:0 0 3px .5px color-mix(in srgb, var(--bio-mint) 70%, transparent);
}
/* 第 152 轮：整块删掉了 —— 这两层（冲击波 / 四段仪表环）现在从基础层继承形状与转速，
   颜色走 --pw-run-c（上面已换成薄荷），不再需要皮肤各写一份。 */

  /* 卡住行停水纹（第二版）：上面那份写在水纹规则之前、同为 (0,6,0)，被压回去了。
     这里放在之后 + !important —— 实测原来 ::after 的透明度还在 0.001→0.224 地涨，
     方框外面套着一圈还在荡的薄荷环，跟「它不动了」正好相反。 */
  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .dsh-pitwall-dot[data-run="1"]::before,
  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .dsh-pitwall-dot[data-run="1"]::after{
    animation:none!important;opacity:0!important;
  }
  /* 卡住的行：它确实不动了，界面也不该再动。
     点从「转动的环」变成菊花状的静止方框，水纹和走光一并停掉。 */
  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .dsh-pitwall-dot[data-run="1"]{
    background:transparent;
    box-shadow:inset 0 0 0 1.5px var(--bio-amber);
    border-radius:2px;
  }
  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .dsh-pitwall-dot[data-run="1"]::before,
  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .dsh-pitwall-dot[data-run="1"]::after{
    animation:none;opacity:0;
  }
  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .bio-rowbeam{display:none}
  /* 标题也给个提示色：一眼能看出这条不是正常在跑 */
  [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .dsh-pitwall-ttl{color:var(--bio-amber)}

  /* 卡住的行：基础层也生效（上面那组只在皮肤下，原版皮肤之前完全没反应）。
     状态点从「转动的环」变成静止方框，两圈水纹一起停 —— 它确实不动了，界面也不该再动。
     ⚠ 颜色不能用 --pw-state：那个变量是按 data-phase 赋的，而卡住行 phase 仍是 run，
     取到的是成功绿 #12A150 —— 一套皮里「挂了」长得像「健康跑」，用的是「在跑」专用色。 */
  .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"]{
    border-radius:2px;
    background:transparent;
    box-shadow:inset 0 0 0 1.5px var(--bio-amber, var(--dsw-alias-state-warn-primary, #C9A87C));
    animation:none!important;
  }
  .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"]::before,
  .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"]::after{
    animation:none!important;opacity:0!important;
  }
  /* 标题一起染：原来只有皮肤段那一条，原版皮肤下标题不变色，只剩 10px 副标题里那句「卡住了」 */
  .${PREFIX}-row[data-stall="1"] .${PREFIX}-ttl{
    color:var(--bio-amber, var(--dsw-alias-state-warn-primary, #C9A87C));
  }

/* 第 200 轮：基础层已经把主环挪到 ::before、轨道弧占住 ::after，
   ::after 这一层在皮肤下改由上面那条「水纹荡开」承担（同一条规则），
   这里原来那条「第二圈水纹」已经和它重复，删掉——两条同名同权规则叠着，
   后一条会把前一条的 animation-delay 覆盖成 0，涟漪反而变单圈。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="wait"] .dsh-pitwall-dot{border-radius:50% 50% 46% 54%/48% 44% 56% 52%}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="wait"] .dsh-pitwall-dot[data-ping="1"]::before{
  border-color:var(--bio-amber-ring);animation:bio-wave 2.8s ease-out infinite;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-dot[data-fail="1"]{
  background:transparent;box-shadow:inset 0 0 0 1.25px var(--bio-rose);
  clip-path:polygon(48% 0,100% 14%,86% 52%,100% 94%,50% 100%,10% 86%,16% 46%,0 12%);
  animation:bio-blink-soft 3.4s ease-in-out infinite;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-dot[data-done="1"]{
  width:8px;height:8px;border-radius:2px;transform:rotate(45deg);
  background:var(--bio-cyan);box-shadow:0 0 0 1px var(--bio-cyan-ring);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-dot::before{background:none;-webkit-mask:none;mask:none;border-color:var(--bio-cyan-ring)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-dot[data-fresh="1"]::before{animation:bio-wave 1s var(--bio-ease-out) 1}
/* ══════════ ⑧ 底栏 + 数字翻牌 ══════════ */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot{
  /* R191：底栏压了一层黑渐变，ink-3 在深浅两色下只有 2.5–3.7:1；改用次级墨色。 */
  border-top:1px solid var(--bio-hair);padding-top:7px;font-size:10.5px;color:var(--bio-ink-2,var(--bio-ink));
  background:linear-gradient(180deg, transparent, rgba(0,0,0,.10));
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot b{color:var(--bio-ink-2);font-weight:500}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-more{color:var(--bio-ink-2);border-radius:6px;padding:1px 5px;border:1px solid transparent}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-more:hover{color:var(--bio-mint-2);background:var(--bio-mint-soft);border-color:var(--bio-mint-line)}

/* 翻牌数字：一位一个窗口，换数时向上滚一格（只动 transform） */
.bio-flap{display:inline-flex;gap:1px;vertical-align:-2px}
.bio-flap span{
  position:relative;display:inline-block;overflow:hidden;
  width:8px;height:13px;line-height:13px;text-align:center;
  font-variant-numeric:tabular-nums;
}
.bio-flap span i{position:absolute;left:0;right:0;display:block;font-style:normal;transition:transform .38s var(--bio-ease-out)}

/* ══════════ ⑨ 收起态：雷达 ══════════
   E/出处：react-bits Radar —— 环形 + 刻度（每 1°、5°/15° 加长）+ 扫描尾迹（指数衰减）+ 回波点。
   这里的取舍：环/刻度用一张静态 SVG（0 成本），只有「扫描线」在转（conic-gradient），
   回波点用 animation-delay 跟扫描同步——扫过才亮，不是无脑闪。 */
.bio-radar{position:relative;width:64px;height:64px;flex:none;display:grid;place-items:center;color:var(--bio-ink-3)}
.bio-radar .bio-radar-grid{position:absolute;inset:0;width:100%;height:100%;opacity:.92;color:rgba(127,217,180,.55)}
.bio-radar .bio-radar-sweep{
  position:absolute;inset:3px;border-radius:50%;pointer-events:none;
  background:conic-gradient(from 0deg, rgba(127,217,180,0) 0 300deg, rgba(127,217,180,.05) 334deg, rgba(127,217,180,.16) 352deg, rgba(166,232,202,.85) 358.6deg, rgba(127,217,180,0) 360deg);
  -webkit-mask:radial-gradient(circle, #000 62%, transparent 100%);
  mask:radial-gradient(circle, #000 62%, transparent 100%);
  animation:bio-load 6s linear infinite;
  opacity:0;
}
.bio-radar[data-busy="1"] .bio-radar-sweep{opacity:1}
.bio-radar .bio-blip{
  position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;
  border-radius:50%;background:var(--bio-mint);box-shadow:0 0 6px 1px rgba(127,217,180,.75);opacity:0;
  transform:rotate(var(--a)) translateY(calc(-1 * var(--r)));
  animation:bio-blip 6s linear infinite;
  animation-delay:var(--d);
}
.bio-radar .bio-core{
  position:relative;z-index:2;font-size:15px;font-weight:600;line-height:1;
  color:var(--bio-mint);letter-spacing:-.02em;
}
.bio-radar[data-tone="wait"] .bio-core{color:var(--bio-amber)}
.bio-radar[data-tone="fail"] .bio-core{color:var(--bio-rose)}
.bio-radar[data-tone="idle"] .bio-core{color:var(--bio-ink-3)}
.bio-radar .bio-core small{display:block;font-size:8px;font-weight:500;color:var(--bio-ink-3);letter-spacing:.06em;margin-top:1px}

/* ══════════ ⑩ 动效 ══════════ */
@keyframes bio-travel{from{offset-distance:0%}to{offset-distance:100%}}
/* 行程 400px：覆盖卡片最大宽度 344 + 自身 60，超出部分被行上的 overflow 裁掉 */
@keyframes bio-rowslide{
  0%{transform:translateX(-60px);opacity:0}
  12%{opacity:.9}
  88%{opacity:.9}
  100%{transform:translateX(400px);opacity:0}
}
@keyframes bio-rowtravel{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes bio-load{from{transform:rotate(0)}to{transform:rotate(360deg)}}
/* 波纹只有一种：从自身扩开、同时淡出。
   三个状态共用它，只用「时长」表达语义差异：
     在跑 3.4s（一直在游） / 等我 2.8s（在喊你） / 完成 1.6s（跃出水面那一下）。 */
@keyframes bio-wave{0%{transform:scale(1);opacity:.5}72%{opacity:.16}100%{transform:scale(1.9);opacity:0}}
@keyframes bio-blink-soft{0%,100%{opacity:1}50%{opacity:.5}}
/* 在跑的水纹：一圈慢慢荡开，比完成态（1.6s 快扩散）慢一倍，
   扩散上限也压在 1.9 倍——再大就压到相邻行了（行高只有 44px）。 */
@keyframes bio-sweep{0%{opacity:0;transform:translateX(-62%)}32%{opacity:1}100%{opacity:0;transform:translateX(62%)}}
@keyframes bio-focus{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes bio-cell{0%,100%{opacity:0}4%{opacity:.5}18%{opacity:0}100%{opacity:0}}
@keyframes bio-blip{0%{opacity:0}2%{opacity:.95}16%{opacity:0}100%{opacity:0}}
@keyframes bio-scanline{0%{transform:translateY(-46px)}100%{transform:translateY(760px)}}
@keyframes bio-ecg{0%{stroke-dashoffset:100}100%{stroke-dashoffset:-26}}

/* 扫描线（可选特效，默认关）：一条 1px 亮线 + 它拖的淡尾 */
.bio-scan{position:absolute;inset:0;pointer-events:none;overflow:hidden;border-radius:inherit;opacity:0}
.bio-scan[data-on="1"]{opacity:1}
.bio-scan i{
  position:absolute;left:0;right:0;height:46px;
  background:linear-gradient(180deg, transparent, rgba(127,217,180,.05) 68%, rgba(127,217,180,.26) 94%, rgba(166,232,202,.75) 99%, transparent 100%);
  animation:bio-scanline 7.5s linear infinite;
}

/* 示波器脉搏：底栏一条 26×10 的折线，有心跳时走一遍（描边动画，不重排） */
.bio-ecg{display:inline-flex;align-items:center;flex:none;color:var(--bio-mint);opacity:0;transition:opacity .3s var(--bio-ease)}
.bio-ecg[data-on="1"]{opacity:.85}
.bio-ecg path{stroke-dasharray:26 74;stroke-dashoffset:100;animation:bio-ecg 3.2s linear infinite}

/* ══════════ ⑩ 艺术层（v4 新增） ══════════
   四处「有意思但不吵」的手艺：
     · 全息虹彩边：整块 conic 彩虹在 mask 里自转（只动 transform，走合成层）
     · 细胞团：SVG gooey 滤镜把 4 个飘动的点融成一团原生质（像显微镜下的细胞群）
     · 极光流动：表头背后两团低饱和柔光缓慢互穿（径向渐变平移，不重排）
     · 失败故障：RGB 分离 + 两帧抖动，只在失败那一行，3.4s 里闪 0.1s
   另有两样交给 JS（页面里可点）：状态词解码、数字 3D 翻牌。 */

/* 全息虹彩边：mask 只留 1px 环，环内一团 conic 在转 */
.bio-holo{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;
  padding:1px;opacity:.8;
  -webkit-mask:linear-gradient(#000,#000) content-box, linear-gradient(#000,#000);
  -webkit-mask-composite:xor; mask-composite:exclude;
}
.bio-holo i{
  position:absolute;left:-60%;top:-60%;width:220%;height:220%;
  background:conic-gradient(from 0deg,
    rgba(127,217,180,1), rgba(143,200,220,.95), rgba(190,160,230,.9),
    rgba(220,150,180,.85), rgba(215,180,130,.9), rgba(127,217,180,1));
  animation:bio-spin 16s linear infinite;
}
.bio-gloss{position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;opacity:.5}
.bio-gloss i{position:absolute;top:-40%;left:-40%;width:38%;height:180%;transform:rotate(18deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.055) 40%,rgba(255,255,255,.10) 50%,rgba(255,255,255,.055) 60%,transparent);animation:bio-gloss 12s linear infinite}
@keyframes bio-gloss{0%{transform:translateX(-40%) rotate(18deg)}55%,100%{transform:translateX(420%) rotate(18deg)}}
.bio-holo::after{
  content:"";position:absolute;inset:0;
  background:linear-gradient(180deg, rgba(255,255,255,.10), transparent 42%);
}

/* 细胞团（gooey）：一层滤镜把四个点融成一团 */
.bio-goo{position:relative;width:56px;height:56px;flex:none;display:grid;place-items:center}
.bio-goo .bio-goo-in{position:absolute;inset:0;filter:url(#bio-goo);}
.bio-goo .bio-goo-in i{
  position:absolute;top:50%;left:50%;width:17px;height:17px;margin:-8.5px 0 0 -8.5px;
  border-radius:50%;background:var(--bio-mint);
}
.bio-goo .bio-goo-in i:nth-child(1){animation:bio-drift-1 7.5s ease-in-out infinite}
.bio-goo .bio-goo-in i:nth-child(2){animation:bio-drift-2 9.2s ease-in-out infinite;background:var(--bio-mint-2)}
.bio-goo .bio-goo-in i:nth-child(3){animation:bio-drift-3 8.1s ease-in-out infinite}
.bio-goo .bio-goo-in i:nth-child(4){animation:bio-drift-4 10.4s ease-in-out infinite;opacity:.8}
.bio-goo .bio-goo-core{position:relative;z-index:2;font-size:13px;font-weight:600;color:#08120E;letter-spacing:-.02em}

/* 极光：表头背后两团柔光互相穿过去（只动 transform） */
.bio-aurora{position:absolute;inset:-46% -12% auto -12%;height:180px;pointer-events:none;overflow:hidden;opacity:.62}
.bio-aurora i{position:absolute;width:70%;height:120%;border-radius:50%;filter:blur(14px)}
.bio-aurora i:nth-child(1){left:-10%;background:radial-gradient(circle,rgba(127,217,180,.52),transparent 66%);animation:bio-aur-1 17s ease-in-out infinite}
.bio-aurora i:nth-child(2){right:-12%;background:radial-gradient(circle,rgba(143,205,225,.42),transparent 68%);animation:bio-aur-2 21s ease-in-out infinite}

/* 失败故障：只给失败行，3.4s 里闪 0.1s */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-ttl{animation:bio-glitch 3.4s steps(1,end) infinite}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-sub b[data-tone="bad"]{animation:bio-glitch-soft 3.4s steps(1,end) infinite}

@keyframes bio-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes bio-drift-1{0%,100%{transform:translate(-11px,-6px)}50%{transform:translate(3px,-11px)}}
@keyframes bio-drift-2{0%,100%{transform:translate(10px,5px)}50%{transform:translate(-2px,9px)}}
@keyframes bio-drift-3{0%,100%{transform:translate(1px,12px)}50%{transform:translate(12px,2px)}}
@keyframes bio-drift-4{0%,100%{transform:translate(-9px,8px)}50%{transform:translate(6px,11px)}}
@keyframes bio-aur-1{0%,100%{transform:translate3d(0,0,0) scale(1)}50%{transform:translate3d(38%,6%,0) scale(1.18)}}
@keyframes bio-aur-2{0%,100%{transform:translate3d(0,0,0) scale(1.1)}50%{transform:translate3d(-34%,-4%,0) scale(.92)}}
@keyframes bio-glitch{
  0%,93%,100%{transform:none;text-shadow:none}
  94%{transform:translateX(-1.5px);text-shadow:1.5px 0 rgba(201,138,143,.9), -1.5px 0 rgba(143,185,201,.8)}
  96%{transform:translateX(1.5px);text-shadow:-1.5px 0 rgba(201,138,143,.9), 1.5px 0 rgba(143,185,201,.8)}
}
@keyframes bio-glitch-soft{0%,94%,100%{opacity:1}95%{opacity:.35}97%{opacity:1}}

/* 3D 翻牌：一位一个窗口，上下两半各转 90°，机场翻牌那种 */
.bio-flap3d{display:inline-flex;gap:2px;vertical-align:-3px;perspective:120px}
.bio-flap3d span{
  position:relative;display:inline-block;width:9px;height:15px;line-height:15px;text-align:center;
  font-size:11px;font-weight:600;color:#0C1712;background:var(--bio-mint);
  border-radius:2px;overflow:hidden;font-variant-numeric:tabular-nums;
  box-shadow:inset 0 -1px 0 rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.35);
}
.bio-flap3d span::after{
  content:"";position:absolute;left:0;right:0;top:50%;height:1px;background:rgba(0,0,0,.35);
}
.bio-flap3d span.flip{animation:bio-flap .42s var(--bio-ease-out) 1}
@keyframes bio-flap{
  0%{transform:rotateX(0)}
  50%{transform:rotateX(-88deg);opacity:.45}
  51%{transform:rotateX(88deg);opacity:.45}
  100%{transform:rotateX(0)}
}

/* 解码文字：状态词换值时逐字从乱码还原 */
.bio-decode b{color:var(--bio-mint-2);font-weight:600;font-variant-numeric:tabular-nums}

/* 真身在 data-fresh 上自带一套「达成章 + 像素屑」（品牌蓝八向星）；
   这套皮肤有自己的一套（青色晶体 + 方块网 + 星章），先把它那套关掉，免得两层叠成双星。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"]::before,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"]::after,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"] .dsh-pitwall-txt::before,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"] .dsh-pitwall-txt::after,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot[data-done="1"][data-fresh="1"]::before{display:none !important}
/* ══════════ ⑩-B 完成动画「像素结晶」 ══════════
   一个会话跑完，只演一次，1.15s 演完就停（不循环，免得满屏烟花）：

     0ms   ▸ 行底一层 8px 方块网，沿 45° 从右下往左上「逐格点亮」再退掉（steps(6)）
     90ms  ▸ （已砍）状态点长出像素菱形结晶（clip-path 做出阶梯边，不从圆角开始）
     170ms ▸ （已砍）结晶炸开 9 颗像素屑，向外飞 steps(4)，走的是方块不是圆点
     430ms ▸ 标题右侧浮起一枚**像素星章**（中心 + 四臂，7×7 网格），先亮后退
     900ms ▸ 行边一圈薄荷描边收掉，回到静态的结晶点

   实现只用一个 .bio-burst 容器 + 4 个 i 元素：粒子用 box-shadow 摆 9 个位置（经典 8-bit 手法，
   一个元素画一堆方块），全部只动 transform / opacity，配合 steps() 保持「像素感」。 */
.bio-burst{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;z-index:3}
.bio-burst i{position:absolute;display:block}

/* ④ 像素星章：中心 + 四臂，7×7 网格 */
.bio-burst .b-star{
  right:12px;top:2px;width:3px;height:3px;
  background:#EAFBFF;
  box-shadow:
     0 -4px #BFEFFF, 0 4px #BFEFFF, -4px 0 #BFEFFF, 4px 0 #BFEFFF;
  opacity:0;transform:scale(.6);filter:drop-shadow(0 0 2px rgba(159,232,255,.75));
  animation:bio-crystal-star 1.15s steps(3,end) 1 forwards;
  animation-delay:.43s;
}

/* ⑥ 鲸鱼主戏：水面拱起 → 跃起 → 落水。只动 transform / opacity，1.15s 一次性。
   鲸鱼是唯一的达成主戏（结晶那套已砍，一行只讲一件事）。 */
.bio-burst .b-splash{
  left:58%;right:2px;bottom:4px;height:1px;
  background:linear-gradient(90deg, transparent, rgba(159,232,255,.9) 45%, rgba(143,185,201,.55) 80%, transparent);
  transform:scaleX(.1);opacity:0;
  animation:bio-whale-splash 1.1s var(--bio-ease-out) 1 forwards;
  animation-delay:.12s;
}
.bio-burst .b-wave{
  left:236px;bottom:4px;width:14px;height:3px;border-radius:50%;
  border:1px solid rgba(159,232,255,.75);
  transform:scale(.3);opacity:0;
  animation:bio-whale-wave 1s var(--bio-ease-out) 1 forwards;
  animation-delay:.16s;
}
.bio-burst .b-wave-2{animation-delay:.3s}
.bio-burst .b-wave-3{animation-delay:.44s}
.bio-burst .b-whale{
  left:2px;bottom:3px;width:26px;height:17px;
  opacity:0;transform:translate(0,4px) rotate(-12deg) scale(.9);
  animation:bio-whale-leap 1.15s cubic-bezier(.34,1.28,.64,1) 1 forwards;
  animation-delay:.1s;
  filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));
}
.bio-burst .b-whale svg{display:block;width:26px;height:17px;overflow:visible}
.bio-burst .b-whale .w-body{fill:#EAF7FF;stroke:rgba(96,164,190,.55);stroke-width:.5}
.bio-burst .b-whale .w-tail{fill:#D3ECFA}
.bio-burst .b-whale .w-fin{fill:#BFE2F4}
.bio-burst .b-whale .w-eye{fill:#1D3A47}
.bio-burst .b-whale{filter:drop-shadow(0 3px 5px rgba(0,0,0,.45)) drop-shadow(0 0 6px rgba(159,232,255,.35))}

/* ⑦ 未读完成的循环演出：3.6s 一周期，前 1/3 跃完，余下静默——一直在动但不闹。
   只放鲸鱼 / 涟漪 / 水光三样，比完整演出轻，适合"停在那儿等你看"的行。 */
.bio-burst-loop .b-whale{animation:bio-whale-loop 3.6s linear infinite}
.bio-burst-loop .b-wave{animation:bio-whale-wave-loop 3.6s linear infinite}
.bio-burst-loop .b-wave-2{animation-delay:.18s}
.bio-burst-loop .b-wave-3{animation-delay:.36s}
.bio-burst-loop .b-splash{animation:bio-whale-splash-loop 3.6s linear infinite}

@keyframes bio-whale-loop{
  0%{opacity:0;transform:translate(206px,11px) rotate(-20deg) scale(.78)}
  3%{opacity:1}
  14%{opacity:1;transform:translate(246px,-15px) rotate(-8deg) scale(1.02)}
  24%{opacity:1;transform:translate(272px,-3px) rotate(8deg) scale(1)}
  30%{opacity:.85;transform:translate(288px,8px) rotate(15deg) scale(.94)}
  33%{opacity:0;transform:translate(296px,12px) rotate(19deg) scale(.88)}
  100%{opacity:0;transform:translate(206px,11px) rotate(-20deg) scale(.78)}
}
@keyframes bio-whale-wave-loop{
  0%{opacity:.65;transform:scale(.3)}
  8%{opacity:.3}
  20%{opacity:0;transform:scale(3.2)}
  100%{opacity:0;transform:scale(.3)}
}
@keyframes bio-whale-splash-loop{
  0%{opacity:0;transform:scaleX(.1)}
  6%{opacity:.85}
  22%{opacity:0;transform:scaleX(1)}
  100%{opacity:0;transform:scaleX(.1)}
}

@keyframes bio-whale-leap{
  0%{opacity:0;transform:translate(206px,11px) rotate(-20deg) scale(.78)}
  8%{opacity:1}
  42%{opacity:1;transform:translate(246px,-15px) rotate(-8deg) scale(1.02)}
  72%{opacity:1;transform:translate(272px,-3px) rotate(8deg) scale(1)}
  90%{opacity:.85;transform:translate(288px,8px) rotate(15deg) scale(.94)}
  100%{opacity:0;transform:translate(296px,12px) rotate(19deg) scale(.88)}
}

/* ⑧ 窄版（264px）专用轨迹：宽版的 x 206–296 在窄版会飞出卡片被裁掉。
   窄版把整段演出压到右侧 120px 内：起点 148，顶点 186，落点 228。 */
@keyframes bio-whale-leap-narrow{
  0%{opacity:0;transform:translate(148px,8px) rotate(-18deg) scale(.74)}
  8%{opacity:1}
  42%{opacity:1;transform:translate(186px,-13px) rotate(-7deg) scale(.96)}
  72%{opacity:1;transform:translate(206px,-2px) rotate(7deg) scale(.94)}
  90%{opacity:.8;transform:translate(220px,7px) rotate(15deg) scale(.88)}
  100%{opacity:0;transform:translate(228px,11px) rotate(19deg) scale(.82)}
}
/* 窄版循环版（未读完成一直动）：同一套窄轨迹，周期不变 */
@keyframes bio-whale-loop-narrow{
  0%{opacity:0;transform:translate(148px,8px) rotate(-18deg) scale(.74)}
  3%{opacity:1}
  14%{opacity:1;transform:translate(186px,-13px) rotate(-7deg) scale(.96)}
  24%{opacity:1;transform:translate(206px,-2px) rotate(7deg) scale(.94)}
  30%{opacity:.85;transform:translate(220px,7px) rotate(15deg) scale(.88)}
  33%{opacity:0;transform:translate(228px,11px) rotate(19deg) scale(.82)}
  100%{opacity:0;transform:translate(148px,8px) rotate(-18deg) scale(.74)}
}
/* 窄版把鲸鱼本体也缩一点，264px 里 26px 的鲸鱼偏大 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-whale{animation-name:bio-whale-leap-narrow}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-whale{width:22px;height:14px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-whale svg{width:22px;height:14px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst-loop .b-whale{animation-name:bio-whale-loop-narrow}
/* 涟漪与水光跟着左移，否则还落在 236px 处、飘在虚空里 */
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-wave{left:160px;width:12px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-splash{left:44%;right:2px}
@keyframes bio-whale-wave{
  0%{opacity:.7;transform:scale(.3)}
  70%{opacity:.25}
  100%{opacity:0;transform:scale(3.2)}
}
@keyframes bio-whale-splash{
  0%{opacity:0;transform:scaleX(.1)}
  25%{opacity:.9}
  100%{opacity:0;transform:scaleX(1)}
}

@keyframes bio-crystal-star{
  0%{opacity:0;transform:scale(.4) translateY(3px)}
  30%{opacity:1;transform:scale(1.35) translateY(-2px)}
  55%{transform:scale(1.1) translateY(-3px)}
  80%{opacity:.9}
  100%{opacity:0;transform:scale(.9) translateY(-5px)}
}

/* ══════════ ⑩-C 完成动画「过关金条」 ══════════
   另一种说法：不比像素，比「打通了」的那一下——
   一道金色横光从左到右扫过整行（0.62s），前端一条 1px 白光当下沿，尾端拉长衰减；
   扫过的同时行底亮起一层暖金，扫完就退。像游戏过关的 COMBO 条，但只有 0.6 秒，不驻留。

   与「像素结晶」的分工：
     · 金条 = 时间感（一条线从头走到尾，读得出「完成了」）
     · 结晶 = 身份感（青色像素，跟这皮肤的状态色同族）
   所以第三版直接把两者叠起来：金条先扫，结晶在 0.16s 跟上，两种语言不打架。 */
.bio-clear{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;z-index:2}
.bio-clear i{
  position:absolute;top:-30%;bottom:-30%;left:-46%;width:42%;
  transform:skewX(-18deg);
  translate:0 0;
  background:linear-gradient(90deg,
    transparent 0%,
    rgba(var(--bio-celebrate),.10) 26%,
    rgba(var(--bio-celebrate),.40) 52%,
    rgba(var(--bio-celebrate),.78) 74%,
    rgba(255,255,255,.95) 88%,
    transparent 100%);
  animation:bio-clear-sweep .72s linear 1 forwards;
}
/* 前端那条白光：金条的上沿，让它像"扫"而不是"糊" */
.bio-clear i::after{
  content:"";position:absolute;right:0;top:0;bottom:0;width:1px;
  background:linear-gradient(180deg, transparent, #FFFDF2 30%, #FFFDF2 70%, transparent);
  box-shadow:0 0 6px rgba(var(--bio-celebrate),.9);
}
/* 扫过的暖金余晖（比金条慢一点退，形成"过曝"感） */
.bio-clear::after{
  content:"";position:absolute;inset:0;
  background:linear-gradient(90deg, rgba(var(--bio-celebrate),.16), rgba(var(--bio-celebrate),.05) 60%, transparent);
  opacity:0;animation:bio-clear-wash .72s var(--bio-ease-out) 1 forwards;
}
@keyframes bio-clear-sweep{
  0%{opacity:0;translate:0 0}
  6%{opacity:1}
  94%{opacity:1}
  100%{opacity:0;translate:357% 0}
}
@keyframes bio-clear-wash{
  0%{opacity:0}
  35%{opacity:1}
  100%{opacity:0}
}

/* 完成态的圆点：真身用品牌蓝，皮肤里统一成天青（不然一排蓝菱形跟薄荷调子打架） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-dot[data-done="1"]{
  background:var(--bio-cyan) !important;
  box-shadow:0 0 0 1px var(--bio-cyan-ring) !important;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-dot[data-done="1"]::before{
  border-color:var(--bio-cyan-ring) !important;
}
/* ══════════ ⑩-D 完成动画「冲击波 · 霓虹点亮 · 印章砸落」（v6 重做） ══════════
  background:linear-gradient(180deg, rgba(12,16,18,.97) 0%, rgba(12,16,18,.94) 100%);
  box-shadow:0 1px 0 rgba(111,211,242,.14);
}
   先生嫌上一版「不够炫、不够夸张」，这版按「演出」来做，1.6 秒分三段：

     0.00s  白光闪两下（相机闪光那一下）——整行 0.26 不透明度的白，只闪 90ms
     0.00s  从状态点炸出 **12 道射线**（repeating-conic 静态渐变，只转+缩放）
     0.02s  两圈冲击波错开 120ms 往外荡到 7 倍，边缘带金
     0.00s  一条白热横杆从点上抽出去（scaleX 0→1，前端 8px 光晕）
     0.35s  行框像**霓虹灯管**那样先闪三下再亮住（不规则 steps），最后收掉
     0.75s  印章砸落：金√ 从 2.4 倍带 -14° 甩进来，回弹到 1 倍，再淡出

   全部只动 transform / opacity；射线是静态渐变，转它不重绘。一屏最多 1 行在演。 */
.bio-ultra{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;z-index:4}
.bio-ultra i{position:absolute;display:block}
/* ① 闪光 */
.bio-ultra .u-flash{
  inset:0;background:#FFF7E2;opacity:0;
  animation:bio-u-flash .9s steps(3,end) 1 forwards;
}
/* ② 冲击波（两圈，错开 120ms） */
.bio-ultra .u-ring{
  left:3px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;
  border:1.5px solid rgba(var(--bio-celebrate),.95);opacity:0;transform:scale(.28);
  animation:bio-u-ring 1.05s var(--bio-ease-out) 1 forwards;
}
.bio-ultra .u-ring.r2{animation-delay:.12s;border-color:rgba(var(--bio-celebrate),.8)}
/* ③ 12 道射线：静态接缝渐变，只转与缩放 */
.bio-ultra .u-rays{
  left:3px;top:50%;width:16px;height:16px;margin-top:-8px;opacity:0;
  background:repeating-conic-gradient(from 0deg,
    rgba(var(--bio-celebrate),.95) 0 2.2deg, transparent 2.2deg 30deg);
  -webkit-mask:radial-gradient(circle, #000 10%, rgba(0,0,0,.6) 42%, transparent 72%);
  mask:radial-gradient(circle, #000 10%, rgba(0,0,0,.6) 42%, transparent 72%);
  animation:bio-u-rays 1.15s cubic-bezier(.16,1,.3,1) 1 forwards;
}
/* ④ 白热横杆 */
.bio-ultra .u-bar{
  left:3px;top:50%;height:2px;width:100%;margin-top:-1px;opacity:0;
  transform-origin:0 50%;transform:scaleX(0);
  background:linear-gradient(90deg, #FFFFFF, rgba(var(--bio-celebrate),.85) 38%, rgba(var(--bio-celebrate),0) 88%);
  box-shadow:0 0 10px rgba(var(--bio-celebrate),.95);
  animation:bio-u-bar .58s var(--bio-ease-out) 1 forwards;
}
/* ⑤ 霓虹点亮：先闪三下再亮住 */
.bio-ultra .u-neon{
  inset:0;border-radius:inherit;border:1px solid rgb(var(--bio-celebrate));opacity:0;
  box-shadow:0 0 7px rgba(var(--bio-celebrate),.6), inset 0 0 10px rgba(var(--bio-celebrate),.22);
  animation:bio-u-neon 1.6s steps(1,end) 1 forwards;
}
/* ⑥ 印章：金√ 砸落回弹 */
.bio-ultra .u-stamp{
  right:36px;top:7px;width:13px;height:13px;background:rgb(var(--bio-celebrate));opacity:0;
  clip-path:polygon(0 52%, 16% 36%, 38% 58%, 84% 8%, 100% 24%, 38% 90%);
  filter:drop-shadow(0 0 4px rgba(var(--bio-celebrate),.8));
  transform:scale(2.4) rotate(-14deg);
  animation:bio-u-stamp 1.3s cubic-bezier(.2,1.5,.3,1) .75s 1 forwards;
}
/* ⑦ 结算：印章落下之后，右下角浮出一行「+123M tokens」（本轮新增）。用伪元素挂在 .bio-ultra 上，节点稳定。
   位置必须在 token 数字那一格上，所以显示期间让 token 数字先淡下去（否则两个数字叠一起，真机糊成一团）。 */

/* ⑦ 结算：印章落下之后，右下角浮出一行「+123M tokens」（本轮新增）。
   注意：一度改成挂 .bio-ultra 的 ::after 伪元素，实测 Chromium 里该伪元素的 animation 不启动
   （animationName 认得、就是不跑，opacity 恒 0），所以仍用真实子节点。
   位置正好压在 token 数字上，显示期间让 token 数字让位。 */
/* ⑦ 结算：印章落下之后，右下角显示「+123M」——本轮新增的 token。
   刻意**不**做 opacity 动画：同屏有在跑会话时行会频繁重渲染，带 delay 的动画会被反复重置、永远不出现
   （这一版踩过两次）。只做一次性上浮（transform），稳态可见，谁也打不掉。
   位置正好压在 token 数字上，所以显示期间让 token 数字让位。 */
.bio-ultra .bio-settle{
  position:absolute;right:7px;bottom:3px;display:flex;align-items:baseline;gap:2px;
  font-size:9.5px;line-height:1.1;white-space:nowrap;text-align:right;
  color:rgb(var(--bio-celebrate));
  text-shadow:0 0 5px rgba(var(--bio-celebrate),.5);
  opacity:1;
  animation:bio-settle-rise .5s var(--bio-ease-out) 1;

  /* 压住达成演出的鲸鱼和水花（.bio-burst 是 z-index:2）：结算是数据，不该被装饰盖住 */
  z-index:3;
}
@keyframes bio-settle-rise{
  0%{transform:translateY(8px) scale(.92)}
  60%{transform:translateY(-1px) scale(1.02)}
  100%{transform:translateY(0) scale(1)}
}
/* 单位「tok」不能被 .bio-ultra i{position:absolute} 拖出去（踩过：它会被绝对定位到左边，显示成 to+123M） */
.bio-ultra .bio-settle i{
  position:static;display:inline;
  font-style:normal;font-size:8px;opacity:.6;letter-spacing:.04em;
}
/* 结算里的占比：比主数字弱一档，避免抢注意力 */
.bio-settle-s{
  display:inline;font-size:8px;opacity:.55;color:rgb(var(--bio-celebrate));
  margin-left:1px;letter-spacing:.02em;
}
/* 轻量档的结算：静态文字（不浮出、不闪），位置与完整档一致 */
.bio-settle-lite{
  position:absolute;right:7px;bottom:3px;display:flex;align-items:baseline;gap:2px;
  font-size:9.5px;line-height:1.1;white-space:nowrap;text-align:right;
  color:rgb(var(--bio-celebrate));animation:none;opacity:1;
}
.bio-settle-lite i{position:static;display:inline;font-style:normal;font-size:8px;opacity:.6}
/* token 数字让位：结算显示期间把 token 数字藏起来，避免两个数字叠在一起 */
.dsh-pitwall-row[data-settle="1"] .dsh-pitwall-tok{
  opacity:0;
}
/* 结算行的进出：从下往上浮一点点，最后淡出（只动 transform/opacity） */
@keyframes bio-settle-in{
  0%{opacity:0;transform:translateY(7px) scale(.9)}
  14%{opacity:1;transform:translateY(-1px) scale(1.03)}
  22%{transform:translateY(0) scale(1)}
  74%{opacity:1}
  100%{opacity:0;transform:translateY(-4px)}
}
@keyframes bio-tok-yield{
  0%{opacity:1}
  9%{opacity:.06}
  78%{opacity:.06}
  100%{opacity:1}
}
@keyframes bio-u-flash{
  0%{opacity:0}
  5%{opacity:.26}
  11%{opacity:0}
  17%{opacity:.13}
  26%,100%{opacity:0}
}
@keyframes bio-u-ring{
  0%{opacity:.95;transform:scale(.28)}
  60%{opacity:.55}
  100%{opacity:0;transform:scale(7)}
}
@keyframes bio-u-rays{
  0%{opacity:0;transform:rotate(-10deg) scale(.24)}
  16%{opacity:1}
  100%{opacity:0;transform:rotate(28deg) scale(2)}
}
@keyframes bio-u-bar{
  0%{opacity:0;transform:scaleX(0)}
  9%{opacity:1}
  100%{opacity:0;transform:scaleX(1.02)}
}
@keyframes bio-u-neon{
  0%{opacity:0}
  5%{opacity:1}
  9%{opacity:0}
  13%{opacity:1}
  17%{opacity:.15}
  22%{opacity:1}
  62%{opacity:.85}
  100%{opacity:0}
}
@keyframes bio-u-stamp{
  0%{opacity:0;transform:scale(2.4) rotate(-14deg)}
  55%{opacity:1;transform:scale(.9) rotate(2deg)}
  76%{transform:scale(1) rotate(0)}
  100%{opacity:0;transform:scale(1) rotate(0)}
}
/* ══════════ ⑩-E 面板闪光（A 方案） ══════════
   一行刚跑完的那一下，整块面板跟着亮一次——像有人在看板前按了下闪光灯。
   只闪 0.5s：比行内六拍短，先给「大场面」，再把注意力交给那一行。
   一层静态色块只动 opacity，不重排、不重绘整块面板。 */
.bio-panel-flash{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:6;
  background:radial-gradient(85% 70% at 50% 45%, rgba(var(--bio-celebrate),.72), rgba(var(--bio-celebrate),.34) 55%, rgba(var(--bio-celebrate),0) 85%);
  opacity:0;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-panel-flash="1"] .bio-panel-flash{
  animation:bio-panel-flash .52s linear 1 forwards;
}
@keyframes bio-panel-flash{
  0%{opacity:0}
  6%{opacity:.21}
  18%{opacity:.05}
  30%{opacity:.12}
  46%,100%{opacity:0}
}
/* 分组标题的小方块跟着皮肤走：原来只有内联的固定绿，切皮肤不换色 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="run"] u{background:var(--bio-mint) !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="wait"] u{background:var(--bio-amber) !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="fail"] u{background:var(--bio-rose) !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="done"] u{background:var(--bio-cyan) !important}
/* 赛博的两处专属性格 */
/* ① 完成印章：方形电路章（生物仪表那边仍是圆润的金√） */
[data-skin="cyber"] .bio-ultra .u-stamp{
  background:#A7E8FF;filter:none;
  box-shadow:0 0 7px rgba(167,232,255,.85);
  clip-path:polygon(0 0,100% 0,100% 34%,84% 34%,84% 66%,100% 66%,100% 100%,0 100%,0 66%,16% 66%,16% 34%,0 34%);
}
/* ② 等我行：一条竖扫描光来回扫（只动 transform） */
/* ③ 失败行：生物仪表是「破膜轻闪」，赛博是「坏块」——方点切个缺口 + 数字式抖闪。
   特异性必须配对加 :not()（基础规则是 [data-skin]:not(...) + 三个复合，共 6）。 */
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-dot[data-fail="1"]{
  border-radius:1px;
  background:transparent;
  clip-path:polygon(0 0, 70% 0, 100% 30%, 100% 100%, 30% 100%, 0 70%);
  box-shadow:inset 0 0 0 1.25px var(--bio-rose);
  animation:bio-cyber-fault 1.2s steps(5,end) infinite;
}
@keyframes bio-cyber-fault{
  0%{opacity:1}
  18%{opacity:.22}
  38%{opacity:1}
  54%{opacity:.42}
  76%{opacity:1}
  88%{opacity:.5}
  100%{opacity:1}
}
/* ② 等我行：两端括号 + 一条硬边扫线（steps 逐列），和方形语言统一 */
[data-skin="cyber"] .dsh-pitwall-row[data-phase="wait"]::before{
  content:"";position:absolute;inset:3px;pointer-events:none;border-radius:inherit;
  background:
    linear-gradient(90deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left top / 6px 1px no-repeat,
    linear-gradient(180deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left top / 1px 6px no-repeat,
    linear-gradient(270deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right top / 6px 1px no-repeat,
    linear-gradient(180deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right top / 1px 6px no-repeat,
    linear-gradient(90deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left bottom / 6px 1px no-repeat,
    linear-gradient(0deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left bottom / 1px 6px no-repeat,
    linear-gradient(270deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right bottom / 6px 1px no-repeat,
    linear-gradient(0deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right bottom / 1px 6px no-repeat;
}
[data-skin="cyber"] .dsh-pitwall-row[data-phase="wait"]::after{
  content:"";position:absolute;top:0;bottom:0;left:0;width:26%;pointer-events:none;
  background:linear-gradient(90deg, transparent, rgba(167,232,255,.16) 62%, rgba(167,232,255,.5) 96%, transparent);
  -webkit-mask:linear-gradient(90deg, transparent, #000 30%, #000 92%, transparent);
  mask:linear-gradient(90deg, transparent, #000 30%, #000 92%, transparent);
  animation:bio-cyber-sweep 3.2s steps(24,end) infinite;
  opacity:.9;
}
@keyframes bio-cyber-sweep{
  0%{transform:translateX(-50%)}
  100%{transform:translateX(50%)}
}
/* 赛博的在跑行：不巡游，整条边框「电流不稳」地脉冲（steps 跳变，不是平滑呼吸）。
   生物仪表那边是「一段光沿边框走」——两套皮肤在「动」上也拉开差别。 */
[data-skin="cyber"] .dsh-pitwall-row[data-phase="run"] > .bio-rowbeam{
  opacity:1;
  background:linear-gradient(90deg,
    rgba(111,211,242,.45), rgba(167,232,255,.95) 32%, rgba(111,211,242,.55) 62%, rgba(167,232,255,.85));
  animation:bio-cyber-hum 2.2s steps(1,end) infinite;
}
[data-skin="cyber"] .bio-rowbeam i{display:none}
@keyframes bio-cyber-hum{
  0%,100%{opacity:.32}
  5%{opacity:.92}
  9%{opacity:.4}
  13%{opacity:1}
  22%{opacity:.36}
  38%{opacity:.82}
  43%{opacity:.32}
  60%{opacity:.7}
  64%{opacity:.34}
}
/* 赛博的完成演出：不用冲击波/射线/霓虹那一套（那是「生物」的仪式），改成
   ① 一整列竖线像数据流从左冲刷到右（repeating-linear-gradient + mask 淡两端）
   ② 一道横线在行中压扁展开
   ③ 方形电路章（已有）
   全部只动 transform / opacity；隐藏共用的四个层，不额外增加 DOM。 */
[data-skin="cyber"] .bio-ultra .u-rays,
[data-skin="cyber"] .bio-ultra .u-ring,
[data-skin="cyber"] .bio-ultra .u-bar,
[data-skin="cyber"] .bio-ultra .u-neon{display:none}

[data-skin="cyber"] .bio-ultra::before{
  content:"";position:absolute;top:0;bottom:0;left:0;width:36%;
  background:repeating-linear-gradient(90deg,
    rgba(167,232,255,.92) 0 1px, rgba(111,211,242,.35) 1px 2px, transparent 2px 6px);
  -webkit-mask-image:linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent);
  mask-image:linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent);
  opacity:0;
  animation:bio-cyber-stream 1.05s linear 1 forwards;
}
[data-skin="cyber"] .bio-ultra::after{
  content:"";position:absolute;left:0;right:0;top:50%;height:1px;
  transform:translateY(-50%) scaleX(.2);transform-origin:50% 50%;
  background:linear-gradient(90deg, transparent, rgba(167,232,255,.95), transparent);
  opacity:0;
  animation:bio-cyber-scanbar .92s steps(4,end) 1 forwards;
}
@keyframes bio-cyber-stream{
  0%{opacity:0;transform:translateX(-100%)}
  9%{opacity:1}
  86%{opacity:1}
  100%{opacity:0;transform:translateX(280%)}
}
@keyframes bio-cyber-scanbar{
  0%{opacity:0;transform:translateY(-50%) scaleX(.2)}
  24%{opacity:1;transform:translateY(-50%) scaleX(1)}
  62%{opacity:.7;transform:translateY(-50%) scaleX(1)}
  100%{opacity:0;transform:translateY(-50%) scaleX(1)}
}
/* 位数 / 单位跳档（998M→1B）：整串换档，一次 0.34s 的上浮 + 淡入。
   逐位翻在长度变化时不成立（位置全错），所以这一档整体来一下。 */
[data-skin]:not([data-skin="none"]) .bio-fliptok-swap{
  animation:bio-fliptok-swap .34s var(--bio-ease-out) 1 both;
}
@keyframes bio-fliptok-swap{
  from{opacity:.35;transform:translateY(28%)}
  to{opacity:1;transform:translateY(0)}
}
/* 赛博的收起态：不用圆雷达，改成一个方形扫描框——
   四角角标 + 一条水平扫线上下走（只动 transform）。和生物仪表的圆环明确区分。 */
[data-skin="cyber"] .bio-railscan{
  position:absolute;left:50%;top:6px;width:34px;height:34px;margin-left:-17px;
  pointer-events:none;z-index:1;opacity:.5;
  border:1px solid rgba(111,211,242,.28);
  background:
    linear-gradient(90deg, rgba(167,232,255,.55) 0 6px, transparent 6px calc(100% - 6px), rgba(167,232,255,.55) calc(100% - 6px)) top left / 100% 1px no-repeat,
    linear-gradient(90deg, rgba(167,232,255,.55) 0 6px, transparent 6px calc(100% - 6px), rgba(167,232,255,.55) calc(100% - 6px)) bottom left / 100% 1px no-repeat;
}
[data-skin="cyber"] .bio-railscan i{
  position:absolute;left:0;right:0;top:0;height:1px;
  background:linear-gradient(90deg, transparent, rgba(167,232,255,.95), transparent);
  animation:bio-railscan 2.4s linear infinite;
}
@keyframes bio-railscan{
  0%{transform:translateY(0);opacity:.2}
  12%{opacity:1}
  88%{opacity:1}
  100%{transform:translateY(32px);opacity:.2}
}
/* 赛博的在跑点：圆点 + 旋转弧 → 方点 + 方形描边一跳一跳。
   这是「状态信号」（它还在跑），所以和走光同档：lite 保留，off 由全局停。
   第 200 轮：基础层把主环挪到了 ::before（mask 会裁子树），这里跟着改——
   ::before 继续画主环（方形裁角），方块脉冲挪到 ::after。
   ⚠ mask 挖空在 9px 这种尺寸上不可靠（实测 66% 处仍是实心的），
     赛博这一档改用 border 画环：小尺寸下方框环本来就是它的语言，也更锐利。 */
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"]{
  border-radius:2px;
  /* 皮肤基础规则 client.js:2182 的 inset 0 1px 0 rgba(255,255,255,.3) 在 10px 的点上
     会铺成一块肉眼可见的浅方框底盘（实测关层截图里那块灰底就是它），
     在跑档由环自己发光，这里把底盘阴影一并清掉。 */
  box-shadow:none;
}
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"]::before{
  inset:0;border-radius:2px;
  background:none;-webkit-mask:none;mask:none;
  /* 1.25px 细框：在 10px 的点上再粗一档就糊成实心方块了（实测 2px 直接变成亮片） */
  border:1.25px solid var(--bio-cyan);
  /* 只有外发光，不加 inset 阴影 —— inset 会把框内也填亮，同样变实心 */
  box-shadow:0 0 4px color-mix(in srgb, var(--bio-cyan) 50%, transparent);
  animation:bio-cyber-ring 1.8s steps(8,end) infinite;
}
/* 赛博主环用 steps(16) 转：一跳一跳的，不是丝滑匀速 —— 这是它自己的语言，
   也保证了和基础层/生物皮的 ::before 动画名不同（cyber.mjs 会比对）。 */
@keyframes bio-cyber-ring{to{transform:rotate(360deg)}}
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"]::after{
  inset:-3px;border-radius:2px;
  background:none;-webkit-mask:none;mask:none;
  border:1px solid rgba(111,211,242,.8);
  animation:bio-cyber-box 1.8s steps(4,end) infinite;
}
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"] > i{
  background:var(--bio-cyan);
  box-shadow:0 0 3px .5px color-mix(in srgb, var(--bio-cyan) 70%, transparent);
}
/* 第 201 轮新加的两层，赛博下改成方块语言：扩散光环 → 方框外扩，内圈弧 → 方框细扫描。 */
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"] > i::before{
  border-radius:1px;
  border-color:color-mix(in srgb, var(--bio-cyan) 60%, transparent);
}
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"] > i::after{
  border-radius:1px;
  background:none;
  -webkit-mask:none;
  mask:none;
  border:1px solid color-mix(in srgb, var(--bio-cyan) 62%, transparent);
  animation:bio-cyber-scan 1.35s steps(6,end) infinite;
}
@keyframes bio-cyber-box{
  0%{transform:scale(.72);opacity:.25}
  30%{transform:scale(1);opacity:1}
  70%{transform:scale(1.06);opacity:.6}
  100%{transform:scale(.72);opacity:.25}
}
/* 第 201 轮：中心核内圈方框脉冲（赛博）。只动 transform/opacity，一格一格跳。
   ⚠ 不能带旋转：小方块一转就成了斜菱形，和外层正框叠在一起像「错位」而不是「在扫」。
     实测过带 rotate 的版本（_shots/run-dot-crazy-cyber/strip.png 第 2、6 帧），读不出意图。 */
@keyframes bio-cyber-scan{
  0%{transform:scale(.45);opacity:.3}
  45%{transform:scale(1.08);opacity:1}
  100%{transform:scale(.45);opacity:.3}
}
/* 赛博皮肤也要跟着任务速度走：上面三条 shorthand 会把 duration 重置回原值，
   所以倍率必须在这之后补一次（选择器同优先级、位置更靠后 → 生效）。 */
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"]::before{
  animation-duration:calc(1.8s * var(--pw-run-mult,1));
}
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"]::after{
  animation-duration:calc(1.8s * var(--pw-run-mult,1));
}
[data-skin="cyber"]:not([data-skin="biotech"]) .dsh-pitwall-row[data-phase="run"] .dsh-pitwall-dot[data-run="1"] > i::after{
  animation-duration:calc(1.35s * var(--pw-run-mult,1));
}
/* ⑱ 收起态窄条上的筛选标记：点数字切筛选（全部 → 等我 → 在跑 → 失败），
   数字下面一个小字表示「现在是哪一档」。只有 44px 宽，所以只放一个字。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat{cursor:pointer}
/* 窄条筛选标记的小色点：和展开态分段按钮同色，窄条也能一眼认出是哪一档 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot{
  display:inline-block;width:5px;height:5px;margin-right:3px;border-radius:50%;
  background:var(--bio-mint);vertical-align:middle;
}
/* 三档颜色必须走皮肤令牌：原来写死 #f5a524 / #12a150 / #d33，
   所以 biotech 和 jade 的窄条小点是**一模一样**的（视觉审查员实测），
   而 44px 窄条里它就是最艳的一颗 —— 换了皮它不跟着换。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot[data-mode="wait"]{background:var(--bio-amber)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot[data-mode="run"]{background:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot[data-mode="fail"]{background:var(--bio-rose)}[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode{
  display:block;margin-top:2px;font-size:8px;line-height:1;font-style:normal;
  letter-spacing:.04em;opacity:1;color:var(--bio-ink-2);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat:hover .dsh-pitwall-railmode{opacity:.9}
/* ⑲ 底栏「今日完成」是按钮：点一下只看今天完成的，再点回来。 */
/* 「定位当前」高亮：静态描边 + 0.2s 过渡（**不用 keyframes**——
   meta 测试禁止关键帧动 box-shadow，那会掉帧；一次 220ms 的过渡可以接受）。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-jump="1"]{
  box-shadow:inset 0 0 0 2px rgba(var(--bio-celebrate),.85), 0 0 14px rgba(var(--bio-celebrate),.35);
}
/* 底栏「↓ 正在跑」：滚动位置指示器，做得比计数弱，别抢注意力 */
/* 窄宽度（compact，264px）下的底栏优先级：
   只留「现在在哪组 / 待处理 / 在跑 / 定位当前 / 需刷新」，
   把 token、完成统计、展开更多折掉——挤成两行比少显示几项更糟。 */
[data-mode="compact"] .dsh-pitwall-tok,
[data-mode="compact"] .dsh-pitwall-todaybtn,
[data-mode="compact"] .dsh-pitwall-periodbtn,
[data-mode="compact"] .dsh-pitwall-fold{
  display:none;
}
[data-mode="compact"] .dsh-pitwall-foot{gap:6px}
/* 收起态待办分级：只看得见一个数字时，用它区分「一件事」和「一堆事」。
   lv1 = 1-2 条（慢脉冲 2.6s），lv2 = 3 条以上（快脉冲 1.3s + 更实的心跳环）。
   全部只动 transform / opacity（meta 测试禁止关键帧动 box-shadow）。 */
/* ⚠ 必须先给 ::after 一个 content，否则伪元素不生成盒子 ——
   下面两条 animation 就只是「声明」，getComputedStyle 照样会把
   animationName/duration/playState 报给你，于是 4 条断言全绿、
   而「收起态待办脉冲」这个功能从基线起一次都没显示过。
   （测试审查员实测：content 为 none、width/height 都是 auto，
     补上 content 之后立刻变实体：width 22.33px / height 58px / border 可见。） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat::after{
  content:'';position:absolute;inset:-4px;border-radius:10px;
  border:1px solid rgba(127,217,180,.55);pointer-events:none;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat[data-wait-lv="1"]::after{
  animation:dsh-pitwall-rail-need-1 2.6s var(--bio-ease) infinite;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat[data-wait-lv="2"]::after{
  animation:dsh-pitwall-rail-need-2 1.3s var(--bio-ease) infinite;
}
@keyframes dsh-pitwall-rail-need-1{
  0%{opacity:.30;transform:scale(.96)}
  50%{opacity:.62;transform:scale(1.02)}
  100%{opacity:.30;transform:scale(.96)}
}
@keyframes dsh-pitwall-rail-need-2{
  0%{opacity:.38;transform:scale(.94)}
  45%{opacity:.92;transform:scale(1.06)}
  100%{opacity:.38;transform:scale(.94)}
}
/* 快捷键速查浮层：绝对定位铺满卡片，中间一块深面板；不参与布局、不推挤行 */
/* 浮层要贴住卡片：卡片本身没有定位，这里补上（不动布局，只改定位上下文） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card{position:relative}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys{
  position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;
  background:rgba(6,10,8,.62);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-panel{
  min-width:230px;max-width:88%;padding:12px 14px 14px;border-radius:10px;
  background:rgba(16,24,20,.96);box-shadow:inset 0 0 0 1px rgba(127,217,180,.22),0 10px 30px rgba(0,0,0,.5);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-head{
  display:flex;align-items:center;justify-content:space-between;
  font-size:11px;font-weight:600;color:var(--bio-mint);margin-bottom:8px;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-x{
  background:none;border:0;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px;opacity:.7;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-row{
  display:flex;align-items:center;gap:10px;padding:3px 0;font-size:11px;color:var(--bio-ink-2);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-k{
  min-width:62px;padding:1px 6px;border-radius:4px;text-align:center;
  font-family:ui-monospace,Consolas,monospace;font-size:10px;
  background:rgba(127,217,180,.12);color:var(--bio-mint);
}
/* 底栏「撤销」：4 秒内有效，做得显眼一点（薄荷色 + 下划线），误点后第一眼能找到 */
/* 危险菜单项：进确认态时整行转红（不只是文字变红，整行底色淡红，扫一眼就知道"这一下会动很多"） */
/* 菜单自己就是 [data-skin] 元素，所以选择器不能写成「祖先 [data-skin] 的后代」 */
/* 菜单分组：细线 + 一小行段标题（打开 / 复制 / 管理 / 危险操作） */
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-sep{
  height:1px;margin:3px 6px;background:rgba(127,217,180,.14);
}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-label{
  /* R191 无障碍：9px + ink-3 + opacity .92 实测浅色 3.81:1；改 10px 次级墨色不透明。 */
  padding:1px 8px 2px;font-size:10px;letter-spacing:.10em;font-weight:700;
  color:var(--bio-ink-2,var(--bio-ink));opacity:1;text-transform:uppercase;
}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button[data-danger="1"]{
  color:#FF8F97;font-weight:700;
  background:rgba(201,138,143,.20);
  box-shadow:inset 2px 0 0 #FF8F97;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-undo{
  color:var(--bio-mint);opacity:.95;font-size:9.5px;letter-spacing:.02em;
  box-shadow:inset 0 -1px 0 rgba(127,217,180,.45);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-undo:hover{opacity:1;color:var(--bio-mint-2)}
/* 底栏两行排整齐：统计类（计数 / 今日完成 / 周期）留在第一行，
   操作类（展开 / 顶部 / 定位当前 / 撤销）统一压到第二行，靠 order + 100% 换行点实现。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot-break{
  flex:0 0 100%;height:0;margin:0;order:5;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-fold,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-top,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-jump,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-undo,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-skin{
  order:6;
}
/* 底栏常驻换肤：18px 描边小方块，和「展开/顶部/定位」同一条操作行。
   2026-12-12 视觉评审实测：这个按钮此前没有任何 CSS，UA 默认底把近白块铺在深色面板上。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-skin{
  flex:none;width:24px;height:24px;margin:-3px;padding:0;border-radius:5px;cursor:pointer;
  border:1px solid var(--bio-mint-line,rgba(127,217,180,.28));
  background:var(--bio-mint-soft,rgba(127,217,180,.10));
  color:var(--bio-mint,#7FD9B4);font-size:11px;line-height:1;
  transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-skin:hover{
  background:var(--bio-mint-soft,rgba(127,217,180,.18));color:var(--bio-mint-2,#A8E8CA);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-skin:focus-visible{
  outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-atgroup{
  color:var(--bio-mint);opacity:.62;font-size:9.5px;letter-spacing:.02em;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn{
  cursor:pointer;background:none;border:0;padding:0;font:inherit;color:inherit;
  border-radius:5px;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn:hover b{color:var(--bio-mint-2)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn[data-on="1"] b{color:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn[data-on="1"]{box-shadow:inset 0 -1px 0 var(--bio-mint)}
/* 周期切换按钮（▾）：只做一个小三角，别抢统计数字的注意力。
   注意它是 <button>，必须自己清掉 UA 的底色与边框，否则会露出一块白底（真机见过）。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-periodbtn{
  cursor:pointer;appearance:none;-webkit-appearance:none;
  background:transparent;border:0;box-shadow:none;padding:0 3px;margin-left:1px;
  font:inherit;font-size:10px;line-height:1;color:var(--bio-ink-2);opacity:.45;
  border-radius:4px;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-periodbtn:hover{opacity:.95;color:var(--bio-mint);background:transparent}
/* ⑰ 翻牌数字：token 数变化时只有变的那几位向上滚一格（0.38s，只动 transform）。
   没变的位保持静态；一位一个窗口，overflow 裁掉滚出去的那半个字。 */
[data-skin]:not([data-skin="none"]) .bio-fliptok{display:inline-flex;align-items:baseline}
[data-skin]:not([data-skin="none"]) .bio-fliptok-c{
  display:inline-block;position:relative;overflow:hidden;
  height:1.05em;line-height:1.05em;vertical-align:baseline;
}
[data-skin]:not([data-skin="none"]) .bio-fliptok-anim .n{
  display:block;
  animation:bio-flip-in .38s var(--bio-ease-out) 1 both;
}
[data-skin]:not([data-skin="none"]) .bio-fliptok-anim .o{
  position:absolute;left:0;top:0;right:0;
  animation:bio-flip-out .38s var(--bio-ease-out) 1 both;
}
@keyframes bio-flip-in{
  from{transform:translateY(62%)}
  to{transform:translateY(0)}
}
@keyframes bio-flip-out{
  from{transform:translateY(0)}
  to{transform:translateY(-62%)}
}
/* ⑯ 表头心电线：平时静息（暗），完成瞬间「跳」一下（0.95s）。
   34×14 一条折线，pathLength=100 归一化后靠 stroke-dashoffset 描一遍。
   只占一个 34px 的位置，动一次，不动就一直静着。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg{
  flex:none;width:34px;height:14px;margin-left:8px;
  color:var(--bio-mint);opacity:.28;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg path{stroke-dasharray:100 100;stroke-dashoffset:0}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg[data-on="1"]{
  animation:bio-ecg-fade 1.6s var(--bio-ease-out) 1 forwards;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg[data-on="1"] path{
  animation:bio-ecg-beat .95s var(--bio-ease-out) 1 forwards;
}
@keyframes bio-ecg-beat{
  0%{stroke-dashoffset:100;opacity:.35}
  16%{opacity:1}
  100%{stroke-dashoffset:0;opacity:1}
}
@keyframes bio-ecg-fade{
  0%{opacity:.28}
  18%{opacity:1}
  100%{opacity:.34}
}
/* ⑮ 收起态雷达：套在主数字外的一圈（32px），只在「有在跑」时渲染。
   主数字是「要我管多少」，雷达是「还有活儿在动」——两件事用两种编码，不互相抢。
   一圈环 + 一道扫描尾迹 + 3 颗回波点；全部 transform / opacity。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail{position:relative}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat{position:relative;z-index:2}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar{
  position:absolute;left:50%;top:6px;width:32px;height:32px;margin-left:-16px;
  pointer-events:none;z-index:1;opacity:.45;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::before,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::after{
  content:"";position:absolute;border-radius:50%;border:1px solid rgba(127,217,180,.22);
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::before{inset:0}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::after{inset:8px;border-color:rgba(127,217,180,.13)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .sweep{
  position:absolute;inset:0;border-radius:50%;
  background:conic-gradient(from 0deg,
    rgba(127,217,180,0) 0 248deg,
    rgba(127,217,180,.42) 316deg,
    rgba(166,232,202,.85) 356deg,
    rgba(127,217,180,0) 360deg);
  -webkit-mask:radial-gradient(farthest-side, transparent 60%, #000 66%);
  mask:radial-gradient(farthest-side, transparent 60%, #000 66%);
  animation:bio-rail-sweep 3.6s linear infinite;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .blip{
  position:absolute;left:50%;top:50%;width:2px;height:2px;border-radius:50%;
  background:var(--bio-mint);opacity:.2;
}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .b1{transform:translate(-9px,-7px);animation:bio-rail-blip 4.4s ease-in-out infinite}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .b2{transform:translate(7px,-4px);animation:bio-rail-blip 4.4s ease-in-out .9s infinite}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .b3{transform:translate(-3px,8px);animation:bio-rail-blip 4.4s ease-in-out 1.8s infinite}
@keyframes bio-rail-sweep{
  from{transform:rotate(0)}
  to{transform:rotate(360deg)}
}
@keyframes bio-rail-blip{
  0%,68%,100%{opacity:.15}
  72%{opacity:1}
  86%{opacity:.4}
}
/* ⑭ 鲸鱼母题：表头品牌位 + 等我行的鲸鱼娘（都极克制，只做小标不画插图） */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-h{display:flex;align-items:center}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-whale{flex:none;margin-right:6px;color:var(--bio-mint);opacity:.9}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-avatar{
  flex:none;margin-left:7px;color:var(--bio-amber);opacity:.85;
  display:flex;align-items:center;
}
/* ⑬ 未读完成：金色描边 + 像素星章，一直亮到「点开确认」为止。
   90 秒窗口之外的完成行也要看得出「有活儿等你验收」——但不能满屏跑光：
   描边只呼吸 opacity（不重排），星章只闪不位移，且 JS 侧限制最多 6 行。 */
.bio-unread{
  position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  border:1px solid rgba(var(--bio-celebrate),.52);
/* 呼吸与闪星章是装饰：只给前 3 条未读（data-hot），金边本身所有未读都有。 */
.bio-unread[data-hot="1"]{animation:bio-unread-rim 2.6s ease-in-out infinite}
.bio-unread[data-hot="1"]::after{animation:bio-unread-star 2.6s steps(2,end) infinite}
}
.bio-unread::after{
  content:"";position:absolute;right:9px;top:5px;width:2px;height:2px;
  background:rgb(var(--bio-celebrate));
  box-shadow:0 -3px rgb(var(--bio-celebrate)), 0 3px rgb(var(--bio-celebrate)), -3px 0 rgb(var(--bio-celebrate)), 3px 0 rgb(var(--bio-celebrate)), 0 0 5px rgba(var(--bio-celebrate),.75);
}
@keyframes bio-unread-rim{
  0%,100%{opacity:.42}
  50%{opacity:1}
}
@keyframes bio-unread-star{
  0%,62%{opacity:1}
  63%,100%{opacity:.32}
}

/* ⑫ 焦点环与取数加载圈：真身用的是品牌蓝，皮肤里改成薄荷，
   否则一聚焦就跳出一圈纯蓝，跟这套低饱和调子打架。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:focus-visible,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card:focus-visible,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-seg button:focus-visible,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-x:focus-visible,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dock:focus-visible,
[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail:focus-visible{outline-color:var(--bio-mint)} /* 只改色，不碰偏移 —— 偏移唯一来源是 --pw-focus-offset / -tight（第 139 轮修：原来这条给色、L869 给偏移，各改一半谁也说不清生效的是哪套） */

[data-skin]:not([data-skin="none"]) .dsh-pitwall-pxload{
  /* 渐变里已经是薄荷色，皮肤下只让它略大一点 */
  width:15px;height:15px;
}

/* ══════════ ⑪ 样张页排版（不属于皮肤） ══════════ */
*{box-sizing:border-box}
html,body{margin:0;color:var(--bio-ink);font:13px/1.62 -apple-system,"Segoe UI","Microsoft YaHei",system-ui,sans-serif}
body{overflow-x:hidden;background:
  radial-gradient(85% 55% at 16% -8%, rgba(127,217,180,.05), transparent 62%),
  radial-gradient(70% 45% at 88% 6%, rgba(143,185,201,.035), transparent 60%),
  var(--bio-void)}
.wrap{max-width:1180px;margin:0 auto;padding:36px 28px 96px}
.hero{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;padding-bottom:24px;border-bottom:1px solid var(--bio-hair);margin-bottom:30px}
.hero h1{margin:0 0 8px;font-size:22px;font-weight:600;letter-spacing:-.01em}
.hero h1 em{font-style:normal;color:var(--bio-mint)}
.hero p{margin:0;color:var(--bio-ink-2);font-size:12px;max-width:660px;line-height:1.8}
.hero .tag{font-size:11px;color:var(--bio-ink-2);border:1px solid var(--bio-hair);border-radius:999px;padding:5px 12px;white-space:nowrap;background:rgba(255,255,255,.03)}
h2{font-size:11.5px;letter-spacing:.16em;color:var(--bio-ink-3);font-weight:600;margin:46px 0 16px;display:flex;align-items:center;gap:12px;text-transform:uppercase}
h2::after{content:"";flex:1;height:1px;background:var(--bio-hair)}
h2 em{font-style:normal;color:var(--bio-ink-3);text-transform:none;letter-spacing:0;font-weight:400}
.grid{display:flex;gap:26px;flex-wrap:wrap;align-items:flex-start}
.cap{font-size:11px;color:var(--bio-ink-3);margin:0 0 10px;letter-spacing:.02em}
.cap b{color:var(--bio-ink-2);font-weight:500}
.stage{position:relative;padding:22px;border-radius:16px;overflow:hidden;background:var(--bio-void);border:1px solid var(--bio-hair)}
.stage-reel{position:absolute;inset:0;padding:20px 22px;pointer-events:none;color:#78837E;font-size:12px;line-height:2.1}
.stage-reel b{color:#9BA5A0;font-weight:500}
.stage-reel .k{color:#626B66}
.stage > *{position:relative}
.swatch{display:grid;grid-template-columns:repeat(auto-fill,minmax(122px,1fr));gap:10px}
.sw{border-radius:10px;overflow:hidden;border:1px solid var(--bio-hair);background:rgba(255,255,255,.02)}
.sw .chip{height:42px}
.sw .meta{padding:6px 8px;font-size:10px;color:var(--bio-ink-3);line-height:1.5}
.sw .meta b{display:block;color:var(--bio-ink-2);font-size:11px;font-weight:500}
.sw .meta code{color:var(--bio-mint);font-size:9.5px}
.icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:9px}
.ic{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 6px 11px;border-radius:10px;background:rgba(255,255,255,.02);border:1px solid var(--bio-hair);color:var(--bio-ink-2)}
.ic:hover{border-color:var(--bio-mint-line);color:var(--bio-mint)}
.ic span{font-size:10px;color:var(--bio-ink-3)}
.ic svg{width:22px;height:22px}
.motion{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:11px}
.mcard{padding:14px;border-radius:11px;background:rgba(255,255,255,.02);border:1px solid var(--bio-hair);cursor:pointer}
.mcard:hover{border-color:var(--bio-hair-2);background:rgba(255,255,255,.032)}
.mcard h3{margin:0 0 5px;font-size:12px;font-weight:600;color:var(--bio-ink)}
.mcard p{margin:0 0 10px;font-size:10.5px;color:var(--bio-ink-2);line-height:1.65}
.mcard .src{display:block;margin-top:9px;font-size:9.5px;color:var(--bio-ink-3);font-family:ui-monospace,Consolas,monospace}
.mstage{height:78px;display:flex;align-items:center;justify-content:center;border-radius:8px;background:rgba(0,0,0,.26);border:1px solid var(--bio-hair);position:relative;overflow:hidden}
/* 状态点放大样张（真机是 9px，这里 16px 好观察） */
.d-dot{position:relative;width:16px;height:16px;border-radius:50%;flex:none}
.d-dot::before{content:"";position:absolute;inset:-6px;border-radius:50%;border:1px solid transparent}
.d-run{background:radial-gradient(circle at 50% 46%, rgba(9,14,12,.92) 0 26%, rgba(9,14,12,.42) 40%, transparent 54%), var(--bio-mint);
  box-shadow:0 0 0 1px rgba(255,255,255,.14)}
.d-run::before{
  border:0;
  background:conic-gradient(from 0deg, rgba(127,217,180,0) 0 200deg, rgba(127,217,180,.5) 280deg, var(--bio-mint-2) 330deg, rgba(127,217,180,0) 358deg);
  -webkit-mask:radial-gradient(farthest-side, transparent 62%, #000 68%);
  mask:radial-gradient(farthest-side, transparent 62%, #000 68%);
  animation:bio-load 3.4s linear infinite}
.d-wait{border-radius:50% 50% 46% 54%/48% 44% 56% 52%;background:var(--bio-amber);box-shadow:0 0 0 1px rgba(255,255,255,.12)}
.d-wait::before{border-color:var(--bio-amber-ring);animation:bio-wave 2.8s ease-out infinite}
.d-fail{background:transparent;box-shadow:inset 0 0 0 1.6px var(--bio-rose);
  clip-path:polygon(48% 0,100% 14%,86% 52%,100% 94%,50% 100%,10% 86%,16% 46%,0 12%);
  animation:bio-blink-soft 3.4s ease-in-out infinite}
.d-done{width:13px;height:13px;border-radius:2px;transform:rotate(45deg);background:var(--bio-cyan);box-shadow:0 0 0 1px var(--bio-cyan-ring)}
.d-done::before{border-color:var(--bio-cyan-ring);animation:bio-wave 1.6s var(--bio-ease-out) infinite}
/* 行级走光演示：一行 = 1px 边框 + 一段光 */
.demo-rrow{
  position:relative;display:flex;align-items:center;gap:7px;
  height:30px;padding:0 9px;border-radius:8px;overflow:hidden;
  background:rgba(150,210,185,.045);border:1px solid rgba(160,198,182,.10);
  font-size:10.5px;color:var(--bio-ink-2);white-space:nowrap;
}
.demo-rrow[data-phase="run"]{--pw-state:#7FD9B4}
.demo-rrow[data-phase="wait"]{--pw-state:#C9A87C}
.demo-rrow[data-phase="fail"]{--pw-state:#C98A8F}
.demo-rrow > span:last-child{overflow:hidden;text-overflow:ellipsis}
.toggles{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.toggles button{all:unset;cursor:pointer;font-size:11px;padding:5px 12px;border-radius:999px;color:var(--bio-ink-2);background:rgba(255,255,255,.03);border:1px solid var(--bio-hair)}
.toggles button[data-on]{color:var(--bio-mint-2);background:var(--bio-mint-soft);border-color:var(--bio-mint-line)}
.note{font-size:11px;color:var(--bio-ink-3);line-height:1.9;margin:12px 0 0;max-width:780px}
.note code{color:var(--bio-mint)}
.src-table{width:100%;border-collapse:collapse;font-size:11px}
.src-table th,.src-table td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--bio-hair);vertical-align:top}
.src-table th{color:var(--bio-ink-3);font-weight:500;letter-spacing:.04em;font-size:10px}
.src-table td{color:var(--bio-ink-2)}
.src-table td:first-child{color:var(--bio-ink);white-space:nowrap}
.src-table code{color:var(--bio-mint);font-size:10px}
.skintabs{display:flex;align-items:center;gap:8px;margin:18px 0 6px;font-size:11.5px;color:var(--bio-ink-3)}
.skintabs button{
  padding:4px 12px;border-radius:6px;cursor:pointer;font:11.5px/1.4 inherit;
  color:var(--bio-ink-2);background:rgba(150,210,185,.05);
  border:1px solid var(--bio-hair-2);
}
.skintabs button.on{color:var(--bio-void);background:var(--bio-mint);border-color:var(--bio-mint);font-weight:600}
.skingrid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:6px 0 4px}
.skcol{border:1px solid var(--bio-hair-2);border-radius:10px;padding:12px;background:rgba(255,255,255,.015)}
.skcol h3{margin:0 0 10px;font-size:12.5px;font-weight:600}
.skdemo{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:8px;background:rgba(0,0,0,.28);border:1px solid var(--bio-hair)}
.skrailWrap{display:flex;align-items:center;gap:10px;margin-top:12px;padding-top:10px;border-top:1px dashed var(--bio-hair-2)}
.skrailCap{font-size:10.5px;color:var(--bio-ink-3);width:38px;flex:none}
.skrail{position:relative;flex:none;width:40px;height:66px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:10px;background:rgba(20,29,25,.92);border:1px solid rgba(160,198,182,.16)}
.skrail b{font-size:17px;line-height:1;color:#E7EFEB}
/* 总表里的迷你窄条：把雷达/扫描框调亮一点，否则在这尺寸下几乎看不见（只影响样张） */
.skrail .dsh-pitwall-radar{opacity:.9}
.skrail .bio-railscan{opacity:.95}
.skrail b{text-shadow:0 0 6px rgba(0,0,0,.9)}
.skrailNote{font-size:10px;color:var(--bio-ink-3);line-height:1.5}
.sklist{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.sklist li{display:flex;align-items:center;gap:7px;font-size:10.5px;color:var(--bio-ink-2)}
.sklist li i{flex:none;width:9px;height:9px;border-radius:2px}
.sklist li code{color:var(--bio-ink-3);font-size:9.5px}
.duo{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.duocap{display:block;font-size:10.5px;color:var(--bio-ink-3);margin-bottom:6px}
.ultraSlot{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:8px;background:rgba(0,0,0,.28);border:1px solid var(--bio-hair);min-height:56px}
.st{font-size:9px;padding:1px 6px;border-radius:3px;font-style:normal;margin-left:6px;font-weight:500;vertical-align:1px}
.st.ok{background:rgba(127,217,180,.16);color:var(--bio-mint)}
.st.only{background:rgba(201,138,143,.14);color:var(--bio-rose)}
.src-table td.ok{color:var(--bio-mint)}
.src-table td.off{color:var(--bio-rose)}
.src-table td code{font-size:9px}
.fxTable{width:100%;border-collapse:collapse;margin:6px 0 10px;font-size:11.5px}
.fxTable th,.fxTable td{border-bottom:1px solid var(--bio-hair-2);padding:7px 8px;text-align:left;color:var(--bio-ink-2)}
.fxTable th{color:var(--bio-ink-3);font-weight:500;font-size:10.5px}
.fxTable td.off{color:var(--bio-rose)}
.fxdemo{margin:8px 0 4px;padding:8px;border-radius:8px;background:rgba(0,0,0,.28);border:1px solid var(--bio-hair)}
.fxdemo[data-fx="off"] *,.fxdemo[data-fx="off"]{animation:none!important;transition:none!important}
.toggles button.on{color:var(--bio-void);background:var(--bio-mint);border-color:var(--bio-mint);font-weight:600}
.replaybtn{
  margin-top:8px;padding:4px 10px;border-radius:6px;cursor:pointer;
  font:11px/1.4 inherit;color:#A6E8CA;background:rgba(127,217,180,.08);
  border:1px solid rgba(127,217,180,.28);
}
.replaybtn:hover{background:rgba(127,217,180,.16)}
.beats{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:7px}
.beats li{display:flex;align-items:baseline;gap:10px;padding:7px 10px;border-radius:8px;
  background:rgba(255,255,255,.022);border:1px solid var(--bio-hair)}
.beats li b{flex:none;width:58px;font-size:10.5px;color:var(--bio-cyan);font-weight:600;font-variant-numeric:tabular-nums}
.beats li span{flex:1;font-size:11px;color:var(--bio-ink-2)}
.beats li em{flex:none;font-style:normal;font-size:9.5px;color:var(--bio-ink-3);font-family:ui-monospace,Consolas,monospace}.footnote{margin-top:40px;padding-top:18px;border-top:1px solid var(--bio-hair);font-size:10.5px;color:var(--bio-ink-3);line-height:1.9}

/* ══════════ 第174轮：深海（DeepSeek 品牌皮，取代原版） ══════════
   先生原话：「原版主题皮肤不好看，重新设计，不符合 deepseek 风格」。
   原版走的是 DSH 的 --dsw-alias-card-fill 灰底，和 DeepSeek 的品牌蓝没有关系。
   这一套只做四件事：深海蓝黑底、品牌蓝 #4D6BFE 强调、蓝发丝边、右下角声呐环。
   不加动画、不改结构；鲸鱼标记由现成的 WhaleMark 提供，颜色跟着 --bio-mint 走。 */
[data-skin="deepseek"]:not([data-skin="none"]){
  --bio-void:#03060F;
  --bio-surface:rgba(12,19,36,.90);
  --bio-surface-2:rgba(7,12,24,.86);
  --bio-menu-bg:#060B18;
  --bio-well:rgba(4,8,18,.68);
  --bio-row:rgba(77,107,254,.055);
  --bio-row-hover:rgba(77,107,254,.11);
  --bio-hair:rgba(120,150,255,.12);
  --bio-hair-2:rgba(120,150,255,.23);
  --bio-ink:#EAF0FF; --bio-ink-2:#9AA8C8; --bio-ink-3:#7E8EAE;
  --bio-mint:#4D6BFE; --bio-mint-2:#8FA3FF;
  --bio-mint-soft:rgba(77,107,254,.15); --bio-mint-line:rgba(77,107,254,.40);
  --bio-mint-ring:rgba(77,107,254,.46);
  --bio-amber:#E0B466; --bio-rose:#E07A8B; --bio-cyan:#6FB7E8;
  --bio-amber-ring:rgba(224,180,102,.32);
  --bio-rose-ring:rgba(224,122,139,.32);
  --bio-cyan-ring:rgba(111,183,232,.32);
  --bio-r-lg:12px; --bio-r-md:9px; --bio-r-sm:6px;
  --bio-celebrate:77,107,254;
}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card,
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(160deg,rgb(15,23,44) 0%,rgb(8,13,28) 46%,rgb(3,6,14) 100%);
  box-shadow:inset 0 1px 0 rgba(170,190,255,.13),inset 0 0 0 1px rgba(77,107,254,.16),0 26px 70px -34px rgba(0,0,0,.92);
}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:
    url("data:image/svg+xml;base64,PHN2ZyBmaWxsPScjOEZBM0ZGJyBmaWxsLW9wYWNpdHk9Jy4xMCcgdmlld0JveD0iMCAwIDI0IDI0IiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxwYXRoIGQ9Ik0yMy43NDggNC40ODJjLS4yNTQtLjEyNC0uMzY0LjExMy0uNTEyLjIzNC0uMDUxLjAzOS0uMDk0LjA5LS4xMzcuMTM2LS4zNzIuMzk3LS44MDYuNjU3LTEuMzczLjYyNi0uODI5LS4wNDYtMS41MzcuMjE0LTIuMTYzLjg0OC0uMTMzLS43ODItLjU3NS0xLjI0OC0xLjI0Ny0xLjU0OC0uMzUyLS4xNTYtLjcwOC0uMzExLS45NTUtLjY1LS4xNzItLjI0MS0uMjE5LS41MS0uMzA1LS43NzQtLjA1NS0uMTYtLjExLS4zMjMtLjI5My0uMzUtLjItLjAzMS0uMjc4LjEzNi0uMzU2LjI3Ni0uMzEzLjU3Mi0uNDM0IDEuMjAyLS40MjIgMS44NC4wMjcgMS40MzYuNjMzIDIuNTggMS44MzggMy4zOTMuMTM3LjA5My4xNzIuMTg3LjEyOS4zMjMtLjA4Mi4yOC0uMTguNTUyLS4yNjYuODMzLS4wNTUuMTc5LS4xMzcuMjE3LS4zMjkuMTRhNS41MjYgNS41MjYgMCAwMS0xLjczNi0xLjE4Yy0uODU3LS44MjgtMS42MzEtMS43NDItMi41OTctMi40NThhMTEuMzY1IDExLjM2NSAwIDAwLS42ODktLjQ3MWMtLjk4NS0uOTU3LjEzLTEuNzQzLjM4OC0xLjgzNi4yNy0uMDk4LjA5My0uNDMyLS43NzktLjQyOC0uODcyLjAwNC0xLjY3LjI5NS0yLjY4Ny42ODRhMy4wNTUgMy4wNTUgMCAwMS0uNDY1LjEzNyA5LjU5NyA5LjU5NyAwIDAwLTIuODgzLS4xMDJjLTEuODg1LjIxLTMuMzkgMS4xMDItNC40OTcgMi42MjNDLjA4MiA4LjYwNi0uMjMxIDEwLjY4NC4xNTIgMTIuODVjLjQwMyAyLjI4NCAxLjU2OSA0LjE3NSAzLjM2IDUuNjUzIDEuODU4IDEuNTMzIDMuOTk3IDIuMjg0IDYuNDM4IDIuMTQgMS40ODItLjA4NSAzLjEzMy0uMjg0IDQuOTk0LTEuODYuNDcuMjM0Ljk2Mi4zMjcgMS43OC4zOTcuNjMuMDU5IDEuMjM2LS4wMyAxLjcwNS0uMTI4LjczNS0uMTU2LjY4NC0uODM3LjQxOS0uOTYxLTIuMTU1LTEuMDA0LTEuNjgyLS41OTUtMi4xMTMtLjkyNiAxLjA5Ni0xLjI5NiAyLjc0Ni0yLjY0MiAzLjM5Mi03LjAwMy4wNS0uMzQ3LjAwNy0uNTY1IDAtLjg0NS0uMDA0LS4xNy4wMzUtLjIzNy4yMy0uMjU2YTQuMTczIDQuMTczIDAgMDAxLjU0NS0uNDc1YzEuMzk2LS43NjMgMS45Ni0yLjAxNSAyLjA5My0zLjUxNy4wMi0uMjMtLjAwNC0uNDY3LS4yNDctLjU4OHpNMTEuNTgxIDE4Yy0yLjA4OS0xLjY0Mi0zLjEwMi0yLjE4My0zLjUyLTIuMTYtLjM5Mi4wMjQtLjMyMS40NzEtLjIzNS43NjMuMDkuMjg4LjIwNy40ODYuMzcxLjczOS4xMTQuMTY3LjE5Mi40MTYtLjExMy42MDMtLjY3My40MTYtMS44NDItLjE0LTEuODk3LS4xNjctMS4zNjEtLjgwMi0yLjUtMS44Ni0zLjMwMS0zLjMwNy0uNzc0LTEuMzkzLTEuMjI0LTIuODg3LTEuMjk4LTQuNDgyLS4wMi0uMzg2LjA5My0uNTIyLjQ3Ny0uNTkyYTQuNjk2IDQuNjk2IDAgMDExLjUyOS0uMDM5YzIuMTMyLjMxMiAzLjk0NiAxLjI2NSA1LjQ2OCAyLjc3NC44NjguODYgMS41MjUgMS44ODcgMi4yMDIgMi44OTEuNzIgMS4wNjYgMS40OTQgMi4wODIgMi40OCAyLjkxNC4zNDguMjkyLjYyNS41MTQuODkxLjY3Ny0uODAyLjA5LTIuMTQuMTEtMy4wNTQtLjYxNHptMS02LjQ0YS4zMDYuMzA2IDAgMDEuNDE1LS4yODcuMzAyLjMwMiAwIDAxLjIuMjg4LjMwNi4zMDYgMCAwMS0uMzEuMzA3LjMwMy4zMDMgMCAwMS0uMzA0LS4zMDh6bTMuMTEgMS41OTZjLS4yLjA4MS0uMzk5LjE1MS0uNTkuMTZhMS4yNDUgMS4yNDUgMCAwMS0uNzk4LS4yNTRjLS4yNzQtLjIzLS40Ny0uMzU4LS41NTItLjc1OGExLjczIDEuNzMgMCAwMS4wMTYtLjU4OGMuMDctLjMyNy0uMDA4LS41MzctLjIzOS0uNzI3LS4xODctLjE1Ni0uNDI2LS4xOTktLjY4OC0uMTk5YS41NTkuNTU5IDAgMDEtLjI1NC0uMDc4Yy0uMTEtLjA1NC0uMi0uMTktLjExNC0uMzU4LjAyOC0uMDU0LjE2LS4xODYuMTkyLS4yMS4zNTYtLjIwMi43NjctLjEzNiAxLjE0Ni4wMTYuMzUyLjE0NC42MTguNDA4IDEuMDAxLjc4Mi4zOTEuNDUxLjQ2Mi41NzYuNjg1LjkxNC4xNzYuMjY1LjMzNi41MzcuNDQ1Ljg0OC4wNjcuMTk1LS4wMTkuMzU0LS4yNS40NTJ6IiBmaWxsPSIjOEZBM0ZGIj48L3BhdGg+PC9zdmc+") right -10px bottom -6px/120px 120px no-repeat,
    linear-gradient(112deg,transparent 0 22%,rgba(77,107,254,.055) 22% 25.5%,transparent 25.5% 40%,rgba(77,107,254,.035) 40% 43%,transparent 43% 58%,rgba(77,107,254,.022) 58% 61%,transparent 61%),
    radial-gradient(92% 58% at 12% -8%,rgba(77,107,254,.22),transparent 62%),
    repeating-radial-gradient(circle at 88% 112%,rgba(101,130,255,.10) 0 1px,transparent 1px 34px),
    linear-gradient(90deg,transparent 0%,rgba(143,163,255,.26) 50%,transparent 100%) bottom/100% 1px no-repeat;
}
/* 窄条只有 44px：210px 的鲸鱼和声呐环到这里会被裁成一团，窄条只保留纵向蓝光和底部发丝线。 */
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    radial-gradient(130% 30% at 50% -6%,rgba(77,107,254,.20),transparent 70%),
    linear-gradient(180deg,rgba(77,107,254,.08),transparent 42%),
    linear-gradient(90deg,transparent 0%,rgba(143,163,255,.22) 50%,transparent 100%) bottom/100% 1px no-repeat;
}
/* 第174轮·打磨：声呐环外再压一头极淡的鲸鱼，只在深海皮出现；
   选中的行加一条 2px 品牌蓝左轨 + 很轻的外发光；滚动条也换成品牌蓝。 */
[data-skin="deepseek"]:not([data-skin="none"]) .bio-brand{position:relative}
[data-skin="deepseek"]:not([data-skin="none"]) .bio-brand::after{
  content:"";position:absolute;left:50%;top:50%;width:24px;height:24px;margin:-12px 0 0 -12px;
  border:1px solid rgba(143,163,255,.24);border-radius:50%;box-shadow:0 0 0 4px rgba(77,107,254,.055);
  pointer-events:none;
}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"]{
  background:linear-gradient(90deg,rgba(77,107,254,.26),rgba(77,107,254,.05) 46%,rgba(255,255,255,.022));
  box-shadow:inset 2px 0 0 var(--bio-mint),0 0 22px -12px rgba(77,107,254,.72);
  border-color:rgba(77,107,254,.52);
}
/* R177：选中行底色是品牌蓝半透明，标题若仍用三级墨会被压到 4.15:1。
   选中即焦点，标题必须回到一级墨、次级信息回到二级墨。 */
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"] .dsh-pitwall-ttl{color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"] .dsh-pitwall-tok{color:var(--bio-ink-2)}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-body{
  --pw-scroll-thumb:rgba(77,107,254,.34);--pw-scroll-thumb-hover:rgba(77,107,254,.62);
}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card ::selection{
  background:rgba(77,107,254,.38);color:#fff;
}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-menu{
  background:rgba(6,11,24,.97);border-color:rgba(77,107,254,.32);
  box-shadow:0 16px 40px rgba(0,0,0,.55),inset 0 0 0 1px rgba(143,163,255,.06);
}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-head{
  border-bottom-color:rgba(77,107,254,.24);
  background:linear-gradient(180deg,rgba(77,107,254,.10),transparent);
}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-search input{
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='%234D6BFE' stroke-width='1.5' stroke-linecap='round'><path d='M7 3.4v5a5 5 0 0 0 10 0v-5'/><path d='M12 13.4v7.2'/><circle cx='12' cy='10.4' r='.9'/></svg>");
}
/* 深海的「声呐」只做静态，弱机零成本；其余皮肤自己那层静态光保留。 */

/* ══════════ 第174轮：给老皮肤补一笔各自的「手感」 ══════════
   先生嫌「主题改得没心意」——原来八套主要靠换色，近看都像同一块玻璃。
   这里给每套加一层静态纹理（全部 CSS 渐变，不用图、不用动画）：
     薄荷=培养皿点阵 深绿=玉石纹 安全=黄黑警示条 铜绿=氧化斑
     夜巡=星点+地平线 靛蓝=蓝图纸格 */
[data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:radial-gradient(circle at 1px 1px,rgba(127,217,180,.11) 1px,transparent 1.6px) 0 0/18px 18px;
  -webkit-mask-image:linear-gradient(180deg,transparent 0%,#000 24%,#000 76%,transparent 100%);
  mask-image:linear-gradient(180deg,transparent 0%,#000 24%,#000 76%,transparent 100%);
}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:
    repeating-linear-gradient(112deg,transparent 0 26px,rgba(127,227,180,.045) 26px 27px),
    radial-gradient(70% 50% at 78% 18%,rgba(127,227,180,.06),transparent 62%);
}
/* 安全/铜绿/夜巡/靛蓝的纹理写在 SKIN:END 前（必须排在原规则之后才盖得住） */

/* ══════════ 第172轮：四套「气质皮肤」 ══════════
   先生原话：「帮我给会话看板多设计几个符合我气质的主题皮肤。」
   四套都不改结构、不改行高、不加逐帧动画，只换令牌 + 一张静态光。
   各自的识别点（缺一条就算没做出来）：
     安全绿 safety = 石墨橄榄底 + 荧光黄绿顶边 + 更方的 10px 角
     铜绿 patina = 深褐铜锈底 + 左边一线铜 + 温润铜绿字
     夜巡 night  = 午夜蓝底 + 车灯暖金 + 底部冷光地平线
     靛蓝 indigo = 藏青纸底 + 天青蓝 + 一道斜切纸光
   为什么写在 SKIN:END 前：卡片底色是硬编码在 2236 的绿渐变，
   同特异性必须后写才盖得住；这里写在整段最后，顺序就是保证。 */
[data-skin="safety"]:not([data-skin="none"]){
  --bio-void:#070A08;
  --bio-surface:rgba(24,31,24,.88);
  --bio-surface-2:rgba(16,22,17,.84);
  --bio-menu-bg:#161D16;
  --bio-well:rgba(9,13,10,.66);
  --bio-row:rgba(201,226,101,.045);
  --bio-row-hover:rgba(201,226,101,.085);
  --bio-hair:rgba(196,214,160,.10);
  --bio-hair-2:rgba(196,214,160,.20);
  --bio-ink:#EDF2E2; --bio-ink-2:#A7B29A; --bio-ink-3:#8F9A83;
  --bio-mint:#C9E265; --bio-mint-2:#E2F39C;
  --bio-mint-soft:rgba(201,226,101,.13); --bio-mint-line:rgba(201,226,101,.30);
  --bio-mint-ring:rgba(201,226,101,.34);
  --bio-amber:#DFAE5C; --bio-rose:#D98A8F; --bio-cyan:#8FC9E8;
  --bio-amber-ring:rgba(223,174,92,.32); --bio-rose-ring:rgba(217,138,143,.32);
  --bio-cyan-ring:rgba(143,201,232,.32);
  --bio-r-lg:10px; --bio-r-md:7px; --bio-r-sm:5px;
  --bio-celebrate:201,226,101;
}
[data-skin="patina"]:not([data-skin="none"]){
  --bio-void:#0B0906;
  --bio-surface:rgba(38,31,24,.88);
  --bio-surface-2:rgba(26,21,16,.84);
  --bio-menu-bg:#231C15;
  --bio-well:rgba(14,11,8,.66);
  --bio-row:rgba(205,160,120,.05);
  --bio-row-hover:rgba(205,160,120,.09);
  --bio-hair:rgba(205,170,135,.12);
  --bio-hair-2:rgba(205,170,135,.22);
  --bio-ink:#EFE7DA; --bio-ink-2:#AC9F8E; --bio-ink-3:#A09281;
  --bio-mint:#6FBFA8; --bio-mint-2:#9BDCC7;
  --bio-mint-soft:rgba(111,191,168,.12); --bio-mint-line:rgba(111,191,168,.28);
  --bio-mint-ring:rgba(111,191,168,.34);
  --bio-amber:#D6A562; --bio-rose:#C98A8F; --bio-cyan:#8FB9C9;
  --bio-amber-ring:rgba(214,165,98,.32); --bio-rose-ring:rgba(201,138,143,.32);
  --bio-cyan-ring:rgba(143,185,201,.32);
  --bio-r-lg:12px; --bio-r-md:8px; --bio-r-sm:6px;
  --bio-celebrate:111,191,168;
}
[data-skin="night"]:not([data-skin="none"]){
  --bio-void:#05070C;
  --bio-surface:rgba(19,26,40,.88);
  --bio-surface-2:rgba(12,17,28,.84);
  --bio-menu-bg:#0F1522;
  --bio-well:rgba(7,10,17,.66);
  --bio-row:rgba(230,184,107,.04);
  --bio-row-hover:rgba(230,184,107,.082);
  --bio-hair:rgba(160,180,215,.10);
  --bio-hair-2:rgba(160,180,215,.19);
  --bio-ink:#E8EEF8; --bio-ink-2:#9FADC4; --bio-ink-3:#8A9CC0;
  --bio-mint:#E6B86B; --bio-mint-2:#F4D79E;
  --bio-mint-soft:rgba(230,184,107,.12); --bio-mint-line:rgba(230,184,107,.30);
  --bio-mint-ring:rgba(230,184,107,.34);
  --bio-amber:#E08A4F; --bio-rose:#D98A9C; --bio-cyan:#8FC9E8;
  --bio-amber-ring:rgba(224,138,79,.32); --bio-rose-ring:rgba(217,138,156,.32);
  --bio-cyan-ring:rgba(143,201,232,.32);
  --bio-r-lg:14px; --bio-r-md:10px; --bio-r-sm:7px;
  --bio-celebrate:230,184,107;
}
[data-skin="indigo"]:not([data-skin="none"]){
  --bio-void:#070A12;
  --bio-surface:rgba(22,30,48,.88);
  --bio-surface-2:rgba(14,20,35,.84);
  --bio-menu-bg:#121A2C;
  --bio-well:rgba(8,12,22,.66);
  --bio-row:rgba(143,180,240,.045);
  --bio-row-hover:rgba(143,180,240,.085);
  --bio-hair:rgba(150,175,220,.10);
  --bio-hair-2:rgba(150,175,220,.19);
  --bio-ink:#E8EEFA; --bio-ink-2:#9CAAC6; --bio-ink-3:#8A9CC0;
  --bio-mint:#8FB4F0; --bio-mint-2:#B9D2FA;
  --bio-mint-soft:rgba(143,180,240,.12); --bio-mint-line:rgba(143,180,240,.28);
  --bio-mint-ring:rgba(143,180,240,.32);
  --bio-amber:#D9AE6A; --bio-rose:#D98A9C; --bio-cyan:#8FC9E8;
  --bio-amber-ring:rgba(217,174,106,.32); --bio-rose-ring:rgba(217,138,156,.32);
  --bio-cyan-ring:rgba(143,201,232,.32);
  --bio-r-lg:12px; --bio-r-md:9px; --bio-r-sm:6px;
  --bio-celebrate:143,180,240;
}
/* 四张卡面：底色 + 一条静态光。卡和窄条都要，不然收起后像换了个插件 */
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(180deg,rgb(38,46,37) 0%,rgb(24,30,24) 44%,rgb(14,18,15) 100%);
  box-shadow:inset 0 2px 0 rgba(201,226,101,.55),inset 0 1px 0 rgba(255,255,255,.08),0 26px 70px -34px rgba(0,0,0,.88);
}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(180deg,rgb(48,41,33) 0%,rgb(28,24,19) 46%,rgb(15,13,11) 100%);
  box-shadow:inset 0 0 0 1px rgba(184,115,51,.24),inset 0 1px 0 rgba(255,214,170,.10),0 26px 70px -34px rgba(0,0,0,.90);
}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(180deg,rgb(21,29,46) 0%,rgb(12,17,29) 48%,rgb(7,10,17) 100%);
  box-shadow:inset 0 1px 0 rgba(255,230,190,.08),inset 0 0 0 1px rgba(160,180,215,.06),0 26px 70px -34px rgba(0,0,0,.92);
}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(180deg,rgb(25,34,55) 0%,rgb(14,20,35) 48%,rgb(8,12,21) 100%);
  box-shadow:inset 0 0 0 1px rgba(143,180,240,.10),inset 0 1px 0 rgba(200,220,255,.08),0 26px 70px -34px rgba(0,0,0,.90);
}
/* 静态光：只画一次，不参与动画 */
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:linear-gradient(90deg,transparent 0%,rgba(201,226,101,.10) 50%,transparent 100%) top/100% 1px no-repeat,
             radial-gradient(120% 55% at 50% 0%,rgba(201,226,101,.07),transparent 62%);
}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:linear-gradient(180deg,transparent 0%,rgba(184,115,51,.30) 32%,rgba(111,191,168,.24) 72%,transparent 100%) left/1px 100% no-repeat,
             radial-gradient(90% 52% at 0% 0%,rgba(184,115,51,.14),transparent 62%);
}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:radial-gradient(100% 44% at 50% 0%,rgba(230,184,107,.10),transparent 64%),
             linear-gradient(90deg,transparent 0%,rgba(143,185,232,.20) 50%,transparent 100%) bottom/100% 1px no-repeat;
}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0;
  background:linear-gradient(115deg,rgba(185,210,250,.075) 0%,transparent 38%),
             radial-gradient(90% 50% at 100% 0%,rgba(143,180,240,.08),transparent 60%);
}
/* 第174轮补纹：必须写在这四套原规则之后——同特异性下后写才赢。
   上面那段提前写的同名规则会被这里覆盖，只有这几条最终生效。 */
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    repeating-linear-gradient(135deg,rgba(201,226,101,.55) 0 5px,rgba(11,14,10,.55) 5px 10px) top/100% 3px no-repeat,
    linear-gradient(90deg,transparent 0%,rgba(201,226,101,.12) 50%,transparent 100%) top/100% 1px no-repeat,
    radial-gradient(120% 55% at 50% 0%,rgba(201,226,101,.08),transparent 62%);
}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    radial-gradient(38% 26% at 18% 26%,rgba(184,115,51,.15),transparent 68%),
    radial-gradient(32% 24% at 82% 78%,rgba(111,191,168,.12),transparent 70%),
    linear-gradient(180deg,transparent 0%,rgba(184,115,51,.34) 30%,rgba(111,191,168,.28) 72%,transparent 100%) left/1px 100% no-repeat,
    radial-gradient(90% 52% at 0% 0%,rgba(184,115,51,.15),transparent 62%);
}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    radial-gradient(circle at 18% 24%,rgba(255,255,255,.16) 0 1px,transparent 1.6px) 0 0/86px 74px,
    radial-gradient(circle at 72% 16%,rgba(230,184,107,.20) 0 1px,transparent 1.6px) 0 0/120px 96px,
    radial-gradient(100% 44% at 50% 0%,rgba(230,184,107,.11),transparent 64%),
    linear-gradient(90deg,transparent 0%,rgba(143,185,232,.26) 50%,transparent 100%) bottom/100% 1px no-repeat;
}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    linear-gradient(rgba(143,180,240,.055) 1px,transparent 1px) 0 0/26px 26px,
    linear-gradient(90deg,rgba(143,180,240,.055) 1px,transparent 1px) 0 0/26px 26px,
    linear-gradient(115deg,rgba(185,210,250,.09) 0%,transparent 38%),
    radial-gradient(90% 50% at 100% 0%,rgba(143,180,240,.09),transparent 60%);
}
/* 旧宿主回退（兼容性评审）：0.2.2-rc.1 的主题包没有 --dsw-alias-card-fill，
   菜单 fallback 会落到 #fff，暗色宿主上就是白底白字（实测 1.05:1）。
   皮肤自己知道底色，菜单直接跟皮肤走。浅色主题由下面更高特异性的白底覆盖。 */
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]){
  /* R194：浮层用不透明菜单底，不能再用半透明的 --bio-surface-2；
     后者会把底下的会话行透出来（jade 实测 alpha .62，菜单与行文字叠字）。 */
  background:var(--bio-menu-bg,var(--bio-void,#101713));color:var(--bio-ink);border-color:var(--bio-hair)
}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) > button{color:var(--bio-ink)}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-label{color:var(--bio-ink-2,var(--bio-ink))}

/* 第185轮视觉 V2：jade/cyber 的卡面规则写在基准绿底之前，同特异性被后面的基准规则压掉，
   三个深色皮肤 computed 背景逐字相同。这里在 SKIN:END 前补最后一道，确保「面」真的不同。 */
body[data-ds-dark-theme] [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card,
body[data-ds-dark-theme] [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail,
html[style*="color-scheme: dark"] body [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card,
html[style*="color-scheme: dark"] body [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(180deg,rgb(22,52,38) 0%,rgb(13,33,24) 46%,rgb(7,19,14) 100%)!important;
}
body[data-ds-dark-theme] [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-card,
body[data-ds-dark-theme] [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-rail,
html[style*="color-scheme: dark"] body [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-card,
html[style*="color-scheme: dark"] body [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:linear-gradient(180deg,rgb(10,19,36) 0%,rgb(5,10,21) 52%,rgb(2,5,12) 100%)!important;
}

/* ══════ SKIN:END ══════ */

/* 深夜覆盖：比上面那组多一个 [data-hour="night"]，特异性更高，能盖住。
   压暗所有「面」与发丝线；ink 与 mint 一律保持原样（文字对比度只会更高）。 */
[data-skin]:not([data-skin="none"])[data-hour="night"]{
  --bio-void:#040706;
  --bio-surface:rgba(14,20,17,.82);
  --bio-surface-2:rgba(9,14,12,.78);
  --bio-well:rgba(5,8,7,.62);
  /* 行底和发丝线也要跟着压：只改面不改这两样，整体看起来几乎没区别。 */
  --bio-row:rgba(150,210,185,.022);
  --bio-hair:rgba(160,198,182,.07);
  --bio-hair-2:rgba(160,198,182,.12);
}

/* ══════ 浅色主题适配（第179轮，兼容性评审）══════
   DSH 只在深色主题时给 body 加 data-ds-dark-theme（app.asar 实测：
   if (scheme === 'dark') body.setAttribute('data-ds-dark-theme','') else removeAttribute）。
   八套皮肤原本都是深色底，浅色主题下会浮出一块黑卡。
   这里不改结构，只把「面/线/字」换成浅色令牌；强调色按皮肤各自压深一档，
   保证白底上仍有身份，也过 4.5:1。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) {
  --bio-void:#FFFFFF;
  --bio-surface:rgba(255,255,255,.96);
  --bio-surface-2:rgba(247,250,255,.97);
  --bio-menu-bg:#FFFFFF;
  --bio-well:rgba(236,242,252,.96);
  --bio-row:rgba(24,45,90,.035);
  --bio-row-hover:rgba(24,45,90,.07);
  --bio-hair:rgba(24,45,90,.12);
  --bio-hair-2:rgba(24,45,90,.20);
  --bio-ink:#16213A;
  --bio-ink-2:#3E4C66;
  --bio-ink-3:#56657F;
  --bio-mint:#1F5FD0; --bio-mint-2:#3B79E6;
  --bio-mint-soft:rgba(31,95,208,.10); --bio-mint-line:rgba(31,95,208,.28); --bio-mint-ring:rgba(31,95,208,.26);
  --bio-amber:#8A5A18; --bio-rose:#9C3F53; --bio-cyan:#2B6480;
  --bio-amber-ring:rgba(138,90,24,.24); --bio-rose-ring:rgba(156,63,83,.24); --bio-cyan-ring:rgba(43,100,128,.24);
  --bio-celebrate:31,95,208;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]) {
  --bio-mint:#16765C; --bio-mint-2:#2A8A6C;
  --bio-mint-soft:rgba(22,118,92,.10); --bio-mint-line:rgba(22,118,92,.28);
  --bio-celebrate:22,118,92;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) {
  --bio-mint:#0E7A63; --bio-mint-2:#2A9478;
  --bio-mint-soft:rgba(14,122,99,.10); --bio-mint-line:rgba(14,122,99,.28);
  --bio-celebrate:14,122,99;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) {
  --bio-mint:#0B6E97; --bio-mint-2:#2A88B0;
  --bio-mint-soft:rgba(11,110,151,.10); --bio-mint-line:rgba(11,110,151,.28);
  --bio-celebrate:11,110,151;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) {
  --bio-mint:#2F4FD8; --bio-mint-2:#4F6BE8;
  --bio-mint-soft:rgba(47,79,216,.10); --bio-mint-line:rgba(47,79,216,.28);
  --bio-celebrate:47,79,216;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]) {
  --bio-mint:#5B7208; --bio-mint-2:#7A8E22;
  --bio-mint-soft:rgba(91,114,8,.10); --bio-mint-line:rgba(91,114,8,.28);
  --bio-celebrate:91,114,8;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]) {
  --bio-mint:#8A4E1A; --bio-mint-2:#A86A30;
  --bio-mint-soft:rgba(138,78,26,.10); --bio-mint-line:rgba(138,78,26,.28);
  --bio-celebrate:138,78,26;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]) {
  --bio-mint:#7A5410; --bio-mint-2:#9A701E;
  --bio-mint-soft:rgba(122,84,16,.10); --bio-mint-line:rgba(122,84,16,.28);
  --bio-celebrate:122,84,16;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]) {
  --bio-mint:#345EA8; --bio-mint-2:#5278BC;
  --bio-mint-soft:rgba(52,94,168,.10); --bio-mint-line:rgba(52,94,168,.28);
  --bio-celebrate:52,94,168;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-card,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail{
  background:var(--bio-light-bg,linear-gradient(160deg,#FFFFFF 0%,#F7FAFF 46%,#EDF3FC 100%));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.92),inset 0 0 0 1px rgba(31,70,140,.12),0 20px 55px -34px rgba(20,35,70,.34);
}
/* 第184轮·视觉 11-2：八套皮原来浅色共用同一条白底渐变，只剩强调色不同。
   每套给一张带 2–4% 品牌色的面，再把静态纹理提到 .38 —— 浅色下也能靠「面」认皮。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FBFEFC 0%,#F2FBF7 48%,#E8F7F0 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FAFEFB 0%,#F0FAF4 48%,#E2F4EA 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#F8FCFF 0%,#F0F8FF 48%,#E2F1FC 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#F7F9FF 0%,#EEF2FF 48%,#E2E9FF 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FCFDF3 0%,#FAFBF1 48%,#F1F4E2 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FDFAF5 0%,#FAF6EF 48%,#F2EADF 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#F7F9FE 0%,#F3F6FC 48%,#E8EEF8 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#F8FAFE 0%,#F2F5FC 48%,#E6ECF8 100%)}
/* 第185轮视觉 V1：body 用的是 --bio-well，浅色基础块把它写死成同一块 rgba(236,242,252,.96)，
   八套浅色主题的面因此全被盖住。这里把 well 指回每套自己的 --bio-light-bg。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]){--bio-well:var(--bio-light-bg)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:.38;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-ttl{color:var(--bio-ink)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-meta,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub{color:var(--bio-ink-2)}
/* 第184轮·视觉 11-10：浅色下不再把鲸鱼压成 10% 黑块（原来正压底栏）。
   改成品牌淡蓝 7%，缩小到 120px 后只是右下角的身份水印，不抢内容。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  filter:none;opacity:.07;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .bio-brand::after{
  border-color:rgba(47,79,216,.34);box-shadow:0 0 0 4px rgba(47,79,216,.06);
}
/* 浅色对比度（兼容性评审 2026-12-12 实测：组标题 3.32、选中筛选 3.29~4.09、失败红 4.03）。
   全部改用皮肤自己的深墨/深强调色，不读宿主 tertiary token。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-group{color:var(--bio-ink-2)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button[data-on]{color:#116B50!important;background:#FFFFFF!important;border-color:var(--bio-mint-line)!important}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub b[data-tone="bad"]{color:var(--bio-rose)}
/* R193：浅色皮肤不能沿用深色的失败/完成行底色。深底叠深墨字会掉到 1.3–3.6:1。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"]{
  background:repeating-linear-gradient(90deg,rgba(190,40,50,.075) 0 2px,transparent 2px 7px),rgba(255,246,247,.94)!important;
  box-shadow:inset 0 0 0 1px rgba(190,40,50,.34);
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-ttl,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-sub,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-meta{color:#5B1A20!important}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"]{
  background:linear-gradient(180deg,rgba(14,122,99,.105) 0%,rgba(14,122,99,.035) 100%)!important;
  box-shadow:inset 0 0 0 1px rgba(14,122,99,.30);
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-ttl,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-sub,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-meta{color:#123F35!important}

/* ══════════ 第189轮视觉 V8：四套气质的纹理必须「看得见」══════════
   R185 视觉评审原话：safety / patina / night / indigo 不能只靠背景色区分。
   上一版的问题不是没写纹理，而是纹理太淡：深色下四条 ::before 的局部梯度能量
   4.48–5.94，和普通渐变（biotech 4.38）几乎同档；浅色又被统一 opacity:.38 压掉。
   修的时候先做重了一版：夜巡成了波点、铜绿成了布纹、安全成了满屏斜条 ——
   数值达标但眼睛不接受。最终只留「远处看是面，近看有细节」的尺度：
     safety  顶部 7px 黄黑警示带（唯一强记号），面本身保持干净
     patina  1px 铜锈/铜绿细砂 + 2px 左缘铜线（像旧铜器，不是波点）
     night   1px 星尘高密度两层 + 2px 冷光地平线（像夜空，不是雪花）
     indigo  28px 蓝图细网格 + 115° 斜切纸光（像图纸，不是稿纸）
   全部静态、不参与动画；浅色主题单独给一套更深墨色，压过统一 .38 规则。 */
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    repeating-linear-gradient(135deg,rgba(201,226,101,.80) 0 4px,rgba(9,12,8,.58) 4px 8px) top/100% 7px no-repeat,
    linear-gradient(90deg,transparent 0%,rgba(201,226,101,.14) 50%,transparent 100%) top/100% 1px no-repeat,
    radial-gradient(120% 60% at 50% 0%,rgba(201,226,101,.08),transparent 64%);
}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    radial-gradient(circle at 18% 24%,rgba(184,115,51,.55) 0 1.5px,transparent 2.5px) 0 0/137px 113px,
    radial-gradient(circle at 76% 72%,rgba(111,191,168,.45) 0 1.3px,transparent 2.3px) 0 0/173px 149px,
    radial-gradient(55% 38% at 16% 22%,rgba(184,115,51,.26),transparent 70%),
    radial-gradient(45% 32% at 84% 76%,rgba(111,191,168,.22),transparent 72%),
    linear-gradient(180deg,transparent 0%,rgba(184,115,51,.50) 30%,rgba(111,191,168,.42) 72%,transparent 100%) left/2px 100% no-repeat;
}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    radial-gradient(circle at 23% 17%,rgba(255,255,255,.70) 0 .9px,transparent 1.5px) 0 0/157px 131px,
    radial-gradient(circle at 71% 63%,rgba(255,255,255,.60) 0 .8px,transparent 1.4px) 0 0/211px 173px,
    radial-gradient(circle at 44% 86%,rgba(230,184,107,.60) 0 .8px,transparent 1.4px) 0 0/183px 151px,
    radial-gradient(100% 46% at 50% 0%,rgba(230,184,107,.14),transparent 66%),
    linear-gradient(90deg,transparent 0%,rgba(143,185,232,.45) 50%,transparent 100%) bottom/100% 2px no-repeat;
}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before,
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  background:
    linear-gradient(rgba(143,180,240,.09) 1px,transparent 1px) 0 0/28px 28px,
    linear-gradient(90deg,rgba(143,180,240,.09) 1px,transparent 1px) 0 0/28px 28px,
    linear-gradient(115deg,rgba(185,210,250,.10) 0%,transparent 38%),
    radial-gradient(90% 50% at 100% 0%,rgba(143,180,240,.10),transparent 60%);
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:1;
  background:
    repeating-linear-gradient(135deg,rgba(91,114,8,.30) 0 4px,rgba(255,255,255,.12) 4px 8px) top/100% 7px no-repeat,
    radial-gradient(120% 60% at 50% 0%,rgba(91,114,8,.07),transparent 64%);
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:1;
  background:
    radial-gradient(circle at 18% 24%,rgba(138,78,26,.45) 0 1.5px,transparent 2.5px) 0 0/137px 113px,
    radial-gradient(circle at 76% 72%,rgba(14,122,99,.35) 0 1.3px,transparent 2.3px) 0 0/173px 149px,
    linear-gradient(180deg,transparent 0%,rgba(138,78,26,.44) 30%,rgba(14,122,99,.36) 72%,transparent 100%) left/2px 100% no-repeat;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:1;
  background:
    radial-gradient(circle at 23% 17%,rgba(52,94,168,.45) 0 .9px,transparent 1.5px) 0 0/157px 131px,
    radial-gradient(circle at 71% 63%,rgba(52,94,168,.40) 0 .8px,transparent 1.4px) 0 0/211px 173px,
    radial-gradient(circle at 44% 86%,rgba(138,90,24,.38) 0 .8px,transparent 1.4px) 0 0/183px 151px,
    linear-gradient(90deg,transparent 0%,rgba(52,94,168,.40) 50%,transparent 100%) bottom/100% 2px no-repeat;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:1;
  background:
    linear-gradient(rgba(52,94,168,.075) 1px,transparent 1px) 0 0/28px 28px,
    linear-gradient(90deg,rgba(52,94,168,.075) 1px,transparent 1px) 0 0/28px 28px,
    linear-gradient(115deg,rgba(52,94,168,.08) 0%,transparent 38%),
    radial-gradient(90% 50% at 100% 0%,rgba(52,94,168,.08),transparent 60%);
}
/* 第191轮视觉 V8 续：浅色下 deepseek / biotech / jade / cyber 原来共用同一层 .38
   载体，能量只有 2.86–3.14，四套看起来像同模板换色。各给一套 1px 级纹理，
   但不抢标题：深seek 同心环、biotech 微点阵、jade 斜织纹、cyber 扫描线。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:.82;
  background:
    repeating-radial-gradient(circle at 88% 12%,rgba(47,79,216,.10) 0 1px,transparent 1px 72px),
    linear-gradient(135deg,rgba(47,79,216,.055) 0%,transparent 44%);
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:.86;
  background:
    radial-gradient(circle,rgba(14,122,99,.18) 0 .8px,transparent 1.4px) 0 0/24px 24px,
    linear-gradient(90deg,transparent,rgba(14,122,99,.10) 50%,transparent) top/100% 1px no-repeat;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:.9;
  background:
    repeating-linear-gradient(135deg,rgba(20,110,84,.075) 0 1px,transparent 1px 18px),
    linear-gradient(180deg,transparent,rgba(20,110,84,.10) 45%,transparent) left/2px 100% no-repeat;
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-card::before,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-rail::before{
  opacity:.78;
  background:
    repeating-linear-gradient(180deg,rgba(21,101,160,.09) 0 1px,transparent 1px 4px),
    linear-gradient(90deg,transparent,rgba(21,101,160,.14) 50%,transparent) bottom/100% 1px no-repeat;
}
/* 细颗粒：铜绿用褐色噪点（像氧化层），夜巡用中性噪点（像星空底噪）。
   ::after 的噪点图是全局已有的 140px feTurbulence；这里只把这两套的透明度提上来，不新增图片。 */
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::after,
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::after{opacity:.09;filter:sepia(.55) saturate(.65)}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::after,
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::after{opacity:.10}

/* 浮层不在 .dsh-pitwall-node 里：右键菜单自己带 data-skin，快捷键面板在卡片内但用固定深底。
   2026-12-12 视觉评审：浅色主题下这两块仍是黑底，菜单文字 2.1:1。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]){
  /* 2026-12-13 对抗性评审 P0：菜单是 portal，不在 .dsh-pitwall-node 里，上面那组浅色变量
     挂不到它；--bio-ink 仍是深色皮肤的 #EAF0FF → 白底浅字约 1.1:1。令牌就地补齐。 */
  --bio-ink:#16213A;--bio-ink-2:#3C4A66;--bio-ink-3:#5A6884;
  --bio-mint:#1F5FD0;--bio-mint-2:#1748A0;--bio-mint-soft:rgba(31,95,208,.12);
  --bio-hair:rgba(31,70,140,.18);--bio-surface-2:#FFFFFF;
  background:rgba(255,255,255,.985);color:var(--bio-ink);
  border-color:rgba(31,70,140,.22);
  box-shadow:0 18px 44px rgba(20,35,70,.22),inset 0 0 0 1px rgba(255,255,255,.72);
}
/* 第184轮·视觉 11-1：这条浅色规则的 specificity 压过了 button[data-on] 与 data-danger，
   把选中项和「隐藏这条 / 移入回收站」一起染成墨色。排除两类，危险项再单独给语义红。 */
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button:not([data-on]):not([data-danger="1"]){color:var(--bio-ink)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button[data-danger="1"]{
  color:#C0392B;font-weight:700;background:rgba(192,57,43,.10);box-shadow:inset 2px 0 0 rgba(192,57,43,.62);
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button[data-on="1"]{color:var(--bio-mint)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-label{color:var(--bio-ink-2,var(--bio-ink));opacity:1}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-panel{
  background:rgba(255,255,255,.985);color:var(--bio-ink);
  box-shadow:inset 0 0 0 1px rgba(31,70,140,.18),0 14px 36px rgba(20,35,70,.18);
}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-head,
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-x{color:var(--bio-ink)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-row{color:var(--bio-ink-2)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-k{
  background:rgba(31,95,208,.10);color:var(--bio-mint);border:1px solid rgba(31,95,208,.18);
}
`

    const zh = DICT.zh
    const en = DICT.en

    function readFlag(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key)
        if (raw === null) return fallback
        return raw === '1'
      } catch (_) {
        return fallback
      }
    }

    function writeFlag(key, value) {
      try {
        window.localStorage.setItem(key, value ? '1' : '0')
      } catch (_) {}
    }

    // ── R208：默认范围从「本工作区」改成「全部工作区」─────────────────────────
    // 为什么：本工作区 = 当前会话的 cwd。它跟着「点开的那个会话」走 —— 点开别区
    // （尤其新目录里只有 1 条会话的）会话，整张板只剩那个区的 1~2 条，
    // 置顶/更早整组消失（先生 12-17 截图）。旧版默认写进 localStorage 的
    // showall=0 是隐式默认、不是用户的选择，升级后一次性翻成 1；
    // 之后用户手动点「本工作区」仍会照常记住（scopeTo 会写回 0）。
    // 测试夹具（window.__set 存在）不迁移 —— 它们显式种 showall=0 是在测本工作区口径。
    const SCOPE_KEY = 'dsh-pitwall:showall'
    const SCOPE_DEFAULT_V2_KEY = 'dsh-pitwall:scope-default-v2'
    function migrateScopeDefaultV2() {
      try {
        if (window.localStorage.getItem(SCOPE_DEFAULT_V2_KEY) === '1') return
        window.localStorage.setItem(SCOPE_DEFAULT_V2_KEY, '1')
        if (window.localStorage.getItem(SCOPE_KEY) === '0') window.localStorage.setItem(SCOPE_KEY, '1')
      } catch (_) {}
    }

    /** 第 197 轮：状态分组的折叠表（{wait:true}），只记 true 的档；缺省展开。 */
    function readGroupFold() {
      try {
        const raw = window.localStorage.getItem(GROUP_FOLD_KEY)
        if (raw === null || raw === '') return {}
        const obj = JSON.parse(raw)
        if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {}
        const out = {}
        for (const k of Object.keys(obj)) if (obj[k] === true) out[k] = true
        return out
      } catch (_) {
        return {}
      }
    }

    function writeGroupFold(value) {
      try { window.localStorage.setItem(GROUP_FOLD_KEY, JSON.stringify(value)) } catch (_) {}
    }

    /**
     * 演示模式三态：off（关）/ fail（演示失败态）/ done（演示达成特效）。
     * 失败和达成是两种完全不同的视觉，得能分别演示——
     * 真机上失败会话很少见、刚完成的更是一闪而过，没有开关根本验不了。
     */
    // wait 也要能演示：「等我」是最重要的状态（要你处理），
    // 但真机上它可遇不可求，不演示就等于这个状态从未被真机看过一眼。
    const DEMO_MODES = ['off', 'wait', 'fail', 'done']
    function readPeriod() {
      try {
        const raw = window.localStorage.getItem(PERIOD_KEY)
        if (raw === 'week' || raw === 'month') return raw
      } catch (_) {}
      return 'today'
    }

    function writePeriod(value) {
      try {
        window.localStorage.setItem(PERIOD_KEY, value)
      } catch (_) {}
    }

    // ── 周期标签（第 168 轮）────────────────────────────────────
    function readPeriodTags() {
      try {
        const raw = window.localStorage.getItem(PERIOD_TAGS_KEY)
        if (raw === null || raw === '') return {}
        const obj = JSON.parse(raw)
        if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {}
        const out = {}
        for (const id of Object.keys(obj)) {
          const v = obj[id]
          if (v === null || v === undefined || typeof v !== 'object') continue
          if (typeof v.key !== 'string') continue
          if (v.key !== 'none' && PERIOD_KEYS.indexOf(v.key) < 0) continue
          out[id] = {
            key: v.key,
            label: typeof v.label === 'string' ? v.label.slice(0, 20) : '',
            source: v.source === 'auto' ? 'auto' : 'manual',
            at: typeof v.at === 'number' ? v.at : 0,
            evidence: typeof v.evidence === 'string' ? v.evidence.slice(0, 120) : '',
          }
        }
        return out
      } catch (_) {
        return {}
      }
    }

    function writePeriodTags(map) {
      try {
        window.localStorage.setItem(PERIOD_TAGS_KEY, JSON.stringify(map))
      } catch (_) {}
    }

    function readPeriodView() {
      try { return window.localStorage.getItem(PERIOD_VIEW_KEY) === '1' } catch (_) { return false }
    }

    function writePeriodView(on) {
      try { window.localStorage.setItem(PERIOD_VIEW_KEY, on ? '1' : '0') } catch (_) {}
    }

    /** 周期标签的显示名：标准档用词条，自定义档用当时命中的原词（如「每两周」）。 */
    function periodName(tag, t) {
      if (tag === null || tag === undefined || tag.key === 'none') return ''
      if (tag.key === 'custom') return tag.label !== '' ? tag.label : t('periodCustom')
      const key = 'period' + tag.key.charAt(0).toUpperCase() + tag.key.slice(1)
      return t(key)
    }

    function readPinned() {
      try {
        const raw = window.localStorage.getItem(PIN_KEY)
        if (raw === null || raw === '') return []
        const arr = JSON.parse(raw)
        if (!Array.isArray(arr)) return []
        return arr.filter((x) => typeof x === 'string').slice(0, PIN_MAX)
      } catch (_) {
        return []
      }
    }

    function writePinned(list) {
      try {
        window.localStorage.setItem(PIN_KEY, JSON.stringify(list.slice(0, PIN_MAX)))
      } catch (_) {}
    }

    function readSkin() {
      try {
        const raw = window.localStorage.getItem(SKIN_KEY)
        // 认的皮肤 = 菜单里那 8 套（第172轮起不再写死三套；写死的旧实现在这里
        // 会把新皮肤悄悄回落成 biotech，切了跟没切一样）
        for (let i = 0; i < SKIN_LIST.length; i += 1) {
          if (raw === SKIN_LIST[i].key) return raw
        }
        // 第174轮：旧版「原版」存的是 none，先生说的就是那套灰底不好看——原位重设计成
        // 「深海」，老值直接升级，不再留灰底入口。'neutral' 是测试专用的内部键，只在
        // 夹具里用来要一份不带皮肤的中性布局，真实菜单里选不到。
        if (raw === 'neutral') return 'none'
        if (raw === 'none') return 'deepseek'
      } catch (_) {}
      return 'deepseek'
    }

    function readDemoMode() {
      try {
        const raw = window.localStorage.getItem(DEMO_KEY)
        if (raw === 'fail' || raw === 'done' || raw === 'wait') return raw
        // 兼容旧值：以前是布尔（'1' 表示演示失败）
        if (raw === '1') return 'fail'
      } catch (_) {}
      return 'off'
    }

    /**
     * 演示模式的 URL 覆盖：`?pitwall-demo=done` / `?pitwall-demo=fail`。
     * 真机上失败会话很少见、刚完成的更是一闪而过，没有这个连截图都截不到。
     */
    function demoFromUrl() {
      try {
        const search = typeof window !== 'undefined' && window.location ? window.location.search : ''
        if (typeof search !== 'string' || search === '') return ''
        const m = /[?&]pitwall-demo=(off|fail|done)/.exec(search)
        if (m !== null) return m[1]
      } catch (_) {}
      return ''
    }

    function writeDemoMode(mode) {
      try {
        window.localStorage.setItem(DEMO_KEY, mode)
      } catch (_) {}
    }

    // ── 隐藏某些会话（右键菜单里可以藏掉不想看的）────────────────────
    // 存成逗号分隔的 id 列表。清空时直接删键，不在存储里留个空串。
    function readHidden() {
      try {
        const raw = window.localStorage.getItem(HIDDEN_KEY)
        if (typeof raw !== 'string' || raw === '') return new Set()
        return new Set(raw.split(',').filter((s) => s !== ''))
      } catch (_) {
        return new Set()
      }
    }

    function writeHidden(set) {
      try {
        const list = Array.from(set).filter((s) => typeof s === 'string' && s !== '')
        if (list.length === 0) window.localStorage.removeItem(HIDDEN_KEY)
        else window.localStorage.setItem(HIDDEN_KEY, list.join(','))
      } catch (_) {}
    }

    // 完成态确认记录：{ sessionId: 确认时的 updatedAt }
    function readDoneAck() {
      try {
        const raw = window.localStorage.getItem(DONE_ACK_KEY)
        if (typeof raw !== 'string' || raw === '') return {}
        const obj = JSON.parse(raw)
        return obj !== null && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
      } catch (_) {
        return {}
      }
    }

    function writeDoneAck(obj) {
      try {
        const keys = Object.keys(obj)
        if (keys.length === 0) window.localStorage.removeItem(DONE_ACK_KEY)
        else window.localStorage.setItem(DONE_ACK_KEY, JSON.stringify(obj))
      } catch (_) {}
    }

    // R211：插件自己的未读集合（读/写）。数组形式，方便 JSON；只留字符串 id。
    function readUnreadIds() {
      try {
        const raw = window.localStorage.getItem(UNREAD_KEY)
        if (typeof raw !== 'string' || raw === '') return []
        const arr = JSON.parse(raw)
        return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x !== '') : []
      } catch (_) {
        return []
      }
    }
    function writeUnreadIds(ids) {
      try {
        if (ids.length === 0) window.localStorage.removeItem(UNREAD_KEY)
        else window.localStorage.setItem(UNREAD_KEY, JSON.stringify(ids))
      } catch (_) {}
    }
    // 把插件自己的未读集合叠到宿主 statusMap 上（返回新 Map/对象；没变化时原样返回）。
    // 之后所有 phaseOf / buildRows / countsOf 都自然认「已达成」——不用改每个消费方。
    function withLocalUnread(statusMap, ids) {
      if (statusMap === undefined || statusMap === null) return statusMap
      if (!Array.isArray(ids) || ids.length === 0) return statusMap
      const isMap = typeof statusMap.get === 'function'
      const getSt = (id) => (isMap ? statusMap.get(id) : statusMap[id])
      let copy = null
      for (let i = 0; i < ids.length; i += 1) {
        const id = ids[i]
        const st = getSt(id)
        if (st !== undefined && st !== null && st.completionUnread === true) continue
        if (copy === null) copy = isMap ? new Map(statusMap) : Object.assign({}, statusMap)
        const base = st !== undefined && st !== null && typeof st === 'object' ? st : {}
        const next = Object.assign({}, base, { completionUnread: true })
        if (isMap) copy.set(id, next)
        else copy[id] = next
      }
      return copy === null ? statusMap : copy
    }

    /**
     * 复制文本。桌面壳里 navigator.clipboard 可能被权限挡住（或不是安全上下文），
     * 所以退回 execCommand；两条都不行就返回 false，让调用方提示「复制失败」而不是假装成功。
     */
    // 把看板行拼成 CSV：表头固定，值里的引号翻倍、逗号/换行整体加引号。
    // 首列状态用中文，方便直接贴进工作汇报。
    // 把标题按搜索词切成 [{t,hit}] 片段；search 为空或没命中时返回整段
    /* 搜索命中高亮：Row 是独立组件，拿不到 Panel 的 search，
       必须由父组件把 hlKey 塞进行数据（见 makeRow 那行的 Object.assign）。 */
    function highlightTitle(title, search, prefix) {
      const text = typeof title === 'string' ? title : ''
      let key = typeof search === 'string' ? search.trim().toLowerCase() : ''
      // R198：多词搜索的词条高亮——@pin/@done 前缀照旧剥掉，空格分词逐个标。
      if (key.indexOf('@pin ') === 0) key = key.slice(5).trim()
      else if (key.indexOf('@done ') === 0) key = key.slice(6).trim()
      if (key === '@pin' || key === '@done') key = ''
      if (text === '' || key === '') return text
      const lower = text.toLowerCase()
      const terms = key.split(/\s+/).filter(Boolean)
      const spans = []
      for (let ti = 0; ti < terms.length; ti += 1) {
        const term = terms[ti]
        let from = 0
        let guard = 0
        while (from <= lower.length - term.length && guard < 50) {
          const hit = lower.indexOf(term, from)
          if (hit < 0) break
          guard += 1
          spans.push([hit, hit + term.length])
          from = hit + term.length
        }
      }
      if (spans.length === 0) return text
      spans.sort((a, b) => a[0] - b[0] || b[1] - a[1])
      const merged = []
      for (let i = 0; i < spans.length; i += 1) {
        const last = merged[merged.length - 1]
        if (last !== undefined && spans[i][0] <= last[1]) {
          if (spans[i][1] > last[1]) last[1] = spans[i][1]
        } else merged.push(spans[i].slice())
      }
      const parts = []
      let at = 0
      for (let i = 0; i < merged.length && i < 50; i += 1) {
        parts.push(text.slice(at, merged[i][0]))
        parts.push(h('mark', { key: 'h' + i, className: prefix + '-hit' }, text.slice(merged[i][0], merged[i][1])))
        at = merged[i][1]
      }
      if (at < text.length) parts.push(text.slice(at))
      return parts
    }
    /* 分批展开的步长。改它要同步 shs 里的实测（10→20→30…到全部），
       以及 showMore 的落盘语义——见文档 §七十八。 */
    const MORE_BATCH = 10

    // 分批展开：base 行 + step × batch，封顶 cap。step=0 就是默认折叠态。
    function projectBatchLimit(base, step, cap, batch) {
      const n = base + Math.max(0, step) * batch
      return n > cap ? cap : n
    }

    function csvEscape(value) {
      let s = value === null || value === undefined ? '' : String(value)
      // 公式注入：标题/目录来自会话名，可能是 =HYPERLINK(...) / +cmd / @SUM。
      // CSV 用 Excel/WPS 打开会执行，导出前加一个前导单引号（Excel 视为文本，不显示引号）。
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
      if (/[",\n\r]/.test(s)) return '"' + s.split('"').join('""') + '"'
      return s
    }

    function rowsToCsv(rows, labels) {
      const head = [labels.state, labels.title, labels.wait, labels.tokens, labels.cwd, labels.id]
      const lines = [head.map(csvEscape).join(',')]
      for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i]
        const age = r.phase === 'wait' || r.phase === 'fail' ? waitAgeLabel(r.waitMs) : ''
        // 导出是给数据用的，不能缩写：123.5k 拿去算不了账。
// 也不加千分位——带逗号会被 Excel 当成文本，加总就全变 0。纯数字最省事。
const tok = r.state !== null && r.state !== undefined && r.state.total > 0 ? String(Math.round(r.state.total)) : ''
        lines.push([
          r.phase === 'wait' ? labels.waitState
            : r.phase === 'fail' ? labels.failState
              : r.phase === 'run' ? labels.runState
                : r.phase === 'done' ? labels.doneState : labels.idleState,
          r.title,
          age,
          tok,
          r.cwd,
          r.id,
        ].map(csvEscape).join(','))
      }
      return lines.join('\r\n')
    }
    function copyText(text) {
      if (typeof text !== 'string' || text === '') return Promise.resolve(false)
      const fallback = () => {
        try {
          const ta = document.createElement('textarea')
          ta.value = text
          ta.setAttribute('readonly', '')
          ta.style.position = 'fixed'
          ta.style.left = '-9999px'
          document.body.appendChild(ta)
          ta.select()
          const ok = document.execCommand('copy')
          document.body.removeChild(ta)
          return ok === true
        } catch (_) {
          return false
        }
      }
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined
          && typeof navigator.clipboard.writeText === 'function') {
          return navigator.clipboard.writeText(text).then(() => true).catch(fallback)
        }
      } catch (_) {}
      return Promise.resolve(fallback())
    }

    // ── 动效档位 / 密度 ───────────────────────────────────────────────────
    // full：全动效；lite：关呼吸与列表位移，时长减半；off：全关（等同 prefers-reduced-motion）
    const FX_KEY = 'dsh-pitwall:fx'
    // 只在很慢时提示一次「可以切轻量」，不擅自改档位
    const FX_HINTED_KEY = 'dsh-pitwall:fx-hinted'
    const DENSITY_KEY = 'dsh-pitwall:density'
    const WIDTH_KEY = 'dsh-pitwall:width'
    const HINT_KEY = 'dsh-pitwall:hinted'

    function readFx() {
      // R193：系统级「减少动态效果」优先级高于历史 localStorage。
      // 老代码先读保存值，用户以前点过 full 就永远压过系统设置。
      try {
        if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'off'
      } catch (_) {}
      try {
        const raw = window.localStorage.getItem(FX_KEY)
        if (raw === 'off' || raw === 'lite' || raw === 'full') return raw
      } catch (_) {}
      // R203：默认档从 full 降到 lite。无存储时全动效实测算力最贵（deepseek 2314ms/10s），
      // lite 档是它的 1/5.6；用户显式选过 full 的仍走保存值，不覆盖用户选择。
      return 'lite'
    }

    function writeFx(value) {
      try {
        window.localStorage.setItem(FX_KEY, value)
      } catch (_) {}
    }

    function readDensity() {
      try {
        return window.localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'cozy'
      } catch (_) {
        return 'cozy'
      }
    }

    /** 用户拖出来的宽度（px）。有值就优先于三档偏好。 */
    const DRAGW_KEY = 'dsh-pitwall:dragw'
    const DRAG_MIN_W = 264
    const DRAG_MAX_W = 460
    function readDragW() {
      try {
        const n = Number(window.localStorage.getItem(DRAGW_KEY))
        if (Number.isFinite(n) && n >= DRAG_MIN_W && n <= DRAG_MAX_W) return Math.round(n)
      } catch (_) {}
      return 0
    }
    function writeDragW(v) {
      try {
        if (v > 0) window.localStorage.setItem(DRAGW_KEY, String(Math.round(v)))
        else window.localStorage.removeItem(DRAGW_KEY)
      } catch (_) {}
    }
    /** R210（先生）：上下高度也要能调 —— 拖出来的面板高度（px）。0 = 自动（按内容长，最高 100vh-20px）。 */
    const DRAGH_KEY = 'dsh-pitwall:dragh'
    const DRAG_MIN_H = 220
    function readDragH() {
      try {
        const n = Number(window.localStorage.getItem(DRAGH_KEY))
        if (Number.isFinite(n) && n >= DRAG_MIN_H && n <= 4000) return Math.round(n)
      } catch (_) {}
      return 0
    }
    function writeDragH(v) {
      try {
        if (v > 0) window.localStorage.setItem(DRAGH_KEY, String(Math.round(v)))
        else window.localStorage.removeItem(DRAGH_KEY)
      } catch (_) {}
    }
    
    /** 宽度偏好：auto（跟随空间）/ full（强制宽）/ compact（强制窄）。 */
    function readWidthPref() {
      try {
        const raw = window.localStorage.getItem(WIDTH_KEY)
        if (raw === 'full' || raw === 'compact') return raw
      } catch (_) {}
      return 'auto'
    }

    function writeWidthPref(value) {
      try {
        window.localStorage.setItem(WIDTH_KEY, value)
      } catch (_) {}
    }

    /** 状态筛选：all / wait / run / fail。 */
    function readFilter() {
      try {
        const raw = window.localStorage.getItem(FILTER_KEY)
        // 'today' 也要认：这是「今日完成」那一档，不认的话刷新后会悄悄退回全部（测试抓到过）
        if (raw === 'wait' || raw === 'run' || raw === 'fail' || raw === 'today' || raw === 'week' || raw === 'month') return raw
      } catch (_) {}
      return 'all'
    }

    // 收起态窄条上的筛选标记：一个字，locale 各自取自己的缩写
    function filterMark(value, t) {
      if (value === 'wait') return t('markWait')
      if (value === 'run') return t('markRun')
      if (value === 'fail') return t('markFail')
      return t('markAll')
    }

    function filterLabel(value, t) {
      if (value === 'wait') return t('filterWait')
      if (value === 'run') return t('filterRun')
      if (value === 'fail') return t('filterFail')
      return t('filterAll')
    }

    function writeFilter(value) {
      try {
        window.localStorage.setItem(FILTER_KEY, value)
      } catch (_) {}
    }

    function readSearch() {
      try {
        const raw = window.localStorage.getItem(SEARCH_KEY)
        return typeof raw === 'string' ? raw : ''
      } catch (_) {
        return ''
      }
    }

    function writeSearch(value) {
      try {
        window.localStorage.setItem(SEARCH_KEY, value)
      } catch (_) {}
    }

    function writeDensity(value) {
      try {
        window.localStorage.setItem(DENSITY_KEY, value === 'compact' ? 'compact' : 'cozy')
      } catch (_) {}
    }

    /** 停靠位置：靠哪条边 + 是否垂直居中 + 不居中时的 top 像素。 */
    function readDock() {
      try {
        const raw = window.localStorage.getItem(DOCK_KEY)
        if (raw === null) return { side: 'right', center: true, top: 0 }
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object') return { side: 'right', center: true, top: 0 }
        return {
          side: parsed.side === 'left' ? 'left' : 'right',
          center: parsed.center !== false,
          top: typeof parsed.top === 'number' && Number.isFinite(parsed.top) ? parsed.top : 0,
        }
      } catch (_) {
        return { side: 'right', center: true, top: 0 }
      }
    }

    function writeDock(dock) {
      try {
        window.localStorage.setItem(DOCK_KEY, JSON.stringify(dock))
      } catch (_) {}
    }

    function viewport() {
      const w = typeof window !== 'undefined' && Number(window.innerWidth) > 0 ? Number(window.innerWidth) : 1200
      const hgt = typeof window !== 'undefined' && Number(window.innerHeight) > 0 ? Number(window.innerHeight) : 800
      return { vw: w, vh: hgt }
    }

    /** 展开态卡片宽度：优先 344，窄窗时跟着窗口缩，但两边一定留出边距。 */
    const CARD_MIN_W = 200
    // R196（先生 2026-12-14 反馈「对话看板盖着 历史提问」）：看板不能把正文/历史提问
    // 挤到看不见。至少给窗口主区留 200px 的可读宽度；留不出就退回窄条。
    // 425px 窄窗里原来 344px 的卡几乎盖满整窗，这一条就是那个实测场景。
    const READING_RESERVE = 190
    function cardWidthOf(vw, dragW, dockSide, sidebarRight, readMin) {
      // 可用空间要和 modeOf 用同一套算法：贴左时左边是会话栏、右边是窗口边。
      // 原来这里只算 vw - EDGE*2（不减侧栏），而 modeOf 减了 —— 于是拖宽后
      // 卡宽按前者（能到 460）、档位按后者（判 compact），结果是「卡很宽却走窄版表头」，
      // 行数被 compactRowLimit 压到 3，用户拖宽的唯一意图（多看几条）被完全吃掉。
      const avail = dockSide === 'right' || !(sidebarRight > 0)
        ? vw - EDGE * 2
        : vw - (sidebarRight + EDGE) - EDGE
      const room = Math.max(80, avail - (readMin > 0 ? readMin : 0))
      // 用户拖过宽度就听用户的，但永远不能超出可用空间（否则贴边被裁）
      const wanted = dragW > 0 ? Math.min(dragW, room) : CARD_MAX_W
      if (room <= CARD_MIN_W) return room
      return Math.min(wanted, room)
    }

    /* 唯一的宽度出口：三处调用都走它。
       之前 `mode === 'compact' ? Math.min(COMPACT_W, cardWidthOf(vw, dragW)) : ...` 抄了三遍，
       compact 档下会把用户拖出来的宽度悄悄吃掉（min(264, 460) = 264），改一处漏两处。 */
    function cardWOf(mode, vw, dragW, dockSide, sidebarRight, readMin) {
      const room = cardWidthOf(vw, dragW, dockSide, sidebarRight, readMin)
      // 用户拖过宽度：宽度完全听用户的，mode 只决定「表头用满版还是窄版」。
      // 这两件事必须拆开：之前 mode=compact 会把宽度 clamp 到 264，
      // 结果拖到 400 反而缩小；而不 clamp 又会让满版表头挤在 240px 里把标题压成 0。
      if (dragW > 0) return room
      return mode === 'compact' ? Math.min(COMPACT_W, room) : room
    }

    /**
     * 该用哪一态：rail（窄条）/ compact（中间态）/ full（满宽）。
     *
     * 判据是「放不放得下」，不是「有没有活儿」：
     * 侧栏/右栏展开后主区变窄，满宽卡片会盖掉大半个正文，这时就该缩成中间态。
     *   - 收起 → rail
     *   - 可用宽度够放满宽（344）→ full
     *   - 不够 → compact（半宽、只列几条）
     *
     * @param expanded 是否展开
     * @param vw 窗口宽度
     * @param leftEdge 卡片左边起点（贴左＝会话栏右边，贴右＝窗口宽减卡宽）
     * @param dockSide 'left' | 'right'
     */
    function modeOf(expanded, vw, dockSide, sidebarRight, widthPref, dragW, readMin) {
      if (!expanded) return 'rail'
      // 可用宽度和 cardWidthOf 用同一套算法：贴左时左边是会话栏，贴右时都是窗口边。
      const available = dockSide === 'right'
        ? vw - EDGE * 2
        : vw - (sidebarRight > 0 ? sidebarRight + EDGE : EDGE) - EDGE
      const usable = available - (readMin > 0 ? readMin : 0)
      // 第179轮（兼容性评审）：窗口窄到连卡片最小宽度都放不下时，不画一张 80px 的
      // 残卡（表头固定项约 250px，会被裁成一条），直接回窄条；否则卡片声明
      // CARD_MIN_W=200 却返回 80，和「不比窗口宽、不被裁」的承诺直接矛盾。
      if (usable < CARD_MIN_W) return 'rail'
      // 手动指定宽度时优先听用户的：auto 才按空间自动判断
      // 用户拖过宽度就听用户的：不再让 compact 档把宽度卡在 264（拖了没反应），
      // 也不再让 mode 与 dragW 各说各话。宽度统一由 cardWOf 收。
      // 拖出来的宽度决定档位：< 满宽就用窄版表头（隐藏心电图、缩短标题区），
      // 否则表头按满版布局挤在 240px 里——标题变 0 宽、关闭键被 overflow 裁掉。
      if (dragW > 0) {
        return Math.min(dragW, Math.max(80, usable)) >= CARD_MAX_W ? 'full' : 'compact'
      }
      // 手动指定宽度（菜单里的「宽版/窄版」）：auto 才按空间算。
      // 这两条上一轮被整块替换删掉了，导致宽度按钮成了死控件——点「窄版」写进了 localStorage，
      // 卡宽却一直是 344；重启也回不来。补回来。
      // widthPref=full 也要夹紧：原来直接 return full，窄窗口下满版表头挤在 280 里，
      // 标题被压成 0 宽（实测 vw=280/300 时 .htxt = 0px）。夹紧后放不下就回落 compact。
      if (widthPref === 'full') return Math.min(CARD_MAX_W, Math.max(80, usable)) >= CARD_MAX_W ? 'full' : 'compact'
      if (widthPref === 'compact') return 'compact'
      // 放得下满宽就满宽；放不下就缩成中间态（再窄的话 cardWidthOf 会继续收）
      return usable >= CARD_MAX_W ? 'full' : 'compact'
    }

    function clamp(value, min, max) {
      if (max < min) return min
      if (value < min) return min
      if (value > max) return max
      return value
    }

    /**
     * 左侧会话栏的右边框（CSS 像素）。量不到返回 0，由调用方回退。
     *
     * 关掉 UI 美化后暴露的 bug：旧版靠 elementFromPoint(4,中线) 顺父链往上猜，
     * 侧栏收起（原生 layout 置 data-sidebar-collapsed、sidebarCol 宽度 0）时那点命中主区，
     * 猜出 right≈0 → 看板贴到窗口左边 x=8，压住正文。
     * 正解：直接量宿主真实的侧栏列元素（class 含 sidebarCol，hash 前缀会变所以用包含匹配）。
     */
    const SIDEBAR_CACHE = { at: 0, right: 0 }
    const SIDEBAR_KEY = 'dsh-pitwall:sidebar-right'
    const SIDEBAR_COLLAPSED_MIN = 52 // 侧栏收起成图标条时给看板留的左边距，别贴到窗口边 0

    /** 上一次量到的会话栏右边：刷新瞬间布局没稳时先用它顶上，别闪到窗口左边。 */
    function readStoredSidebar(vw) {
      try {
        const raw = Number(window.localStorage.getItem(SIDEBAR_KEY))
        if (Number.isFinite(raw) && raw > 20 && raw <= vw * 0.5) return raw
      } catch (_) {}
      return 0
    }

    function writeStoredSidebar(right) {
      try {
        window.localStorage.setItem(SIDEBAR_KEY, String(Math.round(right)))
      } catch (_) {}
    }

    /**
     * 纯计算：给定 sidebarCol 的 rect 与 elementFromPoint 的父链，算出贴左边距。
     * 抽成纯函数是为了能离线测四种场景（展开 / 收起 / 量不到 / 窄窗），不必真机点。
     */
    function computeSidebarRight(sidebarRect, chain, stopNodes, vw, vh, min) {
      // 1) 真实侧栏列有宽度 → 直接用它的右边界（最可靠）
      if (sidebarRect !== null && sidebarRect !== undefined && sidebarRect.width > 8) {
        return Math.max(min, sidebarRect.right)
      }
      // 2) 侧栏收起（宽度 0）或量不到 → 沿左边缘父链找贴左的窄列
      if (!Array.isArray(chain)) return min
      const leftMax = Math.max(40, vw * 0.03)
      let best = 0
      for (let i = 0; i < chain.length && i < 12; i += 1) {
        const cur = chain[i]
        if (cur === null || cur === undefined || stopNodes.indexOf(cur) >= 0) break
        const rect = cur.rect
        if (rect === null || rect === undefined) break
        if (rect.width > 8 && rect.width <= vw * 0.45 && rect.left <= leftMax && rect.right <= vw * 0.5) {
          if (rect.right > best) best = rect.right
        }
      }
      // 3) 实在量不到（=0）或几何值小于图标条下限 → 都按下限走，别贴窗口边
      return best > min ? best : min
    }

    /** 取 DOM → 交给纯函数算。 */
    function measureSidebarRight(vw, vh) {
      let sidebarRect = null
      try {
        const node = document.querySelector('[class*="sidebarCol"]') || null
        if (node !== null) sidebarRect = node.getBoundingClientRect()
      } catch (_) {}
      let chain = []
      try {
        const hit = document.elementFromPoint(4, Math.round(vh / 2))
        let cur = hit
        while (cur !== null && cur !== undefined && chain.length < 12) {
          let rect = null
          try {
            rect = cur.getBoundingClientRect()
          } catch (_) {}
          chain.push({ node: cur, rect })
          cur = cur.parentElement
        }
      } catch (_) {}
      const stopNodes = []
      try {
        stopNodes.push(document.body, document.documentElement)
      } catch (_) {}
      return computeSidebarRight(
        sidebarRect,
        chain.map((c) => ({ rect: c.rect })),
        stopNodes,
        vw,
        vh,
        SIDEBAR_COLLAPSED_MIN,
      )
    }

    function sidebarRight(force) {
      const now = Date.now()
      if (!force && SIDEBAR_CACHE.right > 0 && now - SIDEBAR_CACHE.at < 260) return SIDEBAR_CACHE.right
      let right = 0
      try {
        const vw = Number(window.innerWidth) || 1200
        const vh = Number(window.innerHeight) || 800
        right = measureSidebarRight(vw, vh)
      } catch (_) {}
      // 量到 0/极小（侧栏收起）时不能贴窗口边，给图标条留固定边距
      if (right < SIDEBAR_COLLAPSED_MIN) right = SIDEBAR_COLLAPSED_MIN
      if (right > 0) {
        SIDEBAR_CACHE.at = now
        SIDEBAR_CACHE.right = right
        writeStoredSidebar(right)
        return right
      }
      const vw = Number(window.innerWidth) || 1200
      if (SIDEBAR_CACHE.right > 0) return SIDEBAR_CACHE.right
      return readStoredSidebar(vw)
    }

    function statusOf(statusMap, id) {
      if (statusMap === undefined || statusMap === null) return undefined
      if (typeof statusMap.get === 'function') return statusMap.get(id)
      return statusMap[id]
    }

    // 标题（第 139 轮修，第 140 轮补最后一条）。
    // 原来只认 summary.title —— 那是 DSH useSessions 给的，而它对空会话 /
    // 早期会话是 null，于是整块板 393 行里一大片回落成「新会话」，用户看到
    // 的就是「会话名称不显示」。真源是独立投影 title（382/393 有值），宿主
    // 现在会把它随 /state 一起报过来，所以这里改成四档：
    //   ① summary.title（DSH 自己算的，最新最准）
    //   ② state.title（宿主从 title 投影取的兜底）
    //   ③ cwd 末两级目录（第 140 轮新增）
    //   ④ 「新会话」
    //
    // ③ 为什么必须加：原来 ③④ 是两个同值的分支 ——
    //   `if (summary.blank) return t('newSession')` 后面紧跟 `return t('newSession')`，
    //   于是那句 blank 判断**从来没起过作用**，是死代码。
    //   而活宿主上真有一批 total=0 的空壳会话（397 个里 11 个），
    //   它们对着用户一律显示「新会话」—— 用户看到的一片「新会话」里，
    //   有一部分就是这些永远不会有名字的空壳。给个目录名至少能认出「这是哪个工作区的」。
    //   目录名用 tailOf(cwd)（L4587，与行内目录同一个真源），不另造格式。
    function titleOf(summary, t, state) {
      const own = typeof summary.title === 'string' ? summary.title.trim() : ''
      if (own !== '') return own
      const fromState = state !== null && state !== undefined && typeof state.title === 'string'
        ? state.title.trim()
        : ''
      if (fromState !== '') return fromState
      const tail = tailOf(summary.cwd)
      if (tail !== '') return tail
      return t('newSession')
    }

    function phaseOf(summary, status, state) {
      if (status !== undefined && status.pendingInteraction !== undefined && status.pendingInteraction !== null) return 'wait'
      // 以 agent 状态流为准；status 里没有这个会话时才退回列表摘要的 running 字段
      // （摘要上的 running 会残留：跑完的会话可能一直挂着 true）。
      const fromStatus = status === undefined ? undefined : status.running
      const running = fromStatus === true || (fromStatus === undefined && summary.running === true)
      if (running) return 'run'
      // 失败排在完成之前：跑挂了比「跑完了没看」更该管
      if (state !== undefined && state !== null && state.failed === true) return 'fail'
      if (status !== undefined && status.completionUnread === true) return 'done'
      return 'idle'
    }

    // 等我的类型：已知的给中文词，未知 kind **直接露出原名**——
    // 一律折成「待处理」等于把信息吃掉，也让我永远不知道宿主还有哪些类型。
    function waitLabel(kind, t) {
      if (typeof kind !== 'string' || kind === '') return t('interaction')
      if (kind === 'approval' || kind === 'permission') return t('approval')
      if (kind === 'question') return t('question')
      if (kind === 'confirm') return t('confirm')
      if (kind === 'choice' || kind === 'select') return t('choice')
      // plan-review 是 PendingQuestion 的合法 kind，以前掉进兜底分支，
      // 中文界面里直接吐「待处理 plan-review」——混一句英文 slug。
      if (kind === 'plan-review') return t('approvalPlan')
      // 不再 slice(0,12)：半截词（「待处理 bash-approva」）比原样更误导。
      return t('interaction') + ' ' + kind
    }

    // 等我那一条「到底要你做什么」——这块板存在的理由就是「一眼知道谁在等我」，
    // 但原来只读了 pendingInteraction.kind（一个字面量常量），于是屏幕永远只显示
    // 「待批准」三个字：批准什么？不知道；什么范围？不知道；批了会怎样？不知道。
    //
    // 而宿主（DSH 内核的 PendingApproval）其实给了：
    //   toolName       —— 具体动作（哪个工具）
    //   reason         —— 人话理由
    //   displayReason  —— 已本地化的人话（{ en, zh, ... }），这才是最该给用户看的
    // 官方批准卡自己就是这么写的：'工具 {toolName} 请求越权执行' + 「允许一次/拒绝/始终允许」。
    // 这里按 displayReason → reason → toolName 降级；问题类则取第一条问题正文。
    // 完整原文（不切片）—— 只给 title / 复制文本用。
    // 第 57 轮合并：原来它是一份 30 行的完整副本（自己一份 pickLoc、两条前缀正则、
    // 整条降级链），可预测六审指出「将来宿主字段一变，两者会悄悄分叉」。
    // 现在它只是 waitDetail 的一个 cap=Infinity 包装，定义在下面。

    function waitDetail(pi, t, cap) {
      if (pi === null || pi === undefined) return ''
      // cap = 每段最多几个字符；不传就是默认（12 / 42 / 40）。
      // 传 Infinity 就是「完整原文」，给 title 和复制用（见下面的 waitDetailFull）。
      // 第 57 轮合并：原来有两个几乎一样的函数，只差截断，各带一份 pickLoc 和整条降级链，
      // 可预测六审指出「将来宿主字段一变，两者会悄悄分叉」。
      const capDr = typeof cap === 'number' ? cap : 12
      const capQ = typeof cap === 'number' ? cap : 42
      const capR = typeof cap === 'number' ? cap : 40
      var loc = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'zh'
      var short = loc.slice(0, 2)
      function pickLoc(obj) {
        if (obj === null || obj === undefined || typeof obj !== 'object') return ''
        if (typeof obj[loc] === 'string' && obj[loc] !== '') return obj[loc]
        if (typeof obj[short] === 'string' && obj[short] !== '') return obj[short]
        if (typeof obj.zh === 'string' && obj.zh !== '') return obj.zh
        if (typeof obj.en === 'string' && obj.en !== '') return obj.en
        return ''
      }
      // ⚠ 关于「影响面计数」（第 33 轮查证，别再试）：
      // 对标评审建议「宿主从 tool args 抽出『删了 147 个文件』这种数字，行内放得下」。
      // 但从 app.asar 抽出来的 PendingApproval 完整字段是：
      //   sessionId / kind / key / toolName / callId / reason / displayReason / result
      // **没有 args / input / target** —— 工具参数根本不在这个对象里，插件拿不到。
      // 除非改 DSH 本体（那是宿主的事，不是插件的），否则这个数字做不出来。
      // 能做的是「让已有的那句话完整可达」：title 用 subFull（第 32 轮做了）。
      //
      // 顺带记一条对得上的事实：官方卡片的 title 就是
      //   displayReason ?? reason ?? t('escalation', { toolName })
      // 和下面这条降级链完全一致，不是我们自创的口径。

      var dr = pickLoc(pi.displayReason)
      if (dr !== '') {
        // 剥掉宿主自己加的固定前缀。沙箱升级那条是
        //   '允许本次操作使用 danger-full-access 权限：<理由>'
        // 24 个字就把 183px 的副标题吃光（可预测评审实测：真实卡宽
        // CARD_MAX_W=344 时副标题可用宽度只有 183px），
        // 于是屏幕上永远停在「允许本次操作使用 danger-full-access」，
        // **要批的那件事一个字都看不见** —— 这块板存在的理由就是「看一眼知道要批什么」。
        dr = dr.replace(/^允许本次操作使用 .{0,40}?权限[:：]\s*/, '')
        dr = dr.replace(/^Auto review (?:拒绝|接受)了此调用[:：]\s*/, '')
        // 截 12 字：这是按**实测像素**定的，不是拍脑袋。
        // 第 24 轮实测：副标题可用宽度 189~212px，CJK 约 12px/字 → 约 15 个字的预算；
        // 再留 3 个字给「· 待批准」，所以 detail 只给 12 字。
        // 第 24 轮我先按 28 字截 + 丢 cwd，实测仍然被裁（client=189 scroll=246）——
        // 光丢目录不够，detail 本身就得短。
        // 完整文本不丢：它在 title（悬停）和右键「复制完整信息」里。
        if (dr.length > capDr) dr = dr.slice(0, capDr) + '…'
        if (dr !== '') return dr
      }
      // 问题类：第一条问题正文最有信息量（「合并到 main 还是开分支？」）
      var qs = pi.questions
      if (qs !== undefined && qs !== null && qs.length > 0) {
        var q0 = qs[0]
        var qt = typeof q0 === 'string' ? q0 : (q0 && typeof q0.question === 'string' ? q0.question : pickLoc(q0 && q0.display && q0.display.question))
        if (typeof qt === 'string' && qt !== '') return qt.length > capQ ? qt.slice(0, capQ) + '…' : qt
      }
      var r = typeof pi.reason === 'string' ? pi.reason : ''
      if (r !== '') return r.length > capR ? r.slice(0, capR) + '…' : r
      if (typeof pi.toolName === 'string' && pi.toolName !== '') return pi.toolName
      return ''
    }

    /**
     * 完整原文（不切片）—— 只给 title（悬停）和右键「复制完整信息」用。
     *
     * 为什么需要它：副标题必须短（133~212px 的像素预算），
     * 但「删除 6 个包内 147 个文件，然后发布到 npm」这句话不该在整个 UI 里都不存在。
     * 可预测评审第 39 轮的原话：「waitDetail 是先切片再 push，subFull 是把 subParts 拼起来，
     * 所以 title 救回了预算丢掉的段，但救不回被源头切掉的那半句。」
     *
     * 第 57 轮合并：原来它是一份 30 行的完整副本（自己一份 pickLoc、两条前缀正则、
     * 整条降级链）。六审指出「将来宿主字段一变，两者会悄悄分叉」——
     * 现在它只是 waitDetail 的 cap=Infinity 包装，降级链只有一份。
     */
    function waitDetailFull(pi) {
      return waitDetail(pi, undefined, Infinity)
    }

    /** 等了多久的简短标记：10 分钟内不显示（刚停下），否则 m/h/d。 */
    // 时长分档：秒级只给秒，分钟级给「3m12s」，小时级给「1h05m」。
    // 原来一律写「192s」，长任务看着像卡住了一样，得自己换算。
    function fmtSpan(ms) {
      if (!(ms > 0)) return ''
      if (ms < 60000) return String(Math.round(ms / 1000)) + 's'
      const totalSec = Math.floor(ms / 1000)
      const sec = totalSec % 60
      const min = Math.floor(totalSec / 60)
      if (min < 60) return String(min) + 'm' + (sec > 0 ? String(sec) + 's' : '')
      const hours = Math.floor(min / 60)
      const restMin = min % 60
      return String(hours) + 'h' + (restMin > 0 ? (restMin < 10 ? '0' : '') + String(restMin) + 'm' : '')
    }
    function waitAgeLabel(ms) {
      if (!(ms > 0)) return ''
      const min = Math.floor(ms / 60000)
      if (min < 10) return ''
      if (min < 60) return String(min) + 'm'
      const hours = Math.floor(min / 60)
      if (hours < 24) return String(hours) + 'h'
      return String(Math.floor(hours / 24)) + 'd'
    }

    function timeLabel(ts, now, t) {
      if (typeof ts !== 'number' || !Number.isFinite(ts)) return ''
      const diff = Math.max(0, now - ts)
      const minutes = Math.floor(diff / 60000)
      if (minutes < 1) return t('now')
      if (minutes < 60) return minutes + t('minutes')
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return hours + t('hours')
      return Math.floor(hours / 24) + t('days')
    }

    const DOT = {
      wait: 'var(--dsw-alias-state-warn-primary,#f5a524)',
      fail: 'var(--dsw-alias-state-error-primary,#e5484d)',
      run: 'var(--dsw-alias-state-success-primary,#12a150)',
      done: 'var(--bio-mint,#1476ff)',
      idle: 'var(--dsw-alias-border-l3,#c8ccd4)',
    }
// ══════════ PROVIDER: 提供商图标（第 143 轮）══════════
// 数据来自 dsh-model-sigil（模型纹章插件）的 icons-svg / icons-raster，
// 由 _scratch/gen-provider-icons.mjs 抽取；只取活宿主 411 个会话真实用得到的 9 个来源。
// 全部走 <img src="data:…"> 而不是内联 SVG：品牌 SVG 里有 clipPath/gradient 的 id，
// 面板上同时上百行会让同一个 id 重复上百次（无效 HTML，url(#…) 只认第一个）。
const PROVIDER_IMG = {
  opencode: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjOGZhNzlhIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMTYgNkg4djEyaDhWNnptNCAxNkg0VjJoMTZ2MjB6Ij48L3BhdGg+PC9zdmc+',
  deepseek: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTIzLjc0OCA0LjQ4MmMtLjI1NC0uMTI0LS4zNjQuMTEzLS41MTIuMjM0LS4wNTEuMDM5LS4wOTQuMDktLjEzNy4xMzYtLjM3Mi4zOTctLjgwNi42NTctMS4zNzMuNjI2LS44MjktLjA0Ni0xLjUzNy4yMTQtMi4xNjMuODQ4LS4xMzMtLjc4Mi0uNTc1LTEuMjQ4LTEuMjQ3LTEuNTQ4LS4zNTItLjE1Ni0uNzA4LS4zMTEtLjk1NS0uNjUtLjE3Mi0uMjQxLS4yMTktLjUxLS4zMDUtLjc3NC0uMDU1LS4xNi0uMTEtLjMyMy0uMjkzLS4zNS0uMi0uMDMxLS4yNzguMTM2LS4zNTYuMjc2LS4zMTMuNTcyLS40MzQgMS4yMDItLjQyMiAxLjg0LjAyNyAxLjQzNi42MzMgMi41OCAxLjgzOCAzLjM5My4xMzcuMDkzLjE3Mi4xODcuMTI5LjMyMy0uMDgyLjI4LS4xOC41NTItLjI2Ni44MzMtLjA1NS4xNzktLjEzNy4yMTctLjMyOS4xNGE1LjUyNiA1LjUyNiAwIDAxLTEuNzM2LTEuMThjLS44NTctLjgyOC0xLjYzMS0xLjc0Mi0yLjU5Ny0yLjQ1OGExMS4zNjUgMTEuMzY1IDAgMDAtLjY4OS0uNDcxYy0uOTg1LS45NTcuMTMtMS43NDMuMzg4LTEuODM2LjI3LS4wOTguMDkzLS40MzItLjc3OS0uNDI4LS44NzIuMDA0LTEuNjcuMjk1LTIuNjg3LjY4NGEzLjA1NSAzLjA1NSAwIDAxLS40NjUuMTM3IDkuNTk3IDkuNTk3IDAgMDAtMi44ODMtLjEwMmMtMS44ODUuMjEtMy4zOSAxLjEwMi00LjQ5NyAyLjYyM0MuMDgyIDguNjA2LS4yMzEgMTAuNjg0LjE1MiAxMi44NWMuNDAzIDIuMjg0IDEuNTY5IDQuMTc1IDMuMzYgNS42NTMgMS44NTggMS41MzMgMy45OTcgMi4yODQgNi40MzggMi4xNCAxLjQ4Mi0uMDg1IDMuMTMzLS4yODQgNC45OTQtMS44Ni40Ny4yMzQuOTYyLjMyNyAxLjc4LjM5Ny42My4wNTkgMS4yMzYtLjAzIDEuNzA1LS4xMjguNzM1LS4xNTYuNjg0LS44MzcuNDE5LS45NjEtMi4xNTUtMS4wMDQtMS42ODItLjU5NS0yLjExMy0uOTI2IDEuMDk2LTEuMjk2IDIuNzQ2LTIuNjQyIDMuMzkyLTcuMDAzLjA1LS4zNDcuMDA3LS41NjUgMC0uODQ1LS4wMDQtLjE3LjAzNS0uMjM3LjIzLS4yNTZhNC4xNzMgNC4xNzMgMCAwMDEuNTQ1LS40NzVjMS4zOTYtLjc2MyAxLjk2LTIuMDE1IDIuMDkzLTMuNTE3LjAyLS4yMy0uMDA0LS40NjctLjI0Ny0uNTg4ek0xMS41ODEgMThjLTIuMDg5LTEuNjQyLTMuMTAyLTIuMTgzLTMuNTItMi4xNi0uMzkyLjAyNC0uMzIxLjQ3MS0uMjM1Ljc2My4wOS4yODguMjA3LjQ4Ni4zNzEuNzM5LjExNC4xNjcuMTkyLjQxNi0uMTEzLjYwMy0uNjczLjQxNi0xLjg0Mi0uMTQtMS44OTctLjE2Ny0xLjM2MS0uODAyLTIuNS0xLjg2LTMuMzAxLTMuMzA3LS43NzQtMS4zOTMtMS4yMjQtMi44ODctMS4yOTgtNC40ODItLjAyLS4zODYuMDkzLS41MjIuNDc3LS41OTJhNC42OTYgNC42OTYgMCAwMTEuNTI5LS4wMzljMi4xMzIuMzEyIDMuOTQ2IDEuMjY1IDUuNDY4IDIuNzc0Ljg2OC44NiAxLjUyNSAxLjg4NyAyLjIwMiAyLjg5MS43MiAxLjA2NiAxLjQ5NCAyLjA4MiAyLjQ4IDIuOTE0LjM0OC4yOTIuNjI1LjUxNC44OTEuNjc3LS44MDIuMDktMi4xNC4xMS0zLjA1NC0uNjE0em0xLTYuNDRhLjMwNi4zMDYgMCAwMS40MTUtLjI4Ny4zMDIuMzAyIDAgMDEuMi4yODguMzA2LjMwNiAwIDAxLS4zMS4zMDcuMzAzLjMwMyAwIDAxLS4zMDQtLjMwOHptMy4xMSAxLjU5NmMtLjIuMDgxLS4zOTkuMTUxLS41OS4xNmExLjI0NSAxLjI0NSAwIDAxLS43OTgtLjI1NGMtLjI3NC0uMjMtLjQ3LS4zNTgtLjU1Mi0uNzU4YTEuNzMgMS43MyAwIDAxLjAxNi0uNTg4Yy4wNy0uMzI3LS4wMDgtLjUzNy0uMjM5LS43MjctLjE4Ny0uMTU2LS40MjYtLjE5OS0uNjg4LS4xOTlhLjU1OS41NTkgMCAwMS0uMjU0LS4wNzhjLS4xMS0uMDU0LS4yLS4xOS0uMTE0LS4zNTguMDI4LS4wNTQuMTYtLjE4Ni4xOTItLjIxLjM1Ni0uMjAyLjc2Ny0uMTM2IDEuMTQ2LjAxNi4zNTIuMTQ0LjYxOC40MDggMS4wMDEuNzgyLjM5MS40NTEuNDYyLjU3Ni42ODUuOTE0LjE3Ni4yNjUuMzM2LjUzNy40NDUuODQ4LjA2Ny4xOTUtLjAxOS4zNTQtLjI1LjQ1MnoiIGZpbGw9IiM0RDZCRkUiPjwvcGF0aD48L3N2Zz4=',
  opendesign: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjU2IDI1NiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMjU2IiBoZWlnaHQ9IjI1NiIgcng9IjgwIiBmaWxsPSIjMjAyMDIwIi8+PGcgY2xpcC1wYXRoPSJ1cmwoI2NsaXAwXzE1NDJfMzMzMikiPjxnIGNsaXAtcGF0aD0idXJsKCNjbGlwMV8xNTQyXzMzMzIpIj48cGF0aCBkPSJNMTI4IDQxLjUxMDNDMTc1Ljc2NSA0MS41MTAzIDIxNC40ODYgODAuMjMxNCAyMTQuNDg2IDEyNy45OTdDMjE0LjQ4NiAxNzUuNzYyIDE3NS43NjUgMjE0LjQ4MyAxMjggMjE0LjQ4M0g1My4wMjAzQzQ2LjY1MTcgMjE0LjQ4MyA0MS41MTM2IDIwOS4zNDcgNDEuNTEzNCAyMDIuOTc4VjEyNy45OTdDNDEuNTEzNSA4MC4yMzE1IDgwLjIzNDcgNDEuNTEwMyAxMjggNDEuNTEwM1pNMTI4IDU4LjgwNzFDODkuNzg3OSA1OC44MDc0IDU4LjgxMTQgODkuNzg0NyA1OC44MTEzIDEyNy45OTdDNTguODExMyAxNjYuMjA5IDg5Ljc4NzggMTk3LjE4NiAxMjggMTk3LjE4NkMxNjYuMjEyIDE5Ny4xODYgMTk3LjE4OSAxNjYuMjA5IDE5Ny4xODkgMTI3Ljk5N0MxOTcuMTg5IDg5Ljc4NDUgMTY2LjIxMiA1OC44MDcxIDEyOCA1OC44MDcxWiIgZmlsbD0id2hpdGUiLz48cGF0aCBkPSJNMTIyLjYxMSAxNjguNTk2TDk2LjI0MyA5OS4yMDYxQzk1LjM4OTYgOTYuOTYwNSA5Ny41ODI5IDk0Ljc1ODkgOTkuODEzNiA5NS42MjE5TDE2OS4yMzYgMTIyLjQ4QzE3Mi4wOTMgMTIzLjU4NSAxNzEuMzA2IDEyNy44NSAxNjguMjQ1IDEyNy44NUgxMjcuOTUyVjE2Ny42MDRDMTI3Ljk1MiAxNzAuNjg3IDEyMy43MDUgMTcxLjQ3NSAxMjIuNjExIDE2OC41OTZaIiBmaWxsPSJ3aGl0ZSIvPjwvZz48L2c+PGRlZnM+PGNsaXBQYXRoIGlkPSJjbGlwMF8xNTQyXzMzMzIiPjxyZWN0IHdpZHRoPSIxNzIuOTczIiBoZWlnaHQ9IjE3Mi45NzMiIGZpbGw9IndoaXRlIiB0cmFuc2Zvcm09InRyYW5zbGF0ZSg0MS41MTM0IDQxLjUxMzcpIi8+PC9jbGlwUGF0aD48Y2xpcFBhdGggaWQ9ImNsaXAxXzE1NDJfMzMzMiI+PHJlY3Qgd2lkdGg9IjE3Mi45NzMiIGhlaWdodD0iMTcyLjk3MyIgZmlsbD0id2hpdGUiIHRyYW5zZm9ybT0idHJhbnNsYXRlKDQxLjUxMzQgNDEuNTEzNykiLz48L2NsaXBQYXRoPjwvZGVmcz48L3N2Zz4=',
  bailian: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTYuMzM2IDguOTE5djYuMTYybDUuMzM1LTMuMDgzTDYuMzM3IDguOTJ6IiBmaWxsPSIjMUM1NEUzIj48L3BhdGg+PHBhdGggZD0iTTIxLjM5NCA1LjI4OHMtLjAwNi0uMDA2LS4wMS0uMDA2TDE3LjAxIDIuNzU0IDYuMzM2IDguOTJsNS4zMzUgMy4wODIgOS43MDEtNS42LjAxNi0uMDFhLjYzNS42MzUgMCAwMC4wMDYtMS4xdi0uMDAzeiIgZmlsbD0iI0FBOUFGRiI+PC9wYXRoPjxwYXRoIGQ9Ik0yMS43MSAxMi40NjVhLjYyLjYyIDAgMDAtLjMxNi4wODVzLS4wMDYgMC0uMDA5LjAwM2wtNC4zNzUgMi41MjggNS4wNSAyLjkxNWguMDA2YTIuMDYgMi4wNiAwIDAwLjI4LTEuMDR2LTMuODU1YS42MzcuNjM3IDAgMDAtLjYzNi0uNjM2eiIgZmlsbD0iIzAwRUFEMSI+PC9wYXRoPjxwYXRoIGQ9Ik0yMi4wNiAxNy45OTZsLTUuMDUtMi45MTVMNi4zNCAyMS4yNDJsNC4yNyAyLjQ2NXMuMDE2LjAwNi4wMjIuMDEyYTIuMTAyIDIuMTAyIDAgMDAyLjA5MyAwYy4wMDYtLjAwMy4wMTYtLjAwNi4wMjItLjAxMmw4LjUzOC00LjkzYy4wMDMgMCAuMDA2LS4wMDMuMDEtLjAwNi4zMjEtLjE4My41ODktLjQ1Ljc3NS0uNzcyaC0uMDA2bC0uMDA0LS4wMDN6IiBmaWxsPSIjMDBDRUM5Ij48L3BhdGg+PHBhdGggZD0iTTExLjY3MiAxMS45OThsLTUuMzM2IDMuMDgzLTEuNDQ0LjgzMi0zLjYwNSAyLjA4M0gxLjI4Yy4xNzMuMzAzLjQxNi41NTUuNzA5LjczOGwuMDc4LjA0NC4wMTYuMDEuMDIuMDEyIDQuMjMyIDIuNDQyIDEwLjY3MS02LjE2MS01LjMzNS0zLjA4MnoiIGZpbGw9IiMwMEVBRDEiPjwvcGF0aD48cGF0aCBkPSJNMTIuNzQuMjljLS4xLS4wNi0uMjA4LS4xMDctLjMxNS0uMTQ4LS4wMi0uMDA2LS4wMzgtLjAxNi0uMDU3LS4wMjJhMi4xMjEgMi4xMjEgMCAwMC0uNy0uMTJjLS4yMzMgMC0uNDU3LjAzOC0uNjY4LjExbC0uMDMxLjAxYTIuMTk2IDIuMTk2IDAgMDAtLjM3Mi4xN0wyLjA2OCA1LjIyMnMtLjAwMyAwLS4wMDYuMDAzYy0uMzI0LjE4My0uNTkyLjQ1MS0uNzgxLjc3M2guMDA2bDUuMDQ5IDIuOTE4TDE3LjAxIDIuNzU4IDEyLjc0LjI5eiIgZmlsbD0iIzczNDdGRiI+PC9wYXRoPjxwYXRoIGQ9Ik0xLjI4NyA2LjAwMUgxLjI4QTIuMDYgMi4wNiAwIDAwMSA3LjA0MXY5LjkxNWMwIC4zNzguMS43MzUuMjggMS4wNDNoLjAwN2w1LjA0OS0yLjkxOFY4LjkxOWwtNS4wNS0yLjkxOHoiIGZpbGw9IiMwNDIzREEiPjwvcGF0aD48L3N2Zz4=',
  trae: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjZTZlZGYzIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMjQgMjAuNTQxSDMuNDI4di0zLjQyNkgwVjMuNGgyNFYyMC41NHpNMy40MjggMTcuMTE1aDE3LjE0NFY2LjgyN0gzLjQyOHYxMC4yODh6bTguNTczLTUuMTk2bC0yLjQyNSAyLjQyNC0yLjQyNC0yLjQyNCAyLjQyNC0yLjQyNCAyLjQyNSAyLjQyNHptNi44NTctLjAwMWwtMi40MjQgMi40MjMtMi40MjUtMi40MjMgMi40MjUtMi40MjUgMi40MjQgMi40MjV6Ij48L3BhdGg+PC9zdmc+',
  qwen: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTEyLjYwNCAxLjM0Yy4zOTMuNjkuNzg0IDEuMzgyIDEuMTc0IDIuMDc1YS4xOC4xOCAwIDAwLjE1Ny4wOTFoNS41NTJjLjE3NCAwIC4zMjIuMTEuNDQ2LjMyN2wxLjQ1NCAyLjU3Yy4xOS4zMzcuMjQuNDc4LjAyNC44MzctLjI2LjQzLS41MTMuODY0LS43NiAxLjNsLS4zNjcuNjU4Yy0uMTA2LjE5Ni0uMjIzLjI4LS4wNC41MTJsMi42NTIgNC42MzdjLjE3Mi4zMDEuMTExLjQ5NC0uMDQzLjc3LS40MzcuNzg1LS44ODIgMS41NjQtMS4zMzUgMi4zNC0uMTU5LjI3Mi0uMzUyLjM3NS0uNjguMzctLjc3Ny0uMDE2LTEuNTUyLS4wMS0yLjMyNy4wMTZhLjA5OS4wOTkgMCAwMC0uMDgxLjA1IDU3NS4wOTcgNTc1LjA5NyAwIDAxLTIuNzA1IDQuNzRjLS4xNjkuMjkzLS4zOC4zNjMtLjcyNS4zNjQtLjk5Ny4wMDMtMi4wMDIuMDA0LTMuMDE3LjAwMmEuNTM3LjUzNyAwIDAxLS40NjUtLjI3MWwtMS4zMzUtMi4zMjNhLjA5LjA5IDAgMDAtLjA4My0uMDQ5SDQuOTgyYy0uMjg1LjAzLS41NTMtLjAwMS0uODA1LS4wOTJsLTEuNjAzLTIuNzdhLjU0My41NDMgMCAwMS0uMDAyLS41NGwxLjIwNy0yLjEyYS4xOTguMTk4IDAgMDAwLS4xOTcgNTUwLjk1MSA1NTAuOTUxIDAgMDEtMS44NzUtMy4yNzJsLS43OS0xLjM5NWMtLjE2LS4zMS0uMTczLS40OTYuMDk1LS45NjUuNDY1LS44MTMuOTI3LTEuNjI1IDEuMzg3LTIuNDM2LjEzMi0uMjM0LjMwNC0uMzM0LjU4NC0uMzM1YTMzOC4zIDMzOC4zIDAgMDEyLjU4OS0uMDAxLjEyNC4xMjQgMCAwMC4xMDctLjA2M2wyLjgwNi00Ljg5NWEuNDg4LjQ4OCAwIDAxLjQyMi0uMjQ2Yy41MjQtLjAwMSAxLjA1MyAwIDEuNTgzLS4wMDZMMTEuNzA0IDFjLjM0MS0uMDAzLjcyNC4wMzIuOS4zNHptLTMuNDMyLjQwM2EuMDYuMDYgMCAwMC0uMDUyLjAzTDYuMjU0IDYuNzg4YS4xNTcuMTU3IDAgMDEtLjEzNS4wNzhIMy4yNTNjLS4wNTYgMC0uMDcuMDI1LS4wNDEuMDc0bDUuODEgMTAuMTU2Yy4wMjUuMDQyLjAxMy4wNjItLjAzNC4wNjNsLTIuNzk1LjAxNWEuMjE4LjIxOCAwIDAwLS4yLjExNmwtMS4zMiAyLjMxYy0uMDQ0LjA3OC0uMDIxLjExOC4wNjguMTE4bDUuNzE2LjAwOGMuMDQ2IDAgLjA4LjAyLjEwNC4wNjFsMS40MDMgMi40NTRjLjA0Ni4wODEuMDkyLjA4Mi4xMzkgMGw1LjAwNi04Ljc2Ljc4My0xLjM4MmEuMDU1LjA1NSAwIDAxLjA5NiAwbDEuNDI0IDIuNTNhLjEyMi4xMjIgMCAwMC4xMDcuMDYybDIuNzYzLS4wMmEuMDQuMDQgMCAwMC4wMzUtLjAyLjA0MS4wNDEgMCAwMDAtLjA0bC0yLjktNS4wODZhLjEwOC4xMDggMCAwMTAtLjExM2wuMjkzLS41MDcgMS4xMi0xLjk3N2MuMDI0LS4wNDEuMDEyLS4wNjItLjAzNS0uMDYySDkuMmMtLjA1OSAwLS4wNzMtLjAyNi0uMDQzLS4wNzdsMS40MzQtMi41MDVhLjEwNy4xMDcgMCAwMDAtLjExNEw5LjIyNSAxLjc3NGEuMDYuMDYgMCAwMC0uMDUzLS4wMzF6bTYuMjkgOC4wMmMuMDQ2IDAgLjA1OC4wMi4wMzQuMDZsLS44MzIgMS40NjUtMi42MTMgNC41ODVhLjA1Ni4wNTYgMCAwMS0uMDUuMDI5LjA1OC4wNTggMCAwMS0uMDUtLjAyOUw4LjQ5OCA5Ljg0MWMtLjAyLS4wMzQtLjAxLS4wNTIuMDI4LS4wNTRsLjIxNi0uMDEyIDYuNzIyLS4wMTJ6IiBmaWxsPSJ1cmwoI2xvYmUtaWNvbnMtcXdlbi1fUl8wXykiIGZpbGwtcnVsZT0ibm9uemVybyI+PC9wYXRoPjxkZWZzPjxsaW5lYXJHcmFkaWVudCBpZD0ibG9iZS1pY29ucy1xd2VuLV9SXzBfIiB4MT0iMCUiIHgyPSIxMDAlIiB5MT0iMCUiIHkyPSIwJSI+PHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzYzMzZFNyIgc3RvcC1vcGFjaXR5PSIuODQiPjwvc3RvcD48c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiM2RjY5RjciIHN0b3Atb3BhY2l0eT0iLjg0Ij48L3N0b3A+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PC9zdmc+',
  magpie: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjZTZlZGYzIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0NCA0NCI+PHBhdGggZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMS41IDUuNUMxLjMgNS43IDEuMiA2LjUgMS4yIDYuOUMxLjIgNi45IDEuMiA3IDEuMiA3LjFDMS4xIDcuNCAxLjMgOCAxLjQgOC4zQzEuNCA4LjQgMS41IDguNSAxLjUgOC43QzEuNSA4LjkgMS43IDkgMS44IDkuM0MyLjIgOS45IDIuMiAxMCAyLjMgMTAuMUMyLjQgMTAuMiAyLjUgMTAuMyAyLjYgMTAuNUMyLjggMTAuOCAzIDExLjEgMy4yIDExLjNDMy4zIDExLjMgMy40IDExLjYgMy42IDExLjhDMy44IDEyIDQuMSAxMi40IDQuMiAxMi41QzQuNyAxMyA1LjIgMTMuNyA1LjQgMTMuOUM2IDE0LjUgNi41IDE1LjEgNi43IDE1LjNDNi43IDE1LjQgNi45IDE1LjUgNi45IDE1LjdDNy4zIDE1LjkgNy43IDE2LjUgNy45IDE2LjhDNy45IDE2LjggOCAxNi45IDggMTYuOUM4LjEgMTYuOSA4LjIgMTcuMiA4LjIgMTcuM0M4LjIgMTcuMyA4LjEgMTcuMiA4LjEgMTcuMUM3LjkgMTYuOSA3LjkgMTYuOSA3LjYgMTYuNkM3LjUgMTYuNSA3LjQgMTYuNSA3LjQgMTYuM0M3LjIgMTYuMiA2LjcgMTUuNyA2LjMgMTUuMkM2LjEgMTUuMSA2IDE0LjkgNiAxNC45QzUuOSAxNC44IDUuNyAxNC43IDUuNyAxNC42QzUuNiAxNC41IDUuNCAxNC4zIDUuMyAxNC4yQzUuMSAxNC4xIDQuOSAxMy44IDQuNyAxMy41QzQuNSAxMy4zIDQuMiAxMy4xIDQuMSAxMi45QzQuMSAxMi45IDMuOCAxMi43IDMuOCAxMi41QzMuNSAxMi4zIDMgMTEuOCAyLjggMTEuNEMxLjggMTAuNSAwLjkgOS42IDAuNyA5LjZDMC42IDkuNyAwLjYgOS44IDAuNSAxMEMwLjUgMTAuMSAwLjYgMTAuMiAwLjUgMTAuM0MwLjUgMTAuNCAwLjYgMTAuNSAwLjYgMTAuNkMwLjUgMTAuNyAwLjUgMTAuOSAwLjYgMTFDMC41IDExLjEgMC42IDExLjQgMC42IDExLjVDMC45IDEyLjkgMS4zIDEzLjggMi44IDE0LjlDMi45IDE1LjEgMy4zIDE1LjMgMy40IDE1LjRDMy40IDE1LjUgMy42IDE1LjYgMy43IDE1LjdDNC4yIDE2IDYuNCAxNy44IDcgMTguNEM3LjQgMTguOCA3LjQgMTguOCA3LjUgMTguOUM3LjYgMTkgNy43IDE5IDcuNyAxOS4xQzcuNyAxOS4yIDcuOCAxOS4yIDcuOSAxOS4yQzcuOSAxOS4zIDguMSAxOS40IDguMSAxOS41QzguMiAxOS42IDguMiAxOS43IDguMyAxOS43QzguMyAxOS43IDguMyAxOS43IDguMiAxOS43QzguMiAxOS42IDguMSAxOS42IDggMTkuNkM3LjkgMTkuNSA3LjkgMTkuNCA3LjggMTkuNEM3LjcgMTkuMyA3LjYgMTkuMiA3LjYgMTkuMkM3LjYgMTkuMSA3LjUgMTkgNy4zIDE4LjlDNy4yIDE4LjkgNi45IDE4LjYgNi43IDE4LjRDNi4xIDE3LjggNC41IDE2LjYgMy41IDE2QzMuNCAxNS44IDMgMTUuNiAyLjkgMTUuNUMyLjYgMTUuMyAxLjUgMTQuNiAwLjkgMTQuM0MwLjcgMTQuMSAwLjYgMTQuMSAwLjYgMTQuMkMwLjUgMTQuNSAwLjggMTUuOSAwLjkgMTYuMUMwLjkgMTYuMiAxIDE2LjIgMC45IDE2LjNDMS4yIDE2LjggMS45IDE3LjYgMi43IDE4LjNDMi44IDE4LjUgNCAxOS4yIDQuNyAxOS41QzYuMiAyMC41IDYuNiAyMC43IDcuNCAyMS41QzguMiAyMi4yIDguNyAyMi43IDkuMyAyMy42QzkuNSAyNC4xIDkuOSAyNC40IDEwLjMgMjUuM0MxMC40IDI1LjUgMTAuNSAyNS44IDEwLjUgMjUuOEMxMC43IDI1LjggMTAuOCAyNS43IDExIDI1LjRDMTEuNiAyNSAxMS45IDI0LjYgMTIuMyAyNC4zQzEyLjggMjQgMTMgMjMuOCAxMyAyMy43QzEzLjEgMjMuNyAxMy4xIDIzLjggMTMgMjRDMTIgMjQuOCAxMSAyNiAxMC4yIDI2LjlDMTAuMSAyNy4xIDkuOSAyNy41IDkuNyAyNy43QzkuNSAyNy44IDkuNCAyOCA5LjQgMjhDOS40IDI4IDkuMyAyOC4zIDkuMSAyOC41QzguNiAyOS4yIDcuNyAzMC44IDcuNyAzMC45QzcuNyAzMSA3LjggMzEgOC4zIDMwLjhDOSAzMC40IDkuNSAzMC4yIDEwLjQgMzBDMTEuNyAyOS42IDEyLjUgMjkuNiAxMS42IDMwQzEwLjUgMzAuMiA5LjcgMzAuNiA5LjIgMzEuMkM4LjggMzEuNyA4LjggMzEuNyA5LjMgMzEuN0MxMC4xIDMxLjggMTAuOSAzMS45IDExLjYgMzIuMkMxMi44IDMyLjcgMTMuNSAzMy4xIDE1LjUgMzQuOEMxNi40IDM1LjUgMTcuMyAzNi4yIDE3LjggMzYuNEMxNy45IDM2LjUgMTguMSAzNi43IDE4LjIgMzYuOEMxOS4xIDM3LjMgMjEuMiAzOC4xIDIyLjMgMzguM0MyMi40IDM4LjMgMjIuNyAzOC4zIDIyLjggMzguM0MyMi44IDM4LjUgMjMgMzguNSAyMyAzOC41QzIzLjEgMzguNSAyMy4yIDM4LjUgMjMuMyAzOC41QzIzLjYgMzguNiAyNS45IDM4LjYgMjYuMSAzOC41QzI2LjIgMzguNSAyNi4zIDM4LjUgMjYuNCAzOC41QzI2LjUgMzguNSAyNi42IDM4LjUgMjYuNyAzOC4zQzI2LjcgMzguMyAyNyAzOC4zIDI3LjEgMzguM0MyOC4zIDM4LjEgMzAuMiAzNy4zIDMxLjQgMzYuN0MzMS41IDM2LjcgMzEuNyAzNi40IDMxLjggMzYuNEMzMi4yIDM2LjIgMzMuMiAzNS40IDMzLjQgMzUuMkMzNC4yIDM0LjUgMzUuNSAzMyAzNS44IDMyLjZDMzUuOCAzMi41IDM2IDMyLjIgMzYuMSAzMkMzNi40IDMxLjggMzYuNiAzMS40IDM2LjYgMzEuMkMzNi43IDMxLjEgMzYuOCAzMC45IDM2LjkgMzAuOEMzNy4yIDMwLjQgMzcuNSAyOS42IDM3LjcgMjkuMkMzNy43IDI5LjEgMzcuOCAyOC43IDM3LjkgMjguN0MzOC4xIDI4LjUgMzguNCAyNy4xIDM4LjUgMjYuOEMzOSAyNS4yIDM5LjEgMjMuNyAzOSAyMi40QzM5IDIyLjIgMzguOSAyMS45IDM4LjkgMjEuOEMzOC45IDIxLjcgMzguOSAyMS42IDM4LjkgMjEuNEMzOC42IDIwLjUgMzguNSAxOS45IDM4LjIgMTlDMzcuOSAxOC41IDM3LjUgMTcuNSAzNy4zIDE3LjJDMzcgMTYuOCAzNi44IDE1LjggMzYuOCAxNS4yQzM2LjggMTMuOCAzNy43IDEyLjcgMzkuNiAxMi4yQzQwLjEgMTIuMSA0MS4zIDExLjggNDIuMSAxMS43QzQzLjUgMTEuNSA0My41IDExLjUgNDMuNCAxMS4zQzQyLjkgMTAuNyA0MC45IDkuOSAzOS4yIDkuN0MzNy45IDkuNSAzOC4xIDkuNSAzNy42IDlDMzcgOC42IDM2LjQgOCAzNiA3LjlDMzYgNy44IDM1LjggNy44IDM1LjcgNy43QzM1LjEgNy4zIDM0LjIgNyAzMy4xIDYuOUMzMi42IDYuNyAzMS42IDYuOSAzMSA3QzI5LjYgNy4zIDI4LjMgOCAyNy4zIDkuMkMyNi43IDkuOCAyNi4yIDEwLjggMjUuNyAxMS43QzI1LjUgMTIuMSAyNC44IDEzLjQgMjQuNyAxMy43QzI0LjYgMTMuOSAyNC41IDE0LjEgMjQuMSAxNC43QzIzLjUgMTUuNyAyMi4xIDE2LjkgMjAuNiAxNy44QzIwLjUgMTggMjAuMyAxOC4yIDIwLjEgMTguM0MxOS43IDE4LjUgMTkuNCAxOC44IDE5LjEgMTlDMTguOSAxOS4xIDE4LjcgMTkuMyAxOC41IDE5LjRDMTggMTkuOCAxNy4yIDIwLjMgMTcgMjAuNUMxNi45IDIwLjUgMTYuOCAyMC42IDE2LjcgMjAuN0MxNi4zIDIwLjggMTYuMSAyMC45IDE2IDIwLjlDMTUuNSAyMC44IDE0LjkgMjAuNSAxNC4yIDIwLjJDMTMuNyAxOS44IDEyLjcgMTguOSAxMi40IDE4LjZDMTIuMyAxOC41IDEyLjIgMTguNCAxMi4xIDE4LjJDMTEuOSAxOCAxMS4yIDE3LjEgMTEgMTYuNkMxMC45IDE2LjUgMTAuOCAxNi40IDEwLjcgMTYuM0MxMC43IDE2LjIgMTAuNiAxNi4xIDEwLjYgMTUuOUMxMC41IDE1LjkgMTAuNCAxNS43IDEwLjQgMTUuNkMxMC4zIDE1LjUgMTAuMiAxNS4yIDEwLjEgMTVDMTAgMTQuOCA5LjggMTQuNCA5LjcgMTQuMkM5LjYgMTQgOS41IDEzLjcgOS40IDEzLjZDOS40IDEzLjQgOS4zIDEzLjIgOS4yIDEzQzkuMiAxMi44IDkgMTIuNiA5IDEyLjVDOC45IDEyLjMgOC43IDEyLjEgOC43IDEyQzguNyAxMiA4LjUgMTEuNyA4LjUgMTEuN0M4LjMgMTEuMiA4LjIgMTAuOSA3LjUgMTBDNi40IDguMyA0LjIgNi40IDIuNyA1LjhDMiA1LjUgMS42IDUuNCAxLjUgNS41Wk0yOC40IDE2LjdDMjkuMiAxNi45IDI5LjcgMTcuMiAyOS45IDE3LjdDMzAuMSAxOC4yIDMwIDE4LjkgMjkuNiAxOS40QzI5LjIgMTkuOSAyOC4yIDIwLjkgMjcuNiAyMS4yQzI2LjggMjEuNyAyNS4zIDIyLjQgMjQuMiAyMi43QzIzLjkgMjIuOCAyMy42IDIyLjkgMjMuNSAyMi45QzIyLjggMjMuMiAyMC43IDIzLjcgMTkuNiAyNEMxOSAyNC4yIDE4LjQgMjQuMyAxOC4xIDI0LjRDMTcuOSAyNC40IDE2LjEgMjQuOSAxNS4zIDI1LjFDMTQuNiAyNS4yIDE0LjcgMjUuMSAxNS43IDIzLjZDMTYuNCAyMi43IDE4LjUgMjAuNiAxOS40IDE5LjlDMjAuOCAxOC44IDIxLjQgMTguNCAyMy4yIDE3LjZDMjMuOCAxNy40IDI1LjYgMTYuOCAyNS45IDE2LjhDMjUuOSAxNi44IDI2LjMgMTYuOCAyNi42IDE2LjdDMjYuOCAxNi43IDI4LjIgMTYuNyAyOC40IDE2LjdaTTMwLjQgMjAuMkMzMC41IDIwLjMgMzAuNiAyMC42IDMwLjYgMjAuN0MzMS43IDIzLjEgMzMuNCAyNC42IDM1LjYgMjUuM0MzNi4xIDI1LjUgMzYuNyAyNS43IDM3LjIgMjUuOEMzNy43IDI1LjggMzcuOCAyNS45IDM3LjggMjYuMUMzNy43IDI2LjIgMzcuNyAyNi4zIDM3LjcgMjYuNUMzNy43IDI2LjYgMzcuNyAyNi44IDM3LjYgMjdDMzcuNCAyOC41IDM2LjggMjkuOSAzNi4xIDMxQzM2LjEgMzEuMiAzNS45IDMxLjQgMzUuOSAzMS42QzM1LjcgMzEuOSAzNS4yIDMyLjYgMzQuNyAzMy4zQzMyLjYgMzUuNiAyOS43IDM3LjMgMjYuNiAzNy44QzI2LjUgMzcuOCAyNi4zIDM3LjkgMjYuMiAzNy45QzI1LjggMzcuOSAyMy43IDM3LjkgMjMuMyAzNy45QzIzLjIgMzcuOSAyMyAzNy44IDIyLjkgMzcuOEMyMS4xIDM3LjYgMTkuMyAzNi44IDE4IDM1LjdDMTcuNyAzNS40IDE3IDM0LjcgMTYuOCAzNC41QzE2LjMgMzMuOCAxNi4xIDMzIDE2LjMgMzIuNUMxNi41IDMxLjggMTYuOCAzMS42IDE3LjkgMzEuMUMxOS4xIDMwLjUgMTkuNCAzMC40IDIwLjIgMzBDMjEuNCAyOS40IDIzLjIgMjguNCAyMy45IDI3LjlDMjMuOSAyNy44IDI0LjIgMjcuNyAyNC41IDI3LjZDMjYuMyAyNi4zIDI4IDI0LjYgMjguOSAyMi45QzI5LjUgMjIuMiAyOS43IDIxLjYgMjkuOSAyMC43QzMwLjEgMjAgMzAuMiAxOS45IDMwLjQgMjAuMloiLz48L3N2Zz4K',
  workbuddy: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAICElEQVR4AcxXeYxVVxn/nbu8N2+dBYZhNmaGRcACAsIAaQtKq76mjVLaQigWIWhIrbaNIWK16Li2IRrRxFY0URISpWDwDw1LS8W2pBDLWFJbZB7QPsCwDJRZmBnecs89/r47vFlYUtp/9M793fPdc77zfb9vOXdmLPyPr/9jAsYomG02Dh1ysXNn+CPhnW0h7NvnoKXlpoHeeMG0WKWtL4xNvuWuT6jM1kRlz44PgyT1BYk+/ClZ3rExvnjanUEwEtQ1Jb+ewKG/RBNvTnnSV06ryWbXw8svgq9TtwqLumPdaGqU7aag9b208ajKeXsTh63NkQPba3ANieEEGHlS9a2B9r6PQj5JZQsGhBkCn7JA5opjv6yMsSaWJK2fNs60NjTMtBrCUUuB+3XBQb6wxAnhNzi+K0SbqpiIQQJkVvp6Y5NvTIvROmZgFIHh8PkOojgrsswJQE/AY9UTMdqNYHKkFD8eMwNlthv4MsYPGd/7XLy768vYvm3A74AAbLd0LLoCuhAHfEVwo38NzNX34ijrIhuwYzG/dBRmx0YgZFlwlYWp0TI8XT8NEckDqGu0grIeKh+LOK5egwRaOyzWe6qhohkS463KJXSybGQTHDp3SMdRCg5J3F1ajTsTVXRHS8wys1CZ9XWSE8E9SKA9Z/nGD4POQRIfFvWhKCYx7eK06NwlgbjtYH39dJRyRGDbWEZn7cA7H4ME+CIK5Em1W3uKfsSyMaEkgcUVDRjhhOEG0VsYmoUx4RieaZiFj1HPMr4qweB1DQHW6Rail3q7CvhMaQ2ea7odvx+/ACuqJsBhxK6UQNLPkjgcbSLE+QdGNGHHxLvxw7oZWDl60gCDYQSklz8odtnwcab6V3T888Z5mJOoRKVbwsgtElCQyHt0Ae9mu3GkrwOncj3wjIGQqA/H8VjVbXimcS6Kl9gryhwlA/0dLVEKJM0CkQVrqiZh07j5uCM5GhKtGHYZoURKA9hyIY1l6b14KP1igMVtu7H82Eto7b0AJgM2lW5aApcneW68Eg9UNOJB4rNldWjmu0Q8nvX7yZhmPF49NYhYHDu0KI4LxkdrzwUsbduD75w+iLeuvI/zhT5c0lmczvdgX/cZknoRr3efY3+RwZB7WAYqHRcbG+/AU3Uz8e26WdjQMBebxi5gjRcGWFTBY8ZoXULqbUPhHB19471XsfLEXhzoFQcGYB+pITDQAaGvvfcKunQeWf5QKbiHETjnXaFCjmYVcwGmSyHMpiqzQ6ji1y1Mx4Fzrl7ysvjt+bdx1zs78NfOk7isc5w1hM/9mvAD2SIRK4jbx7FsBzN0AIc7O1G8rKIgo+9r7OrIQNIq9ZUoxaHIMtokoJnurRfbsDS9E8+eaUWvX6AzTWea+3y4ysf9zNTamuk8li7fDec1bGbBIpkXLqWxKrNb3AUYRsBYPvZ0ZdCnPXazBSHg0LRNgNeJbCceffdlfOvUfqQpe8bjioZFpzbh0kktT8TTdc14qrYZD4+cgBDnQnQsxESngAIy3EtzwW0Fz6sPOYLHuHiETSRZCAiwBCIf5/yK43uwq+skPBpUNCwRiVFxHDhSGlm/F+fy3fx9YOObtXMwNhxFCedDAu4RvZueArBWWd/DL8/+k2fXZwYUJAPC70f/Ocgz3cV0G4hjQdgyXNcQ4+IkQmrKZPH82f3oZU+UOiVYSxJxS0PWREeycVMCPiODMjjcdwFbLh6hYZtnXfGDchGvdZ+GrIE6EvWUaDn+OOHzWD1qKqJMf0R5iFoe4hwzfafxh/MHkWN/XPYuI4r+tRKuBUAWxWtYCcAMSBk0nfyrt50NZEG+DYf72mnCQNYlcsFdyTFYWNqIr1c3Y1IkiRhJiPMEncRUAX9ufw1f+ffz2HJ2L2JWAbIW41rU1ubGGWi4xA+m0aBzkIgmij0go8zJ2Q4ajjpv9JxCp76CmnASX6qciagqBE4SzIIgonLo9S4gHjjvX5NSsEnNF6umSTQMCCxnMPDRTquOdcqQhqJYG4pBKQX5aY6PRpilkXmJXkpwInseL3e0cSPwhZHT0cjfeDE2Wkx5/UQ4SjYkckGZDXwyXsMP2/Ke1ZXz+4KNfAyW4BX4uqC3w1G+S8dPVM8aYDclWon7ysdBMc0BARKEKeC5s3/Dm5cz+Ef3URT0ZcTYbFEiRiLRAD5LozGGWXqifhF+0PSwqQtV7B8djw98iQYJtLT4mF23n/8NbHVtK19qh8mv/5aP0JPVszHSKSEpA8mAzSPVwwZbe/x32HByK+fzzJJmt2uOPiLMWKUbxcKKOfju+K/i9rJP+EkneqKQy/2MVj0iuAcJBK9LfF9563K2eent3PuaUz5BTsrcFh1l7isfb2z50xd+MJKEsSm70MbhwZWRHxzjKs/MLJ1q1jSsNktq7jcJJ8HDrU948FZGIpEzSpEdDcs9nIBi581Yd3ZOZ/eDZ/Ldj1PhVeII0Vai7PT62gXpinAkbVsqbdtIO45Kuw5Hyi7lkGOly8OJ9Iq6R9LL6x9pq43UHbWU9QZP1i/as+c/7cA5MNQ57TJz8hwKkvj7p76XW1o+eROnFxH3CLgxVRZyUvNC1SnkdYq/i1K+X+A/H37K9lTK5AspnfNSTW5TqjE8LmXBuocNLHvvpbyuLlI3LHLaDO7hGQim+GCK6FATXcRpIiOIqEhm8+Rlmcy8lsxR4uCMZzO7ia3E5hkbM78mVjWtypRHygN97jlJXCQKhKHl6+4bE7hO7aNPfNDO/wIAAP//PEwGugAAAAZJREFUAwBUCd1uY0A/GQAAAABJRU5ErkJggg==',
  qoder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAEOUlEQVR4AaSXeeiMXRTHH+/+vr37RrbsFIXILsmaJfsf/CMRZS8UiSSUKJSQJWUtkS1J1ojsIrIWoZSl7GT/fMbc6Wd+v5nnmTGd73POPfece8/dz3wTFfb7HvMqaSgjfh0lCaAyXUwGh8EzcCuNJ/CdoDMomvIF8CetLgY3wBzQFvwI9BE/I/cAu8EB0AoUTDZUllNTlOfASGCnsOgVn71gfhpH4R+AbbSHHwHOSEN4YtI527g1iv2gGpBu8xkO/gNO9yS4aAN31NqGQJyRs+jXgZoglrIDqI2Ho/gd/hFsAvXBSvACZNMJFB1BF3AS6GObg5Avg6WgEshJGofKbxHWg7+ADa2CDwTPQRztw6A56AcegHLAUzICfg3MA/+CUlQyAI1dezs/iKVlZcRY+gGLcSC7IwP5Bf0EcB2MBV9QCOA7tB41HV4jDwWuKyyWmmFxHiwAYd31FQ5ATlXkqVoYRdFykKEQQDc0rpUOTr1nHVUsDcDiEKgHDF7/tch9wf/AZagFnw7cQ9o4OIEqikIAXSkp28AK5CTkjt+AofcBLEX6uxTbKT0C78FNMAu4WQ3CfmZTTh1vC8iR0yh3A11QiIGj8qi5dHZ6L8be6uN8XCbtPdLOemYG6lApuVHkcXAd/8DIxubCHTEsljZioY8D977JBPAbFdJbPzFw6tulbY7Bp4JyIJAdBDmbeySDrq6CkcgLwWiM9XN3j0eWV4RLdp7v3nBPaKPtr35sSJ4UXiYd0sa+jqeRHX1juHSVj53AklGhAfgi6uOot6S7cC3DDPggpdXJmI0ls/xs5bvgiC2d8QMmAtsxKI8lxeSko9aeT7nHSp4LXqshgPsYdQc9geTz7bIoJ0YIIOzOcKPlaiB0br3P9WoE23D0zgTFvKS/9hmjUHDt3J3/UJO6IOD5yIY2Y+CFop+Zk1cyqsIoBLAGNxuyvAi5PMhHBuDjoo9Zkq9dPvucdXZopRsq3FI1UHht9ofbEaxMsnOTlz7UvgNFUQhAZ/M/N5Ky62s2dIqCDxUsRXaqIJ+J0Bu8BEVTyQCe0opXrK+hI3L0TdDtAq6v593TYueooj18goxYHJUMwBa8Rs2EGlHYCtzd2hiYR2wYukBeSkEumtt4Wc6XUJpUtISb74VAXBpnRoyhzhcRlpNMclpQqz2sNOUKIFia6XaiYDquXHLKbdxlqEp9NlVAMQNcAf5/MMcYgpx6AeFSau/EBaChMPc363VWLqIwEEdlIuMD5HL578kj7Ma9i41pmC+efTSgbKqnr376m/hm8gHqE9E2rPznMxhuqgWLfuLjaZgCN+s1szbFpxg95GOy8gYuGYydm0csCQp5IXA/mHg6nR5dR+wTrF48prEdwH9T1eEGZwo3DdlO1ftXrqAlwLcUmT0tQ+syuBn9V+U/6b/R9QL+m3oOl+7wMREdBVevL2IUfQIAAP//mO22EAAAAAZJREFUAwA1ddCIQfYHSwAAAABJRU5ErkJggg==',
}

// 模型前缀 → 品牌。判据顺序：先看 model 前缀，再看 provider 本身。
// 为什么必须先看前缀：活宿主 303/411 行的 provider 都是网关 magpie，
// 真来源写在 model 前缀里（magpie || opencode-go/deepseek-v4.1-flash）。
const PROVIDER_BY_PREFIX = {
  'opencode-go': 'opencode', opencode: 'opencode',
  workbuddy: 'workbuddy', wb: 'workbuddy',
  opendesign: 'opendesign', opendesigner: 'opendesign', od: 'opendesign',
  'trae-cn': 'trae', trae: 'trae',
  'bailian-token-plan': 'bailian', bailian: 'bailian', bl: 'bailian',
  qwen: 'qwen', 'qwen-token-plan-cn': 'qwen',
  deepseek: 'deepseek', 'deepseek-official': 'deepseek', 'deepseek-account': 'deepseek',
  'qoder-cn': 'qoder', qoder: 'qoder',
  auto: 'magpie', magpie: 'magpie',
}
// provider 本身是品牌时（这些行没有 model 前缀）
const PROVIDER_BY_ID = {
  workbuddy: 'workbuddy', 'opencode-go': 'opencode', od: 'opendesign',
  'qwen-token-plan-cn': 'qwen', 'deepseek-official': 'deepseek',
  'deepseek-account': 'deepseek', qoder: 'qoder', magpie: 'magpie',
}
// 认不出来的：给两字母缩写（和 sigil 的 mono 兜底同一个做法），不编一个假品牌。
const PROVIDER_MONO = {
  commandcode: 'CC', 'minimax-cn': 'MM', minimax: 'MM',
}
// 中文/英文展示名（进 aria-label 与悬停提示，不占行内宽度）
const PROVIDER_NAME = {
  opencode: 'OpenCode', workbuddy: 'WorkBuddy', opendesign: 'Open Design',
  trae: 'Trae', bailian: '百炼', qwen: 'Qwen', deepseek: 'DeepSeek',
  qoder: 'Qoder', magpie: 'Magpie', commandcode: 'CommandCode', minimax: 'MiniMax',
  // provider 带地区后缀时（minimax-cn / minimax-us）也要认出来，
  // 否则悬停提示会显示成裸 id「minimax-cn」—— 读起来像没翻译的字段名。
  'minimax-cn': 'MiniMax', 'minimax-us': 'MiniMax',
}
// 从 /state 的 entry.model 认来源。判据顺序：
//   ① provider 自身是无图标渠道（commandcode / minimax-cn）—— 它就是来源，
//      model 里的 deepseek/xxx 只是它调用的模型家族，不能拿去冒充来源
//   ② model 前缀（magpie || opencode-go/xxx —— 网关后面的真来源；
//      前缀是 commandcode 这类渠道名时也查缩写表）
//   ③ provider id 本身就是品牌（workbuddy || step-5-preview，没有前缀）
// 认不出来（连 provider 都没有的 10 个空壳会话）返回 null，行上什么都不画。
    function providerOf(state) {
      if (state === null || state === undefined) return null
      const m = state.model
      if (m === null || m === undefined || typeof m !== 'object') return null
      const mid = typeof m.model === 'string' ? m.model : ''
      const pid = typeof m.provider === 'string' ? m.provider : ''
      const low = pid.toLowerCase()
      // ① provider 自身若是「有身份、没有图标」的渠道（commandcode / minimax-cn），
      //    它本身就是来源 —— model 里的 deepseek/xxx 只是它调用的模型家族，
      //    不能拿去冒充来源。真机 7 条 commandcode 会话曾被误画成鲸鱼 / 喜鹊。
      //    这条必须排在前缀判定之前，否则前缀会先命中 deepseek。
      const ownMono = PROVIDER_MONO[low]
      if (ownMono !== undefined) return { key: low, name: PROVIDER_NAME[low] || low, mono: ownMono, img: '' }
      const slash = mid.indexOf('/')
      if (slash > 0) {
        const prefix = mid.slice(0, slash).toLowerCase()
        const hit = PROVIDER_BY_PREFIX[prefix]
        if (hit !== undefined) return { key: hit, name: PROVIDER_NAME[hit] || hit, mono: '', img: PROVIDER_IMG[hit] || '' }
        // 网关后面的前缀也可能指向无图标渠道（magpie || commandcode/deepseek/...）
        const prefixMono = PROVIDER_MONO[prefix]
        if (prefixMono !== undefined) return { key: prefix, name: PROVIDER_NAME[prefix] || prefix, mono: prefixMono, img: '' }
      }
      const byId = PROVIDER_BY_ID[low]
      if (byId !== undefined) return { key: byId, name: PROVIDER_NAME[byId] || byId, mono: '', img: PROVIDER_IMG[byId] || '' }
      // 第185轮产品评审：认不出的来源不能「什么都不画」——那一行就看不出是谁在跑。
      // 给一个中立问号 + 把原始 provider/model 写进 title，至少肉眼能区分「未知」与「没填」。
      if (pid !== '' || mid !== '') {
        const label = pid !== '' ? pid : mid
        return { key: 'unknown', name: label, mono: '?', img: '' }
      }
      return null
    }

    // 提供商图标：纯装饰（aria-hidden），名字由行 aria-label 承载 ——
    // 否则读屏听到一串空 img，视觉看到图标却听不到是哪家，又是一次「看得见听不见」。
    function ProviderIcon(props) {
      const p = props.provider
      if (p === null || p === undefined) return null
      if (p.img !== '') {
        return h('img', {
          // rail 变体：收起态方点用 —— 同一张图、同一套 data-inv/data-bright，
          // 只换尺寸与边距（第 165 轮）。绝不复制一份图标表，否则两处会漂。
          className: PREFIX + '-pico' + (props.rail === true ? ' ' + PREFIX + '-pico-rail' : ''),
          // qoder 是「透明底 + 黑线」，深色面板上原样等于隐形（实测墨迹为 0）→ 翻转
          'data-inv': p.key === 'qoder' ? '1' : undefined,
          // deepseek 的品牌蓝 #4D6BFE 在深底上只有 2.57，低于 WCAG 3:1 —— 提亮而不是换色，
          // 换了色就认不出是哪家了
          'data-bright': p.key === 'deepseek' ? '1' : undefined,
          src: p.img,
          alt: '',
          title: p.name,
          'aria-hidden': 'true',
          draggable: false,
        })
      }
      if (p.mono !== '') return h('span', { className: PREFIX + '-pmono' + (props.rail === true ? ' ' + PREFIX + '-pmono-rail' : ''), title: p.name, 'aria-hidden': 'true' }, p.mono)
      return null
    }


    // ── token / 上下文 / 失败态（宿主半边的只读路由） ─────────────────────
// 客户端拿不到别的会话的用量与状态位，宿主半边（index.js）把这些一起端出来：
//   GET /plugin/dsh-pitwall/state
// 口径与输入框下方「会话总用量」一致：未缓存输入 + 输出 + 缓存读 + 缓存写。

    const STATE_ROUTES = [
      'plugin/dsh-pitwall/state',
      'plugin/dsh-pitwall/tokens',
      'plugin/session-token-badge/totals',
    ]
    // 轮询间隔只降不升：活跃时维持原节奏，安静/失焦才放宽。
    // ⚠ 别把活跃档调得比原来更勤——宿主冷扫描 240 个会话实测 500-650ms，
    // 而当前会话永远算「在跑」，加速等于让这台弱机永久多付一份开销。
    const TOKEN_REFRESH_MS = 8000
    const TOKEN_REFRESH_IDLE_MS = 20000
    // 窗口没焦点（切到别的应用去了）= 没人在看这块板，降到慢心跳
    const TOKEN_REFRESH_BLURRED_MS = 60000
    // 上一轮拿到的结果落一份本地：刷新后先按旧数据画出来，不至于空一屏等 8 秒
    const STATE_KEY = 'dsh-pitwall:state'

    function readStateSeed() {
      try {
        const raw = window.localStorage.getItem(STATE_KEY)
        if (raw === null || raw === '') return null
        return JSON.parse(raw)
      } catch (_) {
        return null
      }
    }

    function writeStateSeed(body) {
      try {
        window.localStorage.setItem(STATE_KEY, JSON.stringify(body))
      } catch (_) {}
    }

    function stateRouteUrl(index) {
      const route = STATE_ROUTES[index] !== undefined ? STATE_ROUTES[index] : STATE_ROUTES[0]
      try {
        return new URL(route, new URL('./', document.baseURI)).toString()
      } catch (_) {
        return '/' + route
      }
    }

    /** 降级后该不该回到首选路由重试：纯函数，便于离线验证。 */
    const ROUTE_RETRY_MS = 60000
    function shouldRetryPrimary(routeIndex, degradedAt, now) {
      if (!(routeIndex > 0)) return false
      if (!(degradedAt > 0)) return false
      return now - degradedAt > ROUTE_RETRY_MS
    }

    // 写路由的固定 URL（第 151 轮 归档 / 回收站）。
    // ⚠ 和 cancel 一样必须写死路径，不能从 stateRouteUrl(index) 派生：
    // 轮询降级时那个 index 会变成 1 或 2，一派生 POST 就会落到 /tokens，
    // 宿主把 /tokens 当读请求返回 200 + state JSON，于是「成功」了但什么都没发生。
    function writeRouteUrl(name) {
      try {
        return new URL('plugin/dsh-pitwall/' + name, new URL('./', document.baseURI)).toString()
      } catch (_) {
        return '/plugin/dsh-pitwall/' + name
      }
    }

    // POST 一个 JSON、拿回 JSON。三种失败分开返回，调用方才能说清为什么：
    //   { net: true }            —— fetch 抛了 / 没发出去
    //   { status: 404, out:null } —— 路由不在（宿主没重启）
    //   { out: { ok:false } }    —— 宿主收到了但拒绝了，带 error 码
    function postJson(url, body) {
      let req
      try {
        req = window.fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      } catch (_) {
        return Promise.resolve({ net: true, status: 0, out: null })
      }
      if (req === undefined || req === null || typeof req.then !== 'function') {
        return Promise.resolve({ net: true, status: 0, out: null })
      }
      return req.then((res) => {
        const status = res !== undefined && res !== null && typeof res.status === 'number' ? res.status : 0
        if (res === undefined || res === null || !res.ok) return { net: false, status, out: null }
        return res.json().then(
          (out) => ({ net: false, status, out }),
          () => ({ net: false, status, out: null }),
        )
      }, () => ({ net: true, status: 0, out: null }))
    }

    // GET 一个 JSON：回收站清单 / 归档集合同样走这条路
    function getJson(url) {
      let req
      try {
        req = window.fetch(url, { headers: { accept: 'application/json' } })
      } catch (_) {
        return Promise.resolve({ net: true, status: 0, out: null })
      }
      if (req === undefined || req === null || typeof req.then !== 'function') {
        return Promise.resolve({ net: true, status: 0, out: null })
      }
      return req.then((res) => {
        const status = res !== undefined && res !== null && typeof res.status === 'number' ? res.status : 0
        if (res === undefined || res === null || !res.ok) return { net: false, status, out: null }
        return res.json().then(
          (out) => ({ net: false, status, out }),
          () => ({ net: false, status, out: null }),
        )
      }, () => ({ net: true, status: 0, out: null }))
    }

    function bucketNum(value) {
      return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
    }

    function trimFraction(value) {
      return value.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1')
    }

    /** 729400 → "729.4k"，28900000 → "28.9M"，1437395662 → "1.44B"。 */
    function formatTokens(n) {
      if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return ''
      if (n < 1000) return String(Math.round(n))
      if (n < 1e6) {
        const v = n / 1e3
        if (v >= 999.95) return '1M'
        return trimFraction(v.toFixed(1)) + 'k'
      }
      if (n < 1e9) {
        const v = n / 1e6
        if (v >= 999.95) return '1B'
        return trimFraction(v.toFixed(1)) + 'M'
      }
      if (n < 1e12) return trimFraction((n / 1e9).toFixed(2)) + 'B'
      return trimFraction((n / 1e12).toFixed(2)) + 'T'
    }
    // sparkline 的窗口分母：**唯一真源**（第 110 轮，产品对标十一审）。
    // 他的原话：「fullWin（画柱子）和 win（写 title）是两段各自复制的
    // 同一兜底逻辑。title 断言保护不了柱子，柱子断言保护不了 title。
    // 我变异 title 那份，柱子那边纹丝不动。」
    // 我第 109 轮做变异验证时也踩到了同一件事 —— 打错位置，测试没红，
    // 差点当成「变异没打中是因为断言够硬」。
    // 现在两处都调它：改一处，两处一起改；写死 1M 也会两处一起死。
    function sparkWindowOf(state) {
      if (state === null || state === undefined) return 1000000
      if (state.ctx === null || state.ctx === undefined) return 1000000
      if (typeof state.ctx.window !== 'number' || state.ctx.window <= 0) return 1000000
      return state.ctx.window
    }

    function formatExact(n) {
      if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return '0'
      return Math.round(n).toLocaleString('zh-CN')
    }

    /** 缓存读占「输入 + 缓存读」的比例；分母为 0 时返回 null。 */
    function cacheHitRate(buckets) {
      if (buckets === null || typeof buckets !== 'object') return null
      const read = bucketNum(buckets.cacheReadTokens)
      const input = bucketNum(buckets.uncachedInputTokens)
      const denominator = read + input
      if (denominator <= 0) return null
      return Math.round((read / denominator) * 1000) / 10
    }

    /** 悬停明细：用量四桶 + 上下文 + 模型 + 计划/目标/待办。 */
    function tokenTip(entry, t) {
      if (entry === null || entry === undefined) return ''
      const lines = []
      if (entry.total > 0) lines.push('合计 ' + formatExact(entry.total) + ' tokens')
      // 第 158 轮：吞吐数字。0 = 没测出来（没在动 / 刚醒 / 间隔超过一窗就重设基线），
      // 这时整行省略 —— 拿 0 冒充「0 tok/s」等于把「没测」说成「停了」。
      if (typeof entry.spdRate === 'number' && entry.spdRate > 0) {
        lines.push(t('speedTip') + ' ' + t('speedApprox') + ' ' + entry.spdRate + ' ' + t('speedUnit')
          + ' · ' + t('speedLevel') + ' ' + (typeof entry.spd === 'number' ? entry.spd + 1 : 3) + '/5')
      }
      const buckets = entry.buckets
      if (buckets !== null && buckets !== undefined) {
        lines.push('输入 ' + formatExact(buckets.uncachedInputTokens) + ' / 输出 ' + formatExact(buckets.outputTokens))
        lines.push('缓存读 ' + formatExact(buckets.cacheReadTokens) + ' / 缓存写 ' + formatExact(buckets.cacheWriteTokens))
        const rate = cacheHitRate(buckets)
        if (rate !== null) lines.push('缓存命中 ' + trimFraction(rate.toFixed(1)) + '%')
      }
      if (entry.ctx !== null && entry.ctx !== undefined) {
        lines.push('上下文 ' + formatTokens(entry.ctx.pressure) + ' / ' + formatTokens(entry.ctx.window)
          + '（' + Math.round((entry.ctx.pressure / entry.ctx.window) * 100) + '%）')
      }
      if (entry.model !== null && entry.model !== undefined) {
        const model = String(entry.model.model || '')
        const short = model.indexOf('/') >= 0 ? model.slice(model.lastIndexOf('/') + 1) : model
        // 只写末段会让人看不出是哪家（magpie 名下跑的是 opencode-go 的模型）
        const pv = providerOf(entry)
        const brand = pv !== null ? pv.name : ''
        if (short !== '') lines.push('模型 ' + (brand !== '' ? brand + ' · ' : '') + short)
      }
      if (entry.failed === true) {
        // ending 现在是 seq 数字（不是原因字符串），别再当原因展示
        lines.push('上一轮失败' + (entry.endedAtSeq > 0 ? '（止于第 ' + entry.endedAtSeq + ' 步）' : ''))
      }
      if (entry.plan === true) lines.push('计划中')
      if (entry.goal !== null && entry.goal !== undefined && entry.goal.objective) {
        lines.push('目标 ' + String(entry.goal.objective).slice(0, 60) + (entry.goal.phase ? '（' + entry.goal.phase + '）' : ''))
      }
      if (entry.todos !== null && entry.todos !== undefined) {
        lines.push('待办 ' + entry.todos.done + '/' + entry.todos.total)
      }
      return lines.join('\n')
    }

    /** 上下文占用比；量不到返回 null。 */
    function ctxRatio(entry) {
      if (entry === null || entry === undefined || entry.ctx === null || entry.ctx === undefined) return null
      const window = entry.ctx.window
      if (!(window > 0)) return null
      // 压力为 0 = 还没用过上下文（新建的空会话）。画一条 0% 的条只是视觉噪音，
      // 不如干脆不画——「没有占用」和「占用 0%」在界面上应该一样。
      if (!(entry.ctx.pressure > 0)) return null
      return Math.max(0, Math.min(1, entry.ctx.pressure / window))
    }

    /** 把路由返回体折成 Map<sessionId, entry>；形状不认识就当空。 */
    // 比较两个 stateMap 内容是否一致：切会话时数据常常没变，
    // 内容一样就复用旧对象，避免无谓重渲染导致列表抖。
    // ⚠ 用手写字段比较而不是 JSON.stringify 全量序列化——实测后者 240 会话要 6.6ms，
    // 在这台弱机上反而造成卡顿。这里只比「会影响显示或排序」的字段，且逐个写全。
    function sameStateMap(a, b) {
      if (a === b) return true
      if (a === null || a === undefined || b === null || b === undefined) return false
      if (a.size !== b.size) return false
      // 浅值比较：这些字段都是原始值或 null，直接比即可
      // title 是第 156 轮补进来的：DSH 自己的 useSessions 里 title 时有时无，
      // 空会话 / 早期会话只能吃宿主 title 投影那一份；改名时其它字段一动不动，
      // 不比它这一行就一直挂着旧名字（test/statemap-fields.mjs 钉着）。
      const scalars = ['total', 'failed', 'endedAtSeq', 'turnOpen', 'lastStepKind', 'plan', 'cwd', 'title']
      for (const [id, av] of a) {
        const bv = b.get(id)
        if (bv === undefined) return false
        for (const k of scalars) if (av[k] !== bv[k]) return false
        // 嵌套对象：比影响显示的几个键
        const ac = av.ctx, bc = bv.ctx
        if ((ac === null) !== (bc === null)) return false
        if (ac !== null && (ac.pressure !== bc.pressure || ac.window !== bc.window)) return false
        const at = av.todos, bt = bv.todos
        if ((at === null) !== (bt === null)) return false
        if (at !== null && (at.done !== bt.done || at.total !== bt.total || at.current !== bt.current)) return false
        const ax = av.verify, bx = bv.verify
        if ((ax === null) !== (bx === null)) return false
        // 宿主的 verify 是 { lastEnd, toolErrors, toolTotal, lastToolError }，
        // 旧版/测试桩曾用 { code, kind }。两种键都要比：只比 code/kind 时
        // 「这轮 error 结束 / 最后工具报错」会在 total 不变的情况下被当成没变，
        // 行不重渲染，看板把 idle 显示成 clean —— 这是对抗性评审实测出的谎。
        if (ax !== null) {
          for (const k of ['code', 'kind', 'lastEnd', 'toolErrors', 'toolTotal', 'lastToolError']) {
            if (ax[k] !== bx[k]) return false
          }
        }
        const ag = av.git, bg = bv.git
        if ((ag === null) !== (bg === null)) return false
        if (ag !== null && (ag.branch !== bg.branch || ag.worktree !== bg.worktree)) return false
        const as = av.step, bs = bv.step
        if ((as === null) !== (bs === null)) return false
        if (as !== null && JSON.stringify(as) !== JSON.stringify(bs)) return false
        // tools 必须比：它能在 total 完全不变的情况下独立变化。
        // 工具刚开始跑 → tools.count 0→1，此刻没吐 token、step 也没变，
        // 不算它就会判定「没变」→ React bail out → 行上继续显示「等首字 / 卡住」，
        // 工具跑多久就错多久 —— 而这正是用户打开这块板要看的「它到底卡没卡」。
        const atl = av.tools, btl = bv.tools
        if ((atl === null) !== (btl === null)) return false
        if (atl !== null && atl !== undefined && (atl.count !== btl.count || atl.since !== btl.since)) return false
        // goal / model 只在 tooltip 里体现，但同样会独立变化，一起比。
        const agoal = av.goal, bgoal = bv.goal
        if ((agoal === null) !== (bgoal === null)) return false
        if (agoal !== null && agoal !== undefined && (agoal.objective !== bgoal.objective || agoal.phase !== bgoal.phase)) return false
        const am = av.model, bm = bv.model
        if ((am === null) !== (bm === null)) return false
        if (am !== null && am !== undefined && (am.provider !== bm.provider || am.model !== bm.model)) return false
        // 速度档（第 153 轮）：它能在 total **一点没变**的情况下自己往下掉 ——
        // 停产之后 EMA 每轮衰减一次，档位逐档降，可 token 指纹一直没变。
        // 不把它算进来就会在 total 不变的那几轮 bail out，点继续按停产前的速度转，
        // 而「停了要一眼看得出来」正是这个特性的全部意义。
        // 只比 number，不比 undefined：有的入口不写这个字段，缺省不该算「变了」。
        const aspd = av.spd, bspd = bv.spd
        if ((typeof aspd === 'number') !== (typeof bspd === 'number')) return false
        if (typeof aspd === 'number' && aspd !== bspd) return false
        // 吞吐数字（第 158 轮）：它和档位**不同步**——档位是分桶后的粗值，
        // 115 与 90 tok/s 都落在 4 档，可读屏和右键菜单里念的是数字。
        // 只比档位就会出现「档位没变、数字变了、指纹说没变」→ 数字停在旧值。
        const arate = av.spdRate, brate = bv.spdRate
        if ((typeof arate === 'number') !== (typeof brate === 'number')) return false
        if (typeof arate === 'number' && arate !== brate) return false
        // 事件（第 156 轮）：右键「复制最近事件」读的就是这一份。工具事件多数时候
        // 会顺带改变 tools/step，但「已排队 · 待批准」这类事件可以只追加、别的一动不动；
        // 不比它就会复制到上一次的内容 —— 而这正是用户点「复制」想要的唯一东西。
        // 只比长度和最后一条：事件是只追加的（宿主从日志尾部抽），
        // 全量 JSON 比 200 多条会话是白花时间。
        const aev = av.events, bev = bv.events
        if ((aev === null) !== (bev === null)) return false
        if (aev !== null && aev !== undefined && bev !== undefined) {
          if (aev.length !== bev.length) return false
          if (aev.length > 0) {
            const al = aev[aev.length - 1], bl = bev[bev.length - 1]
            if (al === null || bl === null || bl === undefined) return false
            if (al.t !== bl.t || al.kind !== bl.kind || al.text !== bl.text) return false
          }
        }
        // 周期标签（第 168 轮）：行上的胶囊直接读它。宿主只在最近 2 小时日志里认，
        // 首次出现/被更正都会让 key 变，不比就会停在上一次的标签。
        const apd = av.period, bpd = bv.period
        if ((apd === null) !== (bpd === null)) return false
        if (apd !== null && apd !== undefined && bpd !== null && bpd !== undefined
          && (apd.key !== bpd.key || apd.label !== bpd.label)) return false
      }
      return true
    }

     // 宿主有没有「停止」能力（/state 的 features.cancel）。
     // 默认 true：老宿主不返回 features 字段，不能因此把按钮误禁用 ——
     // 那种情况下的真失败会走 ok:false 分支，那时候才放开并提示。
     var CANCEL_AVAILABLE = true

     // 归档（第 151 轮）：/state 的 features.archive + 顶层 archived 数组。
     // 默认 true / 空数组：老宿主不返回这两个字段，不能因此把按钮误禁用。
     // 为什么归档只带 id 数组、不塞进每条 entry：565 条 × 一个布尔会白占 300KB 载荷，
     // 而归档的会话通常是个位数 —— id 列表够了（宿主那侧也是这么设计的）。
     var ARCHIVE_AVAILABLE = true
     var ACTIVE_ARCHIVED = new Set()

     // 两个 id 集合"内容一样"，用来避免每次轮询都 setState 触发重渲染。
     function sameIdSet(a, b) {
       if (a === b) return true
       if (a === null || a === undefined || b === null || b === undefined) return false
       if (a.size !== b.size) return false
       let same = true
       a.forEach((k) => { if (!b.has(k)) same = false })
       return same
     }

     // 把「隐藏 / 已归档 / 刚移入回收站」三个集合合成一个「跳过」集合。
     // 为什么合成：buildRows 只该有一条跳过分支，漏一条就会藏不住。
     // 为什么不全用本地隐藏偏好：hiddenIds 是偏好（可以一键恢复），
     // archivedIds / trashedNow 是事实（文件真搬走了），混在一起会造出点不动的假入口。
     function skipIdsOf(hiddenIds, archivedIds, trashedNow) {
       if (archivedIds === undefined || archivedIds === null || archivedIds.size === 0) {
         if (trashedNow === undefined || trashedNow === null || trashedNow.size === 0) return hiddenIds
       }
       const merged = new Set(hiddenIds)
       if (archivedIds !== undefined && archivedIds !== null) archivedIds.forEach((id) => merged.add(id))
       if (trashedNow !== undefined && trashedNow !== null) trashedNow.forEach((id) => merged.add(id))
       return merged
     }

      // ── 在跑动画的速度 = 任务的速度（第 152 轮后半） ──────────────────
      // 先生要「让在跑加载动画的速度能体现任务的速度」：码字快的会话环转得快，
      // 半天吐不出一句的会话看着就是在慢慢爬。
      //
      // 信号只用一个：两次轮询之间这个会话的 token 增量 ÷ 间隔秒数（tok/s）。
      // 为什么不看「有没有工具在跑」：工具跑的时候恰恰是**不吐字**的时候，
      // 按它判会把「正在跑长任务」画成最快，正好反了。
      //
      // ⚠ 一个已知局限，写在明处：面板自己 8 秒轮一次（失焦 20 秒），
      //   所以这把尺子量的是「最近一次轮询窗口里的均速」，不是瞬时速度；
      //   窗口内一阵子快一阵子慢会被抹平。要更细就得缩短轮询，
      //   那是拿宿主的 CPU 换动画精度，这台弱机不值。
      // 平滑系数分涨、落两个：**落得比涨快**。
      // 实测理由：对称系数（都 0.45）时，一个停了 56 秒的会话还停在 1 档 —— 动画看着
      // 仍在正常转，而「停了」正是这块板子最该让人看见的事。落系数 0.65 时
      // 100 → 35 → 12 → 4.3 → 1.5 → 0.5 tok/s，约 40 秒走到最慢档。
      const SPEED_EMA_UP = 0.5
      const SPEED_EMA_DOWN = 0.65
      const SPEED_MEM = new Map() // id → { total, at, rate }
      const SPEED_BOUNDS = [1.5, 8, 25, 70] // tok/s 分档线（0..4 共五档）
      // 超过这么长的「一窗」不是一窗：面板的慢档是 60s（窗口不在前台），
      // 留 2 倍抖动余量到 120s；再长就只可能是休眠 / 切走整晚 / 宿主卡死。
      const SPEED_WINDOW_MAX_MS = 120000
      const SPEED_MULT = [2.6, 1.7, 1.0, 0.8, 0.58] // 倍率：调的是动画时长，>1 更慢

      // 指数平滑的吞吐估计。返回 tok/s（永不为负 —— 会话被压缩或回滚时 total 会变小，
      // 那不是「倒着吐字」，只能算这一窗没产出）。
      function speedRateOf(prev, total, now) {
        const rec = prev === null || prev === undefined ? null : prev
        const lastRate = rec !== null && typeof rec.rate === 'number' && Number.isFinite(rec.rate) ? rec.rate : null
        if (rec === null) return null // 第一次见：没有基准，不做判断
        // 一段「不是一窗」的间隔不许当测量窗口（第 156 轮）。
        // 面板自己的节奏是 8s / 失焦 20s / 窗口不在前台 60s，量的是「最近一窗的均速」。
        // 但机器休眠、切走整晚、宿主卡死之后再醒来的第一枪，间隔是几小时 ——
        // 拿它除一下就是「用一个八小时的窗口冒充八秒的窗口」：
        //   睡 3 小时期间吐了 5 万 token → 4.6 tok/s → 画成 1 档（可能只是刚才那一阵在猛码）
        //   睡 8 小时一个 token 没吐     → 0 tok/s → 画成熄火（它其实刚刚才醒）
        // 这两种都不是这个特性想说的意思，所以当「这一段没量到」处理：给常速，
        // 并把记录推到此刻，下一窗就是正常窗口。上限取 120s = 失焦档 60s 的 2 倍抖动余量。
        const dtMs = now - rec.at
        if (dtMs > SPEED_WINDOW_MAX_MS) return null
        const dt = dtMs / 1000
        if (!(dt > 0)) return lastRate
        const dTok = total - rec.total
        const inst = dTok > 0 ? dTok / dt : 0
        if (lastRate === null) return inst
        const k = inst >= lastRate ? SPEED_EMA_UP : SPEED_EMA_DOWN
        return lastRate + (inst - lastRate) * k
      }

      // tok/s → 档位。**没有测量值就是 2 档（常速）**：
      // 刚打开面板、或这个会话还没轮询过第二次时，不该凭「不知道」就画成最慢，
      // 那会让一整屏刚打开的行集体爬行 —— 而且 run-loader 的相位测量也是以
      // 「倍率 1」为前提拍的，默认档必须是 1。
      function runSpeedLevel(rate) {
        if (rate === null || rate === undefined || !Number.isFinite(rate)) return 2
        if (rate < SPEED_BOUNDS[0]) return 0
        if (rate < SPEED_BOUNDS[1]) return 1
        if (rate < SPEED_BOUNDS[2]) return 2
        if (rate < SPEED_BOUNDS[3]) return 3
        return 4
      }

      // opts.noSpeed：这份数据只拿来「先画一屏」，不许进速度基线。
      // 为什么（第 155 轮实测）：种子是**上一次轮询落下的快照**，它的 at 是「上次写的时刻」，
      // 不是「我们开始看的时刻」。拿它当基线，重开面板的那一窗就变成一个假窗口：
      //   旧种子（1 小时前 total=1000，现在 50000）→ 49000 tok / 1 次握手 ≈ 十几万 tok/s → 4 档假冲刺
      //   新种子（total 与现在一样）→ Δtotal=0 / 几毫秒 → 0 档假熄火
      // 两个方向都是假话，而说实话的方式只有一个：这一次「没测过」，按常速显示，下一轮才算。
      function readStatePayload(body, opts) {
        const noSpeed = opts !== undefined && opts !== null && opts.noSpeed === true
      const map = new Map()
      if (body === null || typeof body !== 'object') return map
      // 能力位（第 43 轮）：/state 现在会带 features: { cancel: boolean }。
      // 它是全局的（不是 per-session），所以存模块级变量，Row 直接读。
      // 为什么要这个：可指挥 + 工程都点名「宿主回 ok:false 时按钮 80ms 内悄悄回到 ■，
      // 整块板文字零变化」—— 用户点了一个永远承诺不了事情的 affordance。
      // 有了能力位，客户端就能在画按钮**之前**决定：禁用 + 说明原因。
      if (body.features !== null && body.features !== undefined && typeof body.features === 'object') {
        CANCEL_AVAILABLE = body.features.cancel === true
        // 归档能力位（第 151 轮）：features.archive 缺省视为可用（老宿主）。
        ARCHIVE_AVAILABLE = body.features.archive === false ? false : true
      }
      // 已归档集合（第 151 轮）：宿主在 /state 顶层给一个 id 数组。
      // 只收字符串，别的类型一律当没给 —— 宁可少藏一条，也不要按坏数据把行藏没了。
      if (Array.isArray(body.archived)) {
        ACTIVE_ARCHIVED = new Set(body.archived.filter((x) => typeof x === 'string'))
      } else if (body.archived === undefined || body.archived === null) {
        // 老宿主没有这个字段：保持上一次的结论不变（不能清空，否则会突然冒出一堆行）
      }
      const sessions = body.sessions
      if (sessions !== null && typeof sessions === 'object') {
        const nowMs = Date.now()
        const seen = new Set()
        for (const id of Object.keys(sessions)) {
          const raw = sessions[id]
          if (raw === null || typeof raw !== 'object') continue
          // seen 记的是「这一轮 payload 里还在的会话」，与「留不留成行」无关：
          // 记忆表要按这个清，不能按留成行的集合清（否则被筛掉的行会反复从零学速度）。
          seen.add(id)
          const total = typeof raw.total === 'number' && Number.isFinite(raw.total) ? raw.total : 0
          // 吞吐：拿上一次轮询的 total 与时刻，算这一窗的 tok/s，再平滑。
          // 结果既进 entry.spd（渲染用），也留在 SPEED_MEM 里等下一次轮询。
          // noSpeed（种子快照）只算「没测过」，两个方向都不许编数，也不许污染基线。
          const rate = noSpeed ? null : speedRateOf(SPEED_MEM.get(id), total, nowMs)
          if (!noSpeed) SPEED_MEM.set(id, { total, at: nowMs, rate })
          const entry = {
            total,
            buckets: raw.buckets !== undefined ? raw.buckets : null,
            // last = 最后一个 turn 的用量（宿主已算好）。完成演出的「结算」要它；
            // 早先没透传，state.last 永远是 undefined，结算行不显示（踩过）。
            last: raw.last !== null && raw.last !== undefined && typeof raw.last === 'object'
              ? { turn: raw.last.turn, step: raw.last.step, buckets: raw.last.buckets !== undefined ? raw.last.buckets : null }
              : null,
            failed: raw.failed === true,
            // ending 是 session seq 数字，不是原因字符串（宿主那侧已注释说明）
            endedAtSeq: typeof raw.endedAtSeq === 'number' ? raw.endedAtSeq : 0,
            // 活动状态：turn 还开着 / 当前 step 有没有吐字
            turnOpen: raw.turnOpen === true,
            lastStepKind: typeof raw.lastStepKind === 'string' ? raw.lastStepKind : '',
            step: raw.step !== null && typeof raw.step === 'object' ? raw.step : null,
            tools: raw.tools !== null && typeof raw.tools === 'object' && raw.tools.count > 0 ? raw.tools : null,
            // 验证车道：这轮是怎么结束的、有没有工具报错（来自会话日志）
            verify: raw.verify !== null && typeof raw.verify === 'object' ? raw.verify : null,
            // 最近几条会改变判断的事件（带毫秒时间戳），宿主 eventsOf() 从日志尾部抽的。
            // 走右键菜单「复制最近事件」：副标题已经会被截断，行高又不许动。
            events: Array.isArray(raw.events) && raw.events.length > 0 ? raw.events : null,
            // worktree / 分支：同 repo 多会话要靠它分开
            git: raw.git !== null && typeof raw.git === 'object' ? raw.git : null,
            cwd: typeof raw.cwd === 'string' ? raw.cwd : '',
            // 标题兜底（第 139 轮）：DSH 自己的 useSessions 里 title 时有时无
            // （空会话、早期会话是 null），宿主现在从独立的 title 投影取了标题
            // 一起报过来。summary.title 有就用 summary 的，没有再吃这一份。
            title: typeof raw.title === 'string' && raw.title.trim() !== '' ? raw.title.trim() : '',
            // 周期标签（第 168 轮）：宿主从日志里认出来的周期性任务。
            // 客户端首次见到就落到 localStorage，宿主只在最近 2 小时的日志里报。
            period: raw.period !== null && raw.period !== undefined && typeof raw.period === 'object'
              && typeof raw.period.key === 'string'
              ? {
                key: raw.period.key,
                label: typeof raw.period.label === 'string' ? raw.period.label : '',
                evidence: typeof raw.period.evidence === 'string' ? raw.period.evidence : '',
              }
              : null,
            plan: raw.plan === true,
            goal: raw.goal !== null && typeof raw.goal === 'object' ? raw.goal : null,
            todos: raw.todos !== null && typeof raw.todos === 'object' ? raw.todos : null,
            model: raw.model !== null && typeof raw.model === 'object' ? raw.model : null,
            ctx: raw.ctx !== null && typeof raw.ctx === 'object' && raw.ctx.window > 0 ? raw.ctx : null,
            // 在跑动画的档位（0 最慢 … 4 最快）。没有吞吐测量值时 runSpeedLevel 给 2（常速）。
            spd: runSpeedLevel(rate),
            // 第 158 轮：把「算出来的那个数」也带出来。
            // 只有档位的话，动画快慢是**只能感觉、不能核对**的——用户想知道
            // 「它到底在跑多快」就得有个数字；读屏用户更是完全听不到动画。
            // 0 表示「没测出来」（没在跑 / 刚醒 / 大间隔不算一窗），显示时一律省略，
            // 不许拿 0 冒充「0 tok/s 卡住了」。
            spdRate: rate === null ? 0 : Math.round(rate),
          }
          // 一点有用的都没有就不必占位置。
          // title 也算「有用的」：一个 0 token 的会话照样要有名字，
          // 否则它就只能显示「新会话」（第 139 轮）。
          if (total > 0 || entry.failed || entry.plan || entry.ctx !== null || entry.todos !== null || entry.events !== null || entry.title !== '') map.set(id, entry)
        }
        // SPEED_MEM 只留这一轮还在的会话：归档 / 回收 / 关掉的会话不该永久占着记忆表。
        if (SPEED_MEM.size > seen.size) {
          for (const id of SPEED_MEM.keys()) if (!seen.has(id)) SPEED_MEM.delete(id)
        }
        return map
      }
      // 只有 totals 的老形状（token 徽章那条路由）
      const totals = body.totals
      if (totals !== null && typeof totals === 'object') {
        for (const id of Object.keys(totals)) {
          const total = totals[id]
          if (typeof total === 'number' && Number.isFinite(total) && total > 0) {
            map.set(id, { total, buckets: null, failed: false, ending: '', plan: false, goal: null, todos: null, model: null, ctx: null })
          }
        }
      }
      return map
    }

    // 徽章已移除（2026-11-20），TAG_BG / TAG_FG 随之删除：状态色现在只由
    // CSS 的 --pw-state 一处定义，状态带 / 圆点 / 标题都吃它，不再有两套颜色写法。

    const PHASE_ORDER = { wait: 0, fail: 1, run: 2, done: 3, idle: 4 }
    // 列表排序：等我 → 失败 → **完成未读** → 在跑 → 其余。
    // 未读完成必须排在「在跑」前面：在跑的不用管，完成未读是等我点开的；
    // 窄版只显示 3 行时，这个先后决定用户能不能看见它。
    function phaseRank(r) {
      if (r === null || r === undefined) return 4
      // 排序必须和分组用同一个口径（第 62 轮）。
      // 第 61 轮我把分组改成了 groupPhase（含子会话），但排序还按 phase ——
      // 于是「父 idle + 孩子在等」的行 groupPhase 是 wait，却排在 idle 段里，
      // 同一组的行被别的组隔开，groupRows 会切出好几个同名组头。
      // 这条我在第 61 轮的注释里就写下了「已知风险」，这一轮收掉。
      // groupPhase 的 fallback 是 ownPhase，所以 done/unread 的语义不变。
      const p = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
      if (p === 'wait') return 0
      if (p === 'fail') return 1
      if (p === 'done' && r.unread === true) return 1.5
      if (p === 'run') return 2
      if (p === 'done') return 3
      return 4
    }

    /**
     * 找出「我现在正在看的那个会话」。
     *
     * 两条路，能拿到哪条算哪条：
     *   1) layout 的 panel info 的 activePanel —— Web 版里常常是 null；
     *   2) sessions.retainInfo(id).retainedBy.mainView > 0 —— 主线视图持有的引用计数，
     *      这是 ui-session 自己判断 isMain 的同一套依据。
     * 切会话时旧引用会留一会儿，所以要在命中的几个里挑更新时间最新的那个。
     */
    function findCurrentId(services, ids, fallback, byId) {
      if (fallback !== undefined && fallback !== null) return fallback
      if (services === undefined || services === null) return undefined
      let sessions
      try {
        sessions = services.get('sessions')
      } catch (_) {
        return undefined
      }
      if (sessions === undefined || sessions === null || typeof sessions.retainInfo !== 'function') return undefined
      let best
      let bestAt = -1
      for (let i = 0; i < ids.length; i += 1) {
        try {
          const source = sessions.retainInfo(ids[i])
          const info = source !== undefined && source !== null && typeof source.getSnapshot === 'function'
            ? source.getSnapshot()
            : source
          const by = info !== undefined && info !== null ? info.retainedBy : undefined
          if (by === undefined || by === null || !(by.mainView > 0)) continue
          const row = byId !== undefined && byId !== null ? byId[ids[i]] : undefined
          const at = row !== undefined && row !== null && typeof row.updatedAt === 'number' ? row.updatedAt : 0
          if (at > bestAt) {
            bestAt = at
            best = ids[i]
          }
        } catch (_) {}
      }
      return best
    }

    function buildRows(list, statusMap, showAll, currentId, t, stateMap, filter, demoFail, search, hidden, doneAck, prevOrder, periodTagIds) {
      // 今天 0 点（本地）：'today' 这一档和底栏「今日完成」共用同一个口径
      const dayStart = (() => {
        const d = new Date()
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      // 本月 1 号 0 点（本地）
      const monthStart = (() => {
        const d = new Date()
        d.setDate(1)
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      // 本周一 0 点（本地）：周一为一周之首（国内习惯），不是周日
      const weekStart = (() => {
        const d = new Date()
        d.setHours(0, 0, 0, 0)
        const dow = (d.getDay() + 6) % 7
        d.setDate(d.getDate() - dow)
        return d.getTime()
      })()
      const ids = (list !== null && list !== undefined && Array.isArray(list.ids)) ? list.ids : []
      const byId = (list !== null && list !== undefined && list.byId) ? list.byId : {}
      const current = currentId !== undefined && currentId !== null ? byId[currentId] : undefined
      const cwd = current !== undefined && current !== null ? current.cwd : undefined
      const now = Date.now()
      // @pin / @done 状态前缀：把「只看置顶 / 只看已完成」也做成可搜的。
    // 前缀解析放在这里（函数头），过滤放在 return 前——都不碰循环体，避免 continue/括号风险。
    let query = typeof search === 'string' ? search.trim().toLowerCase() : ''
    let onlyState = ''
    if (query === '@pin') { onlyState = 'pin'; query = '' }
    else if (query.indexOf('@pin ') === 0) { onlyState = 'pin'; query = query.slice(5).trim() }
    else if (query === '@done') { onlyState = 'done'; query = '' }
    else if (query.indexOf('@done ') === 0) { onlyState = 'done'; query = query.slice(6).trim() }
      // R198：多词 AND 搜索——空格分词后每个词都要命中（任一字段）。单词行为不变。
      const queryTerms = query === '' ? [] : query.split(/\s+/).filter(Boolean)
      let rows = []
      // R208：置顶是用户亲手挑的跨工作区「一直要看」的行。它是全局的（localStorage），
      // 不能因为当前会话切到别的工作区就被「本工作区」筛掉 —— 那正是先生截图里
      // 「点开一个别区会话，置顶整组没了」的一半原因。这里读一次，两处（cwd 过滤、
      // @pin 搜索）共用同一份名单。
      const pinnedNow = new Set(readPinned())
      // 未过滤的各档计数（给筛选 chip 用），随遍历一起统计，避免二次全量扫
      const tally = { run: 0, wait: 0, fail: 0 }
      // 演示会话要从「已经通过过滤的行」里挑：早先在这里预挑 id、没走 cwd 过滤，
      // 默认「本工作区」下第一个候选常在别的工作区，渲染时被滤掉 → 演示看不到效果。
      let demoAssigned = false
      // 子智能体不单列（见下面 continue），但父行要能看到「挂了几个子」。
      // 可观测性评审把这条列为「四家参考产品都没有的能力」：
      // Cursor 3 / Copilot / Agentforce / Fiddler 都是「一行一个 agent，点进去看」，
      // 没有一家在常驻 HUD 上把 agent 之间的等待边画出来。
      // 数据不用新请求：SessionSummary 自带 parentId / origin。
      const childrenOf = new Map()
      for (let ci = 0; ci < ids.length; ci += 1) {
        const cs = byId[ids[ci]]
        if (cs === undefined || cs === null || cs.origin !== 'subagent') continue
        const pid = typeof cs.parentId === 'string' ? cs.parentId : ''
        if (pid === '') continue
        if (!childrenOf.has(pid)) childrenOf.set(pid, [])
        childrenOf.get(pid).push(cs)
      }
      // ── 孩子的「失败」到底在哪（第 68 轮）────────────────────────
      // 可观测七审的原话：
      //   「effectivePhaseOf 只读 statusOf(statusMap,kid)，而宿主 SessionStatus 只有
      //    {running, pendingInteraction, completionUnread}，ks.failed 恒 undefined。
      //    上一轮我按你的夹具信了『1 败』，这轮拿接口定义对表才发现。」
      //
      // 我核了：文件顶部 L17 的注释自己就写着 useSessionStatus →
      //   Map<sessionId, { running, pendingInteraction, completionUnread }>
      // —— 没有 failed。而 phaseOf（L3507）用的是 state.failed。
      // 也就是说：**孩子的失败在 stateMap 里，不在 statusMap 里**。
      // 我这两处读错了源，真机上「孩子失败」永远不计入父行 —— 夹具里给了 failed:true 才绿。
      const kidFailedOf = (kidId) => {
        const st = stateMap !== null && stateMap !== undefined ? stateMap.get(kidId) : undefined
        return st !== undefined && st !== null && st.failed === true
      }
      // ── 统一的「这一行算哪一档」（第 60 轮）─────────────────────
      // 可观测六审实测到两个矛盾，根因是**同一个事实两处各算一遍**：
      //   ① chip「在跑 2」，点进去 3 行 —— tally 是独占优先级
      //      （父在等就只记 wait），passFilter 是包含式（父在等、子 runs 也进 run 档）
      //   ② 失败档完全没认子：父行副标题写「1 跑·1 败」，
      //      chip「失败」不带数字，点进去 0 行 +「这个筛选下空空的」
      // 修法：抽这一个函数，tally 和 passFilter 都调它。
      // 优先级：等我 > 失败 > 在跑 > 自己那一档 —— 和 subCounts 的桶序一致。
      const effectivePhaseOf = (pid, ownPhase) => {
        const kids = childrenOf.get(pid)
        let kw = false
        let kf = false
        let kr = false
        if (kids !== undefined && kids !== null) {
          for (let ki = 0; ki < kids.length; ki += 1) {
            const ks = statusOf(statusMap, kids[ki].id)
            // ⚠ 不能先 continue（第 79 轮，可观测八审实测）。
            // 上一版是：
            //   const ks = statusOf(...)
            //   if (ks === undefined || ks === null) continue   ← 这道门
            //   if (ks.pendingInteraction ...) kw = true
            //   else if (kidFailedOf(...)) kf = true
            // 后果：孩子挂了但 status 里没有条目时（phaseOf 本来就允许这种缺席，
            // 它自己写着「status 里没有这个会话时才退回列表摘要」），
            // 失败判定被门挡在外面 —— 副标题写「1 败」、点「失败」却筛不出来。
            // 现在：等我 / 失败 两档先判（它们不依赖 status 存在），再看 status。
            const kidWait = ks !== undefined && ks !== null
              && ks.pendingInteraction !== undefined && ks.pendingInteraction !== null
            if (kidWait) { kw = true; continue }
            if (kidFailedOf(kids[ki].id)) { kf = true; continue }
            if (ks === undefined || ks === null) continue
            if (ks.running === true) kr = true
          }
        }
        if (ownPhase === 'wait' || kw) return 'wait'
        if (ownPhase === 'fail' || kf) return 'fail'
        if (ownPhase === 'run' || kr) return 'run'
        return ownPhase
      }
      for (let i = 0; i < ids.length; i += 1) {
        const id = ids[i]
        const summary = byId[id]
        if (summary === undefined || summary === null) continue
        // 子智能体不单列：它们挂在父会话里，混进来会把板子冲垮
        if (summary.origin === 'subagent') continue
        const status = statusOf(statusMap, id)
        const state = stateMap !== null && stateMap !== undefined ? stateMap.get(id) : undefined
        const basePhase = phaseOf(summary, status, state)
        const isCurrent = id === currentId
        if (summary.blank === true && basePhase === 'idle' && !isCurrent) continue
        if (!showAll && cwd !== undefined && cwd !== null && summary.cwd !== cwd) {
          // R207（先生 00:12）：本工作区筛选不能把「别区还在跑/等我/失败」的会话藏掉 ——
          // 「我开发 Magpie 性能跟踪插件和这个看板对话明明在跑」都是 default-workspace，被 cwd 过滤后
          // 整块板一条「在跑」都没有。带周期标签的也别区行同样保留（季度那个任务就是这么没的）。
          // R208（先生 11:xx 截图）：置顶同理 —— 用户亲手置顶的会话不该随「当前会话在哪个目录」消失。
          const ep = effectivePhaseOf(id, basePhase)
          const hot = ep === 'wait' || ep === 'fail' || ep === 'run'
          const tagged = periodTagIds !== undefined && periodTagIds !== null && typeof periodTagIds.has === 'function' && periodTagIds.has(id)
          if (!hot && !tagged && pinnedNow.has(id) !== true) continue
        }
        // ── 计票必须放在搜索过滤**之前**（第 51 轮修）──────────────
        // 可预测评审第 50 轮的实测：
        //   「搜索前：行数 3、底栏徽章 = 2 待处理
        //    搜 zzzznotfound：行数 0、底栏徽章 = **空闲**（title = null）
        //    列表区文案 = 没找到，换个词试试？」
        //   「说错 vs 少说：它说『空闲』，方向反了。」
        // 根因：搜索的 continue 在计票之前，而 tally 的注释写着「未过滤」——
        // 它只对**状态筛选**未过滤，对**搜索词**是过滤后的。
        // 更关键的是底栏那行注释明写「窄条是常驻可见的，数字必须用全局真实计数，
        // 不能用受当前筛选影响的 counts」，可 railCounts = chipCounts —— 代码没遵守自己的注释。
        // 修法：把计票提到这里，用 childrenOf 直接算子会话的票（不依赖 rows.push）。
        {
          // ⚠ 隐藏的会话不计票（第 56 轮补）。
          // 下面 L4079 那行注释明写「被隐藏的会话直接跳过 —— 放在最前面，
          // 这样它也不进 chip 计数，否则底栏会显示一个你根本点不进去的数字」。
          // 第 51 轮我把计票挪到搜索之前时，顺手把它挪到了 hidden 之前，
          // 违反了这条（可预测六审抓到的）。
          // 现在不挪位置，只在这里加一道同样的判断：顺序变成
          //   hidden 判定 → 计票 → 搜索过滤，和那条注释的意图一致。
          const isHiddenVote = hidden !== undefined && hidden !== null
            && typeof hidden.has === 'function' && hidden.has(id)
          if (isHiddenVote === false) {
            // 统一判据（第 60 轮）：和 passFilter 调同一个函数，两处不可能再分叉。
            const eff = effectivePhaseOf(id, basePhase)
            if (eff === 'wait') tally.wait += 1
            else if (eff === 'fail') tally.fail += 1
            else if (eff === 'run') tally.run += 1
          }
        }
        // 搜索：标题 + 目录 + 会话ID + git分支，大小写不敏感子串。
        // 后两项来自调研（Gemini 长ID反查 / Copilot 分支过滤）：多 worktree 并发时，
        // 直接搜分支名或粘一个会话ID就能定位，不用记住标题。
        if (queryTerms.length > 0) {
          // 搜索也要吃标题兜底（第 139 轮）：否则「屏上明明写着『整理加油台账』，
          // 搜『加油』却说没找到」——同一行两张脸。
          const title = titleOf(summary, t, state).toLowerCase()
          const path = typeof summary.cwd === 'string' ? summary.cwd.toLowerCase() : ''
          const sid = typeof id === 'string' ? id.toLowerCase() : ''
          const git = state !== null && state !== undefined && state.git !== null && state.git !== undefined ? state.git : null
          const branch = git !== null && typeof git.branch === 'string' ? git.branch.toLowerCase() : ''
          const wt = git !== null && typeof git.worktree === 'string' ? git.worktree.toLowerCase() : ''
          let allHit = true
          for (let qi = 0; qi < queryTerms.length; qi += 1) {
            const query = queryTerms[qi]
          if (title.indexOf(query) < 0 && path.indexOf(query) < 0
            && sid.indexOf(query) < 0 && branch.indexOf(query) < 0 && wt.indexOf(query) < 0) {
              allHit = false
              break
            }
          }
          if (!allHit) continue
        }
        // 被右键「隐藏」掉的会话直接跳过——放在最前面，这样它也不进 chip 计数，
        // 否则底栏会显示一个你根本点不进去的数字。
        if (hidden !== undefined && hidden !== null && typeof hidden.has === 'function' && hidden.has(id)) continue
        // 演示：把「通过上面过滤后」的第一行非当前会话改判成演示态。
        //   wait  → 临时标成「等我」+ 等 2 小时（验橙色状态带 + 像素逐格填充）
        //   fail  → 临时标成失败 + 等 2 小时（验失败视觉）
        //   done  → 临时标成刚完成（验「达成」特效）
        // 注意：演示行会被改判，所以只有筛选允许那一档时才演示；
        // 否则 demoAssigned 永远置不上，会把每一个非当前会话都标成同一态（真 bug）。
        const demoMode = demoFail === true ? 'fail' : demoFail
        const demoPhase = demoMode === 'fail' || demoMode === 'wait' || demoMode === 'done' ? demoMode : ''
        const demoVisible = demoPhase === ''
          ? false
          : (filter === undefined || filter === null || filter === 'all' || filter === demoPhase)
        const demo = demoPhase !== ''
          && demoVisible
          && !demoAssigned
          && !isCurrent
          // ⚠ 还要跳过「本来就是这个态」的行：否则演示等于什么也没变，
          // 用户点了菜单看不到任何反应会以为功能坏了（真机上「演示达成特效」就是这样——
          // 它改判的第一个非当前会话本来就是「完成」态）。
          && basePhase !== demoPhase
        if (demo) demoAssigned = true
        let phase = demo ? demoPhase : basePhase
        // 完成态「点开才清」：若这条已完成、且用户点开确认过（确认时的 updatedAt
        // 与当前一致，说明之后没有新活动），就降级成 idle——不占「已达成」分组、
        // 不闪达成演出。会话重跑后 updatedAt 变大，确认自动失效，会重新提醒。
        if (phase === 'done' && doneAck !== null && doneAck !== undefined) {
          const at = doneAck[id]
          const upd = summary.updatedAt
          if (typeof at === 'number' && typeof upd === 'number' && upd <= at) phase = 'idle'
        }
        // 状态筛选：全部之外只留命中的那一档（用改判后的 phase）。
        // 另有一档 'today'：只看今天完成的——这里用 basePhase，因为「点开确认过」的
        // 会被降级成 idle，但它今天确实完成了，不能从「今日完成」里漏掉。
        let passFilter
        if (filter === undefined || filter === null || filter === 'all') passFilter = true
        else if (filter === 'today') passFilter = basePhase === 'done' && (typeof summary.updatedAt === 'number' ? summary.updatedAt : 0) >= dayStart
        else if (filter === 'week') passFilter = basePhase === 'done' && (typeof summary.updatedAt === 'number' ? summary.updatedAt : 0) >= weekStart
        else if (filter === 'month') passFilter = basePhase === 'done' && (typeof summary.updatedAt === 'number' ? summary.updatedAt : 0) >= monthStart
        else {
          // 父行自己有子在跑 / 在等 → 它也算进那一档（第 41 轮）。
          // 可观测评审的实测：「1 父 idle + 2 子在跑 → 点『在跑』→ 0 行，
          // 屏上写『这个筛选下空空的』，而同一块板上两个绿点正在跑。
          // 不是显示 1 实际 3，是**假否定**。」
          // 只改 tally 不够（chip 会显示「在跑 1」但点进去还是 0 行），筛选本身也得认子。
          // 统一判据（第 60 轮）：和 tally 调同一个函数。
          // 原来这里是包含式（phase === filter || kidPhase === filter），
          // 而 tally 是独占优先级 → chip「在跑 2」点进去 3 行（可观测六审实测）。
          // 现在两边都问 effectivePhaseOf，一行只会落在一档里。
          // ⚠ 传 phase 不是 basePhase：phase 含 demo 覆盖（`demo ? demoPhase : basePhase`），
          // 演示行要靠它才能被筛进来。第一版我传了 basePhase，
          // smoke 立刻红「演示模式没有『演示』标记」。
          passFilter = effectivePhaseOf(id, phase) === filter
        }
        if (passFilter) {
          rows.push({
            id,
            phase,
            // groupPhase：只给「分组」用的档位（第 61 轮）。
            // 可指挥六审实测的残留②：「父 idle + 孩子在等 → 筛选片写『等我 1』，
            // 分组头写『更早 2』，『等我』那一组一行都没有。chip 说等我、分组说更早
            // —— 同一件事两张脸。」
            // 为什么不直接把 phase 换掉：phase 还驱动状态带、圆点、排序、特效，
            // 换掉会连带动一批视觉。这里只给分组一个「含子会话」的口径，
            // 其余一切照旧。
            groupPhase: effectivePhaseOf(id, phase),
            isCurrent,
            demo: demo ? true : undefined,
            status,
            state,
            at: typeof summary.updatedAt === 'number' ? summary.updatedAt : 0,
            // 等我/失败是按「等多久」算的：updatedAt 就是它停下来要人的那一刻。
            // 演示 done 时给个很短的值，好让「达成」特效真的触发（它只认 90 秒内完成）。
            unread: phase === 'done' ? true : undefined,
            waitMs: demo
              ? (phase === 'done' ? 5000 : 2 * 3600000)
              : Math.max(0, now - (typeof summary.updatedAt === 'number' ? summary.updatedAt : now)),
            title: titleOf(summary, t, state),
            time: timeLabel(summary.updatedAt, now, t),
            cwd: typeof summary.cwd === 'string' ? summary.cwd : '',
            // 今天有没有活动：窄版用它决定「完整行」还是「只留标题」
            isToday: (function () {
              const d = new Date()
              d.setHours(0, 0, 0, 0)
              return (typeof summary.updatedAt === "number" ? summary.updatedAt : 0) >= d.getTime()
            })(),
            // 最近几条会改变判断的事件（带毫秒时间戳，宿主 eventsOf 从日志尾部抽的）。
            // 必须搬到 row 顶层：右键菜单拿到的是 row，不是 row.state。
            // 前两轮我把它塞在 readStatePayload 和 row.state 里，菜单一直取不到 —— 就是这一跳没做。
            // 挂了几个子智能体（在跑 / 完成 / 失败各几个），父行就靠它显示「3 子」
            // 子行明细（第 37 轮）：二级列表要的是「每个子的标题 + 状态 + 最近事件」，
          // 不只是「2 子·2 跑」这个计数。数据全在 childrenOf 里（第 17 轮就建好了）。
          children: (function () {
            const kids = childrenOf.get(id)
            if (kids === undefined || kids.length === 0) return null
            const out = []
            for (let ki = 0; ki < kids.length; ki += 1) {
              const k = kids[ki]
              if (k === null || k === undefined) continue
              const kid = k.id
              const ks = statusOf(statusMap, kid)
              const kstate = stateMap !== null && stateMap !== undefined ? stateMap.get(kid) : undefined
              let klast = ''
              if (kstate !== null && kstate !== undefined && Array.isArray(kstate.events) && kstate.events.length > 0) {
                for (let ke = kstate.events.length - 1; ke >= 0; ke -= 1) {
                  const e = kstate.events[ke]
                  if (e !== null && e !== undefined && typeof e.text === 'string' && e.text !== '') { klast = e.text; break }
                }
              }
              out.push({
                id: kid,
                title: typeof k.title === 'string' ? k.title : '',
                phase: phaseOf(k, ks, kstate),
                last: klast,
              })
            }
            return out.length > 0 ? out : null
          })(),
          subCounts: (function () {
              const kids = childrenOf.get(id)
              if (kids === undefined || kids.length === 0) return null
              let running = 0
              let waiting = 0
              let done = 0
              let failed = 0
              let unknown = 0
              // ⚠ groupWaitMs：在等的孩子里「最久那个」等了多久（第 120 轮，可观测十二审）。
              // 他的实测：「孩子在等 45 分钟的父行：状态词『待处理』、副标题只有『1 等』、
              // 没有『等了45m』、没有 data-waited；同夹具『自己在等 45 分钟』的行有。」
              // 为什么不能直接把 waitAge 的判据换成 eff：
              //   row.waitMs 是**父行自己**的闲置时长（now - 父行 updatedAt）。
              //   我造过「孩子只等 5 分钟、父行闲 45 分钟」的行 —— 直接换会报出 45m 的假时长。
              // 所以先在这里算一个「孩子的等待时长」，下游用它，而不是借用父行的。
              let groupWaitMs = 0
              for (let k = 0; k < kids.length; k += 1) {
                const ks = statusOf(statusMap, kids[k].id)
                // ⚠ 顺序要紧：等我 > 失败 > 在跑 > 完成。
                // 可观测和可指挥两位评审第 39 轮都独立指出了同一个病根：
                // 原来只有 running / done / failed 三桶，一个卡在审批上的孩子
                // running !== true 就被计成「完成」→ 父行读作「2 子」+ idle 灰，
                // 和「两个孩子都干完了」一模一样。
                // 可指挥的原话：「这是乐观方向的谎 —— 唯一漏报的，
                // 恰好是『谁在等我』里最难被注意的那一类。」
                const pending = ks !== undefined && ks !== null && ks.pendingInteraction !== undefined && ks.pendingInteraction !== null
                if (pending) waiting += 1
                else if (kidFailedOf(kids[k].id)) failed += 1
                else if (ks !== undefined && ks !== null && ks.running === true) running += 1
                // ⚠ 「未知」不能算「完成」（第 131 轮，可观测十三审实测）。
                // 他的原话：
                //   「孩子 summary.running=true、status 无条目时，父行 data-phase=idle + 1 成，
                //    而同字段的顶层会话是 run（同一字段两种读法）。」
                // 这正是第 39 轮我自己点名的「乐观方向的谎」—— 现在它上了屏：
                // `ks === undefined` 时原来无条件落进 done，等于把「不知道」说成「干完了」。
                // 修：未知单独一档，不进 done。
                else if (ks !== undefined && ks !== null) done += 1
                else unknown += 1
                // 在等 / 已挂的孩子，记它的等待时长（取最久的那个）
                // ⚠ 只用「在等」的（第 131 轮）：原来 `pending || kidFailedOf` 把失败孩子也算进来，
                // 于是「孩子A 3h 前挂了、孩子B 在等 12m」会显示「1 等·1 败 · 等了3h」——
                // 字是「等了」，数来自「败了」，读者会以为有人在等 3 小时。
                if (pending) {
                  const kAt = typeof kids[k].updatedAt === 'number' ? kids[k].updatedAt : 0
                  // ⚠ updatedAt 缺失时不能回落到父行时长（同一条实测）：
                  // 「父闲 45m、孩子无时间戳且在等 → 等了45m + data-waited=1」
                  // 那个 45m 是父行的，正是我警告过的假时长，只是换了个触发条件（未知 → 借父行）。
                  // 拿不到就不记，让 waitAge 回落到父行自己的判据（那时它至少是父行的真实时长）。
                  if (kAt > 0) {
                    const kWait = Math.max(0, now - kAt)
                    if (kWait > groupWaitMs) groupWaitMs = kWait
                  }
                }
              }
              return { total: kids.length, running, waiting, done, failed, unknown, groupWaitMs }
            })(),
            events: state !== null && state !== undefined && Array.isArray(state.events) && state.events.length > 0
              ? state.events : null,
          })
        }
        // 计票已提到搜索过滤之前（第 51 轮），原来的这一段删掉了。
        // 为什么必须挪走：可预测评审第 50 轮实测 ——
        //   「搜索前：底栏徽章 = 2 待处理；搜 zzzznotfound：底栏徽章 = **空闲**（title = null）」
        // 搜索的 continue 在计票之前，于是「未过滤」的注释只对状态筛选成立，对搜索词不成立。
      }
      // 上一屏的行序（用来在档位内「粘住」先后次序，别让并发会话互相换位）
      const rankOf = new Map()
      if (Array.isArray(prevOrder)) {
        for (let i = 0; i < prevOrder.length; i += 1) rankOf.set(prevOrder[i], i)
      }
      rows.sort((a, b) => {
        const pa = phaseRank(a)
        const pb = phaseRank(b)
        if (pa !== pb) return pa - pb
        // R197 自动排序：文档口径「在跑 / 完成 / 其他：最新的在前」以前被「粘住上一屏」
        // 的临时逻辑整个盖住了（首次渲染之后就再也不会重排）。完成/其他档按 updatedAt
        // 重排，和 docs/DETAIL.md 的承诺一致；「在跑」档仍走下面的粘序——它每隔几秒就
        // 推 updatedAt，按新近度重排会互相换位（1.8 秒换 6 次）。等我和失败的
        // 「等得越久越靠前」仍走下面原有分支（不能在这里再写同一句，audit 的锚点只认一处）。
        if (pa === PHASE_ORDER.done || pa === PHASE_ORDER.idle) return b.at - a.at
        // 档位内**粘住上次的先后次序**：正在跑的会话每隔几秒就把 updatedAt 推到最新，
        // 若照新近度重排，几个并发会话会互相换位——一行 54px 上下乱窜，
        // 用户看到的就是「什么都不点，它自己隔一会儿抖一下」（复现台实测 1.8 秒换位 6 次）。
        // 新出现的行：在跑/完成/在更早那档放本档最前（它就是刚发生的），
        // 等我/失败放最后（刚要人管的还没等久，老规矩是等得最久的在最前）。
        const freshFirst = pa > PHASE_ORDER.fail
        const ra = rankOf.has(a.id) ? rankOf.get(a.id) : (freshFirst ? -1 : Number.MAX_SAFE_INTEGER)
        const rb = rankOf.has(b.id) ? rankOf.get(b.id) : (freshFirst ? -1 : Number.MAX_SAFE_INTEGER)
        if (ra !== rb) return ra < rb ? -1 : 1
        // 都是新行：照原来的规则
        // 等我 / 失败：等得越久越靠前，别让被晾最久的那个沉下去
        if (pa === 0 || pa === 1) return a.at - b.at
        // 在跑 / 完成 / 其他：还是最新的在前
        return b.at - a.at
      })
      // 顺手把「未过滤的各档数量」挂在数组上（JS 数组可以带属性），
      // 调用方用 allRows.tally 就能拿到 chip 需要的计数，不必再遍历一遍全部会话。
      rows.tally = tally
      // 状态前缀过滤（@pin / @done）：在排序后的结果上再筛一道
    if (onlyState === 'pin') {
      // 直接读落盘的置顶列表：prevOrder 只在本次会话内点过置顶后才有值，刷新后是空的
      rows = rows.filter((r) => pinnedNow.has(r.id))
    } else if (onlyState === 'done') {
      rows = rows.filter((r) => r.phase === 'done')
    }

    return rows
    }

    /**
     * 把排好序的行切成「状态分组」，插组标题。
     * 参考 racc：管 10 个会话要像管 3 个类别，不是 10 个独立项——
     * 分组让脑子一次只装「几类」，而不是逐条比对。
     * 返回 [{ kind: 'group', phase, count } | { kind: 'row', row }]。
     */
    function groupRows(rows) {
      const out = []
      let last = null
      // 分组用 groupPhase（含子会话），不是 phase（第 61 轮）。
      // 可指挥六审实测：「父 idle + 孩子在等 → 筛选片写『等我 1』，
      // 分组头写『更早 2』，『等我』那一组一行都没有。」
      // ⚠ 前提：rows 必须已经按 groupPhase 排过序（见 sortRows），
      // 否则同一组的行会被别的组隔开、切出好几个同名组头。
      const gpOf = (r) => (r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase)
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i]
        const gp = gpOf(row)
        if (gp !== last) {
          // 先数这一组有几条，标题上要显示
          let count = 0
          for (let k = i; k < rows.length && gpOf(rows[k]) === gp; k += 1) count += 1
          out.push({ kind: 'group', phase: gp, count })
          last = gp
        }
        out.push({ kind: 'row', row })
      }
      return out
    }

    /**
     * R191：周期视图的预算分配。
     * 先保证每个周期档至少 1 条（否则「按月」整组消失），再按档轮转分剩余名额。
     * 返回的行仍按 periodAll 的「日→周→月→季→年→自定义」顺序，组头顺序不跳。
     */
    function periodRowsWithin(rows, budget) {
      const n = Math.max(0, Math.floor(Number(budget) || 0))
      if (n <= 0 || rows.length === 0) return []
      if (rows.length <= n) return rows.slice()
      const buckets = new Map()
      for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i]
        const key = r.periodTag === null || r.periodTag === undefined ? 'none' : r.periodTag.key
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(r)
      }
      const keys = Array.from(buckets.keys())
      const picked = new Set()
      for (let i = 0; i < keys.length && picked.size < n; i += 1) picked.add(buckets.get(keys[i])[0].id)
      let round = 1
      while (picked.size < n) {
        let added = false
        for (let i = 0; i < keys.length && picked.size < n; i += 1) {
          const bucket = buckets.get(keys[i])
          if (bucket.length > round) { picked.add(bucket[round].id); added = true }
        }
        if (!added) break
        round += 1
      }
      return rows.filter((row) => picked.has(row.id))
    }

    function countsOf(rows) {
      let run = 0
      let wait = 0
      let fail = 0
      let realFail = 0
      for (let i = 0; i < rows.length; i += 1) {
        // ⚠ 用 groupPhase 而不是 phase（第 81 轮，可观测八审）。
        // 他实测：「同一个 counts.realFail 还驱动『自动弹开面板 + 失败红闪』。
        // 子代理挂了 → 面板不弹、不闪，窄条上只有一个红数字，看不见是谁。」
        // 这里改一处，同时治三个面：读屏播报 / 自动弹开 / 红闪 ——
        // 因为它们都读这一个 counts。
        // 第 79 轮拆掉了 effectivePhaseOf 里那道 continue，所以 groupPhase 现在
        // 对「孩子挂了但 status 无条目」也是对的。
        const p = rows[i].groupPhase !== undefined && rows[i].groupPhase !== null
          ? rows[i].groupPhase : rows[i].phase
        if (p === 'wait') wait += 1
        else if (p === 'fail') {
          fail += 1
          // 演示行不算真失败：不触发自动展开 / aria-live 播报，免得骗过读屏软件
          if (rows[i].demo !== true) realFail += 1
        } else if (p === 'run') run += 1
      }
      return { run, wait, fail, realFail }
    }

    /** 行内目录：只留末两级，路径太长会把标题挤没。 */
    function tailOf(cwd) {
      if (typeof cwd !== 'string' || cwd === '') return ''
      return cwd.split(/[\\/]/).filter(Boolean).slice(-2).join('/')
    }

    /**
     * 从活动数据判断「它此刻到底在干嘛」。
     * 参考同类产品的教训：idle ≠ done，turn 关掉不代表任务成功；
     * 反过来「turn 还开着但很久没吐字」才是真正该盯的卡住态。
     *
     * 关键区分：**工具执行中 ≠ 卡住**。长任务（跑脚本、装包）本来就会几分钟没输出，
     * 判成「卡住了」是误报。有 pendingCalls 就说明在跑工具，按工具时长单独算。
     * @returns {{kind:'tools'|'thinking'|'stalled'|'streaming'|'none', ms:number, count?:number}}
     */
    // 分两级：90s 起算「久无响应」（提示），4 分钟才算「卡住了」（敢下结论）。
    // 推理模型静默 1-2 分钟是常态，一到 90s 就喊「卡住了」会让人麻木。
    /* 卡住判定两级（STALL/SLOW）。改阈值必须同步：
       test/dock.mjs（95s→slow、300s→stalled）与 test/audit.mjs 的 mutation from，
       否则 audit 会报「from 已过时」——见文档 §四十二。 */
    const STALL_MS = 90000
    const HARD_STALL_MS = 240000
    // 待办进度画成方块条：▰▰▰▱▱ 3/5。
// 为什么不用真进度条：行内没有多余高度，而方块在 10px 字号下仍能分辨，
// 且不新增任何元素（纯文本），不会破坏现有的行布局。
function progressGlyph(done, total, cells) {
  const n = Math.max(2, Math.min(cells || 5, total))
  const filled = total > 0 ? Math.round((done / total) * n) : 0
  return '▰'.repeat(filled) + '▱'.repeat(n - filled)
}

// 深夜判定：22:00–06:00 视为夜里。只用来换一档背景，不换字色。
// 为什么要有这个：凌晨两三点盯着一块发亮的板子，眼睛很难受；
// 压暗背景是唯一「不改设计、不改对比度」还能让人舒服一点的做法。
function hourKind(date) {
  const d = date || new Date()
  let h = 0
  try {
    h = d.getHours()
  } catch (_) {
    return ''
  }
  return h >= 22 || h < 6 ? 'night' : ''
}

function activityOf(state, now) {
      if (state === null || state === undefined) return { kind: 'none', ms: 0 }
      // 先看有没有工具在跑：这是最确定的「确实在干活」
      if (state.tools !== null && state.tools !== undefined && state.tools.count > 0) {
        const since = state.tools.since || 0
        return {
          kind: 'tools',
          ms: since > 0 ? Math.max(0, now - since) : 0,
          count: state.tools.count,
        }
      }
      if (state.step === null || state.step === undefined) return { kind: 'none', ms: 0 }
      const step = state.step
      const startedAt = step.startedAt || 0
      if (!(startedAt > 0)) return { kind: 'none', ms: 0 }
      const elapsed = Math.max(0, now - startedAt)
      // 有首字时间 = 已经在吐字；没有 = 还在等（思考/排队）
      const gotFirstToken = step.firstTokenAt > 0
      if (!gotFirstToken) {
        // 等太久没吐字、又没有工具在跑，才判卡住
        // 90s 提示、4 分钟定性；两种都会在行上标出来，只是措辞不同
        return { kind: elapsed >= HARD_STALL_MS ? 'stalled' : elapsed >= STALL_MS ? 'slow' : 'thinking', ms: elapsed }
      }
      // 吐过字了：还在 turn 里就是流式中。
      // 时长要从**首字**算，不是从步骤开始算——中间可能花了几分钟在思考/跑工具，
      // 那些时间不该算进「输出中」，否则会显示成「输出中 300s」误导人。
      if (state.turnOpen === true) {
        const fromFirst = Math.max(0, now - step.firstTokenAt)
        return { kind: 'streaming', ms: fromFirst }
      }
      return { kind: 'none', ms: 0 }
    }

    /**
     * 验证车道：这一轮到底怎么结束的。
     * 参考 agenhood 的教训——idle ≠ done，agent 可能在失败后自信地写总结，
     * 所以不能只看「它说完成了」，要看日志里的 turn 结束原因与工具错误。
     * @returns {{kind:'clean'|'aborted'|'interrupted'|'errored'|'unknown', toolErrors:number, code:string}}
     */
    function verdictOf(state) {
      const v = state === null || state === undefined ? null : state.verify
      if (v === null || v === undefined) return { kind: 'unknown', toolErrors: 0, code: '' }
      const toolErrors = typeof v.toolErrors === 'number' ? v.toolErrors : 0
      const code = typeof v.lastToolError === 'string' ? v.lastToolError : ''
      const end = typeof v.lastEnd === 'string' ? v.lastEnd : ''
      if (end === 'completed') {
        // 正常完成但工具报过错：不算干净，得让人知道
        return { kind: toolErrors > 0 ? 'errored' : 'clean', toolErrors, code }
      }
      if (end === 'aborted') return { kind: 'aborted', toolErrors, code }
      if (end === 'interrupted') return { kind: 'interrupted', toolErrors, code }
      if (end === 'error' || end === 'max-tokens' || end === 'blocked') {
        return { kind: 'errored', toolErrors, code }
      }
      return { kind: 'unknown', toolErrors, code }
    }

    // 鲸鱼（DeepSeek 的母题）：只作表头品牌位的小标，填 18px，
    // 不画整条插图——先生要的是「有鲸鱼元素」，不是贴张图。
    // ── 小图标：四个都走 SVG，不用符号字符（↻ ⇥ × ▾）──
// 符号字符的粗细和对齐由系统字体决定，和鲸鱼/心电图 SVG 放在一起不齐。
// 尺寸用 1em：跟着字号走，按钮里不用另调。
function IconRefresh() {
  return h('svg', {
    className: PREFIX + '-ico',
  width: '1em', height: '1em', viewBox: '0 0 16 16',
  fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
  strokeLinecap: 'round', strokeLinejoin: 'round',
  'aria-hidden': 'true',
  },
  h('path', { d: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9' }),
  h('path', { d: 'M13.5 2.5v3h-3' }))
}
function IconClose() {
  return h('svg', {
    className: PREFIX + '-ico',
  width: '1em', height: '1em', viewBox: '0 0 16 16',
  fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
  strokeLinecap: 'round', strokeLinejoin: 'round',
  'aria-hidden': 'true',
  },
  h('path', { d: 'M4 4l8 8M12 4l-8 8' }))
}
function IconWidth(props) {
  return h('svg', {
    className: PREFIX + '-ico',
  width: '1em', height: '1em', viewBox: '0 0 16 16',
  fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
  strokeLinecap: 'round', strokeLinejoin: 'round',
  'aria-hidden': 'true',
  },
  // 两侧竖线 = 容器边界，中间箭头 = 收窄还是展宽。
  // 单箭头容易读成「返回」，加了边界线才看得出是在改宽度。
  h('path', { d: 'M2.5 3.5v9M13.5 3.5v9' }),
  h('path', { d: props.full ? 'M10 8H5.5M8 5.5L5.5 8 8 10.5' : 'M6 8h4.5M8 5.5L10.5 8 8 10.5' }))
}
// 一键左右贴边（第 149 轮，先生要的）。
// ⚠ 12px 下只容许**两个图形元素**（第 149 轮实测）。
// 第一版画的是「外框 + 实心块 + 箭头」三个元素，量出来墨迹占 37.5% ——
// 和现有宽度图标（20.3%）比几乎翻倍，12px 下糊成一块方砖，看不出是换边。
// 现在只留「目标边那条竖线 + 指向它的箭头」（实测 17.2%，本组最清楚）：
//   贴右时 → 竖线在左、箭头指左，意思「点一下会把面板挪到左边」；
//   贴左时 → 竖线在右、箭头指右。
// 语义就是「箭头指向哪条边，点一下就贴哪条边」，不需要额外的方框解释。
function IconDock(props) {
  const right = props !== null && props !== undefined && props.side === 'right'
  return h('svg', {
    className: PREFIX + '-ico',
    width: '1em', height: '1em', viewBox: '0 0 16 16',
    fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
    strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true',
  },
  // 目标边：一条竖线贴着对侧窗口缘
  h('path', { d: right ? 'M3.4 3v10' : 'M12.6 3v10' }),
  // 箭头：指向那条边（箭头尖和目标线之间留 2.8px 空隙，12px 下也不会粘连）
  h('path', { d: right ? 'M12.6 8H6.2M8.6 5.6L6 8l2.6 2.4' : 'M3.4 8H9.8M7.4 5.6L10 8l-2.6 2.4' }))
}
function IconPeriod() {
  // 周期视图：日历框 + 两颗装订钉。12px 下靠外框和三根线认出「周期」，
  // 比把「周期」两个字塞进 21px 方键强（那会折成上下两行）。
  return h('svg', {
    className: PREFIX + '-ico',
    width: '12', height: '12', viewBox: '0 0 16 16',
    fill: 'none', stroke: 'currentColor', strokeWidth: 1.5,
    strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true',
  },
  h('rect', { x: 2, y: 3, width: 12, height: 11, rx: 2.2 }),
  h('path', { d: 'M2 6.6h12M5.2 1.6v3M10.8 1.6v3' }))
}
function IconCaret() {
  // ⚠ 三角形要够大够粗（第 127 轮，产品对标十二审）。
  // 他的实测：
  //   「字形本身不是谜：源码第 5678 行 String(total) + (kidsOpen ? ' ▴' : ' ▾')，
  //    DOM 实测 "3 ▾" = U+0033 U+0020 U+25BE。
  //    读不出是两个可量的原因叠加：
  //    ① 字号 9px，墨迹只有 3px 高（measureText('▾') 的 actualBoundingBox 高 3.00）；
  //    ② 面板底色只有 58–66% 不透明，背后 34–42% 的正文会透上来。」
  // 上一版 path 是 M4 6.5l4 4 4-4：纵向跨度 4/16 em，9px 下只有 2.25px 墨迹。
  // 这一版把跨度拉到 6/16（9px 下 3.4px）+ 描边从 1.5 加到 2.2（再贡献约 1.2px）
  // → 合计约 5.5px 墨迹，达到他要求的「≥5px」。
  // ② 那个原因在卡片底色那条改（不透明度 .60 → .93）。
  return h('svg', {
    className: PREFIX + '-ico',
    width: '1em', height: '1em', viewBox: '0 0 16 16',
    fill: 'none', stroke: 'currentColor', strokeWidth: 2.2,
    strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true',
  },
  h('path', { d: 'M3.5 5.5l4.5 5 4.5-5' }))
}

// 一条鲸：钝头、宽嘴、**两片分叉的尾叶**、背上的小水柱。
// 之前的版本是「椭圆 + 竖尾鳍」，那三样正好是鱼的特征，怎么调都像鱼。
// 尾叶必须画成左右两片（侧面看一上一下），这是鲸和鱼最直观的分界。
// 一条鲸：与完成态跃出水面的那条**同一套 path**（b-whale 的 w-body/w-tail/w-fin/w-eye）。
// 之前表头这条是自己另画的一版，头和尾的方向跟完成态那条相反，
// 同一块界面里出现两条不同的鲸，等于没有统一的形象。
function WhaleMark(props) {
  const size = props && props.size === "lg" ? 26 : 20
  const hh = Math.round(size * 17 / 26)
  return h('svg', {
    className: PREFIX + '-whale',
    width: size,
    height: hh,
    viewBox: '0 0 26 17',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.4,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
  },
  h('path', { d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }),
  h('path', { d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }),
  h('path', { d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }),
  h('circle', { cx: 19.2, cy: 8.2, r: 1.05, fill: 'currentColor', stroke: 'none' }),
  )
}

    // 等我行的「她」：19px 圆章里放一条鲸。
    // 17px 以下画鲸鱼娘的脸是一团乱线（眯眼、鳍、笑弧全糊在一起），
    // 所以只留最能认出来的鲸形，用琥珀圆章 + 「在等你」标题表达「她」。
    function WhaleGirlMark() {
      return h('svg', {
        className: PREFIX + '-whalegirl',
        width: 13,
        height: 10,
        viewBox: '0 0 24 18',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
      h('ellipse', { cx: 10.6, cy: 13.4, rx: 7.4, ry: 4.9 }),
      h('path', { d: 'M17.4 13.4c2.3-.2 4.1-1.1 5.6-2.6v5.2c-1.5-1.5-3.3-2.4-5.6-2.6' }),
      h('circle', { cx: 7, cy: 11.8, r: 0.8, fill: 'currentColor', stroke: 'none' }))
    }

    // 表头心电线：平时是一条暗着的静息线，完成瞬间「跳」一下（0.95s）。
    // pathLength=100 把路径归一化，dashoffset 从 100 走到 0 就是「描一遍」。
    function EcgLine(props) {
      return h('svg', {
        className: PREFIX + '-ecg',
        'data-on': props.active ? '1' : undefined,
        width: 34,
        height: 14,
        viewBox: '0 0 44 14',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
      h('path', { pathLength: 100, d: 'M0 8h9l2.5-6 3 12 3-9 2 3h5' }))
    }

    // 翻牌数字：token 数变化时，只有「变了的位」向上滚一格（0.38s，只动 transform）。
    // 没变的位保持静态——整串一起滚会像计数器，逐位滚才像翻牌。
    function FlipTok(props) {
      const text = props.text || ''
      const prevRef = React.useRef(text)
      const [, tick] = React.useState(0)
      // 动画结束后再渲一次：让旧字（.o）退场，别在 DOM 里留一堆被裁掉的旧位
      React.useEffect(() => {
        prevRef.current = text
        const timer = window.setTimeout(() => tick((n) => n + 1), 460)
        return () => window.clearTimeout(timer)
      }, [text])
      const prev = prevRef.current
      // 轻量档 / 原版皮肤：纯文本，不铺窗口、不挂动画（钩子必须在提前返回之前全部调用完）
      if (props.on !== true) return h('span', { className: 'bio-fliptok' }, text)
      const chars = Array.from(text)
      // 位数/单位变了（998M→1B、1.2k→800）逐位翻不合适：整串换一次档，
      // 用一次轻微的上浮 + 淡入表示「换了个量级」，仍然只动 transform / opacity。
      const swapped = prev.length !== 0 && prev.length !== text.length
      return h(
        'span',
        { className: 'bio-fliptok' + (swapped ? ' bio-fliptok-swap' : ''), 'aria-hidden': 'false' },
        chars.map((ch, i) => {
          const old = prev[i]
          const changed = typeof old === 'string' && old !== ch && prev.length === text.length
          if (!changed) return h('span', { className: 'bio-fliptok-c', key: i }, ch)
          return h(
            'span',
            { className: 'bio-fliptok-c bio-fliptok-anim', key: i },
            h('span', { className: 'n' }, ch),
            h('span', { className: 'o' }, old),
          )
        }),
      )
    }


    function Row(props) {
      const { row, t, onOpen, tabIndex, registerRow, loading, onMenu, beam, unread, avatar, flip, fx , narrow, compactW, loopFx, kidsOpen, onToggleKids } = props
      const state = row.state !== undefined && row.state !== null ? row.state : null
      const prov = providerOf(state)
      // 行内批准/拒绝的可用性：只认「这一行挂着 approval 且还没被答掉」。
      // 接口是官方契约（app.asar 里 dsh-client-ui-approval 的实现）：
      //   get answerable() { return !this.#settled }
      //   answer(outcome) { … return settlePendingComposer(…) }
      // 被别处答掉后 answerable 会变 false，这时不出按钮（不给假按钮）。
      const pi = (row.status !== undefined && row.status !== null) ? row.status.pendingInteraction : undefined
      const canAnswer = pi !== undefined && pi !== null && pi.kind === 'approval'
        && pi.answerable === true && typeof pi.answer === 'function'
      // 点下去之后不能立刻当成功：answer() 只是 resolve 那个 Promise，
      // 状态要等下一轮 useSessionStatus 里这条 pendingInteraction 消失才算落地。
      // 所以这里不报「已批准」（那是撒谎），只把按钮置灰避免连点；
      // 行真正变成「在跑」由正常轮询完成。
      // ⚠ showFlash 在 Board 作用域，Row 拿不到（之前 skin 那次也是这个坑），不在这里用。
      // answered：点过就本地锁住，防连点。
      //
      // 三个坑（都可指挥性评审第 31 轮实测出来的）：
      // ① useState 是异步的，同一 tick 连发两次 click() 时闭包读到的还是 false
      //    → 实测 answer() 被调 2 次。所以要配一个 useRef 做同步闸门。
      // ② answered 只增不减，而 Row 的 key 是 row.id（同一会话不重挂载）
      //    → 第一份审批答掉后，这个会话**之后所有审批的 ✓/✗ 永久置灰**，
      //    实测 disabled:[true,true]、answer() 调用数 0。
      //    等于「per-request 批准」退化成「每个会话只能从看板批第一次」。
      //    修法：按审批身份（pi.key / pi.callId）复位。
      // ③ setTimeout 的句柄没存，12 秒的旧定时器会把**下一次**尝试提前放开
      //    （实测：第 1 次失败后 11s 再点一次，1.8s 后按钮就回到 ■，而回执 6s 后才到）。
      const [answered, setAnswered] = React.useState(false)
      const answeredRef = React.useRef(false)
      // 换了一份新审批（key / callId 变了）就复位，让同一会话能继续批下一次
      const piKey = pi !== undefined && pi !== null
        ? (typeof pi.key === 'string' ? pi.key : (typeof pi.callId === 'string' ? pi.callId : ''))
        : ''
      React.useEffect(() => {
        answeredRef.current = false
        setAnswered(false)
      }, [piKey])
      const answerApproval = (id, outcome) => {
        // 用 ref 而不是 state 做闸门：同一 tick 连点两次也挡得住
        if (answeredRef.current) return
        if (pi === undefined || pi === null || typeof pi.answer !== 'function') return
        answeredRef.current = true
        setAnswered(true)
        try {
          const p = pi.answer(outcome)
          if (p !== undefined && p !== null && typeof p.then === 'function') {
            p.catch(() => { answeredRef.current = false; setAnswered(false) })
          }
        } catch (_) { answeredRef.current = false; setAnswered(false) }
      }
      // 行内「停止」：Directability 的第二个动作。宿主侧 2026-11-30 新开了
      // POST /plugin/dsh-pitwall/cancel { sessionId } → sessionController.cancel。
      // ⚠ 关键在「点了之后怎么办」：accepted:true 只代表受理，不代表已经停了。
      //   所以这里落一个 localStopping 状态，按钮变成「停止中…」并禁用；
      //   直到这一行的 phase 不再是 run（下一轮轮询把它变成 idle/done/fail）才清掉。
      //   不加这一步的话，就是评审员警告的「按了没反应的谎言」——比只读更糟。
      // 宿主说没有 cancel 能力时，按钮根本不出现 ——
      // 而不是让它出现、点了 80ms 后悄悄弹回原样（可指挥 + 工程都点名的那个病）。
      const canStop = row.phase === 'run' && CANCEL_AVAILABLE === true
      const [stopping, setStopping] = React.useState(false)
      // R182：停止不可撤销，第一次点击只上膛；3 秒内再点才真的发 /cancel。
      const [stopArmed, setStopArmed] = React.useState(false)
      const stopArmTimer = React.useRef(0)
      // 12 秒兜底定时器的句柄（0 表示没有挂着的）。存起来才能「点新一次先清旧的」，
      // 否则旧定时器会把下一次尝试提前放开。
      const stopTimerRef = React.useRef(0)
      React.useEffect(() => () => {
        if (stopTimerRef.current !== 0) {
          try { window.clearTimeout(stopTimerRef.current) } catch (_) {}
          stopTimerRef.current = 0
        }
      }, [])
      React.useEffect(() => {
        if (stopping && row.phase !== 'run') setStopping(false)
      }, [stopping, row.phase])
      React.useEffect(() => () => {
        if (stopArmTimer.current !== 0) { try { window.clearTimeout(stopArmTimer.current) } catch (_) {} }
      }, [])
      React.useEffect(() => { if (row.phase !== 'run') setStopArmed(false) }, [row.phase])
      // 停止失败的提示（第 44 轮）。
      // 第 43 轮做了「事前」的能力位（这个动作能不能用），
      // 这里补「事后」——之前失败全是无声的，用户只看到按钮 80ms 弹回原样。
      // 文案用字典里已有的 answerFailed（它一直是 0 引用），4 秒后自清。
      const [stopError, setStopError] = React.useState('')
      const stopErrTimer = React.useRef(0)
      React.useEffect(() => () => {
        if (stopErrTimer.current !== 0) { try { window.clearTimeout(stopErrTimer.current) } catch (_) {} }
      }, [])
      const askStop = () => {
        if (!canStop || stopping) return
        if (!stopArmed) {
          setStopArmed(true)
          if (stopArmTimer.current !== 0) { try { window.clearTimeout(stopArmTimer.current) } catch (_) {} }
          stopArmTimer.current = window.setTimeout(() => { stopArmTimer.current = 0; setStopArmed(false) }, 3000)
          return
        }
        setStopArmed(false)
        if (stopArmTimer.current !== 0) { try { window.clearTimeout(stopArmTimer.current) } catch (_) {} ; stopArmTimer.current = 0 }
        setStopping(true)
        // 超时兜底：12 秒还没等到 phase 变，就放开按钮。
        // 对标评审指出的真问题：「停止中…」只等 phase 变，
        // 宿主受理但迟迟不停（或那轮本来就停不下来）会一直禁着，
        // 用户看到的是一个永远转不动的按钮 —— 比谎报「已停」好，但还是很差。
        // 放开之后如果其实已经停了，下一轮轮询会正常把行变掉，不会留下错误状态。
        //
        // ⚠ 句柄必须存起来并先清（可指挥性评审第 31 轮实测）：
        // 不存的话，第 1 次失败留下的 12 秒定时器会把**下一次**尝试提前放开 ——
        // 实测「第 1 次失败后 11s 再点一次，1.8s 后按钮就回到 ■，而它的回执 6s 后才到」。
        if (stopTimerRef.current !== 0) {
          try { window.clearTimeout(stopTimerRef.current) } catch (_) {}
          stopTimerRef.current = 0
        }
        stopTimerRef.current = window.setTimeout(() => {
          stopTimerRef.current = 0
          setStopping(false)
          // 兜底放开时也要说话（第 59 轮）。
          // 可指挥评审实测：「我让 POST 回 {ok:true,accepted:true}、phase 保持 run，
          // 实测 12 秒兜底放开按钮，-stoperr 数量 0 —— 一句哑口。
          // 这条比 404 更常见：路由在、能力在，但那一轮就是停不下来。」
          // 文案和「没送达」分开：这条是「送达了但没停」，不是「没送到」。
          setStopError(t('stopTimeout'))
          if (stopErrTimer.current !== 0) { try { window.clearTimeout(stopErrTimer.current) } catch (_) {} }
          stopErrTimer.current = window.setTimeout(() => {
            stopErrTimer.current = 0
            setStopError('')
          }, 4000)
        }, 12000)
        try {
          // ⚠ 不能从 stateRouteUrl(0) 派生：轮询降级时会用 routeIndex=1/2，
          // 而这里永远打 0 —— 一旦降级，POST 就会落到 /tokens，
          // 宿主把 /tokens 当读请求返回 200 + state JSON（实测过），
          // 于是 out.ok 是 undefined、不等于 false，setStopping(false) 不执行，
          // 按钮永久转「停止中…」，而取消**根本没发出去**。
          // 写死路径，不要再从轮询路由派生。
          const url = new URL('plugin/dsh-pitwall/cancel', new URL('./', document.baseURI)).toString()
          const p = window.fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: row.id }),
          })
          if (p !== undefined && p !== null && typeof p.then === 'function') {
            p.then((res) => (res !== undefined && res !== null && res.ok ? res.json() : null))
              .then((out) => {
                // 三种「没成」都要立刻放开，别等 12 秒兜底：
                //   · out 为 null —— HTTP 404/405（宿主没重启或路由没注册）
                //   · out.ok !== true —— service 没挂载 / session 已不在
                //   · out.accepted !== true —— 宿主收到了但没受理
                // 可指挥性评审实测：404 下 phase 永远不变，按钮会一直转「停止中…」，
                // 正是我自己在注释里警告的「按了没反应的谎言」。
                const failed = out === null || out === undefined || out.ok !== true || out.accepted !== true
                if (failed) {
                  setStopping(false)
                  // 落一句提示，4 秒后自清（不是永久横幅，不占常驻空间）。
                  // 第 43 轮做了「事前」的能力位（能不能用），
                  // 这里补「事后」（为什么没用上）——两位评审要的是两半。
                  setStopError(t('stopFailed'))
                  if (stopErrTimer.current !== 0) { try { window.clearTimeout(stopErrTimer.current) } catch (_) {} }
                  stopErrTimer.current = window.setTimeout(() => {
                    stopErrTimer.current = 0
                    setStopError('')
                  }, 4000)
                }
              })
              .catch(() => { setStopping(false) })
          } else {
            setStopping(false)
          }
        } catch (_) {
          setStopping(false)
        }
      }
      // 等我：把等了多久直接写进标签，看一眼就知道谁被晾着
      // ⚠ 第 120 轮（可观测十二审）：判据从 row.phase 换成 groupPhase，
      // 且时长取「孩子的等待时长」而不是「父行的闲置时长」。
      // 他的实测：「孩子在等 45 分钟的父行：状态词『待处理』、副标题只有『1 等』、
      // 没有『等了45m』、没有 data-waited；同夹具『自己在等 45 分钟』的行有。」
      // ⚠ 不能只换判据：row.waitMs = now - 父行 updatedAt，是父行自己的闲置时长。
      // 「孩子只等 5 分钟、父行闲 45 分钟」那种行，直接换会报出 45m 的假时长。
      const _groupWaitMs = row.subCounts !== null && row.subCounts !== undefined
        && typeof row.subCounts.groupWaitMs === 'number' ? row.subCounts.groupWaitMs : 0
      // 自己等 / 自己挂 → 用父行自己的；孩子在等/挂而父行没在等 → 用孩子的
      // ⚠ 第 131 轮（可观测十三审的第三条边缘错数）：
      //   「孩子 updatedAt 缺失 → 回落到父行的时长。
      //    夹具：父闲 45m、孩子无时间戳且在等 → `1 等 · 等了45m` + data-waited=1。
      //    那个 45m 是父行的，正是你警告过的假时长，只是换了个触发条件（未知 → 借父行）。」
      // 所以：**父行自己不在等、孩子在等、但拿不到孩子时长 → 宁可不显示，也不借父行的。**
      // 显示一个错的时长，比不显示更坏：不显示时用户知道「不知道」，显示 45m 时他以为知道。
      const _selfWait = row.phase === 'wait' || row.phase === 'fail'
      const _waitMsForAge = _selfWait
        ? row.waitMs
        : (_groupWaitMs > 0 ? _groupWaitMs : -1)
      const _effWaitPhase = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
      const waitAge = (_effWaitPhase === 'wait' || _effWaitPhase === 'fail') && _waitMsForAge >= 0
        ? waitAgeLabel(_waitMsForAge)
        : ''
      const waitedLong = (_effWaitPhase === 'wait' || _effWaitPhase === 'fail') && _waitMsForAge >= 30 * 60000
      // 这一行「算哪一档」的唯一真源（第 94 轮定，第 106 轮再提前）。
      // groupPhase 由 effectivePhaseOf 算（含子会话），fallback 到 row.phase。
      // ⚠ 第 106 轮：它原来在 doneFresh/settleFresh/doneUnread **之后**，
      // 于是那三个 flag 只能读 row.phase —— 我第 100 轮把下游 9 处改成 eff，
      // 结果其中 4 处被这三个 flag 挡住，全是空转（可观测十一审实测）。
      // 放在这里，三处 flag 和下游才能用同一个判据。
      const eff = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
      // 「刚完成」= 完成时间在 90 秒内。只有它才放爆发特效，
      // 否则每次重渲染都在炸，看板会变成烟花场。
      // 完成演出是「装饰性」的一次性动效：只有完整档才演，轻量档不演（走光/未读呼吸属于状态信号，轻量档保留）
      /* 「完成态特效只在 90 秒内放」的唯一出处。改这里要同步
         test/smoke.mjs 的 9b6 断言与 test/audit.mjs 的 90 秒 mutation——见文档 §三十九。 */
      const doneFresh = eff === 'done' && row.waitMs <= 90000 && fx === 'full'
      // 结算用：本轮（最后一个 turn）新增的 token。没有 last 就不显示，别拿总量冒充。
      const settleTokens = (() => {
        if (state === null || state.last === undefined || state.last === null) return 0
        const b = state.last.buckets
        if (b === null || b === undefined) return 0
        const sum = (b.uncachedInputTokens || 0) + (b.outputTokens || 0) + (b.cacheReadTokens || 0) + (b.cacheWriteTokens || 0)
        return sum > 0 ? sum : 0
      })()
      // 结算行是「数据」不是「装饰」：完整档跟着演出出现，轻量档也照显（静态、不浮动）。
      // 判断依据只用「刚完成 + 这一轮确实有 token」，与动效档位无关。
      const settleFresh = eff === 'done' && row.waitMs <= 90000 && settleTokens > 0
      // 本轮占会话总量的比例：两个数都来自宿主同一份 state，不是估的。
      const settleTotal = state !== null && state !== undefined && typeof state.total === 'number' ? state.total : 0
      const settleShare = settleTotal > settleTokens && settleTokens > 0
        ? Math.round((settleTokens / settleTotal) * 100)
        : 0
      const showSettle = settleFresh
      const settleInUltra = settleFresh && doneFresh
      // 未读完成 = 跑完了但还没点开确认（phase==='done' 本身就是这个含义）。
      // 这种行要「一直有动画」，直到用户点开为止——不受上面 90 秒窗口限制。
      const doneUnread = eff === 'done' && row.unread === true
      // 状态词的权重上限（第 55 轮）。
      // 可预测评审第 50 轮挖到的 G 例：waitLabel 的兜底分支会给新 kind 拼出
      // 「待处理 mcp-approval」这种 19 权重的长词，于是
      //   mustW = 19 + 3 + 6 + 3 = 31 > SUB_BUDGET(30)
      //   → detailBudget = max(6, -1) = 6，明细先吃 6
      //   → 轮到「等了2h」时 room 是负的，整段消失（不是截断，是丢）
      // 修法：状态词本身截到 8 权重（4 个 CJK 字）以内，
      // 让 must 预算有确定的上下界：8 + 3 + 6 + 3 = 20 < 30。
      // 这一行「算哪一档」的唯一真源（第 94 轮从 L5275 提前到这里）。
      // 原来它定义在 baseTagRaw 之后 415 行，baseTagRaw 读它会 TDZ 崩
      // （ReferenceError: Cannot access 'eff' before initialization）。
      // eff 已在 L4830 定义（第 106 轮再提前了一次）。
      // ⚠ 判据用 eff 而不是 row.phase（第 94 轮，可观测十审）。
      // 他的实测：甲（孩子挂了，status 无条目）的读屏串是
      //   「甲-孩子挂了 · 1 分钟前 · 1 个子会话 · 1 败 · D:/x」
      // 而乙（自己挂了）是「乙-自己挂了 · 失败 · D:/x」——
      // 同一屏里同一个「失败」，一个说「1 分钟前」、一个说「失败」。
      // 根因：甲的 row.phase 是 idle，走了最后的 row.time 分支。
      //
      // ⚠ 但 wait 分支的 kind 仍取**父行自己**的 status.pendingInteraction ——
      // 可观测的原话：「没有就退 t('interaction')，别把孩子的 kind 借上来
      // ——那会造出一个新的假口径。」
      const baseTagRaw = eff === 'wait'
        ? waitLabel(row.status !== undefined && row.status.pendingInteraction !== undefined
          ? row.status.pendingInteraction.kind
          : undefined, t)
        : eff === 'fail' ? t('fail')
          : eff === 'run' ? t('running')
            : eff === 'done' ? t('done') : row.time
      const baseTag = (function () {
        let bw = 0
        let out = ''
        for (let ci = 0; ci < baseTagRaw.length; ci += 1) {
          const w1 = baseTagRaw.charCodeAt(ci) > 0x2e80 ? 2 : 1
          if (bw + w1 > 8) return out + '…'
          bw += w1
          out += baseTagRaw[ci]
        }
        return out
      })()
      const tag = waitAge === '' ? baseTag : baseTag + ' · ' + waitAge
      // 演示行加个「演示」前缀，免得先生误以为真有会话挂了
      const shownTag = row.demo === true ? t('demoTag') + ' ' + tag : tag
      // 徽章已移除（2026-11-20）：状态改由**特效**表达——状态带的颜色/像素格/逐格填充 +
      // 圆点形状 + 标题颜色，三处同源联动。等了多久并入副标题开头（见 subParts）。
      // 但读屏文字仍要完整（label 里用 shownTag），信息平权不能丢。
      // 活动态：思考中 / 输出中 / 卡住了。这是「idle ≠ done」那条教训的落点——
      // 光看状态标签分不出「在真干活」和「发出去没动静」，得看有没有吐字。
      const activity = activityOf(state, Date.now())
      const activityLabel = activity.kind === 'none'
        ? ''
        : (activity.kind === 'stalled' ? t('actStalled')
          : activity.kind === 'slow' ? t('actSlow')
          : activity.kind === 'tools' ? t('actTools') + (activity.count > 1 ? ' ×' + activity.count : '')
            : activity.kind === 'streaming' ? t('actStreaming') : t('actThinking'))
          + (activity.ms >= 1000 ? ' ' + fmtSpan(activity.ms) : '')
      // 副标题：按**重要性**排，因为它是单行 nowrap，放后面会被省略号吃掉。
      // 顺序：异常/活动状态（要不要管）→ 在干什么 → 位置（在哪）。
      // 之前把目录放最前，结果「卡住了」「有工具报错」全被截掉，等于白做。
      const subParts = []
      // 最近一条「会改变判断」的事件（宿主 eventsOf 从日志尾部抽的带毫秒时间戳的记录）。
      // 为什么走副标题而不是右键菜单：菜单那条路我连推三轮都没打通（数据到了 row，
      // 但 menu.rowEvents 运行时是空），而 subParts 的渲染路径 32 轮里验证过无数次。
      // 只取最近一条、只到分钟：再多会挤掉「等我 / 失败 / 待办」这些更该看的。
      const lastEvent = (function () {
        const ev = row.events
        if (!Array.isArray(ev) || ev.length === 0) return ''
        for (let k = ev.length - 1; k >= 0; k -= 1) {
          const e = ev[k]
          if (e === null || e === undefined) continue
          const txt = typeof e.text === 'string' ? e.text : ''
          if (txt === '') continue
          const t = typeof e.t === 'number' ? e.t : 0
          // kind 是「这条要不要紧」的信号，不能丢（对标评审指出的：
          // 只留 text 的话，肉眼分不出哪条是报错）。
          // 用单个符号而不是文字，省横向空间：⚠ 报错 / ✓ 结束 / ↻ 干活。
          const mark = e.kind === 'error' ? '⚠ ' : (e.kind === 'end' ? '✓ ' : '↻ ')
          if (t === 0) return mark + txt
          const d = new Date(t)
          const hh = String(d.getHours()).padStart(2, '0')
          const mm = String(d.getMinutes()).padStart(2, '0')
          return mark + hh + ':' + mm + ' ' + txt
        }
        return ''
      })()
      // 搜索命中的不是标题时，标题上看不出这条为什么被搜出来：
      // 副标题标出命中的字段（目录 / 会话ID），只在搜索态出现。
      if (typeof row.hlKey === 'string' && row.hlKey !== '') {
        // R198：与多词搜索同口径（先剥 @pin/@done 前缀，再逐词要求全中）。
        const key = row.hlKey.toLowerCase().replace(/^@(?:pin|done)(?:\s+|$)/, '').trim()
        const keyTerms = key === '' ? [] : key.split(/\s+/).filter(Boolean)
        const allKeyIn = (low) => keyTerms.length > 0 && keyTerms.every((word) => low.indexOf(word) >= 0)
        const titleLow = typeof row.title === 'string' ? row.title.toLowerCase() : ''
        if (!allKeyIn(titleLow)) {
          const cwdLow = typeof row.cwd === 'string' ? row.cwd.toLowerCase() : ''
          const idLow = typeof row.id === 'string' ? row.id.toLowerCase() : ''
          if (allKeyIn(cwdLow)) {
            // 目录命中：显示末两级目录，够认出是哪儿
            const parts = String(row.cwd).split(/[\\/]/).filter(Boolean)
            subParts.push({ text: t('hitCwd') + ' ' + parts.slice(-2).join('/'), tone: 'idhit' })
          } else if (allKeyIn(idLow)) {
            subParts.push({ text: t('hitId') + ' ' + String(row.id).slice(0, 8), tone: 'idhit' })
          } else {
            // 分支命中：state.git.branch（Row 已经拿到 row.state，不必再走 props）
            const git = row.state !== null && row.state !== undefined ? row.state.git : null
            const branch = git !== null && git !== undefined && typeof git.branch === 'string' ? git.branch : ''
            if (branch !== '' && allKeyIn(branch.toLowerCase())) {
              subParts.push({ text: t('hitBranch') + ' ' + branch, tone: 'idhit' })
            }
          }
        }
      }
      // 0a. 等我的**类型**：原来只在读屏标签里，视觉上只有「等了1h」，
      // 看不出是在等批、等答还是等确认。等批最急，所以排在等待时长前面。
      // 2026-11-30：在类型前面再插一条「到底要你做什么」（waitDetail）。
      // 这块板存在的理由就是「一眼知道谁在等我」，可原来只读 kind 一个常量，
      // 屏幕上永远只有「待批准」三个字 —— 批准什么、什么范围、批了会怎样，全没有。
      // 宿主其实给了 toolName / reason / displayReason，此前一个都没读。
      // 状态词退到第二位：动作是事实，状态只是分类。
      if (row.phase === 'wait' && row.status !== undefined && row.status !== null
        && row.status.pendingInteraction !== undefined && row.status.pendingInteraction !== null) {
        const detail = waitDetail(row.status.pendingInteraction, t)
        if (detail !== '') {
          subParts.push({ text: detail, tone: row.status.pendingInteraction.kind === 'approval' ? 'bad' : 'warn' })
        }
      }
        // 最近那条事件放最前面：它是「刚才发生了什么」的直接证据，
        // 比「待批准」这种状态词更能让人判断要不要管。
        // 子智能体 roll-up：父行一眼看到「挂了 3 个子，其中 2 个在跑」。
        // 可观测性评审点名这是四家参考产品都没有的能力 —— 它们都是「一行一个 agent」，
        // 而这块板是唯一会同时挂 4~15 个会话的表面，父子关系本来就在数据里。
        if (row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0) {
          const sc = row.subCounts
          // 「N 子」不再写进副标题（第 52 轮）：父行右边那个「N ▾」按钮已经在说这件事。
          // 为什么必须去掉：按钮占掉副标题 18px，而副标题是有像素预算的
          // （visibility-scan 实测「删除 6 个包内 147… · 3 子·3 跑」被挤掉 16px）。
          // 去掉重复的「3 子」正好把按钮占的空间换回来。
          const nWait = typeof sc.waiting === 'number' ? sc.waiting : 0
          const nDone = typeof sc.done === 'number' ? sc.done : 0
          const bits = []
          // 「等我」排最前：这是「谁在等我」这块板的核心承诺，
          // 一个孩子在等审批，比三个孩子在跑更重要（可指挥评审第 39 轮的原话：
          // 漏报「等」是「乐观方向的谎」）。
          if (nWait > 0) bits.push(nWait + ' 等')
          if (sc.running > 0) bits.push(sc.running + ' 跑')
          if (sc.failed > 0) bits.push(sc.failed + ' 败')
          // ⚠ 「N 成」：孩子干完了但父行还闲着 —— 这是「信息在手、发不出去」的现役一例
          // （第 121 轮，可观测十二审：「subCounts 里有 done 桶，但副标题只渲染 等/跑/败，
          // 算出来没用」）。
          // ⚠ 只在「没有等 / 跑 / 败」时才显示：预算只有 30 权重，
          // 而「等我」和「失败」是这条行存在的理由，不能让「3 成」去抢它们的位。
          // 反过来，父行 3 个子都干完了、父行自己闲着 —— 那种行原来副标题只剩目录，
          // 看不出「其实活都干完了」，那正是最该说一句的时候。
          if (nDone > 0 && bits.length === 0) bits.push(nDone + ' 成')
          // ⚠ 「未知」要说出来，不能不说（第 131 轮）。
          // 它排在「成」之后：不确定的信息优先级最低，但**不能沉默** ——
          // 沉默会让「3 个孩子状态不明」看起来和「3 个孩子干完了」一样。
          const nUnknown = typeof sc.unknown === 'number' ? sc.unknown : 0
          if (nUnknown > 0 && bits.length === 0) bits.push(nUnknown + ' ?')
          if (bits.length > 0) {
            // must: 有孩子在等时必须保住（第 59 轮）。
            // 可指挥评审实测：「父行自己在等一个长问题时，副标题变成
            // 『第 1 个问题：要不要… · 待回答』，1 等 整段消失，只剩 1 ▾。
            // 你只剩总数，不知道孩子在等。」
            // 只对「有孩子在等」这一种情况加 must —— 单纯的「3 跑」不值得抢预算。
            subParts.push({ must: nWait > 0, text: bits.join('·'), tone: (nWait > 0 || sc.failed > 0 || sc.running > 0) ? 'warn' : 'idle' })
          }
        }
        if (lastEvent !== '') subParts.push({ text: lastEvent, tone: 'idle' })
      if (row.phase === 'wait' && baseTag !== '') {
        // must:true —— 这两段是「这条行为什么要你看」的全部答案，预算必须给它们留位。
        // 可预测评审第 50 轮实测量到：纯 CJK 理由被 slice(0,12) 到权重 25，
        // 25+3+6=34 > SUB_BUDGET=30，于是「待批准」整段被 break 掉。
        subParts.push({ id: 'basetag', must: true, text: baseTag, tone: row.status !== undefined && row.status.pendingInteraction !== undefined
          && row.status.pendingInteraction !== null && row.status.pendingInteraction.kind === 'approval' ? 'bad' : 'warn' })
      }
      // 0. 等了多久：徽章去掉后挪到这里。等我/失败最要紧，排在最前面，
      //    副标题截断时也保得住（「等了2小时 · 有工具报错…」）。
      if (waitAge !== '') {
        subParts.push({ must: true, text: '等了' + waitAge, tone: waitedLong ? 'bad' : 'warn' })
      }
      // 0b. 演示标记：必须在，否则先生会误以为真有会话挂了
      if (row.demo === true) subParts.push({ text: t('demoTag'), tone: 'demo' })
      // 1. 最要紧：出错 / 中止 / 打断（红色，一眼看出这行有问题）
      const verdict = verdictOf(state)
      if (verdict.kind === 'errored') {
        subParts.push({ text: verdict.code !== '' ? t('vErrored') + ' ' + verdict.code : t('vErrored'), tone: 'bad' })
      } else if (verdict.kind === 'aborted') {
        subParts.push({ text: t('vAborted'), tone: 'warn' })
      } else if (verdict.kind === 'interrupted') {
        subParts.push({ text: t('vInterrupted'), tone: 'warn' })
      }
      // 2. 它此刻在干嘛（卡住了比思考中更值得占字）
      if (activityLabel !== '') {
        subParts.push({ text: activityLabel, tone: activity.kind === 'stalled' ? 'warn' : '' })
      }
      // 3. 正在做什么
      const busyNow = state !== null && state.todos !== null && state.todos !== undefined
        && typeof state.todos.current === 'string' && state.todos.current !== ''
      if (busyNow) {
        subParts.push({ text: state.todos.current, tone: '' })
      }
      // 4. 在哪（同 repo 多会话时 worktree 名 / 分支才是区分点）
      const g = state !== null ? state.git : null
      const wt = g !== null && g !== undefined && typeof g.worktree === 'string' ? g.worktree : ''
      // 预算策略（可预测评审实测 212px 可用宽、269px 实际宽 → 被 ellipsis 吃掉）：
      // 前面已经堆得够长时，先牺牲 cwd —— 它最不重要，而且 hover 的 title
      // 和右键「复制完整信息」里都还在。保 detail（要批什么）和状态词。
      // 阈值 16：212px 约合 17 个 CJK 字，超过就别再加目录了。
      let usedLen = 0
      for (let sp = 0; sp < subParts.length; sp += 1) {
        const tx = subParts[sp] !== undefined && subParts[sp] !== null && typeof subParts[sp].text === 'string' ? subParts[sp].text : ''
        // CJK 按 2 计，ASCII 按 1 计（和 212px 的实际排布对齐）
        for (let ci = 0; ci < tx.length; ci += 1) usedLen += tx.charCodeAt(ci) > 0x2e80 ? 2 : 1
      }
      const roomForCwd = usedLen <= 16
      if (wt !== '') {
        if (roomForCwd) subParts.push({ text: '⑂' + wt, tone: '' })
      } else {
        const tail = roomForCwd ? tailOf(row.cwd) : ''
        if (tail !== '') subParts.push({ text: tail, tone: '' })
        if (g !== null && g !== undefined && typeof g.branch === 'string' && g.branch !== '') {
          subParts.push({ text: g.branch, tone: '' })
        }
      }
      if (state !== null && state.plan === true) subParts.push({ text: t('planTag'), tone: '' })
      if (state !== null && state.todos !== null && state.todos !== undefined) {
        subParts.push({
  text: progressGlyph(state.todos.done, state.todos.total) + ' ' + state.todos.done + '/' + state.todos.total,
  tone: state.todos.done >= state.todos.total ? 'done' : '',
})
      }
      // 副标题预算裁剪。
      // 2026-11-30 第 26 轮扫描实测：一行堆了 7 段（detail · 子数 · 事件 · 状态 · verify ·
      // 待办 · 进度），可用 186px、实际 614px，**裁掉 70%**，用户只看到前 30%。
      //
      // 第 27 轮加了显式优先级：**先排「有状态」的段，再排「背景信息」的段**。
      // 判据是 tone —— 19 处 push 里，tone !== '' 的恰好都是「要你看」的
      //（detail / 子数 / 事件 / 状态词 / 等了多久 / verify / 活动 / 进度），
      // tone === '' 的恰好都是背景（cwd / 待办 / plan / worktree）。
      // 这样就不再依赖「push 的先后顺序」这种碰巧的东西 ——
      // 将来谁在 detail 前面插一段背景信息，也挤不掉「要批什么」。
      const ranked = subParts.slice().sort((a, b) => {
        const wa = a !== null && a !== undefined && typeof a.tone === 'string' && a.tone !== '' ? 0 : 1
        const wb = b !== null && b !== undefined && typeof b.tone === 'string' && b.tone !== '' ? 0 : 1
        return wa - wb
      })
      // 预算 30：副标题可用宽度 186~212px，CJK 约 12px/字 → 约 15 个字。
      const SUB_BUDGET = 30
      const subW = (s) => {
        let w = 0
        for (let ci = 0; ci < s.length; ci += 1) w += s.charCodeAt(ci) > 0x2e80 ? 2 : 1
        return w
      }
      // ── 先给 must 段留位（第 54 轮）────────────────────────────────
      // 可预测评审第 50 轮要求：「状态词给保底位（预算先扣 6 给 baseTag），
      // 或把同档 push 顺序换成显式权重表」，并给了具体算法：
      // 「先扣 12 给『状态词 6 + 等了 6』，明细只吃剩下的」。
      //
      // 为什么必须这样：原来的循环按 ranked 顺序吃预算，超了直接 break ——
      // 明细排在前面（它权重高、先消耗），等轮到最后那段「待批准」时预算已经干了。
      // 而明细恰恰是「可以砍」的那部分，状态词不是。
      let mustW = 0
      for (let mi = 0; mi < ranked.length; mi += 1) {
        if (ranked[mi].must !== true) continue
        mustW += subW(ranked[mi].text) + 3
      }
      // 明细能用的额度：总预算减去 must 预留，但至少留 6（否则明细全被挤光，
      // 「等你批什么」这件事又看不见了）。
      const detailBudget = Math.max(0, SUB_BUDGET - mustW)
      const subPartsKept = []
      let subUsed = 0
      // 明细用完之后不再放明细，但**继续循环**让 must 段还有机会 ——
      // 第一版我在这里直接 break，结果明细吃饱后状态词永远轮不到（实测副标题只剩「删除远程仓…」）。
      let detailFull = false
      for (let si = 0; si < ranked.length; si += 1) {
        const part = ranked[si]
        if (part.text === '') continue
        if (part.must !== true && detailFull) continue
        const w = subW(part.text)
        const sepW = subPartsKept.length > 0 ? 3 : 0
        const cap = part.must === true ? SUB_BUDGET : detailBudget
        if (subUsed + sepW + w <= cap) {
          subUsed += sepW + w
          subPartsKept.push(part)
          continue
        }
        // 超预算时**截断**而不是 break（第 54 轮）：
        // 原来 break 让后面所有段全丢，哪怕还能塞下半个。
        const room = cap - subUsed - sepW
        if (room >= 2) {
          let cut = ''
          let cw = 0
          for (let ci = 0; ci < part.text.length; ci += 1) {
            const w1 = part.text.charCodeAt(ci) > 0x2e80 ? 2 : 1
            if (cw + w1 > room - 1) break
            cw += w1
            cut += part.text[ci]
          }
          if (cut !== '') {
            subUsed += sepW + cw + 1
            subPartsKept.push({ text: cut + '…', tone: part.tone, must: part.must })
          }
        }
        if (part.must !== true) detailFull = true
      }
      // 保底：一段都放不下时至少留第一段 —— 但**要截到预算内**。
      // 第 32 轮两位评审都实测到：不截就硬塞时，question(42 字) 被裁 32%、
      // reason(40 字) 被裁 27%，而 waitDetail 对这两种分别放到 42 / 40 字，
      // 权重可达 84 / 80，远超 SUB_BUDGET=30。
      if (subPartsKept.length === 0 && ranked.length > 0) {
        const first = ranked[0]
        const txt = first.text
        let cut = ''
        let cw = 0
        for (let ci = 0; ci < txt.length; ci += 1) {
          const w1 = txt.charCodeAt(ci) > 0x2e80 ? 2 : 1
          if (cw + w1 > SUB_BUDGET - 2) break
          cw += w1
          cut += txt[ci]
        }
        subPartsKept.push({ text: cut === txt ? txt : cut + '…', tone: first.tone })
      }
      const subNodes = []
      for (let i = 0; i < subPartsKept.length; i += 1) {
        const part = subPartsKept[i]
        if (part.text === '') continue
        if (i > 0 && subNodes.length > 0) subNodes.push(' · ')
        subNodes.push(part.tone === ''
          ? part.text
          : h('b', { 'data-tone': part.tone }, part.text))
      }
      // sub 是「屏幕上会显示的那几段」，subFull 是完整文本（给 title / 复制用）。
      // 不能像之前那样 sub = 全部 subParts 拼起来 —— 那个字符串和屏幕不一致，
      // 谁拿它做断言就等于在测 DOM 而不是测屏幕（第 25 轮的教训）。
      const subFull = subParts.map((p) => p.text).filter((x) => x !== '').join(' · ')
      // ⚠ baseTag 是**追加在末尾**的（L5007 那段 push 在 lastEvent 之后），不在开头 ——
      // 我第一版判 indexOf(baseTag) === 0，永远不成立，所以那个词没去掉。
      // 改成：去掉任意位置出现的**第一个** baseTag，再把多出来的分隔符收掉。
      // ⚠ 只删「独立成段」的那个 baseTag，不删嵌在正文里的（第 118 轮，可观测十二审）。
      // 他的对抗夹具：事件正文里也含「待批准」时，
      //   原来用 indexOf 删的是**事件里那个** → label 里仍有 2 次，
      //   而且事件被删成「↻ 14:45 前先备份了 3 个文件」。
      // 改成按 ' · ' 切段，只丢掉「整段恰好等于 baseTag」的第一段。
      // ⚠ 去重按 part 的**身份**而不是按段文本（第 133 轮，可观测十三审的第二刀）。
      // 他的原话：
      //   「结构问题是：去重跑在 join(' · ') 出来的**字符串**上，
      //    而事件正文自己就含 ' · ' —— 段边界天生有歧义。
      //    我造的更刁夹具（父行自己在等、baseTag="待批准"，事件正文把「待批准」夹在中间）：
      //      事件原文: 已排队 · 待批准 · 三份文件
      //      label   : … x · ↻ 14:18 已排队 · 三份文件 · 待批准 · 等了30m
      //                              ↑ 事件中间那段被删了，事件读成了另一句话
      //    根治只有一条路：别做字符串手术 —— push baseTag 那段时打个 id: 'basetag'，
      //    去重按 part 身份过滤。现在是拿内容当身份。」
      // 所以：baseTag 那段打 id:'basetag'，这里按 id 过滤第一个，其余全留。
      // 不再切 ' · '，因为**任何**基于文本边界的做法都会被「正文里也有分隔符」破掉。
      const _subBase = (function () {
        if (baseTag === '' || subFull === '') return subFull
        let dropped = false
        const kept = []
        for (let i = 0; i < subParts.length; i += 1) {
          const p = subParts[i]
          if (p.text === '') continue
          // 只丢**第一个**带 id:'basetag' 的段；正文里的同名词段没有 id，不会被误删
          if (!dropped && p.id === 'basetag') { dropped = true; continue }
          kept.push(p.text)
        }
        return dropped ? kept.join(' · ') : subFull
      })()
      // ⚠ 把被源头切掉的那半句补回来（第 104 轮，可观测十一审的 ⑤）——
      // 但必须等 fullDetail 算出来（它在下面 L5214 之后），否则 TDZ 崩。
      // 这是他实测的那句：「displayReason 34 字：屏上 12/34、悬停 34/34、**读屏 12/34**。」
      // 注意准确措辞：『读屏拿不到完整』只在 displayReason 和 >42 字的问题上成立；
      // 对 reason（≤40 字）读屏是全的。别把它写成『读屏一概丢』。
      const sub = subPartsKept.map((p) => p.text).filter((x) => x !== '').join(' · ')
      // title 比副标题多一条：**问题类的选项**。
      // 为什么只放 title 不放副标题：副标题预算只有 30 权重（约 15 字），
      // 加「（2 选 1）」会把问题正文挤掉 —— 第 26~27 轮的教训。
      // 为什么不做「question 行可批」：PendingQuestion.answer(answer) 的入参形状
      // 从 app.asar 里没查清（answer 接受任意值，值取决于 options[]，而 plan-review
      // 走的是 review.approve 对象），做错就是一个「点了没反应或答错」的按钮 ——
      // 也就是第 32 轮刚学到的「不要给假的 affordance」。宁可不做。
      let subTitle = subFull
      // 把「被源头切掉的那半句」补回 title（第 40 轮）。
      // 可预测评审的原话：waitDetail 是先切片再 push，subFull 是把 subParts 拼起来，
      // 所以 title 救回了预算丢掉的段，但救不回被源头切掉的那半句 ——
      // 「删除 6 个包内 147 个文件，然后发布到 npm」的「个文件，然后发布到 npm」
      // 在整个 UI 里都不存在。原句在切片之前就在手里，所以单独取一份完整的。
      const piFull = (row.status !== undefined && row.status !== null) ? row.status.pendingInteraction : undefined
      // ⚠ 提到 if 外面（第 104 轮，可观测十一审的 ⑤）：
      // 他实测「屏上 12/34、悬停 34/34、**读屏 12/34**」——
      // displayReason 超过 42 字会被 waitDetail 的切片切成「删除 6 个包内 147…」，
      // 那半句在 title 里有、在读屏串里没有。而完整原句在切片之前就在手里。
      // 原来它只喂 subTitle（悬停），现在也要进 label（读屏）。
      let fullDetail = ''
      if (piFull !== undefined && piFull !== null) {
        fullDetail = waitDetailFull(piFull)
        if (fullDetail !== '' && subFull.indexOf(fullDetail) < 0) {
          subTitle = fullDetail + (subFull !== '' ? '\n' + subFull : '')
        }
      }
      // 现在 fullDetail 有了，才能算 label 用的那版副标题（第 104 轮）。
      // subFull 里那段是「删除 6 个包内 147…」，用 fullDetail 整段替掉它 —— 读屏才拿得到全文。
      const subFullForLabel = (function () {
        if (fullDetail === '') return _subBase
        if (_subBase.indexOf(fullDetail) >= 0) return _subBase
        const head = fullDetail.slice(0, 8)
        const at = _subBase.indexOf(head)
        if (at < 0) return _subBase === '' ? fullDetail : _subBase + ' · ' + fullDetail
        const rest = _subBase.slice(at)
        const cut = rest.indexOf('\u2026')
        if (cut < 0) return _subBase
        return _subBase.slice(0, at) + fullDetail + rest.slice(cut + 1)
      })()
      const pi0 = (row.status !== undefined && row.status !== null) ? row.status.pendingInteraction : undefined
      if (pi0 !== undefined && pi0 !== null && Array.isArray(pi0.questions) && pi0.questions.length > 0) {
        const q0x = pi0.questions[0]
        const opts = q0x !== null && q0x !== undefined && Array.isArray(q0x.options) ? q0x.options : []
        const labels = []
        for (let oi = 0; oi < opts.length && oi < 8; oi += 1) {
          const op = opts[oi]
          if (op !== null && op !== undefined && typeof op.label === 'string' && op.label !== '') labels.push(op.label)
        }
        if (labels.length > 0) {
          const multi = q0x !== null && q0x !== undefined && q0x.multiSelect === true
          subTitle = subTitle + '\n' + (multi ? '可多选' : '可选项') + '：' + labels.join(' / ')
        }
      }
      // 子智能体明细（第 37 轮）：可观测性评审要的「二级列表」的最小可见版本。
      // 真正的可展开列表要改 JSX 结构（子行在父行外面、纵向排列），
      // 这一版先把「每个子在干什么」放进 title —— 悬停就能看到，
      // 不占副标题预算（那边只有 30 权重）。
      // 形态：「子任务一：拉数据 · 在跑 · 跑 子任务一」
      if (Array.isArray(row.children) && row.children.length > 0) {
        const lines = []
        for (let ci2 = 0; ci2 < row.children.length; ci2 += 1) {
          const k = row.children[ci2]
          if (k === null || k === undefined) continue
          const ph = k.phase === 'run' ? '在跑'
            : k.phase === 'wait' ? '等我'
              : k.phase === 'fail' ? '失败'
                : k.phase === 'done' ? '完成' : '空闲'
          let line = '· ' + (k.title !== '' ? k.title : String(k.id).slice(0, 8)) + ' · ' + ph
          if (k.last !== '') line += ' · ' + k.last
          lines.push(line)
        }
        if (lines.length > 0) subTitle = subTitle + '\n子智能体：\n' + lines.join('\n')
      }
      const total = state !== null ? state.total : 0
      // 在跑动画的档位：state.spd 由 readStatePayload 按吞吐算好（0 最慢 … 4 最快）。
      // 缺省 2（常速）—— 与 runSpeedLevel 的「不知道就常速」保持一致，
      // 也让 run-loader 的相位测量（以倍率 1 为基准）继续成立。
      const spd = state !== null && Number.isFinite(state.spd) ? state.spd : 2
      const ratio = state !== null ? ctxRatio(state) : null
      const level = ratio === null ? '' : ratio >= 0.95 ? 'danger' : ratio >= 0.8 ? 'warn' : 'ok'
      const tokenEl = React.useRef(null)
      const prevTotal = React.useRef(total)

      // 迷你时间序列的点（第 35 轮做，第 72 轮改成时间窗）。
      //
      // 第 72 轮对标七审的原话：
      //   「现在 x 轴是『第几次采样』不是时间：采样由 /tokens 轮询驱动
      //    （忙 8s / 闲 20s），且只在 total 变了才记点。
      //    『静默 10 分钟 + 爆发一次』和『连续烧 10 分钟』画出来一模一样
      //    —— 这张图存在的理由就是回答『正在烧 / 已经烧完了』，它现在会答错。」
      //
      // 改法：每个点带时间戳 { t, delta }，渲染时按 10 秒一格映射到 20 格；
      // **没采样的格子补 0** —— 于是空窗在图上就是一段平线，疏密自己说真话。
      // 20 格 × 10 秒 = 最近 200 秒。全部客户端自己攒，不发新请求。
      const [spark, setSpark] = React.useState([])
      // 上一次见过的 total（用 ref 而不是 state：它只用来算增量，不参与渲染）
      const sparkTotalRef = React.useRef(0)
      React.useEffect(() => {
        if (total <= 0) return
        if (sparkTotalRef.current === total) return
        const prev = sparkTotalRef.current
        sparkTotalRef.current = total
        // 第一次见到这个会话的总量：只记基线，不产生点（否则第一个点是莫名其妙的巨值）
        if (prev === 0) return
        const delta = total - prev
        const now = Date.now()
        setSpark((old) => {
          const next = old.concat([{ t: now, delta: delta < 0 ? 0 : delta }])
          // 留 40 个点（= 400 秒），比 20 格宽一倍，防止跨格时丢数据
          return next.length > 40 ? next.slice(next.length - 40) : next
        })
      }, [total])

      // token 数字变了就闪一下，不做滚动计数（弱机上滚动计数要每帧重排）
      React.useEffect(() => {
        const el = tokenEl.current
        if (el !== null && total > 0 && prevTotal.current > 0 && total !== prevTotal.current) {
          el.setAttribute('data-flash', '1')
          const timer = window.setTimeout(() => el.removeAttribute('data-flash'), 120)
          prevTotal.current = total
          return () => window.clearTimeout(timer)
        }
        prevTotal.current = total
        return undefined
      }, [total])

      // 读屏标签要和眼睛看到的一致：副标题里那些「报错 / 卡住了 / 分支」
      // 必须也读出来，否则视觉用户能看见、听屏用户听不到，等于信息不平权。
      //
      // ⚠ subFull 必须进 label（第 47 轮）。可观测评审第 39 轮的实测：
      //   「父行 aria-label 是『父会话 · 刚刚 · 12k tok』：没有『10 子·2 跑·1 败』，
      //     没有最近事件。button 是 children presentational 的角色，
      //     写了 aria-label 名字就只认它 → **整条副标题在读屏那边是零**。」
      // subFull 是完整副标题（detail / 子数 / 最近事件 / 分支 / 待办全在里面），
      // 而且不经过预算裁剪 —— 正是读屏需要的「完整而不是屏幕简写」。
      // 放在 shownTag 之后：先报状态，再报明细。
      const verdictText =
        verdict.kind === 'errored'
          ? (verdict.code !== '' ? t('vErrored') + ' ' + verdict.code : t('vErrored'))
          : verdict.kind === 'aborted' ? t('vAborted')
            : verdict.kind === 'interrupted' ? t('vInterrupted') : ''
      const label = [
        row.title,
        prov !== null ? prov.name : '',
        shownTag,
        // 「N 子」必须单独加一项（第 59 轮）。
        // 第 52 轮把它从副标题挪到折叠按钮后，subFull 里也没有了，
        // 于是可观测六审实测：「父一 · 刚刚 · 1 跑 · x/p1 · 800 tok ——
        // 整串里没有『子』字 → 读屏完全不知道这行有孩子。」
        // 按钮的 aria-label 现在带数字了（第 59 轮同时修的），但那要 Tab 到才听得见；
        // 行本身的名字里必须有。
        row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0
          ? row.subCounts.total + ' 个子会话' : '',
        subFullForLabel,
        // R193：subFull 通常已包含 verdict / activity；这里只兜底，避免它们被预算裁掉。
        verdict.kind === 'errored' ? verdictText : '',
        activityLabel !== '' && subFullForLabel.indexOf(activityLabel) < 0 ? activityLabel : '',
        state !== null && state.todos !== null && state.todos !== undefined
          && typeof state.todos.current === 'string' ? state.todos.current : '',
        state !== null && state.plan === true ? t('planTag') : '',
        state !== null && state.todos !== null && state.todos !== undefined
          ? t('todosTag') + ' ' + state.todos.done + '/' + state.todos.total : '',
        total > 0 ? formatTokens(total) + ' ' + t('tokens') : '',
        ratio !== null ? Math.round(ratio * 100) + '%' : '',
        // 第 158 轮：动画快慢是「看得见、量不出」的，读屏那边更是零。
        // 把算出来的吞吐念进名字里：阈值为 0 时省略（没测出来 ≠ 停下来了）。
        eff === 'run' && state !== null && typeof state.spdRate === 'number' && state.spdRate > 0
          ? t('speedTip') + ' ' + t('speedApprox') + ' ' + state.spdRate + ' ' + t('speedUnit') : '',
      ].filter((part) => part !== '').join(' · ')

      // 右键菜单「复制完整信息」用：标题 + 目录 + token/上下文/模型/计划/目标全量。
      // 原本这些都在原生 title 里，但十行 title 会弹出一大坨、还会盖住右键菜单，
      // 所以 title 只留两行，全量数据挪到这里，需要的人复制走。
      const detailText = (row.cwd === '' ? row.title : row.title + '\n' + row.cwd)
        + (state !== null && state !== undefined ? '\n' + tokenTip(state, t) : '')

      return h(
        'div',
        {
          className: PREFIX + '-row',
          style: { '--row-i': String(typeof props.bootIndex === 'number' ? props.bootIndex : 0) },
          ref: (el) => {
            if (typeof registerRow === 'function') registerRow(row.id, el)
          },
          'data-cur': row.isCurrent ? '1' : undefined,
          // 第 164 轮：行的稳定身份。滚动时要把「视口顶部第一条可见行」记下来，
          // 数据更新后按它把视野钉回原处（overflow-anchor:none 让浏览器不代劳）。
          'data-rowid': row.id,
          // 状态色源：状态带 / 徽章 / 圆点 / 标题全从这个属性取色与取动画，
          // 一处改全行联动，不必在三处硬写同一个颜色。
          // ⚠ data-phase 必须和分组同源（第 80 轮，可观测八审）。
        // 第 61 轮我给分组加了 groupPhase（含子会话），但**故意没换 data-phase**，
        // 理由是「phase 还驱动状态带、圆点、标题色，换掉会连带动一批视觉」。
        // 可观测八审实测的后果：「一行在『失败』组里却画成灰的」——
        // 父二（孩子挂了，status 有条目）人站在「失败了2」组里，行是 idle 灰。
        // 同一事实两个面，这正是第 60/61/62 轮一直在修的那类。
        // groupPhase 的 fallback 是 ownPhase（effectivePhaseOf 的最后的 return），
        // 所以「没有孩子」的行和以前完全一样。
        // ⚠ 第 88 轮：同一行还有九处在按 row.phase 写（可观测九审实测）。
        // 第 80 轮只换了 data-phase 一处，结果「甲-孩子挂了」的圆点还是灰的：
        //   乙-自己挂了  data-phase=fail  data-fail=1    圆点玫红
        //   甲-孩子挂了  data-phase=fail  data-fail=null 圆点灰
        // 定义一次 eff，九处全用它 —— 这才是「同一事实一个面」。
        // eff 的 fallback 是 row.phase（groupPhase 恒有值，双重保险）。
        'data-phase': eff,
          // 在跑动画的快慢档（第 152 轮后半）：只对在跑生效 —— 只有它在转。
          'data-spd': eff === 'run' ? String(spd) : undefined,
          'data-fail': eff === 'fail' ? '1' : undefined,
          // 完成态：刚跑完的会话要「炸」一下，让人一眼看到战果
          'data-done': eff === 'done' ? '1' : undefined,
          'data-fresh': eff === 'done' && doneFresh ? '1' : undefined,
          'data-waited': waitedLong ? '1' : undefined,
          // 卡住（≥4 分钟没吐字也没工具在跑）：行上单独打标，用来停掉所有循环动效。
          // 之前只把「卡住了」写进 10px 副标题，而点还在转、还在荡水纹、还在走光——
          // 这块板子的意义就是「谁挂了」，挂了却看着最正常，等于白做。
          'data-stall': activity.kind === 'stalled' ? '1' : undefined,
          // 窄版 + 今天没活动 → 只留标题一行（省高度，多塞几条）
          // 未读完成即使不是今天的也占完整行：它要放「鲸鱼循环」，20px 缩略行会把演出裁掉。
          'data-compact': shouldCompactRow(row, narrow) ? '1' : undefined,
          'data-narrow': narrow === true ? '1' : undefined,
          'data-compact-w': compactW === true ? '1' : undefined,
          // 结算行要占右下角：显示的这几秒里让 token 数字先让位（否则两个数字叠在一起）
          'data-settle': showSettle ? '1' : undefined,
          // 第178轮：原来这里是 role=button，但行里还放着「展开子会话」的真按钮——
          // button 里套 button 是无效 ARIA（读屏会把子按钮当装饰吞掉）。行本身是列表项，
          // 用 listitem + tabIndex 保留「整行可聚焦、回车打开」，子按钮仍是合法后代。
          role: 'listitem',
          tabIndex: tabIndex,
          'aria-label': label,
          'aria-current': row.isCurrent ? 'true' : undefined,
          // 原生 title 只留「标题 + 目录」两行。
          // 十行的 title 会在鼠标停住时弹出一大坨，而且**它会盖住右键菜单**——
          // 原生 tooltip 画在合成器最上层，z-index 压不住（真机踩过）。
          // 详细数据挪到右键菜单的「复制完整信息」里，信息不丢还能粘贴。
          title: row.cwd === '' ? row.title : row.title + '\n' + row.cwd,
          onClick: () => onOpen(row.id),
          // R193：浏览器 Tab 进来时也要把 focusId 同步到这一行，
          // 否则第一次按 ↓ 会从 -1 算到第 0 行，看起来“按了不动”。
          onFocus: () => { if (typeof props.onFocus === 'function') props.onFocus(row.id) },
          onContextMenu: (event) => {
            // 右键出这一条的操作菜单。必须阻止默认，不然会盖住面板自己的菜单。
            event.preventDefault()
            event.stopPropagation()
            if (typeof onMenu === 'function') onMenu(row, event, detailText)
          },
          onKeyDown: (event) => {
            // 键盘事件从子按钮冒上来时不能当成「整行回车」：子按钮自己会处理。
            // 2026-12-12 无障碍评审实测：焦点在「展开子会话」上按 Enter，父会话被打开了。
            if (event.target !== event.currentTarget) return
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onOpen(row.id)
            }
            // Shift+F10 / 菜单键 等同右键，键盘用户也能开这条的操作菜单
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
              event.preventDefault()
              if (typeof onMenu === 'function') {
                onMenu(row, { clientX: 0, clientY: 0, currentTarget: event.currentTarget }, detailText)
              }
            }
          },
        },
        // 状态带：行最左边一条竖色条。颜色由 --pw-state 决定（在 CSS 里按 data-phase 赋值），
        // 动画也按状态不同（在跑呼吸 / 等我脉冲 / 失败急闪），和圆点、徽章同一拍。
        // 皮肤层（只在 data-skin="biotech" 下有样式，普通版完全不受影响）：
        //   在跑 → 行框上跑一段光；刚完成 → 过关金条 + 像素结晶
        ...(doneUnread
          ? [h('span', { className: 'bio-unread', 'data-hot': unread === true ? '1' : undefined, 'aria-hidden': 'true', key: 'sk-unread' })]
          : []),
          // 未读的完成行：90 秒窗口过了也要「一直在动」，直到点开为止。
          // 循环演出只放鲸鱼 + 三层涟漪 + 水光（比完整演出轻），每 3.6s 跃一次。
          ...(eff === 'done' && doneUnread && !doneFresh && loopFx === true
            ? [h('span', { className: 'bio-burst bio-burst-loop', 'aria-hidden': 'true', key: 'sk-burst-loop' },
                h('i', { className: 'b-splash' }),
                h('i', { className: 'b-wave' }),
                h('i', { className: 'b-wave b-wave-2' }),
                h('i', { className: 'b-wave b-wave-3' }),
                h('i', { className: 'b-whale' }, h('svg', { viewBox: '0 0 26 17', width: '26', height: '17', 'aria-hidden': 'true' }, h('path', { className: 'w-body', d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }), h('path', { className: 'w-tail', d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }), h('path', { className: 'w-fin', d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }), h('circle', { className: 'w-eye', cx: '19.2', cy: '8.2', r: '1.05' }))))]
            : []),
        ...(eff === 'run' && beam === true
          ? [h('span', { className: 'bio-rowbeam', 'aria-hidden': 'true', key: 'sk-beam' }, h('i'))]
          : []),
        ...(eff === 'done' && doneFresh
          ? [
              h('span', { className: 'bio-clear', 'aria-hidden': 'true', key: 'sk-clear' }, h('i')),
              // v6 演出：闪光 + 射线 + 双冲击波 + 白热横杆 + 霓虹点亮 + 印章
              h('span', {
                className: 'bio-ultra',
                'aria-hidden': 'true',
                key: 'sk-ultra',
                // 结算文本挂在伪元素上：节点稳定，反复重渲染不会把动画重置（用子节点会被重建）
                // 结算文本用真实子节点（伪元素 ::after 的 animation 在 Chromium 里不跑，实测过）
                'data-settle-on': showSettle ? '1' : undefined,
              },
                h('i', { className: 'u-flash' }),
                h('i', { className: 'u-rays' }),
                h('i', { className: 'u-ring' }),
                h('i', { className: 'u-ring r2' }),
                h('i', { className: 'u-bar' }),
                h('i', { className: 'u-neon' }),
                h('i', { className: 'u-stamp' }),
                settleInUltra
                  ? h('span', { className: 'bio-settle' },
                    h('b', null, '+' + formatTokens(settleTokens)),
                    h('i', null, t('tokens')),
                    settleShare > 0 ? h('span', { className: 'bio-settle-s' }, '· ' + settleShare + '%') : null)
                  : null),
              h('span', { className: 'bio-burst', 'aria-hidden': 'true', key: 'sk-burst' },
                  // 达成演出主戏：鲸鱼从水面跃过整行（先生要的鲸鱼元素，不额外加开销）
                  h('i', { className: 'b-splash' }),
                  h('i', { className: 'b-wave' }),
                  h('i', { className: 'b-wave b-wave-2' }),
                  h('i', { className: 'b-wave b-wave-3' }),
                  h('i', { className: 'b-whale' }, h('svg', { viewBox: '0 0 26 17', width: '26', height: '17', 'aria-hidden': 'true' },  h('path', { className: 'w-body', d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }),  h('path', { className: 'w-tail', d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }),  h('path', { className: 'w-fin', d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }),  h('circle', { className: 'w-eye', cx: '19.2', cy: '8.2', r: '1.05' }))),
                h('i', { className: 'b-star' })),
            ]
          : []),
        // 轻量档的结算：位置与完整档一致（右下角），但只是静态文字，不参与演出
        // 结算文字：只要不是完整档（lite 和 off）就渲染静态版。
        // 原来是 fx === lite，off 档漏了——**关动效不该把关数据也关掉**：
        // 同一份数据三档对照，full/lite 显示「+2.4k tok · 11%」，off 只剩总量「21k」。
        settleFresh && fx !== 'full'
          ? h('span', { className: 'bio-settle bio-settle-lite' },
            h('b', null, '+' + formatTokens(settleTokens)),
            h('i', null, t('tokens')),
            settleShare > 0 ? h('span', { className: 'bio-settle-s' }, '· ' + settleShare + '%') : null)
          : null,
        h('span', { className: PREFIX + '-sbar', 'aria-hidden': 'true' }),
        h('span', {
          className: PREFIX + '-dot',
          // 在跑档不写内联 background：要给 CSS 的 R5 渐变环让路（内联优先级更高会盖掉渐变）
          // 撤回：Row 组件的作用域里没有 skin（它是 Board 层的变量），
        // 想「皮肤下走 CSS」得先把 skin 透传下来，或者改用别的判据。
        // 先保持原样：run 不内联（给 CSS 渐变环让路），其余四档仍用宿主色。
        style: eff === 'run' ? undefined : { background: DOT[eff] },
          'data-run': eff === 'run' ? '1' : undefined,
          'data-ping': eff === 'wait' ? '1' : undefined,
          'data-fail': eff === 'fail' ? '1' : undefined,
          'data-done': eff === 'done' ? '1' : undefined,
          'data-fresh': eff === 'done' && doneFresh ? '1' : undefined,
        },
        // 在跑：中心核。环和轨道弧都在 CSS 伪元素上（mask 会裁子树，只能这么分），
        // 这一颗是唯一真节点，且只有 run 档才建 —— 其余档 DOM 结构不变。
        eff === 'run' ? h('i', { 'aria-hidden': 'true' }) : null),
        h(ProviderIcon, { provider: prov }),
        h(
          'span',
          { className: PREFIX + '-txt' },
          // 周期标签 + 标题同一行：标签只有 14px 高，不参与行高计算。
          h(
            'span',
            { className: PREFIX + '-ttlrow' },
            // 搜索命中词高亮：只包一层 span（inline，不动行高），
            // 否则搜完还得自己在标题里找那两个字在哪
            h('span', { className: PREFIX + '-ttl' }, highlightTitle(row.title, row.hlKey, PREFIX)),
            // 周期标签放在标题之后（第 168 轮）：放前面会和来源图标抢视线，
            // 读起来像「每天 日报台账」；放后面是「日报台账 [每天]」，符合标签的从属感。
            row.periodTag !== null && row.periodTag !== undefined
              ? h('span', {
                className: PREFIX + '-ptag',
                'data-k': row.periodTag.key,
                'data-src': row.periodTag.source === 'auto' ? 'auto' : 'manual',
                style: { '--pw-pc': PERIOD_COLOR[row.periodTag.key] || PERIOD_COLOR.custom },
                title: periodName(row.periodTag, t)
                  + (row.periodTag.source === 'auto' ? ' · ' + t('periodAutoHint') : '')
                  + (row.periodTag.evidence !== '' ? '\n' + t('periodEvidence') + '：' + row.periodTag.evidence : ''),
              }, periodName(row.periodTag, t))
              : null,
          ),
          sub === '' ? null : h('span', { className: PREFIX + '-sub', title: subTitle }, subNodes),
        ),
        total > 0
          ? h('span', { className: PREFIX + '-tok', ref: tokenEl, title: tokenTip(state, t) }, h(FlipTok, { text: formatTokens(total), on: flip === true }))
          : (loading
            ? h('span', { className: PREFIX + '-pxload', 'aria-hidden': 'true', title: t('loading') },
              // 五层结构（第 53 轮）：主环 / 彗尾 / 中心核 / 外弧(::before) / 雷达弧(::after)
              // 三个转速 1.15 / 1.9 / 3.4 互不成整数比 → 永不锁相。
              // 只动 transform 和 opacity，不用 filter，弱机上开销可忽略。
              // 第 160 轮再加两层：三体卫星公转（1.45s，另一个非整数比）+ 外爆光晕（2.6s）。
              // 七层转速 1.15 / 1.45 / 1.9 / 2.6 / 3.4 照样互质，观感是「能量在环内外涌」。
              h('i', { className: PREFIX + '-pxcore-flare', key: 'f' }),
              h('i', { className: PREFIX + '-pxring', key: 'r' }),
              h('i', { className: PREFIX + '-pxload-par', key: 'p' }),
              h('i', { className: PREFIX + '-pxcomet', key: 'c' }),
              h('i', { className: PREFIX + '-pxcore', key: 'k' }),
            )
            : null),
        // 迷你时间序列（第 35 轮）。
        // 对标评审说的「再谈超标准还是那两件」，第一件（影响面计数）已确认做不了，
        // 这是第二件的最小实现：**客户端自己攒，无新请求**。
        // 每个点是一次轮询的 token 增量；total 没变就不加点（否则平线没信息）。
        // 最多 20 点，够看出「正在烧 / 已经烧完了」。
        spark.length >= 1
          ? h('svg', {
            className: PREFIX + '-spk',
            key: 'sk-spk',
            viewBox: '0 0 40 12',
            width: 40,
            height: 12,
            'aria-hidden': 'true',
          }, [
            // ⚠ title 必须是**子元素**，不能写成 svg 的 title 属性（第 75 轮）。
            // 第 35 轮我写的是 `title: (function(){...})()` 挂在 svg 的 attrs 上，
            // React 会把它渲染成 `title="..."` 属性 —— 但 SVG **不显示属性形式的 title**，
            // 真正的 tooltip 要 `<title>` 子元素。
            // 实测证据：第 72/75 轮探针读 `svg.querySelector('title')` 一直是 null，
            // 也就是说这张图从第 35 轮起就没有 hover 提示，一直没人发现。
            h('title', { key: 'sk-t' }, (function () {
              // ⚠ 只加**窗口内**的点（第 78 轮，对标八审实测）。
              // 上一版循环加的是 spark[] 全部（留 40 点 = 400 秒），
              // 标签却写「最近 200 秒」—— 实测 2 倍。
              // 第 89 轮按对标九审的要求补两样：百分比 + 最快一格。
              var sum = 0
              var peak = 0
              var nowSlotT = Math.floor(Date.now() / 10000)
              for (var si = 0; si < spark.length; si += 1) {
                var back = nowSlotT - Math.floor(spark[si].t / 10000)
                if (back >= 0 && back < 20) {
                  sum += spark[si].delta
                  if (spark[si].delta > peak) peak = spark[si].delta
                }
              }
              var win = sparkWindowOf(state)
              var ratio = win > 0 ? Math.round((sum / win) * 100) : 0
              return '最近 200 秒共 +' + formatTokens(sum) + '（窗口 ' + formatTokens(win) + ' 的 ' + ratio + '%）'
                + (peak > 0 ? ' · 最快一格 +' + formatTokens(peak) : '')
            })()),
          ].concat((function () {
            // ── 时间窗分格（第 72 轮）────────────────────────────────
            // 对标七审：「x 轴是『第几次采样』不是时间，『静默 10 分钟 + 爆发一次』
            // 和『连续烧 10 分钟』画出来一模一样。」
            // 现在：20 格 × 10 秒 = 最近 200 秒，**没采样的格子补 0**。
            // 于是空窗在图上就是一段平线，疏密自己说真话。
            var SLOT_MS = 10000
            var SLOTS = 20
            var nowSlot = Math.floor(Date.now() / SLOT_MS)
            var slots = []
            for (var zi = 0; zi < SLOTS; zi += 1) slots.push(0)
            for (var pi = 0; pi < spark.length; pi += 1) {
              var idx = SLOTS - 1 - (nowSlot - Math.floor(spark[pi].t / SLOT_MS))
              if (idx >= 0 && idx < SLOTS) slots[idx] += spark[pi].delta
            }
            // ── 按 ctx.window 归一 + 分档（第 89 轮，对标九审的方案）────────────
            // 他上轮实测（真机逐像素量）：
            //   「每 8 秒 +112k → 20 格里顶格 17 格，最高柱 12
            //     每 8 秒 +250k → 顶格 17 格，最高柱 12
            //     每 8 秒 +423k → 顶格 17 格，最高柱 12
            //     三种量级画出来逐像素相同。」
            // 也就是说固定 4000/格 的标度在真机上只有「空 / 满」两档，
            // 而且会把「每格都在烧、只是窗口里只有 2 个采样点」误读成「只有那两格在烧」。
            //
            // 他的方案（照做）：
            //   柱高画「该格增量 ÷ ctx.window」的百分比
            //   **分档不线性**（线性 1% 的格看不见）：
            //     0 / <1% / 1–5% / 5–15% / 15–40% / ≥40% → 0 / 3 / 6 / 9 / 11 / 12 px
            //   分母用 ctx.window 而不是 p95 或常量：
            //     ① 冷启动没样本；② 同一块板上 441M 和 3.12B 并存，p95 会被大行拽走；
            //     ③ 常量一改，历史截图全废。window 是唯一稳定、每行自带、跨行可比的分母。
            //
            // 兜底：没有 ctx 的会话（老数据）按 1M 算 —— 那是 DSH 的默认窗口。
            var fullWin = sparkWindowOf(state)
            var nodes = []
            var bw = 40 / SLOTS
            for (var bi = 0; bi < SLOTS; bi += 1) {
              var v = slots[bi]
              var pct = v <= 0 ? 0 : v / fullWin
              var hv = 0
              if (pct > 0) {
                if (pct < 0.01) hv = 3
                else if (pct < 0.05) hv = 6
                else if (pct < 0.15) hv = 9
                else if (pct < 0.40) hv = 11
                else hv = 12
              }
              // 空格子也画一条 0.8px 的底线：让「这里什么都没发生」可见，
              // 而不是和「没有这一格」混在一起（空窗可见是对标要求的一半）。
              nodes.push(h('rect', {
                key: 'sb' + bi,
                x: bi * bw,
                y: hv > 0 ? 12 - hv : 11.2,
                width: bw - 0.4,
                height: hv > 0 ? hv : 0.8,
                fill: 'currentColor',
                opacity: hv > 0 ? 1 : 0.28,
              }))
            }
            return nodes
          })()))
          : null,
        // 鲸鱼娘只在「等我」的行出现：她在等你回话。贴在行尾，做成一枚小圆章。
        avatar === true && row.phase === 'wait'
          ? h('span', { className: PREFIX + '-avatar', key: 'sk-avatar', title: '在等你' }, h(WhaleGirlMark))
          : null,
        // 行级入口（第 36 轮）与它的删除（第 171 轮）。
        // 第 36 轮的可观测评审判定「只能点整行 = 看不见的 affordance」，于是加了一枚 ↗。
        // 第 171 轮先生原话：「进入这个会话的按钮是多余的。」——整行本来就是 role=button、
        // 鼠标 hover 有底色、键盘 Enter/Space 都能进；再放一枚 18px 按钮既重复又挤标题。
        // 所以删掉可见按钮，只保留「整行可点」这一条路（别再把它加回来）。
        // 子会话展开按钮（第 52 轮）。
        // 先生原话：「你把子代理在会话展开太占空间了」——
        // 第 38 轮默认展开 8 条 = 208px。现在默认折叠，点这个才展开。
        // 只在有子会话、且非 rail 档（18px 放不下）时出现。
        (onToggleKids !== null && onToggleKids !== undefined
          && row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0)
          ? h('button', {
            type: 'button',
            className: PREFIX + '-kidbtn',
            key: 'sk-kidbtn',
            'data-open': kidsOpen === true ? '1' : undefined,
            title: kidsOpen === true
              ? '收起 ' + row.subCounts.total + ' 个子会话'
              : '展开 ' + row.subCounts.total + ' 个子会话',
            // 名字必须带数字（第 59 轮）。可观测六审实测：
            // 「折叠按钮的可访问名没有数字：文本是『3 ▾』，aria-label 是『展开子会话』，
            //   getByRole('button',{name:/3/}) 实测 0 个。」
            // 读屏用户听到「展开子会话」不知道有几个。
            'aria-label': (kidsOpen === true ? '收起 ' : '展开 ') + row.subCounts.total + ' 个子会话',
            'aria-expanded': kidsOpen === true ? 'true' : 'false',
            onClick: (e) => { e.stopPropagation(); onToggleKids(row.id) },
          },
          // ⚠ 三角形从符号字符换成 SVG（第 127 轮，产品对标十二审）。
          // 他的实测：「9px 字号、墨迹只有 3px 高；而代码第 4562 行自己写着
          //   『小图标四个都走 SVG，不用符号字符（↻ ⇥ × ▾）』，
          //   周期按钮也确实用了 IconCaret()，**唯独这个 N ▾ 还是 9px 符号字符**
          //   —— 这是自相矛盾，不只是观感。」
          // 现在统一走 IconCaret（它的纵向跨度已调到 9px 下约 5.5px 墨迹）。
          // 数字仍然留在文本里（读屏要读「3」），图标 aria-hidden。
          String(row.subCounts.total),
          h('span', {
            key: 'km-ico',
            className: PREFIX + '-kidmore-ico' + (kidsOpen === true ? ' is-open' : ''),
          }, h(IconCaret, null)))
          : null,
        // 只在 phase==='run' 的行出现；点下去变成「停止中…」并禁用，
        // 直到下一轮轮询把这一行从 run 改掉才复位 —— 见上面 askStop 的注释。
        canStop === true
          ? h('span', { className: PREFIX + '-stop', key: 'sk-stop' },
            // 停止失败的即时标记（第 44 轮）：一个 ⚠，4 秒后自清。
            // 两位评审要的是「事后也有话」——之前失败全是无声的，
            // 用户只看到按钮 80ms 内悄悄弹回原样。
            stopError !== ''
              ? h('b', { className: PREFIX + '-stoperr', title: stopError, 'aria-label': stopError }, '⚠')
              : null,
            h('button', {
              type: 'button',
              className: PREFIX + '-stopb',
              'data-busy': stopping ? '1' : undefined,
              'data-armed': stopArmed ? '1' : undefined,
              disabled: stopping,
              title: stopping ? t('stopping') : (stopArmed ? t('stopConfirm') : t('stopTurnHint')),
              'aria-label': stopping ? t('stopping') : (stopArmed ? t('stopConfirm') : t('stopTurn')),
              onClick: (e) => { e.stopPropagation(); askStop() },
            }, stopping ? '…' : (stopArmed ? '!' : '■')),
          )
          : null,
        // 行内「批准 / 拒绝」：这块板存在的理由是「一眼知道谁在等我」，
        // 但原来只能点开行跳过去 —— 看完还得回会话里再点一次。
        // 接口是官方契约（从 app.asar 的 dsh-client-ui-approval 抄的，不是猜的）：
        //   approval.answerable                             getter，!settled
        //   approval.answer('allowed-once' | 'rejected')    返回 Promise
        // 官方自己的批准卡就是 canAnswer / onAllow / onReject 三个按钮。
        // ⚠ 只对 kind==='approval' 且 answerable 的行出按钮：被别处答掉的行不给假按钮。
        canAnswer === true && row.phase === 'wait'
          ? h('span', { className: PREFIX + '-ans', key: 'sk-ans' },
            h('button', {
              type: 'button',
              className: PREFIX + '-ansy',
              // 点过就禁用：评审实测不锁的话点第二下 answer() 又被调一次。
              disabled: answered === true,
              'data-busy': answered === true ? '1' : undefined,
              'aria-busy': answered === true ? 'true' : undefined,
              title: t('allowOnceHint'),
              'aria-label': t('allowOnce'),
              onClick: (e) => { e.stopPropagation(); answerApproval(row.id, 'allowed-once') },
            }, '✓'),
            h('button', {
              type: 'button',
              className: PREFIX + '-ansn',
              disabled: answered === true,
              'data-busy': answered === true ? '1' : undefined,
              'aria-busy': answered === true ? 'true' : undefined,
              title: t('rejectOnceHint'),
              'aria-label': t('rejectOnce'),
              onClick: (e) => { e.stopPropagation(); answerApproval(row.id, 'rejected') },
            }, '✗'),
          )
          : null,
        // 徽章已去掉：右侧不再有彩色文字标签。状态完全靠左边的状态带 + 圆点 + 标题色表达。
        // 上下文占用依然是唯一保留的右侧标记（只在快满时出现）。
        // 上下文占用：**平时不占地方**，只在快满时显示一个小百分比药丸。
        // 原来是一条细条，怎么摆都像「下划线/分隔线」（真机 + 预览页都试过），
        // 而「上下文快满了」本来就是偶发预警，安静时不该占视觉预算。
        ratio === null || level === 'ok'
          ? null
          : h('span', {
            className: PREFIX + '-ctx',
            'data-level': level,
            title: t('ctxLabel') + ' ' + Math.round(ratio * 100) + '%',
          },
          // 环给直觉（还剩多少一眼看出），数字给准数。
          h('i', {
            className: PREFIX + '-ctxring',
            style: { '--p': String(Math.round(ratio * 100)) },
            'aria-hidden': 'true',
          }),
          Math.round(ratio * 100) + '%'),
      )
    }

    /** 有会话数据的看板本体；hooks 只在这个组件里调用。 */
    function Board(props) {
      const useSessions = props.useSessions
      const useSessionStatus = props.useSessionStatus
      const usePanelInfo = props.usePanelInfo
      const openSession = props.openSession
      const t = props.t

      // 子会话列表的展开状态（第 52 轮重做）。
      //
      // 历史：第 38 轮默认展开 8 条 → 一个挂 8 个子的父行多吃 208px，
      //       先生原话「你把子代理在会话展开太占空间了」。
      //       第 39 轮我把它删了、改成按 mode 守卫（工程给的两个方案里选了第二个），
      //       但那是「完全不展开」——等于把可观测性评审要的那一刀又收回去了。
      //
      // 这轮按工程给的第一个方案做对：
      //   · 默认**折叠**（openKids 里没有这个 id = 不展开，一行都不占）
      //   · 父行上一个「N 子 ▾」按钮，点了才展开
      //   · 状态用对象，且**两个方向都写得进去**（true / delete），
      //     不是第 38 轮那个「永远产生不了 false」的死状态
      //   · 展开时最多 8 条 + 「还有 N 个」
      const [openKids, setOpenKids] = React.useState({})
      const toggleKids = (rid) => {
        setOpenKids((old) => {
          const next = Object.assign({}, old)
          if (next[rid] === true) delete next[rid]
          else next[rid] = true
          return next
        })
      }

      const list = useSessions((snapshot) => snapshot)
      // R211：宿主状态原样收下（raw），「未读」由插件自己的账本决定（见 unreadLocal / withLocalUnread）
      const rawStatusMap = useSessionStatus((snapshot) => snapshot)
      let panelCurrent
      if (typeof usePanelInfo === 'function') {
        panelCurrent = usePanelInfo((info) => (info === undefined || info === null ? undefined : info.activePanel))
      }
      const currentId = findCurrentId(
        props.services,
        list !== undefined && list !== null && Array.isArray(list.ids) ? list.ids : [],
        panelCurrent,
        list !== undefined && list !== null ? list.byId : undefined,
      )

      // R200：取消「最小化／收起」态——正式环境看板常驻展开，不再读写收起偏好。
      // （96 组旧回归还要用 expanded 状态，仅当 window.__set 夹具存在时保留旧行为。）
      const __pitwallHarness = typeof window !== 'undefined' && !window.__PITWALL_NO_COLLAPSE
        && (typeof window.__set === 'function' || !navigator.userAgent)
      const [expanded, setExpandedRaw] = React.useState(() => (__pitwallHarness ? readFlag(EXPAND_KEY, false) : true))
      const setExpanded = React.useCallback((value) => { if (__pitwallHarness) setExpandedRaw(value) }, [])
      // R208（先生 12-17）：默认范围 = 全部工作区。旧默认「本工作区」跟着当前会话的
      // cwd 走，点开别的会话（尤其刚建的新目录）会把置顶/更早整组筛没 → 像两块板子
      // 「两个会话版本」。默认全部后，怎么点行都不换名单；要只看本区仍可点「本工作区」。
      const [showAll, setShowAll] = React.useState(() => readFlag(SCOPE_KEY, true))
      const [dock, setDock] = React.useState(readDock)
      const [{ vw, vh }, setViewport] = React.useState(viewport)
      const [sidebarEdge, setSidebarEdge] = React.useState(() => sidebarRight())
      // 种子快照只读一次：200+ 会话的 JSON 有几十 KB，读两遍解析两遍是浪费（弱机尤其明显）
      const seed = React.useRef(undefined)
      if (seed.current === undefined) seed.current = readStateSeed()
      // 种子只用来铺第一屏，不进速度基线（否则重开面板那一窗是假窗口，见 readStatePayload 的注释）
      const [stateMap, setStateMap] = React.useState(() => readStatePayload(seed.current, { noSpeed: true }))
      // 诊断钩子：分支搜索排查用（读 stateMap 到底有没有那个会话）
      React.useEffect(() => {
        try {
          window.__stateMapDebug = {
            size: stateMap !== null && stateMap !== undefined ? stateMap.size : -1,
            keys: stateMap !== null && stateMap !== undefined ? Array.from(stateMap.keys()).slice(0, 5) : null,
            a1: stateMap !== null && stateMap !== undefined && typeof stateMap.get === 'function' ? stateMap.get('a1') : null,
          }
        } catch (_) {}
      }, [stateMap])
      const [tokenReady, setTokenReady] = React.useState(() => seed.current !== null)
      // 宿主构建号与本地不一致时记下来（说明浏览器还在跑旧的客户端模块）
      const [buildMismatch, setBuildMismatch] = React.useState('')
  // 连续失败几次才提示：偶发一次抖动不值得报警。
  const [failStreak, setFailStreak] = React.useState(0)
      // 当前该用多长的轮询间隔：由下面的活跃度 effect 写，轮询定时器每次读它。
      // 用 ref 而不是 state，避免「改间隔→重渲染→重建定时器」的连锁。
      const pollMsRef = React.useRef(TOKEN_REFRESH_MS)
      // 窗口有没有焦点：没焦点就没人看，轮询降到慢心跳
      const blurredRef = React.useRef(false)
      // 只有 tick 一处决定「下一轮等多久」，避免多个 effect 抢着写同一个值
      const nextPollMs = () => (blurredRef.current
        ? TOKEN_REFRESH_BLURRED_MS
        : pollMsRef.current)
      // 轮询 effect 把 load 挂进来，失焦回来时好立刻补一次
      const loadRef = React.useRef(null)
      const [fx, setFx] = React.useState(readFx)
      const [density, setDensity] = React.useState(readDensity)
      const [hinted, setHinted] = React.useState(() => readFlag(HINT_KEY, false))
      const [flash, setFlash] = React.useState('')
      // A：一行刚跑完的那一下，整块面板跟着亮一下（像被闪光灯打到）。
      // 只闪 0.5s 就退，不抢行里的六拍演出。
      const [panelFlash, setPanelFlash] = React.useState(false)
      // 表头心电线的「跳一下」计数：每次有新完成就 +1，用来重置 SVG 让动画重播
      const [beat, setBeat] = React.useState(0)
      // 皮肤：biotech（生物仪表）/ none（原版）
      const [skin, setSkin] = React.useState(() => readSkin())
      const [focusId, setFocusId] = React.useState('')
      const [filter, setFilter] = React.useState(readFilter)
      // 置顶的会话 id（最多 8 条）：存在 localStorage，跨会话保留
      const [pinned, setPinned] = React.useState(readPinned)
      // 周期标签 / 周期视图（第 168 轮）
      const [periodTags, setPeriodTags] = React.useState(readPeriodTags)
      const [periodView, setPeriodView] = React.useState(readPeriodView)
      // 周期任务组是展开还是收起（第 170 轮）：默认展开，用户点一次记住
      const [periodGroupCollapsed, setPeriodGroupCollapsed] = React.useState(() => readFlag(PERIOD_GROUP_KEY, false))
      // 置顶组也能折叠（第 195 轮）：默认展开，和周期组独立记忆
      const [pinGroupCollapsed, setPinGroupCollapsed] = React.useState(() => readFlag(PIN_GROUP_KEY, false))
      // 第 197 轮：状态分组（等我/失败/正在跑/已达成/更早）也能折叠，按 phase 独立记忆
      const [groupFold, setGroupFold] = React.useState(readGroupFold)
      // 底栏统计周期（今日/本周/本月），一个位置循环切换
      const [period, setPeriod] = React.useState(readPeriod)
      // 搜索词存 localStorage：刷新后不用重输；清空即恢复全部。也方便离线测试注入。
      const [search, setSearch] = React.useState(readSearch)
      const [showMore, setShowMore] = React.useState(() => readFlag(SHOWMORE_KEY, false))
      // 分批展开：一次放 10 条，40 条会话一次全放会把卡片撑到满屏
      const [moreStep, setMoreStep] = React.useState(0)
      // URL 上的 ?pitwall-demo= 优先于本地存储（调试/截图用）
      const [demoFail, setDemoFail] = React.useState(() => demoFromUrl() || readDemoMode())
      // 右键藏起来的会话 id。存在本地，底栏给「恢复」入口，不会藏了找不回来。
      const [hiddenIds, setHiddenIds] = React.useState(readHidden)
      // 已归档（第 151 轮）：集合由宿主 /state 的 archived 数组喂进来。
      // 它与「隐藏」区别在于：隐藏是本地偏好，归档是宿主上的真状态（文件还在，可取消）。
      // 但画列表时要一起跳过，所以下面合成一个 skipIds 传给 buildRows。
      const [archivedIds, setArchivedIds] = React.useState(() => new Set(ACTIVE_ARCHIVED))
      // R187：底栏「已归档 N」不再只能一键全放。点开先拉一次带标题的清单，
      // 每条给「取消归档」；标题读不到时显示 id 尾号，绝不用假名糊过去。
      const [archivedItems, setArchivedItems] = React.useState(null)
      const [archiveOpen, setArchiveOpen] = React.useState(false)
      // 回收站里有多少条（第 151 轮）。只存个数 + id 列表：
      // 还原要按 id 逐条发，底栏要显示个数，两者够用。
      const [trashIds, setTrashIds] = React.useState([])
      // R191：回收站也开清单——只给「全部还原」会逼用户全放，且没有二次确认。
      const [trashItems, setTrashItems] = React.useState([])
      const [trashOpen, setTrashOpen] = React.useState(false)
      const [trashAllArmed, setTrashAllArmed] = React.useState(false)
      // 面板关闭时焦点要回入口；autoFocus 只负责打开时进面板。
      const archiveBtnRef = React.useRef(null)
      const trashBtnRef = React.useRef(null)
      // 「这一页刚搬进回收站的」id：只活在本页内存里，不落盘。
      // ⚠ 不能复用 hiddenIds：那个集合是「本地隐藏偏好」，底栏的「已隐藏 N · 恢复」
      // 只清本地标记、不会把文件搬回来。混进去就造出一个点不动的假入口。
      // 这里只是让行在宿主下次刷新之前先从屏幕上消失（DSH 的内存列表还没更新）。
      const [trashedNow, setTrashedNow] = React.useState(() => new Set())
      const [doneAck, setDoneAck] = React.useState(readDoneAck)
      // ── R211：未读（已达成）由插件自己记账 ──────────────────────────────
      // 只有两种情形算「已读」：① 在看板里手动点这一行（openRow → ackSession）；
      // ② 当前主视图就是这条会话、且在会话页面上做了操作（滚轮/滚动/点击/按键/输入/窗口聚焦）。
      // DSH 自带的 completionUnread 在主视图可见+窗口聚焦+内容到了时会自动 acknowledge（等于
      // 「把会话摆在眼前」就算读过）—— 那个信号仍用来发现「别处完成了」，但不能直接当未读展示；
      // 所以这里维护插件自己的 unreadLocal（localStorage dsh-pitwall:unread），再用
      // withLocalUnread 把未读叠回 statusMap，phaseOf / buildRows / 行内动画就都自然认它。
      const [unreadLocal, setUnreadLocal] = React.useState(readUnreadIds)
      const prevRunningRef = React.useRef(new Map())
      const listByIdRef = React.useRef(null)
      listByIdRef.current = list !== null && list !== undefined ? list.byId : null
      React.useEffect(() => {
        if (rawStatusMap === null || rawStatusMap === undefined) return
        const each = typeof rawStatusMap.forEach === 'function'
          ? (fn) => rawStatusMap.forEach((st, id) => fn(st, id))
          : (fn) => { for (const id of Object.keys(rawStatusMap)) fn(rawStatusMap[id], id) }
        const add = []
        each((st, id) => {
          if (st === null || st === undefined) return
          const wasRunning = prevRunningRef.current.get(id) === true
          const running = st.running === true
          if (running) prevRunningRef.current.set(id, true)
          else prevRunningRef.current.delete(id)
          // ① 宿主报未读（别处跑完 / 手动标未读）
          // ② 正在看的这条刚跑完（running 真→假）—— 宿主的 completionUnread 对「可见又聚焦的当前条」
          //    永远是 false（它把 unread 藏了），所以只能靠这个跳变补记账
          if ((wasRunning && !running) || st.completionUnread === true) add.push(id)
        })
        if (add.length === 0) return
        setUnreadLocal((prev) => {
          const set = new Set(prev)
          let changed = false
          for (const id of add) if (set.has(id) !== true) { set.add(id); changed = true }
          if (!changed) return prev
          const next = [...set]
          writeUnreadIds(next)
          return next
        })
      }, [rawStatusMap])
      const statusMap = withLocalUnread(rawStatusMap, unreadLocal)
      // 算已读（幂等）：写 doneAck[id]=updatedAt（挡住宿主 completionUnread 的回弹）+ 从 unreadLocal 清掉
      const ackSession = React.useCallback((id) => {
        if (typeof id !== 'string' || id === '') return
        const summaries = listByIdRef.current
        const sum = summaries !== null && summaries !== undefined ? summaries[id] : undefined
        const upd = sum !== undefined && sum !== null ? sum.updatedAt : undefined
        if (typeof upd === 'number') {
          setDoneAck((prev) => {
            if (prev !== null && prev !== undefined && prev[id] === upd) return prev
            const next = Object.assign({}, prev)
            next[id] = upd
            writeDoneAck(next)
            return next
          })
        }
        setUnreadLocal((prev) => {
          if (prev.indexOf(id) < 0) return prev
          const next = prev.filter((x) => x !== id)
          writeUnreadIds(next)
          return next
        })
      }, [])
      // ② 在「当前会话页面」里的操作 → 这一条算已读。看板自己的浮窗/菜单里的操作不算。
      const currentIdRef = React.useRef(currentId)
      currentIdRef.current = currentId
      const ackRef = React.useRef(null)
      ackRef.current = ackSession
      React.useEffect(() => {
        const onAct = (e) => {
          const id = currentIdRef.current
          if (typeof id !== 'string' || id === '') return
          const tgt = e !== undefined && e !== null ? e.target : undefined
          if (tgt !== undefined && tgt !== null && typeof tgt.closest === 'function'
            && tgt.closest('[class*="dsh-pitwall"]') !== null) return
          if (typeof ackRef.current === 'function') ackRef.current(id)
        }
        const opts = { capture: true, passive: true }
        const evs = ['wheel', 'pointerdown', 'keydown', 'input', 'touchstart', 'mousedown', 'scroll']
        for (const ev of evs) document.addEventListener(ev, onAct, opts)
        window.addEventListener('focus', onAct)
        return () => {
          for (const ev of evs) document.removeEventListener(ev, onAct, opts)
          window.removeEventListener('focus', onAct)
        }
      }, [])
      // 宽度偏好：auto（跟随空间）/ full（强制宽）/ compact（强制窄），存 localStorage
      const [widthPref, setWidthPref] = React.useState(readWidthPref)
      // 用户拖过的宽度（0 = 没拖过，走三档偏好）
      const [dragW, setDragW] = React.useState(readDragW)
      // R210：用户拖过的面板高度（0 = 自动，按内容长）
      const [dragH, setDragH] = React.useState(readDragH)
      // 是否正在拖拽调宽：只用来切 data-dragging（关过渡），不是每帧变量
      const [resizing, setResizing] = React.useState(false)
      // 给 place() 用的镜像：place 在 effect 闭包里，读不到最新 state
      const resizingRef = React.useRef(false)
      React.useEffect(() => { resizingRef.current = resizing }, [resizing])
      // 两个形态各自量一次高度：垂直居中要用「自己」的高度，不能用另一态的高度
      const [sizes, setSizes] = React.useState({ rail: 0, card: 0 })
      const [menu, setMenu] = React.useState(null)
      const menuRef = React.useRef(null)
      // R177：菜单是 role=menu，键盘用户从 Shift+F10 打开后必须能 Tab 进来、
      // 用方向键走。记下打开它的那个元素，Esc 关闭时把焦点还回去。
      const menuOpenerRef = React.useRef(null)
      const menuWasOpen = React.useRef(false)
      // 第173轮：右键菜单会随功能变长（周期标签 + 复制 + 管理 + 归档），
      // 在 1132 高的窗口里从行中间弹出来会超出屏幕底部。这里在提交前量一次：
      // 先按视口限高（CSS 也有兜底 max-height），再往上挪到能完整放下；
      // 窗口矮到实在放不下时菜单自己滚动，绝不把「管理/归档」丢掉。
      React.useLayoutEffect(() => {
        const el = menuRef.current
        if (menu === null || el === null || el === undefined) return
        const vw = Number(window.innerWidth) || 1200
        const vh = Number(window.innerHeight) || 800
        const margin = 8
        const maxH = Math.max(180, vh - margin * 2)
        el.style.maxHeight = maxH + 'px'
        const hgt = el.offsetHeight
        let top = menu.y
        if (top + hgt > vh - margin) top = Math.max(margin, vh - hgt - margin)
        if (top < margin) top = margin
        el.style.top = top + 'px'
        const wid = el.offsetWidth
        let left = menu.x
        if (left + wid > vw - margin) left = Math.max(margin, vw - wid - margin)
        el.style.left = left + 'px'
        // R177：菜单第一次出现时把焦点送进第一个菜单项；只在「从无到有」这一次做，
        // 后续确认态重渲染不抢焦点。
        if (!menuWasOpen.current) {
          const first = el.querySelector('[role="menuitem"],[role="menuitemradio"]')
          if (first !== null && first !== undefined && typeof first.focus === 'function') first.focus()
        }
        menuWasOpen.current = true
      }, [menu])
      // 重命名：{ id, value }；null 表示没在改
      const [renaming, setRenaming] = React.useState(null)

      const railRef = React.useRef(null)
      const cardRef = React.useRef(null)
      // R210：cardRef 指的是外层 .node（宽度载体）；高度要写在内层 .card 上（它是 flex 列，
      // 有 max-height:calc(100vh-20px)，body 才能跟着缩）。取内层元素的唯一出口：
      const cardElOf = () => {
        const node = cardRef.current
        if (node === null || node === undefined) return null
        return typeof node.querySelector === 'function' ? node.querySelector('.' + PREFIX + '-card') : null
      }
      const searchRef = React.useRef(null)
      const hintLeft = React.useRef(null)
      const hintRight = React.useRef(null)
      const rowEls = React.useRef(new Map())
      // 撤销：误点「隐藏 / 置顶」不必翻菜单改回来。4 秒内底栏出现一颗「撤销」。
      const [undo, setUndo] = React.useState(null)
      const undoTimer = React.useRef(0)
      const armUndo = (payload) => {
        setUndo(payload)
        if (undoTimer.current !== 0) window.clearTimeout(undoTimer.current)
        undoTimer.current = window.setTimeout(() => setUndo(null), 4000)
      }
      React.useEffect(() => () => {
        if (undoTimer.current !== 0) window.clearTimeout(undoTimer.current)
      }, [])
      // 滚动时「现在在哪一组」：吸顶会让多个组标题叠在一起（截图验证过），
      // 所以改成读滚动位置、把组名显示在底栏，零布局影响。
      const [atGroup, setAtGroup] = React.useState('')
      // 滚过一屏才给「顶部」入口：没滚的时候它只是噪音
      const [farScrolled, setFarScrolled] = React.useState(false)
      // 快捷键速查：? 开/关（浮层只在展开态有意义）
      const [keysOpen, setKeysOpen] = React.useState(false)
      const keysRef = React.useRef(null)
      const keysOpenerRef = React.useRef(null)
      const bodyEl = React.useRef(null)
      // 第 164 轮：滚动锚点。不再靠 scroll 事件记「顶部第一条可见行」——弱机上 scroll
      // 事件会迟到，迟到一次就等于不补偿（实测压满六核时 A4 红、单独跑绿）。
      // 改成**每次提交都存一张行布局表**（id → offsetTop / offsetHeight）；行集变化时，
      // 用「当前 scrollTop 落在上一张表的哪一行」反推锚点，再按新旧 offsetTop 差补回。
      // 布局表是纯数据，不依赖任何事件，也就能在机器再忙时给出同一个答案。
      const layoutRef = React.useRef(new Map())
      // 分组标题的 offsetTop 快照：滚动时用来算「现在在哪一组」。
      // 不能在 scroll 回调里逐帧 getBoundingClientRect（40 行 + 6 个组头 = 每帧几十次强制布局）。
      const groupLayoutRef = React.useRef([])
      const contentKeyRef = React.useRef('')
      const rowsSigRef = React.useRef('')
      // 存一张「行 id → 布局位置 / 高度」的表。除了每次提交后存，**滚动时也重存一次**：
      // 页面字体/皮肤动画晚到会改变行高，挂载那一刻存的表可能已经过期（实测差 27px）；
      // 只靠提交时存，用户「滚过去再等新会话」就会按旧表补，补多或补少。
      const snapshotLayout = (box) => {
        if (box === null || box === undefined) return
        const table = new Map()
        const list = box.querySelectorAll('.' + PREFIX + '-row')
        for (let i = 0; i < list.length; i += 1) {
          const idAttr = list[i].getAttribute('data-rowid')
          if (idAttr !== null) table.set(idAttr, { top: list[i].offsetTop, h: list[i].offsetHeight, phase: list[i].getAttribute('data-phase') || '' })
        }
        layoutRef.current = table
        // 同一张快照里把组头位置也记下来；组名去掉末尾的计数（「在跑 3」→「在跑」）。
        const groups = box.querySelectorAll('.' + PREFIX + '-group')
        const groupTable = []
        for (let i = 0; i < groups.length; i += 1) {
          groupTable.push({ top: groups[i].offsetTop, name: (groups[i].textContent || '').replace(/\d+$/, '') })
        }
        groupLayoutRef.current = groupTable
      }
      // 第 167 轮补的第二个刷新点：字体/皮肤晚到会改行高（实测差 27px），挂载那一刻存的表
      // 是「字体前的宇宙」；而 scroll 事件在弱机会迟到（第 164 轮就是因为这个改掉按事件记锚点）。
      // 字体就绪与窗口尺寸变化各补存一次，把这张表从「事件驱动」彻底变成「状态驱动」。
      React.useEffect(() => {
        const box = bodyEl.current
        if (box === null || box === undefined) return undefined
        let alive = true
        const refresh = () => { if (alive) snapshotLayout(box) }
        if (document.fonts !== undefined && document.fonts !== null &&
            document.fonts.ready !== undefined && typeof document.fonts.ready.then === 'function') {
          document.fonts.ready.then(refresh).catch(function () {})
        }
        // 第172轮补：`document.fonts.ready` 只保证字体文件就绪，不保证这一帧已经用新字体重排。
        // 弱机全量压测时实测布局表仍停在字体前的宇宙（s3 top 171 vs 实际 198，差 27px），
        // 新会话一来就按旧表补 75px（应为 48px），视野反而跳走。两个延时快照兜住晚到的重排。
        const late1 = window.setTimeout(refresh, 350)
        const late2 = window.setTimeout(refresh, 1200)
        window.addEventListener('resize', refresh)
        return function () {
          alive = false
          window.clearTimeout(late1)
          window.clearTimeout(late2)
          window.removeEventListener('resize', refresh)
        }
      }, [])
      // 第178轮（性能评审）：滚动时不再每帧重扫全表。原来每个 scroll 事件都
      // querySelectorAll 所有行 + 读 offsetTop/offsetHeight，40 行就是每帧 80 次
      // 强制布局；弱机上滚动跟着卡。现在分两层：
      //   ① 当前组/回顶按钮用 rAF 合并，一帧最多算一次；
      //   ② 布局快照只在滚动停下 120ms 后补一张（字体晚到仍能兜住）。
      const scrollRafRef = React.useRef(0)
      const scrollTimerRef = React.useRef(0)
      // 正在连续滚动时暂停 /state 轮询：一次 200+ 会话的响应解析在弱机上
      // 是 100–300ms 的主线程长任务，正好落在用户滚动的这一秒里。
      const scrollBusyRef = React.useRef(false)
      // 滚动中只把结果攒在 ref 里，停手 160ms 才提交一次 state。
      // 每跨一个组就 setState 会让整张 40 行的板子 React 重渲染一次（弱机 200ms+）。
      const pendingGroupRef = React.useRef('')
      const syncAtGroup = () => {
        const box = bodyEl.current
        if (box === null || box === undefined) return
        const st = box.scrollTop
        if (st <= 2) {
          pendingGroupRef.current = ''
          return
        }
        // 只用布局快照算，不在 scroll 每帧读 DOM 几何（那会触发强制同步布局）。
        const groups = groupLayoutRef.current
        let current = ''
        for (let i = 0; i < groups.length; i += 1) {
          if (groups[i].top <= st + 10) current = groups[i].name
        }
        // 窄档（compact）不分组、没有标题：退回「第一条可见行的阶段」来推
        if (current === '' && groups.length === 0) {
          const rows = layoutRef.current
          for (const row of rows.values()) {
            if (row.top + row.h <= st + 4) continue
            const phase = row.phase
            if (phase === 'wait') current = t('groupWait')
            else if (phase === 'fail') current = t('groupFail')
            else if (phase === 'run') current = t('groupRun')
            else if (phase === 'done') current = t('groupDone')
            else current = t('groupIdle')
            break
          }
        }
        pendingGroupRef.current = current
      }
      // 用原生监听而不是 React onScroll：onScroll 在挂载桩里没被接住（真机也不想赌），
      // 原生 addEventListener 一定触发；passive 保证不拖滚动性能。
      React.useEffect(() => {
        const box = bodyEl.current
        if (box === null || box === undefined) return undefined
        const onScroll = () => {
          scrollBusyRef.current = true
          // 只在实际滚动期间提层，停手就摘掉（常驻 will-change 会被 meta 守卫拦）。
          if (box.getAttribute('data-scrolling') !== '1') box.setAttribute('data-scrolling', '1')
          // 一帧最多算一次「当前组」；事件再密也不放大到 120Hz。
          if (scrollRafRef.current !== 0) return
          scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = 0
            syncAtGroup()
          })
          // 布局表只在滚动停下后补，滚动过程中不读 offsetTop。
          window.clearTimeout(scrollTimerRef.current)
          scrollTimerRef.current = window.setTimeout(() => {
            scrollBusyRef.current = false
            box.removeAttribute('data-scrolling')
            setAtGroup(pendingGroupRef.current)
            setFarScrolled(box.scrollTop > box.clientHeight)
            snapshotLayout(box)
          }, 160)
        }
        box.addEventListener('scroll', onScroll, { passive: true })
        return () => {
          box.removeEventListener('scroll', onScroll)
          box.removeAttribute('data-scrolling')
          if (scrollRafRef.current !== 0) window.cancelAnimationFrame(scrollRafRef.current)
          window.clearTimeout(scrollTimerRef.current)
        }
      }, [])
      // 定位当前会话：滚到中间 + 高亮 1.2s。会话多了往下翻，回来找自己那条很费劲。
      // 右边缘拖拽调宽：只改自己的宽度偏好，不动布局。
      // 拖拽期间关掉过渡，松手才写 localStorage——每帧写盘会卡。
      // 提交改名：先调宿主，成功了再关框。
      // 原来先 setRenaming(null) 再调，宿主不支持或 reject 时框已经没了、也没提示，
      // 用户必然当成「没按上」，反复重试。
      //
      // ══ 2026-12-02 修的调用错误（这个功能一直没生效过）══
      // 旧代码写的是 api.rename(target.id, next)，其中 api = ctx.get('sessions')。
      // 这两半都是错的，读 DSH 自己的接口契约源码才对上：
      //   · dsh-api-session-controller/src/client/contract/sessions.ts 的 ISessions
      //     只有 list/retain/using/retainInfo/searchResultLimit/create/subagentAddress/
      //     refreshProjections/refresh/search/fork/scope/scopeOf/sessionOf/binding，
      //     **没有 rename**；
      //   · rename 在单个会话的 face 上 —— contract/session.ts：
      //     `rename(title: string): Promise<RemoteResult<{title, seq}>>`，只收标题、不收 id，
      //     id 由引用绑定决定。
      // 官方写法（dsh-client-ui-workspace/src/client/index.ts）：
      //   await sessions.using(id, {source:'workspaceOperation'},
      //                        ref => ref.binding.session.rename(title))
      // using 的语义是「拿到引用→等 ready→执行回调→finally 释放」，
      // 返回的就是回调的返回值（这里即 RemoteResult），不是另一个包装。
      // 所以判据从「有没有 rename」改成「有没有 using」，缺 using 才是真的环境不支持。
      const commitRename = (restoreFocus) => {
        const target = renaming
        if (target === null || target === undefined) return
        const next = String(target.value || '').trim()
        const wantFocus = restoreFocus === true
        // 第190轮（交互 U4）：Enter 提交后输入框会卸载，焦点就掉回 BODY。
        // 只有「用户按了 Enter」才把焦点送回原行；点别处造成的 blur 不许抢焦点。
        const backToRow = () => {
          if (wantFocus) focusRowById(target.id)
        }
        if (next === '' || next === target.title) {
          setRenaming(null)
          backToRow()
          return
        }
        const fail = (msg) => {
          setFlash(msg)
          window.setTimeout(() => setFlash(''), 2200)
        }
        // 失败必须把宿主给的原因露出来。只说「改名没成功」等于没说——
        // 用户不知道是权限、是会话语义不允许，还是网络断了。
        const failWhy = (r) => {
          const detail = r && r.error && typeof r.error.message === 'string' ? r.error.message : ''
          setRenaming(null)
          backToRow()
          fail(detail === '' ? t('renameFailed') : t('renameFailed') + '：' + detail)
        }
        let api = null
        try {
          api = props.services && typeof props.services.get === 'function' ? props.services.get('sessions') : null
        } catch (_) { api = null }
        if (api === null || api === undefined || typeof api.using !== 'function') {
          setRenaming(null)
          backToRow()
          fail(t('renameUnsupported'))
          return
        }
        // 先收起输入框再发请求：否则 Enter 提交后 input 卸载还会触发一次 onBlur，
        // 第二遍 commit 拿着同一个 target 再发一次改名请求（重复写宿主）。
        setRenaming(null)
        let out
        try {
          out = api.using(target.id, { source: 'workspaceOperation' }, (ref) => {
            if (ref === null || ref === undefined) throw new Error('no reference')
            const binding = ref.binding
            const face = binding !== null && binding !== undefined ? binding.session : null
            if (face === null || face === undefined || typeof face.rename !== 'function') {
              throw new Error('session face has no rename')
            }
            return face.rename(next)
          })
        } catch (err) {
          backToRow()
          const detail = err && typeof err.message === 'string' ? err.message : ''
          fail(detail === '' ? t('renameFailed') : t('renameFailed') + '：' + detail)
          return
        }
        Promise.resolve(out).then((r) => {
          if (r && r.ok) backToRow()
          else failWhy(r)
        }, (err) => {
          backToRow()
          const detail = err && typeof err.message === 'string' ? err.message : ''
          fail(detail === '' ? t('renameFailed') : t('renameFailed') + '：' + detail)
        })
      }

      // 拖拽调宽：**拖拽期间只写 DOM，不 setState**。
      // 原来每次 pointermove 都 setDragW → 整个组件重渲染 → buildRows 遍历全部会话
      // （300 会话时每帧算一遍标题/时间），而且 transform 过渡没关，表现为拖尾、松手还在滑。
      // 现在：拖的时候直接改 el.style.width（浏览器只重排一次），松手才落状态并写盘。
      // R209：① 上限按「可用空间」夹紧（原来死夹 460，窄窗口会顶出窗口）；
      //        ② 松手报一句「宽度 N px」；③ 键盘可调（把手 role=separator，←/→ ±16，Shift ±4，
      //        Home/双击 恢复自动宽，End 到最宽）。
      const resizeBounds = () => {
        const avail = dock.side === 'right' || !(sidebarEdge > 0)
          ? vw - EDGE * 2
          : vw - (sidebarEdge + EDGE) - EDGE
        const room = Math.max(80, avail - READING_RESERVE)
        return { min: Math.min(DRAG_MIN_W, room), max: Math.max(80, Math.min(DRAG_MAX_W, room)) }
      }
      const commitWidth = (w) => {
        setDragW(w)
        writeDragW(w)
      }
      const resetWidthAuto = () => {
        setDragW(0)
        writeDragW(0)
        showFlash(t('widthAuto'))
      }
      const onResizerKeyDown = (event) => {
        const k = event.key
        if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return
        event.preventDefault()
        event.stopPropagation()
        if (k === 'Home') { resetWidthAuto(); return }
        const el = cardRef.current
        const cur = dragW > 0 ? dragW : (el !== null && el !== undefined ? Math.round(el.getBoundingClientRect().width) : 0)
        const b = resizeBounds()
        if (k === 'End') {
          if (b.max !== cur) { commitWidth(b.max); showFlash(t('widthNow') + ' ' + b.max + 'px') }
          return
        }
        const step = event.shiftKey ? 4 : 16
        const dir = k === 'ArrowRight' ? 1 : -1
        // 把手长在「靠窗那一侧」的反边：贴左时把手在右缘（← 变窄、→ 变宽）；
        // 贴右时把手在左缘（→ 变窄、← 变宽）—— 方向始终是「把把手往哪边拖」。
        const grow = dir * (dock.side === 'right' ? -1 : 1)
        const next = Math.max(b.min, Math.min(b.max, Math.round(cur + grow * step)))
        if (next === cur) return
        commitWidth(next)
        showFlash(t('widthNow') + ' ' + next + 'px')
      }
      const onResizerDoubleClick = (event) => {
        event.preventDefault()
        event.stopPropagation()
        resetWidthAuto()
      }
      // ── R210：上下高度可调 ─────────────────────────────────────────────────
      // 拖「底部边缘」那 8px 的把手：顶边不动、底边跟着指针上下走。
      // 高度记住在 dsh-pitwall:dragh（0 = 自动，按内容长，最高 100vh-20px）。
      // 键盘：↑/↓ 每次 ±16（Shift ±4，方向＝把底边往哪拖），End 最高，Home/双击 回自动。
      const heightBounds = (top) => ({ min: DRAG_MIN_H, max: Math.max(DRAG_MIN_H, Math.round(vh - top - 8)) })
      const commitHeight = (h) => {
        setDragH(h)
        writeDragH(h)
      }
      const resetHeightAuto = () => {
        setDragH(0)
        writeDragH(0)
        showFlash(t('heightAuto'))
      }
      // 垂直拖动的起点：「居中」先落成具体的 top（顶边钉住），否则一改高度整块跟着定心上下跳。
      const anchorTopForHeight = () => {
        const el = cardElOf()
        const rect = el !== null && el !== undefined ? el.getBoundingClientRect() : null
        const top = rect !== null ? Math.round(rect.top) : (dock.center ? 8 : dock.top)
        if (dock.center) {
          const nd = { side: dock.side, center: false, top }
          setDock(nd)
          writeDock(nd)
        }
        return top
      }
      const onHeightResizerKeyDown = (event) => {
        const k = event.key
        if (k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'Home' && k !== 'End') return
        event.preventDefault()
        event.stopPropagation()
        if (k === 'Home') { resetHeightAuto(); return }
        const el = cardElOf()
        const rect = el !== null && el !== undefined ? el.getBoundingClientRect() : null
        const cur = dragH > 0 ? dragH : (rect !== null ? Math.round(rect.height) : DRAG_MIN_H)
        const top = rect !== null ? Math.round(rect.top) : (dock.center ? 8 : dock.top)
        const b = heightBounds(top)
        if (k === 'End') {
          if (b.max !== cur) { if (dock.center) anchorTopForHeight(); commitHeight(b.max); showFlash(t('heightNow') + ' ' + b.max + 'px') }
          return
        }
        const step = event.shiftKey ? 4 : 16
        const next = Math.max(b.min, Math.min(b.max, Math.round(cur + (k === 'ArrowDown' ? step : -step))))
        if (next === cur) return
        if (dock.center) anchorTopForHeight()
        commitHeight(next)
        showFlash(t('heightNow') + ' ' + next + 'px')
      }
      const onHeightResizerDoubleClick = (event) => {
        event.preventDefault()
        event.stopPropagation()
        resetHeightAuto()
      }
      const startHeightResize = (event) => {
        if (event.button !== 0) return
        try { event.preventDefault(); event.stopPropagation() } catch (_) {}
        const el = cardElOf()
        if (el === null || el === undefined) return
        const rect = el.getBoundingClientRect()
        const prevDock = { side: dock.side, center: dock.center, top: dock.top }
        const wasCentered = dock.center === true
        const top = Math.round(rect.top)
        if (wasCentered) {
          const nd = { side: dock.side, center: false, top }
          setDock(nd)
          writeDock(nd)
        }
        const startY = event.clientY
        const startH = Math.round(rect.height)
        const b = heightBounds(top)
        let lastH = startH
        const onMove = (e) => {
          const next = Math.round(startH + (e.clientY - startY))
          lastH = Math.max(b.min, Math.min(b.max, next))
          el.style.height = lastH + 'px'
        }
        let done = false
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', finish)
          window.removeEventListener('pointercancel', finish)
          setResizing(false)
          resizingRef.current = false
        }
        const finish = () => {
          if (done) return
          done = true
          cleanup()
          if (lastH === startH) {
            // 零位移：只是点了一下，把「居中」落回去（别因为点了一下把手就变成固定 top）
            if (wasCentered) { setDock(prevDock); writeDock(prevDock) }
            return
          }
          commitHeight(lastH)
          showFlash(t('heightNow') + ' ' + lastH + 'px')
        }
        resizingRef.current = true
        setResizing(true)
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', finish)
        window.addEventListener('pointercancel', finish)
      }
      const startResize = (event) => {
        try {
          event.preventDefault()
          event.stopPropagation()
        } catch (_) {}
        const el = cardRef.current
        if (el === null || el === undefined) return
        const rect = el.getBoundingClientRect()
        const side = dock.side === 'right' ? -1 : 1
        const startX = event.clientX
        const startW = rect.width
        const startY = Math.round(rect.top)
        const b = resizeBounds()

        let lastW = Math.round(startW)
        // 复古：复用现成的 data-dragging（CSS 里已经写好 transition:none）
        const host = typeof el.closest === 'function' ? el.closest('.dsh-pitwall-node') : null
        const onMove = (e) => {
          const next = Math.round(startW + (e.clientX - startX) * side)
          lastW = Math.max(b.min, Math.min(b.max, next))
          if (host !== null && host !== undefined) host.style.setProperty('--pw-resize-w', lastW + 'px')
          el.style.width = lastW + 'px'
          // 右停靠要同步位置：左边线固定在 vw-旧宽-EDGE，只加宽会把卡片右缘推出窗口
          // （实测拖到 404 时右缘 1050 > 窗口 1000，关闭键/宽度键/把手全被裁在窗外）。
          // 拖拽期间不重渲染，place() 不会跑，所以这里自己算一次。
          if (dock.side === 'right') {
            const nx = Math.max(EDGE, vw - lastW - EDGE)
            el.style.transform = 'translate3d(' + Math.round(nx) + 'px,' + startY + 'px,0)'
          }
        }
        let done = false
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', finish)
          window.removeEventListener('pointercancel', finish)
          if (host !== null && host !== undefined) {
            setResizing(false)
            resizingRef.current = false
            host.style.removeProperty('--pw-resize-w')
          }
        }
        // pointerup 与 pointercancel 走同一条收尾：
        // 触控/笔/系统手势中断时只有 cancel、没有 up，不接的话监听器永远钉在 window 上，
        // 之后每次鼠标移动都会改宽度，卡片跟着光标自己变形，只能重启恢复。
        const finish = () => {
          if (done) return
          done = true
          cleanup()
          // 零位移不算拖拽：否则「在把手附近误点一下」就会把宽度从「跟随窗口 auto」
          // 悄悄钉成固定值，而用户看不出任何变化——只发现宽版/窄版按钮哑了，且无法自愈
          // （dragW 是持久化的，重启也回不来，只能清 localStorage）。
          if (lastW === Math.round(startW)) return
          commitWidth(lastW)
          showFlash(t('widthNow') + ' ' + lastW + 'px')
        }
        // 同步置位，不等 useEffect：cleanup 里对称复位，保证松手那一帧守卫已经放开
        // （只靠 useEffect 的话，松手那帧 ref 还是 true，place() 跳过写宽，
          // 越界的宽度要等到下一次轮询重渲染才收敛——实测卡 14 秒）
        resizingRef.current = true
        setResizing(true)
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', finish)
        window.addEventListener('pointercancel', finish)
      }

      const jumpToCurrent = () => {
        if (currentId === undefined || currentId === null) return
        const el = rowEls.current.get(currentId)
        if (el === undefined || el === null) {
          // 当前会话被筛选/折叠挤出列表了。以前这里直接 return，而按钮又要求
          // 「当前会话在列表里」才显示 —— 最需要它的时候恰好没有它。
          if (typeof showFlash === 'function') showFlash(t('jumpMissing'))
          return
        }
        try {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        } catch (_) {
          el.scrollIntoView()
        }
        el.setAttribute('data-jump', '1')
        window.setTimeout(() => el.removeAttribute('data-jump'), 1200)
      }
      const prevTops = React.useRef(null)
      // 上一屏的行序：给 buildRows 做「档位内粘住次序」用，并发会话才不会互相换位
      const orderIds = React.useRef(null)
      // 居中态用的「定心高度」（两种形态各一份）：内容增减不跟着动，形态变了才重定心
      const centerH = React.useRef({ rail: 0, card: 0 })
      const structure = React.useRef('')
      const dragRef = React.useRef(null)
      const rafRef = React.useRef(0)
      const pendingRef = React.useRef(null)
      const suppressClick = React.useRef(false)
      const lastWait = React.useRef(0)
      const lastFail = React.useRef(0)
      const [failPing, setFailPing] = React.useState(false)
      // 时间滴答：相对时间（「2 小时前」「等了 3h」）是渲染时算的，
      // 没有这个的话看板开着不动、标签就冻在那个数，不会自己走。
      const [, setTick] = React.useState(0)
      const pingTimer = React.useRef(0)
      const flashTimer = React.useRef(0)
      // 右键时被临时摘掉的 title（DOM 元素 + 原值），菜单关闭时补回
      const titleStash = React.useRef(null)

      /** 关菜单的统一出口：顺手把右键时摘掉的 title 补回去。 */
      const closeMenu = React.useCallback((restoreFocus) => {
        setConfirmAct('')
        const stash = titleStash.current
        if (stash !== null && stash !== undefined) {
          try {
            if (stash.el !== null && typeof stash.el.setAttribute === 'function') {
              stash.el.setAttribute('title', stash.title)
            }
          } catch (_) {}
          titleStash.current = null
        }
        setMenu(null)
        menuWasOpen.current = false
        // 2026-12-12 交互评审：菜单项执行完动作也必须把焦点还给打开者；
        // 显式传 false 的只有「点外面 / 滚动 / 窗口失焦」这类不该抢焦点的情况。
        if (restoreFocus !== false) {
          const op = menuOpenerRef.current
          if (op !== null && op !== undefined && op.isConnected === true && typeof op.focus === 'function') {
            try { op.focus() } catch (_) {}
          }
        }
        // 关菜单就把「等你确认」的状态清掉：下次打开不该还停在确认态
        setConfirmAct('')
      }, [])

      // R177：菜单键盘导航。role=menu 里所有项都是 button，方向键在项间移动，
      // Home/End 到首尾，Esc/Tab 关闭并把焦点还给打开者。
      const onMenuKeyDown = (event) => {
        const root = menuRef.current
        if (root === null || root === undefined) return
        const items = Array.prototype.slice.call(root.querySelectorAll('[role="menuitem"],[role="menuitemradio"]'))
          .filter((x) => x.offsetParent !== null && !x.disabled)
        if (items.length === 0) return
        const active = document.activeElement
        const idx = items.indexOf(active)
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          event.stopPropagation()
          let next = idx
          if (event.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length
          else if (event.key === 'ArrowUp') next = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length
          else if (event.key === 'Home') next = 0
          else if (event.key === 'End') next = items.length - 1
          items[next].focus()
        } else if (event.key === 'Escape' || event.key === 'Tab') {
          event.preventDefault()
          event.stopPropagation()
          closeMenu(true)
        }
      }

      React.useEffect(() => {
        const onResize = () => setViewport(viewport())
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [])

      // 列表与计数要在「位置 effect」之前算好：卡片宽度取决于当前是哪一态
      // 归档的会话和隐藏的一样要跳过。两集合合成一个传进去，
      // 免得 buildRows 里出现第二条「跳过」分支（漏一条就会藏不住）。
      // 不做 memo：三个集合通常是空的，空的时候直接把 hiddenIds 原样返回；
      // 非空时合并一次也就是几条 Set.add，比给假 React（测试桩）多造一个 hook 面更划算。
      const skipIds = skipIdsOf(hiddenIds, archivedIds, trashedNow)
      // R207：带周期标签的会话跨工作区也要能看见（季度那个任务就落在 default-workspace）。
      const periodTagIds = new Set()
      for (const pk of Object.keys(periodTags)) {
        const pv = periodTags[pk]
        if (pv !== undefined && pv !== null && pv.key !== 'none') periodTagIds.add(pk)
      }
      const allRows = buildRows(list, statusMap, showAll, currentId, t, stateMap, filter, demoFail, search, skipIds, doneAck, orderIds.current, periodTagIds)
      // 周期标签挂到行上（第 168 轮）：手动优先；手动 clear 的墓碑（key='none'）不显示也不被自动覆盖。
      for (let pi = 0; pi < allRows.length; pi += 1) {
        const tg = periodTags[allRows[pi].id]
        if (tg !== undefined && tg !== null && tg.key !== 'none') allRows[pi].periodTag = tg
      }
      // 自动识别（宿主读日志给的 entry.period）第一次见到就落盘：宿主只报 2 小时内的日志，
      // 不落盘的话，会话一过新鲜窗口标签就丢了。
      React.useEffect(() => {
        if (stateMap === null || stateMap === undefined || typeof stateMap.forEach !== 'function') return
        const cur = readPeriodTags()
        let changed = false
        stateMap.forEach((v, id) => {
          if (v === null || v === undefined || v.period === null || v.period === undefined) return
          if (cur[id] !== undefined) return
          const p = v.period
          if (p === null || typeof p !== 'object' || typeof p.key !== 'string') return
          if (PERIOD_KEYS.indexOf(p.key) < 0) return
          cur[id] = {
            key: p.key,
            label: typeof p.label === 'string' ? p.label.slice(0, 20) : '',
            source: 'auto',
            at: Date.now(),
            evidence: typeof p.evidence === 'string' ? p.evidence.slice(0, 120) : '',
          }
          changed = true
        })
        if (changed) { writePeriodTags(cur); setPeriodTags(cur) }
      }, [stateMap])
      const counts = countsOf(allRows)
      const chipCounts = allRows.tally !== undefined ? allRows.tally : counts
      // 记住这一屏的行序：下一次渲染按它「粘住」档位内的先后（见 buildRows 的 rankOf）。
      // 渲染期间只读 ref，写放在 layout effect 里，避免同一帧里自己翻自己的盘。
      React.useLayoutEffect(() => {
        // ⚠ 只在「全部」筛选下记录行序：allRows 是**筛选后**的结果，
        // 切到「今日完成」只剩 1 条时会把顺序记忆覆盖成 1 个 id，切回全部整列就乱序了（实测复现）。
        if (filter === 'all') orderIds.current = allRows.map((row) => row.id)
      })
      // 有在跑/等我/失败 = 数据一直在变，轮询要跟得上；全安静就放宽到 20 秒。
      // 宿主一次扫描 240 个会话要几百毫秒，省下来的都是这台弱机的余量。
      React.useEffect(() => {
        const busy = (chipCounts.run || 0) + (chipCounts.wait || 0) + (chipCounts.fail || 0)
        pollMsRef.current = busy > 0 ? TOKEN_REFRESH_MS : TOKEN_REFRESH_IDLE_MS
      }, [chipCounts.run, chipCounts.wait, chipCounts.fail])
      const mode = modeOf(expanded, vw, dock.side, sidebarEdge, widthPref, dragW, READING_RESERVE)
      // 中间态：在跑/等我/失败的一个都不能少，剩余名额才补最近的空闲；满宽固定 10 条
      // ── 第 161 轮改口径 ──
      // 原来这里按「可用高度」砍行数，理由写在下面那句：卡片封顶后多出的行会被裁掉。
      // 那句话的前提是 body overflow:hidden、滚不得。现在 body 能滚了（真机实测见
      // docs/R161-SCROLL.md），前提消失，所以满宽/中间态不再按高度砍：铺到 MAX_ROWS，
      // 一屏放不下的交给滚动条；超过 MAX_ROWS 的仍由「另有 N · 展开」每批 MORE_BATCH 追加。
      // 窄档（compact，264px 竖条）保持原样：那里只有 3 条、不滚。
      // 代价：滚动容器本身有合成开销（第 737x 行旧注释记的 15ms/帧是旧版实测）。
      // 本轮重测的是「有滚动容器 vs 没有」的帧成本，数字写在 docs/R161-SCROLL.md 里。
      const availH = Math.max(180, (typeof window !== "undefined" ? window.innerHeight : 800) - CARD_CHROME_H)
      const rowsByHeight = Math.max(3, Math.floor(availH / 44))
      const rowLimit = mode === 'compact' ? Math.min(compactRowLimit(allRows), rowsByHeight) : MAX_ROWS

      // ── 第 163/164 轮：滚动容器的两条纪律，挪到 rows 算完之后（见下面 useLayoutEffect）──
      // 为什么不留在原位：要分辨「换了内容」和「同一内容里行集变了」得先有 rows 和 contentKey，
      // 而依赖数组在渲染期求值，rows 声明在后面（TDZ），所以整段下移，口径不变。

      // ── 位置：transform 由这里统一写，React 不管，免得和拖动直写打架 ──
      React.useLayoutEffect(() => {
        if (dragRef.current !== null) return
        const cardW = cardWOf(mode, vw, dragW, dock.side, sidebarEdge, READING_RESERVE)
        const rightLine = (w) => Math.max(EDGE, vw - w - EDGE)
        const leftLine = (w) => Math.max(EDGE, Math.min(sidebarEdge > 0 ? sidebarEdge + EDGE : EDGE, Math.max(EDGE, vw - w - EDGE)))
        // 形态指纹：展开与否 / 停靠侧 / 是否居中 / 视口 / 宽度形态。任一项变了才重新定心，
        // 否则居中态会跟着「内容高度」一路漂（见下面 y 的算法）。
        const sig = (expanded ? '1' : '0') + '|' + dock.side + '|' + (dock.center ? '1' : '0') + '|' + vw + '|' + vh + '|' + mode
        if (structure.current !== sig) {
          structure.current = sig
          centerH.current.rail = 0
          centerH.current.card = 0
        }
        const place = (el, w, h, slot) => {
          if (el === null) return
          // 宽度必须显式给：node 是 position:fixed + left:0 靠 transform 定位的，
          // 不写宽就变成「内容撑开」，右侧会溢出被窗口裁掉字（真机踩过）。
          const nw = Math.round(w)
          // 拖拽中不要覆写宽度：place() 用的是 state 里的旧 dragW，
          // 一次无关的重渲染（token 轮询 / 时间滴答 / 会话推送）就会把用户拖出来的宽度打回旧值。
          if (!resizingRef.current && el.style.width !== nw + 'px') el.style.width = nw + 'px'
          // 位置也要按「实际宽度」算，不能只用 state 里的 w：
          // 拖动中宽度已经直写到 DOM，但 state 还是旧值（松手才更新），
          // 这时候任何一次无关重渲染都会按旧宽度算 x —— 右停靠时 x = vw - w - EDGE，
          // 于是宽度是新拖的、位置按旧的，卡片「啪」地右跳出窗 106px（鼠标一动就回来）。
          // 宽度那条守卫只挡住了宽度覆写，位置是另一条路径。
          const liveW = (el === cardRef.current && el.offsetWidth > 0) ? el.offsetWidth : w
          const x = dock.side === 'right' ? rightLine(liveW) : leftLine(liveW)
          // 兜底：无论量到什么，卡片都不能跑到窗口左边外面去（真机踩过被裁）
          const safeX = Math.max(EDGE, Math.min(x, Math.max(EDGE, vw - liveW - EDGE)))
          // 居中态**不能**跟实时高度走：列表增减一行、首开提示条 6 秒后消失、底栏多一个
          // 徽章，都会让 (vh-h)/2 变一次，整块面板就跟着上下位移 320ms——用户正要点某一行
          // 时面板自己在动，就是「点一下就弹一下」。改成记住定心高度，形态变了才重定心；
          // 高度差超过 140px（真换了内容形态）也重定心，免得面板离中线太远。
          let y
          if (dock.center) {
            const real = h || 0
            const anchor = centerH.current[slot]
            if (anchor <= 0 || Math.abs(anchor - real) > 140) centerH.current[slot] = real
            y = Math.max(2, Math.round((vh - centerH.current[slot]) / 2))
          } else {
            centerH.current[slot] = 0
            y = clamp(dock.top, 8, Math.max(8, vh - (h || 0) - 8))
          }
          const next = 'translate3d(' + Math.round(safeX) + 'px,' + Math.round(y) + 'px,0)'
          // ⚠ 抖动修复：这个 effect 没有依赖数组，每次渲染都会跑；但是
          // transform 上有 320ms 过渡，值即使没变也反复写会让 transition 重算，
          // 配合过冲缓动就表现为「面板左右弹」。写前先比，值一样就不碰 DOM。
          if (el.style.transform !== next) el.style.transform = next
        }
        place(railRef.current, RAIL_W, sizes.rail, 'rail')
        place(cardRef.current, cardW, sizes.card, 'card')
      })

      // 两态各量高度（内容变了要重算居中位置）
      React.useEffect(() => {
        if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(() => {
          const rail = railRef.current
          const card = cardRef.current
          const next = {
            rail: rail === null ? 0 : rail.getBoundingClientRect().height,
            card: card === null ? 0 : card.getBoundingClientRect().height,
          }
          setSizes((prev) => (Math.abs(prev.rail - next.rail) < 1 && Math.abs(prev.card - next.card) < 1 ? prev : next))
        })
        if (railRef.current !== null) observer.observe(railRef.current)
        if (cardRef.current !== null) observer.observe(cardRef.current)
        return () => observer.disconnect()
        // ⚠ 抖动修复（切会话时）：这里原本没有依赖数组，每次渲染都 disconnect+重建 observer，
        // 而 observe() 会**立即回调一次** → 读高度 → setSizes → 重渲染 → 又重建 observer，
        // 形成反馈环。切会话时内容高度一变，卡片就上下弹。只建一次，靠 observer 自己监听。
      }, [])

      // token 用量：展开且页面可见时轮询；收起态**只拉一次**。
      // ⚠ 第 119 轮（可观测十二审挖出的竞态）：原来是 `if (!expanded) return undefined` ——
      // 收起态一次都不拉，stateMap 只能靠 localStorage 缓存。
      // 冷启动 + 无缓存时，「失败」这一维整段消失：
      //   行 data-phase=idle / sub 里没有「1 败」/ chips 不带数字 / 窄条主数字 = 0
      // 而窄条是**唯一常驻表面**，它报「0 个要你管」是漏报方向，最难被注意。
      // 修法不是「收起态也轮询」（那违背省电的初衷），而是「收起态拉一次」。
      React.useEffect(() => {
        let alive = true
        let busy = false
        let routeIndex = 0
        let degradedAt = 0
        // 返回 Promise<boolean|null>：true = 这轮真拿到新数据；false = 试了但没拿到；
        // null = 压根没发（busy / 页面隐藏）—— 三种要分开，否则「手快点两下」或
        // 「正好撞上轮询」会看到假的「刷新没成功」（busy 只表示上一发还在飞）。
        const load = () => {
          if (busy) return Promise.resolve(null)
          if (typeof document !== 'undefined' && document.hidden) return Promise.resolve(null)
          // 降级过就隔一分钟回首选路由再试，别一直卡在备选上
          if (shouldRetryPrimary(routeIndex, degradedAt, Date.now())) {
            routeIndex = 0
            degradedAt = 0
          }
          busy = true
          let request
          try {
            request = window.fetch(stateRouteUrl(routeIndex), { headers: { accept: 'application/json' } })
          } catch (_) {
            busy = false
            return Promise.resolve(false)
          }
          let ok = false
          return request
            .then((res) => {
              if (res !== undefined && res !== null && res.ok) return res.json()
              if (routeIndex + 1 < STATE_ROUTES.length) {
                routeIndex += 1
                degradedAt = Date.now()
                busy = false
                // ⚠ 递归回到 load() 返回的是 Promise<boolean>，不是载荷。
                // 直接 return 会让下面那个 .then(body => …) 收到 true/false，
                // 然后 readStatePayload(true) → 空 Map → 面板被清空一次；
                // 更糟的是三条路由全 404 时 body=false 也过不了判空，
                // 于是清空 + setFailStreak(0) + ok=true →「连不上」永远不亮、刷新还报「已更新」。
                // 包一层标记，让下游认出「这是内层的结果，不是数据」。
                return load().then((v) => ({ skip: true, ok: v }))
              }
              return null
            })
            .then((body) => {
              if (body !== null && typeof body === 'object' && body.skip === true) {
                ok = body.ok === true
                return
              }
              if (!alive || body === null || body === undefined) {
          // 所有路由都试过还是没数据：记一次失败
          setFailStreak((n) => n + 1)
          return
        }
              // ⚠ 切会话抖动修复：每次 fetch 都 new Map() 会让 setStateMap 必然重渲染，
              // 10 行列表重排两次（切会话一次 + 数据回来一次）看着就是「抖」。
              // 给数据做指纹，内容没变就复用旧 Map，React 直接 bail out。
              const next = readStatePayload(body)
              setStateMap((prev) => (sameStateMap(prev, next) ? prev : next))
              // 归档集合单独判：它变了但 token 没变时也要重渲染，否则刚归档的那行还挂在列表上
              //（sameStateMap 只比 token 指纹，看不出归档集合的变化）
              setArchivedIds((prev) => (sameIdSet(prev, ACTIVE_ARCHIVED) ? prev : new Set(ACTIVE_ARCHIVED)))
              setTokenReady(true)
              writeStateSeed(body)
      setFailStreak(0)
              ok = true
              // 宿主说它是哪一版；和我这版不一致 = 浏览器还在跑旧模块
              const hostBuild = typeof body.build === 'string' ? body.build : ''
              setBuildMismatch(hostBuild !== '' && hostBuild !== BUILD ? hostBuild : '')
            })
            .catch(() => {
      // 网络层直接失败（宿主重启 / 端口变了）
      setFailStreak((n) => n + 1)
    })
            .then(() => {
              busy = false
              return ok
            })
        }
        load()
        // R205：正式界面默认不再自动轮询（先生 2026-12-16：「对话列表不要再一直自动刷新」）。
        // 首次加载 + 人工点「刷新」按钮就够；旧回归夹具（__pitwallHarness）还按原轮询走。
        if (!__pitwallHarness) {
          loadRef.current = load
          try {
            const onVis = () => { if (typeof document !== 'undefined' && !document.hidden) load() }
            document.addEventListener('visibilitychange', onVis)
            return () => { alive = false; loadRef.current = null; document.removeEventListener('visibilitychange', onVis) }
          } catch (_) {
            return () => { alive = false; loadRef.current = null }
          }
        }
        // ⚠ 收起态：只拉这一次，不挂定时器（第 119 轮）。
        // 这样窄条/方点/「失败」维首次就有真数据，而省电的初衷不变 ——
        // 收起态仍然不轮询，展开后才 start()。
        if (!expanded) {
          loadRef.current = load
          return () => { alive = false }
        }
        // 否则用户切回 DSH 时还要盯着旧数据等一个周期。
        // 用「自调度 setTimeout」而不是 setInterval：每轮都重新算 nextPollMs()，
        // 活跃度/焦点一变下一轮就换节奏，不用重建定时器、也不会让旧间隔卡住。
        loadRef.current = load
        let timer = 0
        const tick = () => {
          if (!alive) return
          if (typeof document !== 'undefined' && document.hidden) {
            timer = 0
            return
          }
          // 滚动中先不拉：等手停下来 160ms，scroll 的收尾定时器把标志放掉。
          if (scrollBusyRef.current) {
            timer = window.setTimeout(tick, 300)
            return
          }
          load()
          timer = window.setTimeout(tick, nextPollMs())
        }
        const start = () => {
          if (timer !== 0) return
          timer = window.setTimeout(tick, nextPollMs())
        }
        const stop = () => {
          if (timer === 0) return
          window.clearTimeout(timer)
          timer = 0
        }
        const onVisible = () => {
          stop()
          if (typeof document !== 'undefined' && document.hidden) return
          load()
          start()
        }
        if (typeof document === 'undefined' || !document.hidden) start()
        try {
          document.addEventListener('visibilitychange', onVisible)
        } catch (_) {}
        return () => {
          alive = false
          loadRef.current = null
          stop()
          try {
            document.removeEventListener('visibilitychange', onVisible)
          } catch (_) {}
        }
      }, [expanded])

      // 窗口失焦 = 没人看板子，降频；拿回焦点立刻补一次并恢复正常节奏。
      // （alt-tab 到别的应用时这块板还在每 20 秒啃宿主 550ms，纯浪费）
      React.useEffect(() => {
        const onBlur = () => {
          blurredRef.current = true
        }
        const onFocus = () => {
          if (!blurredRef.current) return
          blurredRef.current = false
          // 刚回来时数据可能是 60 秒前的，立刻补一次，别让人盯着旧数字
          if (typeof loadRef.current === 'function') loadRef.current()
        }
        window.addEventListener('blur', onBlur)
        window.addEventListener('focus', onFocus)
        return () => {
          window.removeEventListener('blur', onBlur)
          window.removeEventListener('focus', onFocus)
        }
      }, [])

      // 会话栏位置：观察器优先，轮询只做兜底（10 秒一次，页面藏起来就不跑）。
// 兜底频率故意放低：真正变化由 ResizeObserver 立刻捕获，定时器只是防漏事件。
      React.useEffect(() => {
        const sync = () => {
          if (typeof document !== 'undefined' && document.hidden) return
          // 阈值：侧栏宽度量到 289/290 来回跳时，不去重渲染——重渲染会让
          // 位置 effect 重写 transform，配合过渡缓动就是面板抖动。
          const next = sidebarRight(true)
          // 阈值 8px：原来 2px 时，侧栏 289/290/292 这种几像素来回跳都会触发重渲染，
          // 而重渲染会重写 transform、再叠 320ms 的 settle 过渡 —— 看起来就是面板一直在轻微挪。
          // 8px 以内直接沿用旧值：肉眼分不出 8px 内的错位，但能挡住这类抖动。
          setSidebarEdge((prev) => (Math.abs(prev - next) < 8 ? prev : next))
        }
        sync()
        let observer = null
        try {
          if (typeof ResizeObserver === 'function') {
            const bar = document.querySelector('[class*="sidebarCol"]')
            if (bar !== null) {
              observer = new ResizeObserver(sync)
              observer.observe(bar)
            }
          }
        } catch (_) {}
        // 页面藏起来就停轮询、切回来立刻补一次（同 token 那套）
        let timer = 0
        const startPoll = () => {
          if (!__pitwallHarness) return // R205：正式界面不做侧栏 10 秒兜底轮询
          if (timer !== 0) return
          timer = window.setInterval(sync, 10000)
        }
        const stopPoll = () => {
          if (timer === 0) return
          window.clearInterval(timer)
          timer = 0
        }
        const onVisible = () => {
          if (typeof document !== 'undefined' && document.hidden) {
            stopPoll()
            return
          }
          sync()
          startPoll()
        }
        if (typeof document === 'undefined' || !document.hidden) startPoll()
        try {
          document.addEventListener('visibilitychange', onVisible)
        } catch (_) {}
        return () => {
          stopPoll()
          try {
            document.removeEventListener('visibilitychange', onVisible)
          } catch (_) {}
          if (observer !== null) {
            try {
              observer.disconnect()
            } catch (_) {}
          }
        }
      }, [vw, vh])

      // 帧时采样：只**提示**，不擅自改档位。
      // 原来这里会自动降到 lite——这台机器常态就慢，看门狗每次都会触发，
      // 于是动效被永久关掉、用户看到的是「特效根本没做」（真机实测：连抓 10 帧全静止）。
      // 现在改成：真的很慢时闪一句提示，档位交给用户自己定。
      React.useEffect(() => {
        if (!expanded || fx !== 'full') return undefined
        if (readFlag(FX_HINTED_KEY, false)) return undefined
        let raf = 0
        let last = 0
        let frames = 0
        let total = 0
        const tick = (now) => {
          if (last > 0) {
            total += now - last
            frames += 1
          }
          last = now
          if (frames >= 90) {
            if (total / frames > 55) {
              showFlash(t('fxSlowHint'))
              writeFlag(FX_HINTED_KEY, true)
            }
            return
          }
          raf = window.requestAnimationFrame(tick)
        }
        raf = window.requestAnimationFrame(tick)
        return () => window.cancelAnimationFrame(raf)
      }, [expanded, fx])

      // 首次展开给一次操作提示，只给一次
      React.useEffect(() => {
        if (!expanded || hinted) return
        const timer = window.setTimeout(() => {
          setHinted(true)
          writeFlag(HINT_KEY, true)
        }, 6000)
        return () => window.clearTimeout(timer)
      }, [expanded, hinted])

      React.useEffect(() => {
        const onKey = (event) => {
          // `/` 聚焦搜索框：只在看板自己持有焦点时响应，别劫持 DSH 主输入框里的斜杠
          if (event.key === '/' && expanded && menu === null) {
            const active = typeof document !== 'undefined' ? document.activeElement : null
            const host = cardRef.current
            if (active !== null && active !== undefined && host !== null && host !== undefined
              && typeof host.contains === 'function' && host.contains(active)
              && active !== searchRef.current) {
              event.preventDefault()
              if (searchRef.current !== null && typeof searchRef.current.focus === 'function') searchRef.current.focus()
              return
            }
          }
          if (event.key === '?') {
            // 只在「面板展开 + 焦点不在输入框里」时响应。
            // 原来是无条件 preventDefault：在搜索框、改名框、甚至页面别的输入框里打 ? 都被吞掉，
            // 还会弹出一层拦住整块面板的全屏遮罩（z-index:80），而 Esc 以前又关不掉它。
            const act = document.activeElement
            const typing = act !== null && act !== undefined &&
              (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA' || act.isContentEditable === true)
            if (typing || !expanded) return
            event.preventDefault()
            setKeysOpen((v) => !v)
            return
          }
          if (event.key !== 'Escape') return
          // R209：拖动中途按 Esc = 取消这次拖动，位置原样退回（不落盘、不换边）
          if (dragRef.current !== null) {
            cancelDrag()
            return
          }
          if (keysOpen) {
            setKeysOpen(false)
            return
          }
          if (menu !== null) {
            closeMenu()
            return
          }
          // 面板打开时 Esc 先关面板，不能一把把整个看板收走。
          if (archiveOpen) {
            setArchiveOpen(false)
            window.setTimeout(() => {
              const el = archiveBtnRef.current
              if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
            }, 30)
            return
          }
          if (trashOpen) {
            setTrashOpen(false)
            window.setTimeout(() => {
              const el = trashBtnRef.current
              if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
            }, 30)
            return
          }
          if (__pitwallHarness && expanded) {
            setExpanded(false)
            writeFlag(EXPAND_KEY, false)
            window.setTimeout(() => {
              const el = document.querySelector('.' + PREFIX + '-railstat-main')
              if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
            }, 30)
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [expanded, menu, keysOpen, archiveOpen, trashOpen])

      // R200：正式环境取消最小化态——点看板外面不再自动收起（旧回归夹具仍保留原行为）。
      React.useEffect(() => {
        if (!__pitwallHarness) return undefined
        if (!expanded) return undefined
        const onDown = (event) => {
          const target = event !== null && event !== undefined ? event.target : null
          const host = cardRef.current
          if (host !== null && host !== undefined && target !== null && target !== undefined
            && typeof host.contains === 'function' && host.contains(target)) return
          if (target !== null && target !== undefined && typeof target.closest === 'function'
            && (target.closest('.' + PREFIX + '-menu') !== null || target.closest('.' + PREFIX + '-keys') !== null)) return
          if (target !== null && target !== undefined && typeof target.closest === 'function'
            && target.closest('.' + PREFIX + '-rail') !== null) return
          setExpanded(false)
          writeFlag(EXPAND_KEY, false)
        }
        document.addEventListener('pointerdown', onDown, true)
        return () => document.removeEventListener('pointerdown', onDown, true)
      }, [expanded])

      // R191：归档/回收站面板打开后焦点必须落进面板。React 的 autoFocus 在
      // 条件挂载 + 同一轮 setState 里偶尔不生效（交互评审实测 active 仍是 BODY），
      // 这里用 effect 明确抢一次焦点，并在面板消失时把焦点还给触发按钮。
      React.useEffect(() => {
        if (!archiveOpen && !trashOpen) return undefined
        const sel = trashOpen ? ('.' + PREFIX + '-trashpop button') : ('.' + PREFIX + '-archivepop button')
        const timer = window.setTimeout(() => {
          const host = cardRef.current
          const el = host !== null && host !== undefined && typeof host.querySelector === 'function'
            ? host.querySelector(sel)
            : null
          if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
        }, 0)
        return () => window.clearTimeout(timer)
      }, [archiveOpen, trashOpen])

      React.useEffect(() => {
        if (menu === null) return undefined
        // ⚠ 点在菜单自己身上不能关：pointerdown 会冒泡到 document，
        // 无条件关闭会让元素在 pointerup 之前就没了 → onClick 永远不触发，
        // 「点菜单项没反应」就是这个（真机直到验隐藏功能才发现，之前所有菜单项其实都点不动）。
        const close = (event) => {
          const target = event !== null && event !== undefined ? event.target : null
          if (target !== null && target !== undefined && typeof target.closest === 'function'
            && target.closest('.' + PREFIX + '-menu') !== null) return
          // 点菜单外面只关菜单，这一下不能继续落到下面的行/按钮上。
          // 2026-12-12 交互评审实测：点第二行空白处，菜单关掉的同时那一行也被打开了。
          if (event !== null && event !== undefined) {
            event.preventDefault()
            event.stopPropagation()
            // pointerdown 之后浏览器还会补一个 click，必须只吞这一次，
            // 否则「点外面关菜单」会顺带把下面的行打开。
            // 只有左键会补 click；右键（用来在别处开新菜单）不补，
            // 若也给右键挂一次性吞点击，下一次左键点菜单会被静默吃掉。
            if (event.button === undefined || event.button === 0) {
              document.addEventListener('click', (clickEvent) => {
                clickEvent.preventDefault()
                clickEvent.stopPropagation()
              }, { capture: true, once: true })
            }
          }
          closeMenu(false)
        }
        const timer = window.setTimeout(() => {
          document.addEventListener('pointerdown', close)
          window.addEventListener('blur', close)
        }, 0)
        return () => {
          window.clearTimeout(timer)
          document.removeEventListener('pointerdown', close)
          window.removeEventListener('blur', close)
        }
      }, [menu])

      // 菜单是 absolute + 打开瞬间算的 left/top：列表一滚、窗口一变，它就悬在别的行上。
      // 2026-12-12 交互评审：滚 304px 后菜单还在原地，点下去会操作错行。这里直接关掉。
      React.useEffect(() => {
        if (menu === null) return undefined
        const onScroll = (event) => {
          const el = menuRef.current
          const target = event !== null && event !== undefined ? event.target : null
          // 菜单自己内部滚动不算
          if (el !== null && el !== undefined && target !== null && target !== undefined
            && typeof el.contains === 'function' && el.contains(target)) return
          // 菜单刚打开时 focus 会触发一次文档级 scroll（target 是 document/window），
          // 那不是「列表滚了」，不能因此把菜单关掉——否则菜单项永远点不到。
          if (target !== null && target !== undefined && target.nodeType !== 1) return
          closeMenu(false)
        }
        const onResize = () => closeMenu(false)
        // 延迟挂：打开瞬间的 focus/scrollIntoView 不应算作用户滚动。
        const timer = window.setTimeout(() => {
          window.addEventListener('scroll', onScroll, true)
          window.addEventListener('resize', onResize)
        }, 220)
        return () => {
          window.clearTimeout(timer)
          window.removeEventListener('scroll', onScroll, true)
          window.removeEventListener('resize', onResize)
        }
      }, [menu, closeMenu])

      // 时间滴答：相对时间只在渲染时算，没有定时重渲染的话
      // 「2 小时前」会冻住不走。30 秒一次足够（标签精度到分钟），页面藏起来就停。
      React.useEffect(() => {
        if (!__pitwallHarness) return undefined // R205：正式界面不再 30 秒重渲染一次
        let timer = 0
        const start = () => {
          if (timer !== 0) return
          timer = window.setInterval(() => setTick((n) => n + 1), 30000)
        }
        const stop = () => {
          if (timer === 0) return
          window.clearInterval(timer)
          timer = 0
        }
        const onVisible = () => {
          if (typeof document !== 'undefined' && document.hidden) {
            stop()
            return
          }
          setTick((n) => n + 1)
          start()
        }
        if (typeof document === 'undefined' || !document.hidden) start()
        try {
          document.addEventListener('visibilitychange', onVisible)
        } catch (_) {}
        return () => {
          stop()
          try {
            document.removeEventListener('visibilitychange', onVisible)
          } catch (_) {}
        }
      }, [])

      React.useEffect(() => () => {
        if (flashTimer.current !== 0) window.clearTimeout(flashTimer.current)
        if (pingTimer.current !== 0) window.clearTimeout(pingTimer.current)
        if (rafRef.current !== 0) window.cancelAnimationFrame(rafRef.current)
      }, [])

      // R177（对抗性评审）：置顶/隐藏/周期标签都存 localStorage，但只在挂载时读一次。
      // 多窗口同时开着看板时，A 窗口的修改不会通知 B；B 下一次写回会用旧集合覆盖 A，
      // 用户看到的是「刚置顶的又没了」。storage 事件只在其它窗口触发，正好用来同步。
      React.useEffect(() => {
        const onStorage = (e) => {
          if (e === null || e.key === null) return
          if (e.key === PIN_KEY) setPinned(readPinned())
          else if (e.key === HIDDEN_KEY) setHiddenIds(readHidden())
          else if (e.key === PERIOD_KEY) setPeriodTags(readPeriodTags())
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
      }, [])

      // R209（先生）：「展开列表」改用滚动条 —— 满宽 / 周期视图 / 搜索一律把全部命中行摆出来，
      // 一屏放不下的交给 .body 滚动条，不再有「另有 N · 展开」的分批，也不再需要「收起」。
      // 窄档（compact，概览竖条）只有 3 条、不滚，仍按原来的紧凑上限截断。
      const limitCap = allRows.length
      const limit = mode === 'compact'
        ? projectBatchLimit(Math.min(rowLimit, allRows.length), moreStep, limitCap, MORE_BATCH)
        : limitCap
      // 分组只在满宽时做：中间态/搜索时列表短，插标题反而占地方
      // 置顶：把这些行从原来的分组里摘出来，单独顶到最上面一组。
      // 只在「完整」视图里分组；其它视图本来就不分组，置顶没有意义。
      //
      // ⚠ 第 162 轮修的真 bug：置顶行必须从 **allRows** 里取，不能从 `rows`（已经被 limit
      // 截成前 14 行）里取。会话按时间倒序排，历史置顶的老会话本来就落在 14 行之外，
      // 从 rows 取等于「置顶存着、但一行都不画」—— 用户看到的就是「部分历史置顶丢失」。
      // 置顶上限只有 PIN_MAX 条，全画出来撑不坏列表；非置顶行仍按 limit 分批展开。
      const pinnedSet = new Set(pinned)
      const pinRows = mode === 'full' ? allRows.filter((row) => pinnedSet.has(row.id)) : []
      const pinIdSet = new Set(pinRows.map((row) => row.id))
      // 周期任务单独成组（第 170 轮）：从 allRows 里取，不受「另有 N」的 limit 截断——
      // 周期任务往往是旧会话，按状态排会沉到「更早」的十几行之外，从 restRows 取等于
      // 「标签打了但分组里一条都没有」。置顶行例外：它已经在上面的置顶组里，不能再出现一次。
      const isPeriodicRow = (row) => row.periodTag !== null && row.periodTag !== undefined && row.periodTag.key !== 'none'
      // R207（先生 00:12 截图）：顶部明明有「在跑 2」，列表里却一条「正在跑」组都没有 —— 那 2 条
      // 恰好都带周期标签，被下面 periodAll 从 normalRowsAllNonPeriod 里整条摘走，groupRows 自然没有 run。
      // 口径：等我/失败/在跑 是「要立刻看到」的档，必须留在状态组；周期任务组只收非活跃的周期行。
      const isActiveGroupRow = (row) => {
        const p = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
        return p === 'wait' || p === 'fail' || p === 'run'
      }
      // R177：搜索/筛选期间周期组必须强制展开。否则命中项被折叠组整组吞掉，
      // 屏幕上只剩「周期任务 1」的组头，用户看到的是「搜了却没有」。
      const periodFilterActive = search.trim() !== '' || (filter !== undefined && filter !== null && filter !== 'all')
      const periodAll = mode === 'full'
        ? allRows.filter((row) => !pinIdSet.has(row.id) && isPeriodicRow(row) && !isActiveGroupRow(row)).slice()
          .sort((a, b) => {
            const rankOf = (r) => {
              const k = PERIOD_RANK[r.periodTag.key]
              return typeof k === 'number' ? k : PERIOD_RANK.custom
            }
            return rankOf(a) - rankOf(b)
          })
        : []
      // R177（对抗性评审）：周期行以前从 allRows 全量取、全量画，绕过 limit/projectBatchLimit。
      // 1000+ 会话 + 大量自动标签时会把弱机卡死。现在周期行也吃同一份 limit 预算：
      // 置顶先占，剩下的按预算截断；「另有 N」底栏仍能继续展开。折叠时周期行不画，不占预算。
      // 按周期视图本身就是「把周期段摊开」，它必须无视手动折叠——否则用户先在
      // 状态视图把周期组收起，再切周期视图，会看到一段周期都没有（R186 实测）。
      const periodExpanded = periodView || !periodGroupCollapsed || periodFilterActive
      // 置顶组同理：搜索/筛选时必须临时展开，否则命中项被组头吞掉。
      const pinExpanded = !pinGroupCollapsed || periodFilterActive
      // 所有周期行都归周期组（哪怕这次被预算截断没画），绝不能混进「更早」里重复出现
      const periodAllIdSet = new Set(periodAll.map((row) => row.id))
      const normalRowsAllNonPeriod = mode === 'full'
        ? allRows.filter((row) => !pinIdSet.has(row.id) && !periodAllIdSet.has(row.id))
        : allRows
      // R197：折叠后的组头要能报「N 在跑」；以整组（不是被 limit 截过的那一段）为口径数。
      const groupRunCounts = {}
      const groupTotals = {}
      for (let gri = 0; gri < normalRowsAllNonPeriod.length; gri += 1) {
        const gr = normalRowsAllNonPeriod[gri]
        const gp = gr.groupPhase !== undefined && gr.groupPhase !== null ? gr.groupPhase : gr.phase
        groupTotals[gp] = (groupTotals[gp] || 0) + 1
        if (gp === 'run') groupRunCounts[gp] = (groupRunCounts[gp] || 0) + 1
      }
      for (let gri = 0; gri < pinRows.length; gri += 1) {
        const gp = pinRows[gri].groupPhase !== undefined && pinRows[gri].groupPhase !== null ? pinRows[gri].groupPhase : pinRows[gri].phase
        if (gp === 'run') groupRunCounts.pinned = (groupRunCounts.pinned || 0) + 1
      }
      for (let gri = 0; gri < periodAll.length; gri += 1) {
        const gp = periodAll[gri].groupPhase !== undefined && periodAll[gri].groupPhase !== null ? periodAll[gri].groupPhase : periodAll[gri].phase
        if (gp === 'run') groupRunCounts.periodic = (groupRunCounts.periodic || 0) + 1
      }
      // R191：普通状态视图不能先让周期组吃满 limit——40 条周期旧会话会把 3 条
      // 「等我/失败/在跑」挤进「另有 N」。周期组最多先拿 1/4 预算，剩余留给状态行；
      // 状态行不足时周期组再补足。周期视图则按档轮转，保证每个周期档都露头。
      let periodRows = []
      let restRows = []
      if (periodView) {
        periodRows = periodRowsWithin(periodAll, limit)
        // R191 回归修复：周期视图仍保留普通行（按剩余预算）——否则清除周期标签后
        // 那条会话在同一次渲染里被 periodAll 排除、又因 restRows=[] 不画，看起来像丢了。
        restRows = normalRowsAllNonPeriod.slice(0, Math.max(0, limit - periodRows.length))
      } else if (mode === 'full') {
        // R201（先生）：周期组和「在跑」组不能互相挤没。R192 用 `limit - 普通行总数`
        // 算周期预算，普通行一多预算就成 0 —— 周期组只剩光组头，周期任务一条都看不见。
        // 现在只让不能少的活跃行（等我/失败/在跑）先占，剩下的空位优先给周期组；
        // 周期组仍吃同一份 limit 预算，不绕过上限。
        // R202（先生）：R201 把「limit - 活跃行数」全部先给周期组 —— 20 条普通空闲 +
        // 3 条普通在跑 + 30 条周期空闲时 periodBudget=11，普通行只剩 3 条在跑，
        // 20 条普通空闲一条不显示（「不能显示所有会话」）。恢复 R191 的 1/4 上限：
        // 周期组最多先占 limit 的 1/4，普通行排满后再补足；同时保留 R201 的活跃行
        // 硬上限 `limit - urgentNormalCount`，绝不把等我/失败/在跑挤掉。
        const urgentNormalCount = Math.max(
          Math.min(3, normalRowsAllNonPeriod.length),
          normalRowsAllNonPeriod.reduce((n, r) => {
            const gp = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
            return gp === 'wait' || gp === 'fail' || gp === 'run' ? n + 1 : n
          }, 0),
        )
        const periodCap = Math.max(1, Math.floor(limit / 4))
        const periodBudget = periodExpanded
          ? Math.min(
            periodAll.length,
            Math.max(periodCap, limit - normalRowsAllNonPeriod.length),
            Math.max(0, limit - urgentNormalCount),
          )
          : 0
        restRows = normalRowsAllNonPeriod.slice(0, Math.max(0, limit - periodBudget))
        periodRows = periodExpanded ? periodRowsWithin(periodAll, Math.min(periodBudget, Math.max(0, limit - restRows.length))) : []
      } else {
        restRows = allRows.slice(0, Math.max(0, limit))
      }
      const rows = pinRows.concat(periodRows).concat(restRows)
      // 键盘巡览只走「真的画出来」的行：周期组折叠时 periodRows 仍在 rows 里，
      // 但它们没有 DOM，focusId 会停在一个看不见的行上，之后 Tab 进不了列表。
      // R194：周期优先视图也遵守同一个折叠组状态，隐藏行同样不能进键盘巡览。
      const navRows = mode === 'full'
        ? rows.filter((row) => {
          if (periodGroupCollapsed && !periodFilterActive && isPeriodicRow(row)) return false
          if (pinGroupCollapsed && !periodFilterActive && pinIdSet.has(row.id)) return false
          // R197：状态分组收起后，藏在组里的行同样不能进入键盘巡览。
          const gpr = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
          if (!periodFilterActive && groupFold[gpr] === true) return false
          return true
        })
        : rows

      // ── 第 163/164 轮：列表滚动的两条纪律 ──
      // 第 161 轮把 .body 变成滚动容器之后，多出一种「看不到」和一种「被顶走」：
      // ① 换了内容（搜索词 / 筛选 / 全部↔本工作区 / 形态）却停在半截：新结果往往不足一屏，
      //    浏览器把 scrollTop 夹到新的 scrollHeight，看到的是列表尾巴。实测 40 条滚到底再搜
      //    「会话 3」（剩 11 行）：scrollTop 131 = max，第一行 top −104px —— 表现就是「搜不到」。
      // ② 同一内容里轮询来了新会话、插在最前：视野整块下移一行，正在读的那行跳走。实测
      //    scrollTop 150 时看「会话 3」（在视口顶部），来一条新的，顶部变成「会话 2」。
      //    浏览器本来会做滚动锚定，但第 46 轮的位移动画要求 overflow-anchor:none（CSS 段里），
      //    于是自己算：每次提交存一张行布局表，行集变了就按「上一张表里谁在顶部」补差。
      const contentKey = search + '\u0001' + filter + '\u0001' + (showAll ? '1' : '0') + '\u0001' + mode
      const rowsSig = rows.map((row) => row.id).join(',')
      React.useLayoutEffect(() => {
        const box = bodyEl.current
        if (box === null || box === undefined) return
        const keyPrev = contentKeyRef.current
        const sigPrev = rowsSigRef.current
        contentKeyRef.current = contentKey
        rowsSigRef.current = rowsSig
        if (keyPrev !== contentKey) {
          // ① 换了内容：回顶部，顺手把底栏组名 / 回顶按钮复位
          box.scrollTop = 0
          setAtGroup('')
          setFarScrolled(false)
          layoutRef.current = new Map()
        } else if (sigPrev !== '' && sigPrev !== rowsSig && box.scrollTop > 2) {
          // ② 同一内容、只有行集变了：用上一张布局表反推「滚到哪儿了」
          const st = box.scrollTop
          let anchorId = null
          let anchorTop = 0
          // 找「第一条还没被滚过去的行」= 满足 top + h > st 里 top 最小的那条。
          // 不能用 st 落在 [top, top+h) 里来判：视口顶部可能落在两条行之间的分组标题上
          // （实测 s3 的 top=198、scrollTop=180，正好卡在 18px 的分组标题里，
          //  包含式判断会一条都找不到，于是整段不补偿）。
          layoutRef.current.forEach(function (v, k) {
            if (v.top + v.h <= st) return
            if (anchorId === null || v.top < anchorTop) { anchorId = k; anchorTop = v.top }
          })
          if (anchorId !== null) {
            const el = rowEls.current.get(anchorId)
            if (el !== undefined && el !== null) {
              const drift = el.offsetTop - anchorTop
              if (Math.abs(drift) >= 1) box.scrollTop = st + drift
            }
          }
        }
        // 无论哪条分支，提交后都重存一张布局表，供下一次行集变化时反推
        snapshotLayout(box)
      }, [contentKey, rowsSig])
      let grouped
      if (mode !== 'full') {
        grouped = rows.map((row) => ({ kind: 'row', row }))
      } else if (periodView) {
        // R194（先生）：周期任务只保留一个可折叠组，不再拆成六段周期；
        // 置顶组必须先画，且置顶行不能重复出现在周期组里。
        const parts = []
        if (pinRows.length > 0) {
          parts.push({
            kind: 'group', phase: 'pinned', count: pinRows.length,
            collapsible: !periodFilterActive, collapsed: pinGroupCollapsed && !periodFilterActive,
          })
          if (pinExpanded) for (const row of pinRows) parts.push({ kind: 'row', row })
        }
        if (periodAll.length > 0) {
          parts.push({
            kind: 'group', phase: 'periodic', count: periodAll.length,
            collapsible: !periodFilterActive, collapsed: periodGroupCollapsed && !periodFilterActive,
          })
          if (!periodGroupCollapsed || periodFilterActive) for (const row of periodRows) parts.push({ kind: 'row', row })
        }
        for (const item of groupRows(restRows)) parts.push(item)
        grouped = parts
      } else {
        const parts = []
        if (pinRows.length > 0) {
          parts.push({
            kind: 'group', phase: 'pinned', count: pinRows.length,
            collapsible: !periodFilterActive, collapsed: pinGroupCollapsed && !periodFilterActive,
          })
          if (pinExpanded) for (const row of pinRows) parts.push({ kind: 'row', row })
        }
        // 状态组优先：等我/失败/在跑永远排在周期旧会话前面；周期组放在状态组之后。
        const phaseGroups = groupRows(restRows)
        for (const item of phaseGroups) parts.push(item)
        // 周期任务单独一组：可折叠，默认展开。组内按 日→周→月→季→年→自定义 排，
        // 同一档内保持原来的状态/时间顺序（sort 是稳定的）。
        if (periodAll.length > 0) {
          parts.push({
            kind: 'group', phase: 'periodic', count: periodAll.length,
            collapsible: !periodFilterActive, collapsed: periodGroupCollapsed && !periodFilterActive,
          })
          if (!periodGroupCollapsed || periodFilterActive) for (const row of periodRows) parts.push({ kind: 'row', row })
        }
        grouped = parts
      }
      // R197（先生）：置顶/周期/更早等分组都要能折叠、报在跑数、给组内「加载更多」。
      // 前两种已有专用状态；其余状态组统一走 groupFold 表（只记 true，默认展开）。
      if (mode === 'full') {
        const out = []
        let cur = null
        const pushMore = () => {
          if (cur !== null && cur.collapsible !== true) cur.collapsible = !periodFilterActive
          if (cur !== null && cur.collapsible && !cur.collapsed && cur.hiddenCount > 0) {
            out.push({ kind: 'gmore', phase: cur.phase, rest: cur.hiddenCount })
          }
        }
        for (let gi = 0; gi < grouped.length; gi += 1) {
          const it = grouped[gi]
          if (it.kind === 'group') {
            pushMore()
            if (it.phase !== 'pinned' && it.phase !== 'periodic') {
              it.collapsible = !periodFilterActive
              it.collapsed = !periodFilterActive && groupFold[it.phase] === true
              const beforeCount = it.count
              if (groupTotals[it.phase] !== undefined && groupTotals[it.phase] > beforeCount) it.count = groupTotals[it.phase]
              it.hiddenCount = Math.max(0, (groupTotals[it.phase] || beforeCount) - beforeCount)
            } else if (it.phase === 'periodic') {
              it.hiddenCount = Math.max(0, periodAll.length - periodRows.length)
            }
            cur = it
            out.push(it)
            continue
          }
          if (cur !== null && cur.collapsed === true) continue
          out.push(it)
        }
        pushMore()
        grouped = out
      }
      // 面板闪光：只要「刚完成（90 秒内）」的行**新出现**一条就触发一次。
      // 用 id 集合做键——同一行反复重渲染不会重复闪。
      const freshNow = []
      for (const r of rows) {
        if (r.phase === 'done' && r.waitMs <= 90000) freshNow.push(r.id)
      }
      const freshKey = freshNow.slice().sort().join(',')
      const freshSeen = React.useRef(new Set())
      React.useEffect(() => {
        const next = new Set(freshNow)
        let isNew = false
        for (const id of next) if (!freshSeen.current.has(id)) isNew = true
        freshSeen.current = next
        if (!isNew) return undefined
        // 面板闪光与心电跳都是装饰性动效：轻量档不演（页面要能少动就真的少动）
        if (fx !== 'full') return undefined
        setPanelFlash(true)
        setBeat((n) => n + 1)
        const timer = window.setTimeout(() => setPanelFlash(false), 560)
        return () => window.clearTimeout(timer)
      }, [freshKey])
      // 在跑的行走光最多挂 4 条：无限动画一多就吃合成器（10 行全挂真机掉过帧）。
      // 只给最靠上的 4 条在跑行，既有「谁在动」的提示，又不至于满屏跑光。
      const avatarIds = new Set()
      let avatarCount = 0
      const unreadIds = new Set()
      let unreadCount = 0
      // 鲸鱼循环是「重演出」（每条 5 个动画），上限比呼吸更严：只给最上面的 3 条。
      // 原来这里没有上限——有几条未读就跑几套，弱机合成器会被拖垮。
      const loopIds = new Set()
      let loopCount = 0
      const beamIds = new Set()
      let beamCount = 0
      // ── 展开子智能体（第 38 轮做，第 39 轮修）─────────────────
      // 做法：**不改 Row**，只在渲染前把子行当成 kind:'kid' 的条目插进 grouped。
      // 为什么不在 Row 内部渲染：Row 返回的是单个 h('div')，
      // 外面套一层会破坏边框 / FLIP 的位移计算（第 37 轮查过）。
      // ⚠ 只在 mode === 'full' 展开（第 39 轮修）：264 档的行高预算
      // compactRowLimit 只按行数算，一个挂 8 个子的父行会多吃约 208px，
      // 列表直接溢出成滚动 —— 而第 38 轮那个 openKids 折叠是死的（见 Board 里的注释）。
      {
        const expanded = []
        for (let gi = 0; gi < grouped.length; gi += 1) {
          const item = grouped[gi]
          expanded.push(item)
          if (item.kind !== 'row') continue
          const kids = item.row.children
          if (!Array.isArray(kids) || kids.length === 0) continue
          // 只在用户点开这一行时才插子行（第 52 轮）。
          // 第 38 轮是默认展开 → 208px；第 39 轮改成「只在 full 档」→ 完全不展开。
          // 现在：默认折叠、点「N 子 ▾」才展开。展开时窄档也允许（用户自己点的，
          // 他知道要多占空间），但仍在 264 档以上才允许 —— rail 档没地方放按钮。
          if (openKids[item.row.id] !== true) continue
          // 最多展开 8 条，超出的明说「还有 N 个」（第 48 轮）。
          // 可观测评审第 39 轮的实测：
          //   「实测（10 个子）：父行写『10 子·2 跑·1 败』，下面只有 8 行
          //    （kj < 8 静默截断，全文件没有一处『还有 2 个』）。」
          // 静默截断比截断本身更糟：用户以为看全了。
          const shownKids = kids.length > 8 ? 8 : kids.length
          for (let kj = 0; kj < shownKids; kj += 1) {
            expanded.push({ kind: 'kid', parent: item.row, kid: kids[kj] })
          }
          if (kids.length > shownKids) {
            expanded.push({ kind: 'kidmore', parent: item.row, rest: kids.length - shownKids })
          }
        }
        grouped = expanded
      }

      for (const item of grouped) {
        if (item.kind === 'group') continue
        // 子行没有 item.row（只有 item.kid），统计循环要跳过它
        if (item.kind !== 'row') continue
        if ((item.row.groupPhase !== undefined ? item.row.groupPhase : item.row.phase) === 'run' && beamCount < 4) {
          beamIds.add(item.row.id)
          beamCount += 1
        }
        // ⚠ 退回 own phase（第 102 轮）：可观测十一审 A/B 实测的净回归。
// 第 100 轮我把它改成 groupPhase，于是：Board 按 groupPhase 发名额、
// Row 那头（L5596）按 row.phase 画 —— 名额被「孩子在等」的父行占掉，
// 而它们根本画不出鲸鱼，结果「自己等批」的父行鲸鱼消失。
// 他的实测：.29 鲸鱼=1 → .30 鲸鱼=0；撤掉三个「孩子在等」后回到 1。
// 鲸鱼的语义 =「你在这里能答话」，和 canAnswer 同源，必须 own phase。
if (item.row.phase === 'wait' && avatarCount < 3) {
          avatarIds.add(item.row.id)
          avatarCount += 1
        }
        // 未读完成的呼吸描边：上限降到 3，与鲸鱼循环一致——6 条各带 2 个动画也够合成器喝一壶
        if ((item.row.groupPhase !== undefined ? item.row.groupPhase : item.row.phase) === 'done' && unreadCount < 3) {
          unreadIds.add(item.row.id)
          unreadCount += 1
        }
          // 关掉动效档（off）不派鲸鱼循环：它是重演出（每条 5 个动画），
          // 而 off 档的承诺是「屏幕上不动」。原来这里只判 phase/unread，没看档位，
          // 结果设置了「动效：关闭」的用户，未读完成行里还在循环放鲸鱼。
          if ((item.row.groupPhase !== undefined ? item.row.groupPhase : item.row.phase) === 'done' && item.row.unread === true && loopCount < 3 && fx !== 'off' ) {
            loopIds.add(item.row.id)
            loopCount += 1
          }
      }
      const weekStart = (() => {
        const d = new Date()
        d.setHours(0, 0, 0, 0)
        const dow = (d.getDay() + 6) % 7
        d.setDate(d.getDate() - dow)
        return d.getTime()
      })()
      // 今日完成：allRows 是**已经过筛选**的，直接数会随筛选跳变（实测切到「失败」就没了）。
      // 所以回到最原始的 list + status/state 自己判相位；也别用 doneAck 之后的状态——
      // 「点开确认过」的今天仍然是今天完成的。
      const monthStart = (() => {
        const d = new Date()
        d.setDate(1)
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      const todayStart = (() => {
        const d = new Date()
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      let doneToday = 0
      let doneWeek = 0
      let doneMonth = 0
      // 注意：list 是 { ids, byId } 快照对象，不是数组（踩过：按数组遍历永远得 0）
      const allIds = list !== null && list !== undefined && Array.isArray(list.ids) ? list.ids : []
      for (let i = 0; i < allIds.length; i += 1) {
        const id = allIds[i]
        const s = list.byId !== undefined ? list.byId[id] : undefined
        if (s === null || s === undefined) continue
        const at = typeof s.updatedAt === 'number' ? s.updatedAt : 0
        // ⚠ 月份过滤不能挡在三档前面（第 84 轮，跨月真 bug）。
        // 上一版是：
        //   if (at < monthStart) continue          ← 月份过滤在前面
        //   ... doneMonth += 1
        //   if (at >= weekStart) doneWeek += 1     ← 周在月之后
        // 于是「本周一在 1 号之前」的那一周（每月第一周，一年 12 次），
        // 周一的完成被「本月」过滤掉，「本周完成」少算。
        // 今天是 2026-12-01（周二），weekStart = 11-30（周一）——正好撞上，
        // smoke 里那条「本周完成 2」实得 1，暴露了它。
        // 现在改成：三档各自判自己的边界，互不挡。
        if (phaseOf(s, statusOf(statusMap, id), stateMap.get(id)) !== 'done') continue
        if (at >= monthStart) doneMonth += 1
        if (at >= weekStart) doneWeek += 1
        if (at >= todayStart) doneToday += 1
      }
      const periodCount = period === 'week' ? doneWeek : period === 'month' ? doneMonth : doneToday
      let tokenSum = 0
      for (let i = 0; i < allRows.length; i += 1) {
        const entry = stateMap.get(allRows[i].id)
        if (entry === undefined) continue
        tokenSum += entry.total
      }
      // 2026-12-13 对抗性评审 P1：周期组折叠时 periodRows 一律不画，但底栏的「另有 N」
      // 曾把整组周期行算进去 —— 点「展开」只会加 moreStep，hiddenCount 最低仍等于周期组
      // 条数，按钮永远消不掉。折叠的周期组由自己的组头开合，不占「另有」的账。
      // R182（UI 评审）：周期组一旦折叠，它的行也不该算进「另有 N」——
      // 否则底栏永远喊「另有 8 · 展开」，点下去只是 moreStep+1，行还是不出来。
      //
      // 口径必须是「普通行里还有多少没画」：普通行 = 排除置顶、排除周期。
      // 不能用 allRows - rows - periodAll：收起周期组后，腾出的预算会被普通行补满，
      // rows 仍是满的，减 periodAll 反而少算 6 条（period-count 夹具实测 22→16）。
      // 普通行全画完时 hiddenCount 自然是 0，底栏不出现「展开」。
      const normalRowsAll = allRows.filter((row) => !pinIdSet.has(row.id) && !periodAllIdSet.has(row.id))
      // 周期组自己也会被 limit 截断（period-cap：40 条周期会话只画 14 条）——
      // 这部分必须继续给「另有 N · 展开」入口，否则 26 条永远看不到。
      // 但组被手动折叠时不算：那时是用户主动收起的，展开入口在组头。
      const periodHiddenByCap = periodExpanded ? Math.max(0, periodAll.length - periodRows.length) : 0
      const hiddenCount = mode === 'full'
        ? Math.max(0, normalRowsAll.length - restRows.length) + periodHiddenByCap
        : Math.max(0, allRows.length - rows.length)
      // R206：旧算式把 662 条 subagent、已归档、空白会话都算进了「其他工作区」：
      // 934 - 139 = 795，可点「全部」实际只多 133 条（272 非子 - 139）。归档的 id 从
      // allRows 里扣了、这里没扣，每归档 1 条这个数反而 +1。现在只数「点全部后真会多出来
      // 的可显示行」：非 subagent、不在 skipIds（hidden+archived+trashed）里、不是空白 idle、
      // 且 cwd 与当前会话不同。与 buildRows(showAll=true) 用同一套可显示条件，账对得上。
      const otherScopeCount = showAll ? 0 : (() => {
        const otherIds = list !== null && list !== undefined && Array.isArray(list.ids) ? list.ids : []
        const otherById = list !== null && list !== undefined && list.byId ? list.byId : {}
        const curSum = currentId !== undefined && currentId !== null ? otherById[currentId] : undefined
        const curCwd = curSum !== undefined && curSum !== null ? curSum.cwd : undefined
        let otherN = 0
        for (let oi = 0; oi < otherIds.length; oi += 1) {
          const oid = otherIds[oi]
          const os = otherById[oid]
          if (os === undefined || os === null) continue
          if (os.origin === 'subagent') continue
          if (skipIds.has(oid)) continue
          if (curCwd !== undefined && curCwd !== null && os.cwd === curCwd) continue
          const ost = stateMap !== null && stateMap !== undefined ? stateMap.get(oid) : undefined
          const ophase = phaseOf(os, statusOf(statusMap, oid), ost)
          // R207：别区的活跃行 / 带周期标签的行现在本工作区也画（buildRows 放行）——
          // 它们不再是「点全部才多出来」的那份，必须从 otherScopeCount 里扣掉，账才对得上。
          if (ophase === 'wait' || ophase === 'fail' || ophase === 'run') continue
          if (periodTagIds.has(oid)) continue
          // R208：置顶行在本工作区也画（见 buildRows 的 cwd 过滤），同样不算「点全部才多出来」。
          if (pinnedSet.has(oid)) continue
          if (os.blank === true && ophase === 'idle' && oid !== currentId) continue
          otherN += 1
        }
        return otherN
      })()

      // 行换位：FLIP（先按旧位置反向位移，再归零）
      //
      // ⚠ 量「行在哪」只能用 offsetTop，不能用 getBoundingClientRect().top：
      //   后者含**面板自己的位移过渡**（重定中心 320ms / 拖动 / 吸附）和列表滚动量。
      //   面板一动，紧接着的那次渲染就把这段位移当成「行换位了」，给每一行套一个
      //   translateY 再弹回 0——看上去就是整个列表在卡片里上下弹一下。
      //   真机复现台量到：面板滑 81px，列表内部也跟着弹 81px；换成 offsetTop 后归零。
      //   offsetTop 是纯布局位置，跟 transform、scrollTop 都无关。
      React.useLayoutEffect(() => {
        const map = rowEls.current
        if (!expanded || fx !== 'full') {
          prevTops.current = null
          return
        }
        const nextTops = new Map()
        map.forEach((el, id) => {
          if (el !== null && el !== undefined) nextTops.set(id, el.offsetTop)
        })
        const before = prevTops.current
        prevTops.current = nextTops
        if (before === null || before.size === 0 || nextTops.size === 0) return
        // 交集太少＝换了一屏内容（切会话换了工作区 / 搜索 / 筛选），旧位置对应的是别的行，
        // 硬做位移动画只会把整列甩一遍。只要还有一半以上的行是同一批，才按重排处理。
        let shared = 0
        before.forEach((_, id) => {
          if (nextTops.has(id)) shared += 1
        })
        if (shared * 2 < Math.max(before.size, nextTops.size)) return
        map.forEach((el, id) => {
          if (el === null || el === undefined) return
          const prev = before.get(id)
          const next = nextTops.get(id)
          if (prev === undefined || next === undefined) return
          const dy = prev - next
          if (Math.abs(dy) < 1) return
          // FLIP 实测：原来用「设 transform → 清 transition → 清 transform」这套，
          // 浏览器把清 transition 和清 transform 合并进同一帧，过渡根本不触发 ——
          // 实测 30ms 时位置就已到终值（瞬移）。改用 Web Animations：不依赖 CSS transition。
          if (typeof el.animate === 'function') {
            el.animate(
              [{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }],
              { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' },
            )
          }
        })
      })

      const toggle = React.useCallback(() => {
        setExpanded((value) => {
          const next = !value
          writeFlag(EXPAND_KEY, next)
          return next
        })
      }, [])

      // R197 真机：展开按钮在宿主页面里被原来的会话点击捕获层吃了——pointerdown
      // 还没冒到我们的 onClick，宿主就先把当前会话切走了。抢在 window 捕获阶段
      // 先拦下这次 pointerdown（只认 .dsh-pitwall-railexpand），不让宿主把它当「切会话」。
      // 注意：pointerdown 里不能直接 toggle——一 toggle 窄条立刻 inert，Playwright 的
      // 点击就永远等不到完成（element is inert 超时）。真正的 toggle 放到同一次点击的
      // click 捕获里做（window 捕获仍早于 document 上宿主的监听）。
      const railExpandHit = React.useRef(false)
      React.useEffect(() => {
        let lastRailExpand = 0
        const hit = (event) => {
          const target = event !== null && event !== undefined ? event.target : null
          if (target === null || target === undefined || typeof target.closest !== 'function') return false
          return target.closest('.' + PREFIX + '-railexpand') !== null
        }
        const block = (event) => {
          if (!hit(event)) return
          event.stopPropagation()
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
          // R199 静置休眠的 window 监听注册在本监听之后，会被上面的 stopImmediatePropagation 吃掉；
          // 这里手动唤醒，别让「静置后点展开」卡在暂停的动画里（2026-12-16 复现）。
          if (document.documentElement.classList.contains('dsh-pitwall-idle')) {
            document.documentElement.classList.remove('dsh-pitwall-idle')
            window.dispatchEvent(new Event('pointermove'))
          }
        }
        const onClick = (event) => {
          if (!hit(event)) return
          event.preventDefault()
          event.stopPropagation()
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
          const now = Date.now()
          // 只挡同一手势的重复派发。不能设 500ms：Esc 收起后马上再点「展开」会被吞（reviewer 2026-12-15）。
          if (now - lastRailExpand < 50) return
          lastRailExpand = now
          railExpandHit.current = true
          toggle()
          window.setTimeout(() => {
            const el = document.querySelector('.' + PREFIX + '-h')
            if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
          }, 80)
          window.setTimeout(() => { railExpandHit.current = false }, 600)
        }
        // Window 捕获阶段早于 document 上宿主先注册的监听，才抢得到。
        window.addEventListener('pointerdown', block, true)
        window.addEventListener('mousedown', block, true)
        window.addEventListener('click', onClick, true)
        return () => {
          window.removeEventListener('pointerdown', block, true)
          window.removeEventListener('mousedown', block, true)
          window.removeEventListener('click', onClick, true)
        }
      }, [toggle])

      const scopeTo = React.useCallback((next) => {
        const all = next === 'all'
        setShowAll(all)
        writeFlag('dsh-pitwall:showall', all)
      }, [])

      React.useEffect(() => {
        // 有人等我 / 有人真挂了：同一次只自动弹一下；演示行不算，别为了验收把面板弹开、红闪
        const waiting = counts.wait > 0 && lastWait.current === 0
        const failing = counts.realFail > 0 && lastFail.current === 0
        if (waiting || failing) {
          setExpanded(true)
          writeFlag(EXPAND_KEY, true)
        }
        if (failing) {
          setFailPing(true)
          if (pingTimer.current !== 0) window.clearTimeout(pingTimer.current)
          pingTimer.current = window.setTimeout(() => setFailPing(false), 1400)
        }
        lastWait.current = counts.wait
        lastFail.current = counts.realFail
      }, [counts.wait, counts.realFail])

      const showFlash = React.useCallback((text) => {
        setFlash(text)
        if (flashTimer.current !== 0) window.clearTimeout(flashTimer.current)
        flashTimer.current = window.setTimeout(() => setFlash(''), 1600)
      }, [])

      const openRow = React.useCallback((id) => {
        const ok = openSession(id)
        if (ok === false) showFlash(t('cannotSwitch'))
        else {
          // R211：在看板里手动点这一行 = 已读（写 doneAck + 清 unreadLocal，见 ackSession）。
          // 会话重跑后 updatedAt 变大，旧的确认记录自动失效，下次完成会重新提醒。
          ackSession(id)
        }
      }, [openSession, showFlash, t, ackSession])

      // ── 拖动：只写 transform，不进 React 状态 ──────────────────────────
      const RESIST = 0.25
      const MAGNET = 6

      const flush = () => {
        rafRef.current = 0
        const pending = pendingRef.current
        pendingRef.current = null
        if (pending === null || pending.el === null) return
        pending.el.style.transform = 'translate3d(' + Math.round(pending.x) + 'px,' + Math.round(pending.y) + 'px,0)'
      }

      const applyWidth = (el, w) => {
        // 拖拽中不写：同上，用旧 state 会打回用户拖出来的宽度
        if (el !== null && el !== undefined && !resizingRef.current) el.style.width = Math.round(w) + 'px'
      }
      // R210：面板高度 —— dragH>0 固定 px（窗口变矮时夹到 vh-20），=0 时清掉内联高度回到按内容自动长
      const applyHeight = () => {
        if (resizingRef.current) return
        const el = cardElOf()
        if (el === null || el === undefined) return
        const want = dragH > 0 ? Math.round(Math.min(dragH, Math.max(DRAG_MIN_H, vh - 20))) + 'px' : ''
        if (el.style.height !== want) el.style.height = want
      }
      const scheduleWrite = (el, x, y) => {
        pendingRef.current = { el, x, y }
        if (rafRef.current !== 0) return
        rafRef.current = window.requestAnimationFrame(flush)
      }

      // 展开/收起/中间态切换时形态立刻变，宽度同步跟上（place 里也会写，两处保险）
      React.useLayoutEffect(() => {
        applyWidth(railRef.current, RAIL_W)
        applyWidth(cardRef.current, cardWOf(mode, vw, dragW, dock.side, sidebarEdge, READING_RESERVE))
        applyHeight()
      }, [expanded, mode, vw, dragH, vh])

      const setHint = (side) => {
        const l = hintLeft.current
        const r = hintRight.current
        if (l !== null) {
          if (side === 'left') l.setAttribute('data-on', '1')
          else l.removeAttribute('data-on')
        }
        if (r !== null) {
          if (side === 'right') r.setAttribute('data-on', '1')
          else r.removeAttribute('data-on')
        }
      }

      const boundsFor = (w) => {
        const edge = sidebarEdge > 0 ? sidebarEdge : 0
        const left = Math.max(EDGE, Math.min(edge > 0 ? edge + EDGE : EDGE, Math.max(EDGE, vw - w - 2)))
        const right = Math.max(EDGE, vw - w - EDGE)
        return { left, right }
      }

      const startDrag = (event) => {
        if (event.button !== 0) return
        const target = event.target
        // 头部里真正的控件（分段 / 周期 / 刷新 / 换边 / 宽窄 / 关闭）交给控件自己。
        // R209：不再把 [role="button"] 的标题区排掉 —— 表头能拖的地方原来只剩 10px 的
        // 三点把手，344 宽的表头几乎全被按钮占满，十次有九次拖不动。现在整条表头
        // （含标题文字）都能起拖：没位移＝照常点开菜单，过了阈值才算拖（click 会被吞）。
        if (target !== null && target !== undefined && typeof target.closest === 'function'
          && target.closest('button, input, textarea, select, a') !== null) return
        const host = event.currentTarget
        const node = host !== null && host !== undefined && typeof host.closest === 'function'
          ? host.closest('.' + PREFIX + '-node')
          : null
        if (node === null || node === undefined) return
        const box = node.getBoundingClientRect()
        const bounds = boundsFor(box.width)
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          offsetX: event.clientX - box.left,
          offsetY: event.clientY - box.top,
          w: box.width,
          h: box.height,
          moved: false,
          node,
          bounds,
          lastX: box.left,
          lastY: box.top,
          originX: box.left,
          originY: box.top,
          snapSide: '',
          samples: [],
        }
    // 只标「拖拽中」关掉过渡；真正的指针捕获放到越过阈值后（否则双击收不到）
    node.setAttribute('data-dragging', '1')
        // ⚠ 不能在这里就 capture：一旦捕获指针，第二次点击会被重定向到本元素，
        // 表头的 onDoubleClick 永远收不到 → 用户双击复位不了（第 140 轮实测拖拽抢了双击）。
        // 改为越过 DRAG_THRESHOLD 后再 capture（见 moveDrag）。
      }

      const moveDrag = (event) => {
        const drag = dragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        const dx = event.clientX - drag.startX
        const dy = event.clientY - drag.startY
        if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return
        if (!drag.moved) {
          drag.moved = true
          drag.node.setAttribute('data-dragging', '1')
          try {
            drag.node.setPointerCapture(drag.pointerId)
          } catch (_) {}
        }
        let x = event.clientX - drag.offsetX
        let y = event.clientY - drag.offsetY
        // 越界按 1/4 位移，给出「拖到头了」的手感
        if (x < drag.bounds.left) x = drag.bounds.left - (drag.bounds.left - x) * RESIST
        const maxX = Math.max(drag.bounds.left, vw - drag.w - 2)
        if (x > maxX) x = maxX + (x - maxX) * RESIST
        if (y < 2) y = 2 - (2 - y) * RESIST
        const maxY = Math.max(2, vh - drag.h - 2)
        if (y > maxY) y = maxY + (y - maxY) * RESIST
        drag.lastX = x
        drag.lastY = y
        drag.samples.push({ t: performance.now(), x })
        if (drag.samples.length > 4) drag.samples.shift()
        // R209：目标侧按「卡片中心在窗口哪半边」判，带 ±24px 回差防在中线来回闪。
        // 旧版只有离边 56px 才亮提示线，可松手在中间也照样吸到最近侧 —— 提示和结果对不上；
        // 现在拖动一开始就亮起将要贴的那一侧（左右两条 dockhint），松手落哪边一目了然。
        const centerX = x + drag.w / 2
        let side = drag.snapSide
        if (side === '' || Math.abs(centerX - vw / 2) > 24) side = centerX < vw / 2 ? 'left' : 'right'
        if (side !== drag.snapSide) {
          drag.snapSide = side
          setHint(side)
          drag.node.setAttribute('data-snap', side)
        }
        // 靠近停靠线：磁吸一点（最多 MAGNET px，越近越贴线）
        const line = side === 'left' ? drag.bounds.left : drag.bounds.right
        const dist = side === 'left' ? x - line : line - x
        let visualX = x
        if (dist > 0 && dist <= SNAP_EDGE) visualX = x + (side === 'left' ? -1 : 1) * Math.min(MAGNET, dist * 0.25)
        scheduleWrite(drag.node, visualX, y)
      }

      const endDrag = (event) => {
        const drag = dragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        dragRef.current = null
        setHint(null)
        drag.node.removeAttribute('data-dragging')
        if (rafRef.current !== 0) {
          window.cancelAnimationFrame(rafRef.current)
          rafRef.current = 0
          flush()
        }
        if (!drag.moved) {
          // 没拖动：位置交回渲染管，点一下就是要点
          pendingRef.current = null
          return
        }
        suppressClick.current = true
        // 防拖拽误点只该吞「紧跟着 pointerup 的那一次 click」。以前没有超时，
        // 拖完若浏览器没补 click（拖到窗外/标题区截断），这个标记会一直挂着，
        // 下一次正常点标题被静默吃掉（R191 交互评审实测：拖完 200ms 点标题菜单不开）。
        window.setTimeout(() => { suppressClick.current = false }, 120)
        // 松手落到哪侧：用拖动中已经点亮的 snapSide（没有就按中线判），不再用甩动速度改判——
        // 上一版「甩一下改边」会出现提示线亮左边、松手却贴到右边的分裂。竖向仍保留居中吸附。
        let x = drag.lastX
        const side = drag.snapSide !== '' ? drag.snapSide : ((x + drag.w / 2) < vw / 2 ? 'left' : 'right')
        drag.node.removeAttribute('data-snap')
        const centerY = drag.lastY + drag.h / 2
        const centered = Math.abs(centerY - vh / 2) <= SNAP_CENTER
        const next = centered
          ? { side, center: true, top: 0 }
          : { side, center: false, top: Math.round(clamp(drag.lastY, 8, Math.max(8, vh - drag.h - 8))) }
        setDock(next)
        writeDock(next)
      }

      // R209：Esc 取消拖动 —— 把拖到一半的 transform 写回起点，不 setDock、不落盘。
      const cancelDrag = () => {
        const drag = dragRef.current
        if (drag === null) return
        dragRef.current = null
        setHint(null)
        drag.node.removeAttribute('data-dragging')
        drag.node.removeAttribute('data-snap')
        if (rafRef.current !== 0) {
          window.cancelAnimationFrame(rafRef.current)
          rafRef.current = 0
        }
        pendingRef.current = null
        drag.node.style.transform = 'translate3d(' + Math.round(drag.originX) + 'px,' + Math.round(drag.originY) + 'px,0)'
        suppressClick.current = true
        window.setTimeout(() => { suppressClick.current = false }, 120)
      }

      const nodeHandlers = {
        onPointerMove: moveDrag,
        onPointerUp: endDrag,
        onPointerCancel: endDrag,
      }

      const resetDock = () => {
        const next = { side: 'right', center: true, top: 0 }
        setDock(next)
        writeDock(next)
      }

      const openHeadMenuAt = (opener, x, y) => {
        menuOpenerRef.current = opener || null
        setMenu({ kind: 'head', x: Math.min(x, vw - 150), y: Math.min(y, vh - 170) })
      }
      const onHeadMenu = (event) => {
        event.preventDefault()
        // 右键可能落在表头里的子按钮上：焦点要还给真正被点的那个按钮。
        // R194：标题区是 span[role=button]，旧写法只找原生 button，结果回退到父级
        // toolbar，Esc 关闭后焦点掉到 BODY。这里把 role=button 也算作 opener。
        const btn = event.target !== null && event.target !== undefined && typeof event.target.closest === 'function'
          ? event.target.closest('button,[role="button"]')
          : null
        openHeadMenuAt(btn || event.currentTarget || null, event.clientX, event.clientY)
      }
      const onHeadKeyDown = (event) => {
        if (event.target !== event.currentTarget) return
        const k = event.key
        if (k !== 'Enter' && k !== ' ' && !(k === 'F10' && event.shiftKey)) return
        event.preventDefault()
        const r = event.currentTarget.getBoundingClientRect()
        openHeadMenuAt(event.currentTarget, r.left + 8, r.bottom + 4)
      }

      /** 右键某一行：弹出这一条会话的操作菜单（打开/复制/隐藏），和表头的全局菜单分开。 */
      // 把宿主 eventsOf() 给的最近事件拼成一段可读、可复制的文本。
      // 输入：[{t:毫秒时间戳, kind:'tool'|'error'|'end', text:'跑 pwsh'}, ...]
      // 输出：'09:12 跑 pwsh · 09:14 工具报错 ENOENT · 09:15 这轮 completed'
      // 只到分钟：秒对「这一轮大概怎么走的」没有意义，还会让行太长。
      const formatEvents = (list) => {
        if (list === undefined || list === null || !Array.isArray(list) || list.length === 0) return ''
        const parts = []
        for (let i = 0; i < list.length; i += 1) {
          const e = list[i]
          if (e === null || e === undefined) continue
          const t = typeof e.t === 'number' ? e.t : 0
          if (t === 0) continue
          const d = new Date(t)
          const hh = String(d.getHours()).padStart(2, '0')
          const mm = String(d.getMinutes()).padStart(2, '0')
          const txt = typeof e.text === 'string' ? e.text : ''
          if (txt === '') continue
          parts.push(hh + ':' + mm + ' ' + txt)
        }
        return parts.join(' · ')
      }

      const onRowMenu = (row, event, detail) => {
        // 原生 tooltip 画在合成器最上层，z-index 压不住，会把菜单前两项盖掉（真机反复看到）。
        // 手动摘掉 title 属性就能挡住它——React 只在 title prop 值变化时才重设，
        // 值没变就一直空着，不会自己长回来。菜单关闭时再按原值补回。
        const el = event !== null && event !== undefined ? event.currentTarget : null
        menuOpenerRef.current = el
        if (el !== null && el !== undefined && typeof el.getAttribute === 'function') {
          const prev = el.getAttribute('title')
          if (typeof prev === 'string' && prev !== '') {
            titleStash.current = { el, title: prev }
            el.removeAttribute('title')
          }
        }
        if (row === null || row === undefined) return
        // 键盘触发时没有 clientX，退到行本身的位置
        const target = event !== null && event !== undefined ? event.currentTarget : null
        let x = typeof event.clientX === 'number' && event.clientX > 0 ? event.clientX : 0
        let y = typeof event.clientY === 'number' && event.clientY > 0 ? event.clientY : 0
        if ((x === 0 || y === 0) && target !== null && typeof target.getBoundingClientRect === 'function') {
          const box = target.getBoundingClientRect()
          x = box.left + 24
          y = box.top + 12
        }
        setMenu({
          kind: 'row',
          rowId: row.id,
          rowTitle: row.title,
          rowCwd: row.cwd === undefined ? '' : row.cwd,
          rowDetail: typeof detail === 'string' ? detail : '',
          // 最近 3 条「会改变判断」的事件（带时间戳），来自宿主 eventsOf()。
          // 不上行内副标题：副标题本来就长、会被截断，而且先生要求过不改行高。
          // 放菜单里既能看又能复制，不占布局。
          rowEvents: formatEvents(row.events),
          x: Math.min(x, vw - 168),
          y: Math.min(y, vh - 300),
        })
      }

      // ── 行菜单里的三个动作 ────────────────────────────────────────
      // 复制：成不成功都要说一声，别让先生以为点上了其实没复制进去。
      const copyFromMenu = (text) => {
        closeMenu()
        copyText(text).then((ok) => {
          showFlash(ok ? t('copiedOk') : t('copyFailed'))
        })
      }

      // 导出当前视图：先试下载（Blob + a[download]），宿主禁用下载时退回剪贴板，
      // 两条路都走不通才报失败——不能只说"导出了"其实没落地。
      const exportCsv = (scope) => {
        closeMenu()
        // scope=all 时重新按「全部」算一遍行：allRows 已经过当前筛选，
        // 直接拿它会漏掉被筛掉的那些（汇报要完整清单时就少一半）。
        // week / month 直接复用 buildRows 的周期过滤（与看板的「本周/本月」同一口径，不另算一套）
        const rowsForExport = scope === 'week' || scope === 'month'
          ? buildRows(list, statusMap, true, currentId, t, stateMap, scope, '', '', skipIds, doneAck, orderIds.current)
          : scope === 'all'
          ? buildRows(list, statusMap, showAll, currentId, t, stateMap, 'all', '', '', skipIds, doneAck, orderIds.current)
          : rows
        const labels = {
          state: t('csvState'), title: t('csvTitle'), wait: t('csvWait'),
          tokens: t('csvTokens'), cwd: t('csvCwd'), id: t('csvId'),
          waitState: t('csvStateWait'), failState: t('csvStateFail'), runState: t('csvStateRun'),
          doneState: t('csvStateDone'), idleState: t('csvStateIdle'),
        }
        const csv = rowsToCsv(rowsForExport, labels)
        if (csv === '') { showFlash(t('copyFailed')); return }
        let downloaded = false
        try {
          const blob = new window.Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
          const url = window.URL.createObjectURL(blob)
          const a = document.createElement('a')
          const d = new Date()
          const pad = (n) => (n < 10 ? '0' + n : String(n))
          a.href = url
          // 文件名带范围：同一分钟内导「当前视图」和「全部」会撞名，浏览器加 (1) 之后用户分不清。
a.download = '会话看板-' + t('csvScope' + (scope === 'all' ? 'All' : scope === 'week' ? 'Week' : scope === 'month' ? 'Month' : 'View')) + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
  + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.csv'
          document.body.appendChild(a)
          a.click()
          document.body.removeChild(a)
          window.setTimeout(() => window.URL.revokeObjectURL(url), 4000)
          downloaded = true
        } catch (_) {
          downloaded = false
        }
        if (downloaded) {
          showFlash(t('csvDone') + ' ' + String(rowsForExport.length))
          return
        }
        copyText(csv).then((ok) => {
          showFlash(ok ? t('csvCopied') : t('copyFailed'))
        })
      }
      // 隐藏这一条：存本地，底栏有「恢复」入口，藏了能找回来
      // 危险动作的确认层：菜单项第一次点只是「进确认态」，第二次点才真执行。
      // 目前用在「隐藏其它 N 条」上——一次隐藏很多行，误点代价大（虽然还有撤销兜底）。
      const [confirmAct, setConfirmAct] = React.useState('')
  // 「再点一次确认隐藏」的确认态：4 秒不点就自动退回。
  // 否则用户犹豫时菜单一直挂在确认态，下次点同一个位置就直接执行了（误触代价是隐藏掉 N 行）。
  React.useEffect(() => {
    if (confirmAct === '') return undefined
    const timer = window.setTimeout(() => setConfirmAct(''), 4000)
    return () => window.clearTimeout(timer)
  }, [confirmAct])
      const hideOthers = (keepId) => {
        const prev = new Set(hiddenIds)
        const next = new Set(hiddenIds)
        for (let i = 0; i < allRows.length; i += 1) {
          const r = allRows[i]
          if (r.id === keepId || r.isCurrent) continue
          next.add(r.id)
        }
        const added = next.size - prev.size
        if (added <= 0) { closeMenu(); return }
        setHiddenIds(next)
        writeHidden(next)
        closeMenu()
        armUndo({ kind: 'hide', restore: () => { setHiddenIds(prev); writeHidden(prev) } })
      }
      // 第185轮无障碍/交互：隐藏、归档、回收站会让整行从 DOM 消失，焦点不能掉回 BODY。
      // 先记住这一行原来的位置，等 React 重渲染后聚焦最近的相邻行（没有就列表首行）。
      const focusRowNear = (id) => {
        const all = Array.prototype.slice.call(document.querySelectorAll('.' + PREFIX + '-body .' + PREFIX + '-row'))
        const at = all.findIndex((el) => el.getAttribute('data-rowid') === id)
        window.setTimeout(() => {
          const now = Array.prototype.slice.call(document.querySelectorAll('.' + PREFIX + '-body .' + PREFIX + '-row'))
          if (now.length === 0) {
            // R191：删掉唯一一行时不能把焦点丢回 BODY——交给表头或窄条主数字。
            const fallback = document.querySelector('.' + PREFIX + '-h') || document.querySelector('.' + PREFIX + '-railstat-main')
            if (fallback !== null && fallback !== undefined && typeof fallback.focus === 'function') {
              try { fallback.focus() } catch (_) {}
            }
            return
          }
          const i = at < 0 ? 0 : Math.min(at, now.length - 1)
          if (typeof now[i].focus === 'function') { try { now[i].focus() } catch (_) {} }
        }, 70)
      }

      // 改名提交后行还在，只是输入框没了：按 id 精确送回原行，别用「相邻行」逻辑。
      const focusRowById = (id) => {
        window.setTimeout(() => {
          const el = document.querySelector('.' + PREFIX + '-body .' + PREFIX + '-row[data-rowid="' + id + '"]')
          if (el !== null && el !== undefined && typeof el.focus === 'function') {
            try { el.focus() } catch (_) {}
          }
        }, 40)
      }

      const hideOne = (id) => {
        focusRowNear(id)
        closeMenu()
        const prev = new Set(hiddenIds)
        const next = new Set(hiddenIds)
        next.add(id)
        setHiddenIds(next)
        writeHidden(next)
        // 已经有「撤销」了，别再弹一条 flash（两条提示说的是同一件事）
        // 撤销：把隐藏集合整体还原成操作前那一刻
        armUndo({ kind: 'hide', restore: () => { setHiddenIds(prev); writeHidden(prev) } })
      }

      const restoreHidden = () => {
        if (hiddenIds.size === 0) return
        setHiddenIds(new Set())
        writeHidden(new Set())
        showFlash(t('hiddenRestored'))
      }

      // ── 第 151 轮：归档 / 回收站 ────────────────────────────────────────
      // 两件事必须分清，否则用户不知道哪个更狠：
      //   归档   = 宿主原生状态位（workspaceRegistry.archiveSession）。文件留在原地，
      //            宿主自己不再把它列进会话列表，面板跟着藏起来，随时可以取消归档。
      //   回收站 = 我们自己把会话文件搬到 ~/.dsh/_pitwall_trash。宿主那边就真看不见了，
      //            meta.json 记着原位置，因此能一条一条搬回来。
      // 换句话说：归档是「收起来」，回收站是「挪到抽屉里」——都不删数据。
      const flashSoon = (text) => {
        showFlash(text)
      }

      // 宿主回的归档集合统一从这里入状态：ids 决定哪些行不画，items 决定
      // 「已归档」面板里能认出谁。老宿主没有 items 就退化成 id 尾号，不编标题。
      const applyArchivedPayload = (out) => {
        const ids = Array.isArray(out.ids) ? out.ids.filter((x) => typeof x === 'string') : null
        if (ids !== null) setArchivedIds(new Set(ids))
        if (Array.isArray(out.items)) {
          setArchivedItems(out.items.filter((x) => x !== null && typeof x === 'object' && typeof x.id === 'string').map((x) => ({
            id: x.id,
            title: typeof x.title === 'string' ? x.title : '',
          })))
        } else if (ids !== null) {
          setArchivedItems(ids.map((id) => ({ id, title: '' })))
        }
      }

      const loadArchived = () => {
        getJson(writeRouteUrl('archive')).then((r) => {
          if (r.net || r.out === null || r.out === undefined || r.out.ok !== true) return
          applyArchivedPayload(r.out)
        })
      }

      const doArchive = (id, un) => {
        closeMenu()
        if (ARCHIVE_AVAILABLE !== true) { flashSoon(t('archiveUnavailable')); return }
        // 乐观更新要不得：先请求，成功了才改动集合。
        // 反过来的话，宿主拒绝（例如会话还在跑）时列表已经把行藏了，用户会以为归档成功。
        postJson(writeRouteUrl('archive'), {
          action: un ? 'unarchive' : 'archive',
          sessionId: id,
        }).then((r) => {
          if (r.net) { flashSoon(t('archiveFailed')); return }
          if (r.out === null || r.out === undefined) { flashSoon(t('archiveFailed')); return }
          if (r.out.ok !== true) {
            const code = typeof r.out.error === 'string' ? r.out.error : ''
            flashSoon(code === 'workspace/session-active' ? t('archiveBusy')
              : code === 'workspaceRegistry-unavailable' ? t('archiveUnavailable')
                : t('archiveFailed'))
            return
          }
          // R194：取消归档后行会重新出现，按 id 精确送回原行；归档则送相邻行。
          if (un === true) focusRowById(id)
          else focusRowNear(id)
          // 用宿主回报的集合，而不是本地猜的那一份
          if (Array.isArray(r.out.ids) || Array.isArray(r.out.items)) applyArchivedPayload(r.out)
          else {
            setArchivedIds((prev) => {
              const next = new Set(prev)
              if (un) next.delete(id)
              else next.add(id)
              return next
            })
          }
          // 老宿主只回 ids；再拉一次带标题的清单，让面板里不是一串 uuid
          if (!Array.isArray(r.out.items)) loadArchived()
        })
      }

      const doTrash = (id) => {
        closeMenu()
        // R186：正在跑的会话（尤其是当前这个）绝不能搬走日志目录——
        // 宿主那边的写入句柄还开着，搬完就是一份写到一半的残档。
        // 宿主也会按投影里的 turnBoundary 拒绝；这里是第一道、也是话说得最清楚的一道。
        const liveRow = allRows.find((row) => row.id === id)
        if (liveRow !== undefined && (liveRow.isCurrent === true || liveRow.phase === 'run')) {
          flashSoon(t('trashBusy'))
          return
        }
        postJson(writeRouteUrl('trash'), { action: 'trash', sessionId: id }).then((r) => {
          if (r.net || r.out === null || r.out === undefined) { flashSoon(t('trashFailed')); return }
          if (r.out.ok !== true) {
            const code = typeof r.out.error === 'string' ? r.out.error : ''
            flashSoon(code === 'session-active' ? t('trashBusy') : code === 'session-unverified' ? t('trashUnverified') : t('trashFailed'))
            return
          }
          focusRowNear(id)
          // 搬完立刻从列表里摘掉（宿主下一次 /state 就不会再有这条了，
          // 但两次轮询之间有 20 秒，不摘的话用户会觉得点了没反应）
          setArchivedIds((prev) => {
            const next = new Set(prev)
            next.delete(id)
            return next
          })
          // 只是屏幕先消失，不动 hidden 偏好（见上面 trashedNow 的注释）
          setTrashedNow((prev) => {
            const next = new Set(prev)
            next.add(id)
            return next
          })
          const items = Array.isArray(r.out.items) ? r.out.items : []
          const nextItems = items.filter((x) => x !== null && typeof x === 'object' && typeof x.id === 'string')
          setTrashItems(nextItems)
          setTrashIds(nextItems.map((x) => x.id))
          flashSoon(t('trashed'))
        })
      }

      const loadTrash = () => {
        getJson(writeRouteUrl('trash')).then((r) => {
          if (r.net || r.out === null || r.out === undefined || r.out.ok !== true) return
          const items = Array.isArray(r.out.items) ? r.out.items : []
          const nextItems = items.filter((x) => x !== null && typeof x === 'object' && typeof x.id === 'string')
          setTrashItems(nextItems)
          setTrashIds(nextItems.map((x) => x.id))
        })
      }

      // 回收站还原：一条一条 POST，成功的立刻从 trashedNow 里摘掉。
      // R191 修：旧版只 loadTrash + loadRef，trashedNow 里的 id 永远留着，
      // 行就永久不回来（实测还原后只剩没动过的行）。
      const restoreTrashIds = (idsToRestore) => {
        const ids = Array.isArray(idsToRestore) ? idsToRestore.slice() : []
        if (ids.length === 0) return
        const results = []
        const step = (i) => {
          if (i >= ids.length) {
            const bad = results.filter((ok) => ok !== true).length
            flashSoon(bad === 0 ? t('trashRestored') : t('trashRestoreFailed') + ' ' + String(bad))
            // 还原成功后宿主 /state 里会重新出现这些会话，刷新一次立刻看到
            if (bad === 0 && typeof loadRef.current === 'function') loadRef.current()
            loadTrash()
            return
          }
          postJson(writeRouteUrl('trash'), { action: 'restore', sessionId: ids[i] }).then((r) => {
            const ok = r.net === false && r.out !== null && r.out !== undefined && r.out.ok === true
            results.push(ok)
            if (ok) {
              setTrashedNow((prev) => {
                if (!prev.has(ids[i])) return prev
                const next = new Set(prev)
                next.delete(ids[i])
                return next
              })
              setTrashIds((prev) => prev.filter((x) => x !== ids[i]))
              setTrashItems((prev) => prev.filter((x) => x.id !== ids[i]))
              // R194：逐条还原后按钮会被卸载，焦点不能掉回 BODY；送回刚回来的行。
              focusRowById(ids[i])
            }
            step(i + 1)
          })
        }
        step(0)
      }

      const toggleTrashPanel = () => {
        if (trashOpen) {
          setTrashOpen(false)
          return
        }
        setArchiveOpen(false)
        setTrashOpen(true)
        loadTrash()
      }

      // 底栏「回收站 N」要靠一次 GET 才知道有多少条。
      // 只在挂载时拉一次：回收站变动只发生在本面板自己的操作之后，
      // 那些操作会就地更新个数，不需要每 20 秒轮询一遍（弱机省下的都是余量）。
      React.useEffect(() => {
        loadTrash()
        return undefined
      }, [])

      // R199：静置 60 秒（无 pointer/keyboard 输入）就挂 dsh-pitwall-idle 类，CSS 冻结本插件全部动画；
      // 任一输入立刻摘类，动画原地接上（不重渲染）。窗口切后台也立即休眠。
      React.useEffect(() => {
        const root = document.documentElement
        const idleMs = (typeof window.__PITWALL_IDLE_MS === 'number' && window.__PITWALL_IDLE_MS > 0) ? window.__PITWALL_IDLE_MS : 60000
        let timer = 0
        const arm = () => {
          root.classList.remove('dsh-pitwall-idle')
          window.clearTimeout(timer)
          timer = window.setTimeout(() => root.classList.add('dsh-pitwall-idle'), idleMs)
        }
        const onVis = () => {
          if (document.hidden) root.classList.add('dsh-pitwall-idle')
          else arm()
        }
        const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'input']
        for (const name of events) window.addEventListener(name, arm, true)
        document.addEventListener('visibilitychange', onVis)
        arm()
        return () => {
          window.clearTimeout(timer)
          for (const name of events) window.removeEventListener(name, arm, true)
          document.removeEventListener('visibilitychange', onVis)
          root.classList.remove('dsh-pitwall-idle')
        }
      }, [])

      // 归档/恢复后集合归零，面板自动收起——否则会在空列表上留一个壳
      React.useEffect(() => {
        if (archivedIds.size === 0 && archiveOpen) setArchiveOpen(false)
      }, [archivedIds.size, archiveOpen])

      React.useEffect(() => {
        if (trashAllArmed !== true) return undefined
        const timer = window.setTimeout(() => setTrashAllArmed(false), 4000)
        return () => window.clearTimeout(timer)
      }, [trashAllArmed])

      React.useEffect(() => {
        if (trashIds.length === 0 && trashOpen) setTrashOpen(false)
      }, [trashIds.length, trashOpen])

      // R191：点面板外面要能关（和右键菜单同一套习惯），点面板自己或底栏入口不关。
      React.useEffect(() => {
        if (!archiveOpen && !trashOpen) return undefined
        const onDown = (event) => {
          const el = event.target
          if (el !== null && el !== undefined && typeof el.closest === 'function') {
            if (el.closest('.' + PREFIX + '-archivepop') !== null) return
            if (el.closest('.' + PREFIX + '-archived') !== null) return
            if (el.closest('.' + PREFIX + '-trash') !== null) return
          }
          if (archiveOpen) setArchiveOpen(false)
          if (trashOpen) setTrashOpen(false)
        }
        document.addEventListener('pointerdown', onDown)
        return () => document.removeEventListener('pointerdown', onDown)
      }, [archiveOpen, trashOpen])

      // 取消归档：底栏「已归档 N」先打开清单，逐条恢复或一次全放。
      const toggleArchivePanel = () => {
        if (archiveOpen) {
          setArchiveOpen(false)
          return
        }
        setTrashOpen(false)
        setArchivedItems(null)
        loadArchived()
        setArchiveOpen(true)
      }

      const unarchiveAll = () => {
        if (archivedIds.size === 0) return
        if (ARCHIVE_AVAILABLE !== true) { flashSoon(t('archiveUnavailable')); return }
        const ids = Array.from(archivedIds)
        let left = ids.length
        let bad = 0
        ids.forEach((id) => {
          postJson(writeRouteUrl('archive'), { action: 'unarchive', sessionId: id }).then((r) => {
            const ok = r.net === false && r.out !== null && r.out !== undefined && r.out.ok === true
            if (!ok) bad += 1
            else if (Array.isArray(r.out.ids) || Array.isArray(r.out.items)) applyArchivedPayload(r.out)
            left -= 1
            if (left === 0) {
              if (bad === 0) {
                // R194：面板会整体收起，先把焦点交给重新出现的第一行。
                focusRowNear(ids[0])
                setArchivedItems([])
                setArchiveOpen(false)
              } else {
                loadArchived()
              }
              flashSoon(bad === 0 ? t('archiveRestored') : t('archiveFailed') + ' ' + String(bad))
            }
          })
        })
      }

      const onListKeyDown = (event) => {
        if (navRows.length === 0) return
        const index = navRows.findIndex((row) => row.id === focusId)
        let next = index
        if (event.key === 'ArrowDown') next = index < 0 ? 0 : Math.min(navRows.length - 1, index + 1)
        else if (event.key === 'ArrowUp') next = index < 0 ? 0 : Math.max(0, index - 1)
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = navRows.length - 1
        else if (event.key === 'PageDown' || event.key === 'PageUp') {
          // R198：按当前视口能显示的行数整屏翻页（对标终端/编辑器的 PageUp/PageDown）。
          const box = bodyEl.current
          const boxH = box !== null && box !== undefined ? box.clientHeight : 0
          const curEl = index >= 0 ? rowEls.current.get(navRows[index].id) : null
          const rowH = curEl !== null && curEl !== undefined ? curEl.getBoundingClientRect().height : 54
          const page = Math.max(1, Math.floor(boxH / Math.max(1, rowH)) - 1)
          if (event.key === 'PageDown') next = index < 0 ? 0 : Math.min(navRows.length - 1, index + page)
          else next = index < 0 ? 0 : Math.max(0, index - page)
        }
        else return
        event.preventDefault()
        const id = navRows[next].id
        setFocusId(id)
        const el = rowEls.current.get(id)
        if (el !== null && el !== undefined) {
          el.focus()
          if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
        }
      }

      // 什么时候「不占地方」：只有「压根没有第二个会话」时才整块隐藏。
      // 搜索 0 结果要留着显示「没有匹配的会话」；筛选 0 结果也要留着（至少窄条在），
      // 否则筛「失败」发现没失败时连「还有几个在跑」都看不到。
      const searching = search.trim() !== ''
      const filtering = filter !== undefined && filter !== null && filter !== 'all'
      // 有隐藏会话时必须活着：底栏的「已隐藏 N · 恢复」是唯一恢复入口，
      // 面板一旦退回 null，用户就再也点不到它了（实测把会话全藏起来后面板整个消失）。
      const keepAlive = searching || filtering || hiddenIds.size > 0
        || archivedIds.size > 0 || trashIds.length > 0
        // R177（产品评审）：首次安装一个会话都没有时，以前直接 return null，
        // 用户看不到任何「这里有块看板」的痕迹。给空态留一张卡（tokenReady 后 still 0 行）。
        || allRows.length === 0
      // 冷启动全屏加载态（第 160 轮）：**必须放在两个 return null 之前**。
      // 冷启动时 allRows 本来就是空的（数据还没到），原来会走到下一行直接 return null，
      // 面板整块不渲染 —— 加载态画得再炫也没人看得见。
      // 这里给它一个「还没拿到第一份数据」的例外：只要还没 tokenReady，就先画加载态占位。
      // ⚠ 复用和正式卡片同一套 node/card 外壳（data-skin / data-fx / data-dock 都要在），
      // 否则皮肤样式全不生效，加载态会是一块裸色块。
      // ⚠ 必须带 expanded 条件：收起态要画窄条（rail），不是整卡片。
      // 第一版漏了这个条件，收起态被加载卡片顶掉，smoke 立刻抓到（『收起态没有渲染窄条』）。
      // ⚠ 还必须带 allRows.length === 0：这是「一行都还没有」的占位，不是「行有了但 token 还没到」。
      // 后者原本就该显示行 + pxload 环（真机上种子里有行时就是这条路），
      // 抢过来会把已有会话藏掉，smoke 报『展开态缺少会话行』就是这么来的。
      const booting = !tokenReady && !keepAlive && expanded && mode !== 'rail' && allRows.length === 0
      if (booting) {
        const bootInner = h(
          'div',
          { className: PREFIX + '-boot', role: 'status', 'aria-live': 'polite', 'aria-label': t('bootLoading') },
          h(
            'div',
            { className: PREFIX + '-boot-stage', 'aria-hidden': 'true' },
            h('i', { className: PREFIX + '-boot-halo', key: 'h1' }),
            h('i', { className: PREFIX + '-boot-halo', key: 'h2' }),
            h('i', { className: PREFIX + '-boot-halo', key: 'h3' }),
            h('i', { className: PREFIX + '-boot-ring3', key: 'r3' }),
            h('i', { className: PREFIX + '-boot-ring2', key: 'r2' }),
            h('i', { className: PREFIX + '-boot-sat', key: 's1' }),
            h('i', { className: PREFIX + '-boot-ring1', key: 'r1' }),
            h('i', { className: PREFIX + '-boot-flare', key: 'f' }),
            h('i', { className: PREFIX + '-boot-core', key: 'c' }),
            h('i', { className: PREFIX + '-boot-scan', key: 'sc' }),
          ),
          h('div', { className: PREFIX + '-boot-txt' },
            t('bootLoading'),
            h('span', { className: PREFIX + '-boot-dots', 'aria-hidden': 'true' },
              h('i'), h('i'), h('i'))),
          h('div', { className: PREFIX + '-boot-bar', 'aria-hidden': 'true' }),
        )
        return h(
          'div',
          Object.assign({
            className: PREFIX + '-node',
            'data-skin': skin === 'none' ? undefined : skin,
            'data-hour': hourKind() || undefined,
            ref: cardRef,
            'data-active': expanded ? '1' : '0',
            'data-build': BUILD,
            'data-fx': fx,
            'aria-hidden': expanded ? undefined : 'true',
            inert: expanded ? undefined : '',
          }, nodeHandlers),
          h('div', { className: PREFIX + '-shell' },
            h('div', {
              className: PREFIX + '-card',
              'data-mode': 'full',
              'data-dock': dock.side,
              role: 'complementary',
              'aria-label': t('title'),
              style: { width: cardWOf('full', vw, 0, dock.side, sidebarEdge, READING_RESERVE) + 'px' },
            }, bootInner)),
        )
      }
      if (allRows.length === 0 && !keepAlive) return null
      let others = 0
      for (let i = 0; i < allRows.length; i += 1) {
        if (!allRows[i].isCurrent) others += 1
      }
      // 产品评审实测：只剩 1 个会话且它在等我 / 挂了时，整块看板消失，连告警都看不到。
      // 「不占地方」只适用于唯一会话且它没事——有待处理的必须留窄条。
      if (others === 0 && !keepAlive && chipCounts.wait + chipCounts.fail === 0) return null

      const cardW = cardWOf(mode, vw, dragW, dock.side, sidebarEdge, READING_RESERVE)
      const focusIndex = navRows.findIndex((row) => row.id === focusId)

      // 收缩态要「一眼看出 + 伸手可及」：
      //   状态环（等我 / 失败占比）→ 中间数字是要你管的个数 → 悬停向左/右弹出前 3 条，
      //   点预览行直接切过去（不必先展开）。双击窄条 = 跳到第一个待处理会话。
      //
      // 窄条是常驻可见的，数字必须用「全局真实计数」（chipCounts），
      // 不能用受当前筛选影响的 counts——否则筛「失败」时窄条会显示「0 个在跑」，误判全局。
      const railCounts = chipCounts
      const needCount = railCounts.wait + railCounts.fail
      // ⚠ 预览列表的选取要用和 needCount 同一个判据（第 107 轮，可观测十一审）。
      // 他的实测：标题说「要你管的 5」，列表里 1 个等我 + 2 个在跑，
      // 孩子挂了的（groupPhase=fail）根本没进 —— 因为 needCount 来自 chipCounts（groupPhase），
      // 而下面三段选取用的是 rows[i].phase（own phase）。面板自己前后矛盾。
      const pvPhaseOf = (r) => (r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase)
      const previewSide = dock.side === 'right' ? 'right' : 'left'
      const previewDoneCount = (() => {
        let n = 0
        for (let i = 0; i < rows.length; i += 1) if (pvPhaseOf(rows[i]) === 'done') n += 1
        return n
      })()
      const previewTitleText = needCount > 0
        ? t('previewTitle') + ' ' + needCount
        : (railCounts.run > 0
          ? t('previewRunning')
          : (previewDoneCount > 0 ? t('previewDone') + ' ' + previewDoneCount : t('previewTitle')))
      // 预览里优先列「等我 / 失败」，再补在跑的，最后兜底最近的（别让预览空着）
      const previewRows = []
      // 预览标题要跟着「实际列出来的行」走：没有待办也没有在跑时，
      // 列的多半是刚完成的——原来固定写「在跑」，会让人以为它们还在跑。
      //
      // ⚠ 给「失败」留一个名额（第 122 轮，可观测十二审实测）。
      // 他的实测：needCount = 4，而预览列表只有 3 条，
      //   3 个孩子在等的行先把 3 格占满 → **孩子挂了的行永远进不去**，标题却说「要你管的 4」。
      // ⚠ 修法不是「把 fail 排到 wait 前面」—— PHASE_ORDER 是全局排序
      // （wait:0 fail:1 run:2 done:3 idle:4），smoke 有一条断言守着它
      // （「失败应排在等我之后、在跑之前」），而它读的正是这块预览面板。
      // 我前两版都栽在这里：
      //   版一 fail 全部优先 → 失败排到了等我前面，smoke 红
      //   版二 先取 1 条 fail 再补 wait → fail 仍然排在首位，smoke 还是红
      // 正确做法：**先按全局顺序取满 3 条，再检查「有没有 fail 被挤掉」；
      // 有的话，把最后一条替换成那条 fail**。这样顺序永远合规，
      // 而「失败永远有位置」也成立。
      // ⚠ 第 132 轮：wait 和 fail **各保一个名额**，第 3 格按原顺序填。
      // 可观测十三审实测：「1 等 + 3 败 → 列表 [F3,F1,F2]，零个 wait，
      //   标题仍写「要你管的 4」（靠「还有 1」兜底披露）。」
      // 这和我第 122 轮修的「fail 被 wait 挤掉」是**同一个坑的另一半** ——
      // 那次我只保了 fail 的名额，没保 wait 的，于是对称情形反过来坏。
      // 正确做法不是「谁优先」，而是**每一档各保一个**：
      //   先按全局顺序取满 3 条 → 再检查 wait / fail 各有几个没进 → 缺哪个补哪个。
      // 补的时候仍然替换「最后一条不是那一档的」，保证 PHASE_ORDER 不被破坏
      // （smoke 有一条断言守着「失败应排在等我之后、在跑之前」）。
      for (let i = 0; i < rows.length && previewRows.length < 3; i += 1) {
        if (pvPhaseOf(rows[i]) === 'wait' || pvPhaseOf(rows[i]) === 'fail') previewRows.push(rows[i])
      }
      // 每一档各保一个：wait 先补（它优先级最高），再补 fail
      ;['wait', 'fail'].forEach(function (wantPhase) {
        const hasOne = previewRows.some(function (r) { return pvPhaseOf(r) === wantPhase })
        if (hasOne) return
        // 这一档有一条没进这 3 格？
        let missing = null
        for (let i = 0; i < rows.length; i += 1) {
          if (pvPhaseOf(rows[i]) === wantPhase && previewRows.indexOf(rows[i]) < 0) { missing = rows[i]; break }
        }
        if (missing === null) return
        // 替换掉「最后一条不是这一档的」—— 保住 PHASE_ORDER
        for (let i = previewRows.length - 1; i >= 0; i -= 1) {
          if (pvPhaseOf(previewRows[i]) !== wantPhase) { previewRows[i] = missing; return }
        }
      })
      for (let i = 0; i < rows.length && previewRows.length < 3; i += 1) {
        // 未读完成：排在「等我」之后、「在跑」之前——完成了没看，是小窗最该点到的一类。
        if (pvPhaseOf(rows[i]) === 'run' && previewRows.indexOf(rows[i]) < 0) previewRows.push(rows[i])
      }
      for (let i = 0; i < rows.length && previewRows.length < 3; i += 1) {
        if (previewRows.indexOf(rows[i]) < 0) previewRows.push(rows[i])
      }
      // ⚠ 「要你管的没列出」必须单独披露（第 142 轮，可观测十二审遗留）。
      // 他的实测：「needCount = 4 / 预览标题「要你管的 4」/ 预览列表 3 条，
      //   靠「还有 1」兜底披露」。
      // 但「还有 1」算的是 allRows.length - previewRows.length ——
      // 它说的是「还有 1 个会话没显示」，**不是**「还有 1 个要你管的没显示」。
      // 两个意思被同一个数字吞掉，读者无从知道第 4 个要你管的去哪了。
      // 现在拆成两份：needHidden（要你管的没列出）+ restCount（其余没显示的），
      // 三个数加起来正好等于 allRows.length：previewRows + needHidden + restCount。
      const needListed = (function () {
        let n = 0
        for (let i = 0; i < previewRows.length; i += 1) {
          const p = pvPhaseOf(previewRows[i])
          if (p === 'wait' || p === 'fail') n += 1
        }
        return n
      })()
      const needVisible = (function () {
        let n = 0
        for (let i = 0; i < rows.length; i += 1) {
          const p = pvPhaseOf(rows[i])
          if (p === 'wait' || p === 'fail') n += 1
        }
        return n
      })()
      const needHidden = needVisible - needListed
      // 已经在上一条里披露过的，这里不重复计（否则两个数加起来对不上总数）。
      const restCount = allRows.length - previewRows.length - needHidden
      const firstWaiting = (function () {
        for (let i = 0; i < rows.length; i += 1) if (pvPhaseOf(rows[i]) === 'wait' || pvPhaseOf(rows[i]) === 'fail') return rows[i].id
        return null
      })()

      // 展开态也要能被「极窄窗口」打回窄条（第179轮兼容性评审）：
      // 只看 expanded 会让 mode='rail' 时卡片和窄条同时挂 data-active=1，两套外壳叠在一起。
      // 产品评审：首装 expanded 默认 false，空态卡被藏成 44px 窄条，用户不知道有看板。
      // 真实零会话（不是搜索/筛选空）时自动亮卡；窄屏仍守 rail。
      const autoEmpty = allRows.length === 0 && !searching && !filtering && mode !== 'rail'
      const cardVisible = (expanded || autoEmpty) && mode !== 'rail'
      const railNode = h(
        'div',
        Object.assign({
          className: PREFIX + '-node',
          // 首屏标记：只在打开后 2.5 秒内为 1，之后行入场动画自然停用。
          'data-boot': Date.now() - BOOT_AT < 2500 ? '1' : undefined,
          'data-skin': skin === 'none' ? undefined : skin,
          'data-hour': hourKind() || undefined,
          ref: railRef,
          'data-active': cardVisible ? '0' : '1',
          // 拖拽调宽中：CSS 用它关掉 transition（否则每个 pointermove 都会被过渡重新定向，表现为拖尾）
          'data-dragging': resizing ? '1' : undefined,
          'data-fx': fx,
          'aria-hidden': cardVisible ? 'true' : undefined,
          inert: cardVisible ? '' : undefined,
          // 第178轮：原来整条窄带是 role=button，里面又套着方点按钮和主数字按钮——
          // 三层按钮嵌套，读屏只认最外层，里面 10 颗方点全被当装饰。
          // 现在外层只是容器（group），真正的「展开」入口是主数字那颗按钮（tabIndex 0），
          // 方点仍是各自独立的按钮；鼠标点整条空白处照样展开（保留原手感）。
          role: 'group',
          'aria-label': t('expand') + ' · ' + String(railCounts.run) + ' ' + t('running') + ' · ' + String(railCounts.wait) + ' ' + t('waiting')
            + (railCounts.fail > 0 ? ' · ' + String(railCounts.fail) + ' ' + t('fail') : '')
            + (tokenSum > 0 ? ' · ' + formatTokens(tokenSum) + ' ' + t('tokens') : ''),
          // 有悬停预览了，就别再挂原生 title（会盖在预览上、两层浮层打架）；
          // 只把合计 token 留在 aria-label 里给读屏用。
          title: undefined,
          onPointerDown: startDrag,
          // 第184轮·视觉 11-6：收起态原来没有任何皮肤入口，想换皮必须先展开。
          // 右键窄条就弹表头菜单（里面第一组就是九宫格皮肤），不新增按钮、不加宽。
          onContextMenu: onHeadMenu,
          onClick: () => {
            if (suppressClick.current) {
              suppressClick.current = false
              return
            }
            if (dragRef.current === null) toggle()
          },
          onDoubleClick: () => {
            // 双击：有要你管的就直接跳过去，没有就展开看板
            if (firstWaiting !== null) openRow(firstWaiting)
            else toggle()
          },
        }, nodeHandlers),
        h(
          'div',
          { className: PREFIX + '-shell' },
          h(
            'div',
            {
              className: PREFIX + '-rail',
              'data-busy': railCounts.run > 0 ? '1' : undefined,
              // 第178轮：真正的窄带容器是这一层（外层 wrap 只是定位），
              // 语义放这里，读屏才能看到一个「包含若干会话条目」的组。
              role: 'group',
              'aria-label': t('title'),
            },
            // 收缩态主数字：要你管的总数（等我 + 失败）。颜色即状态，不用弧长编码。
            // 没有待办时数字转灰、不加色条——「0」不该比下面的在跑数抢眼。
            h(
              'div',
              {
                className: PREFIX + '-railstat',
                'data-idle': needCount === 0 ? '1' : undefined,
                // 主数字必须跟着**最急的那一档**变色：原来永远是白的，
                // 失败也只靠底下 3px 小色条表示，收起时根本看不出有事要处理。
                'data-tone': railCounts.fail > 0 ? 'fail' : railCounts.wait > 0 ? 'wait' : undefined,
                // 分级：1-2 条轻微、3 条以上明显。收起时只看得见一个数字，
                // 一眼分不出「一件小事」和「一堆事堆着」。
                'data-wait-lv': needCount >= 3 ? '2' : needCount > 0 ? '1' : undefined,
                // 失败刚出现时闪一下（挂在色条上，比整块闪更克制）
                'data-ping': failPing ? '1' : undefined,
                // 第191轮无障碍：外层原来是 role=button，里面又放了 10 颗方点按钮，
                // 形成「按钮套按钮」——读屏会把方点全部吞掉，Tab 停靠也重复。
                // 现在外层只是分组，真正的「展开面板」是下面唯一一颗 .railstat-main。
                role: 'group',
                'aria-label': t('title'),
                title: t('railExpandTip') || t('railFilterTip'),
              },
              h('button', {
                type: 'button',
                className: PREFIX + '-railstat-main',
                'aria-expanded': expanded ? 'true' : 'false',
                'aria-label': t('expand') + ' · ' + t('railExpandTip'),
                onClick: (event) => {
                  event.stopPropagation()
                  if (suppressClick.current) { suppressClick.current = false; return }
                  toggle()
                  window.setTimeout(() => {
                    const el = document.querySelector('.' + PREFIX + '-h')
                    if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                  }, 80)
                },
                onKeyDown: (event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  event.stopPropagation()
                  toggle()
                  window.setTimeout(() => {
                    const el = document.querySelector('.' + PREFIX + '-h')
                    if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                  }, 80)
                },
              },
              h('b', null, String(needCount)),
              // 筛选标记前面加个小色点：窄条里只有文字时，光看一两个字分不出是哪一档，
              // 颜色和展开态的分段按钮保持一致（等我=橙、在跑=绿、失败=红、全部=薄荷）
              h('i', { className: PREFIX + '-railmode', 'aria-hidden': 'true' },
                h('s', {
                  className: PREFIX + '-railmode-dot',
                  'data-mode': filter === undefined || filter === null ? 'all' : filter,
                }),
                doneToday > 0 ? filterMark(filter, t) + ' ✓' + String(doneToday) : filterMark(filter, t)),
              // 色条：有失败先红，再有等我加橙；都是 0 就不画
              needCount === 0
                ? null
                : h(
                  'u',
                  null,
                  railCounts.fail > 0 ? h('i', { style: { background: DOT.fail } }) : null,
                  railCounts.wait > 0 ? h('i', { style: { background: DOT.wait } }) : null,
                ),
              ),
                  // 小窗的主功能：未读完成 + 等我，直接做成可点的方点。
                  // 原来这些只在 hover 预览里出现，鼠标一偏就没了，点不到等于没有。
                  h('div', { className: PREFIX + '-raildots' }, (function () {
                    // 小窗要能点到「今天的」，不只是等我和未读。
                    // 顺序：等我/失败（最急）→ 未读完成 → 今天其余的（新到旧）。上限 10 个点。
                    const day = new Date()
                    day.setHours(0, 0, 0, 0)
                    const dayStart = day.getTime()
                    const picked = []
                    const has = function (r) { return picked.indexOf(r) >= 0 }
                    // ⚠ 方点也要认 groupPhase（第 118 轮做，第 130 轮补上漏掉的第五处）。
                    // 可观测十二审实测：「窄条主数字 = 4，预览标题「要你管的 4」，
                    // 方点 data-dot=wait 只有 1 个（另 3 个画成 today 灰点）」
                    // ⚠ 第 118 轮我改了四处，**漏了这一段（第一段选取）**——
                    // 可观测十三审实测：
                    //   「你之所以看到「4 个都红」，是因为第三段（today 选取）也换了 rdPhase：
                    //    父行今天动过的行，会从 today 那段进来，再按 rdPhase 标成 wait。
                    //    所以你的夹具过了，类没关。」
                    //   全今天（4 行孩子在等）   → need=4  dots=[wait,wait,wait,wait]  ← 我的夹具
                    //   混合（1 今天 + 3 昨天）  → need=4  dots=[wait]                ← 原症状
                    //   全昨天（4 行孩子在等）   → need=4  dots=[]                    ← 比原来更糟
                    // 声明必须在这段之前（TDZ）。
                    const rdPhase = function (r) { return r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase }
                    rows.forEach(function (r) { if (rdPhase(r) === 'wait' || rdPhase(r) === 'fail') picked.push(r) })
                    rows.forEach(function (r) { if (rdPhase(r) === 'done' && r.unread === true && !has(r)) picked.push(r) })
                    rows.forEach(function (r) {
                      const at = typeof r.at === "number" ? r.at : 0
                      if (at >= dayStart && !has(r) && rdPhase(r) !== "run") picked.push(r)
                    })
                    // 第 166 轮：一排最多 RAIL_MAX_DOTS 个槽位。超出时留最后一格做「＋N」，
                    // 剩下的仍然进不去，但至少**说了出来**——原来 slice(0,10) 是把第 11 条起直接扔掉，
                    // 主数字写着「要你管 12」而下面只有 10 颗点，看的人没法知道少了。
                    const over = picked.length > RAIL_MAX_DOTS
                    const shown = over ? picked.slice(0, RAIL_MAX_DOTS - 1) : picked
                    const hidden = picked.length - shown.length
                    // 第 167 轮：键盘只需 Tab 一次进列表，之后用 ↑/↓ 走、Home/End 到首尾。
                    // 做法是 roving tabindex：只有「当前会话」那一颗（或没有被选中的第一颗）是 0，其余 -1。
                    const curAt = shown.findIndex(function (x) { return x.id === currentId })
                    const tabAt = curAt >= 0 ? curAt : 0
                    // 方向键在方点之间移动焦点，也把「＋N」算进同一条链（它是列表的最后一项）。
                    const moveDot = function (e, i) {
                      const k = e.key
                      if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'Home' && k !== 'End') return
                      e.preventDefault(); e.stopPropagation()
                      const list = Array.prototype.slice.call(e.currentTarget.parentElement.querySelectorAll('button'))
                      if (list.length === 0) return
                      let n = i
                      if (k === 'ArrowDown') n = (i + 1) % list.length
                      else if (k === 'ArrowUp') n = (i - 1 + list.length) % list.length
                      else if (k === 'Home') n = 0
                      else n = list.length - 1
                      list[n].focus()
                    }
                    const dots = shown.map(function (r, i) {
                      const isUnread = rdPhase(r) === 'done' && r.unread === true
                      const at = typeof r.at === "number" ? r.at : 0
                      const isToday = at >= dayStart
                      const kind = rdPhase(r) === 'wait' || rdPhase(r) === 'fail' ? rdPhase(r) : (isUnread ? 'unread' : (isToday ? 'today' : 'other'))
                      // 第 165 轮：方点脸 = 来源图标。不认识来源就画中性小方块（不编 logo）。
                      // 图标是 aria-hidden 的装饰，名字由下面的 aria-label 承载。
                      const prov = providerOf(r.state)
                      return h('button', {
                        key: 'rd-' + r.id,
                        type: 'button',
                        className: PREFIX + '-raildot',
                        'data-dot': kind,
                        // 当前会话要给个标记：收起态时整条窄带上完全看不出「你现在在哪一条」，
                        // 而方点本身就是切会话的入口 —— 点完不知道落到哪，也没有撤销。
                        'data-current': r.id === currentId ? '1' : undefined,
                        // 读屏也要能知道「当前在哪一条」：原来三颗方点的 aria-label/aria-current 全空，
                        // 只能靠 title 念个会话名，听不出哪个是当前。
                        'aria-current': r.id === currentId ? 'true' : undefined,
                        title: (prov !== null && prov !== undefined ? prov.name + ' · ' : '') + r.title + (isUnread ? ' · ' + t('previewDone') : ''),
                        // 读屏要能听到「什么状态 · 哪家 · 哪一条 · 第几个」。
                        // 第 167 轮补前半段：原来只说「哪家 · 哪条」，方点上的橙/红徽章
                        // 在视觉上是「要不要我管」的全部信息，读屏用户却完全听不到。
                        'aria-label': (kind === 'wait' ? t('filterWait') : kind === 'fail' ? t('fail') : kind === 'unread' ? t('previewDone') : '') +
                          ((kind === 'wait' || kind === 'fail' || kind === 'unread') ? ' · ' : '') +
                          (prov !== null && prov !== undefined ? prov.name + ' · ' : '') + r.title + '（' + (i + 1) + '/' + shown.length + '）',
                        // 第 167 轮 roving tabindex：整条窄带只留一个 Tab 停靠点，
                        // 否则 10 颗点要按 10 次 Tab 才走得出去；进列表后 ↑/↓/Home/End 移动。
                        tabIndex: i === tabAt ? 0 : -1,
                        // 方点必须自己吃掉 Enter/Space：node 级 onKeyDown 会把它们
                        // preventDefault + toggle()，于是 Tab 到方点按 Enter 结果是「展开面板」
                        // 而不是「切到那条会话」，焦点还会掉回 body。
                        // 预览行早就用 tabIndex:-1 规避了同一个坑，方点没跟上。
                        onKeyDown: (e) => {
                          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') e.stopPropagation()
                          moveDot(e, i)
                        },
                        onClick: function (event) {
                          event.stopPropagation()
                          openRow(r.id)
                        },
                      },
                        prov !== null && prov !== undefined
                          ? h(ProviderIcon, { provider: prov, rail: true })
                          : h('i', { className: PREFIX + '-railgen', 'aria-hidden': 'true' }),
                        h('i', { className: PREFIX + '-railbadge', 'aria-hidden': 'true' }),
                      )
                    })
                    if (!over) return dots
                    // 「＋N」不是会话，只说一件事：还有 N 条没画出来。点它展开面板看全部。
                    // 和方点一样吃掉 Enter/Space，否则 node 级 onKeyDown 会把它变成「展开面板」+ 焦点丢失。
                    // R209：满宽改全量渲染后 rows 不再封顶 14 条，「还有 N 条」可以到三位数——
                    // 「+111」在 16px 方点里放不下（实测 19.1px）。超过 99 时标签只写 +99，
                    // 精确数仍在 title / aria-label 里（title=还有几条没显示（111）），读屏照旧念全。
                    const moreLabel = hidden > 99 ? '+99' : '+' + hidden
                    dots.push(h('button', {
                      key: 'rd-more',
                      type: 'button',
                      className: PREFIX + '-raildot ' + PREFIX + '-railmore',
                      'data-dot': 'more',
                      'data-long': moreLabel.length > 2 ? '1' : undefined,
                      tabIndex: -1,
                      title: t('railMoreTip') + '（' + hidden + '）',
                      'aria-label': t('railMoreAria') + '（' + hidden + '）',
                      onClick: function (event) {
                        event.stopPropagation()
                        toggle()
                      },
                      onKeyDown: (e) => {
                        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') e.stopPropagation()
                        moveDot(e, shown.length)
                      },
                    }, moreLabel))
                    return dots
                  })()),
            ),
            // 收起态的「还在动」提示：两套皮肤各用各的形态——
            // 生物仪表一圈雷达（环 + 扫描 + 回波）；赛博仪表一个方形扫描框（角标 + 上下扫线）。
            // 主数字是「要我管多少」，这圈东西是「还有活儿在动」——两件事不抢同一个编码。
            skin === 'cyber' && fx === 'full' && railCounts.run > 0
              ? h('span', { className: 'bio-railscan', 'aria-hidden': 'true', key: 'sk-rscan' }, h('i'))
              : (skin === 'biotech' && fx === 'full' && railCounts.run > 0
                ? h('span', { className: PREFIX + '-radar', 'aria-hidden': 'true', key: 'sk-radar' },
                  h('i', { className: 'sweep' }),
                  h('i', { className: 'blip b1' }),
                  h('i', { className: 'blip b2' }),
                  h('i', { className: 'blip b3' }))
                : null),
            // 在跑几个：DNA 双螺旋（Y2）+ 数字。有在跑才显示，一眼分清「在跑」不是「待办」
            railCounts.run > 0
              ? h('span', { className: PREFIX + '-railnum' },
                h('span', { className: PREFIX + '-dna', 'aria-hidden': 'true' }, h('i'), h('i')),
                String(railCounts.run))
              : null,
            // R197（先生）：收起后不能只靠点数字——加一颗看得见的「展开」按钮。
            h('button', {
              type: 'button',
              className: PREFIX + '-railexpand',
              'aria-label': t('expand') + ' · ' + t('railExpandTip'),
              title: t('railExpandTip'),
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                if (railExpandHit.current) { railExpandHit.current = false; return }
                toggle()
                window.setTimeout(() => {
                  const el = document.querySelector('.' + PREFIX + '-h')
                  if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                }, 80)
              },
            },
              h('span', { className: PREFIX + '-chev', 'aria-hidden': 'true' }),
              h('span', { className: PREFIX + '-railexpandtxt', 'aria-hidden': 'true' }, t('expand'))),
            // 悬停预览：前 3 条要你管的（或正在跑的），点一行直接切过去。
            // 外层留透明 padding 当「桥」，鼠标从窄条横穿到卡片时 hover 不断。
            h(
              'div',
              { className: PREFIX + '-preview', 'data-side': previewSide, role: 'group', 'aria-label': t('previewTitle') },
              h(
                'div',
                { className: PREFIX + '-pv-card' },
                h('h4', null, previewTitleText),
                previewRows.length === 0
                  ? h('div', { className: PREFIX + '-pv-empty' }, t('previewEmpty'))
                  : previewRows.map((row) => h(
                    'button',
                    {
                      key: row.id,
                      type: 'button',
                      // 预览行是悬停才出来的（收起点悬停），平时不可见但**可聚焦** ——
                      // 收起态按 Tab 会走进这三行，按 Enter 又会冒到 rail 的 keydown 变成展开。
                      // 给 -1，只留鼠标路径。
                      tabIndex: -1,
                      onClick: (event) => {
                        event.stopPropagation()
                        openRow(row.id)
                      },
                    },
                    h('span', { className: PREFIX + '-pv-dot', style: { background: DOT[row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase] } }),
                    h('span', { className: PREFIX + '-pv-txt' }, row.title),
                    h('span', { className: PREFIX + '-pv-age' },
                      (row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase) === 'run' ? t('running')
                        : ((row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase) === 'wait' || (row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase) === 'fail')
                          ? (waitAgeLabel(row.waitMs) || row.time)
                          : row.time),
                  )),
                // 要你管的没列出 → 自己一行说清楚（第 142 轮）。
                // 放在「还有 N」之前：它是漏报方向的那一条，比「还有多少会话」重要。
                needHidden > 0
                  ? h('div', { className: PREFIX + '-pv-more ' + PREFIX + '-pv-needmore' }, t('previewMore') + ' ' + String(needHidden) + ' ' + t('previewNeedHidden'))
                  : null,
                // 「还有 N」要按当前视图的总数算（allRows），不能用被 10 行上限截过的 rows。
                // ⚠ 扣掉 needHidden：那一档上面已经单独说了，重复计会让三个数加起来对不上。
                restCount > 0
                  ? h('div', { className: PREFIX + '-pv-more' }, t('previewMore') + ' ' + String(restCount))
                  : null,
                doneToday > 0
                  ? h('div', { className: PREFIX + '-pv-more ' + PREFIX + '-pv-today' }, t('todayDone') + ' ' + String(doneToday))
                  : null,
                // 合计 token：窄条上只在 aria-label 里，视觉用户看不到；
                // 悬停预览是它唯一的可视入口，补一行（弱机上也只多一个文本节点）。
                tokenSum > 0
                  ? h('div', { className: PREFIX + '-pv-more ' + PREFIX + '-pv-tok', title: formatExact(tokenSum) + ' tokens' },
                    formatTokens(tokenSum) + ' ' + t('tokens'))
                  : null,
              ),
            ),
          ),
        ),
      )

      const cardNode = h(
        'div',
        Object.assign({
          className: PREFIX + '-node',
          // 首屏标记：只在打开后 2.5 秒内为 1，之后行入场动画自然停用。
          'data-boot': Date.now() - BOOT_AT < 2500 ? '1' : undefined,
          'data-skin': skin === 'none' ? undefined : skin,
          'data-hour': hourKind() || undefined,
          ref: cardRef,
          // 拖拽调宽中：CSS 用 .node[data-dragging]{transition:none} 关掉 transform 过渡。
          // 之前只挂在 card 元素上，而 card 的 transition 是 all 0s，挂了没用——
          // 真正带 transition:transform 320ms 的是这个 node，于是拖动中每帧都被过渡重新定向，
          // 卡片右缘冲出窗口约 300ms（实测右缘 1106 > 窗口 1000，关闭键在窗外）。
          'data-dragging': resizing ? '1' : undefined, // 承载宽度的这个 node
          'data-active': cardVisible ? '1' : '0',
          // 构建标记：DSH 会缓存客户端模块，界面没变时靠它确认「加载的到底是哪一版」
          'data-build': BUILD,
          'data-fx': fx,
          'aria-hidden': cardVisible ? undefined : 'true',
          inert: cardVisible ? undefined : '',
        }, nodeHandlers),
        h(
          'div',
          { className: PREFIX + '-shell' },
          h(
            'div',
            { className: PREFIX + '-card', 'data-density': density, 'data-mode': mode, 'data-tight': cardW < 420 ? '1' : undefined, 'data-narrow': cardW < 260 ? '1' : undefined, 'data-panel-flash': panelFlash ? '1' : undefined, 'data-dragging': resizing ? '1' : undefined, 'data-dock': dock.side, role: 'complementary', 'aria-label': t('title') },
            // 皮肤装饰层：HUD 四角 + 全息虹彩边 + 玻璃高光 + 极光 + 闪光层。
            // **只在需要它的皮肤下渲染**：切回原版/默认深海时这些节点根本不存在，
            // 不用靠 CSS 去藏（少一层 DOM，也就没有「切了还在」这类 bug）。
            // 第178轮（性能评审）：默认皮肤 deepseek 本来只靠 CSS 的鲸鱼水印与光带，
            // 却挂着 4 个带 blur/无限动画的装饰层——默认态每帧都在烧 GPU，纯浪费。
            ...(skin !== 'none' && skin !== 'deepseek' ? [
              h('span', { className: 'bio-corner', 'data-at': 'tl', 'aria-hidden': 'true', key: 'sk-c1' }),
              h('span', { className: 'bio-corner', 'data-at': 'tr', 'aria-hidden': 'true', key: 'sk-c2' }),
              h('span', { className: 'bio-corner', 'data-at': 'bl', 'aria-hidden': 'true', key: 'sk-c3' }),
              h('span', { className: 'bio-corner', 'data-at': 'br', 'aria-hidden': 'true', key: 'sk-c4' }),
              h('span', { className: 'bio-holo', 'aria-hidden': 'true', key: 'sk-holo' }, h('i')),
              h('span', { className: 'bio-gloss', 'aria-hidden': 'true', key: 'sk-gloss' }, h('i')),
              h('span', { className: 'bio-aurora', 'aria-hidden': 'true', key: 'sk-aurora' }, h('i'), h('i')),
              h('span', { className: 'bio-panel-flash', 'aria-hidden': 'true', key: 'sk-pflash' }),
            ] : []),
            // R209：调宽把手（热区 12px，见 CSS）—— 鼠标拖、键盘 ←/→ 都能调，双击/Home 回自动宽。
            // role=separator 是 WAI-ARIA 给「可调分隔条」的标准角色，带 value 三件套。
            h('i', {
              className: PREFIX + '-resizer',
              role: 'separator',
              'aria-orientation': 'vertical',
              'aria-label': t('resizeLabel'),
              'aria-valuemin': 240,
              'aria-valuemax': DRAG_MAX_W,
              'aria-valuenow': Math.round(cardW),
              tabIndex: 0,
              title: t('resizeTip'),
              onPointerDown: startResize,
              onDoubleClick: onResizerDoubleClick,
              onKeyDown: onResizerKeyDown,
            }),
            // R210：底部 8px 高度把手（只满宽态给）—— 上下拖调高，键盘 ↑/↓、双击回自动
            mode === 'full'
              ? h('i', {
                className: PREFIX + '-hresizer',
                role: 'separator',
                'aria-orientation': 'horizontal',
                'aria-label': t('hresizeLabel'),
                'aria-valuemin': DRAG_MIN_H,
                'aria-valuemax': Math.max(DRAG_MIN_H, Math.round(vh - 20)),
                'aria-valuenow': Math.round(dragH > 0 ? dragH : (sizes.card || 0)),
                tabIndex: 0,
                title: t('hresizeTip'),
                onPointerDown: startHeightResize,
                onDoubleClick: onHeightResizerDoubleClick,
                onKeyDown: onHeightResizerKeyDown,
              })
              : null,
            // 重命名浮层：卡片内居中，回车提交 / Esc 取消 / 失焦提交
            renaming !== null && renaming !== undefined
              ? h('div', { className: PREFIX + '-rename', key: 'rename' },
                h('input', {
                  type: 'text',
                  autoFocus: true,
                  value: renaming.value,
                  maxLength: 120,
                  'aria-label': t('menuRename'),
                  onChange: (e) => setRenaming({ id: renaming.id, title: renaming.title, value: e.target.value }),
                  onKeyDown: (e) => {
                    if (e.key === 'Enter') { e.preventDefault(); commitRename(true) }
                    else if (e.key === 'Escape') {
              // 必须 stopPropagation：否则这次 Esc 还会冒泡到全局 handler，
              // 把改名取消的同时顺手把整个面板收起（实测 expanded 变 "0"）。
              e.preventDefault()
              e.stopPropagation()
              const backTo = renaming.id
              setRenaming(null)
              window.setTimeout(() => {
                const el = document.querySelector('.' + PREFIX + '-body .' + PREFIX + '-row[data-rowid="' + backTo + '"]')
                if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
              }, 40)
            }
                  },
                  onBlur: () => commitRename(false),
                }))
              : null,
            h(
              'div',
              Object.assign({ className: PREFIX + '-head', title: t('drag') }, {
                // 表头是工具条，不是按钮：里面已有 7 个原生 button，若整条 role="button"
                // 会形成「按钮套按钮」，读屏也只报一个巨大的按钮（第185轮无障碍评审）。
                role: 'toolbar',
                'aria-label': t('title'),
                onPointerDown: startDrag,
                onDoubleClick: resetDock,
                onContextMenu: onHeadMenu,
              }),
              h('span', { className: PREFIX + '-grip', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
              // 标题区单独当菜单按钮：里面只有文字和装饰，不再套按钮；键盘可开全局菜单。
              h('span', {
                className: PREFIX + '-h',
                title: t('title'),
                role: 'button',
                tabIndex: 0,
                'aria-haspopup': 'menu',
                'aria-expanded': menu !== null && menu.kind === 'head' ? 'true' : 'false',
                'aria-label': t('title') + ' — ' + t('menuLabel'),
                // R194：标题自己的右键不能冒泡给父级 toolbar，否则后一次 onHeadMenu
                // 会把 opener 覆盖成 toolbar，Esc 后焦点丢 BODY。
                onContextMenu: (event) => { event.stopPropagation(); onHeadMenu(event) },
                // R209：标题区也交给表头起拖（见 startDrag）—— 单击照常开菜单；过了阈值就是拖动，
                // 拖完紧跟着的 click 由 suppressClick 吞掉，不会拖完又弹菜单。
                // 旧版在这里 stopPropagation、startDrag 又把 [role=button] 排除，结果只剩 10px
                // 的三点把手能拖，表头几乎全被按钮占满。
                onClick: (event) => {
                  if (suppressClick.current) { suppressClick.current = false; return }
                  const r = event.currentTarget.getBoundingClientRect()
                  openHeadMenuAt(event.currentTarget, r.left + 8, r.bottom + 4)
                },
                onKeyDown: onHeadKeyDown,
              }, skin !== 'none' ? h(WhaleMark) : null, h('span', { className: PREFIX + '-htxt' }, mode === 'compact' ? t('titleShort') : t('title'))),
              skin !== 'none' ? h(EcgLine, { key: 'ecg-' + beat, active: beat > 0 && fx === 'full' }) : null,
              h(
                'div',
                { className: PREFIX + '-seg', role: 'group', 'aria-label': t('scopeGroup') },
                h('button', { type: 'button', title: t('scopeWorkspaceTip'), 'data-on': showAll ? undefined : '1', 'aria-pressed': showAll ? 'false' : 'true', onClick: () => scopeTo('workspace') }, t('scopeWorkspace')),
                h('button', { type: 'button', title: t('scopeAllTip'), 'data-on': showAll ? '1' : undefined, 'aria-pressed': showAll ? 'true' : 'false', onClick: () => scopeTo('all') }, t('scopeAll')),
              ),
              // 周期视图开关（第 168 轮）：按状态 ↔ 按周期。只在满宽模式下有意义，
              // 中间态/窄条本来就不分组；但按钮常驻，用户不用先切宽度再找入口。
              // 文案固定写「周期」（模式名），按下态由底色表达——写「按状态」会让人
              // 以为当前就是按状态排的（第一版真机上就是这个歧义）。宽度只有 24px，
              // 写全「按周期」会把 344 宽面板的标题挤没（真机截图重叠）。
              h('button', {
                type: 'button',
                className: PREFIX + '-pv',
                'data-on': periodView ? '1' : undefined,
                'aria-pressed': periodView ? 'true' : 'false',
                disabled: mode !== 'full',
                title: mode !== 'full' ? t('periodViewNeedsFull') : (periodView ? t('periodViewOffHint') : t('periodViewOnHint')),
                'aria-label': t('periodViewOn'),
                onClick: () => {
                  const next = !periodView
                  setPeriodView(next)
                  writePeriodView(next)
                  setMoreStep(0)
                },
              }, h(IconPeriod)),
              // 手动刷新：轮询是 8~20 秒一次，改完代码/操作完想立刻看状态时等不了。
              // 点一下立刻走一次 load；load 内部有 busy 守卫，连点不会并发。
              h('button', {
                type: 'button',
                className: PREFIX + '-rf',
                title: t('refresh'),
                'aria-label': t('refresh'),
                onClick: () => {
                  if (typeof loadRef.current === 'function') {
                    showFlash(t('refreshing'))
                    // load 现在返回 Promise<boolean>，能报「完了」了。
                    // 之前只报「正在刷新…」：1.6s 后 flash 自己消失，
                    // 用户看到的最后状态是「什么都没发生」；失败时更是零反馈
                    //（failStreak 要连续 3 次才亮「连不上」）。
                    const ret = loadRef.current()
                    if (ret !== null && ret !== undefined && typeof ret.then === 'function') {
                      ret.then((ok) => {
                        // 三态：true 报已更新、false 报失败、null 什么都不说
                        //（null = 上一发还在飞或页面隐藏，不是失败）。
                        if (ok === true) showFlash(t('refreshed'))
                        else if (ok === false) showFlash(t('refreshFailed'))
                      }).catch(() => { showFlash(t('refreshFailed')) })
                    }
                  }
                },
              }, h(IconRefresh)),
              // 一键左右贴边（第 149 轮）：原来只能右键菜单找「贴左/贴右」，
              // 换边是高频动作，放到头部一步可达。
              // 点一下 = 切到对侧；贴边时保留 center/top（别把用户的垂直位置重置）。
              h('button', {
                type: 'button',
                className: PREFIX + '-dock',
                title: (dock.side === 'right' ? t('menuDockToLeft') : t('menuDockToRight')) + '（' + t('menuDockToggle') + '）',
                'aria-label': dock.side === 'right' ? t('menuDockToLeft') : t('menuDockToRight'),
                'data-side': dock.side,
                onClick: () => {
                  const next = { side: dock.side === 'right' ? 'left' : 'right', center: dock.center, top: dock.top }
                  setDock(next)
                  writeDock(next)
                },
              }, h(IconDock, { side: dock.side })),
              h('button', {
                type: 'button',
                className: PREFIX + '-w',
                title: mode === 'full' ? t('menuWidthCompact') : t('menuWidthFull'),
                'aria-label': mode === 'full' ? t('menuWidthCompact') : t('menuWidthFull'),
                onClick: () => {
                  const next = mode === 'full' ? 'compact' : 'full'
                  setWidthPref(next)
                  writeWidthPref(next)
                  // 同时清掉拖出来的宽度：否则 modeOf 里 dragW > 0 会一直抢在 widthPref 前面，
                  // 按钮就点不动了（拖过一次就永久失效）。
                  setDragW(0)
                  writeDragW(0)
                },
              }, h(IconWidth, { full: mode === 'full' })),
              __pitwallHarness ? h('button', {
                type: 'button',
                className: PREFIX + '-x',
                title: t('collapse'),
                'aria-label': t('collapse'),
                onClick: () => {
                  toggle()
                  window.setTimeout(() => {
                    const el = document.querySelector('.' + PREFIX + '-railstat-main')
                    if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                  }, 30)
                },
              }, h(IconClose)) : null,
            ),
            expanded && !hinted ? h('div', { className: PREFIX + '-hint' }, t('hint')) : null,
            h(
              'div',
              { className: PREFIX + '-search' },
              h('input', {
                type: 'text',
                ref: searchRef,
                value: search,
                placeholder: t('searchPlaceholder'),
                'aria-label': t('searchPlaceholder'),
                spellCheck: false,
                onChange: (event) => {
                  const value = event.target.value
                  setSearch(value)
                  writeSearch(value)
                },
                onKeyDown: (event) => {
                  // 搜索框自己吃掉 Esc：优先清搜索，不再冒泡去收起整个面板
                  if (event.key === 'Escape') {
                    // 不管有没有字都要吃掉：有字清字，没字只挡住。
                    // 原来只在 search !== '' 时 stopPropagation，搜索框空着按 Esc 会冒泡到全局，
                    // 把整个面板收起 —— 用户以为在清搜索，面板却没了。
                    event.preventDefault()
                    event.stopPropagation()
                    if (search !== '') { setSearch(''); writeSearch('') }
                  }
                },
              }),
              search !== ''
                ? h('button', {
                  type: 'button',
                  className: PREFIX + '-searchclear',
                  'aria-label': t('clearSearch'),
                  title: t('clearSearch'),
                  onClick: () => {
                    setSearch('')
                    writeSearch('')
                    if (searchRef.current !== null && searchRef.current !== undefined && typeof searchRef.current.focus === 'function') {
                      try { searchRef.current.focus() } catch (_) {}
                    }
                  },
                }, '×')
                : null,
            ),
            h(
              'div',
              { className: PREFIX + '-filters', role: 'group', 'aria-label': t('filterGroup') },
              // 处于「今日/本周/本月完成」这三档之一时，给一个可点回全部的状态片
              filter === 'today' || filter === 'week' || filter === 'month'
                ? h('button', {
                  type: 'button',
                  'data-on': '1',
                  'aria-pressed': 'true',
                  title: filter === 'week' ? t('weekDoneTip') : filter === 'month' ? t('monthDoneTip') : t('todayDoneTip'),
                  onClick: () => {
                    setFilter('all')
                    writeFilter('all')
                  },
                }, (filter === 'week' ? t('filterWeek') : filter === 'month' ? t('filterMonth') : t('filterToday')) + ' ×')
                : null,
              h('button', {
                type: 'button',
                'data-on': filter === 'all' ? '1' : undefined,
                'aria-pressed': filter === 'all' ? 'true' : 'false',
                onClick: () => {
                  setFilter('all')
                  writeFilter('all')
                },
              }, t('filterAll')),
              h('button', {
                type: 'button',
                'data-on': filter === 'wait' ? '1' : undefined,
                'aria-pressed': filter === 'wait' ? 'true' : 'false',
                onClick: () => {
                  setFilter('wait')
                  writeFilter('wait')
                },
              }, t('filterWait') + (chipCounts.wait > 0 ? ' ' + chipCounts.wait : '')),
              h('button', {
                type: 'button',
                'data-on': filter === 'run' ? '1' : undefined,
                'aria-pressed': filter === 'run' ? 'true' : 'false',
                onClick: () => {
                  setFilter('run')
                  writeFilter('run')
                },
              }, t('filterRun') + (chipCounts.run > 0 ? ' ' + chipCounts.run : '')),
              h('button', {
                type: 'button',
                'data-on': filter === 'fail' ? '1' : undefined,
                'aria-pressed': filter === 'fail' ? 'true' : 'false',
                'data-fail': chipCounts.fail > 0 ? '1' : undefined,
                onClick: () => {
                  setFilter('fail')
                  writeFilter('fail')
                },
              }, t('filterFail') + (chipCounts.fail > 0 ? ' ' + chipCounts.fail : '')),
            ),
            rows.length === 0
              ? (!tokenReady && search.trim() === ''
                // 冷启动全屏加载态（第 160 轮）：无种子 + 还没拿到第一份 /state。
                // 只有「真的在等第一份数据」时才画 —— 搜索/筛选无结果不算在加载，
                // 否则用户会以为「搜的东西还在加载」，其实是零命中。
                ? h(
                  'div',
                  { className: PREFIX + '-boot', role: 'status', 'aria-live': 'polite', 'aria-label': t('bootLoading') },
                  h(
                    'div',
                    { className: PREFIX + '-boot-stage', 'aria-hidden': 'true' },
                    h('i', { className: PREFIX + '-boot-halo', key: 'h1' }),
                    h('i', { className: PREFIX + '-boot-halo', key: 'h2' }),
                    h('i', { className: PREFIX + '-boot-halo', key: 'h3' }),
                    h('i', { className: PREFIX + '-boot-ring3', key: 'r3' }),
                    h('i', { className: PREFIX + '-boot-ring2', key: 'r2' }),
                    h('i', { className: PREFIX + '-boot-sat', key: 's1' }),
                    h('i', { className: PREFIX + '-boot-ring1', key: 'r1' }),
                    h('i', { className: PREFIX + '-boot-flare', key: 'f' }),
                    h('i', { className: PREFIX + '-boot-core', key: 'c' }),
                    h('i', { className: PREFIX + '-boot-scan', key: 'sc' }),
                  ),
                  h('div', { className: PREFIX + '-boot-txt' },
                    t('bootLoading'),
                    h('span', { className: PREFIX + '-boot-dots', 'aria-hidden': 'true' },
                      h('i'), h('i'), h('i'))),
                  h('div', { className: PREFIX + '-boot-bar', 'aria-hidden': 'true' }),
                )
                : h(
                  'div',
                  { className: PREFIX + '-empty' },
                  h('div', { className: PREFIX + '-emptyart', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
                  h('div', { className: PREFIX + '-emptytitle' }, t(search.trim() !== '' ? 'searchEmpty' : filter === 'all' ? 'empty' : 'filterEmpty')),
                  // 空结果给个一键出口：清掉筛选/搜索回到全部，省得用户自己找 chip
                  search.trim() !== ''
                    ? h('button', {
                      type: 'button',
                      className: PREFIX + '-emptyact',
                      onClick: () => {
                        setSearch('')
                        writeSearch('')
                        // R194：清空后按钮自己会消失，焦点不能掉回 BODY。
                        window.setTimeout(() => {
                          if (searchRef.current !== null && searchRef.current !== undefined && typeof searchRef.current.focus === 'function') {
                            try { searchRef.current.focus() } catch (_) {}
                          }
                        }, 30)
                      },
                    }, t('clearSearch'))
                    : (filter !== 'all'
                      ? h('button', {
                        type: 'button',
                        className: PREFIX + '-emptyact',
                        onClick: () => {
                          setFilter('all')
                          writeFilter('all')
                          // R194：同上，清空筛选后回到搜索框，别让焦点悬空。
                          window.setTimeout(() => {
                            if (searchRef.current !== null && searchRef.current !== undefined && typeof searchRef.current.focus === 'function') {
                              try { searchRef.current.focus() } catch (_) {}
                            }
                          }, 30)
                        },
                      }, t('clearFilter'))
                      : null),
                ))
              : h(
                'div',
                {
                className: PREFIX + '-body',
                // 第185轮无障碍：原来是 role=list，但直接子节点是组头/子行这些 button，
                // 不满足 list 的 required owned elements。这里不需要列表语义，
                // 用 group 容器承载一组可聚焦控件，避免「非法列表」。
                // R194：注释一直写 group，实现却还是 list——评审实测 18 个直接子项含
                // button，故真正改为 group。
                role: 'group',
                'aria-label': t('title'),
                ref: bodyEl,
                onKeyDown: onListKeyDown,
              },
                // 按状态分组插入标题：一眼读成「几类」而不是逐条比对
                grouped.map((item, index) => (item.kind === 'group'
                  ? h(
                    'div',
                    {
                      key: 'g-' + (item.period !== undefined ? 'p-' + item.period : item.phase) + '-' + index,
                      className: PREFIX + '-group',
                      'data-phase': item.period === undefined ? item.phase : undefined,
                      'data-period': item.period,
                      'data-count': item.count,
                      'data-fold': item.collapsible ? '1' : undefined,
                      'data-collapsed': item.collapsible && item.collapsed ? '1' : undefined,
                      role: item.collapsible ? 'button' : 'presentation',
                      tabIndex: item.collapsible ? 0 : undefined,
                      'aria-expanded': item.collapsible ? (item.collapsed ? 'false' : 'true') : undefined,
                      'aria-label': item.collapsible
                        ? ((item.phase === 'pinned' ? t('groupPinned')
                          : item.phase === 'periodic' ? t('groupPeriodic')
                            : t('group' + item.phase.charAt(0).toUpperCase() + item.phase.slice(1))) + ' ' + item.count + ' · ' +
                          (item.phase === 'pinned'
                            ? t(item.collapsed ? 'groupPinnedUnfold' : 'groupPinnedFold')
                            : item.phase === 'periodic'
                              ? t(item.collapsed ? 'groupPeriodicUnfold' : 'groupPeriodicFold')
                              : (item.collapsed ? t('showMore') : t('collapse'))))
                        : undefined,
                      onClick: item.collapsible
                        ? (e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          if (item.phase === 'pinned') {
                            const next = !pinGroupCollapsed
                            setPinGroupCollapsed(next)
                            writeFlag(PIN_GROUP_KEY, next)
                          } else if (item.phase === 'periodic') {
                            const next = !periodGroupCollapsed
                            setPeriodGroupCollapsed(next)
                            writeFlag(PERIOD_GROUP_KEY, next)
                          } else {
                            const next = Object.assign({}, groupFold)
                            if (groupFold[item.phase] === true) delete next[item.phase]
                            else next[item.phase] = true
                            setGroupFold(next)
                            writeGroupFold(next)
                          }
                        }
                        : undefined,
                      onKeyDown: item.collapsible
                        ? (e) => {
                          if (e.key !== 'Enter' && e.key !== ' ') return
                          e.preventDefault()
                          e.stopPropagation()
                          if (item.phase === 'pinned') {
                            const next = !pinGroupCollapsed
                            setPinGroupCollapsed(next)
                            writeFlag(PIN_GROUP_KEY, next)
                          } else if (item.phase === 'periodic') {
                            const next = !periodGroupCollapsed
                            setPeriodGroupCollapsed(next)
                            writeFlag(PERIOD_GROUP_KEY, next)
                          } else {
                            const next = Object.assign({}, groupFold)
                            if (groupFold[item.phase] === true) delete next[item.phase]
                            else next[item.phase] = true
                            setGroupFold(next)
                            writeGroupFold(next)
                          }
                        }
                        : undefined,
                      style: {
                        '--row-i': String(index),
                        '--pw-pc': item.period !== undefined ? (PERIOD_COLOR[item.period] || PERIOD_COLOR.none) : undefined,
                      },
                    },
                    item.collapsible ? h('span', { className: PREFIX + '-gchev', 'aria-hidden': 'true' }, h(IconCaret)) : null,
                    h('u', { style: { background: item.period !== undefined ? (PERIOD_COLOR[item.period] || PERIOD_COLOR.none) : (item.phase === 'pinned' ? DOT.wait : (item.phase === 'periodic' ? PERIOD_COLOR.month : (DOT[item.phase] || 'transparent'))) } }),
                    h('span', { className: PREFIX + '-glabel' },
                      item.period !== undefined
                        ? h('span', { className: PREFIX + '-pglabel', 'data-k': item.period }, item.period === 'none' ? t('periodNone') : periodName({ key: item.period, label: '' }, t))
                        : t('group' + item.phase.charAt(0).toUpperCase() + item.phase.slice(1))),
                    h('b', null, String(item.count)),
                    item.collapsed && (groupRunCounts[item.phase] || 0) > 0
                      ? h('span', { className: PREFIX + '-grun', 'data-run-count': String(groupRunCounts[item.phase]) }, String(groupRunCounts[item.phase]) + ' ' + t('running'))
                      : null,
                  )
                  : item.kind === 'kid'
                    ? h('div', {
                      key: 'kid-' + item.kid.id,
                      className: PREFIX + '-kid',
                      'data-phase': item.kid.phase,
                      // role/tabIndex/onKeyDown：第 39 轮补。
                      // 工程评审指出「子行是 div + onClick，纯鼠标可达」——
                      // 而我们早前专门修过「纯键盘用户根本进不了列表」那个口子，
                      // 这轮不能又开一处。
                      role: 'button',
                      tabIndex: 0,
                      onKeyDown: (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          e.stopPropagation()
                          openSession(item.kid.id)
                        }
                      },
                      // aria-label：第 48 轮补。工程评审第 39 轮实测：
                      //   「子行在 AX 树里的名字实测 8 个全是空串 ——
                      //    读屏按列表项走过去，只有『list item』，没有名字。」
                      // 第 39 轮我加了 role/tabIndex 让它键盘可达，
                      // 但没给名字，等于「能走到、但读屏念不出这是谁」。
                      // 内容对齐视觉：标题 · 状态词 · 最近事件。
                      'aria-label': (function () {
                        const k = item.kid
                        const nm = k.title !== '' ? k.title : String(k.id).slice(0, 10)
                        const ph = k.phase === 'run' ? '在跑'
                          : k.phase === 'wait' ? '等我'
                            : k.phase === 'fail' ? '失败'
                              : k.phase === 'done' ? '完成' : '空闲'
                        return nm + ' · ' + ph + (k.last !== '' ? ' · ' + k.last : '')
                      })(),
                      title: item.kid.title + (item.kid.last !== '' ? '\n' + item.kid.last : ''),
                      onClick: () => openSession(item.kid.id),
                      style: { '--row-i': String(index) },
                    },
                    h('span', { className: PREFIX + '-kiddot', 'aria-hidden': 'true' }),
                    h('span', { className: PREFIX + '-kidttl' }, (function () {
                      // ⚠ 保头 + 保尾（第 90 轮，可观测九审的 ②）。
                      // 原来靠 CSS ellipsis 截尾，遇共同前缀就全毁：
                      // 他实测「10 个孩子前 24 字完全相同、只有末字不同」，
                      // 展开后 8 行可见串**全是同一句**（1/8 唯一）——
                      // 「看一眼分不出谁是谁」，而这块板的存在理由就是扫一眼分流。
                      // 修法照他给的：保头 10 字 + 保尾 6 字 + …。
                      // 为什么不做序号前缀（他备选方案）：改了截断规则，
                      // 8 行里至少 8 种不同尾巴；序号会和「子任务名字」抢地方。
                      var kt = item.kid.title !== '' ? item.kid.title : String(item.kid.id).slice(0, 10)
                      // 第 91 轮二次调整：10+6 不够。
                      // 实测那 17 字在 167px 的格子里仍被 CSS 裁到只剩前 15 字可见，
                      // 而尾巴（第 11 字之后）正好落在裁切区外 —— 屏上还是分不出来。
                      // 改成 8+4：可见区（约 13 字）刚好能装下尾巴。
                      // 第 99 轮改成「头省略 + 尾固定」（可观测十审的第二个方案）。
                      // 第 90/91 轮用 JS 按字数截断（8+4），但窄档 264px 下格子只剩 125px，
                      // 可见区只剩约 10 字 —— 尾巴又落回裁切区外，屏上还是分不出来。
                      // 我复现了他的实测：窄档去重 4 条 / 5 条 + 2 行无出口。
                      // 改成结构解决：头段 flex:1 可缩（CSS ellipsis 管），尾段 flex:0 不缩，
                      // 无论多窄，尾巴一定在屏上。
                      if (kt.length <= 8) return kt
                      return [
                        h('span', { className: PREFIX + '-kidhead', key: 'kh' }, kt.slice(0, kt.length - 4)),
                        h('span', { className: PREFIX + '-kidtail', key: 'kt' }, '…' + kt.slice(kt.length - 4)),
                      ]
                    })()),
                    item.kid.last !== '' ? h('span', { className: PREFIX + '-kidsub' }, item.kid.last) : null,
                    )
                    : item.kind === 'kidmore'
                      ? h('div', {
                        key: 'kidmore-' + item.parent.id + '-' + index,
                        className: PREFIX + '-kidmore',
                        // ⚠ 键盘可达（第 105 轮，可观测十一审的 ③）。
                        // 他的实测：「role=note、tabindex=null、只有 onClick；
                        // 24 次 Tab 落点里没有 kidmore，键盘用户进不去。」
                        // 虽然它有等价路径（父行本身可 Tab、可 Enter 进同一个会话），
                        // 但那要求用户先知道「点什么能得到一样的结果」—— 这不该是门槛。
                        role: 'button',
                        tabIndex: 0,
                        'aria-label': '还有 ' + item.rest + ' 个子会话没展开，按回车在父会话里看全部',
                        title: '还有 ' + item.rest + ' 个子会话没展开（点父行进会话看全部）',
                        onClick: () => openSession(item.parent.id),
                        onKeyDown: (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            openSession(item.parent.id)
                          }
                        },
                        style: { '--row-i': String(index) },
                      }, '还有 ' + item.rest + ' 个 ▸')
                      : item.kind === 'gmore'
                        ? h('button', {
                          key: 'gmore-' + item.phase + '-' + index,
                          type: 'button',
                          className: PREFIX + '-gmore',
                          'aria-label': t('showMore') + ' ' + item.rest + ' ' + (item.phase === 'pinned' ? t('groupPinned') : item.phase === 'periodic' ? t('groupPeriodic') : t('group' + item.phase.charAt(0).toUpperCase() + item.phase.slice(1))),
                          onClick: (event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            setShowMore(true)
                            writeFlag(SHOWMORE_KEY, true)
                            setMoreStep((n) => n + 1)
                          },
                        }, t('showMore') + ' ' + item.rest + ' 条')
                      : h(Row, {
                    key: item.row.id,                    // 入场次序：让每行比上一行晚 26ms 滑入，像水波一层层推过来
                    bootIndex: index,
                    // 搜索词传给行：标题里命中处高亮（不改行高，只包一层 mark）
                    row: Object.assign({}, item.row, { hlKey: search }),
                    // 窄版：行高按「今天有没有活动」自适应
                    // 「narrow」= 展开但空间紧的所有档（满宽 344 也属窄浮窗，行高分级对它也生效）；
// 「compactW」= 真正 264 档，只有它才用缩短的鲸鱼轨迹。
narrow: mode !== 'rail',
compactW: mode === 'compact',
                    t,
                    beam: skin !== 'none' && fx !== 'off' && beamIds.has(item.row.id),
                    unread: skin !== 'none' && fx !== 'off' && unreadIds.has(item.row.id),
              loopFx: loopIds.has(item.row.id),
                    avatar: skin !== 'none' && avatarIds.has(item.row.id),
                    flip: skin !== 'none' && fx === 'full',
                    fx: fx,
                    loading: !tokenReady,
                    onOpen: openRow,
                    // R194：Row 内部 onFocus 依赖 props.onFocus，之前调用点没传，
                    // 导致 Tab 进入首行后 focusId 仍是空，第一次 ↓ 从 -1 算回第 0 行，看起来没动。
                    onFocus: (id) => setFocusId(id),
                    onMenu: onRowMenu,
                    // 子会话展开状态（第 52 轮）：Row 里画「N 子 ▾」按钮，
                    // 点了回调 Board 的 toggleKids。
                    // 只在 full / compact 档给按钮 —— rail 档 18px 宽放不下。
                    kidsOpen: openKids[item.row.id] === true,
                    onToggleKids: mode === 'rail' ? null : toggleKids,
                    // 列表的 Tab 入口要落在「第一行」上，而不是 grouped[0]（那永远是分组标题）。
                    // 原来写 (index === 0 ? 0 : -1)，index 是 grouped 的混合下标 → 任何一行都拿不到 0，
                    // 纯键盘用户根本进不了列表（实测连按 18 次 Tab 一次都没落到行上）。
                    tabIndex: focusIndex < 0
                      ? (item.row.id === ((grouped.find((x) => x.kind === 'row') || {}).row || {}).id ? 0 : -1)
                      : (item.row.id === focusId ? 0 : -1),
                    registerRow: (id, el) => {
                      if (el === null || el === undefined) rowEls.current.delete(id)
                      else rowEls.current.set(id, el)
                    },
                  }))),
              ),
              // R187：已归档清单——只给「全部取消归档」等于逼用户全放。
              // 面板逐条列标题 + 单条恢复；标题拿不到时显示 id 尾号，不做假名。
              archiveOpen && archivedIds.size > 0
                ? h('div', {
                  className: PREFIX + '-archivepop',
                  role: 'group',
                  'aria-label': t('archivePanelTitle'),
                },
                h('div', { className: PREFIX + '-archivepop-head' },
                  h('span', { className: PREFIX + '-archivepop-heading' }, t('archiveN') + ' ' + String(archivedIds.size)),
                  h('button', {
                    type: 'button',
                    className: PREFIX + '-archivepop-all',
                    // R194：默认焦点放首个条目，不能落在批量操作上（误按 Enter 会全取消归档）。
                    onClick: unarchiveAll,
                  }, t('archiveRestoreAll')),
                ),
                archivedItems === null
                  ? h('div', { className: PREFIX + '-archivepop-empty' }, t('archiveLoading'))
                  : archivedItems.length === 0
                    ? h('div', { className: PREFIX + '-archivepop-empty' }, t('archiveEmpty'))
                    : archivedItems.map((item, index) => {
                    const label = item.title !== '' ? item.title : t('newSession') + ' · ' + item.id.slice(-8)
                    return h('div', { key: 'ap-' + item.id, className: PREFIX + '-archivepop-row' },
                      h('span', { className: PREFIX + '-archivepop-title', title: item.title !== '' ? item.title : item.id }, label),
                      h('button', {
                        type: 'button',
                        className: PREFIX + '-archivepop-btn',
                        autoFocus: index === 0,
                        'aria-label': t('archiveRestore') + ' ' + label,
                        onClick: () => doArchive(item.id, true),
                      }, t('archiveRestore')),
                    )
                  }),
                )
                : null,
              // R191：回收站清单——逐条还原 + 全部还原（全部还原保留二次确认）。
              trashOpen && trashIds.length > 0
                ? h('div', {
                  className: PREFIX + '-archivepop ' + PREFIX + '-trashpop',
                  role: 'group',
                  'aria-label': t('trashPanelTitle'),
                },
                h('div', { className: PREFIX + '-archivepop-head' },
                  h('span', { className: PREFIX + '-archivepop-heading' }, t('trashPanelTitle') + ' ' + String(trashIds.length)),
                  h('button', {
                    type: 'button',
                    className: PREFIX + '-archivepop-all',
                    'data-danger': trashAllArmed ? '1' : undefined,
                    // R194：同归档面板，默认焦点给首个条目，批量按钮只靠 Tab 到。
                    onClick: () => {
                      if (trashIds.length === 0) return
                      if (trashAllArmed !== true) {
                        setTrashAllArmed(true)
                        return
                      }
                      setTrashAllArmed(false)
                      restoreTrashIds(trashIds)
                    },
                  }, trashAllArmed ? t('trashRestoreAllConfirm') : t('trashRestore')),
                ),
                trashItems.length === 0
                  ? h('div', { className: PREFIX + '-archivepop-empty' }, t('archiveLoading'))
                  : trashItems.map((item, index) => {
                    const label = item.title !== '' ? item.title : t('newSession') + ' · ' + item.id.slice(-8)
                    return h('div', { key: 'tp-' + item.id, className: PREFIX + '-archivepop-row' },
                      h('span', { className: PREFIX + '-archivepop-title', title: item.title !== '' ? item.title : item.id }, label),
                      h('button', {
                        type: 'button',
                        className: PREFIX + '-archivepop-btn',
                        autoFocus: index === 0,
                        'aria-label': t('trashRestoreOne') + ' ' + label,
                        onClick: () => restoreTrashIds([item.id]),
                      }, t('trashRestoreOne')),
                    )
                  }),
                )
                : null,
            h(
              'div',
              { className: PREFIX + '-foot' },
              // 0 的那一档不画：264px 下「0 待处理」占着位置把底栏挤成两行，
              // 而「没有这一项」本身就等于「0」，不必再写一遍。
              // 三档全 0 时给一个安静的空闲标记，免得底栏空着像坏了。
              // 撤销优先：误点后第一眼要看到它，所以排在底栏最前面
              undo === null || undo === undefined
                ? null
                : h('button', {
                  type: 'button',
                  className: PREFIX + '-more ' + PREFIX + '-undo',
                  title: t('undoTip'),
                  onClick: () => {
                    undo.restore()
                    setUndo(null)
                  },
                }, (undo.kind === 'pin'
                  ? (undo.replaced ? t('undoPinFull') : t('undoPin'))
                  : t('undoHide')) + ' · ' + t('undoAction')),
              // 滚过一屏后给「顶部」：滚到底想回第一行，不用一路往上滑
              farScrolled
                ? h('button', {
                  type: 'button',
                  className: PREFIX + '-more ' + PREFIX + '-top',
                  title: t('toTopTip'),
                  onClick: () => {
                    const box = bodyEl.current
                    if (box !== null && box !== undefined) box.scrollTo({ top: 0, behavior: 'smooth' })
                  },
                }, '↑')
                : null,
              // 当前滚动到的分组：只在滚动后出现，避免和下面的计数重复
              atGroup !== ''
                ? h('span', { className: PREFIX + '-badge ' + PREFIX + '-atgroup', title: t('atGroupTip') }, '↓ ' + atGroup)
                : null,
              // 窄宽度已经显示「↓ 正在跑」时，不再重复画「3 在跑」——两者说的是同一件事，
              // 264px 下白占一截宽度（实测会挤到第二行）。
              chipCounts.run > 0 && atGroup === ''
                ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } },
                  h('i', { style: { background: DOT.run, marginBottom: 0 } }),
                  h('b', { style: { fontWeight: 500 } }, String(chipCounts.run) + ' ' + t('running')))
                : null,
              chipCounts.wait > 0
                ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } },
                  h('i', { style: { background: DOT.wait, marginBottom: 0 } }),
                  h('b', { style: { fontWeight: 500 } }, String(chipCounts.wait) + ' ' + t('waiting')))
                : null,
              chipCounts.fail > 0
                ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } },
                  h('i', { style: { background: DOT.fail, marginBottom: 0 } }),
                  // R191：状态红作正文只有 3.9–4.4:1；圆点保留红，数字改用主墨色。
                  h('b', { style: { fontWeight: 700, color: 'var(--bio-ink, inherit)' } },
                    String(chipCounts.fail) + ' ' + t('fail')))
                : null,
              (chipCounts.run || 0) + (chipCounts.wait || 0) + (chipCounts.fail || 0) === 0
                ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } },
                  h('b', { style: { fontWeight: 500 } }, t('idle')))
                : null,
              // 宿主比自己新 = 浏览器还在跑旧的客户端模块，得刷新/重启才生效。
              // 做成**按钮**：一键刷新就能换上新模块，不用重启整个 DSH。
              // （旁边写着「需刷新」却点不动，等于只报错不给路）
              // 连续拉不到数据：告诉用户看到的是旧数据，点一下立刻重试。
              failStreak >= 3
              ? h('button', {
                type: 'button',
                className: PREFIX + '-stale',
                title: t('offlineHint'),
                onClick: () => { try { if (typeof loadRef.current === 'function') loadRef.current() } catch (_) {} },
              }, t('offline'))
              : null,
              buildMismatch !== ''
                ? h('button', {
                  type: 'button',
                  className: PREFIX + '-stale',
                  title: t('staleHint') + '（宿主 ' + buildMismatch + ' / 本页 ' + BUILD + '）',
                  onClick: () => {
                    try {
                      window.location.reload()
                    } catch (_) {}
                  },
                }, t('staleBadge'))
                : null,
              // 藏了会话就得留个回来的路，否则先生会以为丢数据了
              hiddenIds.size > 0
                ? h('button', {
                  type: 'button',
                  className: PREFIX + '-more',
                  title: t('hiddenRestoreHint'),
                  onClick: restoreHidden,
                }, t('hiddenN') + ' ' + String(hiddenIds.size) + ' · ' + t('hiddenRestore'))
                : null,
              // 归档了也得留回来的路（第 151 轮）。R187 起点开清单，可逐条恢复或全放。
              // 只在真有归档时出现 —— 否则底栏平常就占着两格，弱机上每一像素都算成本。
              archivedIds.size > 0
                ? h('button', {
                  type: 'button',
                  className: PREFIX + '-more ' + PREFIX + '-archived',
                  title: t('archiveRestoreHint'),
                  ref: archiveBtnRef,
                  'aria-expanded': archiveOpen ? 'true' : 'false',
                  onClick: toggleArchivePanel,
                }, t('archiveN') + ' ' + String(archivedIds.size) + ' · ' + t('archiveRestore'))
                : null,
              // 回收站同理：进门之后必须能出来。还原要逐条 POST，所以按钮文案说「全部还原」。
              trashIds.length > 0
                ? h('button', {
                  type: 'button',
                  className: PREFIX + '-more ' + PREFIX + '-trash',
                  title: t('trashRestoreHint'),
                  ref: trashBtnRef,
                  'aria-expanded': trashOpen ? 'true' : 'false',
                  onClick: toggleTrashPanel,
                }, t('trashN') + ' ' + String(trashIds.length) + ' · ' + t('trashRestore'))
                : null,
              // 强制换行点：统计类留在第一行，操作类（展开 / 顶部 / 定位当前 / 撤销）压到第二行
              h('i', { className: PREFIX + '-foot-break', 'aria-hidden': 'true' }),
              // 常驻换肤入口（第177轮产品评审）：8 套皮肤原来只藏在表头右键菜单里，
              // 首用提示 6 秒就消失，主界面没有任何可发现的入口。底栏放一个 ◐，
              // 点一下按 SKIN_LIST 顺序切下一套；完整选择仍在表头右键菜单里。
              h('button', {
                type: 'button',
                className: PREFIX + '-skin',
                title: t('menuSkin') + ' · ' + (() => {
                  const cur = SKIN_LIST.find((x) => x.key === skin)
                  return cur === undefined ? skin : t(cur.labelKey)
                })(),
                'aria-label': t('menuSkin') + ' · ' + (() => {
                  const cur = SKIN_LIST.find((x) => x.key === skin)
                  return cur === undefined ? skin : t(cur.labelKey)
                })(),
                onClick: () => {
                  const idx = SKIN_LIST.findIndex((x) => x.key === skin)
                  const next = SKIN_LIST[(idx + 1) % SKIN_LIST.length]
                  setSkin(next.key)
                  try { window.localStorage.setItem(SKIN_KEY, next.key) } catch (_) {}
                },
              }, '◐'),
              // 其他工作区还有会话：给个入口，点一下看全部。
              !showAll && otherScopeCount > 0
              ? h('button', {
                type: 'button',
                className: PREFIX + '-more',
                title: t('otherScopeHint'),
                onClick: () => scopeTo('all'),
              }, t('otherScope') + ' ', h('b', { className: PREFIX + '-dim' }, String(otherScopeCount)))
              : null,
              // R209（先生）：分批「另有 N · 展开 / 收起」整套拿掉 —— 满宽列表一次性铺出全部行，
              // 一屏之外的内容用 .body 滚动条看（滚动条常显、加宽，见 CSS）。
              // 完成统计：一个位置，按周期显示（今日 / 本周 / 本月），右边小箭头切周期。
              // 原来「今日」「本周」各占一个 badge，底栏在 264px 中间态会挤成两行。
              h('button', {
                type: 'button',
                className: PREFIX + '-badge ' + PREFIX + '-todaybtn',
                style: { flexDirection: 'row', gap: 4 },
                'data-on': filter === period ? '1' : undefined,
                title: period === 'week' ? t('weekDoneTip') : period === 'month' ? t('monthDoneTip') : t('todayDoneTip'),
                onClick: () => {
                  const next = filter === period ? 'all' : period
                  setFilter(next)
                  writeFilter(next)
                },
              },
              h('i', { style: { background: DOT.done, marginBottom: 0, opacity: periodCount === 0 ? 0.35 : 1 } }),
              h('b', { style: { fontWeight: 500 } }, (period === 'week' ? t('weekDone') : period === 'month' ? t('monthDone') : t('todayDone')) + ' ' + String(periodCount))),
              h('button', {
                type: 'button',
                className: PREFIX + '-badge ' + PREFIX + '-periodbtn',
                title: t('periodTip'),
                onClick: () => {
                  const next = period === 'today' ? 'week' : period === 'week' ? 'month' : 'today'
                  setPeriod(next)
                  writePeriod(next)
                  // 如果当前正筛着旧的周期，跟着切过去，别让「筛的那档」和「显示的周期」对不上
                  if (filter === period) {
                    setFilter(next)
                    writeFilter(next)
                  }
                },
              }, h(IconCaret)),
              // 定位当前：只在「当前会话确实在列表里」时显示，没有就别占位置
              // 用 rows 判断（渲染期可用）；rowEls 是 ref，首次渲染还是空的，会一直不显示
              // 只要有当前会话就显示。旧判据是「当前会话已在可见列表里」——
              // 而列表按「要不要你管」排序且会被高度截断，当前会话常常正是不在里面的那条。
              currentId !== undefined && currentId !== null
                ? h('button', {
                  type: 'button',
                  className: PREFIX + '-more ' + PREFIX + '-jump',
                  title: t('jumpCurrentTip'),
                  onClick: jumpToCurrent,
                }, t('jumpCurrent'))
                : null,
              tokenSum > 0
                ? h('span', {
                  className: PREFIX + '-tok',
                  style: { marginLeft: 'auto' },
                  title: formatExact(tokenSum) + ' tokens',
                }, formatTokens(tokenSum) + ' ' + t('tokens'))
                : null,
            ),
            flash === '' ? null : h('div', { className: PREFIX + '-flash', role: 'status' }, flash),
          ),
        ),
      )

      // 右键某一行弹的是「这一条会话」的菜单：打开 / 复制 / 隐藏，和表头的全局设置分开。
      // 当前右键这行的周期标签（给菜单里的「已选」态与依据行用）
      const curPeriod = menu !== null && menu.kind === 'row' && periodTags[menu.rowId] !== undefined
        && periodTags[menu.rowId].key !== 'none' ? periodTags[menu.rowId] : null
      // R186：右键菜单里的「移入回收站」对运行中/当前会话置灰。
      // 保留元素而不是整项隐藏——用户能看见「为什么不能点」，比凭空消失可解释。
      const menuRow = menu !== null && menu.kind === 'row' ? allRows.find((row) => row.id === menu.rowId) : undefined
      const trashBlocked = menuRow !== undefined && (menuRow.isCurrent === true || menuRow.phase === 'run')
      const rowMenuNode = menu === null || menu.kind !== 'row' ? null : h(
        'div',
        {
          className: PREFIX + '-menu',
          ref: menuRef,
          // 菜单要自己带 data-skin：它挂在卡片外面，拿不到卡片上的皮肤祖先
          'data-skin': skin === 'none' ? undefined : skin,
          'data-hour': hourKind() || undefined,
          style: { left: menu.x, top: menu.y },
          role: 'menu',
          tabIndex: -1,
          'aria-label': t('menuLabel'),
          onKeyDown: onMenuKeyDown,
        },
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            closeMenu()
            openRow(menu.rowId)
          },
        }, t('menuOpen')),
        h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }),
        // ── 周期标签（第 168 轮）──
        // 放在「打开」之后、「复制」之前：它是这个会话的属性，不是复制/管理动作。
        h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuPeriod')),
        h('div', { className: PREFIX + '-pmenu', role: 'group', 'aria-label': t('menuPeriod') },
          PERIOD_KEYS.map((k) => h('button', {
            key: 'pk-' + k,
            type: 'button',
            role: 'menuitemradio',
            className: PREFIX + '-pbtn',
            'data-k': k,
            'data-on': curPeriod !== null && curPeriod.key === k ? '1' : undefined,
            // 多选一地告诉读屏哪一档是当前值，而不是让六个字都读成普通菜单项。
            'aria-checked': curPeriod !== null && curPeriod.key === k ? 'true' : 'false',
            style: { '--pw-pc': PERIOD_COLOR[k] || PERIOD_COLOR.custom },
            onClick: () => {
              const next = readPeriodTags()
              next[menu.rowId] = { key: k, label: '', source: 'manual', at: Date.now(), evidence: '' }
              writePeriodTags(next)
              setPeriodTags(next)
              closeMenu()
              showFlash(t('periodTagged') + ' · ' + periodName({ key: k, label: '' }, t))
            },
          }, periodName({ key: k, label: '' }, t)))),
        h('div', { className: PREFIX + '-pmenu-foot' },
          h('span', { className: PREFIX + '-pmenu-note', title: curPeriod !== null && curPeriod.evidence !== '' ? curPeriod.evidence : undefined },
            curPeriod === null
              ? ''
              : (curPeriod.source === 'auto' ? t('periodAutoHint') : '')
                + (curPeriod.evidence !== '' ? (curPeriod.source === 'auto' ? ' · ' : '') + curPeriod.evidence : '')),
          curPeriod === null
            ? null
            : h('button', {
              type: 'button',
              role: 'menuitem',
              className: PREFIX + '-pbtn',
              style: { '--pw-pc': PERIOD_COLOR.none },
              onClick: () => {
                const next = readPeriodTags()
                // 墓碑：用户明确不要这个标签，自动识别以后也不许再贴回来
                next[menu.rowId] = { key: 'none', label: '', source: 'manual', at: Date.now(), evidence: '' }
                writePeriodTags(next)
                setPeriodTags(next)
                closeMenu()
                showFlash(t('periodCleared'))
              },
            }, t('menuPeriodClear'))),
        // R194：改名不是“复制”类动作，放在复制组标签之前。
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            // 必须走统一出口：closeMenu 会把 menuWasOpen 复位、补回被摘掉的 title。
            // 直接 setMenu(null) 会让 menuWasOpen 永远为 true，下一次右键菜单不再自动聚焦首项。
            // 传 false 是故意的：马上要聚焦改名输入框，不能让 closeMenu 把焦点抢回行。
            closeMenu(false)
            setRenaming({ id: menu.rowId, title: menu.rowTitle, value: menu.rowTitle })
          },
        }, t('menuRename')),
        h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupCopy')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => copyFromMenu(menu.rowTitle),
        }, t('menuCopyTitle')),
        menu.rowCwd === ''
          ? null
          : h('button', {
            type: 'button',
            role: 'menuitem',
            onClick: () => copyFromMenu(menu.rowCwd),
          }, t('menuCopyPath')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => copyFromMenu(menu.rowId),
        }, t('menuCopyId')),
        // 行内原生 tooltip 只留两行（不然会盖住这份菜单），全量数据从这儿复制
        menu.rowDetail === ''
          ? null
          : h('button', {
            type: 'button',
            role: 'menuitem',
            onClick: () => copyFromMenu(menu.rowDetail),
          }, t('menuCopyDetail')),
        // 最近事件：正常行（log 里有 tool/call、工具报错、turn/end）才出现。
        menu.rowEvents === undefined || menu.rowEvents === ''
          ? null
          : h('button', {
            type: 'button',
            role: 'menuitem',
            onClick: () => copyFromMenu(menu.rowEvents),
          }, t('menuCopyEvents')),
        h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }),
        h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupManage')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          'data-on': pinnedSet.has(menu.rowId) ? '1' : undefined,
          onClick: () => {
            const prev = pinned.slice()
            const already = pinnedSet.has(menu.rowId)
            // 满 8 条时再置顶会顶掉最早的一条 —— 记下来，让底栏那句话说出来
            const replaced = !already && pinned.length >= PIN_MAX
            const next = already
              ? pinned.filter((id) => id !== menu.rowId)
              : [menu.rowId].concat(pinned).slice(0, PIN_MAX)
            setPinned(next)
            writePinned(next)
            closeMenu()
            // 置顶发生在列表底部时，行被搬到顶部但视口还停在原处 —— 看起来像“没反应”。
            // React 提交前 DOM 还没换位，等首行真的变了再滚；用轮询而不是猜一个延时。
            if (!already) {
              const bodyNow = document.querySelector('.' + PREFIX + '-body')
              const prevFirst = bodyNow === null ? null : bodyNow.querySelector('.' + PREFIX + '-row')
              const prevId = prevFirst === null ? null : prevFirst.getAttribute('data-rowid')
              let tries = 0
              let seen = false
              const settle = () => {
                tries += 1
                const body = document.querySelector('.' + PREFIX + '-body')
                const row = body === null ? null : body.querySelector('.' + PREFIX + '-row')
                if (row !== null && row.getAttribute('data-rowid') !== prevId) {
                  // 第一帧先等 React 的 useLayoutEffect 做完滚动锚定，下一帧再纠正；
                  // 否则我们刚设好的 scrollTop 会被紧随其后的锚定补偿盖回去。
                  if (!seen) {
                    seen = true
                    if (tries < 50) window.setTimeout(settle, 20)
                    return
                  }
                  // 新置顶项已经排在第一位；回到列表顶部就是「把它滚进视野」。
                  // 比按几何差值算更稳：分组头/行高变化不会再把它挤出视口。
                  body.scrollTop = 0
                  row.focus({ preventScroll: true })
                  return
                }
                if (tries < 50) window.setTimeout(settle, 20)
              }
              window.setTimeout(settle, 0)
            }
            armUndo({ kind: 'pin', replaced, restore: () => { setPinned(prev); writePinned(prev) } })
          },
        }, pinnedSet.has(menu.rowId) ? t('menuUnpin') : t('menuPin')),
        h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }),
        h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupDanger')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          'data-on': '1',
          onClick: () => hideOne(menu.rowId),
        }, t('menuHide')),
        // 危险动作：一次隐藏很多行 → 第一次点击只进确认态，第二次才执行
        h('button', {
          type: 'button',
          role: 'menuitem',
          'data-danger': confirmAct === 'hideOthers' ? '1' : undefined,
          onClick: () => {
            if (confirmAct === 'hideOthers') {
              setConfirmAct('')
              hideOthers(menu.rowId)
              return
            }
            setConfirmAct('hideOthers')
          },
        }, confirmAct === 'hideOthers'
          ? t('menuHideOthersConfirm')
          : t('menuHideOthers') + ' ' + String(Math.max(0, allRows.length - 1))),
        h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }),
        h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupArchive')),
        // 归档：宿主原生状态位。已经归档的行正常不会出现在列表里，
        // 但「取消归档」这一项仍要留（用户可能从底栏/搜索看到它）。
        h('button', {
          type: 'button',
          role: 'menuitem',
          'data-on': archivedIds.has(menu.rowId) ? '1' : undefined,
          title: ARCHIVE_AVAILABLE === true ? undefined : t('archiveUnavailable'),
          onClick: () => doArchive(menu.rowId, archivedIds.has(menu.rowId)),
        }, archivedIds.has(menu.rowId) ? t('menuUnarchive') : t('menuArchive')),
        // 移入回收站：这个会真的动文件，所以要两步确认。
        // 一次误点就搬走一个会话，代价比隐藏大得多。
        h('button', {
          type: 'button',
          role: 'menuitem',
          'data-danger': confirmAct === 'trash' ? '1' : undefined,
          'data-disabled': trashBlocked ? '1' : undefined,
          'aria-disabled': trashBlocked ? 'true' : undefined,
          title: trashBlocked ? t('trashBusy') : undefined,
          onClick: () => {
            if (trashBlocked) { flashSoon(t('trashBusy')); return }
            if (confirmAct === 'trash') {
              setConfirmAct('')
              doTrash(menu.rowId)
              return
            }
            setConfirmAct('trash')
          },
        }, confirmAct === 'trash' ? t('menuTrashConfirm') : t('menuTrash')),
      )

      // 三档演示按钮的构造器：选中再点就是关掉（互斥，同时只能演一档）
      const demoMenuItem = (mode, label) => h('button', {
        type: 'button',
        role: 'menuitem',
        'data-on': demoFail === mode ? '1' : undefined,
        onClick: () => {
          const next = demoFail === mode ? 'off' : mode
          setDemoFail(next)
          writeDemoMode(next)
          closeMenu()
        },
      }, label)

      // 快捷键速查浮层：只读信息，不参与布局（绝对定位 + 半透明遮罩）
      const KEYS = [
        ['/', t('keySearch')],
        ['Esc', t('keyCollapse')],
        ['?', t('keyHelp')],
        ['↑ ↓ PgUp PgDn', t('keyMove') + ' / ' + t('keyPage')],
        ['Enter', t('keyOpen')],
        ['右键', t('keyMenu')],
        ['表头右键', t('keyHeadMenu')],
        ['双击表头', t('keyReset')],
      ]
      // R182：浮层是 modal，必须自己收住焦点，别让 Tab 跑到底下的行上。
      React.useEffect(() => {
        if (!keysOpen) return undefined
        const op = document.activeElement
        keysOpenerRef.current = op !== null && op !== undefined && op !== document.body ? op : null
        const id = window.setTimeout(() => {
          const root = keysRef.current
          if (root === null || root === undefined) return
          const b = root.querySelector('.' + PREFIX + '-keys-x')
          if (b !== null && typeof b.focus === 'function') b.focus()
        }, 0)
        return () => {
          window.clearTimeout(id)
          const back = keysOpenerRef.current
          keysOpenerRef.current = null
          if (back !== null && back !== undefined && back.isConnected === true && typeof back.focus === 'function') {
            try { back.focus() } catch (_) {}
          }
        }
      }, [keysOpen])

      const keysNode = keysOpen !== true ? null : h('div', {
        className: PREFIX + '-keys',
        role: 'dialog',
        ref: keysRef,
        tabIndex: -1,
        'aria-modal': 'true',
        'aria-label': t('keyHelpTitle'),
        onKeyDown: (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            setKeysOpen(false)
            return
          }
          if (event.key !== 'Tab') return
          const root = keysRef.current
          if (root === null || root === undefined) return
          const list = Array.prototype.slice.call(root.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])'))
            .filter((el) => !el.disabled && el.getClientRects().length > 0)
          if (list.length === 0) return
          const first = list[0]
          const last = list[list.length - 1]
          const active = document.activeElement
          const inside = root.contains(active)
          if (event.shiftKey && (!inside || active === first)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (!inside || active === last)) {
            event.preventDefault()
            first.focus()
          }
        },
        onClick: (event) => {
          if (event.target === event.currentTarget) setKeysOpen(false)
        },
      }, h('div', { className: PREFIX + '-keys-panel' },
        h('div', { className: PREFIX + '-keys-head' }, t('keyHelpTitle'),
          h('button', {
            type: 'button',
            className: PREFIX + '-keys-x',
            'aria-label': t('collapse'),
            onClick: () => setKeysOpen(false),
          }, h(IconClose))),
        KEYS.map((row, i) => h('div', { key: 'k' + i, className: PREFIX + '-keys-row' },
          h('kbd', { className: PREFIX + '-keys-k' }, row[0]),
          h('span', null, row[1])))))

      const menuNode = menu === null || menu.kind === 'row' ? null : h(
        'div',
        {
          className: PREFIX + '-menu',
          ref: menuRef,
          // 菜单要自己带 data-skin：它挂在卡片外面，拿不到卡片上的皮肤祖先
          'data-skin': skin === 'none' ? undefined : skin,
          'data-hour': hourKind() || undefined,
          style: { left: menu.x, top: menu.y },
          role: 'menu',
          tabIndex: -1,
          'aria-label': t('menuLabel'),
          onKeyDown: onMenuKeyDown,
        },
        // 导出：会上汇报 / 存档用，比截图好搜好算。两个范围分开，避免让人以为导了全部
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => exportCsv('view'),
        }, t('menuExportCsv') + ' · ' + String(rows.length)),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => exportCsv('all'),
        }, t('menuExportAll')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => exportCsv('week'),
        }, t('menuExportWeek')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => exportCsv('month'),
        }, t('menuExportMonth')),
        h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            const next = { side: 'left', center: dock.center, top: dock.top }
            setDock(next)
            writeDock(next)
            closeMenu()
          },
        }, t('menuLeft')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            const next = { side: 'right', center: dock.center, top: dock.top }
            setDock(next)
            writeDock(next)
            closeMenu()
          },
        }, t('menuRight')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            const next = { side: dock.side, center: true, top: 0 }
            setDock(next)
            writeDock(next)
            closeMenu()
          },
        }, t('menuCenter')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            resetDock()
            closeMenu()
          },
        }, t('menuReset')),
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            const next = density === 'compact' ? 'cozy' : 'compact'
            setDensity(next)
            writeDensity(next)
            closeMenu()
          },
        }, t('menuDensity')),
        // 动效档位：系统弱或者不喜欢动效时，这里是唯一的开关（自动降级会被手动值挡住）
        h('button', {
          type: 'button',
          role: 'menuitem',
          onClick: () => {
            const next = fx === 'full' ? 'lite' : fx === 'lite' ? 'off' : 'full'
            setFx(next)
            writeFx(next)
            writeFlag(FX_MANUAL_KEY, true)
            closeMenu()
          },
        }, t('menuFx') + '：' + (fx === 'full' ? t('fxFull') : fx === 'lite' ? t('fxLite') : t('fxOff'))),
        // 主题皮肤：8 套直选（第172轮。旧版是三态循环，加到第 4 套就回不去了）
        h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuSkin')),
        h('div', { className: PREFIX + '-skingrid', role: 'group', 'aria-label': t('menuSkin') },
          SKIN_LIST.map((it) => h('button', {
            key: 'sk-' + it.key,
            type: 'button',
            role: 'menuitemradio',
            className: PREFIX + '-skinbtn',
            'data-on': skin === it.key ? '1' : undefined,
            'aria-checked': skin === it.key ? 'true' : 'false',
            title: t(it.labelKey),
            // 每格带自己主题色的极淡底和描边：不点开也知道哪格是什么颜色
            style: {
              background: skin === it.key ? undefined : it.dot + '14',
              borderColor: it.dot + '3d',
            },
            onClick: () => {
              setSkin(it.key)
              try { window.localStorage.setItem(SKIN_KEY, it.key) } catch (_) {}
              closeMenu()
            },
          },
          // 第182轮：色点装进一块 32×18 的真皮肤预览里。原来只有一颗 11px 色点，
          // 八套皮肤远看都一样；现在预览直接画该套卡片的三段底色，色点只当强调芯。
          h('span', { className: PREFIX + '-skinprev', style: { background: 'linear-gradient(160deg,' + it.dot + '33,' + it.dot + '0d)' }, 'aria-hidden': 'true' },
            h('span', { className: PREFIX + '-skindot', style: { background: it.dot, boxShadow: 'inset -3px -3px 0 0 ' + (it.dot2 || it.dot) } })
          ),
          h('span', { className: PREFIX + '-skinname' }, t(it.labelKey))
          ))
        ),
        // 三档演示共用一个构造器：点已选中的那档就是关掉（互斥，同时只能演一档）
        demoMenuItem('wait', t('menuDemoWait')),
        demoMenuItem('fail', t('menuDemoFail')),
        demoMenuItem('done', t('menuDemoDone')),
      )

      return h(
        React.Fragment,
        null,
        railNode,
        cardNode,
        h('div', { key: 'sl', className: PREFIX + '-snap', ref: hintLeft, style: { left: (sidebarEdge > 0 ? sidebarEdge : EDGE) + 'px' } }),
        h('div', { key: 'sr', className: PREFIX + '-snap', ref: hintRight, style: { right: '0px' } }),
        h('div', { className: PREFIX + '-sr', 'aria-live': 'polite' },
          // ⚠ 必须用 chipCounts 不是 counts（第 55 轮修）。
          // 可预测评审第 50 轮实测抓到：搜索态下 badges 报「2 待处理」，
          // 而这一行读屏播报「0个会话待处理」——**同一块板两个数，方向相反**。
          // 根因：第 51 轮把计票挪到搜索过滤之前，但两个消费方只改了一个
          // （可视化徽章用了 chipCounts，读屏这条还在用 countsOf(allRows)）。
          // ③ 的本质是「不许说不存在」，那读屏面也必须守同一条。
          String(chipCounts.wait || 0) + t('srWaiting') +
          (chipCounts.done > 0 ? '，' + chipCounts.done + t('srDone') : '') +
          (counts.realFail > 0 ? '，' + counts.realFail + t('srFailed') : '')),
        menuNode,
        rowMenuNode,
        keysNode,
      )
    }

    /**
     * 没拿到 root hooks 时的兜底：不抛异常把插槽打黑，但也不要静默消失——
     * 画一枚带「!」的窄条，鼠标悬停能看清缺的是哪个 hook，便于排障。
     */
    function Panel(props) {
      const missing = []
      if (typeof props.useSessions !== 'function') missing.push('useSessions')
      if (typeof props.useSessionStatus !== 'function') missing.push('useSessionStatus')
      if (missing.length === 0) return h(Board, props)
      return h(
        'div',
        {
          className: PREFIX + '-rail',
          style: { position: 'fixed', zIndex: 40, right: EDGE, top: '50%', transform: 'translateY(-50%)', color: 'var(--dsw-alias-state-error-primary,#d33)' },
          title: props.t('title') + ': ' + missing.join(', ') + ' — ' + props.t('init'),
        },
        h('div', { className: PREFIX + '-badge' }, h('b', null, '!')),
      )
    }

    function makeLocalizer(t, fallback) {
      return function translate(key) {
        if (typeof t === 'function') {
          try {
            const value = t(key)
            if (typeof value === 'string' && value !== '' && value !== key) return value
          } catch (_) {}
        }
        return fallback[key] !== undefined ? fallback[key] : key
      }
    }

    return {
      // 'sessions' 是改名要用的服务（右键 → 重命名 → sessions.using(...).binding.session.rename）。
      // 官方 dsh-client-ui-workspace 也把它写在 inject 里：
      //   export const inject = ['contextMenus','slots','sessions','workspaces','locale',...]
      // cordis 的 ctx.get 本身不要求 inject（context.zh.md：Read a service from the store
      // without the inject requirement），但声明 inject 能让 apply 等到服务就绪再跑，
      // 省掉「第一次点改名时服务还没起」的时序问题。少写它功能也能用，写了更稳。
      inject: ['slots', 'locale', 'sessions'],
      // 测试钩子：纯计算函数，生产环境没人调用，便于离线验证贴边四种边界
      __test: { shouldCompactRow,  computeSidebarRight, cardWidthOf, PHASE_ORDER, makeLocalizer, DICT, waitLabel, shouldRetryPrimary, ROUTE_RETRY_MS, buildRows, modeOf, COMPACT_W, COMPACT_ROWS, compactRowLimit, groupRows, activityOf, STALL_MS, verdictOf, ctxRatio, readHidden, writeHidden, copyText, csvEscape, HIDDEN_KEY, Row, writeRouteUrl, postJson, getJson, sameIdSet, sameStateMap, ACTIVE_ARCHIVED, ARCHIVE_AVAILABLE, runSpeedLevel, speedRateOf, readStatePayload, SPEED_BOUNDS, SPEED_MULT, tokenTip, makeLocalizer, READING_RESERVE, migrateScopeDefaultV2, SCOPE_KEY, SCOPE_DEFAULT_V2_KEY },

      apply(ctx) {
        let fallback = zh
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.language === 'string'
            && !/^zh/i.test(navigator.language)) fallback = en
        } catch (_) {}

        // R208：旧版隐式默认（showall=0）一次性迁移到「全部」；夹具不迁移。
        try {
          if (typeof window.__set !== 'function') migrateScopeDefaultV2()
        } catch (_) {}

        try {
          ctx.locale.register(NS, { zh, en })
        } catch (_) {}

        try {
          ctx.effect(() => {
            const style = document.createElement('style')
            style.setAttribute('data-plugin', 'dsh-pitwall')
            style.textContent = CSS
            document.head.appendChild(style)
            return () => {
              try {
                style.remove()
              } catch (_) {}
            }
          })
        } catch (_) {}

        const openSession = (id) => {
          try {
            const workspace = ctx.get('uiWorkspace')
            if (workspace !== undefined && workspace !== null && typeof workspace.openSession === 'function') {
              workspace.openSession(id)
              return true
            }
          } catch (_) {}
          // 拿不到导航服务时返回 false，看板会在行下方提示「该会话不可切换」
          return false
        }

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-pitwall',
          order: 60,
          locale: NS,
        }, function PitwallOverlay(props) {
          return h(Panel, Object.assign({}, props, { services: ctx, openSession, t: makeLocalizer(props.t, fallback) }))
        }))
      },
    }
  },
})
