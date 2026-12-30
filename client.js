window.__ModuleLoader__.load({ id: 'dsh-pitwall',
  factory(require) { const React = require('react')
    const h = React.createElement
    const NS = 'pitwall'
    const EXPAND_KEY = 'dsh-pitwall:expanded'
    const DOCK_KEY = 'dsh-pitwall:dock'
const CARD_CHROME_H = 340
const MAX_ROWS = 14
    const MAX_ROWS_MORE = 40
    const COMPACT_ROWS = 3
function shouldCompactRow(row, narrow) { if (narrow !== true || row === null || row === undefined) return false
  if (row.phase === 'wait' || row.phase === 'fail' || row.phase === 'run') return false
  if (row.subCounts !== undefined && row.subCounts !== null
    && (row.subCounts.running > 0 || row.subCounts.failed > 0 || row.subCounts.waiting > 0)) return false
  if (row.phase === 'done' && row.unread === true) return false
  return row.isToday !== true
}
function compactRowLimit(rows) { let active = 0
      for (let i = 0; i < rows.length; i += 1) { const r = rows[i]
        // R280：行数预算与 A 层/渲染同源，active 判定同样取 groupPhase ?? phase。
        const p = r.groupPhase ?? r.phase
        if (p === 'run' || p === 'wait' || p === 'fail') active += 1
            else if (p === 'done' && r.unread === true) active += 1
        else if (r.isToday === true) active += 1
      }
      if (active === 0) return COMPACT_ROWS
      return Math.min(MAX_ROWS, active + 2)
    }
    // R230：窄版是原版侧边栏的补充，分两层且不凑数——A 类重点完整行（run/wait/fail/done 原版未读完成）
    // 在前，B 类「1 小时内动态」（非 A 且 now - at <= 3600000 含边界）在后紧凑单行；其余 idle 剔除。
    // 纯函数不依赖 React；30s 时间滴答触发 Board 重渲染时以最新 Date.now() 重算，超 1 小时自动掉出 B 层。
    // 注意不改动 shouldCompactRow（满宽 narrow 参数同样为 true，改它会把满宽普通行也压成紧凑行）。
    const COMPACT_RECENT_MS = 3600000
    // R238：窄版 A 层按「最该先生介入」的紧迫度重排（不动满宽 rows.sort、不动 B 层时间近远顺序）。
    // 稳定排序且返回新数组：wait 按 waitMs 降序（等得越久越靠前，缺失/相同按 at 升序即旧请求在前）
    // → fail 按 at 降序（最新失败在前）→ run 保持入参次序（即 buildRows 的 prevOrder 用户最近操作序，
    // 避免正在跑的会话因时间戳抖动乱跳、也与满宽列表视觉更连贯）→ done 按 at 降序（最新达成在前）。
    function sortCompactUrgent(rows, keepCurrentDoneId) { if (!Array.isArray(rows)) return []
      const kept = (r) => keepCurrentDoneId !== undefined && keepCurrentDoneId !== null && keepCurrentDoneId !== ''
        && r !== null && r !== undefined && r.isCurrent === true && r.id === keepCurrentDoneId
      // R280：窄版排序键必须与渲染键同源——与满宽 phaseRank、渲染 eff 一样取 groupPhase ?? phase，
      // 否则「自身 done + 子在跑」的行画成 run（蓝色流光）却按 done 排在达成段，挡住未读达成行。
      // 相位档位：wait=0（等得最久在前）→ fail=1（最新失败在前）→ run=2（保持入参序）→ done=3（最新达成在前）
      // → kept 当前达成=3.5 → 其它=4（被 filter 掉，不进 A 层）。
      // 「未读达成不提前」是先生 2026-12-29 拍板口径：顺序固定「等您 → 失败 → 在跑 → 达成」，未读达成仍 rank 3，不得置顶。
      const rank = (r) => { const p = r === null || r === undefined ? ''
        : (r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase)
        if (p === 'wait') return 0
        if (p === 'fail') return 1
        if (p === 'run') return 2
        if (p === 'done') return 3
        if (kept(r)) return 3.5
        return 4
      }
      const decorated = rows.map((row, i) => ({ row, i })).filter((d) => rank(d.row) < 4)
      const atOf = (r) => (r !== null && r !== undefined && typeof r.at === 'number' ? r.at : 0)
      decorated.sort((x, y) => { const a = x.row, b = y.row
        const pa = rank(a), pb = rank(b)
        if (pa !== pb) return pa - pb
        if (pa === 0) { const wa = a !== null && typeof a.waitMs === 'number' && isFinite(a.waitMs) ? a.waitMs : -1
          const wb = b !== null && typeof b.waitMs === 'number' && isFinite(b.waitMs) ? b.waitMs : -1
          if (wa !== wb) return wb - wa
          return atOf(a) - atOf(b) || x.i - y.i
        }
        if (pa === 1 || pa === 3 || pa === 3.5) return atOf(b) - atOf(a) || x.i - y.i
        return x.i - y.i
      })
      return decorated.map((d) => d.row)
    }
    function compactTierRows(rows, nowMs, keepCurrentDoneId) { const a = []; const b = []
      if (!Array.isArray(rows)) return { a, b }
      const now = typeof nowMs === 'number' ? nowMs : Date.now()
      for (let i = 0; i < rows.length; i += 1) { const r = rows[i]
        if (r === null || r === undefined) continue
        // R280：A/B 层按有效相位归属（与渲染 eff 同源），避免「自身 idle + 子会话在跑」掉进 B 层/掉出列表。
        const ep = r.groupPhase ?? r.phase
        if (ep === 'run' || ep === 'wait' || ep === 'fail' || ep === 'done'
          || (keepCurrentDoneId !== undefined && keepCurrentDoneId !== null && keepCurrentDoneId !== ''
            && r.isCurrent === true && r.id === keepCurrentDoneId)) { a.push(r); continue }
        const at = typeof r.at === 'number' ? r.at : 0
        if (now - at <= COMPACT_RECENT_MS) b.push(r)
      }
      return { a: sortCompactUrgent(a, keepCurrentDoneId), b }
    }
    // R281：窄版底栏「在跑指标」候选与右侧「跑 N」计数同源——都按有效相位 eff = groupPhase ?? phase。
    // 排序：当前会话优先 → 自身在跑 → 只有子会话在跑；同级保持 allRows 原顺序。
    // 自身在跑的行才有速度/首字/累计 token 数据，所以排在只有子会话在跑的行前面。
    function selectRunBarRows(allRows) {
      const cur = []
      const own = []
      const subOnly = []
      if (!Array.isArray(allRows)) return []
      for (let i = 0; i < allRows.length; i += 1) { const r = allRows[i]
        if (r === null || r === undefined) continue
        const ep = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
        if (ep !== 'run') continue
        if (r.isCurrent === true) cur.push(r)
        else if (r.phase === 'run') own.push(r)
        else subOnly.push(r)
      }
      return cur.concat(own, subOnly)
    }
    // 窄版底栏「汇总」：只对实际显示的窄版行（A+B，含缓存过滤后的可见行）做 O(可见行数) 纯算术，
    // 不读 DOM/布局、不加定时器。速度只加自身在跑（phase==='run'）的行；首字样本只取自身在跑且有值的行
    // （当前步优先，缺值回退历史均值并记 ttftFromAvg）；总 token 含所有显示行的 state.total。
    function summarizeRunRows(rows) {
      const out = { count: 0, ownCount: 0, subRunning: 0, subTotal: 0, speedSum: 0, speedSamples: 0, ttftSumMs: 0, ttftSamples: 0, ttftFromAvg: false, totalSum: 0, ownTotalSum: 0 }
      if (!Array.isArray(rows)) return out
      for (let i = 0; i < rows.length; i += 1) { const r = rows[i]
        if (r === null || r === undefined) continue
        out.count += 1
        const st = r.state !== undefined && r.state !== null ? r.state : null
        const sc = r.subCounts !== undefined && r.subCounts !== null ? r.subCounts : null
        if (sc !== null) {
          if (typeof sc.running === 'number' && sc.running > 0) out.subRunning += sc.running
          if (typeof sc.total === 'number' && sc.total > 0) out.subTotal += sc.total
        }
        const total = st !== null && typeof st.total === 'number' && st.total > 0 ? st.total : 0
        out.totalSum += total
        if (r.phase !== 'run') continue
        out.ownCount += 1
        out.ownTotalSum += total
        if (st !== null && typeof st.spdRate === 'number' && Number.isFinite(st.spdRate) && st.spdRate > 0) { out.speedSum += st.spdRate
          out.speedSamples += 1
        }
        const step = st !== null && st.step !== null && st.step !== undefined ? st.step : null
        const cur = step !== null && typeof step.startedAt === 'number' && typeof step.firstTokenAt === 'number'
          && step.startedAt > 0 && step.firstTokenAt >= step.startedAt && step.firstTokenAt - step.startedAt > 0
          ? step.firstTokenAt - step.startedAt : 0
        const avg = st !== null && st.ttft !== null && st.ttft !== undefined && typeof st.ttft === 'object'
          && typeof st.ttft.ms === 'number' && typeof st.ttft.steps === 'number' && st.ttft.ms > 0 && st.ttft.steps > 0
          ? Math.round(st.ttft.ms / st.ttft.steps) : 0
        if (cur > 0) { out.ttftSumMs += cur
          out.ttftSamples += 1
        } else if (avg > 0) { out.ttftSumMs += avg
          out.ttftSamples += 1
          out.ttftFromAvg = true
        }
      }
      return out
    }
    // R233：官方 sessionStatus.readingReady 是 HostObservable<boolean>（getSnapshot/subscribe），不是裸 boolean。
    // 兼容红线：老测试桩 / 旧宿主没有 readingReady（或无 getSnapshot）时一律视为已就绪 true；只有严格 false 才算未就绪。
    function readReadingReady(svc) { if (svc === null || svc === undefined) return true
      const rr = svc.readingReady
      if (rr === null || rr === undefined || typeof rr.getSnapshot !== 'function') return true
      try { return rr.getSnapshot() !== false } catch (_) { return true }
    }
    const DEMO_KEY = 'dsh-pitwall:demo'
    const PERIOD_KEY = 'dsh-pitwall:period'
    const PIN_KEY = 'dsh-pitwall:pinned'
    const PIN_MAX = 8
    const SKIN_KEY = 'dsh-pitwall:skin'
    const SKIN_LIST = [{ key: 'deepseek', labelKey: 'skinDeepseek', dot: '#4D6BFE', dot2: '#8FA3FF', bg: 'linear-gradient(160deg,#0f172c 0%,#080d1c 46%,#03060e 100%)' }, { key: 'biotech', labelKey: 'skinBiotech', dot: '#7FD9B4', dot2: '#A6E8CA', bg: 'linear-gradient(180deg,#2e3e36 0%,#1c2722 42%,#121a16 100%)' }, { key: 'jade', labelKey: 'skinJade', dot: '#2F7F5A', dot2: '#7FE3B4', bg: 'linear-gradient(180deg,#163426 0%,#0d2118 46%,#07130e 100%)' }, { key: 'cyber', labelKey: 'skinCyber', dot: '#6FD3F2', dot2: '#A7E8FF', bg: 'linear-gradient(160deg,#06111f 0%,#040a14 52%,#02060c 100%)' }, { key: 'safety', labelKey: 'skinSafety', dot: '#C9E265', dot2: '#E2F39C', bg: 'linear-gradient(180deg,#262e25 0%,#181e18 44%,#0e120f 100%)' }, { key: 'patina', labelKey: 'skinPatina', dot: '#6FBFA8', dot2: '#D6A562', bg: 'linear-gradient(180deg,#302921 0%,#1c1813 46%,#0f0d0b 100%)' }, { key: 'night', labelKey: 'skinNight', dot: '#E6B86B', dot2: '#8FC9E8', bg: 'linear-gradient(180deg,#151d2e 0%,#0c111d 48%,#070a11 100%)' }, { key: 'indigo', labelKey: 'skinIndigo', dot: '#8FB4F0', dot2: '#B9D2FA', bg: 'linear-gradient(180deg,#192237 0%,#0e1423 48%,#080c15 100%)' }, ]
        const ICON_STYLE_KEY = 'dsh-pitwall:icon-style'
    const ICON_STYLE_DEFAULT = 'enamel'
    const ICON_STYLE_LIST = [{ key: 'enamel', labelKey: 'iconEnamel', dot: '#F0D8A6', dot2: '#9B6D38' }, { key: 'glass', labelKey: 'iconGlass', dot: '#9BD4FF', dot2: '#F2FBFF' }, { key: 'clay', labelKey: 'iconClay', dot: '#7FE3B4', dot2: '#F6C7A0' }, { key: 'neon', labelKey: 'iconNeon', dot: '#6FD3F2', dot2: '#FFE08A' }, { key: 'halo', labelKey: 'iconHalo', dot: '#FDDABE', dot2: '#CF9DB8' }, ]
    // 图标风格自动轮换：每 60 秒换下一套（不补跳、不累计）；开关状态单独记，默认关。
    // 当前第几套沿用 ICON_STYLE_KEY，不另存；手动选风格会把手动开关写回 '0'。
    const ICON_ROTATE_KEY = 'dsh-pitwall:icon-rotate'
    const ICON_ROTATE_MS = 60000
    const ICON_ROTATE_FADE_OUT_MS = 140
    const ICON_ROTATE_FADE_IN_MS = 180
    const ICON_ROTATE_PULSE_MS = 1200
    const ICON_LOOP_LIMIT = 999
    const ICON_RUN_DEFAULT_MS = 1150
    const ICON_RUN_STOPS = [[1.5, 2400], [8, 1700], [25, 1100], [70, 720], [150, 460]]
    // R273：真实 spdRate(tok/s) → icon 周期(ms)；0/缺失用中位默认 1150ms；两端 clamp 防止无限快/慢。
    function iconRunCycleMs(rate) { if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return ICON_RUN_DEFAULT_MS
      const stops = ICON_RUN_STOPS
      if (rate <= stops[0][0]) return stops[0][1]
      for (let i = 1; i < stops.length; i += 1) { if (rate <= stops[i][0]) { const a = stops[i - 1]; const b = stops[i]; return Math.round(a[1] + (b[1] - a[1]) * (rate - a[0]) / (b[0] - a[0]))
        }
      }
      return stops[stops.length - 1][1]
    }
    // 0..1：拖尾/光珠亮度。低速 2 tok/s≈.06，常速 20 tok/s≈.56，高速 120 tok/s≈.95；无数据 .32。
    function iconRunBoost(rate) { if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return 0.32
      const a = Math.max(1.5, Math.min(150, rate))
      const t = (Math.log2(a) - Math.log2(1.5)) / (Math.log2(150) - Math.log2(1.5))
      return Math.round(Math.max(0, Math.min(1, t)) * 100) / 100
    }
const SEARCH_KEY = 'dsh-pitwall:search'
    const PERIOD_TAGS_KEY = 'dsh-pitwall:period-tags'
    const PERIOD_VIEW_KEY = 'dsh-pitwall:period-view'
    const PERIOD_GROUP_KEY = 'dsh-pitwall:period-group'
    const PIN_GROUP_KEY = 'dsh-pitwall:pin-group'
    const GROUP_FOLD_KEY = 'dsh-pitwall:group-fold'
    const PERIOD_KEYS = ['day', 'week', 'month', 'quarter', 'year', 'custom']
    const PERIOD_RANK = { day: 0, week: 1, month: 2, quarter: 3, year: 4, custom: 5, none: 6 }
    const PERIOD_COLOR = { day: '#2aa198', week: '#3b82f6', month: '#8b5cf6', quarter: '#d97706', year: '#e11d48', custom: '#64748b', none: '#7b8a80', }
    const FILTER_KEY = 'dsh-pitwall:filter'
    const SHOWMORE_KEY = 'dsh-pitwall:showmore'
    const HIDDEN_KEY = 'dsh-pitwall:hidden'
    const PREFIX = 'dsh-pitwall'
const BOOT_AT = Date.now()
    const BUILD = '2026-12-30.01'
    const RAIL_W = 44
    const RAIL_MAX_DOTS = 10
    const CARD_MAX_W = 344
    const COMPACT_W = 264
const TL_BLOCK_W = 12 // 底边进度条：blocked=true 时阻塞段占整条宽度的百分比（pct 接近 100 时按剩余宽度截断）
    const STANDBY_W = 104
    const STANDBY_H = 32
    const EDGE = 10
    const SNAP_EDGE = 56
    const SNAP_CENTER = 76
    const DRAG_THRESHOLD = 4
    const DICT = { zh: {title: '会话看板', empty: '这里还很安静 —— 开个新会话，它就会出现在这儿', scopeWorkspace: '本工作区', scopeAll: '全部', scopeWorkspaceTip: '只看当前会话所在目录的会话（点开别区的会话会跟着换）', scopeAllTip: '所有工作区的会话都显示（默认）', collapse: '收起', refresh: '刷新', csvScopeView: '当前视图', csvScopeAll: '全部', csvScopeWeek: '本周完成', csvScopeMonth: '本月完成', csvStateWait: '待处理', csvStateFail: '失败', csvStateRun: '在跑', csvStateDone: '已完成', csvStateIdle: '空闲', refreshing: '正在刷新…', refreshed: '已更新', refreshFailed: '刷新没成功', expand: '展开', drag: '拖动', running: '在跑', waiting: '待处理', approval: '待批准', approvalPlan: '待批准计划', allowOnce: '允许一次', allowOnceHint: '允许一次 —— 这次工具调用放行，会话继续跑', rejectOnceHint: '拒绝 —— 这次工具调用失败，会话继续（不会中止整轮）', stopTurn: '停止这一轮', stopTurnHint: '停止 —— 只中止这一轮，队列还在；停止不可撤销，只能重新发一句', stopConfirm: '再点一次停止（不可撤销）', stopping: '停止中…', rejectOnce: '拒绝', answerFailed: '没答上，去会话里处理', stopFailed: '停止没送达', stopTimeout: '已送达，但没停下来', question: '待回答', interaction: '待处理', confirm: '待确认', choice: '待选择', done: '已达成', idle: '空闲', todayDone: '今日完成', jumpCurrent: '定位当前', atGroupTip: '你现在滚动到的分组', undoHide: '已隐藏', undoPin: '已置顶', undoPinFull: '已置顶（满 8 条，最早一条已取消）', undoAction: '撤销', undoTip: '回到操作之前（4 秒内有效）', jumpCurrentTip: '滚到当前会话那一行并高亮一下', jumpMissing: '当前会话不在当前筛选里，先切回「全部」再找', todayDoneTip: '只看今天完成的（再点一次回到全部）', weekDone: '本周完成', weekDoneTip: '只看本周一以来完成的（再点一次回到全部）', filterWeek: '本周完成', monthDone: '本月完成', monthDoneTip: '只看本月完成的（再点一次回到全部）', filterMonth: '本月完成', periodTip: '切换统计周期：今日 → 本周 → 本月', filterToday: '今日完成', now: '刚刚', timeTip: '最后更新', minutes: ' 分钟前', hours: ' 小时前', days: ' 天前', newSession: '新会话', init: '会话资源未就绪', tokens: 'tok', speedApprox: '约', speedUnit: 'tok/s', speedTip: '吞吐', speedLevel: '档位', subShort: '子', speedShort: '速度', firstShort: '首字', totalShort: '总', currentRun: '当前在跑', runMetricsAria: '当前在跑会话指标', runSubsOnlyAria: '该会话自身未在跑，子会话在跑', subagentTip: '子智能体', firstTokenTip: '首字耗时', firstTokenAvgTip: '平均首字（历史步骤均值）', totalTokensTip: '总 token', noFirstToken: '尚未首字', runWaiting: '等待首字…', hint: '可拖动 · / 搜索 · Esc 收起 · 右键表头：导出 / 换肤 · 右键会话行：周期标签', previewTitle: '要你管的', previewRunning: '在跑', previewDone: '已达成', previewEmpty: '暂时没有要你管的', previewMore: '还有', previewNeedHidden: '个要你管的没列出', more: '另有', cannotSwitch: '该会话不可切换', menuLeft: '贴左', menuRight: '贴右', menuDockToggle: '一键换边', menuDockToLeft: '挪到左边', menuDockToRight: '挪到右边', menuCenter: '垂直居中', menuReset: '复位位置', menuDensity: '紧凑密度', menuSkin: '主题皮肤', menuIconStyle: '图标风格', iconEnamel: '鎏金珐琅', iconGlass: '琉璃', iconClay: '果冻软胶', iconNeon: '霓虹灯管', iconHalo: '月晕细线', menuIconRotate: '自动轮换', iconRotateOn: '开', iconRotateOff: '关', iconRotateAuto: '自动', iconRotateNow: '当前', iconRotateNext: '下一套', menuLabel: '操作菜单', skinNone: '原版', skinDeepseek: '深海', skinBiotech: '薄荷', skinJade: '深绿', skinCyber: '赛博', skinSafety: '安全', skinPatina: '铜绿', skinNight: '夜巡', skinIndigo: '靛蓝', menuFx: '动效', fxFull: '完整', fxLite: '轻量', fxOff: '关闭', fxSlowHint: '这台机器偏慢，可在右键菜单把动效切「轻量」', menuWidthFull: '宽版（344）', menuWidthCompact: '窄版', menuDemoWait: '演示等我态', menuDemoDone: '演示达成特效', menuDemoFail: '演示失败态', menuOpen: '打开会话', menuRename: '重命名这条', renameFailed: '改名没成功', renameUnsupported: '这个环境不支持改名', menuCopyTitle: '复制标题', menuCopyPath: '复制目录路径', menuCopyId: '复制会话 ID', menuCopyDetail: '复制完整信息（token/模型/计划）', menuCopyEvents: '复制最近事件', menuHide: '隐藏这条', menuHideOthers: '隐藏其它', menuArchive: '归档这条', menuUnarchive: '取消归档', archiveN: '已归档', archiveRestore: '取消归档', archiveRestored: '已取消归档', archiveRestoreHint: '点开已归档清单，逐条或全部取消归档（文件一直都在，没删过）', archivePanelTitle: '已归档会话', archiveLoading: '正在读取归档清单…', archiveEmpty: '没有读到归档清单，稍后再点一次', archiveRestoreAll: '全部取消归档', archiveBusy: '这个会话还在跑，先把它的活停下来再归档', archiveFailed: '归档没成功', archiveUnavailable: '这个宿主不支持归档', menuTrash: '移入回收站', menuTrashConfirm: '再点一次移入回收站', trashN: '回收站', trashRestore: '全部还原', trashRestoreOne: '还原', trashRestoreHint: '点开回收站清单，逐条或全部还原（文件一直在，没删过）', trashPanelTitle: '回收站', trashRestoreAllConfirm: '再点一次全部还原', trashRestored: '已还原', trashed: '已移入回收站', trashFailed: '移入回收站没成功', trashRestoreFailed: '还原没成功', trashBusy: '这条会话正在跑（或就是当前会话），先停下再移入回收站', trashUnverified: '无法确认这条会话是否在跑（缺少投影），先刷新再试', menuExportCsv: '导出当前视图', menuExportAll: '导出全部（不受筛选）', menuExportWeek: '导出本周完成', menuExportMonth: '导出本月完成', csvState: '状态', csvTitle: '标题', csvWait: '等了', csvTokens: 'token', csvCwd: '目录', csvId: '会话ID', csvDone: '已导出', csvCopied: '宿主禁止下载，CSV 已复制到剪贴板', menuGroupCopy: '复制', menuGroupManage: '管理', menuGroupDanger: '危险操作', menuGroupArchive: '归档 / 清理', menuHideOthersConfirm: '再点一次确认隐藏', copiedOk: '已复制', copyFailed: '复制失败（剪贴板被挡）', hiddenN: '已隐藏', hiddenRestore: '恢复', hiddenRestoreHint: '把右键藏起来的会话都放回来', hiddenRestored: '已全部恢复', otherScope: '其他工作区', offline: '连不上宿主', offlineHint: '轮询连续失败，显示的可能不是最新数据；宿主恢复后会自动接上', otherScopeHint: '当前只看本工作区；点一下看全部', demoTag: '演示', srWaiting: '个会话待处理', srDone: '个已完成', groupWait: '要你管', groupFail: '失败了', groupRun: '正在跑', groupDone: '✦ 已达成', remindDone: '新达成', remindWait: '待处理', remindFail: '失败', remindBadgeDone: '新', remindBadgeNeed: '!', ackAllDone: '一键已完成', ackAllDoneTip: '把整个已达成组标为已读并清空（不动其他组）', ackAllDoneAria: '一键已完成：清空整个已达成组', undoAck: '已清空已达成', groupPinned: '★ 置顶', groupPinnedFold: '收起置顶', groupPinnedUnfold: '展开置顶', menuPin: '置顶这条', menuUnpin: '取消置顶', menuMarkUnread: '标为未读（稍后再看）', menuMarkRead: '标为已读', groupIdle: '更早', groupPeriodic: '周期任务', groupPeriodicFold: '收起周期任务', groupPeriodicUnfold: '展开周期任务', periodDay: '每天', periodWeek: '每周', periodMonth: '每月', periodQuarter: '每季', periodYear: '每年', periodCustom: '自定义', periodNone: '未标注', menuPeriod: '周期标签', menuPeriodClear: '清除周期标签', periodViewOn: '周期优先', periodShort: '周期', periodViewOff: '按状态', periodViewOnHint: '周期任务收进一个可折叠组，置顶组仍然保留', periodViewOffHint: '关闭周期分组，回到按状态分组', periodViewNeedsFull: '展开成全宽后才能按周期分组', periodTagged: '已打周期标签', periodCleared: '已清除周期标签', periodAutoHint: '自动识别', periodEvidence: '依据', periodGroupAll: '按周期分组', staleBadge: '需刷新', staleHint: '服务端已更新，本页还在用旧模块，刷新或重启 DSH 后生效', ctxLabel: '上下文占用', actThinking: '思考中', actActive: '进行中', jumpNextHint: '点击跳到下一条', legendTitle: '在跑指标说明', legendClose: '知道了', legendOpenHint: '点击查看指标说明', menuMore: '更多…', menuLess: '收起更多', runPagerTip: '点击切换在跑会话的指标（不切走当前会话）', runSparkTip: '最近速度', runSparkPeak: '峰值', runSparkAvg: '均值', legendFirstLabel: '平均首字', legendSubDesc: '当前在跑会话的子智能体数，括号内是在跑数', legendSpeedDesc: '解码速度 = 输出 token ÷ 解码耗时（sessionStats 累计均值，不含首字等待与缓存读）', legendFirstAvgDesc: '当前步没有首字时间时，显示本会话历史已完成步骤的平均值（带 ≈）', legendFirstDesc: '当前步从发出请求到第一个 token 的耗时', legendTotalDesc: '本会话累计 token（含缓存读）', aggSpeedLabel: '总速度', runAggregateAria: '在跑指标汇总', runAggPagerTip: '汇总所有显示行 · 点击查看单条在跑会话指标（不切走当前会话）', legendAggSubDesc: '所有显示行里正在跑的子智能体总数', legendAggSpeedDesc: '所有自身在跑会话的解码速度之和（sessionStats 累计均值；只有子会话在跑的行记 0，不含首字等待与缓存读）', legendAggFirstDesc: '自身在跑且有首字数据会话的平均值；当前步优先，缺失时用历史均值（带 ≈）', legendAggTotalDesc: '所有显示会话的累计 token 之和（含缓存读）', actStreaming: '输出中', actStalled: '卡住了', actSlow: '久无响应', actTools: '跑工具', vErrored: '有工具报错', vAborted: '被中止', vInterrupted: '被打断', srFailed: '个失败', loading: '加载中', bootLoading: '正在连接会话语料', fail: '失败', filterAll: '全部', railFilterTip: '点数字切筛选', railExpandTip: '点数字展开面板', railMoreTip: '还有几条没画出来，点开看全部', railMoreAria: '还有几条没显示，点开看全部', markAll: '全', markWait: '管', markRun: '跑', markFail: '败', filterWait: '等我', filterRun: '在跑', filterFail: '失败', filterEmpty: '这个筛选下空空的', searchPlaceholder: '搜标题/目录 · @pin 置顶 · @done 完成', searchEmpty: '没找到，换个词试试？', clearSearch: '清空搜索', clearFilter: '看全部', showMore: '展开', showLess: '收起', allShown: '已全部展开 · 收起', resizeLabel: '调整面板宽度', resizeTip: '左右拖动调宽（双击恢复自动宽度）', widthAuto: '宽度已恢复自动', widthNow: '宽度', scrollHint: '列表可滚动，上下滚轮看全部', hresizeLabel: '调整面板高度', hresizeTip: '上下拖动调高（双击恢复自动高度）', heightAuto: '高度已恢复自动', heightNow: '高度', hitCwd: '目录', hitBranch: '分支', hitId: 'ID', keyHelpTitle: '快捷键', filterGroup: '会话筛选', scopeGroup: '显示范围', titleShort: '看板', keyHelp: '打开/关闭本表', keySearch: '聚焦搜索框', keyCollapse: '收起 / 关浮层', keyMove: '在列表里移动', keyPage: '整屏翻页（PageUp / PageDown）', keyOpen: '打开选中会话', keyMenu: '更多操作（复制 / 置顶 / 隐藏）', keyReset: '把面板位置复位', keyHeadMenu: '导出 / 位置 / 外观都在这里', toTopTip: '回到列表顶部', planTag: '计划', todosTag: '待办', compactQuiet: '当前没有进行中或待处理的对话', readingSyncing: '正在同步阅读状态…', standbyLabel: '空闲', standbyAria: '会话看板待机态 · 当前没有进行中或待处理的对话，点击展开完整看板', menuCornerPos: '停靠位置', menuCornerTl: '左上', menuCornerTr: '右上', menuCornerBl: '左下', menuCornerBr: '右下', compactRecent: '最近 1 小时'}, en: {title: 'Session board', empty: 'Quiet in here — start a session and it will show up', scopeWorkspace: 'This workspace', scopeAll: 'All', scopeWorkspaceTip: 'Only sessions in the current session’s directory (follows the session you open)', scopeAllTip: 'Sessions from every workspace (default)', collapse: 'Collapse', refresh: 'Refresh', csvScopeView: 'view', csvScopeAll: 'all', csvScopeWeek: 'week-done', csvScopeMonth: 'month-done', csvStateWait: 'Waiting', csvStateFail: 'Failed', csvStateRun: 'Running', csvStateDone: 'Done', csvStateIdle: 'Idle', refreshing: 'Refreshing…', refreshed: 'Updated', refreshFailed: 'Refresh failed', expand: 'Expand', drag: 'Drag', running: 'Running', waiting: 'Needs you', approval: 'Approval', approvalPlan: 'Plan review', allowOnce: 'Allow once', allowOnceHint: 'Allow once — this tool call runs, the turn continues', rejectOnceHint: 'Reject — this tool call fails, the turn continues (not aborted)', stopTurn: 'Stop this turn', stopTurnHint: 'Stop — aborts this turn only, the queue stays; cannot be undone', stopConfirm: 'Click again to stop (cannot be undone)', stopping: 'Stopping…', rejectOnce: 'Reject', answerFailed: 'Could not answer', stopFailed: 'Stop did not reach the host', stopTimeout: 'Delivered, but did not stop', question: 'Question', interaction: 'Needs you', confirm: 'Confirm', choice: 'Choose', done: 'Achieved', idle: 'Idle', todayDone: 'Done today', jumpCurrent: 'Find current', atGroupTip: 'Group you are currently scrolled to', undoHide: 'Hidden', undoPin: 'Pinned', undoPinFull: 'Pinned (max 8 — oldest unpinned)', undoAction: 'Undo', undoTip: 'Restore to before the action (4s)', jumpCurrentTip: 'Scroll to the current session and flash it', jumpMissing: 'Current session is filtered out; switch back to All first', todayDoneTip: 'Show only what was finished today (click again for all)', weekDone: 'Done this week', weekDoneTip: 'Show only what was finished since Monday (click again for all)', filterWeek: 'Done this week', monthDone: 'Done this month', monthDoneTip: 'Show only what was finished this month (click again for all)', filterMonth: 'Done this month', periodTip: 'Switch period: today → week → month', filterToday: 'Done today', now: 'just now', timeTip: 'Last updated', minutes: 'm ago', hours: 'h ago', days: 'd ago', newSession: 'New session', init: 'Session services unavailable', tokens: 'tok', speedApprox: '~', speedUnit: 'tok/s', speedTip: 'Throughput', speedLevel: 'level', subShort: 'sub', speedShort: 'speed', firstShort: 'first', totalShort: 'total', currentRun: 'Running now', runMetricsAria: 'Running session metrics', runSubsOnlyAria: 'This session is not running itself; subagents running', subagentTip: 'Subagents', firstTokenTip: 'Time to first token', firstTokenAvgTip: 'Average first-token time (history mean)', totalTokensTip: 'Total tokens', noFirstToken: 'No first token yet', runWaiting: 'Waiting for first token…', hint: 'Drag · / search · Esc collapse · right-click header: export / theme · right-click a row: period tag', previewTitle: 'Needs you', previewRunning: 'Running', previewDone: 'Done', previewEmpty: 'Nothing needs you right now', previewMore: 'more', previewNeedHidden: 'need you, not listed', more: 'more', cannotSwitch: 'This session cannot be opened', menuLeft: 'Dock left', menuRight: 'Dock right', menuDockToggle: 'Switch side', menuDockToLeft: 'Move to left', menuDockToRight: 'Move to right', menuCenter: 'Center vertically', menuReset: 'Reset position', menuDensity: 'Compact density', menuSkin: 'Theme', menuIconStyle: 'Icon style', iconEnamel: 'Enamel', iconGlass: 'Glass', iconClay: 'Jelly', iconNeon: 'Neon', iconHalo: 'Halo', menuIconRotate: 'Auto rotate', iconRotateOn: 'on', iconRotateOff: 'off', iconRotateAuto: 'Auto', iconRotateNow: 'Now', iconRotateNext: 'Next', menuLabel: 'Actions', skinNone: 'Original', skinDeepseek: 'Deep sea', skinBiotech: 'Mint', skinJade: 'Deep green', skinCyber: 'Cyber', skinSafety: 'Safety', skinPatina: 'Patina', skinNight: 'Night', skinIndigo: 'Indigo', menuFx: 'Effects', fxFull: 'full', fxLite: 'lite', fxOff: 'off', fxSlowHint: 'This machine is slow — switch Effects to lite in the right-click menu', menuWidthFull: 'Wide (344)', menuWidthCompact: 'Narrow', menuDemoWait: 'Demo waiting state', menuDemoDone: 'Demo achieve effect', menuDemoFail: 'Demo failure state', menuOpen: 'Open session', menuRename: 'Rename', renameFailed: 'Rename failed', renameUnsupported: 'Rename is not available here', menuCopyTitle: 'Copy title', menuCopyPath: 'Copy folder path', menuCopyId: 'Copy session ID', menuCopyDetail: 'Copy full details (tokens/model/plan)', menuCopyEvents: 'Copy recent events', menuHide: 'Hide this one', menuHideOthers: 'Hide others', menuArchive: 'Archive this one', menuUnarchive: 'Unarchive', archiveN: 'Archived', archiveRestore: 'Unarchive', archiveRestored: 'Unarchived', archiveRestoreHint: 'Open the archived list and unarchive one by one or all (files were never deleted)', archivePanelTitle: 'Archived sessions', archiveLoading: 'Loading archived sessions…', archiveEmpty: 'Could not load the archived list; try again', archiveRestoreAll: 'Unarchive all', archiveBusy: 'This session is still running; stop it before archiving', archiveFailed: 'Archive failed', archiveUnavailable: 'This host does not support archiving', menuTrash: 'Move to trash', menuTrashConfirm: 'Click again to move to trash', trashN: 'Trash', trashRestore: 'Restore all', trashRestoreOne: 'Restore', trashRestoreHint: 'Open the trash list to restore one or all (files were never deleted)', trashPanelTitle: 'Trash', trashRestoreAllConfirm: 'Click again to restore all', trashRestored: 'Restored', trashed: 'Moved to trash', trashFailed: 'Move to trash failed', trashRestoreFailed: 'Restore failed', trashBusy: 'This session is running (or is the current one); stop it before moving to trash', trashUnverified: 'Cannot verify whether this session is running (projection missing); refresh and retry', menuExportCsv: 'Export current view', menuExportAll: 'Export all (ignore filter)', menuExportWeek: 'Export this week', menuExportMonth: 'Export this month', csvState: 'State', csvTitle: 'Title', csvWait: 'Waiting', csvTokens: 'Tokens', csvCwd: 'Directory', csvId: 'Session ID', csvDone: 'Exported', csvCopied: 'Download blocked, CSV copied to clipboard', menuGroupCopy: 'Copy', menuGroupManage: 'Manage', menuGroupDanger: 'Dangerous', menuGroupArchive: 'Archive / cleanup', menuHideOthersConfirm: 'Click again to confirm', copiedOk: 'Copied', copyFailed: 'Copy failed (clipboard blocked)', hiddenN: 'Hidden', hiddenRestore: 'Restore', hiddenRestoreHint: 'Bring back every session you hid', hiddenRestored: 'All restored', otherScope: 'other workspace', offline: 'Host unreachable', offlineHint: 'Polling keeps failing; what you see may be stale. It reconnects automatically.', otherScopeHint: 'Showing this workspace only; click to see all', demoTag: 'DEMO', srWaiting: ' sessions waiting', srDone: ' done', groupWait: 'Needs you', groupFail: 'Failed', groupRun: 'Running', groupDone: '✦ Achieved', remindDone: 'Newly done', remindWait: 'Needs you', remindFail: 'Failed', remindBadgeDone: 'New', remindBadgeNeed: '!', ackAllDone: 'Clear achieved', ackAllDoneTip: 'Mark the whole Achieved group as read and clear it', ackAllDoneAria: 'Clear the whole Achieved group', undoAck: 'Cleared achieved', groupPinned: '★ Pinned', groupPinnedFold: 'Collapse pinned', groupPinnedUnfold: 'Expand pinned', menuPin: 'Pin this session', menuUnpin: 'Unpin', menuMarkUnread: 'Mark unread (review later)', menuMarkRead: 'Mark read', groupIdle: 'Earlier', groupPeriodic: 'Cycle tasks', groupPeriodicFold: 'Collapse cycle tasks', groupPeriodicUnfold: 'Expand cycle tasks', periodDay: 'Daily', periodWeek: 'Weekly', periodMonth: 'Monthly', periodQuarter: 'Quarterly', periodYear: 'Yearly', periodCustom: 'Custom', periodNone: 'No cycle', menuPeriod: 'Cycle tag', menuPeriodClear: 'Clear cycle tag', periodViewOn: 'Cycles first', periodShort: 'Cycle', periodViewOff: 'By state', periodViewOnHint: 'Keep cycles in one collapsible group; pinned stays on top', periodViewOffHint: 'Back to grouping by state', periodViewNeedsFull: 'Expand to full width to group by cycle', periodTagged: 'Cycle tag set', periodCleared: 'Cycle tag cleared', periodAutoHint: 'auto-detected', periodEvidence: 'evidence', periodGroupAll: 'Group by cycle', staleBadge: 'Reload', staleHint: 'Server updated; this page still runs the old module. Refresh or restart DSH.', ctxLabel: 'Context used', actThinking: 'Thinking', actActive: 'In progress', jumpNextHint: 'Click to jump to next', legendTitle: 'Running metrics explained', legendClose: 'Got it', legendOpenHint: 'Click for metric explanations', menuMore: 'More…', menuLess: 'Show less', runPagerTip: 'Click to switch the running session shown in the metrics (does not change your current session)', runSparkTip: 'Recent speed', runSparkPeak: 'Peak', runSparkAvg: 'Avg', legendFirstLabel: 'Avg first token', legendSubDesc: 'Subagents of the running session; parentheses = how many are running', legendSpeedDesc: 'Decode speed = output tokens / decode time (cumulative sessionStats mean; excludes first-token wait and cache reads)', legendFirstAvgDesc: 'When the current step has no first-token time, shows the session average over completed steps (marked ~)', legendFirstDesc: 'Time from request to first token for the current step', legendTotalDesc: 'Cumulative tokens of this session (includes cache reads)', aggSpeedLabel: 'Total speed', runAggregateAria: 'Running metrics aggregate', runAggPagerTip: 'Totals for visible rows · click for one running session (does not change your current session)', legendAggSubDesc: 'Running subagents summed across all visible rows', legendAggSpeedDesc: 'Decode speed summed across sessions running on their own (sessionStats cumulative mean; rows with only subagents running count 0; excludes first-token wait and cache reads)', legendAggFirstDesc: 'Average over sessions running on their own with first-token data; current step first, else session history (marked ~)', legendAggTotalDesc: 'Cumulative tokens summed across all visible sessions (includes cache reads)', actStreaming: 'Writing', actStalled: 'Stalled', actSlow: 'No response', actTools: 'Tools', vErrored: 'Tool errors', vAborted: 'Aborted', vInterrupted: 'Interrupted', srFailed: ' failed', loading: 'loading', bootLoading: 'Connecting to session data', fail: 'Failed', filterAll: 'All', railFilterTip: 'Click the number to switch filter', railExpandTip: 'Click the number to expand', railMoreTip: 'More sessions not drawn — open the panel', railMoreAria: 'more sessions not shown, open the panel', markAll: 'A', markWait: 'W', markRun: 'R', markFail: 'F', filterWait: 'Needs you', filterRun: 'Running', filterFail: 'Failed', filterEmpty: 'Nothing in this filter', searchPlaceholder: 'Title/path · @pin pinned · @done done', searchEmpty: 'No match — try another word?', clearSearch: 'Clear search', clearFilter: 'Show all', showMore: 'Show', showLess: 'Less', allShown: 'All shown · less', resizeLabel: 'Resize panel width', resizeTip: 'Drag left/right to resize (double-click to reset width)', widthAuto: 'Width reset to auto', widthNow: 'Width', scrollHint: 'Scroll the list to see everything', hresizeLabel: 'Resize panel height', hresizeTip: 'Drag up/down to resize height (double-click to reset height)', heightAuto: 'Height reset to auto', heightNow: 'Height', hitCwd: 'dir', hitBranch: 'branch', hitId: 'ID', keyHelpTitle: 'Shortcuts', filterGroup: 'Session filters', scopeGroup: 'Scope', titleShort: 'Board', keyHelp: 'Toggle this list', keySearch: 'Focus search', keyCollapse: 'Collapse / close', keyMove: 'Move in list', keyPage: 'Page up / down', keyOpen: 'Open selected session', keyMenu: 'More actions', keyReset: 'Reset panel position', keyHeadMenu: 'Export / position / look all live here', toTopTip: 'Scroll back to top', planTag: 'Plan', todosTag: 'Todo', compactQuiet: 'No running or pending conversations', readingSyncing: 'Syncing reading status…', standbyLabel: 'Idle', standbyAria: 'Session board standby · No running or pending conversations, click to expand', menuCornerPos: 'Position', menuCornerTl: 'Top left', menuCornerTr: 'Top right', menuCornerBl: 'Bottom left', menuCornerBr: 'Bottom right', compactRecent: 'Last hour'}, }
    const CSS = `.${PREFIX}-node{--pw-tint:rgba(20,118,255,.14); --pw-tint-soft:rgba(20,118,255,.07); --pw-tint-line:rgba(20,118,255,.28); --pw-tint:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 14%,transparent); --pw-tint-soft:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 7%,transparent); --pw-tint-line:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 28%,transparent); --pw-scroll-thumb:rgba(138,143,152,.42); --pw-scroll-thumb-hover:rgba(138,143,152,.68); --pw-scroll-thumb:color-mix(in srgb,var(--dsw-alias-label-secondary,#8a8f98) 42%,transparent); --pw-scroll-thumb-hover:color-mix(in srgb,var(--dsw-alias-label-secondary,#8a8f98) 68%,transparent); --bio-celebrate:255,211,122; --bio-amber:#C9A87C; --bio-rose:#C98A8F; --bio-cyan:#8FB9C9; --bio-mint:#7FD9B4; --bio-ink-2:#9AA9A4; --bio-ink-3:#87948D;}
@supports not (color: color-mix(in srgb, red, blue)) {.${PREFIX}-node{--pw-tint:rgba(20,118,255,.14); --pw-tint-soft:rgba(20,118,255,.07); --pw-tint-line:rgba(20,118,255,.28); --pw-scroll-thumb:rgba(138,143,152,.42); --pw-scroll-thumb-hover:rgba(138,143,152,.68);}}
.${PREFIX}-node{--pw-dur-1:120ms;--pw-dur-enter:230ms;--pw-dur-leave:130ms;--pw-dur-2:180ms;--pw-dur-3:260ms;--pw-dur-4:320ms; --pw-ease-std:cubic-bezier(.2,0,0,1); --pw-ease-out:cubic-bezier(.2,.8,.2,1); --pw-ease-settle:cubic-bezier(.18,.86,.26,1); --pw-ease-press:cubic-bezier(.2,.8,.2,1); --pw-ease-return:cubic-bezier(.2,.9,.34,1.16); --pw-dur-press:45ms; --pw-focus-offset:3px; --pw-focus-offset-tight:2px; --pw-caret-box:13px; position:fixed;left:0;top:0;z-index:40;box-sizing:border-box;font:inherit; will-change:transform;transition:transform var(--pw-dur-4) var(--pw-ease-settle);}
.${PREFIX}-node :where(button, [role="button"], label[for]):not(:disabled, [aria-disabled="true"]) {transition: opacity var(--pw-dur-press) var(--pw-ease-press), background var(--pw-dur-2) var(--pw-ease-out), color var(--pw-dur-2) var(--pw-ease-out);}
@media (hover: hover) and (pointer: fine) {.${PREFIX}-node :where(button, [role="button"], label[for]):not(:disabled, [aria-disabled="true"]):hover {opacity: .91;}}
.${PREFIX}-node :where(button, [role="button"], label[for]):not(:disabled, [aria-disabled="true"]):active {opacity: .78;}
@media (prefers-reduced-motion: reduce) {.${PREFIX}-node {--pw-dur-press: 0s;}}
.${PREFIX}-node :where(button, [role="button"], [tabindex="0"], a[href]):focus-visible {outline: 2px solid var(--bio-mint, #7FD9B4); outline-offset: var(--pw-focus-offset); border-radius: inherit;}
.${PREFIX}-node[data-dragging]{transition:none;z-index:60}
/* R301（drag-smooth C7）：拖动/调宽期间暂停本面板节点内（含伪元素）的所有动画——runwake、状态图标循环、halo 五态呼吸等；松手摘掉 data-dragging 后照常跑，不改 fx=off/lite/full 语义。 */
.${PREFIX}-node[data-dragging], .${PREFIX}-node[data-dragging] *, .${PREFIX}-node[data-dragging] *::before, .${PREFIX}-node[data-dragging] *::after{animation-play-state:paused!important}
.${PREFIX}-node[data-active="0"]{pointer-events:none}
.${PREFIX}-shell{transition:opacity var(--pw-dur-enter) var(--pw-ease-out),transform var(--pw-dur-enter) var(--pw-ease-out);transform-origin:center center}
.${PREFIX}-node[data-active="0"] .${PREFIX}-shell{opacity:0;transform:scale(.965) translateY(-3px);pointer-events:none;transition:opacity var(--pw-dur-leave) cubic-bezier(.4,0,1,1),transform var(--pw-dur-leave) cubic-bezier(.4,0,1,1)}
.${PREFIX}-node[data-active="0"] .${PREFIX}-card, .${PREFIX}-node[data-active="0"] .${PREFIX}-card *, .${PREFIX}-node[data-active="0"] .${PREFIX}-card::before, .${PREFIX}-node[data-active="0"] .${PREFIX}-card::after, .${PREFIX}-node[data-active="0"] .${PREFIX}-card *::before, .${PREFIX}-node[data-active="0"] .${PREFIX}-card *::after{animation-play-state:paused!important}
.${PREFIX}-rename{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:20; display:flex;align-items:center;padding:8px;border-radius:10px; max-width:calc(100% - 20px); background:var(--dsw-alias-card-fill,#fff); border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12)); box-shadow:0 8px 28px rgb(0 0 0 / .28);}
.${PREFIX}-rename input{width:220px;max-width:100%;padding:6px 9px;border-radius:6px;font:inherit;font-size:12.5px; color:var(--dsw-alias-label-primary,#222); background:var(--dsw-alias-interactive-bg,rgba(0,0,0,.04)); border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));outline:none;}
.${PREFIX}-rename input:focus{border-color:var(--dsw-alias-brand-primary,#1476ff)}
[data-skin]:not([data-skin="none"]) .${PREFIX}-rename{background:var(--bio-surface,rgba(18,26,22,.96));border-color:rgba(127,217,180,.4);}
[data-skin]:not([data-skin="none"]) .${PREFIX}-rename input{color:var(--bio-ink,inherit);background:var(--bio-well,rgba(0,0,0,.3)); border-color:rgba(127,217,180,.3);}
[data-skin]:not([data-skin="none"]) .${PREFIX}-rename input:focus{border-color:rgba(127,217,180,.7)}
.${PREFIX}-resizer{position:absolute;top:0;bottom:0;right:0;width:12px; cursor:ew-resize;z-index:6;background:transparent;touch-action:none;}
.${PREFIX}-resizer::before{content:'';position:absolute;top:50%;right:2px;width:4px;height:30px;transform:translateY(-50%); border-radius:2px;background:var(--pw-scroll-thumb,rgba(140,150,160,.55));opacity:0; transition:opacity var(--pw-dur-1) linear;}
.${PREFIX}-card:hover .${PREFIX}-resizer::before,.${PREFIX}-resizer:hover::before,.${PREFIX}-resizer:focus-visible::before{opacity:.62}
.${PREFIX}-resizer:focus-visible,.${PREFIX}-hresizer:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight);border-radius:4px}
.${PREFIX}-card[data-dock="right"] .${PREFIX}-resizer{right:auto;left:0;cursor:ew-resize}
.${PREFIX}-card[data-dock="right"] .${PREFIX}-resizer::before{right:auto;left:2px}
.${PREFIX}-resizer:hover{background:linear-gradient(90deg,transparent,rgba(127,217,180,.18))}
.${PREFIX}-card[data-dock="right"] .${PREFIX}-resizer:hover{background:linear-gradient(270deg,transparent,rgba(127,217,180,.18))}
.${PREFIX}-node[data-dragging="1"],.${PREFIX}-node[data-dragging="1"] .${PREFIX}-head,.${PREFIX}-head:active{cursor:grabbing}
.${PREFIX}-hresizer{position:absolute;left:12px;right:12px;bottom:0;height:5px;cursor:ns-resize;z-index:8;background:transparent;touch-action:none}
.${PREFIX}-hresizer::before{content:'';position:absolute;left:50%;bottom:1px;width:36px;height:3px;transform:translateX(-50%);border-radius:2px;background:var(--pw-scroll-thumb,rgba(140,150,160,.55));opacity:0;transition:opacity var(--pw-dur-1) linear}
.${PREFIX}-card:hover .${PREFIX}-hresizer::before,.${PREFIX}-hresizer:hover::before,.${PREFIX}-hresizer:focus-visible::before{opacity:.62}
.${PREFIX}-hresizer:hover{background:linear-gradient(0deg,rgba(127,217,180,.16),transparent)}
.${PREFIX}-rail,.${PREFIX}-card{pointer-events:auto;box-sizing:border-box;font:inherit;background:var(--dsw-alias-card-fill,#fff);border:1px solid var(--dsw-alias-border-l2,var(--pw-tint-line));box-shadow:inset 0 0 0 1px var(--pw-tint-soft),0 6px 20px rgb(0 0 0 / .4)}
.${PREFIX}-rail{display:flex;flex-direction:column;align-items:center;gap:6px;width:${RAIL_W}px;padding:9px 0;border-radius:12px;user-select:none;cursor:grab;touch-action:none;position:relative}
.${PREFIX}-rail:hover{box-shadow:inset 0 0 0 1px var(--pw-tint-line),0 8px 26px rgb(0 0 0 / .48)}
.${PREFIX}-row[data-compact="1"]{padding-top:1px;padding-bottom:1px;min-height:0}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-narrow="1"]:not([data-compact="1"]){padding-top:5px;padding-bottom:5px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-emptyact{color:var(--bio-mint); background:rgba(143,227,192,.12);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-emptyact:hover{background:rgba(143,227,192,.2);}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-narrow="1"]:not([data-compact="1"]) + .${PREFIX}-row[data-narrow="1"][data-compact="1"]{margin-top:5px; border-top:1px solid rgba(150,210,185,.14);}
[data-skin]:not([data-skin="none"]):not([data-skin="cyber"]) .${PREFIX}-row[data-compact="1"] .${PREFIX}-dot{width:2px;height:12px;border-radius:1px;transform:none;flex:0 0 auto;}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-narrow="1"][data-compact="1"]{padding-top:1px;padding-bottom:1px;min-height:0}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-sub{display:none}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-ttl{font-size:11.5px;line-height:1.25;opacity:.92}
.${PREFIX}-row[data-compact="1"]:hover .${PREFIX}-ttl{opacity:1}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-dot{transform:scale(.78)}
.${PREFIX}-row[data-compact="1"]{content-visibility:auto;contain-intrinsic-size:auto 15.6px}
.${PREFIX}-row[data-compact="1"][data-kids="1"]{contain-intrinsic-size:auto 18px}
.${PREFIX}-railstat{display:flex;flex-direction:column;align-items:center;gap:2px;line-height:1;position:relative}
.${PREFIX}-railstat-main{all:unset;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:24px;min-height:24px;justify-content:center;cursor:pointer;border-radius:6px}
.${PREFIX}-railstat-main:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset)}
.${PREFIX}-railstat b{font-size:17px;font-weight:700;line-height:1;color:var(--dsw-alias-label-primary,#222);font-variant-numeric:tabular-nums}
.${PREFIX}-railstat u{display:flex;gap:2px;height:3px}
.${PREFIX}-railstat u i{display:block;width:14px;height:3px;border-radius:2px}
.${PREFIX}-railstat[data-idle="1"] b{color:var(--dsw-alias-label-secondary,#8a8f98);font-weight:600}
.${PREFIX}-railstat[data-tone="fail"] b{color:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-railstat[data-tone="wait"] b{color:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-railstat[data-ping="1"] u{animation:${PREFIX}-ping var(--pw-dur-4) var(--pw-ease-out) 1}
.${PREFIX}-rail[data-busy="1"] .${PREFIX}-railstat b{animation:${PREFIX}-breathe 2s ease-in-out infinite}
.${PREFIX}-railnum{display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98);font-variant-numeric:tabular-nums}
.${PREFIX}-railnum i{display:block;width:6px;height:6px;border-radius:0;background:var(--dsw-alias-state-success-primary,#12a150)}
.${PREFIX}-raildots{display:flex;flex-direction:column;align-items:center;gap:8px;margin-top:2px}
.${PREFIX}-raildot{position:relative;width:16px;height:16px;padding:0;border:0;border-radius:4px; cursor:pointer;background:var(--pw-tint-soft,rgba(20,118,255,.07));opacity:.92; transition:transform var(--pw-dur-2) var(--pw-ease-out);}
.${PREFIX}-raildot::before{content:'';position:absolute;inset:-4px;border-radius:8px}
.${PREFIX}-raildot .${PREFIX}-pico-rail{width:16px;height:16px;margin:0;border-radius:4px;opacity:1}
.${PREFIX}-raildot .${PREFIX}-pmono-rail{display:flex;align-items:center;justify-content:center;width:16px;height:16px;margin:0; border-radius:4px;font-size:9px;line-height:1;background:transparent;}
.${PREFIX}-railgen{position:absolute;left:5px;top:5px;width:6px;height:6px;border-radius:2px; background:var(--dsw-alias-label-secondary,#8a8f98);opacity:.45;}
.${PREFIX}-railmore{display:flex;align-items:center;justify-content:center; border:1px dashed var(--dsw-alias-label-secondary,#8a8f98);border-radius:4px; background:transparent;color:var(--dsw-alias-label-secondary,#8a8f98); font-family:inherit;font-size:9px;font-weight:800;line-height:1; letter-spacing:-.1px;opacity:.8;}
.${PREFIX}-railmore:hover{opacity:1;border-color:var(--bio-mint,#7FD9B4);color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-railmore[data-long="1"]{font-size:7px;letter-spacing:-.2px}
.${PREFIX}-railbadge{position:absolute;right:0;bottom:0;width:7px;height:7px;border-radius:50%; box-shadow:0 0 0 1px rgba(0,0,0,.35);pointer-events:none;}
.${PREFIX}-raildot[data-dot="today"] .${PREFIX}-railbadge, .${PREFIX}-raildot[data-dot="other"] .${PREFIX}-railbadge{display:none}
.${PREFIX}-raildot[data-dot="other"]{opacity:.66}
.${PREFIX}-raildot[data-current="1"]{outline:2px solid var(--bio-mint,#7FD9B4); outline-offset:1px; opacity:1;}
.${PREFIX}-raildot:not([data-current]):focus-visible{outline:2px solid var(--bio-mint,#7FD9B4); outline-offset:var(--pw-focus-offset-tight);}
.${PREFIX}-raildot:hover{transform:scale(1.25);opacity:1}
.${PREFIX}-ans{display:inline-flex;align-items:center;gap:3px;flex:none;margin-left:4px}
.${PREFIX}-ans button{width:18px;height:18px;padding:0;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12)); border-radius:5px;background:transparent;cursor:pointer;line-height:1; font-size:11px;color:var(--dsw-alias-label-secondary,#8a8f98); transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out);}
.${PREFIX}-ans .${PREFIX}-ansy:hover{background:rgba(127,217,180,.18);color:var(--bio-mint,#7FD9B4);border-color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-ans .${PREFIX}-ansn:hover{background:rgba(201,138,143,.18);color:var(--bio-rose,#C98A8F);border-color:var(--bio-rose,#C98A8F)}
.${PREFIX}-ans button:focus-visible{outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-stop{display:inline-flex;align-items:center;flex:none;margin-left:4px}
.${PREFIX}-stopb{width:18px;height:18px;padding:0;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12)); border-radius:5px;background:transparent;cursor:pointer;line-height:1; font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98); transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out);}
.${PREFIX}-stop .${PREFIX}-stopb:hover{background:rgba(201,138,143,.18);color:var(--bio-rose,#C98A8F);border-color:var(--bio-rose,#C98A8F)}
.${PREFIX}-stoperr{font-size:10px;line-height:1;color:var(--dsw-alias-state-error-primary,#e5484d); margin-right:3px;cursor:help;}
.${PREFIX}-stopb[data-armed="1"]{background:rgba(201,138,143,.24);color:var(--bio-rose,#C98A8F);border-color:var(--bio-rose,#C98A8F)}
.${PREFIX}-stopb[data-busy="1"]{opacity:.6;cursor:progress}
.${PREFIX}-stopb:focus-visible{outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-ans button,.${PREFIX}-stopb,.${PREFIX}-kidbtn{position:relative}
.${PREFIX}-ans button::before,.${PREFIX}-stopb::before,.${PREFIX}-kidbtn::before{content:'';position:absolute;inset:-4px -3px;border-radius:8px;}
.${PREFIX}-ans .${PREFIX}-ansy::before{inset:-4px 0 -4px -6px}
.${PREFIX}-ans .${PREFIX}-ansn::before{inset:-4px -6px -4px 0}
.${PREFIX}-kidbtn{min-width:16px;height:18px;padding:0 1px;margin-right:2px; border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12)); border-radius:5px;background:transparent;cursor:pointer;line-height:1; font-size:9px;color:var(--dsw-alias-label-secondary,#8a8f98); font-variant-numeric:tabular-nums; transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out); display:inline-flex;align-items:center;gap:1px;}
.${PREFIX}-ans button,.${PREFIX}-stopb,.${PREFIX}-kidbtn{position:relative}
.${PREFIX}-ans button::before,.${PREFIX}-stopb::before,.${PREFIX}-kidbtn::before{content:"";position:absolute;inset:-5px;border-radius:inherit;}
.${PREFIX}-kidbtn .${PREFIX}-kidmore-ico{display:inline-flex;align-items:center;justify-content:center; width:var(--pw-caret-box);height:var(--pw-caret-box);flex:0 0 var(--pw-caret-box); transition:transform var(--pw-dur-2) var(--pw-ease-out);}
.${PREFIX}-kidbtn .${PREFIX}-kidmore-ico .${PREFIX}-ico{width:var(--pw-caret-box);height:var(--pw-caret-box);display:block;}
.${PREFIX}-kidbtn .${PREFIX}-kidmore-ico.is-open{transform:rotate(180deg)}
.${PREFIX}-kidbtn:hover, .${PREFIX}-kidbtn[data-open="1"]{background:rgba(127,217,180,.16);color:var(--bio-mint,#7FD9B4);border-color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-kidbtn:focus-visible{outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-kid{display:flex;align-items:center;gap:6px; min-height:26px;padding:2px 8px 2px 26px;cursor:pointer; opacity:.92;}
.${PREFIX}-kid:hover{background:rgba(127,217,180,.08)}
.${PREFIX}-kiddot{width:5px;height:5px;border-radius:50%;flex:0 0 auto; background:var(--dsw-alias-label-secondary,#8a8f98);}
.${PREFIX}-kid[data-phase="run"] .${PREFIX}-kiddot{background:var(--dsw-alias-state-success-primary,#3fb950)}
.${PREFIX}-kid[data-phase="wait"] .${PREFIX}-kiddot{background:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-kid[data-phase="fail"] .${PREFIX}-kiddot{background:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-kidttl{font-size:11px;color:var(--dsw-alias-label-primary,#222); display:flex;align-items:baseline; white-space:nowrap;overflow:hidden; flex:0 1 auto;min-width:0;max-width:58%;}
.${PREFIX}-kidhead{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${PREFIX}-kidtail{flex:0 0 auto;white-space:nowrap;}
.${PREFIX}-kidmore{display:flex;align-items:center;min-height:22px;padding:1px 8px 1px 26px; cursor:pointer;font-size:10px; color:var(--dsw-alias-label-secondary,#8a8f98);}
.${PREFIX}-kidmore:hover{color:var(--bio-mint,#7FD9B4)}
.${PREFIX}-kidsub{font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98); white-space:nowrap;overflow:hidden;text-overflow:ellipsis; flex:1 1 auto;min-width:0;max-width:38%;}
.${PREFIX}-raildot[data-dot="wait"] .${PREFIX}-railbadge{background:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-raildot[data-dot="fail"] .${PREFIX}-railbadge{background:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-raildot[data-dot="unread"] .${PREFIX}-railbadge{background:linear-gradient(150deg,#FFE9A8,#E8B93B);animation:${PREFIX}-raildot-pulse 2.4s ease-in-out infinite}
@keyframes ${PREFIX}-raildot-pulse{0%,100%{transform:scale(1);opacity:1} 50%{transform:scale(1.3);opacity:.82}}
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
.${PREFIX}-preview .${PREFIX}-pv-needmore{padding:3px 6px 2px;font-size:10px;font-weight:600;color:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-ecg, .${PREFIX}-card[data-mode="compact"] .${PREFIX}-grip{display:none}
.${PREFIX}-card[data-tight="1"] .${PREFIX}-ecg{display:none}
.${PREFIX}-card[data-tight="1"] .${PREFIX}-whale{display:none}
.${PREFIX}-card[data-tight="1"] .${PREFIX}-h::before{display:none}
.${PREFIX}-card[data-narrow="1"] .${PREFIX}-seg, .${PREFIX}-card[data-narrow="1"] .${PREFIX}-grip{display:none}
.${PREFIX}-card[data-narrow="1"] .${PREFIX}-htxt{flex:1 1 auto;min-width:0}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-h::before, .${PREFIX}-card[data-mode="compact"] .${PREFIX}-whale{display:none}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-seg{padding:1px 2px}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-seg button{padding:2px 3px;font-size:9px}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-w, .${PREFIX}-card[data-mode="compact"] .${PREFIX}-rf, .${PREFIX}-card[data-mode="compact"] .${PREFIX}-dock, .${PREFIX}-card[data-mode="compact"] .${PREFIX}-pv, .${PREFIX}-card[data-mode="compact"] .${PREFIX}-x{width:24px;height:24px;margin:-1.5px}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-htxt{flex:1 1 auto;min-width:0;font-size:12px}
.${PREFIX}-card{position:relative;max-height:calc(100vh - 20px);display:flex;flex-direction:column;border-radius:8px;overflow:hidden;box-shadow:inset 0 0 0 1px var(--pw-tint-soft),0 14px 36px rgb(0 0 0 / .42)}
/* 行底 2px 进度条（每条会话行各一条）：absolute 贴行内容区下缘，不画轨道（未完成部分全透明），不改行高、不动左侧状态方块 */
.${PREFIX}-rowtl{position:absolute;left:39px;right:9px;bottom:0;height:2px;display:flex;pointer-events:none;overflow:hidden;border-radius:0 0 var(--bio-r-sm,6px) var(--bio-r-sm,6px);z-index:1}
.${PREFIX}-rowtl>i{flex:none;height:100%}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-rowtl{left:30px;right:9px}
.${PREFIX}-standby{all:unset;box-sizing:border-box;display:flex;flex-direction:row;align-items:center;justify-content:center;gap:8px;width:${STANDBY_W}px;height:${STANDBY_H}px;padding:0 16px;border-radius:999px;pointer-events:auto;cursor:pointer;font:inherit;font-size:11px;font-weight:500;line-height:1;letter-spacing:.04em;white-space:nowrap;color:var(--dsw-alias-label-primary,#222);background:rgba(128,128,128,.14);background:color-mix(in srgb,var(--dsw-alias-card-fill,#fff) 76%,transparent);border:1px solid var(--pw-tint-line);box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 2px 0 rgba(0,0,0,.16);user-select:none}
.${PREFIX}-standby-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary,#1476ff);opacity:.72;box-shadow:0 0 0 3px var(--pw-tint-soft)}
.${PREFIX}-standby:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 46%,transparent);box-shadow:inset 0 1px 0 rgba(255,255,255,.13),0 3px 0 rgba(0,0,0,.2)}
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
.${PREFIX}-railexpand{all:unset;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;width:34px;min-height:24px;padding:2px 0;border-radius:5px;cursor:pointer;color:var(--dsw-alias-label-secondary,#8a8f98);font-size:8px;line-height:1;position:absolute;left:50%;top:100%;margin-top:2px;transform:translateX(-50%);z-index:2}
.${PREFIX}-railexpand:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-railexpand:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-railexpandtxt{font-size:8px;letter-spacing:0}
.${PREFIX}-head{flex:none;display:flex;align-items:center;gap:3px;padding:10px 8px 9px 7px;border-bottom:1px solid var(--dsw-alias-border-l2,var(--pw-tint-line));cursor:grab;touch-action:none;user-select:none;background:linear-gradient(180deg,var(--pw-tint-soft),transparent)}
.${PREFIX}-h{cursor:pointer;border-radius:4px}
.${PREFIX}-h:hover{background:color-mix(in srgb,var(--pw-pc,#64748b) 10%,transparent)}
.${PREFIX}-grip{flex:none;width:10px;display:flex;flex-direction:column;gap:2px;align-items:center;opacity:.7;padding:2px 0}
.${PREFIX}-grip span{display:block;width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-brand-primary,#1476ff)}
.${PREFIX}-head:hover .${PREFIX}-grip{opacity:1}
.${PREFIX}-h::before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:6px;vertical-align:1px;background:var(--dsw-alias-brand-primary,#1476ff);box-shadow:0 0 0 3px var(--pw-tint)}
.${PREFIX}-h{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#222);flex:1;min-width:0;display:flex;align-items:center;gap:5px;min-height:24px;padding:2px 0;margin:-2px 0;box-sizing:border-box}
.${PREFIX}-htxt{flex:none;min-width:56px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${PREFIX}-seg{display:flex;flex-direction:row;gap:2px;flex:none;margin-right:2px;background:var(--pw-tint-soft);border:1px solid var(--pw-tint);border-radius:6px;padding:2px}
.${PREFIX}-seg button{all:unset;cursor:pointer;font-size:10px;line-height:1;min-height:18px;padding:3px 5px;border-radius:4px;color:var(--dsw-alias-label-secondary,#8a8f98);transition:background var(--pw-dur-1) linear,color var(--pw-dur-1) linear}
.${PREFIX}-seg button[data-on]{background:var(--dsw-alias-brand-primary,#1476ff);color:var(--dsw-alias-card-fill,#fff);font-weight:600;box-shadow:none}
.${PREFIX}-ico{display:block;flex:none;width:12px;height:12px}
.${PREFIX}-foot .${PREFIX}-ico{width:10px;height:10px}
.${PREFIX}-x{all:unset;cursor:pointer;width:24px;height:24px;flex:none;display:grid;place-items:center;border-radius:6px;color:var(--dsw-alias-label-secondary,#8a8f98);font-size:13px;line-height:1;transition:background var(--pw-dur-1) linear}
.${PREFIX}-x:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.${PREFIX}-w,.${PREFIX}-rf,.${PREFIX}-dock{all:unset;cursor:pointer;width:24px;height:24px;flex:none;display:grid;place-items:center;border-radius:6px;color:var(--dsw-alias-label-secondary,#8a8f98);font-size:12px;line-height:1;transition:background var(--pw-dur-1) linear}
.${PREFIX}-w:hover,.${PREFIX}-rf:hover,.${PREFIX}-dock:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-pv{all:unset;cursor:pointer;width:24px;height:24px;flex:none;display:grid;place-items:center;border-radius:6px;font-size:8.5px;font-weight:700;line-height:1;white-space:nowrap;color:var(--dsw-alias-label-secondary,#8a8f98);border:1px solid transparent;transition:background var(--pw-dur-1) linear,color var(--pw-dur-1) linear}
.${PREFIX}-pv:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-pv:disabled{opacity:.42;cursor:not-allowed;background:none;color:var(--dsw-alias-label-tertiary,#9aa0a8)}
.${PREFIX}-pv[data-on="1"]{color:var(--bio-ink,#0b1512);background:color-mix(in srgb,var(--bio-mint,#8FE3C0) 58%,transparent);border-color:color-mix(in srgb,var(--bio-mint,#8FE3C0) 78%,transparent)}
.${PREFIX}-hint{flex:none;padding:5px 10px 6px;font-size:10px;line-height:14px;color:var(--dsw-alias-label-secondary,#8a8f98);border-bottom:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));animation:${PREFIX}-in var(--pw-dur-3) var(--pw-ease-out)}
.${PREFIX}-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:6px; animation:${PREFIX}-in var(--pw-dur-3) var(--pw-ease-out); overflow-anchor:none; overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:var(--pw-scroll-thumb,rgba(140,150,160,.55)) var(--pw-scroll-track,rgba(140,150,160,.10))}
.${PREFIX}-body[data-scrolling="1"]{will-change:scroll-position}
.${PREFIX}-body::-webkit-scrollbar{width:10px;height:10px}
.${PREFIX}-body::-webkit-scrollbar-track{background:var(--pw-scroll-track,rgba(140,150,160,.10));border-radius:5px}
.${PREFIX}-body::-webkit-scrollbar-thumb{background-color:var(--pw-scroll-thumb,rgba(140,150,160,.55));border-radius:5px;border:2px solid transparent;background-clip:padding-box;min-height:32px}
.${PREFIX}-body::-webkit-scrollbar-thumb:hover{background-color:var(--pw-scroll-thumb-hover,rgba(140,150,160,.78));background-clip:padding-box}
.${PREFIX}-body::-webkit-scrollbar-corner{background:transparent}
.${PREFIX}-row{position:relative;display:flex;align-items:center;gap:8px;padding:8px 8px 9px 16px;margin-bottom:3px;border-radius:6px;cursor:pointer;min-width:0;background:var(--pw-tint-soft);border:1px solid var(--pw-tint);transition:background var(--pw-dur-1) linear,transform var(--pw-dur-2) var(--pw-ease-std)}
.${PREFIX}-node[data-boot="1"] .${PREFIX}-row{animation:${PREFIX}-rowin 210ms var(--pw-ease-out) 1 both;animation-delay:calc(var(--row-i,0) * 26ms)}
.${PREFIX}-node[data-boot="1"] .${PREFIX}-group{animation:${PREFIX}-in 210ms var(--pw-ease-out) 1 both; animation-delay:calc(var(--row-i,0) * 26ms);}
.${PREFIX}-node[data-boot="1"] .${PREFIX}-card, .${PREFIX}-node[data-boot="1"] .${PREFIX}-standby{animation:${PREFIX}-cardin 300ms var(--pw-ease-out) 1 both;}
@keyframes ${PREFIX}-cardin{from{opacity:0;transform:scale(.955)} to{opacity:1;transform:scale(1)}}
@keyframes ${PREFIX}-rowin{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
.${PREFIX}-row{--pw-state:var(--dsw-alias-border-l3,#c8ccd4)}
.${PREFIX}-row[data-phase="run"]{--pw-state:var(--dsw-alias-state-success-primary,#12a150);--pw-run-c:var(--pw-state)}
.${PREFIX}-row[data-phase="wait"]{--pw-state:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-row[data-phase="fail"]{--pw-state:var(--dsw-alias-state-error-primary,#e5484d)}
[data-skin="cyber"]:not([data-skin="biotech"]) .${PREFIX}-row[data-phase="fail"]{background:repeating-linear-gradient(90deg, rgba(255,92,92,.10) 0 2px, transparent 2px 7px), rgba(22,12,14,.55); box-shadow:inset 0 0 0 1px rgba(255,92,92,.40);}
.${PREFIX}-row[data-phase="done"]{--pw-state:var(--dsw-alias-brand-primary,#1476ff)}
.${PREFIX}-sbar{position:absolute;left:2px;top:5px;bottom:5px;width:5px;border-radius:0; background:repeating-linear-gradient(180deg,var(--pw-state) 0 4px,transparent 4px 6px); opacity:.9;overflow:hidden;}
.${PREFIX}-row[data-phase="idle"] .${PREFIX}-sbar{opacity:.28}
.${PREFIX}-sbar::before{content:'';position:absolute;inset:0;background:var(--pw-state);opacity:.22}
.${PREFIX}-sbar::after{content:'';position:absolute;inset:0;background:var(--pw-state);transform:scaleY(0);transform-origin:bottom center}
.${PREFIX}-row[data-phase="wait"] .${PREFIX}-sbar::after{will-change:transform,opacity; animation:${PREFIX}-pixel-fill 1.7s steps(6,end) infinite;}
.${PREFIX}-row[data-phase="wait"] .${PREFIX}-sbar{width:6px;opacity:1}
.${PREFIX}-row[data-phase="fail"] .${PREFIX}-sbar{width:6px;opacity:1;will-change:opacity;animation:${PREFIX}-pixel-blink .9s steps(2,end) infinite}
.${PREFIX}-row[data-phase="done"] .${PREFIX}-sbar{width:5px;opacity:1}
.${PREFIX}-row[data-cur]{border-color:var(--pw-tint-line);background:var(--pw-tint);box-shadow:inset 0 0 0 1px var(--pw-tint)}
.${PREFIX}-row[data-cur] .${PREFIX}-sbar{opacity:1;box-shadow:0 0 0 1px var(--pw-state)}
.${PREFIX}-row[data-fail="1"]{background:rgba(229,72,77,.10)}
.${PREFIX}-row[data-fail="1"]::after{content:'';position:absolute;inset:0;border-radius:9px;border:1px solid var(--dsw-alias-state-error-primary,#e5484d);opacity:0;pointer-events:none;animation:${PREFIX}-failflash var(--pw-dur-4) var(--pw-ease-out) 1}
.${PREFIX}-row[data-done="1"]{background:linear-gradient(90deg,rgba(20,118,255,.10),rgba(20,118,255,0) 72%)}
.${PREFIX}-row[data-fresh="1"]{overflow:hidden;transition:background var(--pw-dur-1) linear;will-change:transform; animation:${PREFIX}-achieve .68s var(--pw-ease-out) 1;}
.${PREFIX}-row[data-fresh="1"]::before{content:'';position:absolute;top:0;bottom:0;left:0;width:58%;pointer-events:none; background:linear-gradient(105deg,transparent 32%,rgba(120,200,255,.5) 50%,transparent 68%); opacity:0;will-change:transform,opacity; animation:${PREFIX}-sweep .8s var(--pw-ease-out) .05s 1 both;}
.${PREFIX}-row[data-fresh="1"]::after{content:'';position:absolute;right:7px;top:0;width:14px;height:14px; background:var(--dsw-alias-brand-primary,#1476ff);pointer-events:none; clip-path:polygon(50% 0,62% 36%,100% 50%,62% 64%,50% 100%,38% 64%,0 50%,38% 36%); opacity:0;will-change:transform,opacity; animation:${PREFIX}-pixel-star 1s steps(5,end) .18s 1 both;}
.${PREFIX}-txt{position:relative}
.${PREFIX}-row[data-fresh="1"] .${PREFIX}-txt::after{content:'';position:absolute;left:-3px;top:7px;width:2px;height:2px; background:var(--dsw-alias-brand-primary,#1476ff);opacity:0;pointer-events:none; will-change:transform,opacity; animation:${PREFIX}-pixel-spark .6s steps(3,end) .08s 1 both;}
/* R272：状态图标的视觉全部交给 .pwp-dot > svg（.pwp-sico，见 CSS 末尾「状态图标」段）；旧的伪元素层/像素星/回字芯已移除 */
.${PREFIX}-sub b[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#b06a00)}
.${PREFIX}-sub b[data-tone="bad"]{color:var(--dsw-alias-state-error-primary,#d33)}
.${PREFIX}-sub b[data-tone="demo"]{color:var(--dsw-alias-label-tertiary,#9aa0a8);font-weight:500}
.${PREFIX}-ctx{flex:none;display:inline-flex;align-items:center;gap:3px;font-size:9px;line-height:1;font-weight:600; padding:2px 4px;border-radius:4px;white-space:nowrap; font-variant-numeric:tabular-nums;}
.${PREFIX}-ctxring{flex:none;width:10px;height:10px;border-radius:50%; background:conic-gradient(currentColor calc(var(--p, 0) * 1%), transparent 0); -webkit-mask:radial-gradient(circle, transparent 3px, #000 3.4px); mask:radial-gradient(circle, transparent 3px, #000 3.4px);}
.${PREFIX}-ctx[data-level="warn"]{color:var(--dsw-alias-state-warn-primary,#b06a00);background:rgba(245,165,36,.16)}
.${PREFIX}-ctx[data-level="danger"]{color:var(--dsw-alias-state-error-primary,#e33);background:rgba(229,72,77,.18)}
.${PREFIX}-search{padding:7px 8px 1px;position:relative}
.${PREFIX}-search input{box-sizing:border-box;width:100%;height:26px;padding:0 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222);font:inherit;font-size:11px;outline:none;transition:border-color var(--pw-dur-1) linear,background var(--pw-dur-1) linear}
.${PREFIX}-search input::placeholder{color:var(--dsw-alias-label-tertiary,#9aa0a8)}
.${PREFIX}-search input:focus{border-color:var(--dsw-alias-brand-primary,#1476ff);background:var(--dsw-alias-card-fill,#fff)}
.${PREFIX}-search input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-search input{padding-right:26px}
.${PREFIX}-searchclear{all:unset;box-sizing:border-box;position:absolute;right:13px;top:11px;width:20px;height:20px;display:flex;align-items:center;justify-content:center;border-radius:5px;cursor:pointer;font-size:13px;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-searchclear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-searchclear:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-filters{display:flex;gap:4px;padding:8px 8px 3px;flex-wrap:wrap}.${PREFIX}-filters button{all:unset;cursor:pointer;font-size:10px;line-height:1;min-height:20px;padding:4px 8px;border-radius:999px;color:var(--dsw-alias-label-secondary,#8a8f98);background:var(--pw-tint-soft);border:1px solid var(--pw-tint);transition:background var(--pw-dur-1) linear,color var(--pw-dur-1) linear}
.${PREFIX}-filters button[data-on]{background:var(--dsw-alias-brand-primary,#1476ff);color:var(--dsw-alias-card-fill,#fff);font-weight:600;border-color:transparent;box-shadow:none}
.${PREFIX}-filters button[data-fail="1"]{color:var(--dsw-alias-state-error-primary,#d33)}
.${PREFIX}-more{all:unset;cursor:pointer;font-size:10px;line-height:1;padding:3px 6px;border-radius:6px;color:var(--dsw-alias-brand-primary,#1476ff);white-space:nowrap}
.${PREFIX}-dim{font-weight:400;opacity:.65}
.${PREFIX}-more:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.${PREFIX}-badge[data-ping="1"]{animation:${PREFIX}-ping var(--pw-dur-3) var(--pw-ease-out) 1}
.${PREFIX}-card[data-density="compact"] .${PREFIX}-row{padding:3px 8px;margin-bottom:2px;min-height:32px}
.${PREFIX}-card[data-density="compact"] .${PREFIX}-txt{gap:0}
.${PREFIX}-card[data-density="compact"] .${PREFIX}-ttl{font-size:11.5px;line-height:15px}
.${PREFIX}-card[data-density="compact"] .${PREFIX}-sub{font-size:9.5px;line-height:11px}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-search, .${PREFIX}-card[data-mode="compact"] .${PREFIX}-filters{display:none}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-row .${PREFIX}-tok{display:none}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-wage{display:none}
.${PREFIX}-row:hover{background:var(--pw-tint-soft);border-color:var(--pw-tint-line)}
.${PREFIX}-row:active{transform:scale(.99)}
.${PREFIX}-dot{position:relative;width:5px;height:5px;border-radius:0;flex:none;background:transparent;opacity:1;color:var(--pw-state)}
.${PREFIX}-pico{flex:none;width:12px;height:12px;margin-left:-4px;margin-right:-5px;object-fit:contain;border-radius:2px;opacity:.9;pointer-events:none;user-select:none}
.${PREFIX}-row:hover .${PREFIX}-pico{opacity:1}
.${PREFIX}-pico[data-inv="1"]{filter:invert(1) brightness(1.05)}
.${PREFIX}-pico[data-bright="1"]{filter:brightness(1.5)}
.${PREFIX}-pmono{flex:none;display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;margin-left:-4px;margin-right:-5px;border-radius:2px;font-size:6.5px;font-weight:800;letter-spacing:-.02em;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98);background:var(--pw-tint-soft);pointer-events:none;user-select:none}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-pico{width:10px;height:10px}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-pmono{width:10px;height:10px;font-size:5.5px}
.${PREFIX}-dot[data-run="1"]{width:10px;height:10px;border-radius:0;background:transparent;opacity:1}
.${PREFIX}-row[data-phase="run"][data-cur="1"]::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background:linear-gradient(104deg,transparent 34%, color-mix(in srgb, var(--pw-run-c) 22%, transparent) 47%, color-mix(in srgb, #fff 20%, transparent) 50%, color-mix(in srgb, var(--pw-run-c) 22%, transparent) 53%, transparent 66%); transform:translate3d(-120%,0,0);opacity:0;will-change:transform,opacity; animation:${PREFIX}-runwake 2.4s cubic-bezier(.45,.05,.55,.95) infinite;}
.${PREFIX}-row[data-phase="run"]{--pw-run-mult:1}
.${PREFIX}-row[data-phase="run"][data-spd="0"]{--pw-run-mult:2.6}
.${PREFIX}-row[data-phase="run"][data-spd="1"]{--pw-run-mult:1.7}
.${PREFIX}-row[data-phase="run"][data-spd="2"]{--pw-run-mult:1}
.${PREFIX}-row[data-phase="run"][data-spd="3"]{--pw-run-mult:.8}
.${PREFIX}-row[data-phase="run"][data-spd="4"]{--pw-run-mult:.58}
.${PREFIX}-row[data-phase="run"][data-cur="1"]::before{animation-duration:calc(2.4s * var(--pw-run-mult,1))}
.${PREFIX}-row[data-stall="1"]::before{animation:none!important;opacity:0!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-row::before{animation:none!important;opacity:0!important}
.${PREFIX}-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.${PREFIX}-ttl{font-size:13px;line-height:18px;font-weight:600;letter-spacing:-.01em;color:var(--dsw-alias-label-primary,#222);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:color var(--pw-dur-1) linear}
.${PREFIX}-ttlrow{display:flex;align-items:center;gap:4px;min-width:0}
.${PREFIX}-ttlrow > .${PREFIX}-ttl{flex:1;min-width:0}
.${PREFIX}-ptag{flex:none;display:inline-flex;align-items:center;height:14px;padding:0 4px;border-radius:7px;font-size:9px;line-height:1;font-weight:700;letter-spacing:.02em;white-space:nowrap;color:var(--bio-ink,#16213A);background:color-mix(in srgb,var(--pw-pc,#64748b) 20%,transparent);border:1px solid color-mix(in srgb,var(--pw-pc,#64748b) 52%,transparent);box-shadow:inset 3px 0 0 var(--pw-pc,#64748b);pointer-events:none;user-select:none}
.${PREFIX}-ptag[data-src="auto"]{border-style:dashed}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-ptag{height:13px;padding:0 3px;border-radius:6.5px;font-size:9px;opacity:1}
.${PREFIX}-group .${PREFIX}-ptag{height:15px;padding:0 5px;font-size:10px}
.${PREFIX}-pmenu{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;padding:1px 7px 4px}
.${PREFIX}-pbtn{display:inline-flex;align-items:center;justify-content:center;height:24px;padding:0 3px;border-radius:5px;border:1px solid color-mix(in srgb,var(--pw-pc,#64748b) 34%,transparent);background:color-mix(in srgb,var(--pw-pc,#64748b) 12%,transparent);color:var(--pw-pc,#64748b);font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap}
.${PREFIX}-pbtn:hover{background:color-mix(in srgb,var(--pw-pc,#64748b) 24%,transparent)}
.${PREFIX}-pbtn[data-on="1"]{background:var(--pw-pc,#64748b);color:#0b1512;border-color:var(--pw-pc,#64748b)}
.${PREFIX}-skingrid{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;padding:1px 7px 6px}
.${PREFIX}-skinbtn{all:unset;box-sizing:border-box;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;width:100%;height:44px;border-radius:8px;border:1px solid var(--bio-hair,rgba(255,255,255,.10));background:rgba(255,255,255,.025);cursor:pointer}
.${PREFIX}-skinbtn:hover{background:rgba(255,255,255,.07)}
.${PREFIX}-skinbtn[data-on="1"]{border-color:var(--bio-mint-line,rgba(127,217,180,.4));background:var(--bio-mint-soft,rgba(127,217,180,.12));box-shadow:inset 0 0 0 1px var(--bio-mint-line,rgba(127,217,180,.24))}
.${PREFIX}-skinbtn[data-on="1"]::after{content:"✓";position:absolute;top:3px;right:4px;font-size:9px;line-height:1;font-weight:800;color:var(--bio-mint-2,#a6e8ca)}
.${PREFIX}-skinprev{display:flex;align-items:center;justify-content:center;width:32px;height:18px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),0 1px 2px rgba(0,0,0,.35)}
.${PREFIX}-skindot{display:block;width:8px;height:8px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.28)}
.${PREFIX}-skinname{font-size:9.5px;line-height:1;color:var(--bio-ink-2,#8a8f98);white-space:nowrap}
.${PREFIX}-skinbtn[data-on="1"] .${PREFIX}-skinname{color:var(--bio-mint-2,#a6e8ca);font-weight:700}
.${PREFIX}-iconprev{position:relative;width:34px;height:26px;overflow:hidden}
.${PREFIX}-iconprev .${PREFIX}-sico{width:24px!important;height:24px!important;margin:-12px 0 0 -12px!important}
.${PREFIX}-pmenu-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:0 8px 4px}
.${PREFIX}-pmenu-note{font-size:9.5px;color:var(--dsw-alias-label-secondary,#8a8f98);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${PREFIX}-row[data-cur] .${PREFIX}-ttl{font-weight:700}
.${PREFIX}-row[data-phase="fail"]{box-shadow:inset 2px 0 0 var(--dsw-alias-state-error-primary,#d33)}
.${PREFIX}-row[data-phase="done"] .${PREFIX}-ttl{opacity:.9}
.${PREFIX}-row[data-phase="idle"] .${PREFIX}-ttl{font-weight:500;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-sub{font-size:10px;line-height:13px;color:var(--dsw-alias-label-secondary,#8a8f98);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.${PREFIX}-sub b{font-weight:600}
.${PREFIX}-sub b[data-tone="bad"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-sub b[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#b06a00)}
.${PREFIX}-tok{flex:none;font-size:10px;line-height:1;color:var(--dsw-alias-label-secondary,#8a8f98);font-variant-numeric:tabular-nums;letter-spacing:.2px;white-space:nowrap;padding-right:2px;transition:opacity var(--pw-dur-1) linear}
.${PREFIX}-tok[data-flash="1"]{opacity:.35}
.${PREFIX}-time{flex:none;font-size:9.5px;line-height:1;color:var(--dsw-alias-label-tertiary,#9aa0a8);font-variant-numeric:tabular-nums;white-space:nowrap;letter-spacing:.1px}
.${PREFIX}-pxload{flex:none;position:relative;width:16px;height:16px;isolation:isolate;}
.${PREFIX}-pxring{position:absolute;inset:0;border-radius:50%;pointer-events:none; background:conic-gradient(from 0deg, rgba(143,227,192,.16) 0deg, rgba(143,227,192,.20) 55deg, rgba(143,227,192,.36) 150deg, rgba(143,227,192,.66) 250deg, #8FE3C0 320deg, #DFF8EC 352deg, #FFFFFF 360deg); -webkit-mask:radial-gradient(farthest-side,transparent 62%,#000 64%); mask:radial-gradient(farthest-side,transparent 62%,#000 64%); animation:${PREFIX}-spin 1.15s cubic-bezier(.45,.05,.55,.95) infinite;}
.${PREFIX}-pxload::before{content:"";position:absolute;inset:-2px;border-radius:50%;pointer-events:none; background:conic-gradient(from 180deg, transparent 0 250deg, rgba(143,227,192,.55) 320deg, rgba(223,248,236,.8) 352deg, transparent 360deg); -webkit-mask:radial-gradient(farthest-side, transparent 76%, #000 80%); mask:radial-gradient(farthest-side, transparent 76%, #000 80%); animation:${PREFIX}-spin 1.9s linear infinite reverse;}
.${PREFIX}-pxload::after{content:"";position:absolute;inset:-3px;border-radius:50%;pointer-events:none; background:conic-gradient(from 90deg, transparent 0 300deg, rgba(143,227,192,.28) 344deg, rgba(223,248,236,.42) 358deg, transparent 360deg); -webkit-mask:radial-gradient(farthest-side, transparent 88%, #000 92%); mask:radial-gradient(farthest-side, transparent 88%, #000 92%); animation:${PREFIX}-spin 3.4s linear infinite; opacity:.85;}
.${PREFIX}-pxcore{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px; border-radius:50%;pointer-events:none; background:radial-gradient(circle, #FFFFFF 0 26%, #8FE3C0 55%, rgba(143,227,192,0) 72%); animation:${PREFIX}-pxbreathe 1.7s ease-in-out infinite;}
.${PREFIX}-pxcomet{position:absolute;inset:0;border-radius:50%;pointer-events:none; animation:${PREFIX}-spin 1.15s cubic-bezier(.45,.05,.55,.95) infinite;}
.${PREFIX}-pxcomet::before{content:"";position:absolute;left:50%;top:-1.25px;width:2.8px;height:2.8px;margin-left:-1.4px; border-radius:50%;background:#FFFFFF; box-shadow:0 0 3px 1px rgba(223,248,236,.85), 0 0 6px 1.5px rgba(143,227,192,.45);}
.${PREFIX}-pxload-par{position:absolute;inset:-1px;border-radius:50%;pointer-events:none; animation:${PREFIX}-spin 1.45s linear infinite;}
.${PREFIX}-pxload-par::before, .${PREFIX}-pxload-par::after{content:"";position:absolute;left:50%;top:-1px;width:2.2px;height:2.2px;margin-left:-1.1px; border-radius:50%;background:#DFF8EC; box-shadow:0 0 3px 1px rgba(143,227,192,.7);}
.${PREFIX}-pxload-par::after{transform-origin:50% 9px;transform:rotate(240deg)}
.${PREFIX}-pxload-par::before{transform-origin:50% 9px;transform:rotate(120deg)}
.${PREFIX}-pxcore-flare{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px; border-radius:50%;pointer-events:none; background:radial-gradient(circle, rgba(143,227,192,.42) 0 32%, rgba(143,227,192,.12) 52%, rgba(143,227,192,0) 70%); animation:${PREFIX}-pxflare 2.6s ease-in-out infinite;}
@keyframes ${PREFIX}-pxflare{0%,100%{opacity:.34;transform:scale(.72)} 46%{opacity:.92;transform:scale(1.24)} 70%{opacity:.5;transform:scale(1.02)}}
.${PREFIX}-dna{position:relative;width:9px;height:16px;flex:none}
.${PREFIX}-dna i{position:absolute;top:0;width:5px;height:16px; border-left:1.5px solid var(--dsw-alias-brand-primary,#1476ff);border-radius:4px; animation:${PREFIX}-dnaL 1.6s ease-in-out infinite}
.${PREFIX}-dna i:first-child{left:0}
.${PREFIX}-dna i:last-child{left:4px;animation-name:${PREFIX}-dnaR;opacity:.7}
.${PREFIX}-dna::before,.${PREFIX}-dna::after{content:'';position:absolute;left:1px;width:8px;height:1px; background:var(--pw-tint-line)}
.${PREFIX}-dna::before{top:5px}
.${PREFIX}-dna::after{top:10px}
.${PREFIX}-empty{padding:18px 12px;text-align:center;font-size:11px;color:var(--bio-ink-2,var(--dsw-alias-label-secondary,#8a8f98))}
.${PREFIX}-quiet{flex:none;padding:9px 12px;text-align:center;font-size:11px;line-height:15px;color:var(--bio-ink-2,var(--dsw-alias-label-secondary,#8a8f98))}
.${PREFIX}-emptyart{width:42px;height:42px;margin:0 auto 9px;border-radius:50%;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid var(--bio-hair,rgba(255,255,255,.10));background:radial-gradient(circle at 50% 45%,var(--bio-mint-soft,rgba(127,217,180,.10)) 0%,transparent 68%)}
.${PREFIX}-emptyart i{width:4px;height:4px;border-radius:50%;background:var(--bio-mint,#7FD9B4);opacity:.34}
.${PREFIX}-emptyart i:nth-child(2){opacity:.62}
.${PREFIX}-emptyart i:nth-child(3){opacity:.34}
.${PREFIX}-emptytitle{max-width:250px;margin:0 auto;line-height:1.45}
.${PREFIX}-boot{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center; gap:14px;padding:26px 12px 22px;min-height:150px;}
.${PREFIX}-boot-stage{position:relative;width:104px;height:104px;flex:none; display:flex;align-items:center;justify-content:center}
.${PREFIX}-boot-halo{position:absolute;inset:6px;border-radius:50%;pointer-events:none; border:1px solid rgba(143,227,192,.5); animation:${PREFIX}-bootHalo 2.8s cubic-bezier(.2,.6,.3,1) infinite;}
.${PREFIX}-boot-halo:nth-of-type(2){animation-delay:.93s}
.${PREFIX}-boot-halo:nth-of-type(3){animation-delay:1.86s}
.${PREFIX}-boot-ring1, .${PREFIX}-boot-ring2, .${PREFIX}-boot-ring3{position:absolute;border-radius:50%;pointer-events:none; -webkit-mask:radial-gradient(farthest-side,transparent 83%,#000 86%); mask:radial-gradient(farthest-side,transparent 83%,#000 86%);}
.${PREFIX}-boot-ring3{inset:0; background:conic-gradient(from 20deg, rgba(143,227,192,0) 0deg 46deg, rgba(143,227,192,.34) 120deg, rgba(143,227,192,.62) 252deg, #DFF8EC 344deg, rgba(143,227,192,.9) 358deg, rgba(143,227,192,0) 360deg); animation:${PREFIX}-spin 3.4s linear infinite reverse;}
.${PREFIX}-boot-ring2{inset:11px; background:conic-gradient(from 160deg, rgba(223,248,236,0) 0deg 60deg, rgba(223,248,236,.30) 150deg, rgba(143,227,192,.78) 296deg, #FFFFFF 354deg, rgba(223,248,236,0) 360deg); animation:${PREFIX}-spin 2.2s cubic-bezier(.4,.06,.6,.94) infinite;}
.${PREFIX}-boot-ring1{inset:23px; background:conic-gradient(from 280deg, rgba(143,227,192,0) 0deg 70deg, rgba(143,227,192,.5) 170deg, #DFF8EC 330deg, #FFFFFF 358deg, rgba(143,227,192,0) 360deg); animation:${PREFIX}-spin 1.35s linear infinite reverse;}
.${PREFIX}-boot-sat{position:absolute;inset:11px;border-radius:50%;pointer-events:none; animation:${PREFIX}-spin 2.2s cubic-bezier(.4,.06,.6,.94) infinite;}
.${PREFIX}-boot-sat::before, .${PREFIX}-boot-sat::after{content:"";position:absolute;left:50%;top:-1.5px;width:3px;height:3px;margin-left:-1.5px; border-radius:50%;background:#FFFFFF; box-shadow:0 0 4px 1.5px rgba(223,248,236,.9), 0 0 8px 2px rgba(143,227,192,.5); transform-origin:50% 41px;}
.${PREFIX}-boot-sat::before{transform:rotate(120deg)}
.${PREFIX}-boot-sat::after{transform:rotate(240deg)}
.${PREFIX}-boot-flare{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px; border-radius:50%;pointer-events:none; background:radial-gradient(circle, rgba(143,227,192,.5) 0 14%, rgba(143,227,192,.16) 38%, rgba(143,227,192,0) 66%); animation:${PREFIX}-bootPulse 1.8s ease-in-out infinite;}
.${PREFIX}-boot-core{position:absolute;left:50%;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px; border-radius:50%;pointer-events:none; background:radial-gradient(circle, #FFFFFF 0 34%, #DFF8EC 56%, rgba(143,227,192,.55) 76%, rgba(143,227,192,0) 100%); animation:${PREFIX}-bootCore 1.8s ease-in-out infinite;}
.${PREFIX}-boot-scan{position:absolute;left:4%;right:4%;top:50%;height:1px;pointer-events:none; background:linear-gradient(90deg, transparent, rgba(223,248,236,.85) 22%, rgba(223,248,236,.95) 50%, rgba(223,248,236,.85) 78%, transparent); box-shadow:0 0 6px 1px rgba(143,227,192,.45); animation:${PREFIX}-bootScan 2.6s cubic-bezier(.45,0,.55,1) infinite;}
.${PREFIX}-boot-txt{font-size:11px;letter-spacing:.5px;text-align:center; color:var(--dsw-alias-label-secondary,#8a8f98); display:flex;align-items:center;justify-content:center;gap:6px;}
.${PREFIX}-boot-dots{display:inline-flex;align-items:center;flex:none}
.${PREFIX}-boot-dots i{display:block;width:3px;height:3px;margin-right:3px;border-radius:50%; background:var(--dsw-alias-brand-primary,#8FE3C0); animation:${PREFIX}-bootDot 1.4s ease-in-out infinite;}
.${PREFIX}-boot-dots i:last-child{margin-right:0}
.${PREFIX}-boot-dots i:nth-child(2){animation-delay:.18s}
.${PREFIX}-boot-dots i:nth-child(3){animation-delay:.36s}
.${PREFIX}-boot-bar{position:relative;width:min(190px,74%);height:2px;border-radius:2px;overflow:hidden; background:rgba(143,227,192,.14);}
.${PREFIX}-boot-bar::after{content:"";position:absolute;left:0;top:0;width:42%;height:100%;border-radius:2px; background:linear-gradient(90deg, rgba(143,227,192,0), #DFF8EC 55%, rgba(143,227,192,0)); animation:${PREFIX}-bootBar 1.9s cubic-bezier(.5,0,.5,1) infinite;}
@keyframes ${PREFIX}-bootHalo{0%{transform:scale(.52);opacity:0} 18%{opacity:.85} 70%{opacity:.18} 100%{transform:scale(1.32);opacity:0}}
@keyframes ${PREFIX}-bootPulse{0%,100%{opacity:.36;transform:scale(.72)} 48%{opacity:.95;transform:scale(1.18)} 72%{opacity:.55;transform:scale(.96)}}
@keyframes ${PREFIX}-bootCore{0%,100%{transform:scale(.86);opacity:.7} 50%{transform:scale(1.22);opacity:1}}
@keyframes ${PREFIX}-bootScan{0%{transform:translate3d(0,-44px,0);opacity:0} 15%{opacity:1} 85%{opacity:1} 100%{transform:translate3d(0,44px,0);opacity:0}}
@keyframes ${PREFIX}-bootDot{0%,100%{transform:scale(.7);opacity:.35} 50%{transform:scale(1.25);opacity:1}}
@keyframes ${PREFIX}-bootBar{0%{transform:translate3d(-120%,0,0)} 100%{transform:translate3d(340%,0,0)}}
.${PREFIX}-group{display:flex;align-items:center;gap:5px;padding:8px 8px 3px;font-size:10px;font-weight:600;letter-spacing:.4px;color:var(--dsw-alias-label-tertiary,#9aa0a8);white-space:nowrap;flex-wrap:nowrap;min-width:0}
.${PREFIX}-glabel{overflow:hidden;text-overflow:ellipsis;min-width:0}
.${PREFIX}-group > b{flex:none}
.${PREFIX}-pglabel{color:var(--pw-pc,#7b8a80);font-weight:800;font-size:10px;letter-spacing:.3px}
.${PREFIX}-group u{display:block;width:5px;height:5px;border-radius:0;flex:none}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="wait"] u{background:var(--bio-amber)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="run"] u{background:var(--bio-mint)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="fail"] u{background:var(--bio-rose)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="done"] u{background:var(--bio-cyan)!important}
[data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="idle"] u, [data-skin]:not([data-skin="none"]) .${PREFIX}-group[data-phase="pinned"] u{background:var(--bio-ink-3)!important}
.${PREFIX}-group b{font-weight:600;color:var(--bio-ink-2,var(--dsw-alias-label-secondary,#8a8f98));font-variant-numeric:tabular-nums}
.${PREFIX}-group:first-child{padding-top:2px}
.${PREFIX}-group[data-fold="1"]{cursor:pointer;user-select:none;border-radius:4px;transition:background var(--pw-dur-1) linear}
.${PREFIX}-group[data-fold="1"]:hover{background:var(--pw-tint-soft,rgba(255,255,255,.06))}
.${PREFIX}-group[data-fold="1"]:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-gchev{display:flex;align-items:center;justify-content:center;width:12px;height:12px;flex:none;margin-left:-2px;color:var(--dsw-alias-label-tertiary,#9aa0a8);transition:transform .12s linear}
.${PREFIX}-group[data-collapsed="1"] .${PREFIX}-gchev{transform:rotate(-90deg)}
.${PREFIX}-gchev .${PREFIX}-ico{width:12px;height:12px}
.${PREFIX}-grun{flex:none;font-size:9px;font-weight:600;color:var(--dsw-alias-state-success-primary,#12a150);letter-spacing:0}
.${PREFIX}-gack{all:unset;box-sizing:border-box;display:block;width:max-content;margin:-19px 8px 1px auto;cursor:pointer;font-size:9px;line-height:1;padding:3px 6px;border-radius:999px;color:var(--dsw-alias-brand-primary,#1476ff);background:var(--pw-tint-soft,rgba(20,118,255,.07));border:1px solid var(--pw-tint);white-space:nowrap;letter-spacing:0}
.${PREFIX}-gack:hover{background:var(--pw-tint)}
.${PREFIX}-gack:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-gmore{all:unset;box-sizing:border-box;display:block;width:calc(100% - 16px);margin:0 8px 4px;padding:4px 8px;border-radius:5px;cursor:pointer;font-size:10px;line-height:16px;color:var(--dsw-alias-brand-primary,#1476ff);text-align:center}
.${PREFIX}-gmore:hover{background:var(--pw-tint-soft,rgba(0,0,0,.06))}
.${PREFIX}-gmore:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#1476ff);outline-offset:var(--pw-focus-offset-tight)}
.${PREFIX}-emptyact{all:unset;cursor:pointer;display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;font-size:10px;line-height:1;color:var(--dsw-alias-brand-primary,#1476ff);background:var(--dsw-alias-bg-multi-select,rgba(20,118,255,.12));transition:background var(--pw-dur-1) linear}
.${PREFIX}-emptyact:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.${PREFIX}-stale{all:unset;cursor:pointer;font-size:9px;line-height:1;padding:3px 6px;border-radius:999px;color:var(--dsw-alias-state-warn-primary,#b06a00);background:rgba(245,165,36,.14);transition:background var(--pw-dur-1) linear}
.${PREFIX}-stale:hover{background:rgba(245,165,36,.26)}
.${PREFIX}-foot .${PREFIX}-tok{order:7;margin-left:auto}
.${PREFIX}-foot{flex:none;padding:8px 10px 9px;font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98);border-top:1px solid var(--dsw-alias-border-l2,var(--pw-tint-line));display:flex;gap:6px;align-items:center;flex-wrap:wrap;background:var(--pw-tint-soft)}
.${PREFIX}-keys{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(6,10,8,.62)}
.${PREFIX}-keys-panel{min-width:230px;max-width:88%;padding:12px 14px 14px;border-radius:10px;background:rgba(16,24,20,.97);box-shadow:inset 0 0 0 1px rgba(127,217,180,.22),0 10px 30px rgba(0,0,0,.5)}
.${PREFIX}-keys-head{display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:600;color:var(--dsw-alias-state-success-primary,#12a150);margin-bottom:8px}
.${PREFIX}-keys-x{background:none;border:0;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px;opacity:.7}
.${PREFIX}-keys-row{display:flex;align-items:center;gap:10px;padding:3px 0;font-size:11px;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-keys-k{min-width:62px;padding:1px 6px;border-radius:4px;text-align:center;font-family:ui-monospace,Consolas,monospace;font-size:10px;background:rgba(127,217,180,.14);color:var(--dsw-alias-state-success-primary,#12a150)}
.${PREFIX}-foot > *{white-space:nowrap;flex:none}
.${PREFIX}-card[data-mode="compact"] .${PREFIX}-foot{padding:2px 6px;gap:4px;font-size:9px;line-height:1;flex-wrap:nowrap}
.${PREFIX}-flash{padding:5px 12px;font-size:10px;line-height:14px;color:var(--dsw-alias-state-warn-primary,#b06a00);border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));animation:${PREFIX}-in var(--pw-dur-2) var(--pw-ease-out)}
.${PREFIX}-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.${PREFIX}-snap{position:fixed;top:0;bottom:0;width:4px;border-radius:2px;background:var(--dsw-alias-brand-primary,#1476ff);opacity:0;pointer-events:none;z-index:59;transition:opacity var(--pw-dur-2) var(--pw-ease-std)}
.${PREFIX}-snap[data-on="1"]{opacity:.85;box-shadow:0 0 14px 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#1476ff) 55%,transparent)}
.${PREFIX}-menu{position:fixed;z-index:70;min-width:132px;max-height:calc(100vh - 16px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:3px;border-radius:10px;background:var(--dsw-alias-card-fill,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));box-shadow:0 12px 30px rgb(0 0 0 / .22);animation:${PREFIX}-in var(--pw-dur-2) var(--pw-ease-out)}
.${PREFIX}-archivepop{flex:none;margin:0 8px 6px;max-height:190px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:4px;border-radius:9px;background:var(--bio-surface-2,var(--dsw-alias-card-fill,#fff));border:1px solid var(--bio-hair,var(--dsw-alias-border-l2,rgba(0,0,0,.12)));box-shadow:0 8px 20px rgb(0 0 0 / .16);animation:${PREFIX}-in var(--pw-dur-2) var(--pw-ease-out)}
.${PREFIX}-archivepop-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:2px 4px 4px;margin-bottom:3px;border-bottom:1px solid var(--bio-hair,var(--dsw-alias-border-l2,rgba(0,0,0,.08)))}
.${PREFIX}-archivepop-heading{font-size:10px;font-weight:700;color:var(--bio-ink-3,var(--dsw-alias-label-secondary,#8a8f98))}
.${PREFIX}-archivepop-all{all:unset;box-sizing:border-box;cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:24px;font-size:10px;line-height:1;padding:4px 7px;border-radius:4px;color:var(--dsw-alias-brand-primary,#1476ff)}
.${PREFIX}-archivepop-row{display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:5px}
.${PREFIX}-archivepop-row:hover{background:var(--pw-tint-soft,rgba(127,217,180,.10))}
.${PREFIX}-archivepop-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;color:var(--bio-ink,var(--dsw-alias-label-primary,#222))}
.${PREFIX}-archivepop-btn{all:unset;box-sizing:border-box;cursor:pointer;flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:24px;font-size:9.5px;line-height:1;padding:4px 7px;border-radius:5px;color:var(--dsw-alias-brand-primary,#1476ff);background:var(--pw-tint-soft,rgba(127,217,180,.10))}
.${PREFIX}-archivepop-empty{padding:8px 6px;font-size:10px;color:var(--dsw-alias-label-secondary,#8a8f98)}
.${PREFIX}-menu > button{all:unset;display:block;width:100%;box-sizing:border-box;cursor:pointer;font-size:10.8px;line-height:1;min-height:24px;padding:6px 8px;border-radius:6px;color:var(--dsw-alias-label-primary,#222)}
.${PREFIX}-menu > button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.${PREFIX}-menu > button[data-disabled="1"]{opacity:.45;cursor:not-allowed}
.${PREFIX}-menu > button[data-disabled="1"]:hover{background:transparent}
.${PREFIX}-menu > button[data-on]{color:var(--dsw-alias-state-error-primary,#d33);font-weight:600}
.${PREFIX}-menu > button[data-corner][data-on]{color:var(--dsw-alias-brand-primary,#1476ff);font-weight:600}
.${PREFIX}-menu > button[data-corner][data-on]::after{content:'✓';float:right;margin-left:8px}
@keyframes ${PREFIX}-in{from{opacity:0;transform:translate3d(0,-3px,0)}to{opacity:1;transform:translate3d(0,0,0)}}
@keyframes ${PREFIX}-breathe{0%,100%{opacity:1}50%{opacity:.5}}
@keyframes ${PREFIX}-ping{0%{transform:scale(.6);opacity:.4}60%{transform:scale(1.5);opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes ${PREFIX}-failflash{0%{opacity:0}30%{opacity:.9}70%{opacity:0}100%{opacity:0}}
@keyframes ${PREFIX}-pixel-fill{0%{transform:scaleY(0);opacity:1} 62%{transform:scaleY(1);opacity:1} 84%{transform:scaleY(1);opacity:1} 100%{transform:scaleY(1);opacity:0}}
@keyframes ${PREFIX}-pixel-blink{0%,49%{opacity:1}50%,100%{opacity:.35}}
@keyframes ${PREFIX}-pixel-star{0%{transform:scale(.2);opacity:0} 20%{transform:scale(1.5);opacity:1} 40%{transform:scale(1);opacity:1} 75%{transform:scale(1);opacity:1} 100%{transform:scale(.4);opacity:0}}
@keyframes ${PREFIX}-pixel-spark{0%{transform:translate3d(0,0,0);opacity:0} 22%{opacity:1} 100%{transform:translate3d(-7px,-11px,0);opacity:0}}
@keyframes ${PREFIX}-spin{to{transform:rotate(360deg)}}
@keyframes ${PREFIX}-runwake{0%{transform:translate3d(-120%,0,0);opacity:0} 8%{opacity:.5} 52%{opacity:.5} 64%{opacity:0} 100%{transform:translate3d(220%,0,0);opacity:0}}
@keyframes ${PREFIX}-pxbreathe{0%,100%{opacity:.55;transform:scale(.82)} 50%{opacity:1;transform:scale(1.18)}}
@keyframes ${PREFIX}-dnaL{0%,100%{transform:translateX(-2px) scaleX(.65)}50%{transform:translateX(2px) scaleX(.65)}}
@keyframes ${PREFIX}-dnaR{0%,100%{transform:translateX(2px) scaleX(.65)}50%{transform:translateX(-2px) scaleX(.65)}}
@keyframes ${PREFIX}-achieve{0%{transform:scale(.985)}52%{transform:scale(1.008)}100%{transform:scale(1)}}
@keyframes ${PREFIX}-sweep{0%{transform:translate3d(-140%,0,0);opacity:0}22%{opacity:1}100%{transform:translate3d(280%,0,0);opacity:0}}
.${PREFIX}-node.dsh-pitwall-idle, .${PREFIX}-node.dsh-pitwall-idle *, .${PREFIX}-node.dsh-pitwall-idle *::before, .${PREFIX}-node.dsh-pitwall-idle *::after{animation-play-state:paused!important;transition:none!important}
.${PREFIX}-node[data-fx="off"] *, .${PREFIX}-node[data-fx="off"]{animation:none!important;transition:none!important;will-change:auto!important}
.${PREFIX}-node[data-fx="off"] .${PREFIX}-railstat::after, .${PREFIX}-node[data-fx="off"] .${PREFIX}-pxload::before{animation:none!important;opacity:0!important}
.${PREFIX}-node[data-fx="off"] .${PREFIX}-row::after, .${PREFIX}-node[data-fx="off"] .${PREFIX}-row::before, .${PREFIX}-node[data-fx="off"] .${PREFIX}-search::after, .${PREFIX}-node[data-fx="off"] .${PREFIX}-sbar::after, .${PREFIX}-node[data-fx="off"] .${PREFIX}-pxload-par::before, .${PREFIX}-node[data-fx="off"] .${PREFIX}-pxload-par::after{animation:none!important;opacity:0!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-ttl{animation:none!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-row[data-fresh="1"]::before, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-row[data-fresh="1"]::after, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-txt[data-spark]::after{animation:none;opacity:0;will-change:auto}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-sbar::after, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-sbar{animation:none!important;will-change:auto}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-row[data-fresh="1"]{animation:none;will-change:auto}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxload::before{animation:none!important;opacity:0!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxload::after, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxcore, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxcomet, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxload-par, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxcore-flare{animation:none!important;opacity:0!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-halo, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring3, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring2, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-sat, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-flare, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-scan, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-bar::after, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-dots i{animation:none!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-halo, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-sat, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-scan{display:none}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring3, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring2, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-flare{opacity:.4}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-boot-ring1{animation-timing-function:linear}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-pxring{animation-timing-function:linear}
.${PREFIX}-node[data-fx="lite"]{--pw-dur-2:120ms;--pw-dur-3:160ms;--pw-dur-4:200ms}
.${PREFIX}-node[data-fx="lite"] .bio-rowbeam, .${PREFIX}-node[data-fx="lite"] .bio-holo, .${PREFIX}-node[data-fx="lite"] .bio-gloss, .${PREFIX}-node[data-fx="lite"] .bio-aurora, .${PREFIX}-node[data-fx="lite"] .bio-wellgrid{display:none}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-dot{animation:none!important}
.${PREFIX}-node[data-fx="lite"] .${PREFIX}-badge, .${PREFIX}-node[data-fx="lite"] .${PREFIX}-dna i{animation:none!important}
.dsh-pitwall-row{border-radius:8px;border-color:transparent}
.dsh-pitwall-search input{border-radius:6px}
.dsh-pitwall-filters{border-radius:6px}
.dsh-pitwall-filters button{border-radius:6px}
.dsh-pitwall-seg{border-radius:6px;border-color:transparent}
.dsh-pitwall-seg button{border-radius:4px}
/* SKIN:BEGIN */ [data-skin]:not([data-skin="none"]){--bio-void:#070B09; --bio-surface:rgba(19,27,23,.74); --bio-surface-2:rgba(13,19,16,.70); --bio-menu-bg:#101713; --bio-well:rgba(8,12,10,.55); --bio-row:rgba(150,210,185,.038); --bio-row-hover:rgba(150,210,185,.072); --bio-hair:rgba(160,198,182,.10); --bio-hair-2:rgba(160,198,182,.18); --bio-ink:#E7EFEB;  --bio-ink-2:#9AA9A4;  --bio-ink-3:#87948D; --bio-mint:#7FD9B4; --bio-mint-2:#A6E8CA; --bio-mint-soft:rgba(127,217,180,.12); --bio-mint-line:rgba(127,217,180,.26); --bio-amber:#C9A87C; --bio-rose:#C98A8F; --bio-cyan:#8FB9C9; --bio-amber-ring:rgba(201,168,124,.30); --bio-rose-ring:rgba(201,138,143,.30); --bio-cyan-ring:rgba(143,185,201,.30); --bio-r-lg:14px; --bio-r-md:10px; --bio-r-sm:7px; --bio-ease:cubic-bezier(.22,.8,.2,1); --bio-ease-out:cubic-bezier(.16,1,.3,1); --bio-celebrate:255,211,122;}
[data-skin="jade"]:not([data-skin="none"]){--bio-surface:rgba(14,32,25,.66); --bio-surface-2:rgba(9,23,18,.62); --bio-menu-bg:#0D1F18; --bio-well:rgba(6,16,12,.52); --bio-row:rgba(138,226,186,.048); --bio-row-hover:rgba(138,226,186,.085); --bio-mint:#4FD0B0; --bio-mint-2:#8BE8CE; --bio-ink-2:#AFC6BA; --bio-ink-3:#87948D; --bio-celebrate:79,208,176;}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"]{background:linear-gradient(180deg,rgba(26,70,50,.55) 0%,rgba(14,40,29,.42) 100%)!important; box-shadow:inset 0 0 0 1px rgba(255,211,122,.42);}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-ttl{color:#D8F5E6;}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card{background:linear-gradient(180deg,rgb(22,52,38) 0%,rgb(13,33,24) 46%,rgb(7,19,14) 100%); box-shadow:inset 0 0 0 1px rgba(127,227,180,.10),0 8px 26px rgba(0,0,0,.46)!important;}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail{background:linear-gradient(180deg,rgb(22,52,38) 0%,rgb(13,33,24) 46%,rgb(7,19,14) 100%);}
[data-skin="cyber"]:not([data-skin="biotech"]){--bio-void:#05070C; --bio-menu-bg:#070C16; --bio-ink:#E4ECF6; --bio-ink-2:#94A6BC; --bio-ink-3:#8496B8; --bio-mint:#6FD3F2; --bio-mint-2:#A7E8FF; --bio-amber:#C9B36C; --bio-rose:#D98A9C; --bio-cyan:#8FC9E8; --bio-mint-ring:rgba(111,211,242,.34); --bio-amber-ring:rgba(201,179,108,.32); --bio-rose-ring:rgba(217,138,156,.32); --bio-cyan-ring:rgba(143,201,232,.32); --bio-hair:rgba(150,190,225,.10); --bio-hair-2:rgba(150,190,225,.18); --bio-r-lg:4px; --bio-r-md:3px; --bio-r-sm:2px; --bio-celebrate:111,211,242; --bio-celebrate:111,211,242;}
[data-skin="cyber"] .dsh-pitwall-card::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background:repeating-linear-gradient(0deg, rgba(120,190,255,.025) 0 1px, transparent 1px 6px);}
[data-skin="cyber"] .dsh-pitwall-card{border-radius:6px}
[data-skin="cyber"] .dsh-pitwall-row{border-radius:4px}
[data-skin="cyber"] .dsh-pitwall-seg button,[data-skin="cyber"] .dsh-pitwall-filters button{border-radius:3px}
[data-skin="cyber"] .dsh-pitwall-card{box-shadow:inset 0 0 0 1px rgba(111,211,242,.10), 0 18px 40px rgba(0,0,0,.55);}
[data-skin="cyber"] .bio-corner{width:12px;height:12px;opacity:.7}
[data-skin="cyber"] .bio-corner::before{width:12px}
[data-skin="cyber"] .bio-corner::after{height:12px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card, [data-skin]:not([data-skin="none"]) .dsh-pitwall-rail{position:relative; background: linear-gradient(180deg, rgb(46,62,54) 0%, rgb(28,39,34) 42%, rgb(18,26,22) 100%); border:1px solid var(--bio-hair-2); border-radius:var(--bio-r-lg); box-shadow: inset 0 1px 0 rgba(255,255,255,.10), inset 0 0 0 1px rgba(255,255,255,.02), 0 26px 70px -34px rgba(0,0,0,.85); color:var(--bio-ink); font-variant-numeric:tabular-nums;}
[data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-card, [data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-rail{background: linear-gradient(180deg, rgba(46,62,54,.72) 0%, rgba(28,39,34,.70) 42%, rgba(18,26,22,.78) 100%);}
@supports (backdrop-filter: blur(1px)) {[data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-card, [data-skin][data-glass="1"]:not([data-skin="none"]) .dsh-pitwall-rail{backdrop-filter: blur(14px) saturate(1.15); -webkit-backdrop-filter: blur(14px) saturate(1.15);}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card{overflow:hidden}
.bio-rowbeam{position:absolute;inset:0;border-radius:calc(var(--bio-r-md,8px) - 1px);pointer-events:none; border:1px solid transparent; -webkit-mask:linear-gradient(#000,#000) padding-box, linear-gradient(#000,#000) border-box; -webkit-mask-composite:xor; mask-composite:exclude; opacity:0;transition:opacity .4s var(--bio-ease); z-index:2;}
[data-phase="run"] > .bio-rowbeam{opacity:1}
.bio-rowbeam i{position:absolute;width:60px;height:1px; background:linear-gradient(90deg, transparent, color-mix(in srgb, var(--pw-state, var(--bio-mint)) 65%, white), color-mix(in srgb, var(--pw-state, var(--bio-mint)) 65%, white), transparent); left:0; transform:translateX(-60px); animation:bio-rowslide 4.4s linear infinite;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card .bio-beam{position:absolute;inset:0;border-radius:inherit;pointer-events:none; border:1px solid transparent; -webkit-mask:linear-gradient(#000,#000) padding-box, linear-gradient(#000,#000) border-box; -webkit-mask-composite:xor; mask-composite:exclude; opacity:0;transition:opacity .5s var(--bio-ease);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-busy="1"][data-quiet="1"] .bio-beam{opacity:1}
[data-skin]:not([data-skin="none"]) .bio-beam i{position:absolute;width:64px;height:1px; background:linear-gradient(90deg, transparent, var(--bio-mint), transparent); left:0; transform:translateX(-64px); animation:bio-beamslide 8s linear infinite;}
@keyframes bio-beamslide{0%{transform:translateX(-64px);opacity:0} 10%{opacity:.8} 90%{opacity:.8} 100%{transform:translateX(420px);opacity:0}}
.bio-corner{position:absolute;width:9px;height:9px;pointer-events:none;opacity:.55;color:var(--bio-mint)}
.bio-corner::before,.bio-corner::after{content:"";position:absolute;background:currentColor}
.bio-corner::before{width:9px;height:1px}
.bio-corner::after{width:1px;height:9px}
.bio-corner[data-at="tl"]{left:5px;top:5px}
.bio-corner[data-at="tr"]{right:5px;top:5px}.bio-corner[data-at="tr"]::before{right:0}.bio-corner[data-at="tr"]::after{right:0}
.bio-corner[data-at="bl"]{left:5px;bottom:5px}.bio-corner[data-at="bl"]::before{bottom:0}.bio-corner[data-at="bl"]::after{bottom:0}
.bio-corner[data-at="br"]{right:5px;bottom:5px}.bio-corner[data-at="br"]::before{right:0;bottom:0}.bio-corner[data-at="br"]::after{right:0;bottom:0}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card::after, [data-skin]:not([data-skin="none"]) .dsh-pitwall-rail::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none; opacity:.035; background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='140' height='140' filter='url(%23n)'/></svg>"); background-repeat:repeat;background-size:140px 140px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-head{padding:11px 10px 10px 11px; border-bottom:1px solid var(--bio-hair); background:linear-gradient(180deg, rgba(255,255,255,.03), transparent);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-h{font-size:12.5px;font-weight:600;letter-spacing:.01em;color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-h::before{display:none}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-grip span{background:var(--bio-ink-3);opacity:1}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-grip{opacity:.66}
.bio-brand{display:inline-flex;align-items:center;flex:none;margin-right:7px;color:var(--bio-mint);opacity:.9}
.bio-brand svg{display:block}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-seg{background:rgba(255,255,255,.028);border:1px solid var(--bio-hair);border-radius:8px;padding:2px;gap:1px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-seg button{color:var(--bio-ink-2);border-radius:6px;padding:3px 7px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-seg button[data-on]{background:var(--bio-mint-soft);border:1px solid var(--bio-mint-line);color:var(--bio-ink); font-weight:700;padding:2px 6px;border-radius:6px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-x,[data-skin]:not([data-skin="none"]) .dsh-pitwall-w,[data-skin]:not([data-skin="none"]) .dsh-pitwall-dock{color:var(--bio-ink-3);border-radius:7px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-x:hover,[data-skin]:not([data-skin="none"]) .dsh-pitwall-w:hover,[data-skin]:not([data-skin="none"]) .dsh-pitwall-dock:hover{background:rgba(255,255,255,.055);color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search{position:relative}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input{background:rgba(255,255,255,.03);border:1px solid var(--bio-hair);border-radius:var(--bio-r-sm); color:var(--bio-ink);font-size:11.5px;padding-left:23px; background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='%237FD9B4' stroke-width='1.5' stroke-linecap='round'><path d='M7 3.4v5a5 5 0 0 0 10 0v-5'/><path d='M12 13.4v7.2'/><circle cx='12' cy='10.4' r='.9'/></svg>"); background-repeat:no-repeat;background-position:7px 50%;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input::placeholder{color:var(--bio-ink-3)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input:focus{outline:none;border-color:var(--bio-mint-line);background-color:rgba(255,255,255,.05)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search input:focus-visible{outline:2px solid var(--bio-mint,var(--dsw-alias-brand-primary,#1476ff))!important;outline-offset:var(--pw-focus-offset-tight)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search::after{content:"";position:absolute;left:7px;right:7px;bottom:0;height:1px;opacity:0; background:linear-gradient(90deg,transparent,var(--bio-mint),transparent); transform:scaleX(0);transform-origin:left center;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-search:focus-within::after{animation:bio-focus .46s var(--bio-ease-out) 1;opacity:1}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button{background:transparent;border:1px solid var(--bio-hair);color:var(--bio-ink-2); border-radius:999px;padding:3px 9px;font-size:10.5px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button:hover{border-color:var(--bio-hair-2);color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button[data-on]{background:var(--bio-menu-bg);border-color:var(--bio-mint-line);color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button[data-fail]{border-color:var(--bio-rose-ring);color:var(--bio-rose)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-body{position:relative;padding:6px 6px 7px;background:var(--bio-well)}
[data-skin]:not([data-skin="none"]) .bio-wellgrid{position:absolute;inset:0;pointer-events:none;overflow:hidden;opacity:.75; background-image: linear-gradient(90deg, rgba(160,198,182,.05) 1px, transparent 1px), linear-gradient(180deg, rgba(160,198,182,.05) 1px, transparent 1px); background-size:38px 38px; -webkit-mask-image:radial-gradient(120% 90% at 50% 0%, #000 20%, transparent 78%); mask-image:radial-gradient(120% 90% at 50% 0%, #000 20%, transparent 78%);}
[data-skin]:not([data-skin="none"]) .bio-wellgrid i{position:absolute;width:19px;height:19px;border-radius:2px;background:rgba(127,217,180,.22); opacity:0;animation:bio-cell 9s var(--bio-ease) infinite;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row{--pw-state:var(--bio-ink-3); position:relative;z-index:1;overflow:hidden; background:var(--bio-row);border:1px solid transparent;border-radius:var(--bio-r-md); margin-bottom:4px;padding:8px 9px 9px 11px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:hover{background:var(--bio-row-hover);border-color:var(--bio-hair)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-row{padding:3px 8px;margin-bottom:2px;min-height:32px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-txt{gap:0}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-ttl{font-size:11.5px;line-height:15px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-density="compact"] .dsh-pitwall-sub{font-size:9.5px;line-height:11px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:0; background:linear-gradient(104deg, transparent 36%, rgba(255,255,255,.09) 48%, transparent 60%); transform:translateX(-62%);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:hover::after{animation:bio-sweep .66s var(--bio-ease) 1}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"]{background:linear-gradient(90deg, var(--bio-mint-soft), rgba(255,255,255,.026) 64%); border-color:var(--bio-mint-line);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="run"]{--pw-state:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="wait"]{--pw-state:var(--bio-amber)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"]{--pw-state:var(--bio-rose)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"]{--pw-state:var(--bio-cyan); background:linear-gradient(90deg, rgba(143,227,192,.055), var(--bio-row) 58%);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub [data-tone="idhit"]{font-family:ui-monospace,Consolas,monospace;opacity:.72;}[data-skin]:not([data-skin="none"]) .dsh-pitwall-hit{background:rgba(127,217,180,.16);color:#CFF6E4;border-radius:2px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ttl{font-size:12.5px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ttl{color:var(--bio-ink)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-ttl{opacity:.92}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:not([data-stall="1"]) .dsh-pitwall-ttl{color:var(--ws-title,var(--bio-ink))}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur] .dsh-pitwall-ttl{font-weight:700}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub{font-size:10.5px;color:var(--bio-ink-2)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub b[data-tone="bad"]{color:var(--bio-rose);font-weight:500}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub b[data-tone="warn"]{color:var(--bio-amber);font-weight:500}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-tok{color:var(--bio-ink-3);font-size:10px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:hover .dsh-pitwall-tok{color:var(--bio-ink-2)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ctx{border-radius:999px;padding:0 5px;font-size:9.5px; background:rgba(201,168,124,.10);border:1px solid var(--bio-amber-ring);color:var(--bio-amber);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ctx[data-level="danger"]{background:rgba(201,138,143,.10);border-color:var(--bio-rose-ring);color:var(--bio-rose)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-sbar{display:none !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-dot{position:relative;flex:none;width:9px;height:9px;border-radius:0; background:transparent; box-shadow:none; -webkit-mask:none;mask:none;animation:none;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .bio-rowbeam{display:none}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-stall="1"] .dsh-pitwall-ttl{color:var(--bio-amber)}
/* R273：卡住（stall）时冻结在跑旋钻/星核/外轨并换成琥珀色，见 CSS 末尾 */
.${PREFIX}-row[data-stall="1"] .${PREFIX}-ttl{color:var(--bio-amber, var(--dsw-alias-state-warn-primary, #C9A87C));}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-dot[data-done="1"]{width:8px;height:8px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot{border-top:1px solid var(--bio-hair);padding-top:7px;font-size:10.5px;color:var(--bio-ink-2,var(--bio-ink)); background:linear-gradient(180deg, transparent, rgba(0,0,0,.10));}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot b{color:var(--bio-ink-2);font-weight:500}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot .dsh-pitwall-more{color:var(--bio-ink-2);border-radius:6px;padding:1px 5px;border:1px solid transparent}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot .dsh-pitwall-more:hover{color:var(--bio-mint-2);background:var(--bio-mint-soft);border-color:var(--bio-mint-line)}
.bio-flap{display:inline-flex;gap:1px;vertical-align:-2px}
.bio-flap span{position:relative;display:inline-block;overflow:hidden; width:8px;height:13px;line-height:13px;text-align:center; font-variant-numeric:tabular-nums;}
.bio-flap span i{position:absolute;left:0;right:0;display:block;font-style:normal;transition:transform .38s var(--bio-ease-out)}
.bio-radar{position:relative;width:64px;height:64px;flex:none;display:grid;place-items:center;color:var(--bio-ink-3)}
.bio-radar .bio-radar-grid{position:absolute;inset:0;width:100%;height:100%;opacity:.92;color:rgba(127,217,180,.55)}
.bio-radar .bio-radar-sweep{position:absolute;inset:3px;border-radius:50%;pointer-events:none; background:conic-gradient(from 0deg, rgba(127,217,180,0) 0 300deg, rgba(127,217,180,.05) 334deg, rgba(127,217,180,.16) 352deg, rgba(166,232,202,.85) 358.6deg, rgba(127,217,180,0) 360deg); -webkit-mask:radial-gradient(circle, #000 62%, transparent 100%); mask:radial-gradient(circle, #000 62%, transparent 100%); animation:bio-load 6s linear infinite; opacity:0;}
.bio-radar[data-busy="1"] .bio-radar-sweep{opacity:1}
.bio-radar .bio-blip{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px; border-radius:50%;background:var(--bio-mint);box-shadow:0 0 6px 1px rgba(127,217,180,.75);opacity:0; transform:rotate(var(--a)) translateY(calc(-1 * var(--r))); animation:bio-blip 6s linear infinite; animation-delay:var(--d);}
.bio-radar .bio-core{position:relative;z-index:2;font-size:15px;font-weight:600;line-height:1; color:var(--bio-mint);letter-spacing:-.02em;}
.bio-radar[data-tone="wait"] .bio-core{color:var(--bio-amber)}
.bio-radar[data-tone="fail"] .bio-core{color:var(--bio-rose)}
.bio-radar[data-tone="idle"] .bio-core{color:var(--bio-ink-3)}
.bio-radar .bio-core small{display:block;font-size:8px;font-weight:500;color:var(--bio-ink-3);letter-spacing:.06em;margin-top:1px}
@keyframes bio-rowslide{0%{transform:translateX(-60px);opacity:0} 12%{opacity:.9} 88%{opacity:.9} 100%{transform:translateX(400px);opacity:0}}
@keyframes bio-load{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes bio-sweep{0%{opacity:0;transform:translateX(-62%)}32%{opacity:1}100%{opacity:0;transform:translateX(62%)}}
@keyframes bio-focus{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes bio-cell{0%,100%{opacity:0}4%{opacity:.5}18%{opacity:0}100%{opacity:0}}
@keyframes bio-blip{0%{opacity:0}2%{opacity:.95}16%{opacity:0}100%{opacity:0}}
@keyframes bio-scanline{0%{transform:translateY(-46px)}100%{transform:translateY(760px)}}
@keyframes bio-ecg{0%{stroke-dashoffset:100}100%{stroke-dashoffset:-26}}
.bio-scan{position:absolute;inset:0;pointer-events:none;overflow:hidden;border-radius:inherit;opacity:0}
.bio-scan[data-on="1"]{opacity:1}
.bio-scan i{position:absolute;left:0;right:0;height:46px; background:linear-gradient(180deg, transparent, rgba(127,217,180,.05) 68%, rgba(127,217,180,.26) 94%, rgba(166,232,202,.75) 99%, transparent 100%); animation:bio-scanline 7.5s linear infinite;}
.bio-ecg{display:inline-flex;align-items:center;flex:none;color:var(--bio-mint);opacity:0;transition:opacity .3s var(--bio-ease)}
.bio-ecg[data-on="1"]{opacity:.85}
.bio-ecg path{stroke-dasharray:26 74;stroke-dashoffset:100;animation:bio-ecg 3.2s linear infinite}
.bio-holo{position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden; padding:1px;opacity:.8; -webkit-mask:linear-gradient(#000,#000) content-box, linear-gradient(#000,#000); -webkit-mask-composite:xor; mask-composite:exclude;}
.bio-holo i{position:absolute;left:-60%;top:-60%;width:220%;height:220%; background:conic-gradient(from 0deg, rgba(127,217,180,1), rgba(143,200,220,.95), rgba(190,160,230,.9), rgba(220,150,180,.85), rgba(215,180,130,.9), rgba(127,217,180,1)); animation:bio-spin 16s linear infinite;}
.bio-gloss{position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;opacity:.5}
.bio-gloss i{position:absolute;top:-40%;left:-40%;width:38%;height:180%;transform:rotate(18deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.055) 40%,rgba(255,255,255,.10) 50%,rgba(255,255,255,.055) 60%,transparent);animation:bio-gloss 12s linear infinite}
@keyframes bio-gloss{0%{transform:translateX(-40%) rotate(18deg)}55%,100%{transform:translateX(420%) rotate(18deg)}}
.bio-holo::after{content:"";position:absolute;inset:0; background:linear-gradient(180deg, rgba(255,255,255,.10), transparent 42%);}
.bio-goo{position:relative;width:56px;height:56px;flex:none;display:grid;place-items:center}
.bio-goo .bio-goo-in{position:absolute;inset:0;filter:url(#bio-goo);}
.bio-goo .bio-goo-in i{position:absolute;top:50%;left:50%;width:17px;height:17px;margin:-8.5px 0 0 -8.5px; border-radius:50%;background:var(--bio-mint);}
.bio-goo .bio-goo-in i:nth-child(1){animation:bio-drift-1 7.5s ease-in-out infinite}
.bio-goo .bio-goo-in i:nth-child(2){animation:bio-drift-2 9.2s ease-in-out infinite;background:var(--bio-mint-2)}
.bio-goo .bio-goo-in i:nth-child(3){animation:bio-drift-3 8.1s ease-in-out infinite}
.bio-goo .bio-goo-in i:nth-child(4){animation:bio-drift-4 10.4s ease-in-out infinite;opacity:.8}
.bio-goo .bio-goo-core{position:relative;z-index:2;font-size:13px;font-weight:600;color:#08120E;letter-spacing:-.02em}
.bio-aurora{position:absolute;inset:-46% -12% auto -12%;height:180px;pointer-events:none;overflow:hidden;opacity:.62}
.bio-aurora i{position:absolute;width:70%;height:120%;border-radius:50%;filter:blur(14px)}
.bio-aurora i:nth-child(1){left:-10%;background:radial-gradient(circle,rgba(127,217,180,.52),transparent 66%);animation:bio-aur-1 17s ease-in-out infinite}
.bio-aurora i:nth-child(2){right:-12%;background:radial-gradient(circle,rgba(143,205,225,.42),transparent 68%);animation:bio-aur-2 21s ease-in-out infinite}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-ttl{animation:bio-glitch 3.4s steps(1,end) infinite}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-sub b[data-tone="bad"]{animation:bio-glitch-soft 3.4s steps(1,end) infinite}
@keyframes bio-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes bio-drift-1{0%,100%{transform:translate(-11px,-6px)}50%{transform:translate(3px,-11px)}}
@keyframes bio-drift-2{0%,100%{transform:translate(10px,5px)}50%{transform:translate(-2px,9px)}}
@keyframes bio-drift-3{0%,100%{transform:translate(1px,12px)}50%{transform:translate(12px,2px)}}
@keyframes bio-drift-4{0%,100%{transform:translate(-9px,8px)}50%{transform:translate(6px,11px)}}
@keyframes bio-aur-1{0%,100%{transform:translate3d(0,0,0) scale(1)}50%{transform:translate3d(38%,6%,0) scale(1.18)}}
@keyframes bio-aur-2{0%,100%{transform:translate3d(0,0,0) scale(1.1)}50%{transform:translate3d(-34%,-4%,0) scale(.92)}}
@keyframes bio-glitch{0%,93%,100%{transform:none;text-shadow:none} 94%{transform:translateX(-1.5px);text-shadow:1.5px 0 rgba(201,138,143,.9), -1.5px 0 rgba(143,185,201,.8)} 96%{transform:translateX(1.5px);text-shadow:-1.5px 0 rgba(201,138,143,.9), 1.5px 0 rgba(143,185,201,.8)}}
@keyframes bio-glitch-soft{0%,94%,100%{opacity:1}95%{opacity:.35}97%{opacity:1}}
.bio-flap3d{display:inline-flex;gap:2px;vertical-align:-3px;perspective:120px}
.bio-flap3d span{position:relative;display:inline-block;width:9px;height:15px;line-height:15px;text-align:center; font-size:11px;font-weight:600;color:#0C1712;background:var(--bio-mint); border-radius:2px;overflow:hidden;font-variant-numeric:tabular-nums; box-shadow:inset 0 -1px 0 rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.35);}
.bio-flap3d span::after{content:"";position:absolute;left:0;right:0;top:50%;height:1px;background:rgba(0,0,0,.35);}
.bio-flap3d span.flip{animation:bio-flap .42s var(--bio-ease-out) 1}
@keyframes bio-flap{0%{transform:rotateX(0)} 50%{transform:rotateX(-88deg);opacity:.45} 51%{transform:rotateX(88deg);opacity:.45} 100%{transform:rotateX(0)}}
.bio-decode b{color:var(--bio-mint-2);font-weight:600;font-variant-numeric:tabular-nums}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"]::before, [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"]::after, [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"] .dsh-pitwall-txt::before, [data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-fresh="1"] .dsh-pitwall-txt::after, [data-skin]:not([data-skin="none"]) .dsh-pitwall-dot[data-done="1"][data-fresh="1"]::before{display:none !important}
.bio-burst,.bio-whale-state{position:absolute;inset:0;pointer-events:none;border-radius:calc(var(--bio-r-md,8px) - 1px);overflow:hidden;z-index:3}
.bio-burst i,.bio-whale-state i{position:absolute;display:block}
.bio-burst .b-star{right:12px;top:2px;width:3px;height:3px; background:#EAFBFF; box-shadow: 0 -4px #BFEFFF, 0 4px #BFEFFF, -4px 0 #BFEFFF, 4px 0 #BFEFFF; opacity:0;transform:scale(.6);filter:drop-shadow(0 0 2px rgba(159,232,255,.75)); animation:bio-crystal-star 1.15s steps(3,end) 1 forwards; animation-delay:.43s;}
.bio-burst .b-splash{left:58%;right:2px;bottom:4px;height:1px; background:linear-gradient(90deg, transparent, rgba(159,232,255,.9) 45%, rgba(143,185,201,.55) 80%, transparent); transform:scaleX(.1);opacity:0; animation:bio-whale-splash 1.1s var(--bio-ease-out) 1 forwards; animation-delay:.12s;}
.bio-burst .b-wave{left:236px;bottom:4px;width:14px;height:3px;border-radius:50%; border:1px solid rgba(159,232,255,.75); transform:scale(.3);opacity:0; animation:bio-whale-wave 1s var(--bio-ease-out) 1 forwards; animation-delay:.16s;}
.bio-burst .b-wave-2{animation-delay:.3s}
.bio-burst .b-wave-3{animation-delay:.44s}
.bio-burst .b-whale{left:2px;bottom:3px;width:26px;height:17px; opacity:0;transform:translate(0,4px) rotate(-12deg) scale(.9); animation:bio-whale-leap 1.15s cubic-bezier(.34,1.28,.64,1) 1 forwards; animation-delay:.1s; filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));}
.bio-burst .b-whale svg,.bio-whale-state .b-whale svg{display:block;width:26px;height:17px;overflow:visible}
.bio-burst .b-whale .w-body,.bio-whale-state .b-whale .w-body{fill:#EAF7FF;stroke:rgba(96,164,190,.55);stroke-width:.5}
.bio-burst .b-whale .w-tail,.bio-whale-state .b-whale .w-tail{fill:#D3ECFA}
.bio-burst .b-whale .w-fin,.bio-whale-state .b-whale .w-fin{fill:#BFE2F4}
.bio-burst .b-whale .w-eye,.bio-whale-state .b-whale .w-eye{fill:#1D3A47}
.bio-burst .b-whale{filter:drop-shadow(0 3px 5px rgba(0,0,0,.45)) drop-shadow(0 0 6px rgba(159,232,255,.35))}
.bio-burst-loop .b-whale{animation:bio-whale-loop 3.6s linear infinite}
.bio-burst-loop .b-wave{animation:bio-whale-wave-loop 3.6s linear infinite}
.bio-burst-loop .b-wave-2{animation-delay:.18s}
.bio-burst-loop .b-wave-3{animation-delay:.36s}
.bio-burst-loop .b-splash{animation:bio-whale-splash-loop 3.6s linear infinite}
@keyframes bio-whale-loop{0%{opacity:0;transform:translate(206px,11px) rotate(-20deg) scale(.78)} 3%{opacity:1} 14%{opacity:1;transform:translate(246px,-15px) rotate(-8deg) scale(1.02)} 24%{opacity:1;transform:translate(272px,-3px) rotate(8deg) scale(1)} 30%{opacity:.85;transform:translate(288px,8px) rotate(15deg) scale(.94)} 33%{opacity:0;transform:translate(296px,12px) rotate(19deg) scale(.88)} 100%{opacity:0;transform:translate(206px,11px) rotate(-20deg) scale(.78)}}
@keyframes bio-whale-wave-loop{0%{opacity:.65;transform:scale(.3)} 8%{opacity:.3} 20%{opacity:0;transform:scale(3.2)} 100%{opacity:0;transform:scale(.3)}}
@keyframes bio-whale-splash-loop{0%{opacity:0;transform:scaleX(.1)} 6%{opacity:.85} 22%{opacity:0;transform:scaleX(1)} 100%{opacity:0;transform:scaleX(.1)}}
@keyframes bio-whale-leap{0%{opacity:0;transform:translate(206px,11px) rotate(-20deg) scale(.78)} 8%{opacity:1} 42%{opacity:1;transform:translate(246px,-15px) rotate(-8deg) scale(1.02)} 72%{opacity:1;transform:translate(272px,-3px) rotate(8deg) scale(1)} 90%{opacity:.85;transform:translate(288px,8px) rotate(15deg) scale(.94)} 100%{opacity:0;transform:translate(296px,12px) rotate(19deg) scale(.88)}}
@keyframes bio-whale-leap-narrow{0%{opacity:0;transform:translate(148px,8px) rotate(-18deg) scale(.74)} 8%{opacity:1} 42%{opacity:1;transform:translate(186px,-13px) rotate(-7deg) scale(.96)} 72%{opacity:1;transform:translate(206px,-2px) rotate(7deg) scale(.94)} 90%{opacity:.8;transform:translate(220px,7px) rotate(15deg) scale(.88)} 100%{opacity:0;transform:translate(228px,11px) rotate(19deg) scale(.82)}}
@keyframes bio-whale-loop-narrow{0%{opacity:0;transform:translate(148px,8px) rotate(-18deg) scale(.74)} 3%{opacity:1} 14%{opacity:1;transform:translate(186px,-13px) rotate(-7deg) scale(.96)} 24%{opacity:1;transform:translate(206px,-2px) rotate(7deg) scale(.94)} 30%{opacity:.85;transform:translate(220px,7px) rotate(15deg) scale(.88)} 33%{opacity:0;transform:translate(228px,11px) rotate(19deg) scale(.82)} 100%{opacity:0;transform:translate(148px,8px) rotate(-18deg) scale(.74)}}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-whale{animation-name:bio-whale-leap-narrow}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-whale,[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-whale-state .b-whale{width:22px;height:14px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-whale svg,[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-whale-state .b-whale svg{width:22px;height:14px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst-loop .b-whale{animation-name:bio-whale-loop-narrow}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-wave{left:160px;width:12px}
[data-skin]:not([data-skin="none"]) .${PREFIX}-row[data-compact-w="1"] .bio-burst .b-splash{left:44%;right:2px}
@keyframes bio-whale-wave{0%{opacity:.7;transform:scale(.3)} 70%{opacity:.25} 100%{opacity:0;transform:scale(3.2)}}
@keyframes bio-whale-splash{0%{opacity:0;transform:scaleX(.1)} 25%{opacity:.9} 100%{opacity:0;transform:scaleX(1)}}
@keyframes bio-crystal-star{0%{opacity:0;transform:scale(.4) translateY(3px)} 30%{opacity:1;transform:scale(1.35) translateY(-2px)} 55%{transform:scale(1.1) translateY(-3px)} 80%{opacity:.9} 100%{opacity:0;transform:scale(.9) translateY(-5px)}}
.bio-clear{position:absolute;inset:0;pointer-events:none;border-radius:calc(var(--bio-r-md,8px) - 1px);overflow:hidden;z-index:2}
.bio-clear i{position:absolute;top:-30%;bottom:-30%;left:-46%;width:42%; transform:skewX(-18deg); translate:0 0; background:linear-gradient(90deg, transparent 0%, rgba(var(--bio-celebrate),.10) 26%, rgba(var(--bio-celebrate),.40) 52%, rgba(var(--bio-celebrate),.78) 74%, rgba(255,255,255,.95) 88%, transparent 100%); animation:bio-clear-sweep .72s linear 1 forwards;}
.bio-clear i::after{content:"";position:absolute;right:0;top:0;bottom:0;width:1px; background:linear-gradient(180deg, transparent, #FFFDF2 30%, #FFFDF2 70%, transparent); box-shadow:0 0 6px rgba(var(--bio-celebrate),.9);}
.bio-clear::after{content:"";position:absolute;inset:0; background:linear-gradient(90deg, rgba(var(--bio-celebrate),.16), rgba(var(--bio-celebrate),.05) 60%, transparent); opacity:0;animation:bio-clear-wash .72s var(--bio-ease-out) 1 forwards;}
@keyframes bio-clear-sweep{0%{opacity:0;translate:0 0} 6%{opacity:1} 94%{opacity:1} 100%{opacity:0;translate:357% 0}}
@keyframes bio-clear-wash{0%{opacity:0} 35%{opacity:1} 100%{opacity:0}}
.bio-ultra{position:absolute;inset:0;pointer-events:none;border-radius:calc(var(--bio-r-md,8px) - 1px);overflow:hidden;z-index:4}
.bio-ultra i{position:absolute;display:block}
.bio-ultra .u-flash{inset:0;background:#FFF7E2;opacity:0; animation:bio-u-flash .9s steps(3,end) 1 forwards;}
.bio-ultra .u-ring{left:3px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%; border:1.5px solid rgba(var(--bio-celebrate),.95);opacity:0;transform:scale(.28); animation:bio-u-ring 1.05s var(--bio-ease-out) 1 forwards;}
.bio-ultra .u-ring.r2{animation-delay:.12s;border-color:rgba(var(--bio-celebrate),.8)}
.bio-ultra .u-rays{left:3px;top:50%;width:16px;height:16px;margin-top:-8px;opacity:0; background:repeating-conic-gradient(from 0deg, rgba(var(--bio-celebrate),.95) 0 2.2deg, transparent 2.2deg 30deg); -webkit-mask:radial-gradient(circle, #000 10%, rgba(0,0,0,.6) 42%, transparent 72%); mask:radial-gradient(circle, #000 10%, rgba(0,0,0,.6) 42%, transparent 72%); animation:bio-u-rays 1.15s cubic-bezier(.16,1,.3,1) 1 forwards;}
.bio-ultra .u-bar{left:3px;top:50%;height:2px;width:100%;margin-top:-1px;opacity:0; transform-origin:0 50%;transform:scaleX(0); background:linear-gradient(90deg, #FFFFFF, rgba(var(--bio-celebrate),.85) 38%, rgba(var(--bio-celebrate),0) 88%); box-shadow:0 0 10px rgba(var(--bio-celebrate),.95); animation:bio-u-bar .58s var(--bio-ease-out) 1 forwards;}
.bio-ultra .u-neon{inset:0;border-radius:inherit;border:1px solid rgb(var(--bio-celebrate));opacity:0; box-shadow:0 0 7px rgba(var(--bio-celebrate),.6), inset 0 0 10px rgba(var(--bio-celebrate),.22); animation:bio-u-neon 1.6s steps(1,end) 1 forwards;}
.bio-ultra .u-stamp{right:36px;top:7px;width:13px;height:13px;background:rgb(var(--bio-celebrate));opacity:0; clip-path:polygon(0 52%, 16% 36%, 38% 58%, 84% 8%, 100% 24%, 38% 90%); filter:drop-shadow(0 0 4px rgba(var(--bio-celebrate),.8)); transform:scale(2.4) rotate(-14deg); animation:bio-u-stamp 1.3s cubic-bezier(.2,1.5,.3,1) .75s 1 forwards;}
.bio-ultra .bio-settle{position:absolute;right:7px;bottom:3px;display:flex;align-items:baseline;gap:2px; font-size:9.5px;line-height:1.1;white-space:nowrap;text-align:right; color:rgb(var(--bio-celebrate)); text-shadow:0 0 5px rgba(var(--bio-celebrate),.5); opacity:1; animation:bio-settle-rise .5s var(--bio-ease-out) 1; z-index:3;}
@keyframes bio-settle-rise{0%{transform:translateY(8px) scale(.92)} 60%{transform:translateY(-1px) scale(1.02)} 100%{transform:translateY(0) scale(1)}}
.bio-ultra .bio-settle i{position:static;display:inline; font-style:normal;font-size:8px;opacity:.6;letter-spacing:.04em;}
.bio-settle-s{display:inline;font-size:8px;opacity:.55;color:rgb(var(--bio-celebrate)); margin-left:1px;letter-spacing:.02em;}
.bio-settle-lite{position:absolute;right:7px;bottom:3px;display:flex;align-items:baseline;gap:2px; font-size:9.5px;line-height:1.1;white-space:nowrap;text-align:right; color:rgb(var(--bio-celebrate));animation:none;opacity:1;}
.bio-settle-lite i{position:static;display:inline;font-style:normal;font-size:8px;opacity:.6}
.dsh-pitwall-row[data-settle="1"] .dsh-pitwall-tok{opacity:0;}
@keyframes bio-settle-in{0%{opacity:0;transform:translateY(7px) scale(.9)} 14%{opacity:1;transform:translateY(-1px) scale(1.03)} 22%{transform:translateY(0) scale(1)} 74%{opacity:1} 100%{opacity:0;transform:translateY(-4px)}}
@keyframes bio-u-flash{0%{opacity:0} 5%{opacity:.26} 11%{opacity:0} 17%{opacity:.13} 26%,100%{opacity:0}}
@keyframes bio-u-ring{0%{opacity:.95;transform:scale(.28)} 60%{opacity:.55} 100%{opacity:0;transform:scale(7)}}
@keyframes bio-u-rays{0%{opacity:0;transform:rotate(-10deg) scale(.24)} 16%{opacity:1} 100%{opacity:0;transform:rotate(28deg) scale(2)}}
@keyframes bio-u-bar{0%{opacity:0;transform:scaleX(0)} 9%{opacity:1} 100%{opacity:0;transform:scaleX(1.02)}}
@keyframes bio-u-neon{0%{opacity:0} 5%{opacity:1} 9%{opacity:0} 13%{opacity:1} 17%{opacity:.15} 22%{opacity:1} 62%{opacity:.85} 100%{opacity:0}}
@keyframes bio-u-stamp{0%{opacity:0;transform:scale(2.4) rotate(-14deg)} 55%{opacity:1;transform:scale(.9) rotate(2deg)} 76%{transform:scale(1) rotate(0)} 100%{opacity:0;transform:scale(1) rotate(0)}}
.bio-panel-flash{position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:6; background:radial-gradient(85% 70% at 50% 45%, rgba(var(--bio-celebrate),.72), rgba(var(--bio-celebrate),.34) 55%, rgba(var(--bio-celebrate),0) 85%); opacity:0;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card[data-panel-flash="1"] .bio-panel-flash{animation:bio-panel-flash .52s linear 1 forwards;}
@keyframes bio-panel-flash{0%{opacity:0} 6%{opacity:.21} 18%{opacity:.05} 30%{opacity:.12} 46%,100%{opacity:0}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="run"] u{background:var(--bio-mint) !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="wait"] u{background:var(--bio-amber) !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="fail"] u{background:var(--bio-rose) !important}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-group[data-phase="done"] u{background:var(--bio-cyan) !important}
[data-skin="cyber"] .bio-ultra .u-stamp{background:#A7E8FF;filter:none; box-shadow:0 0 7px rgba(167,232,255,.85); clip-path:polygon(0 0,100% 0,100% 34%,84% 34%,84% 66%,100% 66%,100% 100%,0 100%,0 66%,16% 66%,16% 34%,0 34%);}
[data-skin="cyber"] .dsh-pitwall-row[data-phase="wait"]::before{content:"";position:absolute;inset:3px;pointer-events:none;border-radius:inherit; background: linear-gradient(90deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left top / 6px 1px no-repeat, linear-gradient(180deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left top / 1px 6px no-repeat, linear-gradient(270deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right top / 6px 1px no-repeat, linear-gradient(180deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right top / 1px 6px no-repeat, linear-gradient(90deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left bottom / 6px 1px no-repeat, linear-gradient(0deg, rgba(111,211,242,.55) 0 6px, transparent 6px) left bottom / 1px 6px no-repeat, linear-gradient(270deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right bottom / 6px 1px no-repeat, linear-gradient(0deg, rgba(111,211,242,.55) 0 6px, transparent 6px) right bottom / 1px 6px no-repeat;}
[data-skin="cyber"] .dsh-pitwall-row[data-phase="wait"]::after{content:"";position:absolute;top:0;bottom:0;left:0;width:26%;pointer-events:none; background:linear-gradient(90deg, transparent, rgba(167,232,255,.16) 62%, rgba(167,232,255,.5) 96%, transparent); -webkit-mask:linear-gradient(90deg, transparent, #000 30%, #000 92%, transparent); mask:linear-gradient(90deg, transparent, #000 30%, #000 92%, transparent); animation:bio-cyber-sweep 3.2s steps(24,end) infinite; opacity:.9;}
@keyframes bio-cyber-sweep{0%{transform:translateX(-50%)} 100%{transform:translateX(50%)}}
[data-skin="cyber"] .dsh-pitwall-row[data-phase="run"] > .bio-rowbeam{opacity:1; background:linear-gradient(90deg, rgba(111,211,242,.45), rgba(167,232,255,.95) 32%, rgba(111,211,242,.55) 62%, rgba(167,232,255,.85)); animation:bio-cyber-hum 2.2s steps(1,end) infinite;}
[data-skin="cyber"] .bio-rowbeam i{display:none}
@keyframes bio-cyber-hum{0%,100%{opacity:.32} 5%{opacity:.92} 9%{opacity:.4} 13%{opacity:1} 22%{opacity:.36} 38%{opacity:.82} 43%{opacity:.32} 60%{opacity:.7} 64%{opacity:.34}}
[data-skin="cyber"] .bio-ultra .u-rays, [data-skin="cyber"] .bio-ultra .u-ring, [data-skin="cyber"] .bio-ultra .u-bar, [data-skin="cyber"] .bio-ultra .u-neon{display:none}
[data-skin="cyber"] .bio-ultra::before{content:"";position:absolute;top:0;bottom:0;left:0;width:36%; background:repeating-linear-gradient(90deg, rgba(167,232,255,.92) 0 1px, rgba(111,211,242,.35) 1px 2px, transparent 2px 6px); -webkit-mask-image:linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent); mask-image:linear-gradient(90deg, transparent, #000 26%, #000 74%, transparent); opacity:0; animation:bio-cyber-stream 1.05s linear 1 forwards;}
[data-skin="cyber"] .bio-ultra::after{content:"";position:absolute;left:0;right:0;top:50%;height:1px; transform:translateY(-50%) scaleX(.2);transform-origin:50% 50%; background:linear-gradient(90deg, transparent, rgba(167,232,255,.95), transparent); opacity:0; animation:bio-cyber-scanbar .92s steps(4,end) 1 forwards;}
@keyframes bio-cyber-stream{0%{opacity:0;transform:translateX(-100%)} 9%{opacity:1} 86%{opacity:1} 100%{opacity:0;transform:translateX(280%)}}
@keyframes bio-cyber-scanbar{0%{opacity:0;transform:translateY(-50%) scaleX(.2)} 24%{opacity:1;transform:translateY(-50%) scaleX(1)} 62%{opacity:.7;transform:translateY(-50%) scaleX(1)} 100%{opacity:0;transform:translateY(-50%) scaleX(1)}}
[data-skin]:not([data-skin="none"]) .bio-fliptok-swap{animation:bio-fliptok-swap .34s var(--bio-ease-out) 1 both;}
@keyframes bio-fliptok-swap{from{opacity:.35;transform:translateY(28%)} to{opacity:1;transform:translateY(0)}}
[data-skin="cyber"] .bio-railscan{position:absolute;left:50%;top:6px;width:34px;height:34px;margin-left:-17px; pointer-events:none;z-index:1;opacity:.5; border:1px solid rgba(111,211,242,.28); background: linear-gradient(90deg, rgba(167,232,255,.55) 0 6px, transparent 6px calc(100% - 6px), rgba(167,232,255,.55) calc(100% - 6px)) top left / 100% 1px no-repeat, linear-gradient(90deg, rgba(167,232,255,.55) 0 6px, transparent 6px calc(100% - 6px), rgba(167,232,255,.55) calc(100% - 6px)) bottom left / 100% 1px no-repeat;}
[data-skin="cyber"] .bio-railscan i{position:absolute;left:0;right:0;top:0;height:1px; background:linear-gradient(90deg, transparent, rgba(167,232,255,.95), transparent); animation:bio-railscan 2.4s linear infinite;}
@keyframes bio-railscan{0%{transform:translateY(0);opacity:.2} 12%{opacity:1} 88%{opacity:1} 100%{transform:translateY(32px);opacity:.2}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat{cursor:pointer}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot{display:inline-block;width:5px;height:5px;margin-right:3px;border-radius:50%; background:var(--bio-mint);vertical-align:middle;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot[data-mode="wait"]{background:var(--bio-amber)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot[data-mode="run"]{background:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode-dot[data-mode="fail"]{background:var(--bio-rose)}[data-skin]:not([data-skin="none"]) .dsh-pitwall-railmode{display:block;margin-top:2px;font-size:8px;line-height:1;font-style:normal; letter-spacing:.04em;opacity:1;color:var(--bio-ink-2);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat:hover .dsh-pitwall-railmode{opacity:.9}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-jump="1"]{box-shadow:inset 0 0 0 2px rgba(var(--bio-celebrate),.85), 0 0 14px rgba(var(--bio-celebrate),.35);}
[data-mode="compact"] .dsh-pitwall-tok, [data-mode="compact"] .dsh-pitwall-todaybtn, [data-mode="compact"] .dsh-pitwall-periodbtn, [data-mode="compact"] .dsh-pitwall-fold{display:none;}
[data-mode="compact"] .dsh-pitwall-foot{gap:6px}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat::after{content:'';position:absolute;inset:-4px;border-radius:10px; border:1px solid rgba(127,217,180,.55);pointer-events:none;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat[data-wait-lv="1"]::after{animation:dsh-pitwall-rail-need-1 2.6s var(--bio-ease) infinite;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat[data-wait-lv="2"]::after{animation:dsh-pitwall-rail-need-2 1.3s var(--bio-ease) infinite;}
@keyframes dsh-pitwall-rail-need-1{0%{opacity:.30;transform:scale(.96)} 50%{opacity:.62;transform:scale(1.02)} 100%{opacity:.30;transform:scale(.96)}}
@keyframes dsh-pitwall-rail-need-2{0%{opacity:.38;transform:scale(.94)} 45%{opacity:.92;transform:scale(1.06)} 100%{opacity:.38;transform:scale(.94)}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-card{position:relative}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center; background:rgba(6,10,8,.62);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-panel{min-width:230px;max-width:88%;padding:12px 14px 14px;border-radius:10px; background:rgba(16,24,20,.96);box-shadow:inset 0 0 0 1px rgba(127,217,180,.22),0 10px 30px rgba(0,0,0,.5);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-head{display:flex;align-items:center;justify-content:space-between; font-size:11px;font-weight:600;color:var(--bio-mint);margin-bottom:8px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-x{background:none;border:0;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px;opacity:.7;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-row{display:flex;align-items:center;gap:10px;padding:3px 0;font-size:11px;color:var(--bio-ink-2);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-k{min-width:62px;padding:1px 6px;border-radius:4px;text-align:center; font-family:ui-monospace,Consolas,monospace;font-size:10px; background:rgba(127,217,180,.12);color:var(--bio-mint);}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-sep{height:1px;margin:3px 6px;background:rgba(127,217,180,.14);}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-label{padding:1px 8px 2px;font-size:10px;letter-spacing:.10em;font-weight:700; color:var(--bio-ink-2,var(--bio-ink));opacity:1;text-transform:uppercase;}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button[data-danger="1"]{color:#FF8F97;font-weight:700; background:rgba(201,138,143,.20); box-shadow:inset 2px 0 0 #FF8F97;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-undo{color:var(--bio-mint);opacity:.95;font-size:9.5px;letter-spacing:.02em; box-shadow:inset 0 -1px 0 rgba(127,217,180,.45);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-undo:hover{opacity:1;color:var(--bio-mint-2)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot-break{flex:0 0 100%;height:0;margin:0;order:5;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-fold, [data-skin]:not([data-skin="none"]) .dsh-pitwall-top, [data-skin]:not([data-skin="none"]) .dsh-pitwall-jump, [data-skin]:not([data-skin="none"]) .dsh-pitwall-undo, [data-skin]:not([data-skin="none"]) .dsh-pitwall-foot .dsh-pitwall-skin{order:6;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot .dsh-pitwall-skin{flex:none;width:24px;height:24px;margin:-3px;padding:0;border-radius:5px;cursor:pointer; border:1px solid var(--bio-mint-line,rgba(127,217,180,.28)); background:var(--bio-mint-soft,rgba(127,217,180,.10)); color:var(--bio-mint,#7FD9B4);font-size:11px;line-height:1; transition:background var(--pw-dur-2) var(--pw-ease-out),color var(--pw-dur-2) var(--pw-ease-out);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot .dsh-pitwall-skin:hover{background:var(--bio-mint-soft,rgba(127,217,180,.18));color:var(--bio-mint-2,#A8E8CA);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-foot .dsh-pitwall-skin:focus-visible{outline:2px solid var(--bio-mint,#7FD9B4);outline-offset:var(--pw-focus-offset-tight);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-atgroup{color:var(--bio-mint);opacity:.62;font-size:9.5px;letter-spacing:.02em;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn{cursor:pointer;background:none;border:0;padding:0;font:inherit;color:inherit; border-radius:5px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn:hover b{color:var(--bio-mint-2)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn[data-on="1"] b{color:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-todaybtn[data-on="1"]{box-shadow:inset 0 -1px 0 var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-periodbtn{cursor:pointer;appearance:none;-webkit-appearance:none; background:transparent;border:0;box-shadow:none;padding:0 3px;margin-left:1px; font:inherit;font-size:10px;line-height:1;color:var(--bio-ink-2);opacity:.45; border-radius:4px;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-periodbtn:hover{opacity:.95;color:var(--bio-mint);background:transparent}
[data-skin]:not([data-skin="none"]) .bio-fliptok{display:inline-flex;align-items:baseline}
[data-skin]:not([data-skin="none"]) .bio-fliptok-c{display:inline-block;position:relative;overflow:hidden; height:1.05em;line-height:1.05em;vertical-align:baseline;}
[data-skin]:not([data-skin="none"]) .bio-fliptok-anim .n{display:block; animation:bio-flip-in .38s var(--bio-ease-out) 1 both;}
[data-skin]:not([data-skin="none"]) .bio-fliptok-anim .o{position:absolute;left:0;top:0;right:0; animation:bio-flip-out .38s var(--bio-ease-out) 1 both;}
@keyframes bio-flip-in{from{transform:translateY(62%)} to{transform:translateY(0)}}
@keyframes bio-flip-out{from{transform:translateY(0)} to{transform:translateY(-62%)}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg{flex:none;width:34px;height:14px;margin-left:8px; color:var(--bio-mint);opacity:.28;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg path{stroke-dasharray:100 100;stroke-dashoffset:0}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg[data-on="1"]{animation:bio-ecg-fade 1.6s var(--bio-ease-out) 1 forwards;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-ecg[data-on="1"] path{animation:bio-ecg-beat .95s var(--bio-ease-out) 1 forwards;}
@keyframes bio-ecg-beat{0%{stroke-dashoffset:100;opacity:.35} 16%{opacity:1} 100%{stroke-dashoffset:0;opacity:1}}
@keyframes bio-ecg-fade{0%{opacity:.28} 18%{opacity:1} 100%{opacity:.34}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail{position:relative}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-railstat{position:relative;z-index:2}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar{position:absolute;left:50%;top:6px;width:32px;height:32px;margin-left:-16px; pointer-events:none;z-index:1;opacity:.45;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::before, [data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::after{content:"";position:absolute;border-radius:50%;border:1px solid rgba(127,217,180,.22);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::before{inset:0}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar::after{inset:8px;border-color:rgba(127,217,180,.13)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .sweep{position:absolute;inset:0;border-radius:50%; background:conic-gradient(from 0deg, rgba(127,217,180,0) 0 248deg, rgba(127,217,180,.42) 316deg, rgba(166,232,202,.85) 356deg, rgba(127,217,180,0) 360deg); -webkit-mask:radial-gradient(farthest-side, transparent 60%, #000 66%); mask:radial-gradient(farthest-side, transparent 60%, #000 66%); animation:bio-rail-sweep 3.6s linear infinite;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .blip{position:absolute;left:50%;top:50%;width:2px;height:2px;border-radius:50%; background:var(--bio-mint);opacity:.2;}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .b1{transform:translate(-9px,-7px);animation:bio-rail-blip 4.4s ease-in-out infinite}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .b2{transform:translate(7px,-4px);animation:bio-rail-blip 4.4s ease-in-out .9s infinite}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-radar .b3{transform:translate(-3px,8px);animation:bio-rail-blip 4.4s ease-in-out 1.8s infinite}
@keyframes bio-rail-sweep{from{transform:rotate(0)} to{transform:rotate(360deg)}}
@keyframes bio-rail-blip{0%,68%,100%{opacity:.15} 72%{opacity:1} 86%{opacity:.4}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-h{display:flex;align-items:center}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-whale{flex:none;margin-right:6px;color:var(--bio-mint);opacity:.9}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-avatar{flex:none;margin-left:7px;color:var(--bio-amber);opacity:.85; display:flex;align-items:center;}
.bio-unread{position:absolute;inset:0;border-radius:calc(var(--bio-r-md,8px) - 1px);pointer-events:none; border:1px solid rgba(var(--bio-celebrate),.52); .bio-unread[data-hot="1"]{animation:bio-unread-rim 2.6s ease-in-out infinite} .bio-unread[data-hot="1"]::after{animation:bio-unread-star 2.6s steps(2,end) infinite}}
.bio-unread::after{content:"";position:absolute;right:9px;top:5px;width:2px;height:2px; border-radius:50%; background:rgb(var(--bio-celebrate)); box-shadow:0 -3px rgb(var(--bio-celebrate)), 0 3px rgb(var(--bio-celebrate)), -3px 0 rgb(var(--bio-celebrate)), 3px 0 rgb(var(--bio-celebrate)), 0 0 5px rgba(var(--bio-celebrate),.75);}
@keyframes bio-unread-rim{0%,100%{opacity:.42} 50%{opacity:1}}
@keyframes bio-unread-star{0%,62%{opacity:1} 63%,100%{opacity:.32}}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:focus-visible, [data-skin]:not([data-skin="none"]) .dsh-pitwall-card:focus-visible, [data-skin]:not([data-skin="none"]) .dsh-pitwall-seg button:focus-visible, [data-skin]:not([data-skin="none"]) .dsh-pitwall-x:focus-visible, [data-skin]:not([data-skin="none"]) .dsh-pitwall-dock:focus-visible, [data-skin]:not([data-skin="none"]) .dsh-pitwall-rail:focus-visible{outline-color:var(--bio-mint)}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-pxload{width:15px;height:15px;}
.dsh-pitwall-node, .dsh-pitwall-node *, .dsh-pitwall-menu, .dsh-pitwall-menu *{box-sizing:border-box}
[data-skin="deepseek"]:not([data-skin="none"]){--bio-void:#151517; --bio-surface:rgba(35,35,36,.86); --bio-surface-2:rgba(33,33,35,.86); --bio-menu-bg:#232324; --bio-well:rgba(44,44,46,.62); --bio-row:rgba(255,255,255,.035); --bio-row-hover:rgba(255,255,255,.07); --bio-hair:rgba(255,255,255,.06); --bio-hair-2:rgba(255,255,255,.12); --bio-ink:#F9FAFB; --bio-ink-2:#CFD3D6; --bio-ink-3:#ADB2B8; --bio-mint:#7AAAFF; --bio-mint-2:#9BB8FF; --bio-mint-soft:rgba(122,170,255,.14); --bio-mint-line:rgba(122,170,255,.36); --bio-mint-ring:rgba(122,170,255,.28); --bio-amber:#E0B466; --bio-rose:#D98A96; --bio-cyan:#8FB9C9; --bio-amber-ring:rgba(224,180,102,.30); --bio-rose-ring:rgba(217,138,150,.30); --bio-cyan-ring:rgba(143,185,201,.30); --bio-r-lg:14px; --bio-r-md:10px; --bio-r-sm:6px; --bio-celebrate:122,170,255;}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card, [data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail{background:radial-gradient(110% 40% at 50% 0%,rgba(122,170,255,.07),transparent 60%),linear-gradient(180deg,var(--dsw-alias-bg-layer-1,#232324) 0%,var(--dsw-alias-card-fill,#fff) 48%,var(--dsw-alias-bg-base,#151517) 100%); border-color:var(--dsw-alias-border-l2,rgba(255,255,255,.12)); box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 1px 2px rgba(0,0,0,.28),0 12px 32px rgba(0,0,0,.34);}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background: url("data:image/svg+xml;base64,PHN2ZyBmaWxsPScjN0FBQUZGJyBmaWxsLW9wYWNpdHk9Jy4xOCcgdmlld0JveD0iMCAwIDI0IDI0IiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxwYXRoIGQ9Ik0yMy43NDggNC40ODJjLS4yNTQtLjEyNC0uMzY0LjExMy0uNTEyLjIzNC0uMDUxLjAzOS0uMDk0LjA5LS4xMzcuMTM2LS4zNzIuMzk3LS44MDYuNjU3LTEuMzczLjYyNi0uODI5LS4wNDYtMS41MzcuMjE0LTIuMTYzLjg0OC0uMTMzLS43ODItLjU3NS0xLjI0OC0xLjI0Ny0xLjU0OC0uMzUyLS4xNTYtLjcwOC0uMzExLS45NTUtLjY1LS4xNzItLjI0MS0uMjE5LS41MS0uMzA1LS43NzQtLjA1NS0uMTYtLjExLS4zMjMtLjI5My0uMzUtLjItLjAzMS0uMjc4LjEzNi0uMzU2LjI3Ni0uMzEzLjU3Mi0uNDM0IDEuMjAyLS40MjIgMS44NC4wMjcgMS40MzYuNjMzIDIuNTggMS44MzggMy4zOTMuMTM3LjA5My4xNzIuMTg3LjEyOS4zMjMtLjA4Mi4yOC0uMTguNTUyLS4yNjYuODMzLS4wNTUuMTc5LS4xMzcuMjE3LS4zMjkuMTRhNS41MjYgNS41MjYgMCAwMS0xLjczNi0xLjE4Yy0uODU3LS44MjgtMS42MzEtMS43NDItMi41OTctMi40NThhMTEuMzY1IDExLjM2NSAwIDAwLS42ODktLjQ3MWMtLjk4NS0uOTU3LjEzLTEuNzQzLjM4OC0xLjgzNi4yNy0uMDk4LjA5My0uNDMyLS43NzktLjQyOC0uODcyLjAwNC0xLjY3LjI5NS0yLjY4Ny42ODRhMy4wNTUgMy4wNTUgMCAwMS0uNDY1LjEzNyA5LjU5NyA5LjU5NyAwIDAwLTIuODgzLS4xMDJjLTEuODg1LjIxLTMuMzkgMS4xMDItNC40OTcgMi42MjNDLjA4MiA4LjYwNi0uMjMxIDEwLjY4NC4xNTIgMTIuODVjLjQwMyAyLjI4NCAxLjU2OSA0LjE3NSAzLjM2IDUuNjUzIDEuODU4IDEuNTMzIDMuOTk3IDIuMjg0IDYuNDM4IDIuMTQgMS40ODItLjA4NSAzLjEzMy0uMjg0IDQuOTk0LTEuODYuNDcuMjM0Ljk2Mi4zMjcgMS43OC4zOTcuNjMuMDU5IDEuMjM2LS4wMyAxLjcwNS0uMTI4LjczNS0uMTU2LjY4NC0uODM3LjQxOS0uOTYxLTIuMTU1LTEuMDA0LTEuNjgyLS41OTUtMi4xMTMtLjkyNiAxLjA5Ni0xLjI5NiAyLjc0Ni0yLjY0MiAzLjM5Mi03LjAwMy4wNS0uMzQ3LjAwNy0uNTY1IDAtLjg0NS0uMDA0LS4xNy4wMzUtLjIzNy4yMy0uMjU2YTQuMTczIDQuMTczIDAgMDAxLjU0NS0uNDc1YzEuMzk2LS43NjMgMS45Ni0yLjAxNSAyLjA5My0zLjUxNy4wMi0uMjMtLjAwNC0uNDY3LS4yNDctLjU4OHpNMTEuNTgxIDE4Yy0yLjA4OS0xLjY0Mi0zLjEwMi0yLjE4My0zLjUyLTIuMTYtLjM5Mi4wMjQtLjMyMS40NzEtLjIzNS43NjMuMDkuMjg4LjIwNy40ODYuMzcxLjczOS4xMTQuMTY3LjE5Mi40MTYtLjExMy42MDMtLjY3My40MTYtMS44NDItLjE0LTEuODk3LS4xNjctMS4zNjEtLjgwMi0yLjUtMS44Ni0zLjMwMS0zLjMwNy0uNzc0LTEuMzkzLTEuMjI0LTIuODg3LTEuMjk4LTQuNDgyLS4wMi0uMzg2LjA5My0uNTIyLjQ3Ny0uNTkyYTQuNjk2IDQuNjk2IDAgMDExLjUyOS0uMDM5YzIuMTMyLjMxMiAzLjk0NiAxLjI2NSA1LjQ2OCAyLjc3NC44NjguODYgMS41MjUgMS44ODcgMi4yMDIgMi44OTEuNzIgMS4wNjYgMS40OTQgMi4wODIgMi40OCAyLjkxNC4zNDguMjkyLjYyNS41MTQuODkxLjY3Ny0uODAyLjA5LTIuMTQuMTEtMy4wNTQtLjYxNHptMS02LjQ0YS4zMDYuMzA2IDAgMDEuNDE1LS4yODcuMzAyLjMwMiAwIDAxLjIuMjg4LjMwNi4zMDYgMCAwMS0uMzEuMzA3LjMwMy4zMDMgMCAwMS0uMzA0LS4zMDh6bTMuMTEgMS41OTZjLS4yLjA4MS0uMzk5LjE1MS0uNTkuMTZhMS4yNDUgMS4yNDUgMCAwMS0uNzk4LS4yNTRjLS4yNzQtLjIzLS40Ny0uMzU4LS41NTItLjc1OGExLjczIDEuNzMgMCAwMS4wMTYtLjU4OGMuMDctLjMyNy0uMDA4LS41MzctLjIzOS0uNzI3LS4xODctLjE1Ni0uNDI2LS4xOTktLjY4OC0uMTk5YS41NTkuNTU5IDAgMDEtLjI1NC0uMDc4Yy0uMTEtLjA1NC0uMi0uMTktLjExNC0uMzU4LjAyOC0uMDU0LjE2LS4xODYuMTkyLS4yMS4zNTYtLjIwMi43NjctLjEzNiAxLjE0Ni4wMTYuMzUyLjE0NC42MTguNDA4IDEuMDAxLjc4Mi4zOTEuNDUxLjQ2Mi41NzYuNjg1LjkxNC4xNzYuMjY1LjMzNi41MzcuNDQ1Ljg0OC4wNjcuMTk1LS4wMTkuMzU0LS4yNS40NTJ6IiBmaWxsPSIjN0FBQUZGIj48L3BhdGg+PC9zdmc+") right -10px bottom -6px/120px 120px no-repeat, linear-gradient(90deg,transparent,var(--dsw-alias-link,#7AAAFF) 50%,transparent) top/100% 1px no-repeat; opacity:.55;}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail::before{display:none;background:linear-gradient(90deg,transparent,var(--dsw-alias-link,#7AAAFF) 50%,transparent) top/100% 1px no-repeat}
[data-skin="deepseek"]:not([data-skin="none"]) .bio-brand::after{display:none}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"]{background:var(--bio-mint-soft); box-shadow:inset 2px 0 0 var(--bio-mint); border-color:var(--bio-mint-line);}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"] .dsh-pitwall-ttl{color:var(--ws-title,var(--bio-ink))}
[data-skin]:not([data-skin="none"]) .dsh-pitwall-row[data-cur="1"] .dsh-pitwall-tok{color:var(--bio-ink-2)}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-body{--pw-scroll-thumb:rgba(255,255,255,.18);--pw-scroll-thumb-hover:rgba(255,255,255,.34);}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card ::selection{background:rgba(122,170,255,.28);color:var(--dsw-alias-label-primary,#222);}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-menu{background:var(--dsw-alias-bg-layer-1,#232324);border-color:var(--dsw-alias-border-l2,rgba(255,255,255,.12)); box-shadow:0 12px 32px rgba(0,0,0,.35),0 2px 6px rgba(0,0,0,.22);}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-head{border-bottom-color:var(--dsw-alias-border-l1,rgba(255,255,255,.06)); background:transparent;}
[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-search input{background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='%237AAAFF' stroke-width='1.5' stroke-linecap='round'><path d='M7 3.4v5a5 5 0 0 0 10 0v-5'/><path d='M12 13.4v7.2'/><circle cx='12' cy='10.4' r='.9'/></svg>");}
[data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-rail::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background:radial-gradient(circle at 1px 1px,rgba(127,217,180,.11) 1px,transparent 1.6px) 0 0/18px 18px; -webkit-mask-image:linear-gradient(180deg,transparent 0%,#000 24%,#000 76%,transparent 100%); mask-image:linear-gradient(180deg,transparent 0%,#000 24%,#000 76%,transparent 100%);}
[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background: repeating-linear-gradient(112deg,transparent 0 26px,rgba(127,227,180,.045) 26px 27px), radial-gradient(70% 50% at 78% 18%,rgba(127,227,180,.06),transparent 62%);}
/* SKIN:END */ /* SKIN:END */ [data-skin="safety"]:not([data-skin="none"]){--bio-void:#070A08; --bio-surface:rgba(24,31,24,.88); --bio-surface-2:rgba(16,22,17,.84); --bio-menu-bg:#161D16; --bio-well:rgba(9,13,10,.66); --bio-row:rgba(201,226,101,.045); --bio-row-hover:rgba(201,226,101,.085); --bio-hair:rgba(196,214,160,.10); --bio-hair-2:rgba(196,214,160,.20); --bio-ink:#EDF2E2; --bio-ink-2:#A7B29A; --bio-ink-3:#8F9A83; --bio-mint:#C9E265; --bio-mint-2:#E2F39C; --bio-mint-soft:rgba(201,226,101,.13); --bio-mint-line:rgba(201,226,101,.30); --bio-mint-ring:rgba(201,226,101,.34); --bio-amber:#DFAE5C; --bio-rose:#D98A8F; --bio-cyan:#8FC9E8; --bio-amber-ring:rgba(223,174,92,.32); --bio-rose-ring:rgba(217,138,143,.32); --bio-cyan-ring:rgba(143,201,232,.32); --bio-r-lg:10px; --bio-r-md:7px; --bio-r-sm:5px; --bio-celebrate:201,226,101;}
[data-skin="patina"]:not([data-skin="none"]){--bio-void:#0B0906; --bio-surface:rgba(38,31,24,.88); --bio-surface-2:rgba(26,21,16,.84); --bio-menu-bg:#231C15; --bio-well:rgba(14,11,8,.66); --bio-row:rgba(205,160,120,.05); --bio-row-hover:rgba(205,160,120,.09); --bio-hair:rgba(205,170,135,.12); --bio-hair-2:rgba(205,170,135,.22); --bio-ink:#EFE7DA; --bio-ink-2:#AC9F8E; --bio-ink-3:#A09281; --bio-mint:#6FBFA8; --bio-mint-2:#9BDCC7; --bio-mint-soft:rgba(111,191,168,.12); --bio-mint-line:rgba(111,191,168,.28); --bio-mint-ring:rgba(111,191,168,.34); --bio-amber:#D6A562; --bio-rose:#C98A8F; --bio-cyan:#8FB9C9; --bio-amber-ring:rgba(214,165,98,.32); --bio-rose-ring:rgba(201,138,143,.32); --bio-cyan-ring:rgba(143,185,201,.32); --bio-r-lg:12px; --bio-r-md:8px; --bio-r-sm:6px; --bio-celebrate:111,191,168;}
[data-skin="night"]:not([data-skin="none"]){--bio-void:#05070C; --bio-surface:rgba(19,26,40,.88); --bio-surface-2:rgba(12,17,28,.84); --bio-menu-bg:#0F1522; --bio-well:rgba(7,10,17,.66); --bio-row:rgba(230,184,107,.04); --bio-row-hover:rgba(230,184,107,.082); --bio-hair:rgba(160,180,215,.10); --bio-hair-2:rgba(160,180,215,.19); --bio-ink:#E8EEF8; --bio-ink-2:#9FADC4; --bio-ink-3:#8A9CC0; --bio-mint:#E6B86B; --bio-mint-2:#F4D79E; --bio-mint-soft:rgba(230,184,107,.12); --bio-mint-line:rgba(230,184,107,.30); --bio-mint-ring:rgba(230,184,107,.34); --bio-amber:#E08A4F; --bio-rose:#D98A9C; --bio-cyan:#8FC9E8; --bio-amber-ring:rgba(224,138,79,.32); --bio-rose-ring:rgba(217,138,156,.32); --bio-cyan-ring:rgba(143,201,232,.32); --bio-r-lg:14px; --bio-r-md:10px; --bio-r-sm:7px; --bio-celebrate:230,184,107;}
[data-skin="indigo"]:not([data-skin="none"]){--bio-void:#070A12; --bio-surface:rgba(22,30,48,.88); --bio-surface-2:rgba(14,20,35,.84); --bio-menu-bg:#121A2C; --bio-well:rgba(8,12,22,.66); --bio-row:rgba(143,180,240,.045); --bio-row-hover:rgba(143,180,240,.085); --bio-hair:rgba(150,175,220,.10); --bio-hair-2:rgba(150,175,220,.19); --bio-ink:#E8EEFA; --bio-ink-2:#9CAAC6; --bio-ink-3:#8A9CC0; --bio-mint:#8FB4F0; --bio-mint-2:#B9D2FA; --bio-mint-soft:rgba(143,180,240,.12); --bio-mint-line:rgba(143,180,240,.28); --bio-mint-ring:rgba(143,180,240,.32); --bio-amber:#D9AE6A; --bio-rose:#D98A9C; --bio-cyan:#8FC9E8; --bio-amber-ring:rgba(217,174,106,.32); --bio-rose-ring:rgba(217,138,156,.32); --bio-cyan-ring:rgba(143,201,232,.32); --bio-r-lg:12px; --bio-r-md:9px; --bio-r-sm:6px; --bio-celebrate:143,180,240;}
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail{background:linear-gradient(180deg,rgb(38,46,37) 0%,rgb(24,30,24) 44%,rgb(14,18,15) 100%); box-shadow:inset 0 2px 0 rgba(201,226,101,.55),inset 0 1px 0 rgba(255,255,255,.08),0 26px 70px -34px rgba(0,0,0,.88);}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail{background:linear-gradient(180deg,rgb(48,41,33) 0%,rgb(28,24,19) 46%,rgb(15,13,11) 100%); box-shadow:inset 0 0 0 1px rgba(184,115,51,.24),inset 0 1px 0 rgba(255,214,170,.10),0 26px 70px -34px rgba(0,0,0,.90);}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail{background:linear-gradient(180deg,rgb(21,29,46) 0%,rgb(12,17,29) 48%,rgb(7,10,17) 100%); box-shadow:inset 0 1px 0 rgba(255,230,190,.08),inset 0 0 0 1px rgba(160,180,215,.06),0 26px 70px -34px rgba(0,0,0,.92);}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card,[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail{background:linear-gradient(180deg,rgb(25,34,55) 0%,rgb(14,20,35) 48%,rgb(8,12,21) 100%); box-shadow:inset 0 0 0 1px rgba(143,180,240,.10),inset 0 1px 0 rgba(200,220,255,.08),0 26px 70px -34px rgba(0,0,0,.90);}
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background:linear-gradient(90deg,transparent 0%,rgba(201,226,101,.10) 50%,transparent 100%) top/100% 1px no-repeat, radial-gradient(120% 55% at 50% 0%,rgba(201,226,101,.07),transparent 62%);}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background:linear-gradient(180deg,transparent 0%,rgba(184,115,51,.30) 32%,rgba(111,191,168,.24) 72%,transparent 100%) left/1px 100% no-repeat, radial-gradient(90% 52% at 0% 0%,rgba(184,115,51,.14),transparent 62%);}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background:radial-gradient(100% 44% at 50% 0%,rgba(230,184,107,.10),transparent 64%), linear-gradient(90deg,transparent 0%,rgba(143,185,232,.20) 50%,transparent 100%) bottom/100% 1px no-repeat;}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before,[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:0; background:linear-gradient(115deg,rgba(185,210,250,.075) 0%,transparent 38%), radial-gradient(90% 50% at 100% 0%,rgba(143,180,240,.08),transparent 60%);}
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: repeating-linear-gradient(135deg,rgba(201,226,101,.55) 0 5px,rgba(11,14,10,.55) 5px 10px) top/100% 3px no-repeat, linear-gradient(90deg,transparent 0%,rgba(201,226,101,.12) 50%,transparent 100%) top/100% 1px no-repeat, radial-gradient(120% 55% at 50% 0%,rgba(201,226,101,.08),transparent 62%);}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: radial-gradient(38% 26% at 18% 26%,rgba(184,115,51,.15),transparent 68%), radial-gradient(32% 24% at 82% 78%,rgba(111,191,168,.12),transparent 70%), linear-gradient(180deg,transparent 0%,rgba(184,115,51,.34) 30%,rgba(111,191,168,.28) 72%,transparent 100%) left/1px 100% no-repeat, radial-gradient(90% 52% at 0% 0%,rgba(184,115,51,.15),transparent 62%);}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: radial-gradient(circle at 18% 24%,rgba(255,255,255,.16) 0 1px,transparent 1.6px) 0 0/86px 74px, radial-gradient(circle at 72% 16%,rgba(230,184,107,.20) 0 1px,transparent 1.6px) 0 0/120px 96px, radial-gradient(100% 44% at 50% 0%,rgba(230,184,107,.11),transparent 64%), linear-gradient(90deg,transparent 0%,rgba(143,185,232,.26) 50%,transparent 100%) bottom/100% 1px no-repeat;}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: linear-gradient(rgba(143,180,240,.055) 1px,transparent 1px) 0 0/26px 26px, linear-gradient(90deg,rgba(143,180,240,.055) 1px,transparent 1px) 0 0/26px 26px, linear-gradient(115deg,rgba(185,210,250,.09) 0%,transparent 38%), radial-gradient(90% 50% at 100% 0%,rgba(143,180,240,.09),transparent 60%);}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]){background:var(--bio-menu-bg,var(--bio-void,#101713));color:var(--bio-ink);border-color:var(--bio-hair)}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) > button{color:var(--bio-ink)}
.dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-label{color:var(--bio-ink-2,var(--bio-ink))}
/* SKIN:END */ body[data-ds-dark-theme] [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card, body[data-ds-dark-theme] [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail, html[style*="color-scheme: dark"] body [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card, html[style*="color-scheme: dark"] body [data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail{background:linear-gradient(180deg,rgb(22,52,38) 0%,rgb(13,33,24) 46%,rgb(7,19,14) 100%)!important;}
body[data-ds-dark-theme] [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-card, body[data-ds-dark-theme] [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-rail, html[style*="color-scheme: dark"] body [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-card, html[style*="color-scheme: dark"] body [data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-rail{background:linear-gradient(180deg,rgb(10,19,36) 0%,rgb(5,10,21) 52%,rgb(2,5,12) 100%)!important;}
/* SKIN:END */ [data-skin]:not([data-skin="none"])[data-hour="night"]{--bio-void:#040706; --bio-surface:rgba(14,20,17,.82); --bio-surface-2:rgba(9,14,12,.78); --bio-well:rgba(5,8,7,.62); --bio-row:rgba(150,210,185,.022); --bio-hair:rgba(160,198,182,.07); --bio-hair-2:rgba(160,198,182,.12);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) {--bio-void:#FFFFFF; --bio-surface:rgba(255,255,255,.96); --bio-surface-2:rgba(247,250,255,.97); --bio-menu-bg:#FFFFFF; --bio-well:rgba(236,242,252,.96); --bio-row:rgba(24,45,90,.035); --bio-row-hover:rgba(24,45,90,.07); --bio-hair:rgba(24,45,90,.12); --bio-hair-2:rgba(24,45,90,.20); --bio-ink:#16213A; --bio-ink-2:#3E4C66; --bio-ink-3:#56657F; --bio-mint:#1F5FD0; --bio-mint-2:#3B79E6; --bio-mint-soft:rgba(31,95,208,.10); --bio-mint-line:rgba(31,95,208,.28); --bio-mint-ring:rgba(31,95,208,.26); --bio-amber:#8A5A18; --bio-rose:#9C3F53; --bio-cyan:#2B6480; --bio-amber-ring:rgba(138,90,24,.24); --bio-rose-ring:rgba(156,63,83,.24); --bio-cyan-ring:rgba(43,100,128,.24); --bio-celebrate:31,95,208;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]) {--bio-mint:#16765C; --bio-mint-2:#2A8A6C; --bio-mint-soft:rgba(22,118,92,.10); --bio-mint-line:rgba(22,118,92,.28); --bio-celebrate:22,118,92;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) {--bio-mint:#0E7A63; --bio-mint-2:#2A9478; --bio-mint-soft:rgba(14,122,99,.10); --bio-mint-line:rgba(14,122,99,.28); --bio-celebrate:14,122,99;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) {--bio-mint:#0B6E97; --bio-mint-2:#2A88B0; --bio-mint-soft:rgba(11,110,151,.10); --bio-mint-line:rgba(11,110,151,.28); --bio-celebrate:11,110,151;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) {--bio-void:#F4F6FB; --bio-surface:rgba(251,252,255,.84); --bio-surface-2:rgba(246,249,254,.92); --bio-menu-bg:#FBFCFF; --bio-well:rgba(238,241,249,.78); --bio-row:rgba(30,35,46,.035); --bio-row-hover:rgba(30,35,46,.06); --bio-hair:rgba(30,35,46,.08); --bio-hair-2:rgba(30,35,46,.14); --bio-ink:#1E232E; --bio-ink-2:#4F5562; --bio-ink-3:#646974; --bio-mint:#3B5EAE; --bio-mint-2:#5686FE; --bio-mint-soft:rgba(75,103,180,.10); --bio-mint-line:rgba(75,103,180,.30); --bio-mint-ring:rgba(75,103,180,.24); --bio-celebrate:75,103,180;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]) {--bio-mint:#5B7208; --bio-mint-2:#7A8E22; --bio-mint-soft:rgba(91,114,8,.10); --bio-mint-line:rgba(91,114,8,.28); --bio-celebrate:91,114,8;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]) {--bio-mint:#8A4E1A; --bio-mint-2:#A86A30; --bio-mint-soft:rgba(138,78,26,.10); --bio-mint-line:rgba(138,78,26,.28); --bio-celebrate:138,78,26;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]) {--bio-mint:#7A5410; --bio-mint-2:#9A701E; --bio-mint-soft:rgba(122,84,16,.10); --bio-mint-line:rgba(122,84,16,.28); --bio-celebrate:122,84,16;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]) {--bio-mint:#345EA8; --bio-mint-2:#5278BC; --bio-mint-soft:rgba(52,94,168,.10); --bio-mint-line:rgba(52,94,168,.28); --bio-celebrate:52,94,168;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-card, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail{background:var(--bio-light-bg,linear-gradient(160deg,#FFFFFF 0%,#F7FAFF 46%,#EDF3FC 100%)); box-shadow:inset 0 1px 0 rgba(255,255,255,.92),inset 0 0 0 1px rgba(31,70,140,.12),0 20px 55px -34px rgba(20,35,70,.34);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail{box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 1px 2px rgba(11,21,45,.05),0 12px 24px rgba(11,21,45,.08);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FBFEFC 0%,#F2FBF7 48%,#E8F7F0 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FAFEFB 0%,#F0FAF4 48%,#E2F4EA 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#F8FCFF 0%,#F0F8FF 48%,#E2F1FC 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(180deg,#EBF1FE 0%,#F6F7FC 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FCFDF3 0%,#FAFBF1 48%,#F1F4E2 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#FDFAF5 0%,#FAF6EF 48%,#F2EADF 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#F7F9FE 0%,#F3F6FC 48%,#E8EEF8 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]){--bio-light-bg:linear-gradient(160deg,#F8FAFE 0%,#F2F5FC 48%,#E6ECF8 100%)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]){--bio-well:var(--bio-light-bg)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:.38;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-ttl{color:var(--bio-ink)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-row:not([data-stall="1"]) .dsh-pitwall-ttl{color:var(--ws-title-light,var(--bio-ink))}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-meta, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub{color:var(--bio-ink-2)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .dsh-pitwall-rail::before{filter:none;opacity:.55; background: url("data:image/svg+xml;base64,PHN2ZyBmaWxsPScjN0FBQUZGJyBmaWxsLW9wYWNpdHk9Jy4xOCcgdmlld0JveD0iMCAwIDI0IDI0IiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxwYXRoIGQ9Ik0yMy43NDggNC40ODJjLS4yNTQtLjEyNC0uMzY0LjExMy0uNTEyLjIzNC0uMDUxLjAzOS0uMDk0LjA5LS4xMzcuMTM2LS4zNzIuMzk3LS44MDYuNjU3LTEuMzczLjYyNi0uODI5LS4wNDYtMS41MzcuMjE0LTIuMTYzLjg0OC0uMTMzLS43ODItLjU3NS0xLjI0OC0xLjI0Ny0xLjU0OC0uMzUyLS4xNTYtLjcwOC0uMzExLS45NTUtLjY1LS4xNzItLjI0MS0uMjE5LS41MS0uMzA1LS43NzQtLjA1NS0uMTYtLjExLS4zMjMtLjI5My0uMzUtLjItLjAzMS0uMjc4LjEzNi0uMzU2LjI3Ni0uMzEzLjU3Mi0uNDM0IDEuMjAyLS40MjIgMS44NC4wMjcgMS40MzYuNjMzIDIuNTggMS44MzggMy4zOTMuMTM3LjA5My4xNzIuMTg3LjEyOS4zMjMtLjA4Mi4yOC0uMTguNTUyLS4yNjYuODMzLS4wNTUuMTc5LS4xMzcuMjE3LS4zMjkuMTRhNS41MjYgNS41MjYgMCAwMS0xLjczNi0xLjE4Yy0uODU3LS44MjgtMS42MzEtMS43NDItMi41OTctMi40NThhMTEuMzY1IDExLjM2NSAwIDAwLS42ODktLjQ3MWMtLjk4NS0uOTU3LjEzLTEuNzQzLjM4OC0xLjgzNi4yNy0uMDk4LjA5My0uNDMyLS43NzktLjQyOC0uODcyLjAwNC0xLjY3LjI5NS0yLjY4Ny42ODRhMy4wNTUgMy4wNTUgMCAwMS0uNDY1LjEzNyA5LjU5NyA5LjU5NyAwIDAwLTIuODgzLS4xMDJjLTEuODg1LjIxLTMuMzkgMS4xMDItNC40OTcgMi42MjNDLjA4MiA4LjYwNi0uMjMxIDEwLjY4NC4xNTIgMTIuODVjLjQwMyAyLjI4NCAxLjU2OSA0LjE3NSAzLjM2IDUuNjUzIDEuODU4IDEuNTMzIDMuOTk3IDIuMjg0IDYuNDM4IDIuMTQgMS40ODItLjA4NSAzLjEzMy0uMjg0IDQuOTk0LTEuODYuNDcuMjM0Ljk2Mi4zMjcgMS43OC4zOTcuNjMuMDU5IDEuMjM2LS4wMyAxLjcwNS0uMTI4LjczNS0uMTU2LjY4NC0uODM3LjQxOS0uOTYxLTIuMTU1LTEuMDA0LTEuNjgyLS41OTUtMi4xMTMtLjkyNiAxLjA5Ni0xLjI5NiAyLjc0Ni0yLjY0MiAzLjM5Mi03LjAwMy4wNS0uMzQ3LjAwNy0uNTY1IDAtLjg0NS0uMDA0LS4xNy4wMzUtLjIzNy4yMy0uMjU2YTQuMTczIDQuMTczIDAgMDAxLjU0NS0uNDc1YzEuMzk2LS43NjMgMS45Ni0yLjAxNSAyLjA5My0zLjUxNy4wMi0uMjMtLjAwNC0uNDY3LS4yNDctLjU4OHpNMTEuNTgxIDE4Yy0yLjA4OS0xLjY0Mi0zLjEwMi0yLjE4My0zLjUyLTIuMTYtLjM5Mi4wMjQtLjMyMS40NzEtLjIzNS43NjMuMDkuMjg4LjIwNy40ODYuMzcxLjczOS4xMTQuMTY3LjE5Mi40MTYtLjExMy42MDMtLjY3My40MTYtMS44NDItLjE0LTEuODk3LS4xNjctMS4zNjEtLjgwMi0yLjUtMS44Ni0zLjMwMS0zLjMwNy0uNzc0LTEuMzkzLTEuMjI0LTIuODg3LTEuMjk4LTQuNDgyLS4wMi0uMzg2LjA5My0uNTIyLjQ3Ny0uNTkyYTQuNjk2IDQuNjk2IDAgMDExLjUyOS0uMDM5YzIuMTMyLjMxMiAzLjk0NiAxLjI2NSA1LjQ2OCAyLjc3NC44NjguODYgMS41MjUgMS44ODcgMi4yMDIgMi44OTEuNzIgMS4wNjYgMS40OTQgMi4wODIgMi40OCAyLjkxNC4zNDguMjkyLjYyNS41MTQuODkxLjY3Ny0uODAyLjA5LTIuMTQuMTEtMy4wNTQtLjYxNHptMS02LjQ0YS4zMDYuMzA2IDAgMDEuNDE1LS4yODcuMzAyLjMwMiAwIDAxLjIuMjg4LjMwNi4zMDYgMCAwMS0uMzEuMzA3LjMwMy4zMDMgMCAwMS0uMzA0LS4zMDh6bTMuMTEgMS41OTZjLS4yLjA4MS0uMzk5LjE1MS0uNTkuMTZhMS4yNDUgMS4yNDUgMCAwMS0uNzk4LS4yNTRjLS4yNzQtLjIzLS40Ny0uMzU4LS41NTItLjc1OGExLjczIDEuNzMgMCAwMS4wMTYtLjU4OGMuMDctLjMyNy0uMDA4LS41MzctLjIzOS0uNzI3LS4xODctLjE1Ni0uNDI2LS4xOTktLjY4OC0uMTk5YS41NTkuNTU5IDAgMDEtLjI1NC0uMDc4Yy0uMTEtLjA1NC0uMi0uMTktLjExNC0uMzU4LjAyOC0uMDU0LjE2LS4xODYuMTkyLS4yMS4zNTYtLjIwMi43NjctLjEzNiAxLjE0Ni4wMTYuMzUyLjE0NC42MTguNDA4IDEuMDAxLjc4Mi4zOTEuNDUxLjQ2Mi41NzYuNjg1LjkxNC4xNzYuMjY1LjMzNi41MzcuNDQ1Ljg0OC4wNjcuMTk1LS4wMTkuMzU0LS4yNS40NTJ6IiBmaWxsPSIjN0FBQUZGIj48L3BhdGg+PC9zdmc+") right -10px bottom -6px/120px 120px no-repeat, linear-gradient(90deg,transparent,rgba(75,103,180,.45) 50%,transparent) top/100% 1px no-repeat;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="deepseek"]:not([data-skin="none"]) .bio-brand::after{border-color:rgba(47,79,216,.34);box-shadow:0 0 0 4px rgba(47,79,216,.06);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-group{color:var(--bio-ink-2)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-filters button[data-on]{color:#116B50!important;background:#FFFFFF!important;border-color:var(--bio-mint-line)!important}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-sub b[data-tone="bad"]{color:var(--bio-rose)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"]{background:repeating-linear-gradient(90deg,rgba(190,40,50,.075) 0 2px,transparent 2px 7px),rgba(255,246,247,.94)!important; box-shadow:inset 0 0 0 1px rgba(190,40,50,.34);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-ttl, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-sub, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="fail"] .dsh-pitwall-meta{color:#5B1A20!important}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"]{background:linear-gradient(180deg,rgba(14,122,99,.105) 0%,rgba(14,122,99,.035) 100%)!important; box-shadow:inset 0 0 0 1px rgba(14,122,99,.30);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-ttl, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-sub, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-row[data-phase="done"] .dsh-pitwall-meta{color:#123F35!important}
[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: repeating-linear-gradient(135deg,rgba(201,226,101,.80) 0 4px,rgba(9,12,8,.58) 4px 8px) top/100% 7px no-repeat, linear-gradient(90deg,transparent 0%,rgba(201,226,101,.14) 50%,transparent 100%) top/100% 1px no-repeat, radial-gradient(120% 60% at 50% 0%,rgba(201,226,101,.08),transparent 64%);}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: radial-gradient(circle at 18% 24%,rgba(184,115,51,.55) 0 1.5px,transparent 2.5px) 0 0/137px 113px, radial-gradient(circle at 76% 72%,rgba(111,191,168,.45) 0 1.3px,transparent 2.3px) 0 0/173px 149px, radial-gradient(55% 38% at 16% 22%,rgba(184,115,51,.26),transparent 70%), radial-gradient(45% 32% at 84% 76%,rgba(111,191,168,.22),transparent 72%), linear-gradient(180deg,transparent 0%,rgba(184,115,51,.50) 30%,rgba(111,191,168,.42) 72%,transparent 100%) left/2px 100% no-repeat;}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: radial-gradient(circle at 23% 17%,rgba(255,255,255,.70) 0 .9px,transparent 1.5px) 0 0/157px 131px, radial-gradient(circle at 71% 63%,rgba(255,255,255,.60) 0 .8px,transparent 1.4px) 0 0/211px 173px, radial-gradient(circle at 44% 86%,rgba(230,184,107,.60) 0 .8px,transparent 1.4px) 0 0/183px 151px, radial-gradient(100% 46% at 50% 0%,rgba(230,184,107,.14),transparent 66%), linear-gradient(90deg,transparent 0%,rgba(143,185,232,.45) 50%,transparent 100%) bottom/100% 2px no-repeat;}
[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before, [data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{background: linear-gradient(rgba(143,180,240,.09) 1px,transparent 1px) 0 0/28px 28px, linear-gradient(90deg,rgba(143,180,240,.09) 1px,transparent 1px) 0 0/28px 28px, linear-gradient(115deg,rgba(185,210,250,.10) 0%,transparent 38%), radial-gradient(90% 50% at 100% 0%,rgba(143,180,240,.10),transparent 60%);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="safety"]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:1; background: repeating-linear-gradient(135deg,rgba(91,114,8,.30) 0 4px,rgba(255,255,255,.12) 4px 8px) top/100% 7px no-repeat, radial-gradient(120% 60% at 50% 0%,rgba(91,114,8,.07),transparent 64%);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:1; background: radial-gradient(circle at 18% 24%,rgba(138,78,26,.45) 0 1.5px,transparent 2.5px) 0 0/137px 113px, radial-gradient(circle at 76% 72%,rgba(14,122,99,.35) 0 1.3px,transparent 2.3px) 0 0/173px 149px, linear-gradient(180deg,transparent 0%,rgba(138,78,26,.44) 30%,rgba(14,122,99,.36) 72%,transparent 100%) left/2px 100% no-repeat;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:1; background: radial-gradient(circle at 23% 17%,rgba(52,94,168,.45) 0 .9px,transparent 1.5px) 0 0/157px 131px, radial-gradient(circle at 71% 63%,rgba(52,94,168,.40) 0 .8px,transparent 1.4px) 0 0/211px 173px, radial-gradient(circle at 44% 86%,rgba(138,90,24,.38) 0 .8px,transparent 1.4px) 0 0/183px 151px, linear-gradient(90deg,transparent 0%,rgba(52,94,168,.40) 50%,transparent 100%) bottom/100% 2px no-repeat;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="indigo"]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:1; background: linear-gradient(rgba(52,94,168,.075) 1px,transparent 1px) 0 0/28px 28px, linear-gradient(90deg,rgba(52,94,168,.075) 1px,transparent 1px) 0 0/28px 28px, linear-gradient(115deg,rgba(52,94,168,.08) 0%,transparent 38%), radial-gradient(90% 50% at 100% 0%,rgba(52,94,168,.08),transparent 60%);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="biotech"]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:.86; background: radial-gradient(circle,rgba(14,122,99,.18) 0 .8px,transparent 1.4px) 0 0/24px 24px, linear-gradient(90deg,transparent,rgba(14,122,99,.10) 50%,transparent) top/100% 1px no-repeat;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="jade"]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:.9; background: repeating-linear-gradient(135deg,rgba(20,110,84,.075) 0 1px,transparent 1px 18px), linear-gradient(180deg,transparent,rgba(20,110,84,.10) 45%,transparent) left/2px 100% no-repeat;}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-card::before, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin="cyber"]:not([data-skin="none"]) .dsh-pitwall-rail::before{opacity:.78; background: repeating-linear-gradient(180deg,rgba(21,101,160,.09) 0 1px,transparent 1px 4px), linear-gradient(90deg,transparent,rgba(21,101,160,.14) 50%,transparent) bottom/100% 1px no-repeat;}
[data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-card::after, [data-skin="patina"]:not([data-skin="none"]) .dsh-pitwall-rail::after{opacity:.09;filter:sepia(.55) saturate(.65)}
[data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-card::after, [data-skin="night"]:not([data-skin="none"]) .dsh-pitwall-rail::after{opacity:.10}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]){--bio-ink:#16213A;--bio-ink-2:#3C4A66;--bio-ink-3:#5A6884; --bio-mint:#1F5FD0;--bio-mint-2:#1748A0;--bio-mint-soft:rgba(31,95,208,.12); --bio-hair:rgba(31,70,140,.18);--bio-surface-2:#FFFFFF; background:rgba(255,255,255,.985);color:var(--bio-ink); border-color:rgba(31,70,140,.22); box-shadow:0 18px 44px rgba(20,35,70,.22),inset 0 0 0 1px rgba(255,255,255,.72);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button:not([data-on]):not([data-danger="1"]){color:var(--bio-ink)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button[data-danger="1"]{color:#C0392B;font-weight:700;background:rgba(192,57,43,.10);box-shadow:inset 2px 0 0 rgba(192,57,43,.62);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) button[data-on="1"]{color:var(--bio-mint)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-menu[data-skin]:not([data-skin="none"]) .dsh-pitwall-menu-label{color:var(--bio-ink-2,var(--bio-ink));opacity:1}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-panel{background:rgba(255,255,255,.985);color:var(--bio-ink); box-shadow:inset 0 0 0 1px rgba(31,70,140,.18),0 14px 36px rgba(20,35,70,.18);}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-head, html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-x{color:var(--bio-ink)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-row{color:var(--bio-ink-2)}
html:not([style*="color-scheme: dark"]) body:not([data-ds-dark-theme]) .dsh-pitwall-node[data-skin]:not([data-skin="none"]) .dsh-pitwall-keys-k{background:rgba(31,95,208,.10);color:var(--bio-mint);border:1px solid rgba(31,95,208,.18);}

/* 提醒层（R270 返工）：只让目标行亮起来——整卡不再发光/加环（用户：「哪一个对话完成了不是很清楚」）。
   目标行：2px alert 色内圈（同心圆角 = 行内半径）+ 浅色底 + inset 光晕；徽标放大到 16px（新 / !）。
   full/lite 都播（只动 transform/opacity）；off 保留静态高亮；行内呼吸最多 3 行（alertPulseIds）。
   强闪 4×0.55s → 3s 低频呼吸；点开该行才算已确认。 */
.${PREFIX}-node[data-alert="done"]{--pw-alert-c:rgb(var(--bio-celebrate,255,211,122))}
.${PREFIX}-node[data-alert="wait"]{--pw-alert-c:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-node[data-alert="fail"]{--pw-alert-c:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-cardbadge{position:absolute;top:-8px;left:50%;transform:translateX(-50%);display:none;align-items:center;justify-content:center;height:16px;padding:0 7px;box-sizing:border-box;border-radius:999px;z-index:8;pointer-events:none;white-space:nowrap;font-size:9.5px;line-height:1;font-weight:700;letter-spacing:.02em;color:#2a1c00;background:var(--pw-alert-c)}
.${PREFIX}-node[data-alert="fail"] .${PREFIX}-cardbadge{color:#fff}
.${PREFIX}-node[data-alert] .${PREFIX}-cardbadge{display:inline-flex}
.${PREFIX}-row[data-alert="done"]{--pw-row-alert-c:rgb(var(--bio-celebrate,255,211,122))}
.${PREFIX}-row[data-alert="wait"]{--pw-row-alert-c:var(--dsw-alias-state-warn-primary,#f5a524)}
.${PREFIX}-row[data-alert="fail"]{--pw-row-alert-c:var(--dsw-alias-state-error-primary,#e5484d)}
.${PREFIX}-rowalert{position:absolute;inset:0;border-radius:calc(var(--bio-r-md,8px) - 1px);pointer-events:none;z-index:4;border:2px solid var(--pw-row-alert-c);background:linear-gradient(90deg,color-mix(in srgb,var(--pw-row-alert-c) 26%,transparent),color-mix(in srgb,var(--pw-row-alert-c) 10%,transparent) 65%,color-mix(in srgb,var(--pw-row-alert-c) 4%,transparent));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pw-row-alert-c) 45%,transparent),inset 0 0 14px color-mix(in srgb,var(--pw-row-alert-c) 45%,transparent);opacity:1}
.${PREFIX}-row[data-alert-pulse="1"] .${PREFIX}-rowalert{animation:${PREFIX}-rowalert-strong .55s ease-in-out 0s 4 both,${PREFIX}-rowalert-breath 3s ease-in-out 2.2s infinite}
.${PREFIX}-remind{flex:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:18px;height:16px;padding:0 5px;border-radius:8px;font-size:10.5px;line-height:1;font-weight:800;letter-spacing:.02em;white-space:nowrap;color:#2a1c00;background:var(--pw-row-alert-c);box-shadow:0 0 0 1px color-mix(in srgb,var(--pw-row-alert-c) 55%,transparent);pointer-events:none;user-select:none}
.${PREFIX}-row[data-alert="fail"] .${PREFIX}-remind{color:#fff}
.${PREFIX}-row[data-alert-pulse="1"] .${PREFIX}-remind{animation:${PREFIX}-remind-pop .5s var(--pw-ease-out) 0s 1 both}
@keyframes ${PREFIX}-rowalert-strong{0%{opacity:.55}16%{opacity:1}36%{opacity:.3}58%{opacity:1}78%{opacity:.34}100%{opacity:1}}
@keyframes ${PREFIX}-rowalert-breath{0%,100%{opacity:1}50%{opacity:.42}}
@keyframes ${PREFIX}-remind-pop{0%{opacity:0;transform:scale(.5)}60%{opacity:1;transform:scale(1.16)}100%{opacity:1;transform:scale(1)}}

/* R271 鲸鱼状态动画：wait 跃起悬停 / fail 跳起落水（只装饰，不改行高；容器复用行内裁切）。
   鲸鱼沿用既有白蓝配色（w-body #EAF7FF），wait 用琥珀色水花/光晕，fail 用玫瑰色水花/光晕 + 翻肚落水。 */
.bio-whale-state{--pw-whale-c:159,232,255}
.bio-whale-state[data-state="wait"]{--pw-whale-c:245,165,36}
.bio-whale-state[data-state="fail"]{--pw-whale-c:229,72,77}
.bio-whale-state .b-whale{position:absolute;left:auto;right:6px;bottom:3px;width:26px;height:17px;transform-origin:50% 80%;opacity:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,.55)) drop-shadow(0 0 6px rgba(var(--pw-whale-c),.55))}
.bio-whale-state .b-whale .w-body{stroke:rgba(52,92,118,.85);stroke-width:.8}
.bio-whale-state[data-state="wait"] .b-whale{transform:translate(-4px,-13px) rotate(-8deg) scale(1);animation:bio-whale-wait .9s var(--bio-ease-out) 0s 1 forwards}
.bio-whale-state[data-state="fail"] .b-whale{transform:translate(2px,-4px) rotate(172deg) scale(.84);opacity:.85;animation:bio-whale-fail .95s var(--bio-ease-out) 0s 1 forwards}
.bio-whale-state .b-splash{left:auto;right:2px;bottom:4px;width:72px;height:2px;background:linear-gradient(90deg,transparent,rgba(var(--pw-whale-c),.9) 45%,rgba(var(--pw-whale-c),.5) 80%,transparent);transform:scaleX(.1);opacity:0;animation:bio-whale-splash 1s var(--bio-ease-out) .1s 1 forwards}
.bio-whale-state .b-wave{left:auto;right:12px;bottom:4px;width:14px;height:3px;border-radius:50%;border:1px solid rgba(var(--pw-whale-c),.75);transform:scale(.3);opacity:0;animation:bio-whale-wave 1s var(--bio-ease-out) .16s 1 forwards}
.bio-whale-state .b-wave-2{animation-delay:.3s}
.bio-whale-state .b-wave-3{animation-delay:.44s}
@keyframes bio-whale-wait{0%{opacity:0;transform:translate(0,10px) rotate(-18deg) scale(.78)}8%{opacity:1}40%{opacity:1;transform:translate(-3px,-10px) rotate(-11deg) scale(.95)}64%{opacity:1;transform:translate(-4px,-14px) rotate(-5deg) scale(1)}80%{opacity:1;transform:translate(-4px,-13px) rotate(-8deg) scale(1)}100%{opacity:1;transform:translate(-4px,-13px) rotate(-8deg) scale(1)}}
@keyframes bio-whale-fail{0%{opacity:0;transform:translate(0,10px) rotate(-16deg) scale(.78)}8%{opacity:1}24%{opacity:1;transform:translate(-2px,-11px) rotate(-15deg) scale(.94)}38%{opacity:1;transform:translate(-2px,-11px) rotate(-2deg) scale(.9)}52%{opacity:1;transform:translate(0,-2px) rotate(88deg) scale(.9)}66%{opacity:.95;transform:translate(2px,-1px) rotate(168deg) scale(.86)}76%{opacity:.9;transform:translate(2px,-4px) rotate(172deg) scale(.84)}100%{opacity:.85;transform:translate(2px,-4px) rotate(172deg) scale(.84)}}

.${PREFIX}-row[data-loop="1"] .bio-burst:not(.bio-burst-loop) .b-whale{display:none}

/* v5 状态图标动效（R273 升级；crisp 修复：常驻循环按视口门控）：连续速度曲线 run + 节拍化 wait/fail + 余辉光环 + 材质专属 idle。
   - run（视口内 / 临近视口的 run 行，data-iloop="1"）：ico-run-pulse 20 点速度曲线（周期 --pw-icon-dur，由真实 spdRate 决定）；
     .sico 2.5D 慢呼吸；四套拖尾 2.5D 轻摆；软胶整环 2D 挤压；GLASS 呼吸/拖尾半拍滞后。
   - wait / fail / done / idle：只有视口内 / 临近视口的已渲染行带 data-iloop="1"（JS 侧 IntersectionObserver 门控；ICON_LOOP_LIMIT=999 仍是渲染桶计数上限），屏幕外的行摘掉属性停止常驻循环。
   - done fresh 仍是一次性 done-in + burst（不挂 data-iloop，摘/挂行不会重播）；常驻 done 只动光环（.sico-*-done-burst），✓ 本体不动；halo 的 fresh 行经独立的 ha-done-aura 层也呼吸。
   - full 额外层（外轨/流光/闪烁）：只给 data-ilfull="1" 的视口内前 3 条 run 行。
   - 所有循环 0%/100% 等价；关键帧只动 transform/opacity（不写 var()/时间函数）；off/reduced 全停；stall 冻结全部 run 层；不用 filter。 */
.${PREFIX}-dot{overflow:visible}
.${PREFIX}-dot::before, .${PREFIX}-dot::after, .${PREFIX}-dot > i, .${PREFIX}-dot > i::before, .${PREFIX}-dot > i::after{content:none!important;display:none!important}
.${PREFIX}-sico{position:absolute;left:calc(50% + var(--pw-sico-sx,0px));top:calc(50% + var(--pw-sico-sy,0px));width:var(--pw-ico,17px);height:var(--pw-ico,17px);margin:var(--pw-ico-m,-8.5px) 0 0 var(--pw-ico-m,-8.5px);display:block;overflow:visible;pointer-events:none;color:inherit;--pw-mo-breath:cubic-bezier(.37,0,.63,1);--pw-mo-settle:cubic-bezier(.25,.9,.3,1);--pw-mo-out:cubic-bezier(.16,1,.3,1);--pw-mo-breathe:2.5;--pw-mo-jelly:2;--pw-mo-halo:2600ms}
.${PREFIX}-sico *{transform-box:view-box}
.${PREFIX}-sico-run-spin, .${PREFIX}-sico-full-orbit, .${PREFIX}-sico-fail-body, .${PREFIX}-sico-done-in, .${PREFIX}-sico-wait-l, .${PREFIX}-sico-wait-r, .${PREFIX}-sico-gl-run-spin, .${PREFIX}-sico-gl-full-flow, .${PREFIX}-sico-gl-wait-l, .${PREFIX}-sico-gl-wait-r, .${PREFIX}-sico-gl-fail-l, .${PREFIX}-sico-gl-fail-r, .${PREFIX}-sico-gl-fail-chip, .${PREFIX}-sico-gl-done-in, .${PREFIX}-sico-gl-idle-star, .${PREFIX}-sico-cl-run-jelly, .${PREFIX}-sico-cl-run-orbit, .${PREFIX}-sico-cl-full-glint, .${PREFIX}-sico-cl-wait-l, .${PREFIX}-sico-cl-wait-r, .${PREFIX}-sico-cl-fail-a, .${PREFIX}-sico-cl-fail-b, .${PREFIX}-sico-cl-done-in, .${PREFIX}-sico-cl-idle-breathe, .${PREFIX}-sico-ne-run-spin, .${PREFIX}-sico-ne-wait-l, .${PREFIX}-sico-ne-wait-r, .${PREFIX}-sico-ne-fail-body, .${PREFIX}-sico-ne-done-in, .${PREFIX}-sico-ne-idle-breathe, .${PREFIX}-sico-ha-wait, .${PREFIX}-sico-ha-fail, .${PREFIX}-sico-ha-idle, .${PREFIX}-sico-idle-drift, .${PREFIX}-sico-run-trail, .${PREFIX}-sico-gl-run-trail, .${PREFIX}-sico-cl-run-trail, .${PREFIX}-sico-ne-run-trail, .${PREFIX}-sico-done-burst, .${PREFIX}-sico-gl-done-burst, .${PREFIX}-sico-cl-done-burst, .${PREFIX}-sico-ne-done-burst, .${PREFIX}-sico-ha-done-aura, .${PREFIX}-sico-ha-wait-ring, .${PREFIX}-sico-ha-idle-stars{transform-origin:50% 50%}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-dot{transform:none}
.${PREFIX}-row[data-compact="1"] .${PREFIX}-sico{width:var(--pw-ico-c,15px);height:var(--pw-ico-c,15px);margin:var(--pw-ico-cm,-7.5px) 0 0 var(--pw-ico-cm,-7.5px);left:calc(50% - 1px + var(--pw-sico-sx,0px))}
@keyframes ${PREFIX}-ico-run-pulse{0%{transform:rotate(0deg)}5%{transform:rotate(12.3deg)}10%{transform:rotate(25.2deg)}15%{transform:rotate(39.2deg)}20%{transform:rotate(54.6deg)}25%{transform:rotate(71.7deg)}30%{transform:rotate(90.6deg)}35%{transform:rotate(111.2deg)}40%{transform:rotate(133.2deg)}45%{transform:rotate(156.3deg)}50%{transform:rotate(180deg)}55%{transform:rotate(203.7deg)}60%{transform:rotate(226.8deg)}65%{transform:rotate(248.8deg)}70%{transform:rotate(269.4deg)}75%{transform:rotate(288.3deg)}80%{transform:rotate(305.4deg)}85%{transform:rotate(320.8deg)}90%{transform:rotate(334.8deg)}95%{transform:rotate(347.7deg)}100%{transform:rotate(360deg)}}
@keyframes ${PREFIX}-ico-run-breath{0%,100%{transform:scale(1);opacity:1}42%{transform:scale(1.02);opacity:.968}}
@keyframes ${PREFIX}-ico-trail-sway{0%,100%{transform:scale(1)}42%{transform:scale(1.09)}68%{transform:scale(.982)}}
@keyframes ${PREFIX}-ico-en-wait-l{0%,100%{transform:translate(0,0) rotate(0deg)}12%{transform:translate(.3px,.35px) rotate(1deg)}40%{transform:translate(-.85px,-1px) rotate(-2deg)}56%{transform:translate(-1px,-1.15px) rotate(-2.5deg)}78%{transform:translate(.15px,.12px) rotate(.35deg)}}
@keyframes ${PREFIX}-ico-en-wait-r{0%,100%{transform:translate(0,0) rotate(0deg)}16%{transform:translate(-.3px,.35px) rotate(-1deg)}46%{transform:translate(.85px,-.5px) rotate(1.6deg)}62%{transform:translate(1px,-.65px) rotate(2deg)}82%{transform:translate(-.15px,.12px) rotate(-.35deg)}}
@keyframes ${PREFIX}-ico-gl-wait{0%,100%{transform:translate(0,0) scale(1,1)}14%{transform:translate(0,.45px) scale(1.06,.94)}42%{transform:translate(-.25px,-1.05px) scale(.94,1.09)}56%{transform:translate(-.3px,-1.2px) scale(.95,1.08)}82%{transform:translate(.05px,.12px) scale(1.015,.99)}}
@keyframes ${PREFIX}-ico-cl-wait{0%,100%{transform:translate(0,0) scale(1,1) rotate(0deg)}14%{transform:translate(.15px,.2px) scale(1.04,.96) rotate(.6deg)}42%{transform:translate(-.35px,-.8px) scale(1.085,.915) rotate(-2.6deg)}58%{transform:translate(-.4px,-.9px) scale(1.06,.94) rotate(-2deg)}82%{transform:translate(.08px,.12px) scale(.98,1.02) rotate(.5deg)}}
@keyframes ${PREFIX}-ico-ne-wait{0%,100%{opacity:1;transform:scaleY(1)}22%{opacity:.9;transform:scaleY(.99)}44%{opacity:.42;transform:scaleY(.955)}56%{opacity:.34;transform:scaleY(.945)}72%{opacity:.8;transform:scaleY(1.005)}84%{opacity:1;transform:scaleY(1.012)}}
@keyframes ${PREFIX}-ico-fail-body{0%,100%{transform:none;opacity:1}8%{transform:scale(.975) rotate(-1.2deg)}12%{transform:translate(1px,-.25px) scale(1.02) rotate(2.2deg)}17%{transform:translate(-.35px,.1px) scale(.995) rotate(-.8deg)}21%{transform:none}36%{transform:scale(.985) rotate(.7deg)}40%{transform:translate(-.7px,.1px) scale(1.01) rotate(-1.5deg)}45%{transform:translate(.2px,0) scale(.998) rotate(.4deg)}50%{transform:none}}
@keyframes ${PREFIX}-ico-gl-fail-l{0%,100%{transform:none;opacity:1}7%{transform:translate(.35px,.5px) rotate(3deg) scale(.98)}11%{transform:translate(-1.15px,.3px) rotate(-4.5deg)}16%{transform:translate(.3px,-.1px) rotate(1.2deg)}21%{transform:none}36%{transform:translate(-.4px,.15px) rotate(-1.8deg)}42%{transform:translate(.15px,0) rotate(.6deg)}48%{transform:none}}
@keyframes ${PREFIX}-ico-gl-fail-r{0%,100%{transform:none;opacity:1}8%{transform:translate(-.35px,.5px) rotate(-3deg) scale(.98)}12%{transform:translate(1.15px,-.2px) rotate(4.5deg)}17%{transform:translate(-.3px,.15px) rotate(-1.2deg)}22%{transform:none}37%{transform:translate(.4px,-.1px) rotate(1.8deg)}43%{transform:translate(-.15px,0) rotate(-.6deg)}49%{transform:none}}
@keyframes ${PREFIX}-ico-cl-fail-a{0%,100%{transform:none;opacity:1}8%{transform:scale(.94,1.02) rotate(-1.8deg)}12%{transform:scale(1.05,.96) rotate(2.4deg) translate(.35px,-.2px)}17%{transform:scale(.985,1.01) rotate(-.8deg)}21%{transform:none}34%{transform:scale(1.025,.985) rotate(1.3deg) translate(-.2px,.1px)}40%{transform:scale(.995,1.005) rotate(-.4deg)}45%{transform:none}}
@keyframes ${PREFIX}-ico-cl-fail-b{0%,100%{transform:none;opacity:1}8%{transform:scale(.94,1.02) rotate(1.8deg)}12%{transform:scale(1.05,.96) rotate(-2.4deg) translate(-.35px,-.2px)}17%{transform:scale(.985,1.01) rotate(.8deg)}21%{transform:none}34%{transform:scale(1.025,.985) rotate(-1.3deg) translate(.2px,.1px)}40%{transform:scale(.995,1.005) rotate(.4deg)}45%{transform:none}}
@keyframes ${PREFIX}-ico-ne-fail-body{0%,100%{transform:none;opacity:1}7%{transform:scale(.97) rotate(-1deg)}11%{transform:scale(1.02) rotate(1.6deg)}16%{transform:scale(.995) rotate(-.5deg)}20%{transform:none}34%{opacity:1}37%{opacity:.78}39%{opacity:1}41%{opacity:.82}44%{opacity:1}}
@keyframes ${PREFIX}-ico-ne-spark{0%,9%{opacity:0}10%{opacity:1}14%{opacity:.25}18%{opacity:.9}22%{opacity:0}36%{opacity:0}37%{opacity:.65}41%{opacity:0}100%{opacity:0}}
@keyframes ${PREFIX}-ico-done-in{0%{transform:scale(1.12) rotate(-4deg);opacity:0}14%{opacity:1}34%{transform:scale(.955) rotate(1deg)}54%{transform:scale(1.03) rotate(-.5deg)}72%{transform:scale(.995) rotate(0deg)}100%{transform:none;opacity:1}}
@keyframes ${PREFIX}-ico-gl-done-in{0%{transform:translateY(-1.4px) scale(.92);opacity:0}28%{transform:translateY(.15px) scale(1.015,.97);opacity:1}46%{transform:translateY(-.2px) scale(.985,1.02);opacity:1}66%{transform:translateY(.05px) scale(1.008,.995);opacity:1}82%{transform:scale(.998,1.002);opacity:1}100%{transform:none;opacity:1}}
@keyframes ${PREFIX}-ico-cl-done-in{0%{transform:translateY(-1.8px) scale(.88);opacity:0}26%{transform:translateY(.2px) scale(1.03,.93);opacity:1}44%{transform:translateY(-.35px) scale(.94,1.07);opacity:1}60%{transform:translateY(.1px) scale(1.035,.975);opacity:1}74%{transform:translateY(-.05px) scale(.98,1.025);opacity:1}86%{transform:scale(1.01,.995);opacity:1}100%{transform:none;opacity:1}}
@keyframes ${PREFIX}-ico-ne-done-in{0%{transform:scale(.96);opacity:0}10%{opacity:1}13%{opacity:.3}16%{opacity:1}20%{opacity:.82}24%{opacity:1}40%{transform:scale(1.015)}60%{transform:scale(1)}100%{transform:none;opacity:1}}
@keyframes ${PREFIX}-ico-burst{0%{transform:scale(.78);opacity:.62}100%{transform:scale(1.32);opacity:0}}
@keyframes ${PREFIX}-ico-done-halo{0%,100%{transform:scale(.94);opacity:0}38%{transform:scale(1.02);opacity:.34}52%{transform:scale(1.055);opacity:.42}}
@keyframes ${PREFIX}-ico-cl-jelly{0%,100%{transform:scale(1,1) rotate(0deg)}28%{transform:scale(1.055,.945) rotate(-2.4deg)}58%{transform:scale(.962,1.038) rotate(1.8deg)}80%{transform:scale(1.018,.985) rotate(-.8deg)}}
@keyframes ${PREFIX}-ico-idle{0%,100%{opacity:.55;transform:scale(.985)}46%{opacity:1;transform:scale(1.02)}}
@keyframes ${PREFIX}-ico-idle-star{0%,100%{opacity:.45;transform:scale(.92)}14%{opacity:1;transform:scale(1.08)}26%{opacity:.6;transform:scale(.97)}40%{opacity:.95;transform:scale(1.04)}56%{opacity:.5;transform:scale(.93)}70%{opacity:.68;transform:scale(.99)}}
@keyframes ${PREFIX}-ico-idle-ne{0%,100%{opacity:1;transform:scaleY(1)}22%{opacity:.88;transform:scaleY(.992)}30%{opacity:.97}36%{opacity:.82}48%{opacity:1;transform:scaleY(1.008)}64%{opacity:.9}}
@keyframes ${PREFIX}-ico-ne-flicker{0%,5%{opacity:1}5.5%,7%{opacity:.45}7.5%,30%{opacity:1}30.5%,31.5%{opacity:.62}32%,100%{opacity:1}}
/* run：旋转周期 D（spdRate），呼吸/拖尾 2.5D，软胶 2D；GLASS 半拍滞后。视口内 run 行（data-iloop="1"）才起循环。 */
.${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico{animation:${PREFIX}-ico-run-breath calc(var(--pw-icon-dur,1150ms) * var(--pw-mo-breathe)) var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-run-spin, .${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-gl-run-spin, .${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-run-orbit, .${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-ne-run-spin{animation:${PREFIX}-ico-run-pulse var(--pw-icon-dur,calc(1.15s * var(--pw-run-mult,1))) linear infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-run-jelly{animation:${PREFIX}-ico-cl-jelly calc(var(--pw-icon-dur,calc(1.15s * var(--pw-run-mult,1))) * var(--pw-mo-jelly)) var(--pw-mo-breath) infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-run-trail, .${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-gl-run-trail, .${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-run-trail, .${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-ne-run-trail{opacity:calc(.2 + var(--pw-icon-boost,.32) * .75);animation:${PREFIX}-ico-trail-sway calc(var(--pw-icon-dur,1150ms) * var(--pw-mo-breathe)) var(--pw-mo-breath) infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico[data-icon-style="glass"]{animation-delay:calc(var(--pw-icon-dur,1150ms) * -.5)}
.${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-gl-run-trail{animation-delay:calc(var(--pw-icon-dur,1150ms) * -.45)}
/* wait：每侧一条（共 8 条）；cl/ne 左右共用同一关键帧，右件负延迟半周期。 */
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-wait-l{animation:${PREFIX}-ico-en-wait-l 2.4s var(--pw-mo-breath) infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-wait-r{animation:${PREFIX}-ico-en-wait-r 2.4s var(--pw-mo-breath) infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-gl-wait-l{animation:${PREFIX}-ico-gl-wait 2.4s var(--pw-mo-breath) infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-gl-wait-r{animation:${PREFIX}-ico-gl-wait 2.4s var(--pw-mo-breath) -1.2s infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-cl-wait-l{animation:${PREFIX}-ico-cl-wait 2.3s var(--pw-mo-breath) infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-cl-wait-r{animation:${PREFIX}-ico-cl-wait 2.3s var(--pw-mo-breath) -1.15s infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-ne-wait-l{animation:${PREFIX}-ico-ne-wait 2.2s var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-ne-wait-r{animation:${PREFIX}-ico-ne-wait 2.2s var(--pw-mo-breath) -1.1s infinite;will-change:transform,opacity}
/* fail（7 条）：gl-l 与 chip 合并；0%/100% 都是 rest；每段减速落定；双击后长留白。 */
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-fail-body{animation:${PREFIX}-ico-fail-body 2.8s var(--pw-mo-settle) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-gl-fail-l, .${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-gl-fail-chip{animation:${PREFIX}-ico-gl-fail-l 3.1s var(--pw-mo-settle) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-gl-fail-r{animation:${PREFIX}-ico-gl-fail-r 3.1s var(--pw-mo-settle) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-cl-fail-a{animation:${PREFIX}-ico-cl-fail-a 2.8s var(--pw-mo-settle) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-cl-fail-b{animation:${PREFIX}-ico-cl-fail-b 2.8s var(--pw-mo-settle) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-ne-fail-body{animation:${PREFIX}-ico-ne-fail-body 2.8s var(--pw-mo-settle) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-ne-spark{animation:${PREFIX}-ico-ne-spark 2.8s steps(1,end) infinite;will-change:opacity}
/* done fresh：一次性 done-in（0.64/0.72/0.80/0.64s）+ 共享 burst（字面量保持 audit 锚点）。 */
.${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-done-in{animation:${PREFIX}-ico-done-in .64s var(--pw-mo-settle) 1 both;will-change:transform,opacity}
.${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-gl-done-in{animation:${PREFIX}-ico-gl-done-in .72s var(--pw-mo-settle) 1 both;will-change:transform,opacity}
.${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-cl-done-in{animation:${PREFIX}-ico-cl-done-in .80s var(--pw-mo-settle) 1 both;will-change:transform,opacity}
.${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-ne-done-in{animation:${PREFIX}-ico-ne-done-in .64s var(--pw-mo-settle) 1 both;will-change:transform,opacity}
.${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-done-burst, .${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-gl-done-burst, .${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-cl-done-burst, .${PREFIX}-dot[data-done="1"][data-fresh="1"] .${PREFIX}-sico-ne-done-burst{animation:${PREFIX}-ico-burst .74s cubic-bezier(.16,1,.3,1) 1 both;will-change:transform,opacity}
/* done 常驻（1 条）：只动光环；fresh 行不叠这套光环（一次性 burst 不重播）；.sico 根不再有动画。 */
.${PREFIX}-row[data-iloop="1"][data-phase="done"] .${PREFIX}-dot:not([data-fresh="1"]) .${PREFIX}-sico-done-burst, .${PREFIX}-row[data-iloop="1"][data-phase="done"] .${PREFIX}-dot:not([data-fresh="1"]) .${PREFIX}-sico-gl-done-burst, .${PREFIX}-row[data-iloop="1"][data-phase="done"] .${PREFIX}-dot:not([data-fresh="1"]) .${PREFIX}-sico-cl-done-burst, .${PREFIX}-row[data-iloop="1"][data-phase="done"] .${PREFIX}-dot:not([data-fresh="1"]) .${PREFIX}-sico-ne-done-burst{animation:${PREFIX}-ico-done-halo var(--pw-mo-halo) var(--pw-mo-breath) infinite;will-change:transform,opacity}
/* idle（4 条）：各材质各自动作；ENAMEL 只动星点，GLASS 只动星芒，CLAY 复用 jelly，NEON 低频 hum。 */
.${PREFIX}-row[data-iloop="1"][data-phase="idle"] .${PREFIX}-dot .${PREFIX}-sico-idle-drift{animation:${PREFIX}-ico-idle 6.4s var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="idle"] .${PREFIX}-dot .${PREFIX}-sico-gl-idle-star{animation:${PREFIX}-ico-idle-star 4s var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="idle"] .${PREFIX}-dot .${PREFIX}-sico-cl-idle-breathe{animation:${PREFIX}-ico-cl-jelly 3.4s var(--pw-mo-breath) infinite;will-change:transform}
.${PREFIX}-row[data-iloop="1"][data-phase="idle"] .${PREFIX}-dot .${PREFIX}-sico-ne-idle-breathe{animation:${PREFIX}-ico-idle-ne 3.8s var(--pw-mo-breath) infinite;will-change:transform,opacity}
/* 月晕细线（halo）：五态专属动效；7 条规则 + 4 个关键帧；净规则数 0（与删除的 8 个死关键帧置换）。fresh done 经独立的 ha-done-aura 层也常驻呼吸（done-in/burst 在别的层上照播）。 */
.${PREFIX}-row[data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico[data-icon-style="halo"]{animation:${PREFIX}-ico-ha-breath 4s var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-ha-wait{animation:${PREFIX}-ico-ha-wait 4s var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="fail"] .${PREFIX}-dot .${PREFIX}-sico-ha-fail{animation:${PREFIX}-ico-ha-fail 4s var(--pw-mo-settle) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="idle"] .${PREFIX}-dot .${PREFIX}-sico-ha-idle{animation:${PREFIX}-ico-ha-idle 4s var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="done"] .${PREFIX}-dot .${PREFIX}-sico-ha-done-aura{animation:${PREFIX}-ico-ha-idle 4s var(--pw-mo-breath) infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="wait"] .${PREFIX}-dot .${PREFIX}-sico-ha-wait-ring{animation:${PREFIX}-ico-ha-wait 4s var(--pw-mo-breath) -1.5s infinite;will-change:transform,opacity}
.${PREFIX}-row[data-iloop="1"][data-phase="idle"] .${PREFIX}-dot .${PREFIX}-sico-ha-idle-stars{animation:${PREFIX}-ico-idle-star 4s var(--pw-mo-breath) -2s infinite;will-change:transform,opacity}
@keyframes ${PREFIX}-ico-ha-breath{0%,100%{transform:scale(1.1);opacity:.93}25%{transform:scale(1.28);opacity:1}75%{transform:scale(1);opacity:.85}}
@keyframes ${PREFIX}-ico-ha-wait{0%,100%{transform:scale(.86) rotate(-12deg);opacity:.8}42%{transform:scale(1.16) rotate(14deg);opacity:1}58%{transform:scale(1.12) rotate(10deg);opacity:.96}80%{transform:scale(.98) rotate(-4deg);opacity:.88}}
@keyframes ${PREFIX}-ico-ha-fail{0%,100%{transform:scale(1) rotate(0deg);opacity:1}4%{transform:scale(.94) rotate(-3deg)}7%{transform:translate(2px,0) rotate(6deg) scale(1.06)}10%{transform:translate(-1.6px,0) rotate(-5deg) scale(1.02)}13%{transform:translate(1.2px,0) rotate(3.5deg)}16%{transform:translate(-.7px,0) rotate(-2deg)}19%{transform:translate(.3px,0) rotate(.8deg)}22%{transform:scale(1) rotate(0deg);opacity:1}26%{opacity:.32;transform:scale(.97)}31%{opacity:.55}36%{opacity:.85}40%{transform:scale(1.05) rotate(3deg);opacity:1}44%{transform:scale(1) rotate(0deg);opacity:1}52%{transform:scale(.99) rotate(-.8deg);opacity:.95}58%{transform:scale(1) rotate(0deg);opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes ${PREFIX}-ico-ha-idle{0%,100%{transform:translate(0,0) scale(.96);opacity:.8}20%{transform:translate(0,-1px) scale(1.03);opacity:.93}50%{transform:translate(0,-1.5px) scale(1.12);opacity:1}72%{transform:translate(0,-.8px) scale(1.05);opacity:.88}}
/* stall：冻结全部 run 层（旋转/jelly/外轨/灯丝 + 新增呼吸与四套拖尾），颜色仍转琥珀。 */
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"]{color:var(--bio-amber,var(--dsw-alias-state-warn-primary,#f5a524))}
.${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-run-spin, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-gl-run-spin, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-run-orbit, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-run-jelly, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-ne-run-spin, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-run-trail, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-gl-run-trail, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-run-trail, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-ne-run-trail, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-full-orbit, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-gl-full-flow, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-full-glint, .${PREFIX}-row[data-stall="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-ne-run-flicker{animation:none!important}
/* full 追加（只给视口内前 3 条 run 行，data-ilfull="1"）：外轨/流光/糖光绕行 + NEON 灯丝 flicker。 */
.${PREFIX}-node[data-fx="full"] .${PREFIX}-row[data-ilfull="1"][data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-full-orbit, .${PREFIX}-node[data-fx="full"] .${PREFIX}-row[data-ilfull="1"][data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-gl-full-flow, .${PREFIX}-node[data-fx="full"] .${PREFIX}-row[data-ilfull="1"][data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-cl-full-glint{opacity:.55;animation:${PREFIX}-spin 2.4s linear infinite reverse;will-change:transform}
.${PREFIX}-node[data-fx="full"] .${PREFIX}-row[data-ilfull="1"][data-iloop="1"] .${PREFIX}-dot[data-run="1"] .${PREFIX}-sico-ne-run-flicker{animation:${PREFIX}-ico-ne-flicker 3.4s steps(1,end) infinite;will-change:opacity}
`
    const zh = DICT.zh
    const en = DICT.en
    function readFlag(key, fallback) { try { const raw = window.localStorage.getItem(key)
        if (raw === null) return fallback
        return raw === '1'
      } catch (_) { return fallback
      }
    }
    function writeFlag(key, value) { try { window.localStorage.setItem(key, value ? '1' : '0')
      } catch (_) {}
    }
    const SCOPE_KEY = 'dsh-pitwall:showall'
    const SCOPE_DEFAULT_V2_KEY = 'dsh-pitwall:scope-default-v2'
    function migrateScopeDefaultV2() { try { if (window.localStorage.getItem(SCOPE_DEFAULT_V2_KEY) === '1') return
        window.localStorage.setItem(SCOPE_DEFAULT_V2_KEY, '1')
        if (window.localStorage.getItem(SCOPE_KEY) === '0') window.localStorage.setItem(SCOPE_KEY, '1')
      } catch (_) {}
    }
    function readGroupFold() { try { const raw = window.localStorage.getItem(GROUP_FOLD_KEY)
        if (raw === null || raw === '') return {}
        const obj = JSON.parse(raw)
        if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {}
        const out = {}
        for (const k of Object.keys(obj)) if (obj[k] === true) out[k] = true
        return out
      } catch (_) { return {}
      }
    }
    function writeGroupFold(value) { try { window.localStorage.setItem(GROUP_FOLD_KEY, JSON.stringify(value)) } catch (_) {}
    }
    const DEMO_MODES = ['off', 'wait', 'fail', 'done']
    function readPeriod() { try { const raw = window.localStorage.getItem(PERIOD_KEY)
        if (raw === 'week' || raw === 'month') return raw
      } catch (_) {}
      return 'today'
    }
    function writePeriod(value) { try { window.localStorage.setItem(PERIOD_KEY, value)
      } catch (_) {}
    }
    function readPeriodTags() { try { const raw = window.localStorage.getItem(PERIOD_TAGS_KEY)
        if (raw === null || raw === '') return {}
        const obj = JSON.parse(raw)
        if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {}
        const out = {}
        for (const id of Object.keys(obj)) { const v = obj[id]
          if (v === null || v === undefined || typeof v !== 'object') continue
          if (typeof v.key !== 'string') continue
          if (v.key !== 'none' && PERIOD_KEYS.indexOf(v.key) < 0) continue
          out[id] = { key: v.key, label: typeof v.label === 'string' ? v.label.slice(0, 20) : '', source: v.source === 'auto' ? 'auto' : 'manual', at: typeof v.at === 'number' ? v.at : 0, evidence: typeof v.evidence === 'string' ? v.evidence.slice(0, 120) : '', }
        }
        return out
      } catch (_) { return {}
      }
    }
    function writePeriodTags(map) { try { window.localStorage.setItem(PERIOD_TAGS_KEY, JSON.stringify(map))
      } catch (_) {}
    }
    function readPeriodView() { try { return window.localStorage.getItem(PERIOD_VIEW_KEY) === '1' } catch (_) { return false }
    }
    function writePeriodView(on) { try { window.localStorage.setItem(PERIOD_VIEW_KEY, on ? '1' : '0') } catch (_) {}
    }
    function periodName(tag, t) { if (tag === null || tag === undefined || tag.key === 'none') return ''
      if (tag.key === 'custom') return tag.label !== '' ? tag.label : t('periodCustom')
      const key = 'period' + tag.key.charAt(0).toUpperCase() + tag.key.slice(1)
      return t(key)
    }
    function readPinned() { try { const raw = window.localStorage.getItem(PIN_KEY)
        if (raw === null || raw === '') return []
        const arr = JSON.parse(raw)
        if (!Array.isArray(arr)) return []
        return arr.filter((x) => typeof x === 'string').slice(0, PIN_MAX)
      } catch (_) { return []
      }
    }
    function writePinned(list) { try { window.localStorage.setItem(PIN_KEY, JSON.stringify(list.slice(0, PIN_MAX)))
      } catch (_) {}
    }
    function readSkin() { try { const raw = window.localStorage.getItem(SKIN_KEY)
        for (let i = 0; i < SKIN_LIST.length; i += 1) { if (raw === SKIN_LIST[i].key) return raw
        }
        if (raw === 'neutral') return 'none'
        if (raw === 'none') return 'deepseek'
      } catch (_) {}
      return 'deepseek'
    }
    function readIconStyle() { try { const raw = window.localStorage.getItem(ICON_STYLE_KEY)
        for (let i = 0; i < ICON_STYLE_LIST.length; i += 1) { if (raw === ICON_STYLE_LIST[i].key) return raw
        }
      } catch (_) {}
      return ICON_STYLE_DEFAULT
    }
    function writeIconStyle(style) { try { window.localStorage.setItem(ICON_STYLE_KEY, style)
      } catch (_) {}
    }
    // 非法值/空值/读失败一律按关闭（默认关）；只认字面量 '1'。
    function readIconRotate() { try { return window.localStorage.getItem(ICON_ROTATE_KEY) === '1' } catch (_) { return false } }
    function writeIconRotate(on) { try { window.localStorage.setItem(ICON_ROTATE_KEY, on === true ? '1' : '0') } catch (_) {} }
    // 下一套：按 ICON_STYLE_LIST 顺序循环；未知/非法当前风格回落到第一套。
    function nextIconStyle(style) { let idx = -1
      for (let i = 0; i < ICON_STYLE_LIST.length; i += 1) { if (ICON_STYLE_LIST[i].key === style) { idx = i; break } }
      return ICON_STYLE_LIST[(idx + 1) % ICON_STYLE_LIST.length].key
    }
    function iconStyleLabel(t, key) { const cur = ICON_STYLE_LIST.find((x) => x.key === key)
      return cur === undefined ? t('iconEnamel') : t(cur.labelKey)
    }
    function readDemoMode() { try { const raw = window.localStorage.getItem(DEMO_KEY)
        if (raw === 'fail' || raw === 'done' || raw === 'wait') return raw
        if (raw === '1') return 'fail'
      } catch (_) {}
      return 'off'
    }
    function demoFromUrl() { try { const search = typeof window !== 'undefined' && window.location ? window.location.search : ''
        if (typeof search !== 'string' || search === '') return ''
        const m = /[?&]pitwall-demo=(off|fail|done)/.exec(search)
        if (m !== null) return m[1]
      } catch (_) {}
      return ''
    }
    function writeDemoMode(mode) { try { window.localStorage.setItem(DEMO_KEY, mode)
      } catch (_) {}
    }
    function readHidden() { try { const raw = window.localStorage.getItem(HIDDEN_KEY)
        if (typeof raw !== 'string' || raw === '') return new Set()
        return new Set(raw.split(',').filter((s) => s !== ''))
      } catch (_) { return new Set()
      }
    }
    function writeHidden(set) { try { const list = Array.from(set).filter((s) => typeof s === 'string' && s !== '')
        if (list.length === 0) window.localStorage.removeItem(HIDDEN_KEY)
        else window.localStorage.setItem(HIDDEN_KEY, list.join(','))
      } catch (_) {}
    }
    // R269：跨 DSH 重启 / 页面刷新保留「待读达成」与本地已确认。
    // 为什么必须由插件自己持久化：DSH 的 completionUnread 是宿主内存里的阅读记录，宿主启动前已有的历史
    // 按已读处理 → 重启后旧会话 unread 全变 false，提醒会消失。这里只记「pitwall 曾亲眼看到 DSH 报未读
    // 达成」的 sessionId（不是 R211 那种本地未读账本：显示仍以 DSH completionUnread 为第一来源，持久表
    // 只负责把重启后 DSH 不再上报的未读达成补回来，读到/读过即删）。
    // 存储源是 DSH 桌面窗口稳定的 dsh-app://app 源 localStorage（跨重启保留）；读写全部 try/catch，
    // 不可用或内容损坏一律当空表，退回今天的行为（不会抛错）。上限：待读 200 条、已确认 400 条。
    const PENDING_DONE_KEY = 'dsh-pitwall:pending-done'
    const ALERT_ACK_KEY = 'dsh-pitwall:alert-ack'
    const PENDING_DONE_MAX = 200
    const ALERT_ACK_MAX = 400
    function readPendingDone() { try { const raw = window.localStorage.getItem(PENDING_DONE_KEY)
        if (typeof raw !== 'string' || raw === '') return {}
        const obj = JSON.parse(raw)
        const map = obj !== null && typeof obj === 'object' && obj.map !== null && typeof obj.map === 'object' && !Array.isArray(obj.map) ? obj.map : null
        if (map === null) return {}
        const out = {}
        for (const id of Object.keys(map)) { if (typeof id !== 'string' || id === '') continue
          const at = map[id]
          if (typeof at !== 'number' || !isFinite(at)) continue
          out[id] = at
        }
        return out
      } catch (_) { return {}
      }
    }
    function writePendingDone(map) { try { const ids = map !== null && map !== undefined ? Object.keys(map) : []
        if (ids.length === 0) { if (window.localStorage.getItem(PENDING_DONE_KEY) !== null) window.localStorage.removeItem(PENDING_DONE_KEY)
          return
        }
        ids.sort((a, b) => map[b] - map[a])
        const out = {}
        for (let i = 0; i < ids.length && i < PENDING_DONE_MAX; i += 1) out[ids[i]] = map[ids[i]]
        const raw = JSON.stringify({ v: 1, map: out })
        if (window.localStorage.getItem(PENDING_DONE_KEY) === raw) return
        window.localStorage.setItem(PENDING_DONE_KEY, raw)
      } catch (_) {}
    }
    function readAlertAcks() { try { const raw = window.localStorage.getItem(ALERT_ACK_KEY)
        if (typeof raw !== 'string' || raw === '') return []
        const obj = JSON.parse(raw)
        const list = obj !== null && typeof obj === 'object' && Array.isArray(obj.list) ? obj.list : null
        if (list === null) return []
        const out = []
        for (let i = 0; i < list.length; i += 1) { const sig = list[i]
          if (typeof sig !== 'string') continue
          const cut = sig.indexOf('|')
          if (cut <= 0 || cut >= sig.length - 1) continue
          const kind = sig.slice(0, cut)
          if (kind !== 'done' && kind !== 'wait' && kind !== 'fail') continue
          if (out.indexOf(sig) < 0) out.push(sig)
          if (out.length >= ALERT_ACK_MAX) break
        }
        return out
      } catch (_) { return []
      }
    }
    function writeAlertAcks(list) { try { const arr = Array.isArray(list) ? list.filter((s) => typeof s === 'string' && s !== '').slice(0, ALERT_ACK_MAX) : []
        if (arr.length === 0) { if (window.localStorage.getItem(ALERT_ACK_KEY) !== null) window.localStorage.removeItem(ALERT_ACK_KEY)
          return
        }
        const raw = JSON.stringify({ v: 1, list: arr })
        if (window.localStorage.getItem(ALERT_ACK_KEY) === raw) return
        window.localStorage.setItem(ALERT_ACK_KEY, raw)
      } catch (_) {}
    }
    // R213：Board 只关心会话的这些字段（buildRows / phaseOf / titleOf / findCurrentId 用到的全集：
    // title cwd updatedAt blank origin running parentId + ids 顺序）。快照对象换了但内容没变时
    // 相等函数返回 true → useSessions 的 selector 结果没变 → 整块 Board 不重渲染（流式输出时
    // 宿主每帧都发新快照，但绝大多数字段根本没变）。
    // R244/R249/R250：相等函数引用保持模块级稳定（useSessions 第二参恒为 sameBoardList）；
    // 全模式（compact / rail / full）都走 2s 桶量化口径；sameBoardListStrict 保留给对照与回归。
    function sameBoardList(a, b) { return sameBoardListNarrow(a, b) }
    function sameBoardListStrict(a, b) { if (a === b) return true
      if (a === null || a === undefined || b === null || b === undefined) return false
      const ai = Array.isArray(a.ids) ? a.ids : []
      const bi = Array.isArray(b.ids) ? b.ids : []
      if (ai.length !== bi.length) return false
      for (let i = 0; i < ai.length; i += 1) if (ai[i] !== bi[i]) return false
      const ab = a.byId !== null && a.byId !== undefined ? a.byId : {}
      const bb = b.byId !== null && b.byId !== undefined ? b.byId : {}
      for (let i = 0; i < ai.length; i += 1) { const id = ai[i]
        const x = ab[id]; const y = bb[id]
        if (x === y) continue
        if (x === undefined || x === null || y === undefined || y === null) return false
        if (x.id !== y.id || x.title !== y.title || x.cwd !== y.cwd || x.updatedAt !== y.updatedAt
          || x.blank !== y.blank || x.origin !== y.origin || x.running !== y.running || x.parentId !== y.parentId) return false
      }
      if (extraBoardKidsChanged(ab, bb, ai, true)) return false
      return true
    }
    // R244：窄版专用相等函数 —— 流式输出时宿主每帧刷新 updatedAt（±1s 抖动），
    // 时间标签是分钟级、B 层 1h 边界容差 ≤2s，因此把 updatedAt 量化到 2 秒桶；
    // 其余 7 个字段与 ids 顺序仍严格比较（新会话/phase/标题/顺序/工作区真变立即刷新）。
    function sameBoardListNarrow(a, b) { if (a === b) return true
      if (a === null || a === undefined || b === null || b === undefined) return false
      const ai = Array.isArray(a.ids) ? a.ids : []
      const bi = Array.isArray(b.ids) ? b.ids : []
      if (ai.length !== bi.length) return false
      for (let i = 0; i < ai.length; i += 1) if (ai[i] !== bi[i]) return false
      const ab = a.byId !== null && a.byId !== undefined ? a.byId : {}
      const bb = b.byId !== null && b.byId !== undefined ? b.byId : {}
      const bucket = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v / 2000) : v)
      for (let i = 0; i < ai.length; i += 1) { const id = ai[i]
        const x = ab[id]; const y = bb[id]
        if (x === y) continue
        if (x === undefined || x === null || y === undefined || y === null) return false
        if (x.id !== y.id || x.title !== y.title || x.cwd !== y.cwd
          || x.blank !== y.blank || x.origin !== y.origin || x.running !== y.running || x.parentId !== y.parentId
          || bucket(x.updatedAt) !== bucket(y.updatedAt)) return false
      }
      if (extraBoardKidsChanged(ab, bb, ai, false)) return false
      return true
    }
    // R281：byId 里不在 ids 中的子会话行（DSH 的 subagentCatalog / retained fallback）现在参与 buildRows 的
    // 父行相位 / subCounts，所以它们的 running / title / parentId / updatedAt 变化也必须让 selector 失效；
    // 否则「值对了但 Board 不重渲染」。只比较 origin==='subagent' 的非成员行（其它 byId-only 行 Board 不读）。
    const boardExtraKid = (obj, k) => { const row = obj[k]
      return row !== undefined && row !== null && row.origin === 'subagent' ? row : null
    }
    function extraBoardKidsChanged(ab, bb, ids, strict) {
      const inIds = new Set(ids)
      const keys = new Set(Object.keys(ab))
      for (const k of Object.keys(bb)) keys.add(k)
      const bucket = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v / 2000) : v)
      for (const k of keys) {
        if (inIds.has(k)) continue
        const x = boardExtraKid(ab, k)
        const y = boardExtraKid(bb, k)
        if (x === y) continue
        if (x === null || y === null) return true
        if (x.id !== y.id || x.title !== y.title || x.cwd !== y.cwd || x.blank !== y.blank
          || x.origin !== y.origin || x.running !== y.running || x.parentId !== y.parentId) return true
        if (strict ? x.updatedAt !== y.updatedAt : bucket(x.updatedAt) !== bucket(y.updatedAt)) return true
      }
      return false
    }
    // R213：statusMap 只比 Board 真用到的四个事实（running / pendingInteraction / completionUnread /
    // completionFailed）。pendingInteraction 是对象，按 JSON 比对（很小）。
    function sameBoardStatus(a, b) { if (a === b) return true
      if (a === null || a === undefined || b === null || b === undefined) return false
      const isMap = typeof a.get === 'function' && typeof a.size === 'number'
      if (isMap !== (typeof b.get === 'function' && typeof b.size === 'number')) return false
      if (isMap ? a.size !== b.size : Object.keys(a).length !== Object.keys(b).length) return false
      let same = true
      const cmp = (sa, id) => { if (!same) return
        const sb = isMap ? b.get(id) : b[id]
        if (sa === sb) return
        if (sa === null || sa === undefined || sb === null || sb === undefined) { same = false; return }
        if ((sa.running === true) !== (sb.running === true)) { same = false; return }
        if ((sa.completionUnread === true) !== (sb.completionUnread === true)) { same = false; return }
        if ((sa.completionFailed === true) !== (sb.completionFailed === true)) { same = false; return }
        const pa = sa.pendingInteraction; const pb = sb.pendingInteraction
        if (pa !== pb) { if ((pa === null || pa === undefined) !== (pb === null || pb === undefined)) { same = false; return }
          try { if (JSON.stringify(pa) !== JSON.stringify(pb)) same = false
          } catch (_) { same = false
          }
        }
      }
      if (isMap) a.forEach((v, k) => cmp(v, k))
      else for (const k of Object.keys(a)) cmp(a[k], k)
      return same
    }
    // R235：DSH 0.4 workspace v3 口径。真实 WorkspaceSnapshot 只有 items（WorkspaceView：
    // workspaceId / defaultEnvironmentId / path / sessionIds / title / updatedAt），
    // 环境目录在独立的 EnvironmentView.resources（{kind:'dir', path}[]），不内嵌在快照里。
    // 会话归属以工作区账目 sessionIds 为准，目录作为补充；认不出结构时返回 null → 回退旧 cwd 口径。
    function normWorkspacePath(p) { if (typeof p !== 'string') return ''
      let s = p.trim().replace(/\\/g, '/').toLowerCase()
      while (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1)
      return s
    }
    function pathInsideWorkspace(cwd, dir) { const c = normWorkspacePath(cwd)
      const d = normWorkspacePath(dir)
      if (c === '' || d === '') return false
      if (c === d) return true
      return c.indexOf(d + (d.endsWith('/') ? '' : '/')) === 0
    }
    function sameWorkspaceIds(a, b) { if (a === b) return true
      const aa = Array.isArray(a) ? a : []
      const bb = Array.isArray(b) ? b : []
      if (aa.length !== bb.length) return false
      for (let i = 0; i < aa.length; i += 1) if (aa[i] !== bb[i]) return false
      return true
    }
    // R251：Board 只读 items（workspaceId/defaultEnvironmentId/path/title/sessionIds）与 environments
    // （environmentId/resources kind/path）；宿主缓存字段 updatedAt、生命周期 state/phase/error、
    // archivedSessionIds/pinnedSessionIds 不参与渲染，忽略它们，避免宿主刷新这些字段时绕过 sessions 去抖。
    function sameWorkspaces(a, b) { if (a === b) return true
      if (a === null || a === undefined || b === null || b === undefined) return false
      const ai = Array.isArray(a.items) ? a.items : []
      const bi = Array.isArray(b.items) ? b.items : []
      if (ai.length !== bi.length) return false
      for (let i = 0; i < ai.length; i += 1) { const x = ai[i]; const y = bi[i]
        if (x === y) continue
        if (x === null || x === undefined || y === null || y === undefined) return false
        if (x.workspaceId !== y.workspaceId || x.defaultEnvironmentId !== y.defaultEnvironmentId
          || x.path !== y.path
          || x.title !== y.title
          || !sameWorkspaceIds(x.sessionIds, y.sessionIds)) return false
      }
      if (a.environments !== b.environments) { const ae = Array.isArray(a.environments) ? a.environments : []
        const be = Array.isArray(b.environments) ? b.environments : []
        if (ae.length !== be.length) return false
        for (let i = 0; i < ae.length; i += 1) { const x = ae[i]; const y = be[i]
          if (x === y) continue
          if (x === null || x === undefined || y === null || y === undefined) return false
          if (x.environmentId !== y.environmentId) return false
          const xr = Array.isArray(x.resources) ? x.resources : []
          const yr = Array.isArray(y.resources) ? y.resources : []
          if (xr.length !== yr.length) return false
          for (let j = 0; j < xr.length; j += 1) { if (xr[j] === yr[j]) continue
            if (xr[j] === null || xr[j] === undefined || yr[j] === null || yr[j] === undefined) return false
            if (xr[j].kind !== yr[j].kind || xr[j].path !== yr[j].path) return false
          }
        }
      }
      return true
    }
    function workspaceScopeOf(snapshot, currentId, cwd, environments) {
      if (snapshot === null || snapshot === undefined || typeof snapshot !== 'object') return null
      const items = Array.isArray(snapshot.items) ? snapshot.items : []
      const rows = items.filter((it) => it !== null && it !== undefined && typeof it === 'object' && typeof it.workspaceId === 'string')
      if (rows.length === 0) return null
      let own = null
      // 优先按工作区记账的 sessionIds 找当前会话所属工作区（0.4 会话归属不取决于 cwd）
      if (typeof currentId === 'string' && currentId !== '') {
        for (let i = 0; i < rows.length; i += 1) { const sids = Array.isArray(rows[i].sessionIds) ? rows[i].sessionIds : []
          if (sids.indexOf(currentId) >= 0) { own = rows[i]; break }
        }
      }
      // 没有 sessionIds 时按目录匹配（取最长/最具体的目录）
      if (own === null && typeof cwd === 'string' && cwd !== '') {
        let best = -1
        for (let i = 0; i < rows.length; i += 1) { const p = typeof rows[i].path === 'string' ? normWorkspacePath(rows[i].path) : ''
          if (p === '' || !pathInsideWorkspace(cwd, p)) continue
          if (best < 0 || p.length > normWorkspacePath(rows[best].path).length) best = i
        }
        if (best >= 0) own = rows[best]
      }
      if (own === null) return null
      const rawIds = Array.isArray(own.sessionIds) ? own.sessionIds : []
      const sessionIds = new Set()
      for (let i = 0; i < rawIds.length; i += 1) if (typeof rawIds[i] === 'string') sessionIds.add(rawIds[i])
      const dirs = []
      if (typeof own.path === 'string' && normWorkspacePath(own.path) !== '') dirs.push(own.path)
      // 真实快照不含 environments；若外部注入了 EnvironmentView 列表（或未来快照带上），
      // 按 defaultEnvironmentId 把该环境全部 kind==='dir' 的 resources 纳入目录集合。
      const envId = own.defaultEnvironmentId
      if (typeof envId === 'string' && envId !== '') {
        const lists = [snapshot.environments, environments]
        for (let li = 0; li < lists.length; li += 1) { const envs = Array.isArray(lists[li]) ? lists[li] : []
          for (let ei = 0; ei < envs.length; ei += 1) { const env = envs[ei]
            if (env === null || env === undefined || env.environmentId !== envId) continue
            const res = Array.isArray(env.resources) ? env.resources : []
            for (let ri = 0; ri < res.length; ri += 1) { const r = res[ri]
              if (r !== null && r !== undefined && r.kind === 'dir' && typeof r.path === 'string') dirs.push(r.path)
            }
          }
        }
      }
      if (dirs.length === 0 && sessionIds.size === 0) return null
      return { sessionIds, dirs, workspaceId: own.workspaceId }
    }
    // R243：按 sessionIds 反查会话所属工作区名（0.4 会话归属以 sessionIds 为权威）；
    // 老测试桩无 sessionIds 时按 cwd 回退匹配最长 path，与 workspaceScopeOf 同口径，不改后者行为。
    function workspaceNameOf(snapshot, sessionId, cwd) {
      if (snapshot === null || snapshot === undefined || typeof snapshot !== 'object') return null
      const items = Array.isArray(snapshot.items) ? snapshot.items : []
      const rows = items.filter((it) => it !== null && it !== undefined && typeof it === 'object' && typeof it.workspaceId === 'string')
      if (rows.length === 0) return null
      const clean = (v) => typeof v === 'string' ? v.trim() : ''
      if (typeof sessionId === 'string' && sessionId !== '') {
        for (let i = 0; i < rows.length; i += 1) { const sids = Array.isArray(rows[i].sessionIds) ? rows[i].sessionIds : []
          if (sids.indexOf(sessionId) >= 0) { const title = clean(rows[i].title)
            if (title !== '') return title
          }
        }
      }
      if (typeof cwd === 'string' && cwd !== '') {
        let best = -1
        for (let i = 0; i < rows.length; i += 1) { const p = typeof rows[i].path === 'string' ? normWorkspacePath(rows[i].path) : ''
          if (p === '' || !pathInsideWorkspace(cwd, p)) continue
          if (best < 0 || p.length > normWorkspacePath(rows[best].path).length) best = i
        }
        if (best >= 0) { const title = clean(rows[best].title)
          if (title !== '') return title
        }
      }
      return null
    }
    // R280（v2 队长复核）：16 主色槽均匀散开高区分色板（16 个主色相两两圆周间距全部 ≥22°，因此任意 15 个工作区
    // 分到 16 主槽中任意 15 个，两两色相差数学上必 ≥22°，绝无相近色相邻；槽序只影响 hash%16 起点映射，已避开哈希扎堆）。
    // 16 主槽标签两两最小 ΔE00≥9.43、暗标题≥7.68、亮标题≥7.39；标题对比度对 #1b1d21/#2F3643/#fff/#E5EAF7 均≥4.5。
    // 每项 7 元组 [h, s, l, ts, tl, ls, ll]：h/s/l 标签色；ts/tl 暗色主题标题饱和/明度（色相仍用 h）；ls/ll 亮色主题标题（同 h）。
    const WS_COLOR_MAIN_SLOTS = [
      [319, 60, 39, 45, 68, 80, 30], [72, 75, 55, 45, 82, 90, 22], [94, 84, 55, 80, 84, 50, 20], [139, 66, 63, 45, 78, 45, 30],
      [162, 66, 65, 70, 68, 50, 24], [184, 48, 65, 90, 80, 65, 22], [297, 63, 57, 85, 84, 95, 30], [274, 63, 43, 45, 70, 50, 42],
      [27, 78, 57, 90, 76, 80, 30], [252, 45, 35, 45, 76, 45, 20], [207, 66, 37, 50, 88, 95, 30], [342, 51, 65, 85, 76, 50, 24],
      [4, 69, 47, 45, 74, 95, 22], [49, 60, 59, 75, 80, 55, 26], [229, 81, 41, 75, 88, 95, 22], [117, 72, 47, 60, 68, 55, 24],
    ]
    const WS_COLOR_MAIN_COUNT = 16
    // 超过 16 个工作区时启用扩展候选池：6 个微调档 × 16 主色 = 96 个扩展候选，共 112 个候选（= 16 主槽 + 96 扩展）。
    // 6 档色相偏移 dh = 11/-11/6/-6/17/-17 两两不同，按色相模 360 归一化（((h + dh) % 360 + 360) % 360）后落在主色相两侧插空：
    // 候选池共 112 个（色相不保证全互异——色相环只有 360 个整数位，1/4/11/14/17 等主色主档与扩展档会落到同一整数色相）。
    // 暗/亮标题经 wsColorFitDarkTitle / wsColorFitLightTitle 修正到对比度达标（暗标题对 #2f3643 ≥4.6、对 #1b1d21 ≥4.65；亮标题对 #E5EAF7 ≥4.55、对 #fff ≥4.8）。
    // 扩展阶段不承诺「全互异」：N 超过 16 后受 360° 色相环容量限制，最小色相差随 N 增大而下降；分配以最大化标签与标题的感知色差
    // （加权 CIEDE2000：min(标签 ΔE00, 1.4×暗标题 ΔE00, 1.3×亮标题 ΔE00)）为首要目标，并优先避开已用色相与已用颜色字符串。
    const WS_COLOR_TIERS = [
      { dh: 11, ds: -4, dl: 0, dts: -6, dtl: 0, dls: -4, dll: 2 },
      { dh: -11, ds: -8, dl: 8, dts: -10, dtl: 4, dls: -8, dll: 4 },
      { dh: 6, ds: -8, dl: -8, dts: -8, dtl: -4, dls: -8, dll: -4 },
      { dh: -6, ds: 10, dl: -10, dts: -12, dtl: 2, dls: -10, dll: -3 },
      { dh: 17, ds: 8, dl: -10, dts: -14, dtl: -2, dls: -10, dll: -4 },
      { dh: -17, ds: -12, dl: 8, dts: -10, dtl: 5, dls: -12, dll: 5 },
    ]
    const WS_COLOR_BG_DARK = [27, 29, 33]
    const WS_COLOR_BG_DARK_CUR = [47, 54, 67]
    const WS_COLOR_BG_LIGHT = [255, 255, 255]
    const WS_COLOR_BG_LROW = [229, 234, 247]
    function wsColorHueGap(a, b) { const d = Math.abs(a - b) % 360; return d < 180 ? d : 360 - d }
    function wsColorHslToRgb(h, s, l) {
      h = ((h % 360) + 360) % 360; s = s / 100; l = l / 100
      const c = (1 - Math.abs(2 * l - 1)) * s
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
      const m = l - c / 2
      let r = 0, g = 0, b = 0
      if (h < 60) { r = c; g = x } else if (h < 120) { r = x; g = c } else if (h < 180) { g = c; b = x }
      else if (h < 240) { g = x; b = c } else if (h < 300) { r = x; b = c } else { r = c; b = x }
      return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
    }
    function wsColorSrgbLin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
    function wsColorHslToLab(h, s, l) {
      const rgb = wsColorHslToRgb(h, s, l)
      const r = wsColorSrgbLin(rgb[0]), g = wsColorSrgbLin(rgb[1]), b = wsColorSrgbLin(rgb[2])
      const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
      const y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b
      const z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883
      const ff = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((1 / 3) * Math.pow(29 / 6, 2) * t + 4 / 29))
      const fx = ff(x), fy = ff(y), fz = ff(z)
      return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
    }
    // CIEDE2000 标准色差公式（内联零依赖；每次分配最多算几百对，毫秒级）
    function wsColorCiede2000(lab1, lab2) {
      const rad = Math.PI / 180
      const L1 = lab1[0], a1 = lab1[1], b1 = lab1[2]
      const L2 = lab2[0], a2 = lab2[1], b2 = lab2[2]
      const C1 = Math.sqrt(a1 * a1 + b1 * b1)
      const C2 = Math.sqrt(a2 * a2 + b2 * b2)
      const Cbar = (C1 + C2) / 2
      const Cbar7 = Math.pow(Cbar, 7)
      const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))))
      const a1p = (1 + G) * a1, a2p = (1 + G) * a2
      const C1p = Math.sqrt(a1p * a1p + b1 * b1), C2p = Math.sqrt(a2p * a2p + b2 * b2)
      const h1p = C1p === 0 ? 0 : (Math.atan2(b1, a1p) / rad + 360) % 360
      const h2p = C2p === 0 ? 0 : (Math.atan2(b2, a2p) / rad + 360) % 360
      const dLp = L2 - L1, dCp = C2p - C1p
      let dhp = 0
      if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360 }
      const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad)
      const Lbarp = (L1 + L2) / 2, Cbarp = (C1p + C2p) / 2
      let hbarp = h1p + h2p
      if (C1p * C2p !== 0) {
        if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2
        else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2
        else hbarp = (h1p + h2p - 360) / 2
      }
      const T = 1 - 0.17 * Math.cos((hbarp - 30) * rad) + 0.24 * Math.cos(2 * hbarp * rad)
        + 0.32 * Math.cos((3 * hbarp + 6) * rad) - 0.2 * Math.cos((4 * hbarp - 63) * rad)
      const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2))
      const Cbarp7 = Math.pow(Cbarp, 7)
      const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)))
      const Lbarp50 = Math.pow(Lbarp - 50, 2)
      const SL = 1 + (0.015 * Lbarp50) / Math.sqrt(20 + Lbarp50)
      const SC = 1 + 0.045 * Cbarp, SH = 1 + 0.015 * Cbarp * T
      const RT = -Math.sin(2 * dTheta * rad) * RC
      const t1 = dLp / SL, t2 = dCp / SC, t3 = dHp / SH
      return Math.sqrt(t1 * t1 + t2 * t2 + t3 * t3 + RT * t2 * t3)
    }
    function wsColorContrastHsl(h, s, l, bgRgb) {
      const rgb = wsColorHslToRgb(h, s, l)
      const lum = (v) => 0.2126 * wsColorSrgbLin(v[0]) + 0.7152 * wsColorSrgbLin(v[1]) + 0.0722 * wsColorSrgbLin(v[2])
      const l1 = lum(rgb), l2 = lum(bgRgb)
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
    }
    function wsColorFitDarkTitle(h, ts, tl) {
      let s = Math.max(40, Math.min(95, Math.round(ts)))
      let l = Math.max(70, Math.min(86, Math.round(tl)))
      for (let tries = 0; tries < 40; tries += 1) {
        if (wsColorContrastHsl(h, s, l, WS_COLOR_BG_DARK) >= 4.65 && wsColorContrastHsl(h, s, l, WS_COLOR_BG_DARK_CUR) >= 4.6) return [s, l]
        if (l < 86) l += 1; else if (s > 40) s -= 2; else break
      }
      return [s, l]
    }
    function wsColorFitLightTitle(h, ls, ll) {
      let s = Math.max(40, Math.min(95, Math.round(ls)))
      let l = Math.max(20, Math.min(42, Math.round(ll)))
      for (let tries = 0; tries < 40; tries += 1) {
        if (wsColorContrastHsl(h, s, l, WS_COLOR_BG_LIGHT) >= 4.8 && wsColorContrastHsl(h, s, l, WS_COLOR_BG_LROW) >= 4.55) return [s, l]
        if (l > 20) l -= 1; else if (s > 40) s -= 2; else break
      }
      return [s, l]
    }
    const wsColorHslStr = (h, s, l) => 'hsl(' + h + ' ' + s + '% ' + l + '%)'
    let wsColorPoolCache = null
    function wsColorPoolOf() {
      if (wsColorPoolCache !== null) return wsColorPoolCache
      const cands = WS_COLOR_MAIN_SLOTS.map((r) => r.slice())
      for (let t = 0; t < WS_COLOR_TIERS.length; t += 1) {
        const tier = WS_COLOR_TIERS[t]
        for (let i = 0; i < WS_COLOR_MAIN_SLOTS.length; i += 1) {
          const m = WS_COLOR_MAIN_SLOTS[i]
          const h = (m[0] + tier.dh + 360) % 360
          const s = Math.max(35, Math.min(96, Math.round(m[1] + tier.ds)))
          const l = Math.max(28, Math.min(72, m[2] + tier.dl))
          const d = wsColorFitDarkTitle(h, m[3] + tier.dts, m[4] + tier.dtl)
          const lt = wsColorFitLightTitle(h, m[5] + tier.dls, m[6] + tier.dll)
          cands.push([h, s, l, d[0], d[1], lt[0], lt[1]])
        }
      }
      const cn = cands.length
      const labs = cands.map((c) => wsColorHslToLab(c[0], c[1], c[2]))
      const tlabs = cands.map((c) => wsColorHslToLab(c[0], c[3], c[4]))
      const ltlabs = cands.map((c) => wsColorHslToLab(c[0], c[5], c[6]))
      const dL = new Float32Array(cn * cn).fill(-1)
      const dT = new Float32Array(cn * cn).fill(-1)
      const dTL = new Float32Array(cn * cn).fill(-1)
      wsColorPoolCache = { cands, cn, labs, tlabs, ltlabs, dL, dT, dTL }
      return wsColorPoolCache
    }
    function wsColorEnsureDist(pool, i, j) {
      const k = i * pool.cn + j
      if (pool.dL[k] < 0) {
        const a = wsColorCiede2000(pool.labs[i], pool.labs[j])
        const b = wsColorCiede2000(pool.tlabs[i], pool.tlabs[j])
        const c = wsColorCiede2000(pool.ltlabs[i], pool.ltlabs[j])
        pool.dL[k] = a; pool.dT[k] = b; pool.dTL[k] = c
        pool.dL[j * pool.cn + i] = a; pool.dT[j * pool.cn + i] = b; pool.dTL[j * pool.cn + i] = c
      }
    }

    // R280 配色（16 主色槽 v2）：前 16 个工作区占满 16 主色槽（两两色相差保证 ≥22°，标签/暗标题/亮标题 ΔE00 两两 ≥7.68/7.4），
    // 起点按工作区稳定哈希 hash % 16 偏好，冲突时在剩余主槽里选与已分配标签色 ΔE00 最远的槽（平分再比最小色相差）。
    // >16 的工作区进入扩展候选池：受 360° 色相环容量物理限制，最小色相差随 N 增大而下降（不承诺全互异）；
    // 分配以最大化标签与标题感知色差 CIEDE2000（min(标签, 1.4×暗标题, 1.3×亮标题)）为准，并保持标签与标题对比度 ≥4.5。
    // 先把当前快照的所有工作区 key 排序（与条目/会话顺序、改名无关）再依次分配；旧版 hue=h%360 无避让，实测「车辆管理工作」与「甘韵明」同为 321°、「dsh-magpie-monitor」323°。
    function workspaceColorKeyOf(item) {
      return typeof item.workspaceId === 'string' && item.workspaceId !== '' ? item.workspaceId
        : (typeof item.path === 'string' && normWorkspacePath(item.path) !== '' ? normWorkspacePath(item.path)
          : (typeof item.title === 'string' ? item.title.trim() : ''))
    }
    function workspaceColorHash(rawKey) {
      let h = 2166136261
      for (let i = 0; i < rawKey.length; i += 1) { h ^= rawKey.charCodeAt(i); h = Math.imul(h, 16777619) }
      h = h >>> 0
      h ^= h >>> 16; h = Math.imul(h, 0x7feb352d)
      h ^= h >>> 15; h = Math.imul(h, 0x846ca68b)
      h ^= h >>> 16; h = h >>> 0
      return h
    }
    const WS_COLOR_MAP_CACHE = new WeakMap()
    // 一次算出当前快照的 workspaceId → 颜色映射；Board 每帧取同一份（按快照对象缓存），所有行/标签/标题同源。
    function workspaceColorMapOf(snapshot) {
      if (snapshot === null || snapshot === undefined || typeof snapshot !== 'object') return new Map()
      const cached = WS_COLOR_MAP_CACHE.get(snapshot)
      if (cached !== undefined) return cached
      const items = Array.isArray(snapshot.items) ? snapshot.items : []
      const keys = []
      const seen = new Set()
      for (let i = 0; i < items.length; i += 1) { const it = items[i]
        if (it === null || it === undefined || typeof it !== 'object' || typeof it.workspaceId !== 'string') continue
        const key = workspaceColorKeyOf(it)
        if (key !== '' && !seen.has(key)) { seen.add(key); keys.push(key) }
      }
      keys.sort()
      const pool = wsColorPoolOf()
      const cn = pool.cn
      const used = new Uint8Array(cn)
      const usedHue = new Uint8Array(360)
      const usedColor = new Set(), usedTitle = new Set(), usedTitleLight = new Set()
      const asg = []
      const map = new Map()
      for (let i = 0; i < keys.length; i += 1) { const key = keys[i]
        let pick = -1
        if (asg.length < WS_COLOR_MAIN_COUNT) {
          // 前 16：hash % 16 起点偏好；冲突时在剩余主槽里选与已分配标签色 ΔE00 最大的槽（平分再比最小色相差）
          const pref = workspaceColorHash(key) % WS_COLOR_MAIN_COUNT
          if (!used[pref]) pick = pref
          else {
            let best = -1, bestHg = -1
            for (let s = 0; s < WS_COLOR_MAIN_COUNT; s += 1) {
              if (used[s]) continue
              let md = Infinity, mh = Infinity
              for (let q = 0; q < asg.length; q += 1) {
                const ai = asg[q]
                wsColorEnsureDist(pool, s, ai)
                const d = pool.dL[s * cn + ai]; if (d < md) md = d
                const g = wsColorHueGap(pool.cands[s][0], pool.cands[ai][0]); if (g < mh) mh = g
              }
              if (md > best + 1e-9 || (Math.abs(md - best) <= 1e-9 && mh > bestHg + 1e-9)) { best = md; bestHg = mh; pick = s }
            }
          }
        } else {
          // 超过 16：扩展阶段的候选选择分清晰的两步（不再用 mode 循环 / mode=2 死分支），目标都是让
          // min(标签 ΔE00, 1.4×暗标题 ΔE00, 1.3×亮标题 ΔE00) 与全部已分配工作区两两距离的最小值最大：
          //   第一步（干净候选）：从扩展候选 q ≥ WS_COLOR_MAIN_COUNT 中取未占用、色相未用、且标签/暗标题/亮标题字符串
          //     都未与已分配重复的候选；全部满足就看加权最小 ΔE00，平分再比 Σ 距离。
          //   第二步（兜底，仅当第一步无可选候选）：放开到全部候选（含主槽）与全部色相，只要求标签色字符串不与已用标签相同；
          //     若连这样的候选也没有（N 超过全池可用颜色数），则在全部候选里取加权最小 ΔE00 最大者——绝不返回 -1、不抛错、不产生 NaN。
          const consider = (s, needClean) => {
            const c = pool.cands[s]
            if (needClean && used[s]) return false
            const colStr = wsColorHslStr(c[0], c[1], c[2])
            const tStr = wsColorHslStr(c[0], c[3], c[4])
            const tlStr = wsColorHslStr(c[0], c[5], c[6])
            if (usedColor.has(colStr)) return false
            if (needClean && (usedHue[c[0]] || usedTitle.has(tStr) || usedTitleLight.has(tlStr))) return false
            let md = Infinity, sum = 0
            for (let q = 0; q < asg.length; q += 1) {
              const ai = asg[q]
              wsColorEnsureDist(pool, s, ai)
              const a = pool.dL[s * cn + ai], b = pool.dT[s * cn + ai], l = pool.dTL[s * cn + ai]
              const wb = 1.4 * b, wc = 1.3 * l
              const d = a < wb ? (a < wc ? a : wc) : (wb < wc ? wb : wc)
              if (d < md) md = d
              sum += d
            }
            const val = md + sum * 1e-9
            if (val > best + 1e-9) { best = val; pick = s }
            return true
          }
          let best = -Infinity
          for (let s = WS_COLOR_MAIN_COUNT; s < cn && pick < 0; s += 1) consider(s, true)
          for (let s = 0; s < cn && pick < 0; s += 1) consider(s, false)
        }
        if (pick < 0) pick = 0
        used[pick] = 1
        asg.push(pick)
        const c = pool.cands[pick]
        const color = wsColorHslStr(c[0], c[1], c[2])
        const title = wsColorHslStr(c[0], c[3], c[4])
        const titleLight = wsColorHslStr(c[0], c[5], c[6])
        usedHue[c[0]] = 1
        usedColor.add(color); usedTitle.add(title); usedTitleLight.add(titleLight)
        map.set(key, { key, hue: c[0], tone: pick % 3, color, title, titleLight, ts: c[3], tl: c[4], ls: c[5], ll: c[6] })
      }
      WS_COLOR_MAP_CACHE.set(snapshot, map)
      return map
    }
    function workspaceColorOf(snapshot, sessionId, cwd, colorMap) {
      if (snapshot === null || snapshot === undefined || typeof snapshot !== 'object') return null
      const items = Array.isArray(snapshot.items) ? snapshot.items : []
      const rows = items.filter((it) => it !== null && it !== undefined && typeof it === 'object' && typeof it.workspaceId === 'string')
      if (rows.length === 0) return null
      let item = null
      if (typeof sessionId === 'string' && sessionId !== '') {
        for (let i = 0; i < rows.length; i += 1) { const sids = Array.isArray(rows[i].sessionIds) ? rows[i].sessionIds : []
          if (sids.indexOf(sessionId) >= 0) { item = rows[i]; break }
        }
      }
      if (item === null && typeof cwd === 'string' && cwd !== '') {
        let best = -1
        for (let i = 0; i < rows.length; i += 1) { const p = typeof rows[i].path === 'string' ? normWorkspacePath(rows[i].path) : ''
          if (p === '' || !pathInsideWorkspace(cwd, p)) continue
          if (best < 0 || p.length > normWorkspacePath(rows[best].path).length) best = i
        }
        if (best >= 0) item = rows[best]
      }
      if (item === null) return null
      const rawKey = workspaceColorKeyOf(item)
      if (rawKey === '') return null
      const map = colorMap !== undefined && colorMap !== null ? colorMap : workspaceColorMapOf(snapshot)
      return map.get(rawKey) || null
    }
    function shortWorkspaceLabel(name) {
      if (typeof name !== 'string') return ''
      // R282：放宽英文显示——ASCII 可打印名最多 10 字符，含中文等非 ASCII 的仍按 6 字符截断。
      const trimmed = name.trim()
      if (trimmed === '') return ''
      const asciiOnly = /^[\x20-\x7E]+$/.test(trimmed)
      const chars = Array.from(trimmed)
      const cap = asciiOnly ? 10 : 6
      return chars.length > cap ? chars.slice(0, cap).join('') + '…' : trimmed
    }
    // R282：方案 A「哪空放哪」——判定工作区微标放标题行尾（top）还是副行右端（sub）。
    // CSS 依据（client.js 内 CSS 原文，皮肤 deepseek 即 [data-skin] 分支）：
    //   `.row` gap:8px, padding 左右 8px（[data-skin] 皮肤分支 padding:8px 9px 9px 11px，右内边距 9px）
    //   `.dot` 5px、`.pico/.pmono` 宽 12px 且 margin-left:-4px;margin-right:-5px（净占 3px）
    //   `.time`（B 层才渲染）font-size:9.5px、`flex:none`，如 '07:44' 约 23px
    //   `.txt` flex:1 → 264 - 2*(8+1) - 8(gap) - 5(dot) - 12+5(pico 净 7) - 23(time) = 202px（四舍五入后最坏 201px）
    //   `.ttlrow` gap:4px；`.ttl` flex:1;min-width:0；`.ttl` 13px/18px/600（紧凑卡 11.5px/15px/600；含 skin 与 current 行 700）
    const WS_LABEL_ROW_TEXT_W = 202 // 标题行理论可用宽度（px，按上面的 CSS 推算）
    const WS_LABEL_SAFE_GAP = 14 // 量测误差 + 字体回退差异 + 抗锯齿的安全余量
    const WS_LABEL_GAP = 4 // .ttlrow / .sub 的 flex gap
    const WS_LABEL_PAD_X = 4 // 微标内联 padding 左右各 4
    const WS_LABEL_CHROME = 11 // 内联 1px 描边 + 亚像素舍入余量（45px 上限来自 maxWidth:84px + 左右 padding 4/4 + 描边）
    const WS_LABEL_REMIND_W = 32 // `.remind` 实测宽：min-width 18 + 中文 2 字 21 + padding 10 = 31px，向上取整
    let WS_MEASURE_CTX = null
    let WS_MEASURE_CTX_TRIED = false
    const WS_CJK_RE = /[\u2E80-\u9FFF\uA960-\uA97F\uAC00-\uD7FF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/
    // 纯函数：文本像素宽。浏览器内用离屏 canvas measureText（模块级懒创建单例）；
    // 纯 Node（无 canvas）退回估算：中文按 fontSize×1、英文按 0.56×fontSize，保证离线测试可判。
    function measureTextPx(text, fontSpec) {
      const str = typeof text === 'string' ? text : ''
      if (str === '') return 0
      const spec = typeof fontSpec === 'string' && fontSpec !== '' ? fontSpec : '600 13px system-ui, "Segoe UI", sans-serif'
      if (WS_MEASURE_CTX === null && WS_MEASURE_CTX_TRIED === false) {
        WS_MEASURE_CTX_TRIED = true
        try {
          if (typeof document !== 'undefined' && document !== null && typeof document.createElement === 'function') {
            const cv = document.createElement('canvas')
            if (cv !== null && typeof cv.getContext === 'function') WS_MEASURE_CTX = cv.getContext('2d')
          }
        } catch (_) { WS_MEASURE_CTX = null }
      }
      if (WS_MEASURE_CTX !== null) {
        try {
          WS_MEASURE_CTX.font = spec
          const m = WS_MEASURE_CTX.measureText(str)
          if (m !== null && typeof m.width === 'number' && Number.isFinite(m.width) && m.width >= 0) return m.width
        } catch (_) {}
      }
      const size = (function () { const hit = /(\d+(?:\.\d+)?)px/.exec(spec); return hit === null ? 13 : Number(hit[1]) })()
      let w = 0
      const chars = Array.from(str)
      for (let i = 0; i < chars.length; i += 1) w += WS_CJK_RE.test(chars[i]) ? size : size * 0.56
      return w
    }
    // 纯函数：方案 A 落点判定。rowWidth 默认取 A 层标题行理论可用宽度；
    // titleW / labelW / remindW 是可选的实测注入（浏览器测试用，省略时按字体规格自行量测/估算）。
    // R283（先生拍板「优先保行高」）：subEmpty=true（该行副行最终没有文字）时一律判 top，
    // 绝不为了给标签落脚而把空的副行撑起来（那会把 done 未读行从 31px 抬到 44px）。
    // 此时标题行再挤也只能让 .ttl 自己省略缩短；其余返回字段照算，room 可为负，便于测试断言「负余量也给 top」。
    function workspaceLabelPosOf(opt) {
      const o = opt !== null && opt !== undefined && typeof opt === 'object' ? opt : {}
      const rowWidth = typeof o.rowWidth === 'number' && Number.isFinite(o.rowWidth) && o.rowWidth > 0 ? o.rowWidth : WS_LABEL_ROW_TEXT_W
      const label = typeof o.label === 'string' ? o.label : ''
      if (label === '') return { pos: 'sub', titleW: 0, labelW: 0, remindW: 0, rowWidth, need: 0, room: rowWidth }
      const titleW = typeof o.titleW === 'number' && Number.isFinite(o.titleW) && o.titleW >= 0
        ? o.titleW : measureTextPx(typeof o.title === 'string' ? o.title : '', o.titleFont)
      const labelW = typeof o.labelW === 'number' && Number.isFinite(o.labelW) && o.labelW >= 0
        ? o.labelW : Math.min(84, measureTextPx(label, o.labelFont) + WS_LABEL_PAD_X * 2 + WS_LABEL_CHROME)
      const hasRemind = o.hasRemind === true
      const remindW = hasRemind ? (typeof o.remindW === 'number' && Number.isFinite(o.remindW) && o.remindW >= 0 ? o.remindW : WS_LABEL_REMIND_W) : 0
      // 标题行里除了标题本身，还要占：标签宽 + gap、提醒胶囊 + gap
      const need = titleW + remindW + (hasRemind ? WS_LABEL_GAP : 0) + labelW + WS_LABEL_GAP
      const subEmpty = o.subEmpty === true
      const pos = subEmpty ? 'top' : (rowWidth - need >= WS_LABEL_SAFE_GAP ? 'top' : 'sub')
      return { pos, titleW, labelW, remindW, rowWidth, need, room: rowWidth - need }
    }
    function inWorkspaceScope(summary, id, scope, currentCwd) {
      if (scope === null || scope === undefined) return summary !== null && summary !== undefined && summary.cwd === currentCwd
      if (scope.sessionIds.has(id)) return true
      const cwd = summary !== null && summary !== undefined ? summary.cwd : undefined
      if (typeof cwd !== 'string' || cwd === '') return false
      for (let i = 0; i < scope.dirs.length; i += 1) if (pathInsideWorkspace(cwd, scope.dirs[i])) return true
      return false
    }
    function highlightTitle(title, search, prefix) { const text = typeof title === 'string' ? title : ''
      let key = typeof search === 'string' ? search.trim().toLowerCase() : ''
      if (key.indexOf('@pin ') === 0) key = key.slice(5).trim()
      else if (key.indexOf('@done ') === 0) key = key.slice(6).trim()
      if (key === '@pin' || key === '@done') key = ''
      if (text === '' || key === '') return text
      const lower = text.toLowerCase()
      const terms = key.split(/\s+/).filter(Boolean)
      const spans = []
      for (let ti = 0; ti < terms.length; ti += 1) { const term = terms[ti]
        let from = 0
        let guard = 0
        while (from <= lower.length - term.length && guard < 50) { const hit = lower.indexOf(term, from)
          if (hit < 0) break
          guard += 1
          spans.push([hit, hit + term.length])
          from = hit + term.length
        }
      }
      if (spans.length === 0) return text
      spans.sort((a, b) => a[0] - b[0] || b[1] - a[1])
      const merged = []
      for (let i = 0; i < spans.length; i += 1) { const last = merged[merged.length - 1]
        if (last !== undefined && spans[i][0] <= last[1]) { if (spans[i][1] > last[1]) last[1] = spans[i][1]
        } else merged.push(spans[i].slice())
      }
      const parts = []
      let at = 0
      for (let i = 0; i < merged.length && i < 50; i += 1) { parts.push(text.slice(at, merged[i][0]))
        parts.push(h('mark', { key: 'h' + i, className: prefix + '-hit' }, text.slice(merged[i][0], merged[i][1])))
        at = merged[i][1]
      }
      if (at < text.length) parts.push(text.slice(at))
      return parts
    }
    const MORE_BATCH = 10
    function projectBatchLimit(base, step, cap, batch) { const n = base + Math.max(0, step) * batch
      return n > cap ? cap : n
    }
    function csvEscape(value) { let s = value === null || value === undefined ? '' : String(value)
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
      if (/[",\n\r]/.test(s)) return '"' + s.split('"').join('""') + '"'
      return s
    }
    function rowsToCsv(rows, labels) { const head = [labels.state, labels.title, labels.wait, labels.tokens, labels.cwd, labels.id]
      const lines = [head.map(csvEscape).join(',')]
      for (let i = 0; i < rows.length; i += 1) { const r = rows[i]
        const age = r.phase === 'wait' || r.phase === 'fail' ? waitAgeLabel(r.waitMs) : ''
const tok = r.state !== null && r.state !== undefined && r.state.total > 0 ? String(Math.round(r.state.total)) : ''
        lines.push([r.phase === 'wait' ? labels.waitState
            : r.phase === 'fail' ? labels.failState
              : r.phase === 'run' ? labels.runState
                : r.phase === 'done' ? labels.doneState : labels.idleState, r.title, age, tok, r.cwd, r.id, ].map(csvEscape).join(','))
      }
      return lines.join('\r\n')
    }
    function copyText(text) { if (typeof text !== 'string' || text === '') return Promise.resolve(false)
      const fallback = () => { try { const ta = document.createElement('textarea')
          ta.value = text
          ta.setAttribute('readonly', '')
          ta.style.position = 'fixed'
          ta.style.left = '-9999px'
          document.body.appendChild(ta)
          ta.select()
          const ok = document.execCommand('copy')
          document.body.removeChild(ta)
          return ok === true
        } catch (_) { return false
        }
      }
      try { if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined
          && typeof navigator.clipboard.writeText === 'function') { return navigator.clipboard.writeText(text).then(() => true).catch(fallback)
        }
      } catch (_) {}
      return Promise.resolve(fallback())
    }
    const FX_KEY = 'dsh-pitwall:fx'
    const FX_HINTED_KEY = 'dsh-pitwall:fx-hinted'
    const DENSITY_KEY = 'dsh-pitwall:density'
    const WIDTH_KEY = 'dsh-pitwall:width'
    const HINT_KEY = 'dsh-pitwall:hinted'
    function readFx() { try { if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'off'
      } catch (_) {}
      try { const raw = window.localStorage.getItem(FX_KEY)
        if (raw === 'off' || raw === 'lite' || raw === 'full') return raw
      } catch (_) {}
      return 'lite'
    }
    function writeFx(value) { try { window.localStorage.setItem(FX_KEY, value)
      } catch (_) {}
    }
    function readDensity() { try { return window.localStorage.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'cozy'
      } catch (_) { return 'cozy'
      }
    }
    const DRAGW_KEY = 'dsh-pitwall:dragw'
    const DRAG_MIN_W = 264
    const DRAG_MAX_W = 460
    function readDragW() { try { const n = Number(window.localStorage.getItem(DRAGW_KEY))
        if (Number.isFinite(n) && n >= DRAG_MIN_W && n <= DRAG_MAX_W) return Math.round(n)
      } catch (_) {}
      return 0
    }
    function writeDragW(v) { try { if (v > 0) window.localStorage.setItem(DRAGW_KEY, String(Math.round(v)))
        else window.localStorage.removeItem(DRAGW_KEY)
      } catch (_) {}
    }
    const DRAGH_KEY = 'dsh-pitwall:dragh'
    const DRAG_MIN_H = 220
    function readDragH() { try { const n = Number(window.localStorage.getItem(DRAGH_KEY))
        if (Number.isFinite(n) && n >= DRAG_MIN_H && n <= 4000) return Math.round(n)
      } catch (_) {}
      return 0
    }
    function writeDragH(v) { try { if (v > 0) window.localStorage.setItem(DRAGH_KEY, String(Math.round(v)))
        else window.localStorage.removeItem(DRAGH_KEY)
      } catch (_) {}
    }
    function readWidthPref() { try { const raw = window.localStorage.getItem(WIDTH_KEY)
        if (raw === 'full' || raw === 'compact') return raw
      } catch (_) {}
      return 'auto'
    }
    function writeWidthPref(value) { try { window.localStorage.setItem(WIDTH_KEY, value)
      } catch (_) {}
    }
    function readFilter() { try { const raw = window.localStorage.getItem(FILTER_KEY)
        if (raw === 'wait' || raw === 'run' || raw === 'fail' || raw === 'today' || raw === 'week' || raw === 'month') return raw
      } catch (_) {}
      return 'all'
    }
    function filterMark(value, t) { if (value === 'wait') return t('markWait')
      if (value === 'run') return t('markRun')
      if (value === 'fail') return t('markFail')
      return t('markAll')
    }
    function filterLabel(value, t) { if (value === 'wait') return t('filterWait')
      if (value === 'run') return t('filterRun')
      if (value === 'fail') return t('filterFail')
      return t('filterAll')
    }
    function writeFilter(value) { try { window.localStorage.setItem(FILTER_KEY, value)
      } catch (_) {}
    }
    function readSearch() { try { const raw = window.localStorage.getItem(SEARCH_KEY)
        return typeof raw === 'string' ? raw : ''
      } catch (_) { return ''
      }
    }
    function writeSearch(value) { try { window.localStorage.setItem(SEARCH_KEY, value)
      } catch (_) {}
    }
    function writeDensity(value) { try { window.localStorage.setItem(DENSITY_KEY, value === 'compact' ? 'compact' : 'cozy')
      } catch (_) {}
    }
    function normCorner(v) { return v === 'tl' || v === 'tr' || v === 'bl' || v === 'br' ? v : '' }
    function isCornerKey(v) { return normCorner(v) !== '' }
    function cornerSideOf(corner) { return corner === 'tl' || corner === 'bl' ? 'left' : 'right' }
    const CORNER_LIST = [{ key: 'tl', labelKey: 'menuCornerTl' }, { key: 'tr', labelKey: 'menuCornerTr' }, { key: 'bl', labelKey: 'menuCornerBl' }, { key: 'br', labelKey: 'menuCornerBr' }]
    function cornerPosOf(corner, vw, vh, w, h, sidebarEdge) { const width = Number(w) > 0 ? Number(w) : 0
      const height = Number(h) > 0 ? Number(h) : 0
      const rightLine = Math.max(EDGE, vw - width - EDGE)
      const leftLine = Math.max(EDGE, Math.min(sidebarEdge > 0 ? sidebarEdge + EDGE : EDGE, rightLine))
      const x = cornerSideOf(corner) === 'left' ? leftLine : rightLine
      const y = (corner === 'tl' || corner === 'tr') ? EDGE : Math.max(EDGE, vh - EDGE - height)
      return { x: Math.max(EDGE, Math.min(x, rightLine)), y }
    }
    // R236：右栏边界只读缓存 + 几何计算。读数取不到 / 无效时一律回退 R231 的 vw - w - EDGE。
    function readRightbarOverride() { try { if (typeof window !== 'undefined' && window.__pitwallRightbarLeft !== undefined) {
        const v = window.__pitwallRightbarLeft
        return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null
      }
      } catch (_) {}
      return undefined
    }
    function measureRightbarLeft() { const over = readRightbarOverride()
      if (over !== undefined) return over
      try { if (typeof document === 'undefined') return null
        const col = document.querySelector('[data-rightbar-col]')
        if (col === null) return null
        if (col.closest('[data-rightbar-collapsed]') !== null) return null
        const r = col.getBoundingClientRect()
        const vw = typeof window !== 'undefined' ? Number(window.innerWidth) || 0 : 0
        if (!(r.width > 8) || !(r.left > 0) || (vw > 0 && r.left >= vw - 8)) return null
        return Math.round(r.left)
      } catch (_) { return null }
    }
    function rightPanelLeftOf(panelLeft, cachedLeft, vw, sidebarEdge) { const over = readRightbarOverride()
      let left = over !== undefined ? over : (typeof panelLeft === 'number' && Number.isFinite(panelLeft) && panelLeft > 0 ? panelLeft : cachedLeft)
      if (!(left > 0) || left >= vw - 8) return null
      if (sidebarEdge > 0 && left < sidebarEdge + EDGE + 120) return null
      return Math.round(left)
    }
    function cornerRightLine(vw, w, rightPanelLeft, sidebarEdge) { const fallback = Math.max(EDGE, vw - w - EDGE)
      if (!(rightPanelLeft > 0)) return fallback
      const minX = sidebarEdge > 0 ? sidebarEdge + EDGE : EDGE
      return Math.max(minX, Math.max(EDGE, rightPanelLeft - w - EDGE))
    }
    function readDock() { try { const raw = window.localStorage.getItem(DOCK_KEY)
        if (raw === null) return { side: 'right', center: true, top: 0, corner: '' }
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object') return { side: 'right', center: true, top: 0, corner: '' }
        const corner = normCorner(parsed.corner)
        return { side: corner !== '' ? cornerSideOf(corner) : (parsed.side === 'left' ? 'left' : 'right'), center: corner !== '' ? false : parsed.center !== false, top: typeof parsed.top === 'number' && Number.isFinite(parsed.top) ? parsed.top : 0, corner }
      } catch (_) { return { side: 'right', center: true, top: 0, corner: '' }
      }
    }
    function writeDock(dock) { try { const src = dock !== null && typeof dock === 'object' ? dock : {}
        const corner = normCorner(src.corner)
        const out = { side: corner !== '' ? cornerSideOf(corner) : (src.side === 'left' ? 'left' : 'right'), center: corner !== '' ? false : src.center !== false, top: typeof src.top === 'number' && Number.isFinite(src.top) ? src.top : 0 }
        if (corner !== '') out.corner = corner
        window.localStorage.setItem(DOCK_KEY, JSON.stringify(out))
      } catch (_) {}
    }
    function viewport() { const w = typeof window !== 'undefined' && Number(window.innerWidth) > 0 ? Number(window.innerWidth) : 1200
      const hgt = typeof window !== 'undefined' && Number(window.innerHeight) > 0 ? Number(window.innerHeight) : 800
      return { vw: w, vh: hgt }
    }
    const CARD_MIN_W = 200
    const READING_RESERVE = 190
    function cardWidthOf(vw, dragW, dockSide, sidebarRight, readMin) { const avail = dockSide === 'right' || !(sidebarRight > 0)
        ? vw - EDGE * 2
        : vw - (sidebarRight + EDGE) - EDGE
      const room = Math.max(80, avail - (readMin > 0 ? readMin : 0))
      const wanted = dragW > 0 ? Math.min(dragW, room) : CARD_MAX_W
      if (room <= CARD_MIN_W) return room
      return Math.min(wanted, room)
    }
    // R215：窄版按窄版自己的口径出宽度 —— COMPACT_W（264，窗口不够再按 room 夹紧）。
    // 以前 dragW>0 直接 return room：从满宽拖窄跨过 344 进窄版后，宽度会继承拖出来的那个值
    // （300 多），窄版不该这么宽。现在 mode==='compact' 一律回 264；满宽才吃 dragW（可以 344→460）。
    function cardWOf(mode, vw, dragW, dockSide, sidebarRight, readMin) { const room = cardWidthOf(vw, dragW, dockSide, sidebarRight, readMin)
      return mode === 'compact' ? Math.min(COMPACT_W, room) : room
    }
    function modeOf(expanded, vw, dockSide, sidebarRight, widthPref, dragW, readMin) { if (!expanded) return 'rail'
      const available = dockSide === 'right'
        ? vw - EDGE * 2
        : vw - (sidebarRight > 0 ? sidebarRight + EDGE : EDGE) - EDGE
      const usable = available - (readMin > 0 ? readMin : 0)
      if (usable < CARD_MIN_W) return 'rail'
      if (dragW > 0) { return Math.min(dragW, Math.max(80, usable)) >= CARD_MAX_W ? 'full' : 'compact'
      }
      if (widthPref === 'full') return Math.min(CARD_MAX_W, Math.max(80, usable)) >= CARD_MAX_W ? 'full' : 'compact'
      if (widthPref === 'compact') return 'compact'
      return usable >= CARD_MAX_W ? 'full' : 'compact'
    }
    function clamp(value, min, max) { if (max < min) return min
      if (value < min) return min
      if (value > max) return max
      return value
    }
    const SIDEBAR_CACHE = { at: 0, right: 0 }
    const SIDEBAR_KEY = 'dsh-pitwall:sidebar-right'
    const SIDEBAR_COLLAPSED_MIN = 52
    function readStoredSidebar(vw) { try { const raw = Number(window.localStorage.getItem(SIDEBAR_KEY))
        if (Number.isFinite(raw) && raw > 20 && raw <= vw * 0.5) return raw
      } catch (_) {}
      return 0
    }
    function writeStoredSidebar(right) { try { window.localStorage.setItem(SIDEBAR_KEY, String(Math.round(right)))
      } catch (_) {}
    }
    function computeSidebarRight(sidebarRect, chain, stopNodes, vw, vh, min) { if (sidebarRect !== null && sidebarRect !== undefined && sidebarRect.width > 8) { return Math.max(min, sidebarRect.right)
      }
      if (!Array.isArray(chain)) return min
      const leftMax = Math.max(40, vw * 0.03)
      let best = 0
      for (let i = 0; i < chain.length && i < 12; i += 1) { const cur = chain[i]
        if (cur === null || cur === undefined || stopNodes.indexOf(cur) >= 0) break
        const rect = cur.rect
        if (rect === null || rect === undefined) break
        if (rect.width > 8 && rect.width <= vw * 0.45 && rect.left <= leftMax && rect.right <= vw * 0.5) { if (rect.right > best) best = rect.right
        }
      }
      return best > min ? best : min
    }
    function measureSidebarRight(vw, vh) { let sidebarRect = null
      try { const node = document.querySelector('[class*="sidebarCol"]') || null
        if (node !== null) sidebarRect = node.getBoundingClientRect()
      } catch (_) {}
      let chain = []
      try { const hit = document.elementFromPoint(4, Math.round(vh / 2))
        let cur = hit
        while (cur !== null && cur !== undefined && chain.length < 12) { let rect = null
          try { rect = cur.getBoundingClientRect()
          } catch (_) {}
          chain.push({ node: cur, rect })
          cur = cur.parentElement
        }
      } catch (_) {}
      const stopNodes = []
      try { stopNodes.push(document.body, document.documentElement)
      } catch (_) {}
      return computeSidebarRight(sidebarRect, chain.map((c) => ({ rect: c.rect })), stopNodes, vw, vh, SIDEBAR_COLLAPSED_MIN, )
    }
    function sidebarRight(force) { const now = Date.now()
      if (!force && SIDEBAR_CACHE.right > 0 && now - SIDEBAR_CACHE.at < 260) return SIDEBAR_CACHE.right
      let right = 0
      try { const vw = Number(window.innerWidth) || 1200
        const vh = Number(window.innerHeight) || 800
        right = measureSidebarRight(vw, vh)
      } catch (_) {}
      if (right < SIDEBAR_COLLAPSED_MIN) right = SIDEBAR_COLLAPSED_MIN
      if (right > 0) { SIDEBAR_CACHE.at = now
        SIDEBAR_CACHE.right = right
        writeStoredSidebar(right)
        return right
      }
      const vw = Number(window.innerWidth) || 1200
      if (SIDEBAR_CACHE.right > 0) return SIDEBAR_CACHE.right
      return readStoredSidebar(vw)
    }
    function statusOf(statusMap, id) { if (statusMap === undefined || statusMap === null) return undefined
      if (typeof statusMap.get === 'function') return statusMap.get(id)
      return statusMap[id]
    }
    function titleOf(summary, t, state) { const own = typeof summary.title === 'string' ? summary.title.trim() : ''
      if (own !== '') return own
      const fromState = state !== null && state !== undefined && typeof state.title === 'string'
        ? state.title.trim()
        : ''
      if (fromState !== '') return fromState
      const tail = tailOf(summary.cwd)
      if (tail !== '') return tail
      return t('newSession')
    }
    function phaseOf(summary, status, state) { if (status !== undefined && status.pendingInteraction !== undefined && status.pendingInteraction !== null) return 'wait'
      const fromStatus = status === undefined ? undefined : status.running
      const running = fromStatus === true || (fromStatus === undefined && summary.running === true)
      if (running) return 'run'
      if ((state !== undefined && state !== null && state.failed === true) || (status !== undefined && status.completionFailed === true)) return 'fail'
      if (status !== undefined && status.completionUnread === true) return 'done'
      return 'idle'
    }
    function waitLabel(kind, t) { if (typeof kind !== 'string' || kind === '') return t('interaction')
      if (kind === 'approval' || kind === 'permission') return t('approval')
      if (kind === 'question') return t('question')
      if (kind === 'confirm') return t('confirm')
      if (kind === 'choice' || kind === 'select') return t('choice')
      if (kind === 'plan-review') return t('approvalPlan')
      return t('interaction') + ' ' + kind
    }
    function waitDetail(pi, t, cap) { if (pi === null || pi === undefined) return ''
      const capDr = typeof cap === 'number' ? cap : 12
      const capQ = typeof cap === 'number' ? cap : 42
      const capR = typeof cap === 'number' ? cap : 40
      var loc = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'zh'
      var short = loc.slice(0, 2)
      function pickLoc(obj) { if (obj === null || obj === undefined || typeof obj !== 'object') return ''
        if (typeof obj[loc] === 'string' && obj[loc] !== '') return obj[loc]
        if (typeof obj[short] === 'string' && obj[short] !== '') return obj[short]
        if (typeof obj.zh === 'string' && obj.zh !== '') return obj.zh
        if (typeof obj.en === 'string' && obj.en !== '') return obj.en
        return ''
      }
      var dr = pickLoc(pi.displayReason)
      if (dr !== '') { dr = dr.replace(/^允许本次操作使用 .{0,40}?权限[:：]\s*/, '')
        dr = dr.replace(/^Auto review (?:拒绝|接受)了此调用[:：]\s*/, '')
        if (dr.length > capDr) dr = dr.slice(0, capDr) + '…'
        if (dr !== '') return dr
      }
      var qs = pi.questions
      if (qs !== undefined && qs !== null && qs.length > 0) { var q0 = qs[0]
        var qt = typeof q0 === 'string' ? q0 : (q0 && typeof q0.question === 'string' ? q0.question : pickLoc(q0 && q0.display && q0.display.question))
        if (typeof qt === 'string' && qt !== '') return qt.length > capQ ? qt.slice(0, capQ) + '…' : qt
      }
      var r = typeof pi.reason === 'string' ? pi.reason : ''
      if (r !== '') return r.length > capR ? r.slice(0, capR) + '…' : r
      if (typeof pi.toolName === 'string' && pi.toolName !== '') return pi.toolName
      return ''
    }
    function waitDetailFull(pi) { return waitDetail(pi, undefined, Infinity)
    }
    function fmtSpan(ms) { if (!(ms > 0)) return ''
      if (ms < 60000) return String(Math.round(ms / 1000)) + 's'
      const totalSec = Math.floor(ms / 1000)
      const sec = totalSec % 60
      const min = Math.floor(totalSec / 60)
      if (min < 60) return String(min) + 'm' + (sec > 0 ? String(sec) + 's' : '')
      const hours = Math.floor(min / 60)
      const restMin = min % 60
      return String(hours) + 'h' + (restMin > 0 ? (restMin < 10 ? '0' : '') + String(restMin) + 'm' : '')
    }
    // R253：首字耗时（TTFT）用毫秒/一位秒，比 fmtSpan 的四舍五入秒更适合短首字。
    function firstTokenLabel(ms) { if (!(ms > 0)) return ''
      if (ms < 1000) return String(Math.round(ms)) + 'ms'
      if (ms < 10000) return (ms / 1000).toFixed(1) + 's'
      return String(Math.round(ms / 1000)) + 's'
    }
    function waitAgeLabel(ms) { if (!(ms > 0)) return ''
      const min = Math.floor(ms / 60000)
      if (min < 10) return ''
      if (min < 60) return String(min) + 'm'
      const hours = Math.floor(min / 60)
      if (hours < 24) return String(hours) + 'h'
      return String(Math.floor(hours / 24)) + 'd'
    }
    function timeLabel(ts, now, t) { if (typeof ts !== 'number' || !Number.isFinite(ts)) return ''
      const diff = Math.max(0, now - ts)
      const minutes = Math.floor(diff / 60000)
      if (minutes < 1) return t('now')
      if (minutes < 60) return minutes + t('minutes')
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return hours + t('hours')
      return Math.floor(hours / 24) + t('days')
    }
    const DOT = { wait: 'var(--dsw-alias-state-warn-primary,#f5a524)', fail: 'var(--dsw-alias-state-error-primary,#e5484d)', run: 'var(--dsw-alias-state-success-primary,#12a150)', done: 'var(--bio-mint,#1476ff)', idle: 'var(--dsw-alias-border-l3,#c8ccd4)', }
const PROVIDER_IMG = { opencode: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjOGZhNzlhIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMTYgNkg4djEyaDhWNnptNCAxNkg0VjJoMTZ2MjB6Ij48L3BhdGg+PC9zdmc+', deepseek: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTIzLjc0OCA0LjQ4MmMtLjI1NC0uMTI0LS4zNjQuMTEzLS41MTIuMjM0LS4wNTEuMDM5LS4wOTQuMDktLjEzNy4xMzYtLjM3Mi4zOTctLjgwNi42NTctMS4zNzMuNjI2LS44MjktLjA0Ni0xLjUzNy4yMTQtMi4xNjMuODQ4LS4xMzMtLjc4Mi0uNTc1LTEuMjQ4LTEuMjQ3LTEuNTQ4LS4zNTItLjE1Ni0uNzA4LS4zMTEtLjk1NS0uNjUtLjE3Mi0uMjQxLS4yMTktLjUxLS4zMDUtLjc3NC0uMDU1LS4xNi0uMTEtLjMyMy0uMjkzLS4zNS0uMi0uMDMxLS4yNzguMTM2LS4zNTYuMjc2LS4zMTMuNTcyLS40MzQgMS4yMDItLjQyMiAxLjg0LjAyNyAxLjQzNi42MzMgMi41OCAxLjgzOCAzLjM5My4xMzcuMDkzLjE3Mi4xODcuMTI5LjMyMy0uMDgyLjI4LS4xOC41NTItLjI2Ni44MzMtLjA1NS4xNzktLjEzNy4yMTctLjMyOS4xNGE1LjUyNiA1LjUyNiAwIDAxLTEuNzM2LTEuMThjLS44NTctLjgyOC0xLjYzMS0xLjc0Mi0yLjU5Ny0yLjQ1OGExMS4zNjUgMTEuMzY1IDAgMDAtLjY4OS0uNDcxYy0uOTg1LS45NTcuMTMtMS43NDMuMzg4LTEuODM2LjI3LS4wOTguMDkzLS40MzItLjc3OS0uNDI4LS44NzIuMDA0LTEuNjcuMjk1LTIuNjg3LjY4NGEzLjA1NSAzLjA1NSAwIDAxLS40NjUuMTM3IDkuNTk3IDkuNTk3IDAgMDAtMi44ODMtLjEwMmMtMS44ODUuMjEtMy4zOSAxLjEwMi00LjQ5NyAyLjYyM0MuMDgyIDguNjA2LS4yMzEgMTAuNjg0LjE1MiAxMi44NWMuNDAzIDIuMjg0IDEuNTY5IDQuMTc1IDMuMzYgNS42NTMgMS44NTggMS41MzMgMy45OTcgMi4yODQgNi40MzggMi4xNCAxLjQ4Mi0uMDg1IDMuMTMzLS4yODQgNC45OTQtMS44Ni40Ny4yMzQuOTYyLjMyNyAxLjc4LjM5Ny42My4wNTkgMS4yMzYtLjAzIDEuNzA1LS4xMjguNzM1LS4xNTYuNjg0LS44MzcuNDE5LS45NjEtMi4xNTUtMS4wMDQtMS42ODItLjU5NS0yLjExMy0uOTI2IDEuMDk2LTEuMjk2IDIuNzQ2LTIuNjQyIDMuMzkyLTcuMDAzLjA1LS4zNDcuMDA3LS41NjUgMC0uODQ1LS4wMDQtLjE3LjAzNS0uMjM3LjIzLS4yNTZhNC4xNzMgNC4xNzMgMCAwMDEuNTQ1LS40NzVjMS4zOTYtLjc2MyAxLjk2LTIuMDE1IDIuMDkzLTMuNTE3LjAyLS4yMy0uMDA0LS40NjctLjI0Ny0uNTg4ek0xMS41ODEgMThjLTIuMDg5LTEuNjQyLTMuMTAyLTIuMTgzLTMuNTItMi4xNi0uMzkyLjAyNC0uMzIxLjQ3MS0uMjM1Ljc2My4wOS4yODguMjA3LjQ4Ni4zNzEuNzM5LjExNC4xNjcuMTkyLjQxNi0uMTEzLjYwMy0uNjczLjQxNi0xLjg0Mi0uMTQtMS44OTctLjE2Ny0xLjM2MS0uODAyLTIuNS0xLjg2LTMuMzAxLTMuMzA3LS43NzQtMS4zOTMtMS4yMjQtMi44ODctMS4yOTgtNC40ODItLjAyLS4zODYuMDkzLS41MjIuNDc3LS41OTJhNC42OTYgNC42OTYgMCAwMTEuNTI5LS4wMzljMi4xMzIuMzEyIDMuOTQ2IDEuMjY1IDUuNDY4IDIuNzc0Ljg2OC44NiAxLjUyNSAxLjg4NyAyLjIwMiAyLjg5MS43MiAxLjA2NiAxLjQ5NCAyLjA4MiAyLjQ4IDIuOTE0LjM0OC4yOTIuNjI1LjUxNC44OTEuNjc3LS44MDIuMDktMi4xNC4xMS0zLjA1NC0uNjE0em0xLTYuNDRhLjMwNi4zMDYgMCAwMS40MTUtLjI4Ny4zMDIuMzAyIDAgMDEuMi4yODguMzA2LjMwNiAwIDAxLS4zMS4zMDcuMzAzLjMwMyAwIDAxLS4zMDQtLjMwOHptMy4xMSAxLjU5NmMtLjIuMDgxLS4zOTkuMTUxLS41OS4xNmExLjI0NSAxLjI0NSAwIDAxLS43OTgtLjI1NGMtLjI3NC0uMjMtLjQ3LS4zNTgtLjU1Mi0uNzU4YTEuNzMgMS43MyAwIDAxLjAxNi0uNTg4Yy4wNy0uMzI3LS4wMDgtLjUzNy0uMjM5LS43MjctLjE4Ny0uMTU2LS40MjYtLjE5OS0uNjg4LS4xOTlhLjU1OS41NTkgMCAwMS0uMjU0LS4wNzhjLS4xMS0uMDU0LS4yLS4xOS0uMTE0LS4zNTguMDI4LS4wNTQuMTYtLjE4Ni4xOTItLjIxLjM1Ni0uMjAyLjc2Ny0uMTM2IDEuMTQ2LjAxNi4zNTIuMTQ0LjYxOC40MDggMS4wMDEuNzgyLjM5MS40NTEuNDYyLjU3Ni42ODUuOTE0LjE3Ni4yNjUuMzM2LjUzNy40NDUuODQ4LjA2Ny4xOTUtLjAxOS4zNTQtLjI1LjQ1MnoiIGZpbGw9IiM0RDZCRkUiPjwvcGF0aD48L3N2Zz4=', opendesign: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjU2IDI1NiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMjU2IiBoZWlnaHQ9IjI1NiIgcng9IjgwIiBmaWxsPSIjMjAyMDIwIi8+PGcgY2xpcC1wYXRoPSJ1cmwoI2NsaXAwXzE1NDJfMzMzMikiPjxnIGNsaXAtcGF0aD0idXJsKCNjbGlwMV8xNTQyXzMzMzIpIj48cGF0aCBkPSJNMTI4IDQxLjUxMDNDMTc1Ljc2NSA0MS41MTAzIDIxNC40ODYgODAuMjMxNCAyMTQuNDg2IDEyNy45OTdDMjE0LjQ4NiAxNzUuNzYyIDE3NS43NjUgMjE0LjQ4MyAxMjggMjE0LjQ4M0g1My4wMjAzQzQ2LjY1MTcgMjE0LjQ4MyA0MS41MTM2IDIwOS4zNDcgNDEuNTEzNCAyMDIuOTc4VjEyNy45OTdDNDEuNTEzNSA4MC4yMzE1IDgwLjIzNDcgNDEuNTEwMyAxMjggNDEuNTEwM1pNMTI4IDU4LjgwNzFDODkuNzg3OSA1OC44MDc0IDU4LjgxMTQgODkuNzg0NyA1OC44MTEzIDEyNy45OTdDNTguODExMyAxNjYuMjA5IDg5Ljc4NzggMTk3LjE4NiAxMjggMTk3LjE4NkMxNjYuMjEyIDE5Ny4xODYgMTk3LjE4OSAxNjYuMjA5IDE5Ny4xODkgMTI3Ljk5N0MxOTcuMTg5IDg5Ljc4NDUgMTY2LjIxMiA1OC44MDcxIDEyOCA1OC44MDcxWiIgZmlsbD0id2hpdGUiLz48cGF0aCBkPSJNMTIyLjYxMSAxNjguNTk2TDk2LjI0MyA5OS4yMDYxQzk1LjM4OTYgOTYuOTYwNSA5Ny41ODI5IDk0Ljc1ODkgOTkuODEzNiA5NS42MjE5TDE2OS4yMzYgMTIyLjQ4QzE3Mi4wOTMgMTIzLjU4NSAxNzEuMzA2IDEyNy44NSAxNjguMjQ1IDEyNy44NUgxMjcuOTUyVjE2Ny42MDRDMTI3Ljk1MiAxNzAuNjg3IDEyMy43MDUgMTcxLjQ3NSAxMjIuNjExIDE2OC41OTZaIiBmaWxsPSJ3aGl0ZSIvPjwvZz48L2c+PGRlZnM+PGNsaXBQYXRoIGlkPSJjbGlwMF8xNTQyXzMzMzIiPjxyZWN0IHdpZHRoPSIxNzIuOTczIiBoZWlnaHQ9IjE3Mi45NzMiIGZpbGw9IndoaXRlIiB0cmFuc2Zvcm09InRyYW5zbGF0ZSg0MS41MTM0IDQxLjUxMzcpIi8+PC9jbGlwUGF0aD48Y2xpcFBhdGggaWQ9ImNsaXAxXzE1NDJfMzMzMiI+PHJlY3Qgd2lkdGg9IjE3Mi45NzMiIGhlaWdodD0iMTcyLjk3MyIgZmlsbD0id2hpdGUiIHRyYW5zZm9ybT0idHJhbnNsYXRlKDQxLjUxMzQgNDEuNTEzNykiLz48L2NsaXBQYXRoPjwvZGVmcz48L3N2Zz4=', bailian: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTYuMzM2IDguOTE5djYuMTYybDUuMzM1LTMuMDgzTDYuMzM3IDguOTJ6IiBmaWxsPSIjMUM1NEUzIj48L3BhdGg+PHBhdGggZD0iTTIxLjM5NCA1LjI4OHMtLjAwNi0uMDA2LS4wMS0uMDA2TDE3LjAxIDIuNzU0IDYuMzM2IDguOTJsNS4zMzUgMy4wODIgOS43MDEtNS42LjAxNi0uMDFhLjYzNS42MzUgMCAwMC4wMDYtMS4xdi0uMDAzeiIgZmlsbD0iI0FBOUFGRiI+PC9wYXRoPjxwYXRoIGQ9Ik0yMS43MSAxMi40NjVhLjYyLjYyIDAgMDAtLjMxNi4wODVzLS4wMDYgMC0uMDA5LjAwM2wtNC4zNzUgMi41MjggNS4wNSAyLjkxNWguMDA2YTIuMDYgMi4wNiAwIDAwLjI4LTEuMDR2LTMuODU1YS42MzcuNjM3IDAgMDAtLjYzNi0uNjM2eiIgZmlsbD0iIzAwRUFEMSI+PC9wYXRoPjxwYXRoIGQ9Ik0yMi4wNiAxNy45OTZsLTUuMDUtMi45MTVMNi4zNCAyMS4yNDJsNC4yNyAyLjQ2NXMuMDE2LjAwNi4wMjIuMDEyYTIuMTAyIDIuMTAyIDAgMDAyLjA5MyAwYy4wMDYtLjAwMy4wMTYtLjAwNi4wMjItLjAxMmw4LjUzOC00LjkzYy4wMDMgMCAuMDA2LS4wMDMuMDEtLjAwNi4zMjEtLjE4My41ODktLjQ1Ljc3NS0uNzcyaC0uMDA2bC0uMDA0LS4wMDN6IiBmaWxsPSIjMDBDRUM5Ij48L3BhdGg+PHBhdGggZD0iTTExLjY3MiAxMS45OThsLTUuMzM2IDMuMDgzLTEuNDQ0LjgzMi0zLjYwNSAyLjA4M0gxLjI4Yy4xNzMuMzAzLjQxNi41NTUuNzA5LjczOGwuMDc4LjA0NC4wMTYuMDEuMDIuMDEyIDQuMjMyIDIuNDQyIDEwLjY3MS02LjE2MS01LjMzNS0zLjA4MnoiIGZpbGw9IiMwMEVBRDEiPjwvcGF0aD48cGF0aCBkPSJNMTIuNzQuMjljLS4xLS4wNi0uMjA4LS4xMDctLjMxNS0uMTQ4LS4wMi0uMDA2LS4wMzgtLjAxNi0uMDU3LS4wMjJhMi4xMjEgMi4xMjEgMCAwMC0uNy0uMTJjLS4yMzMgMC0uNDU3LjAzOC0uNjY4LjExbC0uMDMxLjAxYTIuMTk2IDIuMTk2IDAgMDAtLjM3Mi4xN0wyLjA2OCA1LjIyMnMtLjAwMyAwLS4wMDYuMDAzYy0uMzI0LjE4My0uNTkyLjQ1MS0uNzgxLjc3M2guMDA2bDUuMDQ5IDIuOTE4TDE3LjAxIDIuNzU4IDEyLjc0LjI5eiIgZmlsbD0iIzczNDdGRiI+PC9wYXRoPjxwYXRoIGQ9Ik0xLjI4NyA2LjAwMUgxLjI4QTIuMDYgMi4wNiAwIDAwMSA3LjA0MXY5LjkxNWMwIC4zNzguMS43MzUuMjggMS4wNDNoLjAwN2w1LjA0OS0yLjkxOFY4LjkxOWwtNS4wNS0yLjkxOHoiIGZpbGw9IiMwNDIzREEiPjwvcGF0aD48L3N2Zz4=', trae: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjZTZlZGYzIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMjQgMjAuNTQxSDMuNDI4di0zLjQyNkgwVjMuNGgyNFYyMC41NHpNMy40MjggMTcuMTE1aDE3LjE0NFY2LjgyN0gzLjQyOHYxMC4yODh6bTguNTczLTUuMTk2bC0yLjQyNSAyLjQyNC0yLjQyNC0yLjQyNCAyLjQyNC0yLjQyNCAyLjQyNSAyLjQyNHptNi44NTctLjAwMWwtMi40MjQgMi40MjMtMi40MjUtMi40MjMgMi40MjUtMi40MjUgMi40MjQgMi40MjV6Ij48L3BhdGg+PC9zdmc+', qwen: 'data:image/svg+xml;base64,PHN2ZyB2aWV3Qm94PSIwIDAgMjQgMjQiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTEyLjYwNCAxLjM0Yy4zOTMuNjkuNzg0IDEuMzgyIDEuMTc0IDIuMDc1YS4xOC4xOCAwIDAwLjE1Ny4wOTFoNS41NTJjLjE3NCAwIC4zMjIuMTEuNDQ2LjMyN2wxLjQ1NCAyLjU3Yy4xOS4zMzcuMjQuNDc4LjAyNC44MzctLjI2LjQzLS41MTMuODY0LS43NiAxLjNsLS4zNjcuNjU4Yy0uMTA2LjE5Ni0uMjIzLjI4LS4wNC41MTJsMi42NTIgNC42MzdjLjE3Mi4zMDEuMTExLjQ5NC0uMDQzLjc3LS40MzcuNzg1LS44ODIgMS41NjQtMS4zMzUgMi4zNC0uMTU5LjI3Mi0uMzUyLjM3NS0uNjguMzctLjc3Ny0uMDE2LTEuNTUyLS4wMS0yLjMyNy4wMTZhLjA5OS4wOTkgMCAwMC0uMDgxLjA1IDU3NS4wOTcgNTc1LjA5NyAwIDAxLTIuNzA1IDQuNzRjLS4xNjkuMjkzLS4zOC4zNjMtLjcyNS4zNjQtLjk5Ny4wMDMtMi4wMDIuMDA0LTMuMDE3LjAwMmEuNTM3LjUzNyAwIDAxLS40NjUtLjI3MWwtMS4zMzUtMi4zMjNhLjA5LjA5IDAgMDAtLjA4My0uMDQ5SDQuOTgyYy0uMjg1LjAzLS41NTMtLjAwMS0uODA1LS4wOTJsLTEuNjAzLTIuNzdhLjU0My41NDMgMCAwMS0uMDAyLS41NGwxLjIwNy0yLjEyYS4xOTguMTk4IDAgMDAwLS4xOTcgNTUwLjk1MSA1NTAuOTUxIDAgMDEtMS44NzUtMy4yNzJsLS43OS0xLjM5NWMtLjE2LS4zMS0uMTczLS40OTYuMDk1LS45NjUuNDY1LS44MTMuOTI3LTEuNjI1IDEuMzg3LTIuNDM2LjEzMi0uMjM0LjMwNC0uMzM0LjU4NC0uMzM1YTMzOC4zIDMzOC4zIDAgMDEyLjU4OS0uMDAxLjEyNC4xMjQgMCAwMC4xMDctLjA2M2wyLjgwNi00Ljg5NWEuNDg4LjQ4OCAwIDAxLjQyMi0uMjQ2Yy41MjQtLjAwMSAxLjA1MyAwIDEuNTgzLS4wMDZMMTEuNzA0IDFjLjM0MS0uMDAzLjcyNC4wMzIuOS4zNHptLTMuNDMyLjQwM2EuMDYuMDYgMCAwMC0uMDUyLjAzTDYuMjU0IDYuNzg4YS4xNTcuMTU3IDAgMDEtLjEzNS4wNzhIMy4yNTNjLS4wNTYgMC0uMDcuMDI1LS4wNDEuMDc0bDUuODEgMTAuMTU2Yy4wMjUuMDQyLjAxMy4wNjItLjAzNC4wNjNsLTIuNzk1LjAxNWEuMjE4LjIxOCAwIDAwLS4yLjExNmwtMS4zMiAyLjMxYy0uMDQ0LjA3OC0uMDIxLjExOC4wNjguMTE4bDUuNzE2LjAwOGMuMDQ2IDAgLjA4LjAyLjEwNC4wNjFsMS40MDMgMi40NTRjLjA0Ni4wODEuMDkyLjA4Mi4xMzkgMGw1LjAwNi04Ljc2Ljc4My0xLjM4MmEuMDU1LjA1NSAwIDAxLjA5NiAwbDEuNDI0IDIuNTNhLjEyMi4xMjIgMCAwMC4xMDcuMDYybDIuNzYzLS4wMmEuMDQuMDQgMCAwMC4wMzUtLjAyLjA0MS4wNDEgMCAwMDAtLjA0bC0yLjktNS4wODZhLjEwOC4xMDggMCAwMTAtLjExM2wuMjkzLS41MDcgMS4xMi0xLjk3N2MuMDI0LS4wNDEuMDEyLS4wNjItLjAzNS0uMDYySDkuMmMtLjA1OSAwLS4wNzMtLjAyNi0uMDQzLS4wNzdsMS40MzQtMi41MDVhLjEwNy4xMDcgMCAwMDAtLjExNEw5LjIyNSAxLjc3NGEuMDYuMDYgMCAwMC0uMDUzLS4wMzF6bTYuMjkgOC4wMmMuMDQ2IDAgLjA1OC4wMi4wMzQuMDZsLS44MzIgMS40NjUtMi42MTMgNC41ODVhLjA1Ni4wNTYgMCAwMS0uMDUuMDI5LjA1OC4wNTggMCAwMS0uMDUtLjAyOUw4LjQ5OCA5Ljg0MWMtLjAyLS4wMzQtLjAxLS4wNTIuMDI4LS4wNTRsLjIxNi0uMDEyIDYuNzIyLS4wMTJ6IiBmaWxsPSJ1cmwoI2xvYmUtaWNvbnMtcXdlbi1fUl8wXykiIGZpbGwtcnVsZT0ibm9uemVybyI+PC9wYXRoPjxkZWZzPjxsaW5lYXJHcmFkaWVudCBpZD0ibG9iZS1pY29ucy1xd2VuLV9SXzBfIiB4MT0iMCUiIHgyPSIxMDAlIiB5MT0iMCUiIHkyPSIwJSI+PHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzYzMzZFNyIgc3RvcC1vcGFjaXR5PSIuODQiPjwvc3RvcD48c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiM2RjY5RjciIHN0b3Atb3BhY2l0eT0iLjg0Ij48L3N0b3A+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PC9zdmc+', qwenwork: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAgAElEQVR4Xu19d5QdxZnv78a5k6MmaZRQzhGECMZkWSAQyTjsYnsX2+tdv3Nsv+P3dv2HD2ffe/v2OOFde717MLbXrG3CQ4CEhDAIy4BEUM4B5cTMaLIm3XzfV3Wnh56e7q7qcMMIfvf0ud1VX1VXffXrr7+urqr2YAyjguD3+2sTiUSdx+OpS6VSNV6vdx79X0/bVBIp1aahcJ2crIUbyZrFWQl3M389GfrvJX2doO3dZDJ5gP7bSW+tFN4aiUQukUi3eU75C49IIF/Q2NhYE4vFZhN5l1ADLKKg2bQ10VZNDRGisGFZaiSjbCwTwirhjOKt5O9muBUZig/T1kG6vECHR2nbQ8d74vH4YdpvN02cJ8hnQgdqamrm0/+tpOBbSLGMxPVqAZXFGZHQjoUzipMNk4mXzctqGc3CtbCTnvTfQn97yVD8ifbfIMNygI5jhglyiLwj9Lhx4xaTcu+j3dW0zSMF+lm4EXkVqMNlZGTi3crHLFw2TBQnKpMCp+kJcdoOkvzL1DYvErn3iBJkE3lB6PLy8spgMHgv7T5CSmL+b9Cq4mXIKGo0mTzMwkXxsmXKBaGNICgfs9Jbqc2eImKvo/2uUcJZRk4JXV1dPd7n8/0V7X6ZtqtYmKIsqw0nQ0ZRY8rkYRYuknESJoqTKZMCp7J6YUTq0xT+G/K3f0OHF0YJZAk5ITT5xg2kgL+l7VHa6vUe4qw2qkyY1TzthJvFOwkTxYnKo4ZTWUH6VtqeJGL/G/03mwlmAlkldF1dXTH9fY0U8h0icpNaMZkin2y+ds5nFidTFithojinJDWCrP50cIHa+CfkijxB+/0iYbfgEwm4BXrYW+n1en9HlfwyHZZpFcO63dRdb+p9LYzi9MK1YWb5GsGtssjCSdo8Qhltd1Kbs3Y/R3fhE6IEbiDjhCarXFtSUvI4NdKPaGtUiJwJIshChvhW4z+BPqi9G+jvC0Tq8bS/HRm21hkldENDw0oiwnO03UGVGcUIrVXWi7cKvTxlCWy3PHbK+TEDU9BS0tMan893PJPWOlOEDtTX1z9G/7+gSoxjVtkOUcziRCTSI7VMmBJuBNF5c4VMlMuCvywFKmM1/T1MpA4QqbfSvvErXZtwXQvkK9cHAoEnSBmrrTzwiB4+7DwoGcU5CTMKlwmTkZGJs5PGqgyDnfPrwUD+5UQi8XW43BPiqoUeP378QroK19F2g1Gl3bK4snFOIHJB1JCRk5HJNKySMYOYSZZ6JW3byFq3ioRl4Rqh6eHvVvp7kRptisjFkIFbroBsOayQVxYy+bldJ5lzysBN4puUqZbOcx+Reg+R+rSRkBW4QujGxsY19BT7LBW8SkYRdhpKLeMkvQhu5GEGqxdqLiDThi6ihLb7iD9H6LxHRcIiOCZ0Q0PDA9Qgv0O6YCPg1JLYSe80X7chS2CjC9VOPTNdPzv5C9IU0HYPkfoYkfqImaAIjgg9ZJkZmYuUMG3B7VReDafpGdzIwwmsENUK7OQhSpNJ6yw4d4C2u4lPh51YatuEpgfAW6iAzM0QWmYr1kc2zE64LEQXpdP8FVipq1UY6TzPwUh9F/nU79v1qW3VuKmpaQFdRa950tOehsNluqlk5WTTGoXL5CmyRmbyMvnrQTadlbKKziuTvyhcD5mSJVxKJBK30/9+kaAWXpGAFpMnT64nIj9Nt4Y6bSFlLZmMnGxaI8jkKZuXArW81bQfZ1gkM0Ot3+9/GpoZSjKwROilS5cG4vH4k7Q7hxVSljSycnoysuFGYSKYyYjSy5RBBjJp3CxnNmGDzByUbg65HoxrAZGsGpZ8aLpqHiPlPKoupBNyaeWMFG8lXHRemTRO4YR8CjJdTjfzchsqfs1g5aTjLWbyakjXasKECXdQ5hso84AVf07WfxP5p2ZxMmGiYydhmSivlTAncVbPoYaMnIyMGjryMXJv7ybP4DU9eS2kXA62hAD9/QJD5t+KBZK11rLxorQKrJ7TSEYmnVU4ydNJWjdhlagyMMiTDWRi3BunF6mFFKHpCvknUuRU9Qmdkk5EOJk8rMKtPLNRVga38s0E+WTg4nmnMg6KhBiEPvSQq/Ej6JBfz/oaQcb6yeYlCzsXndtl8DKvLpX27XjO7mb/ccJCukDeo/+TZkKmhCZXo4iujGeokRvM5GTIKhumPnaDdHbytwO9vJiFisfiiMViSCQS/Njj9bp63kwgT8vnpXKx9x9PwWSRG1NCV1ZW/h0R+kt2bx0yBBZBRl5Gxgrs5sfvWExVpK/LRb2IlvsQu7MWZXfMQmBFI3qbEoh2UDgGEIwEyFh7uMW2q99cIYflZe9AOoYstS4MW27KlCl1ZFXYqjgjrLOoMrJPzaKeAvWxTHqjMKM4p8dGYfFojBN7/J0LcN+aNYhfW8O6O9Nx8Tj877XjhRdfxIVX9/E1+PzBgGFeRuFWZM3CzeLspNFCVk6BpHwz6W0x0ssljIKhhS4vL/8eWedV2nCR9bJrla26BrJhMnF68XrHumFD/nFPQQSRZBixz5Thmu99HtO+dRu6ZgTRGQijI5jeukJRdM8Oof7eBShZ0IDT8eOInupBNJhCQdwn7WOL6qKGG8TMFiTrVUpybFHJLXqRujlMmjSJWWX2Hr1GCbNiKYzirFo9UbxRmJVyWT3WhqUSSUSjUQQnVmD16tUo/euFKCoqwqmiyzzeo0muTBW+aqAMAwMD6P3VPrz00kuInO1CMBhknuJIeYsWVKb8ZuGieFE6NazIKpBMc4msNFu8c9T0LV0LXVVV9W26Cu5SZ65YKK3l1LNcSpwIonRGVlELGWtqJmvlWEHcl0Q4FsHAtH40fPZ6zP/xgyheNR29oQS6/OGPejU0UMK7AxEMlhB/b25CxZrZCPsS6Og5gVh7Egh44RtivoweP4YoJr30ED/f0kaM0tZVV11VTuzfRwkmMULLXqlO5EQyMmmchFk9Zr5wzJPAwkULMfVbt2LWrFk4OK4r3ZMBa2AN4PP5ML+9CkeOHMEHj2/Grl27EEx4h31vmToYhVtJKyMjk1aBFVkFFtKcJZ4upP8edeAoC02+8+eIzF9WMpa1wEbWWnQsI2OUr0yYHkTn00Id30WuhHdiFRp/vBILv70Kiall+LCgD0n5hhgFlralcACeq8pRe9989F1dhvazzYgNdsE/6JfSmR6MyCGT1iksENMuKugZ7yidZ586UEtob0VFxU+pwpM14ZYIJCKMURp1uEy+RmEy8WbpjOKYZS6c3oB/+Pu/R+mnpnCLHE0ldGXtgPd6JD3sLokH59+OaHEQfYdb0Nvby624jB5l42Uv/nwGlb8yle6XHr56RhB6ypQpC+jvH7XhbsBqYxjJyITJ5G0VzMf1hgKY9sSD8F5Th754GHGv+1aI5RlJxdFSF0flTdNQv3IujlS2I360ldycCIKxgHRvCEMmdJFHYEvLrYeqC28EcSsrK79JCrh5VDIVZKyrmZwIsvmI5ETW3ixcD5FkjI0Hx7Sv38R7NZLySW2Bnl74HaA2VIGrly/HpxuW4Xx7Gy6fucRv516f/jAcq3q3ogNZ2HU3bKTzUfnbUqouvGFCz507NxiLxX7s0Uyr0oMsQUTEU+JlyCnTUKJjM4jS9hX2Ydndt8J7YyOiybisgbQNz9A24Iuj3xtD34IS1N+/CMFp1bgweBSxs4OIBVL08CjXf21FF0YQ8cIJHORdQWl/haFlxYYJXVRUtICc7O9RpNeIQGrIkkwvzIjEemSXSWd2rA6XqZPR8WAwiuU33ojY0ipuOZ3TwxqYf83Ks2zCHMy5/npMHKjAqTOnEbs8yP1raHSnB71wB0RyBS6cv4byYJ/DYB82+mgEHZH5NvrzqyUVEpgRQYbAZmEiQsrKGB2LSCwN0lRCarBt5sAa/0RRF7omeFHy45twzaZvoOxLCzE4IYxwIkLlc33twxFwTZfuwj/EXY5hC03+8/cpYpqdrh4nBNaTlVGcjIwMRPko8YPBCBaSL5tYUp0TC60Ga6NkPMHaDPcuuAWVM6cAx3vQ0tICb8rDjJMoC1O4YDWzCiovu5LZ+jBpCz1r1qxqarhFrCJmFtlqnCyB9WRFx0qYWbyRnBlky5trJKhIkUQcu2rb4V89FYvWfw31T9yD6OxCDJYOZoyUIl1YPa8oPxl40h9iZUv1pgkdiUTm0F+tRsiUkDLkUYcZEdSMpHaO1eFGRBbl4YaSswnW68L86Lvuugv/+M//jCX3r0RBQQEP1xLMjbqZ5eFG/lZBdWTcZRxOE5oKsYRuU4YlkSWNDIwIb+XYDWTjHNkAH+1HW78/jq7kAPYti2HGP9+LFev+DsmvTUKkMIJwMDwslw3Y4YVDsJMtYTv8IZBOvnjon8fq3TbUBdS76tVhZvkYxevlYXSsjVPDSjorsshuA9kG6w2hOy6mTZ2Kq/7+H+CdchLPPPssuvec42NDPJr+azNdmkEmnYyMFTk9KOnIIC9mdWe1o/w8s9RCyhVmdKXpxZmFGUEbZ+XYaF/v2CzOiuxYgGKJm4N9uFQ4iI6vTsJ1ZK1nktWOkPUOp8KI+GOuWGwZ/Yg44ATqi4D2GYc93smTJ5fTzgTDVBA3uogkoovDybEoXC9O9kIZ62ANzvxo5k/ff//9ePQHP8Dtd62Clyw1C88W7FpfI7D8dPJkHC4nS+1lDnUVCxERT7vpxauP9SB7AZgdq8ONzimbhx7080kiA9+4yQrYrfhwaQd6ZoVQ98RqLN7wNwjeOw3hWjbLJprx/ussgXF4HF2s/jraCWljjYgtktGSwYyMZjCLF6WVgZ087KTJJ/DRgWSZ2fjt73//+1j13a9j4sSJSMTiUH+e2s16ZsI6G4BxuN5PFaljHfF639tmUCpnVjAmI3rYUmD2EKaNV2NUnqm0bHOoP30LKkoyU4TCy0HehVUWC/JZ1UmYl0v2QRNRH1KXY642di7ARvPFE1HsaupE+SOLcO2q6ejYuBH9P9sGdEcR7AmkdSHKSAJuk1kCdb7q6upPsbXD2JFiUfUazSxOHa8+NpKTPTbLk613wZ7ap189D59ZuRLX3P5pzFu8GBNL69HZ2YlIVz9/Y+bxjs7fKE+z8g/4IiitrET5qpk5f1PoFlg9in0FWLhwIVbNvBmt4V5cPtrM1xExGs2nhhFhrRLZirwZBwl/8tXU1HyFdq7WxphZIqdWSkRqPSizq9tDEfR5ouhZXYVrv/sA6r9xHWLXjsPgnBIkFlYheMckFN1N/mEgiXO9x+BrB7wBH3wJj9SoNDXU5SpIBDDY0oPG2+aivqASfX7DtU7GFKLkPw8ihs6pftTfvQBVy6fgNE4hebIXSX+S9Ob60PgRsEJmNQw4c5ZZ6P8Dg4WlZSyyFQtrJCeKY8epZIpbjrKmGjz00EO45tG7UF9fjy5fmFsa5jLx/3gChYVFuH36ckycOxfF56P48MMP4UkgPcbBM/ocZpZZOWaWns3S3oMTWLjsasRLfIZu2lhEMpXk9ZlRNRFLb7oJcwsn4oNzpxFtT3+aW8boMFghqBVZPei0VZAR+oe0X2BEUCWhFXLqHVslv5d7wB5EfGRB4hG0zglj4sM3YNpjK+H5VCN6gzH0+CPD44aVjYEpqrVwAMmJJai4exZ6ry5Dx4eX0BltRlF/6COSWiE16d7n9cGzvxu+HW2on9aEGYUNaC+MOG6YfICiv8uBKPpDdPXf2IjaBxYiVuRDV/cJJNuJ8NQWvlTaYjups5O0aujkU8wIPWpVR5H1NCO9+lgPMuTn/0jP4WN3vGXLluHGb30eK1asQE95kofLQJmjx57k18z+NDzFxQgfa0NfX1/avzYps14cP/Z7uMXfcegNtAwOonh2HUpKSq8oa83A7nahUAh3zLoOE5ctRtHFGC6cO4dUzPijqm4R1QEKPDNnzuSlsOvg68Vrw2TyVu8zcpyr7kT11Ksw/m+uw4L58xH1paSJrAtyGQKBAKKnOrCRnurjfziGZCSChoEyHq3uDRGVn/eqJJLcBQpNH4c1a9bA//kZPP9zRb1cxulbuHwCe/guSHqxfccOHPvha8CRi/C2eUcNUxVxRYGsnBmM8mAPhY+xHTPLawZRvKyMAm5VSYHL/vIz+OIXvgDf7Kr0OhgOX2qw6jOrM66gHEuWLMHNtYvQ1tmJ/rMdPF7bGyKCl+rEytkW7sYuaugdrXtRWlODksk1vL7M579SwGfLxJOYRHe6zy1ZicGSAFrfP5Hu7bHQtm7B7IIYJrQCM3fCzI0wu12bhSlQ1lE+O74LK762BlVfXYZzZf2IJROuzBRRfERljl7v3GKMWz0PgamVOBb5ALFzg4j7UwjxOXoj+2H1yp0ayrQw7kdRMoDggX5cWrcfsbPduLFwFuITC+GPp3sRrgSwNmBLNjTXhFFz03SUl1XgzNG98Fw27UbThVV5NUTW3Tdu3LjHtIFmJzQjtxlh1WFa8vN/pH3mqptm83EH7NbNCm+/6uZQ5ugtapiBeddcg6nhKpw/fw7x3vCI3hARlPKzB0ZW3jMXD+PN997D6eLL3Hf3l4auKP86hXRv0qcbFuG908cQOdDqeIaMm+AW2o5VVstow8yODcPTBhrV/+N6BKZV8rUpJDnlCF3BMMLlXvhum4CCz0xBX2QAzX0n4Ouie4bfy6c0MQitytAtoDBWiILuFAZfPY0IbeXFJbi6bDq6KxJk5pIZX/4g0/DwhvKgtySJ3iqg89l9Yt3owE4akXVmEPrQ6jhZcuodm5Gf/bPCsqfqiV9ZgcLCwqzeqtm5k2R1yssrsGrmDRg3dSp8p/rQ2to6Yo6eqBHU9fEF/Ojq6sLBw1ux+9RJeKaVo7a2lhNapmHyHexFFXuGaPndzoyP3LOiL8PvplgltzbMKA89OQY2Rw5+H5IFXkR92SOzAqayGLk8e2o74Fk5CTOe+QtU/uxOPkLtUmkHe/MwoudCRG4fyRb4/KhqqUR83Ukcuv/X6PrmH1H+wSBm91UK0+c72OqroLbibZbBqlghM4OuD61ATV4ZciphIhk9OXZnZ+sjV3x2HrfU1tfxdA/M5y1I+TBjxgzcO/MmhMlC9x9tRThM/rXvo1fBaousDRveT6VXF4164jh27Ch2Hd2Cboorm9WYrmfCvbXxsgkf2cLBwUGc/9W76TmNHvf9aKtkZlCmYA0HmGWiyGlltOF6cnrnYGH8wY83vPXCZxJsjl5/Mo7uJV5MWn4nKu+fh1deehF4/iwf1VcbLuZyolIrC5wXxgMo9AaQ3JHAyXc2ouO5A3jwgQcQf2gSj28pGDTJZWxAaU83YDefURZa5lZoJCNrnfXAXmywFxP5YKHVUNaYm1AyDsuWL8cN5bNx/uJFRFouc8urlFK2nuyhivdfX27F+++8gx2Xj6BuwgQU1leMKWuttdBeyfrLwC6ZGXTvE1pXw8i1cOKGaPeNzpNrKHPvWgr60RoaQMuXG7Ho6S+jeuVsXCrvNqyLNkwBs9hsq4iWoGywEKEnzmHng0+iY/NRTOstxydwBql17BRYJbaZnPpY9vz5AGaNiotL8OijX0VJU5OhVZWpE5Nh8/3Y+s+v/+IXaG5uTq9TN4YhU28GJ1bYDMMW2oqFlCGwEiZrrWXPnQ9gL4BOLIij+qvLhl/QKLBTB/7pid0ptD2xc8wTWgZmZHZKdGmXw0hGFKaEWzkeC2CkZnPz2BevjBpB7w5kSH4i9cGDB/iY67Goj3yBV1Z5RuSWIbBemPF5WR+0s6s0Gwj74vCVBREsLkDcI36YE+mZrfOc6osiEY9l5Q1ppiCysKJ4p1CWAhNaZDVkLLNVUsucdyxCzyIb1VMZo32lQkRmUbwMDHvDRSSXJawo3ZXcgDIYq/X3DvX+8KW3RMJZhLTLwSBDRpn8ZPL5BPkNdjfp7+/n6+jlU/sZuhxGhXTLChsrId+ueeuw08DeIWuHlPej14t5jPEDpWh/5ySig+Hhr95msvdCBuwcpi/grbobalnZNOp9O0QYC9DWUxs21sC6Fru7u3F048b0cFIX4JTwSnrpESUyBNVCS1IRqflxKknWylnlxgrGErmVN5yTwmWoavNg739/DtgShtfvy6sbil+kTL0BRmaDkJRwbTrtgKQrDVdqvRTwtaWpjnvf3YstTz0FvN3NPtcDOJi37BbUeh/x1Ss96JHWiNjaMLMXDqPyG6Nk0N6B7NSfIeX1OJwG7C4Uq1sWC/BBY3VbBvDcc8/i7As74Y3H4aOwVNzckOUCIyy0WWGMiG1mndVp9C4CvYtkLCJ9QeqHyxA8H8HKy8anD/T0YcOGDRj8+TtATwyBlJ9b66SLdXGiF23aUd8l1IOMdTYjulFjXkmkVmCXuEovhxfsswqpnFlrtjAPs8hzz5Xi7bffxoF/2YTBc+fhYwNGvQFeSDfJ7DaELgeDTCM5IbEo73yFsp6eW+ArRSlrXeRAJ6z3IkjW9/Dhw3j+R5sQ2XWCf5+VPfh5k+n+A7O2MorLVPvq5Wvb5TCyzFoZGVKPRVTGQmg5141wzwACkHvSN6t3MOnDYGcfIud70DS1Bm2B7M1gYS9JZvVU8uGrZx/fgt2bX4enL4GAP22RlduFHTJnG4Yuh1EBZSysnu9oRvZcWSQnYCR47733UBiLcV8z5XBAFdMBmwHy1ltv8bmM2YDiJ7O1/tauXYsjL70E7AZfv4+5Hep2zRSZnaTVg6HLYcWKZko2HxFKePmg/NDTF5D67XH4g4G0dTaokmx9WR6BgiAGn9iPgpIzKH9kAn+tHHZ5BrxyJ2mMlKTHcv/mBF595hn07D1P7kaArwFopStOpm6ZgNF5TV0OPbfCKFxkgfWsujqNuhz5CvZ0zx7e3nzzTbQ98Wfu83o8QVEyaXAdkMX/+c9/jsamO3HjjTeSpfTxRSHdAruzMOt7/NAJvPbsM8AzZ7hLEQoW8HijT3jIXpjZgFk5dF0OGQIr4TLuhl4eei5HPpKalYiRYF5HFU6ePIkzP3sT7Xv3IkQ+b5G3gAsoF6RMgxvJKeHl4SIkBxL48NH1OL7kAqZ/5zbMJRfkYHUnf2AUn2EkFItcEvNz92LSzgReJNfi+O+3wdPfT+QOps+tqN7kBLJ1lIWbeSnQdTlESrcSZmSdjdLmE1j5gmTN2tvb8NR/bcRJ8m9LPwhxC+cj18Oo7HbrpaRjF5Df58eOHTvw/mPbMOGWmzHzqzehtrYOUbLWVtfKY0ROhGO8P7n1p38Gmi8jEAnwcKewW1e7EJ3L0OUwI7WMrBXrLCpkNqFYqin9pXxhmch/HcahTZsQPdeNhkA54KPyJqyV104dg3TBBP2FSH1QgLaD76DnpcO49957UfvXC1FYWILThZdN07OVm5iLNLelArt378b+H72G1sOHEfCy/uQCC6N4nMFqvZ3CtB/aSkPoEV1Pxsyq5QP4hFXC3n378Kd16xDc3M3DKoasmbr0VvRjBFEeLJ49hPZ0duK/fvlL4GwVbvzsZ9Fwy1wer7cIPLPwBfSAd+bMaWz6lyfRvW0vcMaHANXBN3Qqu+UWlVcNWTk3IfShjYgqUzEzko+y4Knc+tDF8fTD0oTNYax/eT1aNx9FHfmsvkAxEGWW21rjyOhHD9p0yh2jNJb+Nmr85X7s3vhbNK5cgAcffBB9N1Vx+T5/lKcd31/CP2v34S/exPsbNyDZNoDCYAgp1tLWi2MbduruBvx6pDMLU4fLuh9q5KO7wcrBrNof//hHtD3+DqJ9fRjvqeAET+qwwKjc2nA9OZl0ZuBlIh/6+Lb38H/37wcemoklS5aioLaEu0hbtp/FmTffBN4Z4AspFhWkey+Uh1crsCqvQCadjIwdCF0OBqvWWaZh8wWshgFyKQL/chSdv38LNWQJvV6yet6hVyVDxc6XOnCL7fWgZKAEyb4kYj88gEPeQ7w/nPWCxKMxhFj3or+Ij4aTeYOpB6O65oMOzDBMaD0LrI4zCxPFm8kr+7lyN5hlvnSpFX/esIGPZfDa+P6FSBeZAveVhywwGzCkPtYrgaicZuV2s05285JJpztJloVpw43CzOK10MqbxWcL48nStbz9AbzNYdREikTijqHU0WpdjeSVmSTaY73G1zM6ytp96vWvrRA9W5Atw/AkWT2ISCw6liG5IpdLsO8OKrBbFqOL1Sw/GTm75ZEBc1HYWn1sixn0b4uIpBfvdplFZVBjhMthlFAbZyYrgpO0mYA/ThddJMl95qTH2guLbMAtXSn5MOvNfe3qGFBfAsyfAG9hIZIXepA8fQE4Cc6KQCxgnqEAbrWz1TxGddvJktosTnSsF+72Ve0UStm0ZdS7bZvF68nZhV6ZrIBZ4FgijoaGBsz7m9tw3XXXYWBC+tV3UZ8HFy9exPEn38KWza8jPhgf7pPPFezUcVSJFWLJEFBLWnU6M1LLkiCb8A5t7g3XN4Ze/TOlA+YXs7zDxWGgxIfA16/FinvuQWBCOQ7EIkglhsZdk7H2N5Vh/PJ7sfjQNBz60SZEd5/kA/w9Pi98SesPy05gVx+Oho+KZGQttTo+l0if354i7cJMHyL9y4D5xqz3Y+oNS/HwZx9Gx61VPKwrEuHxao3zt47JBObMmYOHHlvOx2Yf/NdXceHseT7GP1vfI3RSb8v3FBFJRaTVk2P7bC2OtLpytHISX7GINtVKok5v8Qw+biHBZwqynZTAT1fOY/d8Sk/FQJAIG6Nz3VOB6x9+GI23z8dxCk/E+oDgR3JaxOlZIp6IYueETlR8ZQlW3DUjPUn2X7cieZnckG5fWh8GPSm5hu6bQgWyDZlp3zHbkKmPqF4snj18JWJx7rsyQvML1+/JqKVjZWK9FkV1lVizZg3Kv7qYr2F9Kp4ezCRrKlg+bIJBGaX94he/iLqJ9w0vY8AsOZtnmAk45cqoFyvaDPUaTqYxRYTQ7icxPHVtTEPxWfn3V6qrEbp1GsaPH8/rev78eYTfOA20taGiu8KU2CIda8G+7RhnH8CcnsT4W6oohFYAABQZSURBVG/ErG/cAtTVo413x102tMhGUOR7/TGqUAw9N/ux+Ja/QNMXruYLzSTXd/OpWr64fh2slN1N6D4UyhDYiqthN26sgdUjxr/BUozr7r4bK+9cic45gRHPBpU3hfHKpk04/ez7fPVOZUUiBXb0wWeLE6GXXn01Zn7ndsyePRsHqju5hbWWkzGUUX2LFi3icx73dD2N7W9vE6TKPiwN8BfByPqayY1Gblbw5ysXyd6PVeCWjLaWUD+rGPDFCbh2zX0oWzAe++KqXoQhnFvmxeQVn0HlA/Ox6YW1wHOnuW9dOZh+S6l+6ydqB+bKDFQMAFPqcNV3bsWsFSsQL/BiT6zN9e4axWKfDV2Gv4Ss9U8exvbv7kTyjeioO41Zme3GycJvpDQ9C8wgCjOCyKKrrVQuISqnFrxvl27rk2ZNxn3ks0bun8jTNEf70+l15JnlnDJ5Mr7x7e8gMOEM1r7wArr3nEtba5/Yv2Z5MD+5srISSx5ZhZUrV+LE3PjwG79Mg1nriooqzKK70NHNa0XiUpDhkAxGfElWz63Qhosa2MxKm108GApPebxkKXNPbqOyKxZ5IBDjBBogi7uQCDXpgWVooQeoWGzwIzm9fIfC2XcPGYJ/1YSln3sUp557Hwc3bIBnZ5wPES0aelOnZKOkuxzqY2NIgUdmY8UDD6Bwei1Z5AG6EyTZ1zCzhotFvahecRWCoYJ016DE46ZbpDWDcIC/Ei5LYu2xLKmVOAYeL9ZPzsAslC/kw+2334Hav12BcePG4VigixPcKlgaRuB777kH1y5fjuafbcWWLX9CpC+SXhtjqHssGU/7EJOuno+HHnoIfavruKVui4R5eLbVxc5dUlLCR/fxegvu1pl2NRTY8qFF8bJQ56O8qcsV+NpytCUMmKFY5ovl3WicPh2T/+EWlNLDUXcqjo5EpyO3n+ngSEkHfOUFqPz5nZhzdBKO/fZtXD56FOiKsXlhwJwKLL7tNkxZtRTniegxssoMVnsv3AJ73mAXW771TEm/KbR6rIYV2XyCtpzMMk+aMwff/OZ/w97p/dwyJbzu1YOPfiPLx3oRPvPtpXyVfE97hM/Ojkwp4P9nPL1Z8ZPdRLasM4PhQ6EeRLJmroYI7EpPWJDPJlhdBvxRhEpDmPjY7dg1vo8vJ5CJWwp/U5eM4VBVJ7w15JlOD3E9plIR2sKO7gSZhpX2zhSE31ixGm+UhoWL8ss1lPLplZNZxYULF6GpaULWLKSyuin7zweymCHXvrMC0wH+MjBL6yTffENvcQzlCyZw39FOf/UnGIlMkJlBeNPUktIqSUXyaqsoks0pqGxsTMQnkIcdq+0Uw4R2QianpB8ryGRDfFyQaR2OsNBm/q+M3JWIj1Nd3YQecTNNZgahyyELqw1vVf4TjG1kg8wMtglthZBWZHOBfC9f3iNLZJWBbULrQU0MWfdFAZvZ4WHjESJJBJLZG5RQEPfCMxAXz/r2emyvQnQlIsCUEY0jqbNYpNYaZ8s6M7hKaCdgRGffGGlra+MrGGUDyjk7WloyOovkSgRro3PnznH9eVS6yyZ59TCiFa12s7h5q+YzPchC9204hlktpRm3iCxrtph5assFFO3py7tvVucr+JxIupvNaq3A+d/tHLHiUj7AsVlyg9RKHmx02dGDB/nXpdi4BTfyNgLLv63tEtatW6d7nkyeeyyD3clCoRA2bXoV/e8eGtZT+vV8bno21BDO+s5WgRTrOPfDSpz6tz9jUn8UN1x/PQ5d1cdfNUd9zsqh5F8dCfFGGfdKN95/eh1iJ7pQ6y8atWxutuo9VhBMpD8BN/NEETZu3IidP3gJnlj6ZVg+6WqY0GZuRTYLzMjGxi5sWLce+/fvx7i/WobZs2Yh4XX21VZWD3YH6GzuxGuvvQb8/ji/UBr9n7z9E4HNpAlQu+zYuRNP/eBV4MhFvgh8Pj53CC10LsDIN7+jGrGWTnTveR39C1pR9ZWlfPb0ocoOSxdYQXzIsnwQwtatW3HhDztQ0dlJjcQmrwY/WplfPsuPDRhh53ZX4vTp0/jgR6/jyNtvA+EhIucflzkYoXuJIKUiQSNYIZdVMMsQQwK7du3Cuf53sYRckPoHF6KsrJxbV9G5WXrmqezZswevPPEe2s6exeTLlekvv2aw3GMdzKAwHXV2duC3/7keZ17eDBwFJ7FbE2IzhF4/nfQEVWCx2cmz7XYwcJ+XzhtK+BDy+jDnSBC9+3ci/MdTuO222xC/byIn7PnivhHp+MyToe8KnjlzBs1E5I4DB1BMt8hyfw2SOgPypRolz57m3YbyjNE0WMKNxeBvD+Ct557D4AftvP05kZNw/AnoDOMEs9DviAhtBDtp7EKxGm3t7fjDH/6ArkuVuOOOO1CybMKw381kfPBwy/L/nv8TDr7zDhqOFXDi+/32FnXJxcWcC/Cv5JIe97+/H28+/Qfg5XbuhqnfCYwBPbzLZqwcEEnlAxQLUhNJz+CoWteHsxvXY9w1UzFn9mz46ksRiYTRt78ZZ8nFCF/swvRAWXrJuoTqWyN53ybZRWk8wB+WG94M47nnnsaptdvhYUt9ebPzcstl7GeE7hBJ5SOYRWFWee/evdxHHihKz+qo6vZzq1I2/F1Bay6GgivdMit3vMHefjz//PPo/9k2oCsKX9LH9TdG697BfOhWkZQeMllhGTIpX4NqiJakZYdWEGAEHvH1J4vFVM4tOv9YhT+Z7r6cc74U27Ztw8GfbkL/mbP07OElq+yH0XoIY0QfrcxCt5ClY4s7hETSmYQMiRlkZD6BPpjlLSAyHz58GGt/8irCOz4AmsFf+3uN1m8YO2AcbvVHIpE2umI7iVCNY4ksY6msuQZ72Jt5uRwtLS04//hb2P36a0BvHAF/IN2fnP+9FzLopO2Sn3zQnmuuueY8HTSKUliBmnB2exByQdpcnDOTYH7ywMAAXnjxRRx54SVgF/gyuAHV91O0dRYdy8BOGodgHO7hX4AmHKWreLnTQjhNr0AmHytdbaIL50qC8uzQEC7m/96nTuLpZ55B1+6zCPiGFoOMZ9Yi50jX7NVPSrlM99D2JSNJNwsoY7m1kJVTkGn5fAZzL9hD36kjp/Hqs88AT5/iS+sWBJReH/P6WrHOeaY3xuH0WI5EIrGbrBgr3YgngzwrsBBjrbxuQLHIRTE/dy8m70ryIbHHf7cVXr6genoYrjJmxQphzWCUzm5+DsFOupvtcEL7/f7DVJBLtFvHY20USiaNmXWWSS/Cx8m1UIMRORGO4ZVXXkHr41uA5h4EI0HHY1b00jrJL4Ng3D3Mdvj74O3bt7OXK3szQQiZ/GRkZGDVarh13lyADboqIJ946aUaxF8+iQP3/Aqtj76M4JFBhC6HHA/t1DM4In2J4jOIvbTxF4Tq8dBvEKHvNExiATms2McCjKwF/gDOnj2DP/7rr9G5dTe8ZwPcIqc/IzfSvZC9oJ20m5O0LuANZUc9HnpzMpmMa8IyDhlFqO8cTu4idtNxpNIj+XIJVvfpfRV8md1L//4mdpCLEW/pR1GwkHfFOamfk7Q5BuPsZuVAbaEP0t8huvoXmlVO5Fc5VYzT9Gq4kddwHvTf29eX9ZXyFbCeC7Y+9RtvvIEda9cCW/sp0I/iggIen5Soqxv60EOm8pUE850PKQfDjtauXbtiROb1HtXkUMVvUm9uQ30+GYhuo05glmf5QAgdu8/AT/YgkIXXxPxTFLTVREOojReh6fkObP/CL3Hgm8+i8M8JFLNfrGBYzirc0p9b+TjAegyP5Bn9jZW15Hb8T/CP54oh8sG0xzLugoxMLsBG9x08eBC9x2fzFfbj8YgoiSMo/cmXzl/CSy+8ADxFRigSQ2mghMdrJ/U6QT7qWxKMyM+rA0YMer148WJbY2PjraTMyU7cjrEKs7sFs8qpcBw9Bz/E6oZr0TfJD088yVfcdxOhhBdFgQLMOxzC3qc2Y993n0f0jXMoJGscjAf5m4JMvuVTIHPnzIM230rbD4GPFKIdxZ1qaGhIEaHXsLHGepCthKwcg0h5VvLKGFJpq/nhYBt279uHzokePmkXAR+MdGUVzCL7EsC7776LF/7p1zjz5nvAZYz62qwZjFwypzqUPX+W8RjSXXbDGDUtgSz0Gar856kCFdo4I8goS0aGwaqPbFVeDaWRZBqL505ipdEgvB0R9Gw4htC7naipH4e5RRPQXhKxVwba/D4fFnRU849vnvjuyzj6739CwYUIWeVCqbJZhZ1y5iHO0vYt2kb4fqMI3dzcHCFSl5I1uln2KtdTupWGkFWwrFymwSx1yufBhx9+iB2H/4xzXV0IzapBeXk5EhasNdMR+85fe3sbNj/5It7+z9+i5eAlbqkDLn1FU6Qzo3jZts8hfkLba9pAXdYtXbq0Aek3h7Xqijjxq80UpLevZ3mtyon+ZWSM0gyHJ9KfKfY3lWHVqlUo/NJc/umKU0WXebx2prjSI3HVQBkf1tn/mwNYv349oue606+qPR+dYziNZFnMZEV61EIbridnlDYLaKdtAfj0hJHQNQNkpfvISpeTJfqUnkKswkw5Mo2Rz+AuA/m43fF+Pr9x+8UdCJSVoWxqXdqSayy2P5CeXX1s616s/Y//wL617yJMF0QJCtI9PJr8zXQhQzoFVu6YYwA/pW2dXoRhLefNm1dHt8M9pIgGrRXQgyxpjeJEYSIZmTgnsqI8lON4NMbJU3/bXNyzejUiV1dyF4KBrXcR3N6Jl9atQ8vmQ3xpMx8R3Ep5tOeTkbWyr3dsJSwLYFZ5MW26c2FNL9tly5Z9mxrnJzJrypkpxe6+KF5P1iytlTj1v8y5h8OT6f1LRT0A+2rWtTUY19jIw9rJ58Y7l0C+Bqr6y9JpPaPztFI+2TjZfb1jK2FZwLeRttC6MCU0+dJFVGi2EI3p63AGO8oS7Yvi9WTtNrjZv8y5jdIlYsoik0ML4QRGT31yUj7ZONl9vWMrYRnGPtquo23ASMD0UZp86Rj50qdo9wswWZ7PqGI5qHDWIFM3TmBvep0QP5tZzYZ0WvBl9QgqgyvMX1bArMKXkZ5qZQhh3xCR+iSRegI1xhIZxZrJyKS3ArfzU+Bqvp4UlF/ORjYNwYjoY+QC+BVMXA0FUqPAk8nk92g7qVfxK8E6Z7KssnnL3PZFcIuY2nzslMVlnKTteyIhBilC79mzp40q+be0O+Kr7U4aQdafk4HMXcFOvjKwm6/ddFZhh+TZKpskGOcY99pFggxCl0MBcz3q6+sD5A/eZKfCdtIocEp4q7BDgrEMGYMgG54B/BNtT4qEFEhZaAXkR/8vcj028hcGJtbZieVWIEqjFy9KYxcfN4KLkCk962Ajbf9bJKSGJUKzSQBkoR9NJBJH1JMwrV7hmb7qreaTT4S1Wna3kevzq3CEtkehGrwvA0uEZtixY0cLEeBzZKkvuUEEpwp0mj4TcFImN3TqFpzUwyHYsgSfo61FJKiFZUIz7N69ez/SfdO92jiRv2sU71R5TtI7SWsGO/kqafKJ2FkG49TnadsvEtSD9EOhFi0tLafr6uqOkOLvoY0PVrDiR9tpbC3cyIPBKXmslMOKbC6g1oVTvdgAewP4l7RtEgkawTahGYjURxsaGo7R7t20BUTyshD52G6RIlP5OYHTseV2YDV/q/KSYGR+hLYXRYJmcERoBiL1kfr6ejaV/C6qKJ9Tb9Uai+LdhBvnciOPsYIsvV1kbgYj8wsiQREcE5qBWera2trttHsnVbRE1OCi+GzArAyyF6Sb9ciFZTZCls/LhoF+lrZXRIIysPVQqIf9+/e/4fV676RGPuR0XTU13HYLnMBqGbJMDEuwUjYrshbBFohhy88NL+XlFK5YaAVkqVurqqpe9Pl8M4jUMxkBRNbO7NgqgRjspFEgKpsIGWx4V2C1PhnGy7Q9hPQ4DdfgKqEZ2tvb+5qamp4fmtp/HTWy4TnsKDifLHa2cIXVla1F939o+zvwRRrcheuEZmhubk62trZuqaur20GHy8laV1ttFCuWWhSvRjZGklmx1G6eXy8vt/x/l3z840g//P0S/FNF7iMjhFZApD5BpH6WlFeO9DwwUw1YVbIIVho4k5BxZWTCZGSMwsxgVd4GGHnZACPWx7xPIOsIGSU0A5G6/9KlSxvq6+tZL8gcstYNenJWLHK+wYalch3Z0JlNK80+FfHXtD1OW79A1jEyTmgFzFoTqX9PimfjWueSIspEabSw0mhWLxAZGS0kGtMyMvWM4HZ+EriA9FJd30R6oFFWkDVCMxCpY2St36uurn6GyMC+/DmTLDZfTtMtXy+f4bQubl1AVi92ETTlYgOK2FSpr9H2OjSTQjINdzRkEwsWLGhKJBJfIYV8hQ6nMOUqmwK7+2ZhduXtysrIGOUnipdNK8pPC6Nwk7hTFP6f9P9r2i7qCWQDOSW0gvnz51cmk8l7afcRUsoNRPCAQgSZhrDakFbDRCQySitKL3NuUbysnEy8Gkbhmjg2VnkbHT+F9EpGXYaJsoS8ILQac+bMWUwKuo9IvZoO59HmVxSoXrZW1DhuNLzoX9k3SitKL3NuUbysnOy+WdgQ4hR3kDb2YoQNJNpjJJgL5B2hFSxdujQwMDAwn3ZvJeXdQv+L6L9eea2ukFuP5HYaVoY0on9lXyQnSm+2L5tGNky7bxDWQsds8c4tpG/2gZ4DyLJvLIu8JbQWM2bMqCGlsm6/xaTYxaTYWRTcRGHV9B9iDyZKI8iSXBSf7X+Zfdk0NuPZgzr73h/roThC4XtJl8wCs9GUUrOuc40xQ2g9TJ48uSIUCtWS0uvYRqRmpGdWfQX9T6P/UicNnO1/mX3ZNGbxtLHhmifpfxsZiIOku3bSXWs8Hmcj39j0p26MUfx/FhxtHoGYXDAAAAAASUVORK5CYII=', magpie: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjZTZlZGYzIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0NCA0NCI+PHBhdGggZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNMS41IDUuNUMxLjMgNS43IDEuMiA2LjUgMS4yIDYuOUMxLjIgNi45IDEuMiA3IDEuMiA3LjFDMS4xIDcuNCAxLjMgOCAxLjQgOC4zQzEuNCA4LjQgMS41IDguNSAxLjUgOC43QzEuNSA4LjkgMS43IDkgMS44IDkuM0MyLjIgOS45IDIuMiAxMCAyLjMgMTAuMUMyLjQgMTAuMiAyLjUgMTAuMyAyLjYgMTAuNUMyLjggMTAuOCAzIDExLjEgMy4yIDExLjNDMy4zIDExLjMgMy40IDExLjYgMy42IDExLjhDMy44IDEyIDQuMSAxMi40IDQuMiAxMi41QzQuNyAxMyA1LjIgMTMuNyA1LjQgMTMuOUM2IDE0LjUgNi41IDE1LjEgNi43IDE1LjNDNi43IDE1LjQgNi45IDE1LjUgNi45IDE1LjdDNy4zIDE1LjkgNy43IDE2LjUgNy45IDE2LjhDNy45IDE2LjggOCAxNi45IDggMTYuOUM4LjEgMTYuOSA4LjIgMTcuMiA4LjIgMTcuM0M4LjIgMTcuMyA4LjEgMTcuMiA4LjEgMTcuMUM3LjkgMTYuOSA3LjkgMTYuOSA3LjYgMTYuNkM3LjUgMTYuNSA3LjQgMTYuNSA3LjQgMTYuM0M3LjIgMTYuMiA2LjcgMTUuNyA2LjMgMTUuMkM2LjEgMTUuMSA2IDE0LjkgNiAxNC45QzUuOSAxNC44IDUuNyAxNC43IDUuNyAxNC42QzUuNiAxNC41IDUuNCAxNC4zIDUuMyAxNC4yQzUuMSAxNC4xIDQuOSAxMy44IDQuNyAxMy41QzQuNSAxMy4zIDQuMiAxMy4xIDQuMSAxMi45QzQuMSAxMi45IDMuOCAxMi43IDMuOCAxMi41QzMuNSAxMi4zIDMgMTEuOCAyLjggMTEuNEMxLjggMTAuNSAwLjkgOS42IDAuNyA5LjZDMC42IDkuNyAwLjYgOS44IDAuNSAxMEMwLjUgMTAuMSAwLjYgMTAuMiAwLjUgMTAuM0MwLjUgMTAuNCAwLjYgMTAuNSAwLjYgMTAuNkMwLjUgMTAuNyAwLjUgMTAuOSAwLjYgMTFDMC41IDExLjEgMC42IDExLjQgMC42IDExLjVDMC45IDEyLjkgMS4zIDEzLjggMi44IDE0LjlDMi45IDE1LjEgMy4zIDE1LjMgMy40IDE1LjRDMy40IDE1LjUgMy42IDE1LjYgMy43IDE1LjdDNC4yIDE2IDYuNCAxNy44IDcgMTguNEM3LjQgMTguOCA3LjQgMTguOCA3LjUgMTguOUM3LjYgMTkgNy43IDE5IDcuNyAxOS4xQzcuNyAxOS4yIDcuOCAxOS4yIDcuOSAxOS4yQzcuOSAxOS4zIDguMSAxOS40IDguMSAxOS41QzguMiAxOS42IDguMiAxOS43IDguMyAxOS43QzguMyAxOS43IDguMyAxOS43IDguMiAxOS43QzguMiAxOS42IDguMSAxOS42IDggMTkuNkM3LjkgMTkuNSA3LjkgMTkuNCA3LjggMTkuNEM3LjcgMTkuMyA3LjYgMTkuMiA3LjYgMTkuMkM3LjYgMTkuMSA3LjUgMTkgNy4zIDE4LjlDNy4yIDE4LjkgNi45IDE4LjYgNi43IDE4LjRDNi4xIDE3LjggNC41IDE2LjYgMy41IDE2QzMuNCAxNS44IDMgMTUuNiAyLjkgMTUuNUMyLjYgMTUuMyAxLjUgMTQuNiAwLjkgMTQuM0MwLjcgMTQuMSAwLjYgMTQuMSAwLjYgMTQuMkMwLjUgMTQuNSAwLjggMTUuOSAwLjkgMTYuMUMwLjkgMTYuMiAxIDE2LjIgMC45IDE2LjNDMS4yIDE2LjggMS45IDE3LjYgMi43IDE4LjNDMi44IDE4LjUgNCAxOS4yIDQuNyAxOS41QzYuMiAyMC41IDYuNiAyMC43IDcuNCAyMS41QzguMiAyMi4yIDguNyAyMi43IDkuMyAyMy42QzkuNSAyNC4xIDkuOSAyNC40IDEwLjMgMjUuM0MxMC40IDI1LjUgMTAuNSAyNS44IDEwLjUgMjUuOEMxMC43IDI1LjggMTAuOCAyNS43IDExIDI1LjRDMTEuNiAyNSAxMS45IDI0LjYgMTIuMyAyNC4zQzEyLjggMjQgMTMgMjMuOCAxMyAyMy43QzEzLjEgMjMuNyAxMy4xIDIzLjggMTMgMjRDMTIgMjQuOCAxMSAyNiAxMC4yIDI2LjlDMTAuMSAyNy4xIDkuOSAyNy41IDkuNyAyNy43QzkuNSAyNy44IDkuNCAyOCA5LjQgMjhDOS40IDI4IDkuMyAyOC4zIDkuMSAyOC41QzguNiAyOS4yIDcuNyAzMC44IDcuNyAzMC45QzcuNyAzMSA3LjggMzEgOC4zIDMwLjhDOSAzMC40IDkuNSAzMC4yIDEwLjQgMzBDMTEuNyAyOS42IDEyLjUgMjkuNiAxMS42IDMwQzEwLjUgMzAuMiA5LjcgMzAuNiA5LjIgMzEuMkM4LjggMzEuNyA4LjggMzEuNyA5LjMgMzEuN0MxMC4xIDMxLjggMTAuOSAzMS45IDExLjYgMzIuMkMxMi44IDMyLjcgMTMuNSAzMy4xIDE1LjUgMzQuOEMxNi40IDM1LjUgMTcuMyAzNi4yIDE3LjggMzYuNEMxNy45IDM2LjUgMTguMSAzNi43IDE4LjIgMzYuOEMxOS4xIDM3LjMgMjEuMiAzOC4xIDIyLjMgMzguM0MyMi40IDM4LjMgMjIuNyAzOC4zIDIyLjggMzguM0MyMi44IDM4LjUgMjMgMzguNSAyMyAzOC41QzIzLjEgMzguNSAyMy4yIDM4LjUgMjMuMyAzOC41QzIzLjYgMzguNiAyNS45IDM4LjYgMjYuMSAzOC41QzI2LjIgMzguNSAyNi4zIDM4LjUgMjYuNCAzOC41QzI2LjUgMzguNSAyNi42IDM4LjUgMjYuNyAzOC4zQzI2LjcgMzguMyAyNyAzOC4zIDI3LjEgMzguM0MyOC4zIDM4LjEgMzAuMiAzNy4zIDMxLjQgMzYuN0MzMS41IDM2LjcgMzEuNyAzNi40IDMxLjggMzYuNEMzMi4yIDM2LjIgMzMuMiAzNS40IDMzLjQgMzUuMkMzNC4yIDM0LjUgMzUuNSAzMyAzNS44IDMyLjZDMzUuOCAzMi41IDM2IDMyLjIgMzYuMSAzMkMzNi40IDMxLjggMzYuNiAzMS40IDM2LjYgMzEuMkMzNi43IDMxLjEgMzYuOCAzMC45IDM2LjkgMzAuOEMzNy4yIDMwLjQgMzcuNSAyOS42IDM3LjcgMjkuMkMzNy43IDI5LjEgMzcuOCAyOC43IDM3LjkgMjguN0MzOC4xIDI4LjUgMzguNCAyNy4xIDM4LjUgMjYuOEMzOSAyNS4yIDM5LjEgMjMuNyAzOSAyMi40QzM5IDIyLjIgMzguOSAyMS45IDM4LjkgMjEuOEMzOC45IDIxLjcgMzguOSAyMS42IDM4LjkgMjEuNEMzOC42IDIwLjUgMzguNSAxOS45IDM4LjIgMTlDMzcuOSAxOC41IDM3LjUgMTcuNSAzNy4zIDE3LjJDMzcgMTYuOCAzNi44IDE1LjggMzYuOCAxNS4yQzM2LjggMTMuOCAzNy43IDEyLjcgMzkuNiAxMi4yQzQwLjEgMTIuMSA0MS4zIDExLjggNDIuMSAxMS43QzQzLjUgMTEuNSA0My41IDExLjUgNDMuNCAxMS4zQzQyLjkgMTAuNyA0MC45IDkuOSAzOS4yIDkuN0MzNy45IDkuNSAzOC4xIDkuNSAzNy42IDlDMzcgOC42IDM2LjQgOCAzNiA3LjlDMzYgNy44IDM1LjggNy44IDM1LjcgNy43QzM1LjEgNy4zIDM0LjIgNyAzMy4xIDYuOUMzMi42IDYuNyAzMS42IDYuOSAzMSA3QzI5LjYgNy4zIDI4LjMgOCAyNy4zIDkuMkMyNi43IDkuOCAyNi4yIDEwLjggMjUuNyAxMS43QzI1LjUgMTIuMSAyNC44IDEzLjQgMjQuNyAxMy43QzI0LjYgMTMuOSAyNC41IDE0LjEgMjQuMSAxNC43QzIzLjUgMTUuNyAyMi4xIDE2LjkgMjAuNiAxNy44QzIwLjUgMTggMjAuMyAxOC4yIDIwLjEgMTguM0MxOS43IDE4LjUgMTkuNCAxOC44IDE5LjEgMTlDMTguOSAxOS4xIDE4LjcgMTkuMyAxOC41IDE5LjRDMTggMTkuOCAxNy4yIDIwLjMgMTcgMjAuNUMxNi45IDIwLjUgMTYuOCAyMC42IDE2LjcgMjAuN0MxNi4zIDIwLjggMTYuMSAyMC45IDE2IDIwLjlDMTUuNSAyMC44IDE0LjkgMjAuNSAxNC4yIDIwLjJDMTMuNyAxOS44IDEyLjcgMTguOSAxMi40IDE4LjZDMTIuMyAxOC41IDEyLjIgMTguNCAxMi4xIDE4LjJDMTEuOSAxOCAxMS4yIDE3LjEgMTEgMTYuNkMxMC45IDE2LjUgMTAuOCAxNi40IDEwLjcgMTYuM0MxMC43IDE2LjIgMTAuNiAxNi4xIDEwLjYgMTUuOUMxMC41IDE1LjkgMTAuNCAxNS43IDEwLjQgMTUuNkMxMC4zIDE1LjUgMTAuMiAxNS4yIDEwLjEgMTVDMTAgMTQuOCA5LjggMTQuNCA5LjcgMTQuMkM5LjYgMTQgOS41IDEzLjcgOS40IDEzLjZDOS40IDEzLjQgOS4zIDEzLjIgOS4yIDEzQzkuMiAxMi44IDkgMTIuNiA5IDEyLjVDOC45IDEyLjMgOC43IDEyLjEgOC43IDEyQzguNyAxMiA4LjUgMTEuNyA4LjUgMTEuN0M4LjMgMTEuMiA4LjIgMTAuOSA3LjUgMTBDNi40IDguMyA0LjIgNi40IDIuNyA1LjhDMiA1LjUgMS42IDUuNCAxLjUgNS41Wk0yOC40IDE2LjdDMjkuMiAxNi45IDI5LjcgMTcuMiAyOS45IDE3LjdDMzAuMSAxOC4yIDMwIDE4LjkgMjkuNiAxOS40QzI5LjIgMTkuOSAyOC4yIDIwLjkgMjcuNiAyMS4yQzI2LjggMjEuNyAyNS4zIDIyLjQgMjQuMiAyMi43QzIzLjkgMjIuOCAyMy42IDIyLjkgMjMuNSAyMi45QzIyLjggMjMuMiAyMC43IDIzLjcgMTkuNiAyNEMxOSAyNC4yIDE4LjQgMjQuMyAxOC4xIDI0LjRDMTcuOSAyNC40IDE2LjEgMjQuOSAxNS4zIDI1LjFDMTQuNiAyNS4yIDE0LjcgMjUuMSAxNS43IDIzLjZDMTYuNCAyMi43IDE4LjUgMjAuNiAxOS40IDE5LjlDMjAuOCAxOC44IDIxLjQgMTguNCAyMy4yIDE3LjZDMjMuOCAxNy40IDI1LjYgMTYuOCAyNS45IDE2LjhDMjUuOSAxNi44IDI2LjMgMTYuOCAyNi42IDE2LjdDMjYuOCAxNi43IDI4LjIgMTYuNyAyOC40IDE2LjdaTTMwLjQgMjAuMkMzMC41IDIwLjMgMzAuNiAyMC42IDMwLjYgMjAuN0MzMS43IDIzLjEgMzMuNCAyNC42IDM1LjYgMjUuM0MzNi4xIDI1LjUgMzYuNyAyNS43IDM3LjIgMjUuOEMzNy43IDI1LjggMzcuOCAyNS45IDM3LjggMjYuMUMzNy43IDI2LjIgMzcuNyAyNi4zIDM3LjcgMjYuNUMzNy43IDI2LjYgMzcuNyAyNi44IDM3LjYgMjdDMzcuNCAyOC41IDM2LjggMjkuOSAzNi4xIDMxQzM2LjEgMzEuMiAzNS45IDMxLjQgMzUuOSAzMS42QzM1LjcgMzEuOSAzNS4yIDMyLjYgMzQuNyAzMy4zQzMyLjYgMzUuNiAyOS43IDM3LjMgMjYuNiAzNy44QzI2LjUgMzcuOCAyNi4zIDM3LjkgMjYuMiAzNy45QzI1LjggMzcuOSAyMy43IDM3LjkgMjMuMyAzNy45QzIzLjIgMzcuOSAyMyAzNy44IDIyLjkgMzcuOEMyMS4xIDM3LjYgMTkuMyAzNi44IDE4IDM1LjdDMTcuNyAzNS40IDE3IDM0LjcgMTYuOCAzNC41QzE2LjMgMzMuOCAxNi4xIDMzIDE2LjMgMzIuNUMxNi41IDMxLjggMTYuOCAzMS42IDE3LjkgMzEuMUMxOS4xIDMwLjUgMTkuNCAzMC40IDIwLjIgMzBDMjEuNCAyOS40IDIzLjIgMjguNCAyMy45IDI3LjlDMjMuOSAyNy44IDI0LjIgMjcuNyAyNC41IDI3LjZDMjYuMyAyNi4zIDI4IDI0LjYgMjguOSAyMi45QzI5LjUgMjIuMiAyOS43IDIxLjYgMjkuOSAyMC43QzMwLjEgMjAgMzAuMiAxOS45IDMwLjQgMjAuMloiLz48L3N2Zz4K', workbuddy: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAICElEQVR4AcxXeYxVVxn/nbu8N2+dBYZhNmaGRcACAsIAaQtKq76mjVLaQigWIWhIrbaNIWK16Li2IRrRxFY0URISpWDwDw1LS8W2pBDLWFJbZB7QPsCwDJRZmBnecs89/r47vFlYUtp/9M793fPdc77zfb9vOXdmLPyPr/9jAsYomG02Dh1ysXNn+CPhnW0h7NvnoKXlpoHeeMG0WKWtL4xNvuWuT6jM1kRlz44PgyT1BYk+/ClZ3rExvnjanUEwEtQ1Jb+ewKG/RBNvTnnSV06ryWbXw8svgq9TtwqLumPdaGqU7aag9b208ajKeXsTh63NkQPba3ANieEEGHlS9a2B9r6PQj5JZQsGhBkCn7JA5opjv6yMsSaWJK2fNs60NjTMtBrCUUuB+3XBQb6wxAnhNzi+K0SbqpiIQQJkVvp6Y5NvTIvROmZgFIHh8PkOojgrsswJQE/AY9UTMdqNYHKkFD8eMwNlthv4MsYPGd/7XLy768vYvm3A74AAbLd0LLoCuhAHfEVwo38NzNX34ijrIhuwYzG/dBRmx0YgZFlwlYWp0TI8XT8NEckDqGu0grIeKh+LOK5egwRaOyzWe6qhohkS463KJXSybGQTHDp3SMdRCg5J3F1ajTsTVXRHS8wys1CZ9XWSE8E9SKA9Z/nGD4POQRIfFvWhKCYx7eK06NwlgbjtYH39dJRyRGDbWEZn7cA7H4ME+CIK5Em1W3uKfsSyMaEkgcUVDRjhhOEG0VsYmoUx4RieaZiFj1HPMr4qweB1DQHW6Rail3q7CvhMaQ2ea7odvx+/ACuqJsBhxK6UQNLPkjgcbSLE+QdGNGHHxLvxw7oZWDl60gCDYQSklz8odtnwcab6V3T888Z5mJOoRKVbwsgtElCQyHt0Ae9mu3GkrwOncj3wjIGQqA/H8VjVbXimcS6Kl9gryhwlA/0dLVEKJM0CkQVrqiZh07j5uCM5GhKtGHYZoURKA9hyIY1l6b14KP1igMVtu7H82Eto7b0AJgM2lW5aApcneW68Eg9UNOJB4rNldWjmu0Q8nvX7yZhmPF49NYhYHDu0KI4LxkdrzwUsbduD75w+iLeuvI/zhT5c0lmczvdgX/cZknoRr3efY3+RwZB7WAYqHRcbG+/AU3Uz8e26WdjQMBebxi5gjRcGWFTBY8ZoXULqbUPhHB19471XsfLEXhzoFQcGYB+pITDQAaGvvfcKunQeWf5QKbiHETjnXaFCjmYVcwGmSyHMpiqzQ6ji1y1Mx4Fzrl7ysvjt+bdx1zs78NfOk7isc5w1hM/9mvAD2SIRK4jbx7FsBzN0AIc7O1G8rKIgo+9r7OrIQNIq9ZUoxaHIMtokoJnurRfbsDS9E8+eaUWvX6AzTWea+3y4ysf9zNTamuk8li7fDec1bGbBIpkXLqWxKrNb3AUYRsBYPvZ0ZdCnPXazBSHg0LRNgNeJbCceffdlfOvUfqQpe8bjioZFpzbh0kktT8TTdc14qrYZD4+cgBDnQnQsxESngAIy3EtzwW0Fz6sPOYLHuHiETSRZCAiwBCIf5/yK43uwq+skPBpUNCwRiVFxHDhSGlm/F+fy3fx9YOObtXMwNhxFCedDAu4RvZueArBWWd/DL8/+k2fXZwYUJAPC70f/Ocgz3cV0G4hjQdgyXNcQ4+IkQmrKZPH82f3oZU+UOiVYSxJxS0PWREeycVMCPiODMjjcdwFbLh6hYZtnXfGDchGvdZ+GrIE6EvWUaDn+OOHzWD1qKqJMf0R5iFoe4hwzfafxh/MHkWN/XPYuI4r+tRKuBUAWxWtYCcAMSBk0nfyrt50NZEG+DYf72mnCQNYlcsFdyTFYWNqIr1c3Y1IkiRhJiPMEncRUAX9ufw1f+ffz2HJ2L2JWAbIW41rU1ubGGWi4xA+m0aBzkIgmij0go8zJ2Q4ajjpv9JxCp76CmnASX6qciagqBE4SzIIgonLo9S4gHjjvX5NSsEnNF6umSTQMCCxnMPDRTquOdcqQhqJYG4pBKQX5aY6PRpilkXmJXkpwInseL3e0cSPwhZHT0cjfeDE2Wkx5/UQ4SjYkckGZDXwyXsMP2/Ke1ZXz+4KNfAyW4BX4uqC3w1G+S8dPVM8aYDclWon7ysdBMc0BARKEKeC5s3/Dm5cz+Ef3URT0ZcTYbFEiRiLRAD5LozGGWXqifhF+0PSwqQtV7B8djw98iQYJtLT4mF23n/8NbHVtK19qh8mv/5aP0JPVszHSKSEpA8mAzSPVwwZbe/x32HByK+fzzJJmt2uOPiLMWKUbxcKKOfju+K/i9rJP+EkneqKQy/2MVj0iuAcJBK9LfF9563K2eent3PuaUz5BTsrcFh1l7isfb2z50xd+MJKEsSm70MbhwZWRHxzjKs/MLJ1q1jSsNktq7jcJJ8HDrU948FZGIpEzSpEdDcs9nIBi581Yd3ZOZ/eDZ/Ldj1PhVeII0Vai7PT62gXpinAkbVsqbdtIO45Kuw5Hyi7lkGOly8OJ9Iq6R9LL6x9pq43UHbWU9QZP1i/as+c/7cA5MNQ57TJz8hwKkvj7p76XW1o+eROnFxH3CLgxVRZyUvNC1SnkdYq/i1K+X+A/H37K9lTK5AspnfNSTW5TqjE8LmXBuocNLHvvpbyuLlI3LHLaDO7hGQim+GCK6FATXcRpIiOIqEhm8+Rlmcy8lsxR4uCMZzO7ia3E5hkbM78mVjWtypRHygN97jlJXCQKhKHl6+4bE7hO7aNPfNDO/wIAAP//PEwGugAAAAZJREFUAwBUCd1uY0A/GQAAAABJRU5ErkJggg==', qoder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAEOUlEQVR4AaSXeeiMXRTHH+/+vr37RrbsFIXILsmaJfsf/CMRZS8UiSSUKJSQJWUtkS1J1ojsIrIWoZSl7GT/fMbc6Wd+v5nnmTGd73POPfece8/dz3wTFfb7HvMqaSgjfh0lCaAyXUwGh8EzcCuNJ/CdoDMomvIF8CetLgY3wBzQFvwI9BE/I/cAu8EB0AoUTDZUllNTlOfASGCnsOgVn71gfhpH4R+AbbSHHwHOSEN4YtI527g1iv2gGpBu8xkO/gNO9yS4aAN31NqGQJyRs+jXgZoglrIDqI2Ho/gd/hFsAvXBSvACZNMJFB1BF3AS6GObg5Avg6WgEshJGofKbxHWg7+ADa2CDwTPQRztw6A56AcegHLAUzICfg3MA/+CUlQyAI1dezs/iKVlZcRY+gGLcSC7IwP5Bf0EcB2MBV9QCOA7tB41HV4jDwWuKyyWmmFxHiwAYd31FQ5ATlXkqVoYRdFykKEQQDc0rpUOTr1nHVUsDcDiEKgHDF7/tch9wf/AZagFnw7cQ9o4OIEqikIAXSkp28AK5CTkjt+AofcBLEX6uxTbKT0C78FNMAu4WQ3CfmZTTh1vC8iR0yh3A11QiIGj8qi5dHZ6L8be6uN8XCbtPdLOemYG6lApuVHkcXAd/8DIxubCHTEsljZioY8D977JBPAbFdJbPzFw6tulbY7Bp4JyIJAdBDmbeySDrq6CkcgLwWiM9XN3j0eWV4RLdp7v3nBPaKPtr35sSJ4UXiYd0sa+jqeRHX1juHSVj53AklGhAfgi6uOot6S7cC3DDPggpdXJmI0ls/xs5bvgiC2d8QMmAtsxKI8lxeSko9aeT7nHSp4LXqshgPsYdQc9geTz7bIoJ0YIIOzOcKPlaiB0br3P9WoE23D0zgTFvKS/9hmjUHDt3J3/UJO6IOD5yIY2Y+CFop+Zk1cyqsIoBLAGNxuyvAi5PMhHBuDjoo9Zkq9dPvucdXZopRsq3FI1UHht9ofbEaxMsnOTlz7UvgNFUQhAZ/M/N5Ky62s2dIqCDxUsRXaqIJ+J0Bu8BEVTyQCe0opXrK+hI3L0TdDtAq6v593TYueooj18goxYHJUMwBa8Rs2EGlHYCtzd2hiYR2wYukBeSkEumtt4Wc6XUJpUtISb74VAXBpnRoyhzhcRlpNMclpQqz2sNOUKIFia6XaiYDquXHLKbdxlqEp9NlVAMQNcAf5/MMcYgpx6AeFSau/EBaChMPc363VWLqIwEEdlIuMD5HL578kj7Ma9i41pmC+efTSgbKqnr376m/hm8gHqE9E2rPznMxhuqgWLfuLjaZgCN+s1szbFpxg95GOy8gYuGYydm0csCQp5IXA/mHg6nR5dR+wTrF48prEdwH9T1eEGZwo3DdlO1ftXrqAlwLcUmT0tQ+syuBn9V+U/6b/R9QL+m3oOl+7wMREdBVevL2IUfQIAAP//mO22EAAAAAZJREFUAwA1ddCIQfYHSwAAAABJRU5ErkJggg==', raccoon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAVSElEQVR42u2ceZQU1b3HP/dWdfdMzwLIJkFN1OfTE+N7WTQxeZooigi4JqwiAgOyDCAQBSPMsIgbRtG44S5ioi8uec9oIjG4RUXELQE1Lxq3iAqzM3t3V937/qhbNTVNzz5A4unfOXXgTHfduvf725dqyFKWspSlLGUpS1nKUpaylKUsZSlLWcpSlrKUpSxlKUtfdhK9sYjWWnRxLS2E0P9MQPzLnkFrbXX3PnPo/Q58T86wXzVAay2EEFprXQgcZtZra01tPnOAj4QQdWYNKYRQ+wn84Nla6wLgUMAO7bWtc2jgQyFErY/B/lJZtNbztNb/0FontNapTlzNWusdWuu1Wuv+4bX20/4HaK1vMHtq7uQZEubM8/bL/n3V01pfoDOQUpmvDPQXrfVQYwbEPjY7wjx7W6u9d23/Wms9pbfMUVc3b5vNu0YqVGcu13WVuSdhDvCE1lpqreW+ND3metLsIaG1ds3eOnulzDm2GSy6JUSiB3a/APgYOMD7sxZCCBzH4cNPPkOI1ktrpYnn5nDQ0MFhW6oAC/gO8BYQMT5ib2mDNjY+BXwbeB1wzR4A+HTHTpqaEwgp0g/OYV87CMuy0Fpj7L4AqoGvddcf2D04TAIo9xkAiOZEkhnzV7DphS3EYjG0VgGfBRqt4crS+UwefyZKKSFlIPRFQoh5QHIfKEDSCFKR/welFFJK7n7gN6y8Zh2WJdHa5xcIIUkkEow89QTuuHE5EdsOBxUVBotuUZcZYKRfCCGSWutPgCNdV2nLkvzj0y/Y9MKraA2pVAqtW4QhErEpq6jisd9uYvL4M80BscxBirXWhwP/CEUheyvvcYBDgNPNcyz/YY8+/kcqq2oY2L8fKccJnxmlNU8/9wpf7Cznqwd/BaWUNgL0iRAi0V0f1l0NsMxBPvU26AE2aEA/+h/Qh/LKaqQQaCHQWmNZkmTKobAwnznTxweHSjODp++vRNTfwPyZE3lz219JOikito3rKoQQCMO2AQf0pf8BfcPmDCM0AJYQwunqBmQP84dPAHxT0qdPAQP698VxXI8rWiOlJJVycV3FHWtLGTHsB0blWwRGKY1Sym2PlFKusdcdXp1ZS6kWJZNSopRi9Gk/5I61pbiuJpVykVIaLfZ826BB/cnPixM+s49Bd/1WdzXAN+4f+2cwjomDhw7hz9v+FmzScRxcV3HnL1Zw7uhhuK4yNlajlKcdHjNEh2GcUir98F36PBO5ricMUkpcV3HuGaeAEMxcsArQ2Lbt2S3X5eCvDA4ERkoh0zBQ+5IBPn3kc18phWVZHDR0MEnHwbYtmpsTKKW466YVnDNqGI7jYttW4PQsS6A1lFVU4jhuu6lnQX6cwoL8AGjPNAg/Mgu0DaC2rp66+sZ217Nti0ED+2NZMljTsiSO43Lu6GEIATMXrMJxHHJyYqRSDgcPPdD7rlZILH/5D3sCoN2DcA7jA1JARHmZiDh4yGAsKUg5Dkop7ryxNfiuUlhS8sWuCu554Dc8+6etlFdW47pue46fnFiMo486nAun/IQTv//tPSReCMGLr7zJnesf5d2/fUBzIgG6bW9uWxYDBvRj2InfZcbkH3Pg4AG4SmHbFo7jcs6oYaBh5sJVOCkH27Y5yGhAYJe8s3+ahsk+ZUA18IWJKgA45OAhWJaF67ge+KND4LsulmXx/EuvMXfxVXz0yWfkxKJYtoXowIQqrXjvg4958ukXWDRnMssuvjCQeKUUV15/Fzese4BUyiEWi9JiIdo6gObTz3ex5bVtPPTYRm79+VJOOuFYXNdtYcLoYQDMWnQ5tmVxyEFD0pfZaTDY5wzwqR74DDhE4CUmBw4eQDQSYd31Ja3A9//d9MKrTJ2zjKZEgoH9++Eq1SpcbY9yc3JQSnHNDfew/d33Wb10LhpYcfU6ntj4PP36FpIXl4FmdESxaJTC/Dx27ipn0sxLWX/bFQw/6fs4aUxQWjPnp6sZcuAAXyd9DdhhMNj31VCttSWEcLXWjwBjTFhqf7GznLe2/x+jhp8YOFwf/Gdf3MoFs5eSTDrEYhFct+t+SwiBlIK6+kby83I9KahvoqAgjlK608xsFVNbkkQiRSRis/621R4TAq31zvD7P77Isd/8OoMG9geFg8QGHhVCjPWx2NcMsIUQjtb6OuBinwHh0FJK4UmTZbHphS1MLS4hmUwRjUY7LaVtxs9SBn7DsqxeWS+VSiGlxfpbL2fEKf8V7N0/S4j8s14vhLjEx6Jbz+1hXSUcBYjWqX0L+H98/hUumL2MZDJFrBfAD54hBFKIXlsvEomglGLq3OX84ZmXsS0Lx3WRco9npEdA3c7cZS/U1P+ezgBfOm3L4ulnNzNlTgmO6xKLRXEzgBUOKbsqAd05eVvPU0oRjdoo5TJ1bikbN72EbXnBQ1pu4d/8956W0XvCgDYrf47jRTtPP7eZqXNLcRyXaCSzzbcMsxzH6VICZUmJbVnYloXVhftakkM3432u26IJ0+Yt56lNL2FZnkPOlMeFqqL7jgGmdu+afxelg2/bnuRPKy7FdVyi0UhGMyGEoLa+gbx4Ln37FFBX39ChRPvSu7uunoqqGiqqaqita2ip2XSgMXX1DfTtU0BePJfa+oY2NcFnQtG8FWx85uUgKkqjRWlYsC/6ATKk+RuA800aLluBP7eUlOsSi0Qymh0pJQ2NTUyZcBbzZ04kJyfGA79+gutv2UA0GskYzQhTX2pqTnD2yJMYNfxENPD7p1/ktxufJzcnFnwn073JZIpL5k/h/HFn0Nyc4KY7H2TDfz9BXjw3o4D4jtmyLNbfuprThv0gEDD/zMCvgMmmStzl/rboTh/V3LcBmOQ3NMLgT51biuu6gRRlOlhTUzP/8Y1/59nH724lhRfMXsbjv3+OwoK8VozzvqOpq2/iytL5zL9wYqs1b77zIZZdcTMF+blAayZYUrK7roFzzxjG/bddET4Pw86awbZ33iM3N6c7TPCbOQ8CF/j1oK40ZWQXJd+/534DvgNYfva48ZnNTCkuwXU9m99WdCKEIJFMcfSRhweS2ZxIopTiP485kkQy1aoj5TOorr6Ra1YsYP6FE3FdheO4OI5XaZ0/cyLXrFhAXX1jerkbIb1nfPOYo3CVojmRJJlMIYTg60cd7j2vDfullDL+y2VKcQkbn9kcZPWhsvx5RiBlGla9wwAj+b6zuc+YHQewHVNeeGrTS0ybW4pr7KfbTmiotSYnJ8arb75NQ0MT0WiEnFgUKSV/evl1cnOi+OXi1uAvpHj6eC8qsSS2bWHbFtLyHHnx9PFcs2LhHkxQSpOTE+WFl17DkpKcWJRoNEJ9QyNb39xOTk64e5fB04bONG1uaYtj9phgh5hwv8FUdzY6El2w+QJYD0wOg29bFk898zLTQ+B3Ji6XUtLQ0MgpPzqeeRdOJCcnyvoHH+fh//kD8dxclFYhsxMGXwUVzEwRjGVJbrvn1/xs1Y0U5McDcySEoKkpwYQfn86U886iqSnBzXc+yLN/epW8vHin95xMpbAsyb03X87IU08Icp1QcvYrY460iRRVtxngg28czIZW4Bs7+IdnNzNtbgmua1S1C0mREIKGxiYiERspJc1NCfLz4wFgXQG/hQmeRt5+3yNcuuIG8vJyA8cshKC+vpHc3BiuUqRSDnnx3C6VL1oyZsOE4SeEfUKYCZND4brqMgPSVGhDutmx/Ti/uH2H25kD+fV8S0pcU+vXQH19A1evWMDc6ROCxklHCVu40XPHfY+wZOUN5MXjCEHQHm1pNYpu7zmVcpBScO8tbWrCg4YJuj3HLDoAXxqzsyf4nYh2upndBZJ/9fIFzJ0xwQDmbVfKDsrWysuPPbCNJqxca1qJolvFujaZ4DgIAffdsro9JrQbHYl2poRFOvi+em985mWK5i33op1o96qabYPvJUth8DsyO+21Gy1Lcvt9D3vmKD8PEfRTek6W8QlSCu656XJGnXZiYALTmDDFMGGPiWrRzsTvfZls/sZnXmaaD36vSz7U1RmzM2MCrusihNcz3vH5LlatuZ3Pd5Zh2xbpGArhZeFDhwxixZLZDP3KYFOeVkYTHmbJyhvJz4v3KhN8nyCE5J6bVzH6tBMz+YT7gSJzTtUZE3QxcF3QbjQ9XB98tVfMjpH8wOa7QZlZSknxJVdy+70Pc0C/Qpw2NM62JFXVtRTPGM8t1y4N7vU14Y77HmHJihvIz5Cs9U4pW3L3TSsZfdoPg2f7GAILhRC/6DAP0FoPBC71xwb9hZ5+djNTi0tQrup18LX24vw1KxeFHK5sJSNNTc3k5sYoLCggPy+e8SosKCA3N0ZTUyJD70Axa9pY1qz08gSt6VYFtv1StqZo/nKefm5zMOpikjUFXKa1HtCZRGwkMBAQWmsppaSyqoafllxHynFMubYXJV9rGhoaWbNyIXOKxpnSbyjaMdHLpQuLOOqIw6isqgnq8+FLSkFldQ1HHnEoSy6a6km3WUMIkFLgui6zi8axZuUi6hsaAd2rTIhGbZyUy8Ul11NVvduP8KSRosHAiM4w4Bv+4KyfjW7e+hc++3wX8dycXnW4GqhrbOIaA76fVYdBkeb/Rx1xKL996Ca+d9wxVFbtxrYtLMu7bNuismo3x37zaP73lzdy5BGHtrrXf56XvSrmFI1jzcqF1NY1BCFpb5DrKuLxHHZ8tpPNW/8Siso8Bwwc0xkGWOlNr0Qy6Q8I9yr49fUNrSTfRA8Zv6+UYuiQQTy2fi0/PvMUyiuq2L27jt276yivqOac0Sfz2Ia1HHLQkGBuqK3+r+u6zCkax41XX+qNUGpNL/HAYCQCzNJaRnsMQWSaivjQqIz07fBx3zqawsJ8EolkMJ7d0zi/vr6Ra1cuYva0ccZJWh06OqU0BQV5PHD7VYwY9gNeeOl1NHDyiccyaewZoV60bDf197d/wve+RW48h4aGJhPq6h4LluM49CnM47hvHR2e0vPN0AedyQMOA7YBuWbiTUgpuWP9o1xc8nP6FhZ4rcBuMMG3+XUNjVy7Kgy+7EpJvE3pbu+z9Nxg+7vvM3bqxVRU1hCLRVtl4nS7zQk1NXWsvWoxM6eM8SMhv3PaBBwjhPioXRMkhPgQuMd85vjefNbUMVxVehG1dQ17lHs7t0EPoLoGr6Tsge92mNm2FTW5rmuGejWu6/qVr07UiSRvv/s+44sWU1ZRRW5OLGCef7buhtG7axtYvWxeGHw/F5DAXengtxWGSqAE2OK/seKHcRfNmsTly+ZSW1ffDSYImhMJU1ibYMC3uuUAhfBGUbyhWs+5drSK7+C3vfMe44oWs6uskrx4HI0mlUoRjUaYMGZkaPKwa+DX1tWzemkxi4onh8Nox2C4BVieqU8g23gBuQ44C3jFr3f7zmvh7PNZvWxelzTBkpK6+kbOHnlyqKpp9Zrj6zg68Wo02955j/FFi9lVVkE87nXAXFehlOa61Zdwx9pSTv3R8TQ2NndqQEAIAcIHfx4L50wOehWhLPgN4Bz/tdwOGRDqbZYbJmxpYYI3KbZw9vlc0QUmCClIpVKc8qPvoZRCs+9eq3VDkj++aDFl5VXETQnadRUpx+H2taWMPXs4SilOPfn4oL7TKcmv9cE/v0WwWsB/EzhDCLGrrX6xbGNxZW6oAM4EXm2tCYoFsydxZUnnmOBnneWV1Z5k7SP8HQPI9nff98xOCHzHUTiOw7q1pYw5ezjNiSRSSioqqhFStBtyh83OFcvmh8BvJflvAaOEEDvba9bLdh6izMxjBTAqrAleVun5BE8T2vcJSiny4rk88Osn2VVWGbwjsPfNjmTbO+8zdtollJdXkReYHRfHdbj9huWMPWs4yWSKnFiUXWWV/PLh37U5JbEn+PNYMHtS0KugteSPMJJvtdeQkR2omWsWqAJG+z5BCBE4Zk8T5lPXjiZorYnFonz48Q7Om/kzyiqqgvrM3jQ72020U24k37wKRTLpsO76EsacdSpJ44Arqmo4f9ZlfPjJDmLRaJujLb7Nv3zpXBbMPj9wuGY21Lf5I4UQ5Z0Z2pWdcDSuUaEqY44ME1rM0UWzJnFFyfx2zZFSioL8PLa+sZ2J05dQUVkddKf2Jvi7yiuJx3PQpmaUTKVYt7aEsWef5oEfiVBZtZuJ05ew5fVtFOTntTlE5tn8BlZdNpdFcyYHZkeIVg73DCFEWWcnpmUnQy3fJ1Qax/xqenR00azzuLIDJriuS7++hWx9823GFS2h3DCht8yRD/7bf/0744sWs7OswpgdjWvAv+26ZYw7Z4Q3pR2JUFlVw4Tpi9ny2jb69SnM+KaOdxbhSf5lxfy0eHKQU7Cnw93ZlXF12YV4N+yYzwJeaxUdKeUxobR9c+Q4HhNee/PtICoJlW57Bfxx0y4x4MfRmkDyb7uuhPHnnm5G5CNUVFYzwUh+v359/DGTjBlubV0dq5fOC+L8tK7XW8DoroLf5dnQkGMuMz7h9RbHbMzRTI8JviZkiqdbmPAOE2dc2uITuskEHxAffD/J8h1uMpXitutLGH/uiFbgT5xxqQd+3z44jpOx/oSA3bWezfejnVCS5YM/sjvgd/sFjdDbMQOA3wHfBRytte1PJNx054Msvfwm4rk5bc562rZNTc1ujvvOMTx09xoG9u/XqXpO63fHNFKIVmYnPx7HVV6YmUo5rFtbwrhzRpByHCK2TWX1bs6bsYRXXtvGAX37tHorPn2WtLGxiStK5ofAFxiQLWN2RoWiHXd/vKI0EHjSZ4LXvPec090bfsOaX9xLVc1u/9ci9hhXtiM21dW1HH/sMfzqrmuCNxE7wwSlvDLyq29sZ9KFP2NXeSV58Vwc10VriNg2t/58KWPOHk7KcbAtix2f72LSrMvYsnUb/foWepIv0kHx9tqvbx+WXDSNmVN+kinOf8OYnV375RWl8C9Oaa0HAU+EmeBLcllFFV/sLG/VoUrP0izLor6hkUO/OpQDBw2gra9mTvDgg48+paKqxjSMXITw8pTCwnz+7dCDW71XvLOsgo8++Yz8vLjncNvYkxCCIQcOZNCAA8JamW7zv+gJ+L3yo30hTRhkNOE4f6OhiuB+o57uIa2q2avg9+avJoY14XfAsXjTAFJ14TVU7w1I2S2Q2npGeqOnm/tRpqr555443L3GgAyO+RHgJL5c9CIwpitJ1j5lQJomRPEm6kbj/aDTvzJVAU8BD5jfBdpvv/LY1bdovnS0N84m9uJG5ZcMf/XP9mu/WcpSlrKUpSxlKUtZylKWspSlLGUpS1nKUpaylKUsZSlLWcpSlrKUpSxlqR36f4miO2554zfvAAAAAElFTkSuQmCC', dtmaas: 'data:image/svg+xml;base64,PHN2ZyBoZWlnaHQ9IjFlbSIgc3R5bGU9ImZsZXg6bm9uZTtsaW5lLWhlaWdodDoxIiB2aWV3Qm94PSIwIDAgMjQgMjQiIHdpZHRoPSIxZW0iIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHRpdGxlPkFudEdyb3VwPC90aXRsZT48cGF0aCBkPSJNOS43OTcgNi4yODJhLjQ1MS40NTEgMCAwMS0uMzM2LS4zMTUgMS4wMTkgMS4wMTkgMCAwMTAtLjUwNWMuMTU2LS44Ni4zLTEuNzI1LjUwMS0yLjU3Ny4xNC0uNy40Mi0xLjM2Ny44MjMtMS45Ni4zMDUtLjQzMS43NS0uNzQ2IDEuMjYyLS44OS44NzctLjIxNyAxLjI0LjYyOS45MzcgMS4zNDgtLjI1OS41OTMtLjg3Ny45MTQtMS4zMzQgMS4zNDgtLjgzNS43OTUtMS4wOTYgMi4xNC0xLjMzNiAzLjIxMmEuNDI3LjQyNyAwIDAxLS4xODYuMjc3LjQzNy40MzcgMCAwMS0uMzMxLjA2MnoiIGZpbGw9InVybCgjbG9iZS1pY29ucy1hbnQtZ3JvdXAtMC1fUl8wXykiIHRyYW5zZm9ybT0idHJhbnNsYXRlKDMpIj48L3BhdGg+PHBhdGggZD0iTTYuMzM0IDQuNjcyYy4zMy0uMTIxLjY4Mi4xNDYuOTQ2LjI5Ny4yNzguMTQ1LjU4Ny4yMTkuOTAxLjIxNC4yMzEuMDEuNDY2IDAgLjY4OC4wMTggNC4wOTguMTc2IDcuNDg0IDMuMjIgOC4wNSA3LjIzNy41NjUgNC4wMTYtMS44NTIgNy44NTktNS43NDUgOS4xMzQtMy44OTQgMS4yNzYtOC4xNTMtLjM4LTEwLjEyNi0zLjkzNUE4LjMzOSA4LjMzOSAwIDAxMy4xMzMgNy4wODFjLjM0OC0uMjc4LjcxNi0uNTMgMS4xMDItLjc1NWE4LjQwNCA4LjQwNCAwIDAwMS4zMTgtLjc5Yy4yOC0uMjQzLjQ1LS43NDIuNzgxLS44NjR6bTQuNDA2IDIuMTVjLTIuODQxLjAwMy00Ljg5OCAyLjUzMy00LjYyOCA1LjY0Mi4yNyAzLjEwOSAyLjc4MSA1LjY0MSA1LjYxMyA1LjY2NSAyLjgzMi4wMjQgNC45MzItMi41MTIgNC42NTgtNS42NDQtLjI3My0zLjEzMy0yLjgwMi01LjY2Ni01LjY0My01LjY2M3ptLjM1Ny41N2E0LjcwNyA0LjcwNyAwIDAxMy4zMDQgMS40NDYgNS43MDMgNS43MDMgMCAwMTEuNjQzIDMuNDkgNC44NDEgNC44NDEgMCAwMS0xLjE0MSAzLjcwNXYuMDE1YTMuOTIzIDMuOTIzIDAgMDEtMi44MDggMS4zMDMgNC42NjQgNC42NjQgMCAwMS0zLjM2Ny0xLjM4NyA1LjY3OCA1LjY3OCAwIDAxLTEuNzEtMy41MTggNC44MzIgNC44MzIgMCAwMTEuMTQtMy43NTMgMy45MjMgMy45MjMgMCAwMTIuODEzLTEuM2guMTI2eiIgZmlsbD0idXJsKCNsb2JlLWljb25zLWFudC1ncm91cC0xLV9SXzBfKSIgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMykiPjwvcGF0aD48cGF0aCBkPSJNMi4zNDYgMi4wNTRhMS4yNiAxLjI2IDAgMDEuMzg0LS41OTQuODQyLjg0MiAwIDAxMS4xNjUuMTFjLjY5NC44Mi4xNjkgMi4wNzguMTQyIDMuMDIuMDEzLjgwNS4yMDggMS41OTcuNTcgMi4zMTguMDg0LjEzNC4xNDcuMjc5LjE4Ni40M2EuNTM5LjUzOSAwIDAxLS4zLjU3N2MtLjM0NS4xNy0uNTY4LS4xOS0uNzA5LS40NDYtLjMyNC0uNi0uNjE3LTEuMjE2LS44NzctMS44NDZhOC42OTggOC42OTggMCAwMS0uNjE4LTEuOTg3IDcuNTIzIDcuNTIzIDAgMDEtLjA1MS0uMzcgMy43MTcgMy43MTcgMCAwMS0uMDI0LS4zNCAyLjUwNiAyLjUwNiAwIDAxLjEzMi0uODcyeiIgZmlsbD0idXJsKCNsb2JlLWljb25zLWFudC1ncm91cC0yLV9SXzBfKSIgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMykiPjwvcGF0aD48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImxvYmUtaWNvbnMtYW50LWdyb3VwLTAtX1JfMF8iIHgxPSIzMS4zNzMlIiB4Mj0iNjEuMzY1JSIgeTE9Ijk1LjU1MSUiIHkyPSItLjM0OCUiPjxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiMwNkYiPjwvc3RvcD48c3RvcCBvZmZzZXQ9IjIwJSIgc3RvcC1jb2xvcj0iIzE2NzdGRiI+PC9zdG9wPjxzdG9wIG9mZnNldD0iMTAwJSIgc3RvcC1jb2xvcj0iIzA0QTZGRiI+PC9zdG9wPjwvbGluZWFyR3JhZGllbnQ+PGxpbmVhckdyYWRpZW50IGlkPSJsb2JlLWljb25zLWFudC1ncm91cC0xLV9SXzBfIiB4MT0iNC4zNjYlIiB4Mj0iOTQuMzU5JSIgeTE9IjY1Ljk4MiUiIHkyPSIzMi45MTglIj48c3RvcCBvZmZzZXQ9IjAlIiBzdG9wLWNvbG9yPSIjMDZGIj48L3N0b3A+PHN0b3Agb2Zmc2V0PSIyMCUiIHN0b3AtY29sb3I9IiMxNjc3RkYiPjwvc3RvcD48c3RvcCBvZmZzZXQ9IjEwMCUiIHN0b3AtY29sb3I9IiMwNEE2RkYiPjwvc3RvcD48L2xpbmVhckdyYWRpZW50PjxsaW5lYXJHcmFkaWVudCBpZD0ibG9iZS1pY29ucy1hbnQtZ3JvdXAtMi1fUl8wXyIgeDE9IjU2LjI1NSUiIHgyPSI0NS45ODYlIiB5MT0iOTkuMjU3JSIgeTI9IjEuMzg0JSI+PHN0b3Agb2Zmc2V0PSIwJSIgc3RvcC1jb2xvcj0iIzA2RiI+PC9zdG9wPjxzdG9wIG9mZnNldD0iMjAlIiBzdG9wLWNvbG9yPSIjMTY3N0ZGIj48L3N0b3A+PHN0b3Agb2Zmc2V0PSIxMDAlIiBzdG9wLWNvbG9yPSIjMDRBNkZGIj48L3N0b3A+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PC9zdmc+Cg==', glm: 'data:image/svg+xml;base64,PHN2ZyBoZWlnaHQ9IjFlbSIgc3R5bGU9ImZsZXg6bm9uZTtsaW5lLWhlaWdodDoxIiB2aWV3Qm94PSIwIDAgMjQgMjQiIHdpZHRoPSIxZW0iIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHRpdGxlPlpoaXB1PC90aXRsZT48cGF0aCBkPSJNMTEuOTkxIDIzLjUwM2EuMjQuMjQgMCAwMC0uMjQ0LjI0OC4yNC4yNCAwIDAwLjI0NC4yNDkuMjQuMjQgMCAwMC4yNDUtLjI0OS4yNC4yNCAwIDAwLS4yMi0uMjQ3bC0uMDI1LS4wMDF6TTkuNjcxIDUuMzY1YTEuNjk3IDEuNjk3IDAgMDExLjA5OSAyLjEzMmwtLjA3MS4xNzItLjAxNi4wNC0uMDE4LjA1NGMtLjA3LjE2LS4xMDQuMzItLjEwNC40OTgtLjAzNS43MS40NyAxLjI3OSAxLjE4NiAxLjMxNGguMzY2YzEuMzA5LjA1MyAyLjMzOCAxLjE3MyAyLjI4NiAyLjUyMy0uMDUyIDEuMzMyLTEuMTUyIDIuMzgtMi40NzggMi4zMjdoLS4xNzRjLS43MTUuMDE4LTEuMjc0LjY0LTEuMjM5IDEuMzY4IDAgLjEyNC4wMTguMjMuMDUzLjMzNy4yMDkuMzczLjU0LjY1OC45Ni44Ljc1LjIzIDEuNTE3LS4xMjUgMS45LS43ODJsLjAxOC0uMDM1Yy40MDItLjY0IDEuMTctLjk2IDEuOTItLjcxMS44NTQuMjg0IDEuMzc4IDEuMjI2IDEuMDk5IDIuMTY3YTEuNjYxIDEuNjYxIDAgMDEtMi4wNzcgMS4xMDIgMS43MTEgMS43MTEgMCAwMS0uOTA3LS43MTFsLS4wMTctLjAzNWMtLjItLjMyMy0uNDYzLS41OC0uODUxLS43MTFsLS4wNTYtLjAxOGExLjY0NiAxLjY0NiAwIDAwLTEuOTU0Ljc0NiAxLjY2IDEuNjYgMCAwMS0xLjA2NS43NjQgMS42NzcgMS42NzcgMCAwMS0xLjk4OS0xLjI3OWMtLjIwOS0uOTA2LjMzMi0xLjgzIDEuMjU3LTIuMDQzYTEuNTEgMS41MSAwIDAxLjI5Ni0uMDM1aC4wMThjLjY4LS4wNzEgMS4xNTEtLjYyMiAxLjExNi0xLjMzM2ExLjMwNyAxLjMwNyAwIDAwLS4yMjctLjY5MyAyLjUxNSAyLjUxNSAwIDAxLS4zNjYtMS40MDMgMi4zOSAyLjM5IDAgMDEuMzY2LTEuMjA4Yy4xNC0uMTk1LjIxLS40NDQuMjI3LS42OTMuMDE4LS43MS0uNTA2LTEuMjYxLTEuMTg2LTEuMzMybC0uMDctLjAxOGExLjQzIDEuNDMgMCAwMS0uMjk5LS4wN2wtLjA1LS4wMTlhMS43IDEuNyAwIDAxLTEuMDQ3LTIuMTE0IDEuNjggMS42OCAwIDAxMi4wOTQtMS4xMDF6bS01LjU3NSAxMC4xMWMuMjYtLjI2NC42MzktLjM2Ny45OTQtLjI3LjM1NS4wOTYuNjMzLjM3OS43MjguNzQuMDk1LjM2Mi0uMDA3Ljc0OC0uMjY3IDEuMDEzLS40MDIuNDEtMS4wNTMuNDEtMS40NTUgMGExLjA2MiAxLjA2MiAwIDAxMC0xLjQ4MnptMTQuODQ1LS4yOTRjLjM1OS0uMDkuNzM4LjAyNC45OTIuMjk3LjI1NC4yNzQuMzQ0LjY2NS4yMzcgMS4wMjUtLjEwNy4zNi0uMzk2LjYzNC0uNzU2LjcxOC0uNTUxLjEyOC0xLjEtLjIyLTEuMjMtLjc4MWExLjA1IDEuMDUgMCAwMS43NTctMS4yNnptLS4wNjQtNC4zOWMuMzE0LjMyLjQ5Ljc1My40OSAxLjIwNiAwIC40NTItLjE3Ni44ODYtLjQ5IDEuMjA2LS4zMTUuMzItLjc0LjUtMS4xODUuNS0uNDQ0IDAtLjg3LS4xOC0xLjE4NC0uNWExLjcyNyAxLjcyNyAwIDAxMC0yLjQxMiAxLjY1NCAxLjY1NCAwIDAxMi4zNjkgMHptLTExLjI0My4xNjNjLjM2NC40ODQuNDQ3IDEuMTI4LjIxOCAxLjY5MWExLjY2NSAxLjY2NSAwIDAxLTIuMTg4LjkyM2MtLjg1NS0uMzYtMS4yNi0xLjM1OC0uOTA3LTIuMjI4YTEuNjggMS42OCAwIDAxMS4zMy0xLjAzOGMuNTkzLS4wOCAxLjE4My4xNjkgMS41NDcuNjUyem0xMS41NDUtNC4yMjFjLjM2OCAwIC43MDguMi44OTIuNTI0LjE4NC4zMjQuMTg0LjcyNCAwIDEuMDQ4YTEuMDI2IDEuMDI2IDAgMDEtLjg5Mi41MjRjLS41NjggMC0xLjAzLS40Ny0xLjAzLTEuMDQ4IDAtLjU3OS40NjItMS4wNDggMS4wMy0xLjA0OHptLTE0LjM1OCAwYy4zNjggMCAuNzA3LjIuODkxLjUyNC4xODQuMzI0LjE4NC43MjQgMCAxLjA0OGExLjAyNiAxLjAyNiAwIDAxLS44OTEuNTI0Yy0uNTY5IDAtMS4wMy0uNDctMS4wMy0xLjA0OCAwLS41NzkuNDYxLTEuMDQ4IDEuMDMtMS4wNDh6bTEwLjAzMS0xLjQ3NWMuOTI1IDAgMS42NzUuNzY0IDEuNjc1IDEuNzA2cy0uNzUgMS43MDUtMS42NzUgMS43MDUtMS42NzQtLjc2My0xLjY3NC0xLjcwNWMwLS45NDIuNzUtMS43MDYgMS42NzQtMS43MDZ6bS0yLjYyNi0uNjg0Yy4zNjItLjA4Mi42NTMtLjM1Ni43NjEtLjcxOGExLjA2MiAxLjA2MiAwIDAwLS4yMzgtMS4wMjggMS4wMTcgMS4wMTcgMCAwMC0uOTk2LS4yOTRjLS41NDcuMTQtLjg4MS43LS43NTIgMS4yNTcuMTMuNTU4LjY3NS45MDcgMS4yMjUuNzgzem0wIDE2Ljg3NmMuMzU5LS4wODcuNjQ0LS4zNi43NS0uNzJhMS4wNjIgMS4wNjIgMCAwMC0uMjM3LTEuMDE5IDEuMDE4IDEuMDE4IDAgMDAtLjk4NS0uMzAxIDEuMDM3IDEuMDM3IDAgMDAtLjc2Mi43MTdjLS4xMDguMzYxLS4wMTcuNzU0LjIzOSAxLjAyOC4yNDUuMjYzLjYwNi4zNzcuOTUzLjMwNWwuMDQzLS4wMXpNMTcuMTkgMy41YS42MzEuNjMxIDAgMDAuNjI4LS42NGMwLS4zNTUtLjI3OS0uNjQtLjYyOC0uNjRhLjYzMS42MzEgMCAwMC0uNjI4LjY0YzAgLjM1NS4yOC42NC42MjguNjR6bS0xMC4zOCAwYS42MzEuNjMxIDAgMDAuNjI4LS42NGMwLS4zNTUtLjI4LS42NC0uNjI4LS42NGEuNjMxLjYzMSAwIDAwLS42MjguNjRjMCAuMzU1LjI3OS42NC42MjguNjR6bS01LjE4MiA3Ljg1MmEuNjMxLjYzMSAwIDAwLS42MjguNjRjMCAuMzU0LjI4LjYzOS42MjguNjM5YS42My42MyAwIDAwLjYyNy0uNjA2bC4wMDEtLjAzNGEuNjIuNjIgMCAwMC0uNjI4LS42NHptNS4xODIgOS4xM2EuNjMxLjYzMSAwIDAwLS42MjguNjRjMCAuMzU1LjI3OS42NC42MjguNjRhLjYzMS42MzEgMCAwMC42MjgtLjY0YzAtLjM1NS0uMjgtLjY0LS42MjgtLjY0em0xMC4zOC4wMThhLjYzMS42MzEgMCAwMC0uNjI4LjY0YzAgLjM1NS4yOC42NC42MjguNjRhLjYzMS42MzEgMCAwMC42MjgtLjY0YzAtLjM1NS0uMjc5LS42NC0uNjI4LS42NHptNS4xODItOS4xNDhhLjYzMS42MzEgMCAwMC0uNjI4LjY0YzAgLjM1NC4yNzkuNjM5LjYyOC42MzlhLjYzMS42MzEgMCAwMC42MjgtLjY0YzAtLjM1NS0uMjgtLjY0LS42MjgtLjY0em0tLjM4NC00Ljk5MmEuMjQuMjQgMCAwMC4yNDQtLjI0OS4yNC4yNCAwIDAwLS4yNDQtLjI0OS4yNC4yNCAwIDAwLS4yNDQuMjQ5YzAgLjE0Mi4xMjIuMjQ5LjI0NC4yNDl6TTExLjk5MS40OTdhLjI0LjI0IDAgMDAuMjQ1LS4yNDhBLjI0LjI0IDAgMDAxMS45OSAwYS4yNC4yNCAwIDAwLS4yNDQuMjQ5YzAgLjEzMy4xMDguMjM2LjIyMy4yNDdsLjAyMS4wMDF6TTIuMDExIDYuMzZhLjI0LjI0IDAgMDAuMjQ1LS4yNDkuMjQuMjQgMCAwMC0uMjQ0LS4yNDkuMjQuMjQgMCAwMC0uMjQ0LjI0OS4yNC4yNCAwIDAwLjI0NC4yNDl6bTAgMTEuMjYzYS4yNC4yNCAwIDAwLS4yNDMuMjQ4LjI0LjI0IDAgMDAuMjQ0LjI0OS4yNC4yNCAwIDAwLjI0NC0uMjQ5LjI1Mi4yNTIgMCAwMC0uMjQ0LS4yNDh6bTE5Ljk5NS0uMDE4YS4yNC4yNCAwIDAwLS4yNDUuMjQ4LjI0LjI0IDAgMDAuMjQ1LjI1LjI0LjI0IDAgMDAuMjQ0LS4yNS4yNTIuMjUyIDAgMDAtLjI0NC0uMjQ4eiIgZmlsbD0iIzM4NTlGRiIgZmlsbC1ydWxlPSJub256ZXJvIj48L3BhdGg+PC9zdmc+', kimi: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjOEE4Rjk4IiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGhlaWdodD0iMWVtIiBzdHlsZT0iZmxleDpub25lO2xpbmUtaGVpZ2h0OjEiIHZpZXdCb3g9IjAgMCAyNCAyNCIgd2lkdGg9IjFlbSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU+S2ltaTwvdGl0bGU+PHBhdGggZD0iTTIxLjg0NiAwYTEuOTIzIDEuOTIzIDAgMTEwIDMuODQ2SDIwLjE1YS4yMjYuMjI2IDAgMDEtLjIyNy0uMjI2VjEuOTIzQzE5LjkyMy44NjEgMjAuNzg0IDAgMjEuODQ2IDB6Ij48L3BhdGg+PHBhdGggZD0iTTExLjA2NSAxMS4xOTlsNy4yNTctNy4yYy4xMzctLjEzNi4wNi0uNDEtLjExNi0uNDFIMTQuM2EuMTY0LjE2NCAwIDAwLS4xMTcuMDUxbC03LjgyIDcuNzU2Yy0uMTIyLjEyLS4zMDIuMDEzLS4zMDItLjE3OVYzLjgyYzAtLjEyNy0uMDgzLS4yMy0uMTg1LS4yM0gzLjE4NmMtLjEwMyAwLS4xODYuMTAzLS4xODYuMjNWMTkuNzdjMCAuMTI4LjA4My4yMy4xODYuMjNoMi42OWMuMTAzIDAgLjE4Ni0uMTAyLjE4Ni0uMjN2LTMuMjVjMC0uMDY5LjAyNS0uMTM1LjA2OS0uMTc4bDIuNDI0LTIuNDA2YS4xNTguMTU4IDAgMDEuMjA1LS4wMjNsNi40ODQgNC43NzJhNy42NzcgNy42NzcgMCAwMDMuNDUzIDEuMjgzYy4xMDguMDEyLjItLjA5NS4yLS4yM3YtMy4wNmMwLS4xMTctLjA3LS4yMTItLjE2NC0uMjI3YTUuMDI4IDUuMDI4IDAgMDEtMi4wMjctLjgwN2wtNS42MTMtNC4wNjRjLS4xMTctLjA3OC0uMTMyLS4yNzktLjAyOC0uMzgxeiI+PC9wYXRoPjwvc3ZnPg==', claude: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjRDk3NzU3IiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGhlaWdodD0iMWVtIiBzdHlsZT0iZmxleDpub25lO2xpbmUtaGVpZ2h0OjEiIHZpZXdCb3g9IjAgMCAyNCAyNCIgd2lkdGg9IjFlbSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU+Q2xhdWRlPC90aXRsZT48cGF0aCBkPSJNNC43MDkgMTUuOTU1bDQuNzItMi42NDcuMDgtLjIzLS4wOC0uMTI4SDkuMmwtLjc5LS4wNDgtMi42OTgtLjA3My0yLjMzOS0uMDk3LTIuMjY2LS4xMjItLjU3MS0uMTIxTDAgMTEuNzg0bC4wNTUtLjM1Mi40OC0uMzIxLjY4Ni4wNiAxLjUyLjEwMyAyLjI3OC4xNTggMS42NTIuMDk3IDIuNDQ5LjI1NWguMzg5bC4wNTUtLjE1Ny0uMTM0LS4wOTgtLjEwMy0uMDk3LTIuMzU4LTEuNTk2LTIuNTUyLTEuNjg4LTEuMzM2LS45NzItLjcyNC0uNDkxLS4zNjQtLjQ2Mi0uMTU4LTEuMDA4LjY1Ni0uNzIyLjg4MS4wNi4yMjUuMDYxLjg5My42ODYgMS45MDggMS40NzYgMi40OTEgMS44MzMuMzY1LjMwNC4xNDUtLjEwMy4wMTktLjA3My0uMTY0LS4yNzQtMS4zNTUtMi40NDYtMS40NDYtMi40OS0uNjQ0LTEuMDMyLS4xNy0uNjE5YTIuOTcgMi45NyAwIDAxLS4xMDQtLjcyOUw2LjI4My4xMzQgNi42OTYgMGwuOTk2LjEzNC40Mi4zNjQuNjIgMS40MTQgMS4wMDIgMi4yMjkgMS41NTUgMy4wMy40NTYuODk4LjI0My44MzIuMDkxLjI1NWguMTU4VjkuMDFsLjEyOC0xLjcwNi4yMzctMi4wOTUuMjMtMi42OTUuMDgtLjc2LjM3Ni0uOTEuNzQ3LS40OTIuNTg0LjI4LjQ4LjY4NS0uMDY3LjQ0NC0uMjg2IDEuODUxLS41NTkgMi45MDMtLjM2NCAxLjk0MmguMjEybC4yNDMtLjI0Mi45ODUtMS4zMDYgMS42NTItMi4wNjQuNzMtLjgyLjg1LS45MDQuNTQ3LS40MzFoMS4wMzNsLjc2IDEuMTI5LS4zNCAxLjE2Ni0xLjA2NCAxLjM0Ny0uODgxIDEuMTQyLTEuMjY0IDEuNy0uNzkgMS4zNi4wNzMuMTEuMTg4LS4wMiAyLjg1Ni0uNjA2IDEuNTQzLS4yOCAxLjg0MS0uMzE1LjgzMy4zODguMDkxLjM5NS0uMzI4LjgwNy0xLjk2OS40ODYtMi4zMDkuNDYyLTMuNDM5LjgxMy0uMDQyLjAzLjA0OS4wNjEgMS41NDkuMTQ2LjY2Mi4wMzZoMS42MjJsMy4wMi4yMjUuNzkuNTIyLjQ3NC42MzgtLjA3OS40ODUtMS4yMTUuNjItMS42NC0uMzg5LTMuODI5LS45MS0xLjMxMi0uMzI5aC0uMTgydi4xMWwxLjA5MyAxLjA2OCAyLjAwNiAxLjgxIDIuNTA5IDIuMzMuMTI3LjU3OC0uMzIyLjQ1NS0uMzQtLjA0OS0yLjIwNS0xLjY1Ny0uODUxLS43NDctMS45MjYtMS42MmgtLjEyOHYuMTdsLjQ0NC42NDkgMi4zNDUgMy41MjEuMTIyIDEuMDgtLjE3LjM1My0uNjA4LjIxMy0uNjY4LS4xMjItMS4zNzQtMS45MjUtMS40MTUtMi4xNjctMS4xNDMtMS45NDMtLjE0LjA4LS42NzQgNy4yNTQtLjMxNi4zNy0uNzI5LjI4LS42MDctLjQ2MS0uMzIyLS43NDcuMzIyLTEuNDc2LjM4OS0xLjkyNC4zMTUtMS41My4yODYtMS45LjE3LS42MzItLjAxMi0uMDQyLS4xNC4wMTgtMS40MzQgMS45NjctMi4xOCAyLjk0NS0xLjcyNiAxLjg0NS0uNDE0LjE2NC0uNzE3LS4zNy4wNjctLjY2Mi40MDEtLjU4OSAyLjM4OC0zLjAzNiAxLjQ0LTEuODgyLjkzLTEuMDg2LS4wMDYtLjE1OGgtLjA1NUw0LjEzMiAxOC41NmwtMS4xMy4xNDYtLjQ4Ny0uNDU2LjA2MS0uNzQ2LjIzMS0uMjQzIDEuOTA4LTEuMzEyLS4wMDYuMDA2eiI+PC9wYXRoPjwvc3ZnPg==', gpt: 'data:image/svg+xml;base64,PHN2ZyBmaWxsPSIjMTBBMzdGIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGhlaWdodD0iMWVtIiBzdHlsZT0iZmxleDpub25lO2xpbmUtaGVpZ2h0OjEiIHZpZXdCb3g9IjAgMCAyNCAyNCIgd2lkdGg9IjFlbSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU+T3BlbkFJPC90aXRsZT48cGF0aCBkPSJNOS4yMDUgOC42NTh2LTIuMjZjMC0uMTkuMDcyLS4zMzMuMjM4LS40MjhsNC41NDMtMi42MTZjLjYxOS0uMzU3IDEuMzU2LS41MjMgMi4xMTctLjUyMyAyLjg1NCAwIDQuNjYyIDIuMjEyIDQuNjYyIDQuNTY2IDAgLjE2NyAwIC4zNTctLjAyNC41NDdsLTQuNzEtMi43NTlhLjc5Ny43OTcgMCAwMC0uODU2IDBsLTUuOTcgMy40NzN6bTEwLjYwOSA4LjhWMTIuMDZjMC0uMzMzLS4xNDMtLjU3LS40MjktLjczN2wtNS45Ny0zLjQ3MyAxLjk1LTEuMTE4YS40MzMuNDMzIDAgMDEuNDc2IDBsNC41NDMgMi42MTdjMS4zMDkuNzYgMi4xODkgMi4zNzggMi4xODkgMy45NDggMCAxLjgwOC0xLjA3IDMuNDczLTIuNzYgNC4xNjN6TTcuODAyIDEyLjcwM2wtMS45NS0xLjE0MmMtLjE2Ny0uMDk1LS4yMzktLjIzOC0uMjM5LS40MjhWNS44OTljMC0yLjU0NSAxLjk1LTQuNDcyIDQuNTkxLTQuNDcyIDEgMCAxLjkyNy4zMzMgMi43MTIuOTI4TDguMjMgNS4wNjdjLS4yODUuMTY2LS40MjguNDA0LS40MjguNzM3djYuODk4ek0xMiAxNS4xMjhsLTIuNzk1LTEuNTd2LTMuMzNMMTIgOC42NThsMi43OTUgMS41N3YzLjMzTDEyIDE1LjEyOHptMS43OTYgNy4yM2MtMSAwLTEuOTI3LS4zMzItMi43MTItLjkyN2w0LjY4Ni0yLjcxMmMuMjg1LS4xNjYuNDI4LS40MDQuNDI4LS43Mzd2LTYuODk4bDEuOTc0IDEuMTQyYy4xNjcuMDk1LjIzOC4yMzguMjM4LjQyOHY1LjIzM2MwIDIuNTQ1LTEuOTc0IDQuNDcyLTQuNjE0IDQuNDcyem0tNS42MzctNS4zMDNsLTQuNTQ0LTIuNjE3Yy0xLjMwOC0uNzYxLTIuMTg4LTIuMzc4LTIuMTg4LTMuOTQ4QTQuNDgyIDQuNDgyIDAgMDE0LjIxIDYuMzI3djUuNDIzYzAgLjMzMy4xNDMuNTcxLjQyOC43MzhsNS45NDcgMy40NDktMS45NSAxLjExOGEuNDMyLjQzMiAwIDAxLS40NzYgMHptLS4yNjIgMy45Yy0yLjY4OCAwLTQuNjYyLTIuMDIxLTQuNjYyLTQuNTE5IDAtLjE5LjAyNC0uMzguMDQ3LS41N2w0LjY4NiAyLjcxYy4yODYuMTY3LjU3MS4xNjcuODU2IDBsNS45Ny0zLjQ0OHYyLjI2YzAgLjE5LS4wNy4zMzMtLjIzNy40MjhsLTQuNTQzIDIuNjE2Yy0uNjE5LjM1Ny0xLjM1Ni41MjMtMi4xMTcuNTIzem01Ljg5OSAyLjgzYTUuOTQ3IDUuOTQ3IDAgMDA1LjgyNy00Ljc1NkMyMi4yODcgMTguMzM5IDI0IDE1Ljg0IDI0IDEzLjI5NmMwLTEuNjY1LS43MTMtMy4yODItMS45OTgtNC40NDguMTE5LS41LjE5LS45OTkuMTktMS40OTggMC0zLjQwMS0yLjc1OS01Ljk0Ny01Ljk0Ni01Ljk0Ny0uNjQyIDAtMS4yNi4wOTUtMS44OC4zMUE1Ljk2MiA1Ljk2MiAwIDAwMTAuMjA1IDBhNS45NDcgNS45NDcgMCAwMC01LjgyNyA0Ljc1N0MxLjcxMyA1LjQ0NyAwIDcuOTQ1IDAgMTAuNDljMCAxLjY2Ni43MTMgMy4yODMgMS45OTggNC40NDgtLjExOS41LS4xOSAxLS4xOSAxLjQ5OSAwIDMuNDAxIDIuNzU5IDUuOTQ2IDUuOTQ2IDUuOTQ2LjY0MiAwIDEuMjYtLjA5NSAxLjg4LS4zMDlhNS45NiA1Ljk2IDAgMDA0LjE2MiAxLjcxM3oiPjwvcGF0aD48L3N2Zz4=', hy4: 'data:image/svg+xml;base64,PHN2ZyBoZWlnaHQ9IjFlbSIgc3R5bGU9ImZsZXg6bm9uZTtsaW5lLWhlaWdodDoxIiB2aWV3Qm94PSIwIDAgMjQgMjQiIHdpZHRoPSIxZW0iIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHRpdGxlPkh1bnl1YW48L3RpdGxlPjxjaXJjbGUgY3g9IjEyIiBjeT0iMTIiIGZpbGw9IiMwMDU1RTkiIHI9IjEyIj48L2NpcmNsZT48cGF0aCBkPSJNMTIgMGMuNTE4IDAgMS4wMjguMDMzIDEuNTI4LjA5NkE2LjE4OCA2LjE4OCAwIDAxMTIuMTIgMTIuMjhsLS4xMi4wMDFjLTIuOTkgMC01LjI0MiAyLjE3OS01LjU1NCA1LjExLS4yMjMgMi4wODYuMzUzIDQuNDEyIDIuMjQyIDYuMTQ2QzMuNjcyIDIyLjEgMCAxNy40NzkgMCAxMiAwIDUuMzczIDUuMzczIDAgMTIgMHoiIGZpbGw9IiNBOERGRjUiPjwvcGF0aD48cGF0aCBkPSJNNS4yODYgNWEyLjQzOCAyLjQzOCAwIDAxLjY4MiAzLjM4Yy0zLjk2MiA1Ljk2Ni0zLjIxNSAxMC43NDMgMi42NDggMTUuMTM2QzMuNjM2IDIyLjA1NiAwIDE3LjQ1MiAwIDEyYzAtMS43ODcuMzktMy40ODIgMS4wOS01LjAwNi4yNTMtLjQzNS41MjUtLjg3Mi44MTctMS4zMTFBMi40MzggMi40MzggMCAwMTUuMjg2IDV6IiBmaWxsPSIjMDA1NUU5Ij48L3BhdGg+PHBhdGggZD0iTTEyLjk4LjA0Yy4yNzIuMDIxLjU0My4wNTMuODEuMDkzLjU4My4xMDYgMS4xMTcuMjU0IDEuNTM4LjQ0IDYuNjM4IDIuOTI3IDguMDcgMTAuMDUyIDEuNzQ4IDE1LjY0MmE0LjEyNSA0LjEyNSAwIDAxLTUuODIyLS4zNThjLTEuNTEtMS43MDYtMS4zLTQuMTg0LjM1Ny01LjgyMi44NTgtLjg0OCAzLjEwOC0xLjIyMyA0LjA0NS0yLjQ0MSAxLjI1Ny0xLjYzNCAyLjEyMi02LjAwOS0yLjUyMy03LjUwNkwxMi45OC4wMzl6IiBmaWxsPSIjMDBCQ0ZGIj48L3BhdGg+PHBhdGggZD0iTTEzLjUyOC4wOTZBNi4xODcgNi4xODcgMCAwMTEyIDEyLjI4MWE1Ljc1IDUuNzUgMCAwMC0xLjcxLjI1NWMuMTQ3LS45MDUuNTk1LTEuNzg0IDEuMzIxLTIuNTAxLjg1OC0uODQ4IDMuMTA4LTEuMjIzIDQuMDQ1LTIuNDQxIDEuMjctMS42NTEgMi4xNC02LjEwNC0yLjY3Ni03LjU1NC4xODQuMDE0LjM2Ny4wMzMuNTQ4LjA1NnoiIGZpbGw9IiNFQ0VDRUUiPjwvcGF0aD48L3N2Zz4=', }
const PROVIDER_BY_PREFIX = { 'opencode-go': 'opencode', opencode: 'opencode', workbuddy: 'workbuddy', wb: 'workbuddy', opendesign: 'opendesign', opendesigner: 'opendesign', od: 'opendesign', 'trae-cn': 'trae', trae: 'trae', 'bailian-token-plan': 'bailian', bailian: 'bailian', bl: 'bailian', qwen: 'qwen', 'qwen-token-plan-cn': 'qwen', qwenwork: 'qwenwork', deepseek: 'deepseek', 'deepseek-official': 'deepseek', 'deepseek-account': 'deepseek', 'qoder-cn': 'qoder', qoder: 'qoder', auto: 'magpie', magpie: 'magpie', raccoon: 'raccoon', dtmaas: 'dtmaas', glm: 'glm', zhipu: 'glm', zhipuai: 'glm', kimi: 'kimi', moonshot: 'kimi', claude: 'claude', anthropic: 'claude', gpt: 'gpt', openai: 'gpt', hy4: 'hy4', hunyuan: 'hy4', }
const PROVIDER_BY_ID = { workbuddy: 'workbuddy', 'opencode-go': 'opencode', od: 'opendesign', 'qwen-token-plan-cn': 'qwen', qwenwork: 'qwenwork', 'deepseek-official': 'deepseek', 'deepseek-account': 'deepseek', qoder: 'qoder', magpie: 'magpie', raccoon: 'raccoon', dtmaas: 'dtmaas', glm: 'glm', zhipu: 'glm', zhipuai: 'glm', kimi: 'kimi', moonshot: 'kimi', claude: 'claude', anthropic: 'claude', gpt: 'gpt', openai: 'gpt', hy4: 'hy4', hunyuan: 'hy4', }
const PROVIDER_MONO = { commandcode: 'CC', 'minimax-cn': 'MM', minimax: 'MM', }
const PROVIDER_NAME = { opencode: 'OpenCode', workbuddy: 'WorkBuddy', opendesign: 'Open Design', trae: 'Trae', bailian: '百炼', qwen: 'Qwen', qwenwork: '千问办公', deepseek: 'DeepSeek', qoder: 'Qoder', magpie: 'Magpie', commandcode: 'CommandCode', minimax: 'MiniMax', 'minimax-cn': 'MiniMax', 'minimax-us': 'MiniMax', raccoon: '商汤小浣熊', dtmaas: '蚂蚁数科', glm: '智谱 GLM', kimi: '月之暗面 Kimi', claude: 'Anthropic Claude', gpt: 'OpenAI GPT', hy4: '腾讯混元 Hy4', }
    function providerOf(state) { if (state === null || state === undefined) return null
      const m = state.model
      if (m === null || m === undefined || typeof m !== 'object') return null
      const mid = typeof m.model === 'string' ? m.model : ''
      const pid = typeof m.provider === 'string' ? m.provider : ''
      const low = pid.toLowerCase()
      const ownMono = PROVIDER_MONO[low]
      if (ownMono !== undefined) return { key: low, name: PROVIDER_NAME[low] || low, mono: ownMono, img: '' }
      const slash = mid.indexOf('/')
      if (slash > 0) { const prefix = mid.slice(0, slash).toLowerCase()
        const hit = PROVIDER_BY_PREFIX[prefix]
        if (hit !== undefined) return { key: hit, name: PROVIDER_NAME[hit] || hit, mono: '', img: PROVIDER_IMG[hit] || '' }
        const prefixMono = PROVIDER_MONO[prefix]
        if (prefixMono !== undefined) return { key: prefix, name: PROVIDER_NAME[prefix] || prefix, mono: prefixMono, img: '' }
      }
      const byId = PROVIDER_BY_ID[low]
      if (byId !== undefined) return { key: byId, name: PROVIDER_NAME[byId] || byId, mono: '', img: PROVIDER_IMG[byId] || '' }
      if (pid !== '' || mid !== '') { const label = pid !== '' ? pid : mid
        return { key: 'unknown', name: label, mono: '?', img: '' }
      }
      return null
    }
    function ProviderIcon(props) { const p = props.provider
      if (p === null || p === undefined) return null
      if (p.img !== '') { return h('img', { className: PREFIX + '-pico' + (props.rail === true ? ' ' + PREFIX + '-pico-rail' : ''), 'data-inv': p.key === 'qoder' ? '1' : undefined, 'data-bright': p.key === 'deepseek' ? '1' : undefined, src: p.img, alt: '', title: p.name, 'aria-hidden': 'true', draggable: false, })
      }
      if (p.mono !== '') return h('span', { className: PREFIX + '-pmono' + (props.rail === true ? ' ' + PREFIX + '-pmono-rail' : ''), title: p.name, 'aria-hidden': 'true' }, p.mono)
      return null
    }
    const STATE_ROUTES = ['plugin/dsh-pitwall/state', 'plugin/dsh-pitwall/tokens', 'plugin/session-token-badge/totals', ]
    const TOKEN_REFRESH_MS = 8000
    const TOKEN_REFRESH_IDLE_MS = 20000
    const TOKEN_REFRESH_BLURRED_MS = 60000
    const TOKEN_REFRESH_STANDBY_MS = 40000
    const STATE_KEY = 'dsh-pitwall:state'
    function readStateSeed() { try { const raw = window.localStorage.getItem(STATE_KEY)
        if (raw === null || raw === '') return null
        return JSON.parse(raw)
      } catch (_) { return null
      }
    }
    function writeStateSeed(body) { try { window.localStorage.setItem(STATE_KEY, JSON.stringify(body))
      } catch (_) {}
    }
    function stateRouteUrl(index) { const route = STATE_ROUTES[index] !== undefined ? STATE_ROUTES[index] : STATE_ROUTES[0]
      try { return new URL(route, new URL('./', document.baseURI)).toString()
      } catch (_) { return '/' + route
      }
    }
    const ROUTE_RETRY_MS = 60000
    function shouldRetryPrimary(routeIndex, degradedAt, now) { if (!(routeIndex > 0)) return false
      if (!(degradedAt > 0)) return false
      return now - degradedAt > ROUTE_RETRY_MS
    }
    function writeRouteUrl(name) { try { return new URL('plugin/dsh-pitwall/' + name, new URL('./', document.baseURI)).toString()
      } catch (_) { return '/plugin/dsh-pitwall/' + name
      }
    }
    function postJson(url, body) { let req
      try { req = window.fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), })
      } catch (_) { return Promise.resolve({ net: true, status: 0, out: null })
      }
      if (req === undefined || req === null || typeof req.then !== 'function') { return Promise.resolve({ net: true, status: 0, out: null })
      }
      return req.then((res) => { const status = res !== undefined && res !== null && typeof res.status === 'number' ? res.status : 0
        if (res === undefined || res === null || !res.ok) return { net: false, status, out: null }
        return res.json().then((out) => ({ net: false, status, out }), () => ({ net: false, status, out: null }), )
      }, () => ({ net: true, status: 0, out: null }))
    }
    function getJson(url) { let req
      try { req = window.fetch(url, { headers: { accept: 'application/json' } })
      } catch (_) { return Promise.resolve({ net: true, status: 0, out: null })
      }
      if (req === undefined || req === null || typeof req.then !== 'function') { return Promise.resolve({ net: true, status: 0, out: null })
      }
      return req.then((res) => { const status = res !== undefined && res !== null && typeof res.status === 'number' ? res.status : 0
        if (res === undefined || res === null || !res.ok) return { net: false, status, out: null }
        return res.json().then((out) => ({ net: false, status, out }), () => ({ net: false, status, out: null }), )
      }, () => ({ net: true, status: 0, out: null }))
    }
    function bucketNum(value) { return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
    }
    function trimFraction(value) { return value.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1')
    }
    function formatTokens(n) { if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return ''
      if (n < 1000) return String(Math.round(n))
      if (n < 1e6) { const v = n / 1e3
        if (v >= 999.95) return '1M'
        return trimFraction(v.toFixed(1)) + 'k'
      }
      if (n < 1e9) { const v = n / 1e6
        if (v >= 999.95) return '1B'
        return trimFraction(v.toFixed(1)) + 'M'
      }
      if (n < 1e12) return trimFraction((n / 1e9).toFixed(2)) + 'B'
      return trimFraction((n / 1e12).toFixed(2)) + 'T'
    }
    function sparkWindowOf(state) { if (state === null || state === undefined) return 1000000
      if (state.ctx === null || state.ctx === undefined) return 1000000
      if (typeof state.ctx.window !== 'number' || state.ctx.window <= 0) return 1000000
      return state.ctx.window
    }
    function formatExact(n) { if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return '0'
      return Math.round(n).toLocaleString('zh-CN')
    }
    function cacheHitRate(buckets) { if (buckets === null || typeof buckets !== 'object') return null
      const read = bucketNum(buckets.cacheReadTokens)
      const input = bucketNum(buckets.uncachedInputTokens)
      const denominator = read + input
      if (denominator <= 0) return null
      return Math.round((read / denominator) * 1000) / 10
    }
    // R214：tokenTip 每次 Board 渲染对每行调 2 次（detailText + title），每次 ~1ms（一堆 formatExact →
    // toLocaleString）。按「影响结果的字段签名」+ t 缓存：内容没变就命中，不再重算。
    const TOKEN_TIP_CACHE = new WeakMap()
    function tokenTip(entry, t) { if (entry === null || entry === undefined) return ''
      let cache = TOKEN_TIP_CACHE.get(t)
      if (cache === undefined) { cache = new Map(); TOKEN_TIP_CACHE.set(t, cache) }
      const b0 = entry.buckets; const c0 = entry.ctx; const m0 = entry.model; const g0 = entry.goal; const td0 = entry.todos
      const sig = String(entry.total) + '|' + String(entry.spdRate) + '|' + String(entry.spd) + '|' + (entry.failed === true ? 1 : 0) + '|' + String(entry.endedAtSeq) + '|' + (entry.plan === true ? 1 : 0)
        + '|' + (b0 ? [b0.uncachedInputTokens, b0.outputTokens, b0.cacheReadTokens, b0.cacheWriteTokens].join(',') : '')
        + '|' + (c0 ? c0.pressure + ',' + c0.window : '')
        + '|' + (m0 ? (m0.model || '') + ',' + (m0.provider || '') : '')
        + '|' + (g0 ? String(g0.objective || '').slice(0, 60) + ',' + (g0.phase || '') : '')
        + '|' + (td0 ? td0.done + ',' + td0.total : '')
      const cachedTip = cache.get(sig)
      if (cachedTip !== undefined) return cachedTip
      const lines = []
      if (entry.total > 0) lines.push('合计 ' + formatExact(entry.total) + ' tokens')
      if (typeof entry.spdRate === 'number' && entry.spdRate > 0) { lines.push(t('speedTip') + ' ' + t('speedApprox') + ' ' + entry.spdRate + ' ' + t('speedUnit')
          + ' · ' + t('speedLevel') + ' ' + (typeof entry.spd === 'number' ? entry.spd + 1 : 3) + '/5')
      }
      const buckets = entry.buckets
      if (buckets !== null && buckets !== undefined) { lines.push('输入 ' + formatExact(buckets.uncachedInputTokens) + ' / 输出 ' + formatExact(buckets.outputTokens))
        lines.push('缓存读 ' + formatExact(buckets.cacheReadTokens) + ' / 缓存写 ' + formatExact(buckets.cacheWriteTokens))
        const rate = cacheHitRate(buckets)
        if (rate !== null) lines.push('缓存命中 ' + trimFraction(rate.toFixed(1)) + '%')
      }
      if (entry.ctx !== null && entry.ctx !== undefined) { lines.push('上下文 ' + formatTokens(entry.ctx.pressure) + ' / ' + formatTokens(entry.ctx.window)
          + '（' + Math.round((entry.ctx.pressure / entry.ctx.window) * 100) + '%）')
      }
      if (entry.model !== null && entry.model !== undefined) { const model = String(entry.model.model || '')
        const short = model.indexOf('/') >= 0 ? model.slice(model.lastIndexOf('/') + 1) : model
        const pv = providerOf(entry)
        const brand = pv !== null ? pv.name : ''
        if (short !== '') lines.push('模型 ' + (brand !== '' ? brand + ' · ' : '') + short)
      }
      if (entry.failed === true) { lines.push('上一轮失败' + (entry.endedAtSeq > 0 ? '（止于第 ' + entry.endedAtSeq + ' 步）' : ''))
      }
      if (entry.plan === true) lines.push('计划中')
      if (entry.goal !== null && entry.goal !== undefined && entry.goal.objective) { lines.push('目标 ' + String(entry.goal.objective).slice(0, 60) + (entry.goal.phase ? '（' + entry.goal.phase + '）' : ''))
      }
      if (entry.todos !== null && entry.todos !== undefined) { lines.push('待办 ' + entry.todos.done + '/' + entry.todos.total)
      }
      const tipOut = lines.join('\n')
      if (cache.size > 400) cache.clear()
      cache.set(sig, tipOut)
      return tipOut
    }
    function ctxRatio(entry) { if (entry === null || entry === undefined || entry.ctx === null || entry.ctx === undefined) return null
      const window = entry.ctx.window
      if (!(window > 0)) return null
      if (!(entry.ctx.pressure > 0)) return null
      return Math.max(0, Math.min(1, entry.ctx.pressure / window))
    }
    function sameStateMap(a, b) { if (a === b) return true
      if (a === null || a === undefined || b === null || b === undefined) return false
      if (a.size !== b.size) return false
      const scalars = ['total', 'failed', 'endedAtSeq', 'turnOpen', 'lastStepKind', 'plan', 'cwd', 'title']
      for (const [id, av] of a) { const bv = b.get(id)
        if (bv === undefined) return false
        for (const k of scalars) if (av[k] !== bv[k]) return false
        const ac = av.ctx, bc = bv.ctx
        if ((ac === null) !== (bc === null)) return false
        if (ac !== null && (ac.pressure !== bc.pressure || ac.window !== bc.window)) return false
        const at = av.todos, bt = bv.todos
        if ((at === null) !== (bt === null)) return false
        if (at !== null && (at.done !== bt.done || at.total !== bt.total || at.current !== bt.current)) return false
        const ax = av.verify, bx = bv.verify
        if ((ax === null) !== (bx === null)) return false
        if (ax !== null) { for (const k of ['code', 'kind', 'lastEnd', 'toolErrors', 'toolTotal', 'lastToolError']) { if (ax[k] !== bx[k]) return false
          }
        }
        const ag = av.git, bg = bv.git
        if ((ag === null) !== (bg === null)) return false
        if (ag !== null && (ag.branch !== bg.branch || ag.worktree !== bg.worktree)) return false
        const as = av.step, bs = bv.step
        if ((as === null) !== (bs === null)) return false
        if (as !== null && JSON.stringify(as) !== JSON.stringify(bs)) return false
        const atl = av.tools, btl = bv.tools
        if ((atl === null) !== (btl === null)) return false
        if (atl !== null && atl !== undefined && (atl.count !== btl.count || atl.since !== btl.since)) return false
        const atlb = av.tl, btlb = bv.tl
        if ((atlb === null) !== (btlb === null)) return false
        if (atlb !== null && atlb !== undefined && (atlb.pct !== btlb.pct || atlb.blocked !== btlb.blocked)) return false
        const agoal = av.goal, bgoal = bv.goal
        if ((agoal === null) !== (bgoal === null)) return false
        if (agoal !== null && agoal !== undefined && (agoal.objective !== bgoal.objective || agoal.phase !== bgoal.phase)) return false
        const am = av.model, bm = bv.model
        if ((am === null) !== (bm === null)) return false
        if (am !== null && am !== undefined && (am.provider !== bm.provider || am.model !== bm.model)) return false
        const ad = av.decode, bd = bv.decode
        if ((ad === null || ad === undefined) !== (bd === null || bd === undefined)) return false
        if (ad !== null && ad !== undefined && (ad.tokens !== bd.tokens || ad.ms !== bd.ms)) return false
        const adr = av.decodeRate, bdr = bv.decodeRate
        if ((typeof adr === 'number') !== (typeof bdr === 'number')) return false
        if (typeof adr === 'number' && adr !== bdr) return false
        const atf = av.ttft, btf = bv.ttft
        if ((atf === null || atf === undefined) !== (btf === null || btf === undefined)) return false
        if (atf !== null && atf !== undefined && (atf.ms !== btf.ms || atf.steps !== btf.steps)) return false
        const aspd = av.spd, bspd = bv.spd
        if ((typeof aspd === 'number') !== (typeof bspd === 'number')) return false
        if (typeof aspd === 'number' && aspd !== bspd) return false
        const arate = av.spdRate, brate = bv.spdRate
        if ((typeof arate === 'number') !== (typeof brate === 'number')) return false
        if (typeof arate === 'number' && arate !== brate) return false
        const aev = av.events, bev = bv.events
        if ((aev === null) !== (bev === null)) return false
        if (aev !== null && aev !== undefined && bev !== undefined) { if (aev.length !== bev.length) return false
          if (aev.length > 0) { const al = aev[aev.length - 1], bl = bev[bev.length - 1]
            if (al === null || bl === null || bl === undefined) return false
            if (al.t !== bl.t || al.kind !== bl.kind || al.text !== bl.text) return false
          }
        }
        const apd = av.period, bpd = bv.period
        if ((apd === null) !== (bpd === null)) return false
        if (apd !== null && apd !== undefined && bpd !== null && bpd !== undefined
          && (apd.key !== bpd.key || apd.label !== bpd.label)) return false
      }
      return true
    }
     var CANCEL_AVAILABLE = true
     var ARCHIVE_AVAILABLE = true
     var ACTIVE_ARCHIVED = new Set()
     function sameIdSet(a, b) { if (a === b) return true
       if (a === null || a === undefined || b === null || b === undefined) return false
       if (a.size !== b.size) return false
       let same = true
       a.forEach((k) => { if (!b.has(k)) same = false })
       return same
     }
     function skipIdsOf(hiddenIds, archivedIds, trashedNow) { if (archivedIds === undefined || archivedIds === null || archivedIds.size === 0) { if (trashedNow === undefined || trashedNow === null || trashedNow.size === 0) return hiddenIds
       }
       const merged = new Set(hiddenIds)
       if (archivedIds !== undefined && archivedIds !== null) archivedIds.forEach((id) => merged.add(id))
       if (trashedNow !== undefined && trashedNow !== null) trashedNow.forEach((id) => merged.add(id))
       return merged
     }
      const SPEED_EMA_UP = 0.5
      const SPEED_EMA_DOWN = 0.65
      const SPEED_MEM = new Map()
      const SPEED_BOUNDS = [1.5, 8, 25, 70]
      const SPEED_WINDOW_MAX_MS = 120000
      const SPEED_MULT = [2.6, 1.7, 1.0, 0.8, 0.58]
      function speedRateOf(prev, total, now) { const rec = prev === null || prev === undefined ? null : prev
        const lastRate = rec !== null && typeof rec.rate === 'number' && Number.isFinite(rec.rate) ? rec.rate : null
        if (rec === null) return null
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
      // R254：真实解码速度 = 输出 token ÷ decodeMs（来自宿主 sessionStats，累计值）。
      // 不含 cacheRead 输入 token，所以不会被「缓存读几次就跳好几万」带偏。
      function decodeObjOf(raw) { if (raw === null || raw === undefined || typeof raw !== 'object') return null
        const tokens = typeof raw.tokens === 'number' ? raw.tokens : 0
        const ms = typeof raw.ms === 'number' ? raw.ms : 0
        if (!(tokens > 0) || !(ms > 0)) return null
        return { tokens, ms }
      }
      function decodeRateOf(raw) { const d = decodeObjOf(raw)
        if (d === null) return null
        return d.tokens / (d.ms / 1000)
      }
      function runSpeedLevel(rate) { if (rate === null || rate === undefined || !Number.isFinite(rate)) return 2
        if (rate < SPEED_BOUNDS[0]) return 0
        if (rate < SPEED_BOUNDS[1]) return 1
        if (rate < SPEED_BOUNDS[2]) return 2
        if (rate < SPEED_BOUNDS[3]) return 3
        return 4
      }
      // 行底 2px 条：每会话的 tl 只认 { pct: 0..100, blocked }；缺失 / pct<=0 → null（那一行不画条、行高不变、不留空位）。
      function readRowTl(raw) { if (raw === null || raw === undefined || typeof raw !== 'object') return null
        const pct = typeof raw.pct === 'number' && Number.isFinite(raw.pct) ? raw.pct : NaN
        if (!(pct > 0)) return null
        return { pct: pct > 100 ? 100 : pct, blocked: raw.blocked === true }
      }
      function readStatePayload(body, opts) { const noSpeed = opts !== undefined && opts !== null && opts.noSpeed === true
      const map = new Map()
      if (body === null || typeof body !== 'object') return map
      if (body.features !== null && body.features !== undefined && typeof body.features === 'object') { CANCEL_AVAILABLE = body.features.cancel === true
        ARCHIVE_AVAILABLE = body.features.archive === false ? false : true
      }
      if (Array.isArray(body.archived)) { ACTIVE_ARCHIVED = new Set(body.archived.filter((x) => typeof x === 'string'))
      } else if (body.archived === undefined || body.archived === null) { }
      const sessions = body.sessions
      if (sessions !== null && typeof sessions === 'object') { const nowMs = Date.now()
        const seen = new Set()
        for (const id of Object.keys(sessions)) { const raw = sessions[id]
          if (raw === null || typeof raw !== 'object') continue
          seen.add(id)
          const total = typeof raw.total === 'number' && Number.isFinite(raw.total) ? raw.total : 0
          const rate = noSpeed ? null : speedRateOf(SPEED_MEM.get(id), total, nowMs)
          if (!noSpeed) SPEED_MEM.set(id, { total, at: nowMs, rate })
          const decodeObj = decodeObjOf(raw.decode)
          const decodeRate = decodeRateOf(raw.decode)
          // R254：真实解码速度优先（decodeTokens/decodeMs，只含输出 token）；无 decode 数据时回退旧的总量差 EMA。
          const rateFinal = decodeRate !== null ? decodeRate : rate
          const entry = { total, buckets: raw.buckets !== undefined ? raw.buckets : null, last: raw.last !== null && raw.last !== undefined && typeof raw.last === 'object'
              ? { turn: raw.last.turn, step: raw.last.step, buckets: raw.last.buckets !== undefined ? raw.last.buckets : null }
              : null, failed: raw.failed === true, endedAtSeq: typeof raw.endedAtSeq === 'number' ? raw.endedAtSeq : 0, turnOpen: raw.turnOpen === true, lastStepKind: typeof raw.lastStepKind === 'string' ? raw.lastStepKind : '', step: raw.step !== null && typeof raw.step === 'object' ? raw.step : null, decode: raw.decode !== null && raw.decode !== undefined && typeof raw.decode === 'object' && Number.isFinite(raw.decode.tokens) && Number.isFinite(raw.decode.ms) && raw.decode.tokens > 0 && raw.decode.ms > 0 ? { tokens: raw.decode.tokens, ms: raw.decode.ms } : null, tools: raw.tools !== null && typeof raw.tools === 'object' && raw.tools.count > 0 ? raw.tools : null, verify: raw.verify !== null && typeof raw.verify === 'object' ? raw.verify : null, events: Array.isArray(raw.events) && raw.events.length > 0 ? raw.events : null, git: raw.git !== null && typeof raw.git === 'object' ? raw.git : null, cwd: typeof raw.cwd === 'string' ? raw.cwd : '', title: typeof raw.title === 'string' && raw.title.trim() !== '' ? raw.title.trim() : '', period: raw.period !== null && raw.period !== undefined && typeof raw.period === 'object'
              && typeof raw.period.key === 'string'
              ? { key: raw.period.key, label: typeof raw.period.label === 'string' ? raw.period.label : '', evidence: typeof raw.period.evidence === 'string' ? raw.period.evidence : '', }
              : null, plan: raw.plan === true, goal: raw.goal !== null && typeof raw.goal === 'object' ? raw.goal : null, todos: raw.todos !== null && typeof raw.todos === 'object' ? raw.todos : null, model: raw.model !== null && typeof raw.model === 'object' ? raw.model : null, ctx: raw.ctx !== null && typeof raw.ctx === 'object' && raw.ctx.window > 0 ? raw.ctx : null, decode: decodeObj, decodeRate, ttft: raw.ttft !== null && raw.ttft !== undefined && typeof raw.ttft === 'object' && typeof raw.ttft.ms === 'number' && typeof raw.ttft.steps === 'number' && raw.ttft.ms > 0 && raw.ttft.steps > 0 ? { ms: raw.ttft.ms, steps: raw.ttft.steps } : null, spd: runSpeedLevel(rateFinal), spdRate: rateFinal === null ? 0 : Math.round(rateFinal), tl: readRowTl(raw.tl), }
          if (total > 0 || entry.failed || entry.plan || entry.ctx !== null || entry.todos !== null || entry.events !== null || entry.title !== '' || entry.tl !== null) map.set(id, entry)
        }
        if (SPEED_MEM.size > seen.size) { for (const id of SPEED_MEM.keys()) if (!seen.has(id)) SPEED_MEM.delete(id)
        }
        return map
      }
      const totals = body.totals
      if (totals !== null && typeof totals === 'object') { for (const id of Object.keys(totals)) { const total = totals[id]
          if (typeof total === 'number' && Number.isFinite(total) && total > 0) { map.set(id, { total, buckets: null, failed: false, ending: '', plan: false, goal: null, todos: null, model: null, ctx: null })
          }
        }
      }
      return map
    }
    // ── 达成 / 中断动画未读记忆（跨重启、刷新、关窗重开保留；点看过后持久清除）────────
    // 官方 SessionStatusService 的阅读记录只存于 Host 内存，DSH 重启后 completionUnread /
    // completionFailed 归零，phaseOf 掉回 idle，动画全部卸载。这里只把「亲眼看到官方当前
    // completionUnread === true」的会话写入持久表；重启后按 k 恢复对应动画。
    // k 白名单：done（达成）/ fail（失败）/ abort（被中止或被打断，v 存具体 lastEnd）。
    const ANIM_UNREAD_KEY = 'dsh-pitwall:anim-unread'
    const ANIM_UNREAD_MAX = 200
    const ANIM_UNREAD_TTL_MS = 7 * 24 * 3600 * 1000
    const EMPTY_ANIM_DONE_SET = new Set()
    const ANIM_KEEP_LIVE = '__animKeepLive'
    function animKindOk(k) { return k === 'done' || k === 'fail' || k === 'abort' }
    function animStatusOf(statusMap, id) { if (statusMap === null || statusMap === undefined) return undefined
      if (typeof statusMap.get === 'function') return statusMap.get(id)
      return statusMap[id]
    }
    function animEntryOf(raw, now) { if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
      if (!animKindOk(raw.k)) return null
      const at = raw.at
      if (typeof at !== 'number' || !isFinite(at)) return null
      if (typeof now === 'number' && isFinite(now) && now - at > ANIM_UNREAD_TTL_MS) return null
      const turn = typeof raw.turn === 'number' && isFinite(raw.turn) && raw.turn > 0 ? raw.turn : 0
      const out = { k: raw.k, at: at, turn: turn }
      if (raw.k === 'abort' && (raw.v === 'aborted' || raw.v === 'interrupted')) out.v = raw.v
      return out
    }
    function trimAnimUnreadMap(map, now) { const src = map !== null && typeof map === 'object' && !Array.isArray(map) ? map : {}
      const items = []
      for (const id of Object.keys(src)) { if (typeof id !== 'string' || id === '') continue
        const e = animEntryOf(src[id], now)
        if (e !== null) items.push([id, e])
      }
      items.sort((a, b) => (b[1].at - a[1].at) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      const out = {}
      const n = items.length < ANIM_UNREAD_MAX ? items.length : ANIM_UNREAD_MAX
      for (let i = 0; i < n; i += 1) out[items[i][0]] = items[i][1]
      return out
    }
    function readAnimUnread() { try { const raw = window.localStorage.getItem(ANIM_UNREAD_KEY)
        if (typeof raw !== 'string' || raw === '') return {}
        const obj = JSON.parse(raw)
        if (obj === null || typeof obj !== 'object' || Array.isArray(obj) || obj.map === null || typeof obj.map !== 'object' || Array.isArray(obj.map)) return {}
        return trimAnimUnreadMap(obj.map, Date.now())
      } catch (_) { return {}
      }
    }
    function writeAnimUnread(map) { const out = trimAnimUnreadMap(map, Date.now())
      try { const keys = Object.keys(out)
        if (keys.length === 0) { if (window.localStorage.getItem(ANIM_UNREAD_KEY) !== null) window.localStorage.removeItem(ANIM_UNREAD_KEY)
          return out
        }
        const raw = JSON.stringify({ v: 1, map: out })
        if (window.localStorage.getItem(ANIM_UNREAD_KEY) !== raw) window.localStorage.setItem(ANIM_UNREAD_KEY, raw)
      } catch (_) {}
      return out
    }
    // 一次性迁移 R269 旧持久待读表（7 天有效期内、同 id 不覆盖新表已有项），返回可直接入 state 的 map。
    // 旧 PENDING_DONE_KEY 键保留不删，但 Board 不再用旧 pendingDone 驱动恢复显示（第 14 参恒传空集合）。
    function readInitialAnimUnread() { const cur = readAnimUnread()
      try { const legacy = readPendingDone()
        const now = Date.now()
        const merged = Object.assign({}, cur)
        let added = false
        for (const id of Object.keys(legacy)) { const ts = legacy[id]
          if (typeof ts !== 'number' || !isFinite(ts) || now - ts > ANIM_UNREAD_TTL_MS) continue
          if (Object.prototype.hasOwnProperty.call(merged, id)) continue
          merged[id] = { k: 'done', at: ts, turn: 0 }
          added = true
        }
        return added ? writeAnimUnread(merged) : cur
      } catch (_) { return cur }
    }
    function animSameEntry(a, b) { if (a === b) return true
      return a !== null && b !== null && a !== undefined && b !== undefined
        && a.k === b.k && a.at === b.at && a.turn === b.turn && (a.v || '') === (b.v || '')
    }
    function sameReadingItems(a, b) { if (a === b) return true
      if (a === null || b === null || a === undefined || b === undefined || typeof a !== 'object' || typeof b !== 'object') return false
      const ka = Object.keys(a), kb = Object.keys(b)
      if (ka.length !== kb.length) return false
      for (let i = 0; i < ka.length; i += 1) { const k = ka[i]
        if (!Object.prototype.hasOwnProperty.call(b, k)) return false
        const x = a[k], y = b[k]
        if (x === y) continue
        if (x === null || y === null || x === undefined || y === undefined) return false
        if (x.completedTurn !== y.completedTurn || x.readTurn !== y.readTurn || x.manualUnread !== y.manualUnread || x.failed !== y.failed) return false
      }
      return true
    }
    // 按当前可知的官方信息判定未读类型：失败（completionFailed / reading 记录 rr.failed / state.failed）> 被中止·被打断（verify.lastEnd）> 达成。
    // 官方 record.failed 只在 reason.kind==='error' 时为 true；用户点停止/取消（aborted）时官方 record.failed 也是 false，
    // 所以 rr.failed===true 只加进 fail 判定，绝不用 rr.failed===false 去否定 verify.lastEnd 的中止判定。
    // verify 由宿主异步扫描，写入时可能还是 null；computeAnimUnreadNext 只允许 done→abort/fail 升级、绝不降级。
    function animKindFor(st, sm, rr) { if ((st !== undefined && st !== null && st.completionFailed === true) || (rr !== undefined && rr !== null && rr.failed === true) || (sm !== undefined && sm !== null && sm.failed === true)) return { k: 'fail' }
      const lastEnd = sm !== undefined && sm !== null && sm.verify !== null && sm.verify !== undefined ? sm.verify.lastEnd : undefined
      if (lastEnd === 'aborted' || lastEnd === 'interrupted') return { k: 'abort', v: lastEnd === 'interrupted' ? 'interrupted' : 'aborted' }
      return { k: 'done' }
    }
    // 纯函数：返回新的 map（或内容未变时原引用 prevMap），绝不修改入参 prevMap / ctx.dismissed。
    // 清理/抑制通道：① 信号 A 官方 reading readTurn 确认已读（completedTurn>0、!manualUnread、readTurn>=completedTurn 且满足 entry.turn）；
    //          ② 信号 B 主视图主动切换（currentChanged=true 且切到该 id 且可见，冷启动首帧 currentChanged=false 不触发）；
    //          ③ 主视图 openRow / markSessions(false) 直接清除（由调用方从表里删条目并写 dismissedTurn）；
    //          ④ prevLive 同一次连续阅读就绪连接内亲眼见 completionUnread true→false（断流重连清空 prevLive 故不误删）；
    //          ⑤ TTL 过期；⑥ 会话真从 byId 删除消失。
    //          dismissedTurn 锁单独用于抑制：已读确认延迟导致 completionUnread 仍 true 时，轮次未推进（ct<=dismissed）不重写同轮。
    function computeAnimUnreadNext(prevMap, ctx) { const prev = prevMap !== null && typeof prevMap === 'object' && !Array.isArray(prevMap) ? prevMap : {}
      const c = ctx !== null && typeof ctx === 'object' ? ctx : {}
      if (c.readingReady !== true || c.sessionsReady !== true) return prev
      const now = typeof c.now === 'number' && isFinite(c.now) ? c.now : Date.now()
      const byId = c.byId !== null && typeof c.byId === 'object' ? c.byId : {}
      const ids = Array.isArray(c.ids) ? c.ids : []
      const statusMap = c.statusMap
      const stateMap = c.stateMap
      const readingItems = c.readingItems
      const hasReading = readingItems !== null && readingItems !== undefined
      const dismissed = c.dismissed !== null && typeof c.dismissed === 'object' ? c.dismissed : null
      const prevLive = c.prevLive !== null && typeof c.prevLive === 'object' ? c.prevLive : null
      // prevLiveSkipped（第二返回值 _keepPrevLive）：本帧因「刚断流重连」跳过了 prevLive 清除的 id，Board 据此把这些 id 继续留在 prevAnimLiveRef 里。
      const prevLiveSkipped = {}
      const out = {}
      for (const id of Object.keys(prev)) { const entry = animEntryOf(prev[id], now)
        if (entry === null) continue
        let drop = false
        if (hasReading) { const rr = animStatusOf(readingItems, id)
          if (rr !== undefined && rr !== null && typeof rr.completedTurn === 'number' && rr.completedTurn > 0
            && rr.manualUnread !== true && typeof rr.readTurn === 'number' && rr.readTurn >= rr.completedTurn
            && (entry.turn === 0 || rr.readTurn >= entry.turn)) drop = true
        }
        if (!drop && c.currentChanged === true && c.currentId === id && c.isVisible !== false) drop = true
        if (!drop && !byId[id]) drop = true
        // prevLive：只有「未经历断流（c.broken 为空或没有该 id）」且该 id 上一次就绪连接里 completionUnread===true、
        // 本次却不再 true（也非 busy）才清除。断流重连后上一连接的最后观测不可信（statusMap 可能早塌陷、也可能残留），一律不作清除依据。
        if (!drop && prevLive !== null && prevLive[id] === true && !(c.broken !== null && typeof c.broken === 'object' && c.broken[id] === true)) { const st = animStatusOf(statusMap, id)
          const busy = st !== undefined && st !== null && (st.running === true || (st.pendingInteraction !== undefined && st.pendingInteraction !== null))
          if (!busy && (st === undefined || st === null || st.completionUnread !== true)) drop = true
        }
        if (!drop && (c.broken !== null && typeof c.broken === 'object') && c.broken[id] === true) prevLiveSkipped[id] = true
        if (!drop) out[id] = prev[id]
      }
      // 写入唯一来源：官方当前 completionUnread === true（不因历史 lastEnd、state.failed、updatedAt 补记）。
      for (let i = 0; i < ids.length; i += 1) { const id = ids[i]
        if (typeof id !== 'string' || id === '') continue
        const sum = byId[id]
        if (sum === undefined || sum === null || sum.origin === 'subagent') continue
        const st = animStatusOf(statusMap, id)
        if (st === undefined || st === null || st.completionUnread !== true) continue
        const rr = hasReading ? animStatusOf(readingItems, id) : undefined
        const ct = rr !== undefined && rr !== null && typeof rr.completedTurn === 'number' && isFinite(rr.completedTurn) && rr.completedTurn > 0 ? rr.completedTurn : 0
        // dismissedTurn 锁：刚清除（openRow / markSessions(false) / 信号 A/B）后轮次未推进前不重记，防 ack 延迟复活。
        if (dismissed !== null && typeof dismissed[id] === 'number' && (ct === 0 || ct <= dismissed[id])) continue
        const old = animEntryOf(prev[id], now)
        const sm = stateMap !== null && stateMap !== undefined ? animStatusOf(stateMap, id) : undefined
        const kc = animKindFor(st, sm, rr)
        const k = kc.k
        if (old !== null && old.turn === ct) {
          // 同轮：内容一致保持原引用；只允许 done→abort/fail 升级（verify 晚到 / completionFailed 晚到），且保留 at 与 turn；
          // 已记 abort/fail 的同轮只补 v（abort 枚举纠正），绝不降级回 done，也不在 abort↔fail 间来回抖。
          if (old.k === k) { out[id] = (k === 'abort' && old.v !== kc.v) ? { k: 'abort', at: old.at, turn: old.turn, v: kc.v } : prev[id]; continue }
          if (old.k === 'done' && (k === 'abort' || k === 'fail')) { const up = { k: k, at: old.at, turn: old.turn }
            if (k === 'abort') up.v = kc.v
            out[id] = up; continue
          }
          out[id] = prev[id]; continue
        }
        const entry = { k: k, at: now, turn: ct }
        if (k === 'abort') entry.v = kc.v
        out[id] = entry
      }
      const trimmed = trimAnimUnreadMap(out, now)
      const pk = Object.keys(prev), tk = Object.keys(trimmed)
      if (pk.length === tk.length) { let same = true
        for (let i = 0; i < tk.length; i += 1) { const id = tk[i]
          if (!Object.prototype.hasOwnProperty.call(prev, id) || !animSameEntry(prev[id], trimmed[id])) { same = false; break }
        }
        if (same) return prev
      }
      if (Object.keys(prevLiveSkipped).length > 0) { try { Object.defineProperty(trimmed, ANIM_KEEP_LIVE, { value: prevLiveSkipped, enumerable: false, configurable: true }) } catch (_) {} }
      return trimmed
    }
    const PHASE_ORDER = { wait: 0, fail: 1, run: 2, done: 3, idle: 4 }
    function phaseRank(r) { if (r === null || r === undefined) return 4
      const p = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
      if (p === 'wait') return 0
      if (p === 'fail') return 1
      if (p === 'done' && r.unread === true) return 1.5
      if (p === 'run') return 2
      if (p === 'done') return 3
      return 4
    }
    function findCurrentId(services, ids, fallback, byId) { if (fallback !== undefined && fallback !== null) return fallback
      if (services === undefined || services === null) return undefined
      let sessions
      try { sessions = services.get('sessions')
      } catch (_) { return undefined
      }
      if (sessions === undefined || sessions === null || typeof sessions.retainInfo !== 'function') return undefined
      let best
      let bestAt = -1
      for (let i = 0; i < ids.length; i += 1) { try { const source = sessions.retainInfo(ids[i])
          const info = source !== undefined && source !== null && typeof source.getSnapshot === 'function'
            ? source.getSnapshot()
            : source
          const by = info !== undefined && info !== null ? info.retainedBy : undefined
          if (by === undefined || by === null || !(by.mainView > 0)) continue
          const row = byId !== undefined && byId !== null ? byId[ids[i]] : undefined
          const at = row !== undefined && row !== null && typeof row.updatedAt === 'number' ? row.updatedAt : 0
          if (at > bestAt) { bestAt = at
            best = ids[i]
          }
        } catch (_) {}
      }
      return best
    }
    function buildRows(list, statusMap, showAll, currentId, t, stateMap, filter, demoFail, search, hidden, prevOrder, periodTagIds, workspaceScope, pendingDone, animMap) { const dayStart = (() => { const d = new Date()
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      const monthStart = (() => { const d = new Date()
        d.setDate(1)
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      const weekStart = (() => { const d = new Date()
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
    let query = typeof search === 'string' ? search.trim().toLowerCase() : ''
    let onlyState = ''
    if (query === '@pin') { onlyState = 'pin'; query = '' }
    else if (query.indexOf('@pin ') === 0) { onlyState = 'pin'; query = query.slice(5).trim() }
    else if (query === '@done') { onlyState = 'done'; query = '' }
    else if (query.indexOf('@done ') === 0) { onlyState = 'done'; query = query.slice(6).trim() }
      const queryTerms = query === '' ? [] : query.split(/\s+/).filter(Boolean)
      let rows = []
      const pinnedNow = new Set(readPinned())
      const tally = { run: 0, wait: 0, fail: 0 }
      let demoAssigned = false
      const childrenOf = new Map()
      // DSH 的 byId 除了 Host list 成员（ids）还含 subagentCatalog / retained fallback 行，它们不进 ids。
      // 只遍历 ids 会漏掉「不在会话列表里、但仍在跑/在等」的子会话 → 父行被误判成空闲。这里按 byId 全量收集
      // （仅 origin==='subagent' 且 parentId 非空，保持原口径），只在 buildRows 内做一次 O(n)。
      for (const cs of Object.values(byId)) {
        if (cs === undefined || cs === null || cs.origin !== 'subagent') continue
        const pid = typeof cs.parentId === 'string' ? cs.parentId : ''
        if (pid === '') continue
        if (!childrenOf.has(pid)) childrenOf.set(pid, [])
        childrenOf.get(pid).push(cs)
      }
      // R277：子会话 running 时不得因旧 completionFailed（上一轮失败未读的历史标记）/state.failed 记成「败」；
      // R278：kidFailedOf 不再参与父行相位汇总，只用于父行 subCounts 的「x 败」计数。
      const kidFailedOf = (kidId) => { const kst = statusOf(statusMap, kidId)
        if (kst !== undefined && kst !== null && kst.running === true) return false
        const st = stateMap !== null && stateMap !== undefined ? stateMap.get(kidId) : undefined
        if (st !== undefined && st !== null && st.failed === true) return true
        return kst !== undefined && kst !== null && kst.completionFailed === true
      }
      // 子会话「在跑」口径与 DSH 自身对齐：statuses.get(id)?.running ?? summaries[id]?.running。
      // statusMap 里 catalog / retained fallback 行可能没有 running 字段（甚至没有该项），此时回退 byId 行；
      // statusMap 明确给出 false 时以它为准（与 ?? 一致，false 不回退）。
      const kidRunningOf = (kidId) => { const kst = statusOf(statusMap, kidId)
        if (kst !== undefined && kst !== null && kst.running !== undefined && kst.running !== null) return kst.running === true
        const ksum = byId[kidId]
        return ksum !== undefined && ksum !== null && ksum.running === true
      }
      // R278：父行的「失败」只按父会话自身判断（ownPhase 来自 phaseOf：自身 state.failed / status.completionFailed）。
      // 子会话只贡献 wait 与 run，子失败不再上浮成父行 fail——官方默认列表只列主会话、点开父会话只清父自己的
      // completionFailed，子会话的 completionFailed 永远读不掉，上浮会让父行一直挂「失败」。
      // 子失败仍体现在子会话自己的行（展开可见）与父行 subCounts「x 败」里。
      const effectivePhaseOf = (pid, ownPhase) => { const kids = childrenOf.get(pid)
        let kw = false
        let kr = false
        if (kids !== undefined && kids !== null) { for (let ki = 0; ki < kids.length; ki += 1) { const ks = statusOf(statusMap, kids[ki].id)
            const kidWait = ks !== undefined && ks !== null
              && ks.pendingInteraction !== undefined && ks.pendingInteraction !== null
            if (kidWait) { kw = true; continue }
            if (kidRunningOf(kids[ki].id)) kr = true
          }
        }
        if (ownPhase === 'wait' || kw) return 'wait'
        if (ownPhase === 'run' || kr) return 'run'
        return ownPhase
      }
      for (let i = 0; i < ids.length; i += 1) { const id = ids[i]
        const summary = byId[id]
        if (summary === undefined || summary === null) continue
        if (summary.origin === 'subagent') continue
        const status = statusOf(statusMap, id)
        const state = stateMap !== null && stateMap !== undefined ? stateMap.get(id) : undefined
        const basePhase = phaseOf(summary, status, state)
        const isCurrent = id === currentId
        // R269：重启后 DSH 把历史按已读处理（unread=false / phase=idle），但 pitwall 持久表里还没读过的
        // 达成行要继续当「待读达成」：这里把它恢复成 done + unread（进已达成组、排序、窄版 A 层、提醒层
        // 全都按原口径走）。主视图当前打开的会话不算待读（isCurrent 交给清理逻辑移除）。
        const restoredDone = basePhase === 'idle' && !isCurrent
          && pendingDone !== undefined && pendingDone !== null && typeof pendingDone.has === 'function'
          && pendingDone.has(id)
        // 第 15 参 animMap：本地持久「动画未读记忆」恢复（不看 isCurrent，冷启动自动恢复主视图照常显示）；
        // run / wait 在跑与等待优先不覆盖；官方实时 completionUnread===true 走原生 phaseOf；记忆本体保留不删。
        let animRestoredKind = ''
        let animRestoredV
        if (animMap !== undefined && animMap !== null) { const rawAnim = typeof animMap.get === 'function' ? animMap.get(id) : animMap[id]
          if (rawAnim !== undefined && rawAnim !== null && typeof rawAnim === 'object' && animKindOk(rawAnim.k)
            && typeof rawAnim.at === 'number' && isFinite(rawAnim.at) && now - rawAnim.at <= ANIM_UNREAD_TTL_MS
            && basePhase !== 'run' && basePhase !== 'wait' && !(status !== undefined && status !== null && status.completionUnread === true)) {
            animRestoredKind = rawAnim.k
            if (rawAnim.k === 'abort') animRestoredV = rawAnim.v === 'interrupted' ? 'interrupted' : 'aborted'
          }
        }
        if (summary.blank === true && basePhase === 'idle' && !isCurrent && animRestoredKind === '') continue
        if (!showAll && cwd !== undefined && cwd !== null && !inWorkspaceScope(summary, id, workspaceScope, cwd)) { const ep = effectivePhaseOf(id, basePhase)
          const hot = ep === 'wait' || ep === 'fail' || ep === 'run'
          const tagged = periodTagIds !== undefined && periodTagIds !== null && typeof periodTagIds.has === 'function' && periodTagIds.has(id)
          if (!hot && !tagged && pinnedNow.has(id) !== true) continue
        }
        { const isHiddenVote = hidden !== undefined && hidden !== null
            && typeof hidden.has === 'function' && hidden.has(id)
          if (isHiddenVote === false) {
            // R280：tally 必须留在搜索过滤（下方 queryTerms 的 continue）之前——events-ui.mjs 守「搜索后底栏不许说空闲」，
            // 所以不把计票搬到后面 phase 解析处；这里按同一口径提前解析「非 demo」的自身相位（demo 覆盖仍不计票，维持原行为），
            // 让 animMap 恢复出来的 fail 行计入底栏「败」（与渲染/分组同源）。
            const tallyPhase = restoredDone ? 'done' : (animRestoredKind === 'fail' ? 'fail' : (animRestoredKind !== '' ? (basePhase === 'fail' ? 'fail' : 'done') : basePhase))
            const eff = effectivePhaseOf(id, tallyPhase)
            if (eff === 'wait') tally.wait += 1
            else if (eff === 'fail') tally.fail += 1
            else if (eff === 'run') tally.run += 1
          }
        }
        if (queryTerms.length > 0) { const title = titleOf(summary, t, state).toLowerCase()
          const path = typeof summary.cwd === 'string' ? summary.cwd.toLowerCase() : ''
          const sid = typeof id === 'string' ? id.toLowerCase() : ''
          const git = state !== null && state !== undefined && state.git !== null && state.git !== undefined ? state.git : null
          const branch = git !== null && typeof git.branch === 'string' ? git.branch.toLowerCase() : ''
          const wt = git !== null && typeof git.worktree === 'string' ? git.worktree.toLowerCase() : ''
          let allHit = true
          for (let qi = 0; qi < queryTerms.length; qi += 1) { const query = queryTerms[qi]
          if (title.indexOf(query) < 0 && path.indexOf(query) < 0
            && sid.indexOf(query) < 0 && branch.indexOf(query) < 0 && wt.indexOf(query) < 0) { allHit = false
              break
            }
          }
          if (!allHit) continue
        }
        if (hidden !== undefined && hidden !== null && typeof hidden.has === 'function' && hidden.has(id)) continue
        const demoMode = demoFail === true ? 'fail' : demoFail
        const demoPhase = demoMode === 'fail' || demoMode === 'wait' || demoMode === 'done' ? demoMode : ''
        const demoVisible = demoPhase === ''
          ? false
          : (filter === undefined || filter === null || filter === 'all' || filter === demoPhase)
        const demo = demoPhase !== ''
          && demoVisible
          && !demoAssigned
          && !isCurrent
          && basePhase !== demoPhase
        if (demo) demoAssigned = true
        // 能判 fail 就不显示成 done：恢复项为 done/abort 时若 basePhase 已是 fail（state.failed / completionFailed 残余 fail 态）保留 fail，
        // 只有 basePhase 为 idle（非 fail 非 run/wait）时才按 entry.k 恢复。
        let phase = demo ? demoPhase : (restoredDone ? 'done' : (animRestoredKind === 'fail' ? 'fail' : (animRestoredKind !== '' ? (basePhase === 'fail' ? 'fail' : 'done') : basePhase)))
        let passFilter
        if (filter === undefined || filter === null || filter === 'all') passFilter = true
        else if (filter === 'today') passFilter = phase === 'done' && (typeof summary.updatedAt === 'number' ? summary.updatedAt : 0) >= dayStart
        else if (filter === 'week') passFilter = phase === 'done' && (typeof summary.updatedAt === 'number' ? summary.updatedAt : 0) >= weekStart
        else if (filter === 'month') passFilter = phase === 'done' && (typeof summary.updatedAt === 'number' ? summary.updatedAt : 0) >= monthStart
        else { passFilter = effectivePhaseOf(id, phase) === filter
        }
        if (passFilter) { rows.push({ id, phase, groupPhase: effectivePhaseOf(id, phase), isCurrent, demo: demo ? true : undefined, status, state, at: typeof summary.updatedAt === 'number' ? summary.updatedAt : 0, unread: phase === 'done' ? true : undefined, waitMs: demo
              ? (phase === 'done' ? 5000 : 2 * 3600000)
              : Math.max(0, now - (typeof summary.updatedAt === 'number' ? summary.updatedAt : now)), title: titleOf(summary, t, state), time: timeLabel(summary.updatedAt, now, t), cwd: typeof summary.cwd === 'string' ? summary.cwd : '', isToday: (function () { const d = new Date()
              d.setHours(0, 0, 0, 0)
              return (typeof summary.updatedAt === "number" ? summary.updatedAt : 0) >= d.getTime()
            })(), children: (function () { const kids = childrenOf.get(id)
            if (kids === undefined || kids.length === 0) return null
            const out = []
            for (let ki = 0; ki < kids.length; ki += 1) { const k = kids[ki]
              if (k === null || k === undefined) continue
              const kid = k.id
              const ks = statusOf(statusMap, kid)
              const kstate = stateMap !== null && stateMap !== undefined ? stateMap.get(kid) : undefined
              let klast = ''
              if (kstate !== null && kstate !== undefined && Array.isArray(kstate.events) && kstate.events.length > 0) { for (let ke = kstate.events.length - 1; ke >= 0; ke -= 1) { const e = kstate.events[ke]
                  if (e !== null && e !== undefined && typeof e.text === 'string' && e.text !== '') { klast = e.text; break }
                }
              }
              out.push({ id: kid, title: typeof k.title === 'string' ? k.title : '', phase: phaseOf(k, ks, kstate), last: klast, })
            }
            return out.length > 0 ? out : null
          })(), subCounts: (function () { const kids = childrenOf.get(id)
              if (kids === undefined || kids.length === 0) return null
              let running = 0
              let waiting = 0
              let done = 0
              let failed = 0
              let unknown = 0
              let groupWaitMs = 0
              for (let k = 0; k < kids.length; k += 1) { const ks = statusOf(statusMap, kids[k].id)
                const pending = ks !== undefined && ks !== null && ks.pendingInteraction !== undefined && ks.pendingInteraction !== null
                if (pending) waiting += 1
                else if (kidRunningOf(kids[k].id)) running += 1
                else if (kidFailedOf(kids[k].id)) failed += 1
                else if (ks !== undefined && ks !== null) done += 1
                else unknown += 1
                if (pending) { const kAt = typeof kids[k].updatedAt === 'number' ? kids[k].updatedAt : 0
                  if (kAt > 0) { const kWait = Math.max(0, now - kAt)
                    if (kWait > groupWaitMs) groupWaitMs = kWait
                  }
                }
              }
              return { total: kids.length, running, waiting, done, failed, unknown, groupWaitMs }
            })(), events: state !== null && state !== undefined && Array.isArray(state.events) && state.events.length > 0
              ? state.events : null, })
          if (animRestoredKind !== '' && !demo) { const pushedRow = rows[rows.length - 1]
            pushedRow.restoredKind = animRestoredKind
            if (animRestoredV !== undefined) pushedRow.restoredV = animRestoredV
          }
        }
      }
      const rankOf = new Map()
      if (Array.isArray(prevOrder)) { for (let i = 0; i < prevOrder.length; i += 1) rankOf.set(prevOrder[i], i)
      }
      rows.sort((a, b) => { const pa = phaseRank(a)
        const pb = phaseRank(b)
        if (pa !== pb) return pa - pb
        if (pa === PHASE_ORDER.done || pa === PHASE_ORDER.idle) return b.at - a.at
        const freshFirst = pa > PHASE_ORDER.fail
        const ra = rankOf.has(a.id) ? rankOf.get(a.id) : (freshFirst ? -1 : Number.MAX_SAFE_INTEGER)
        const rb = rankOf.has(b.id) ? rankOf.get(b.id) : (freshFirst ? -1 : Number.MAX_SAFE_INTEGER)
        if (ra !== rb) return ra < rb ? -1 : 1
        if (pa === 0 || pa === 1) return a.at - b.at
        return b.at - a.at
      })
      rows.tally = tally
    if (onlyState === 'pin') { rows = rows.filter((r) => pinnedNow.has(r.id))
    } else if (onlyState === 'done') { rows = rows.filter((r) => r.phase === 'done')
    }
    return rows
    }
    function groupRows(rows) { const out = []
      let last = null
      const gpOf = (r) => (r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase)
      for (let i = 0; i < rows.length; i += 1) { const row = rows[i]
        const gp = gpOf(row)
        if (gp !== last) { let count = 0
          for (let k = i; k < rows.length && gpOf(rows[k]) === gp; k += 1) count += 1
          out.push({ kind: 'group', phase: gp, count })
          last = gp
        }
        out.push({ kind: 'row', row })
      }
      return out
    }
    function periodRowsWithin(rows, budget) { const n = Math.max(0, Math.floor(Number(budget) || 0))
      if (n <= 0 || rows.length === 0) return []
      if (rows.length <= n) return rows.slice()
      const buckets = new Map()
      for (let i = 0; i < rows.length; i += 1) { const r = rows[i]
        const key = r.periodTag === null || r.periodTag === undefined ? 'none' : r.periodTag.key
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(r)
      }
      const keys = Array.from(buckets.keys())
      const picked = new Set()
      for (let i = 0; i < keys.length && picked.size < n; i += 1) picked.add(buckets.get(keys[i])[0].id)
      let round = 1
      while (picked.size < n) { let added = false
        for (let i = 0; i < keys.length && picked.size < n; i += 1) { const bucket = buckets.get(keys[i])
          if (bucket.length > round) { picked.add(bucket[round].id); added = true }
        }
        if (!added) break
        round += 1
      }
      return rows.filter((row) => picked.has(row.id))
    }
    function countsOf(rows) { let run = 0
      let wait = 0
      let fail = 0
      let realFail = 0
      for (let i = 0; i < rows.length; i += 1) { const p = rows[i].groupPhase !== undefined && rows[i].groupPhase !== null
          ? rows[i].groupPhase : rows[i].phase
        if (p === 'wait') wait += 1
        else if (p === 'fail') { fail += 1
          if (rows[i].demo !== true) realFail += 1
        } else if (p === 'run') run += 1
      }
      return { run, wait, fail, realFail }
    }
    function tailOf(cwd) { if (typeof cwd !== 'string' || cwd === '') return ''
      return cwd.split(/[\\/]/).filter(Boolean).slice(-2).join('/')
    }
function progressGlyph(done, total, cells) { const n = Math.max(2, Math.min(cells || 5, total))
  const filled = total > 0 ? Math.round((done / total) * n) : 0
  return '▰'.repeat(filled) + '▱'.repeat(n - filled)
}
function hourKind(date) { const d = date || new Date()
  let h = 0
  try { h = d.getHours()
  } catch (_) { return ''
  }
  return h >= 22 || h < 6 ? 'night' : ''
}
function activityOf(state, now) { if (state === null || state === undefined) return { kind: 'none', ms: 0 }
      if (state.tools !== null && state.tools !== undefined && state.tools.count > 0) { const since = state.tools.since || 0
        return { kind: 'tools', ms: since > 0 ? Math.max(0, now - since) : 0, count: state.tools.count, }
      }
      if (state.step === null || state.step === undefined) return { kind: 'none', ms: 0 }
      const step = state.step
      const startedAt = step.startedAt || 0
      if (!(startedAt > 0)) return { kind: 'none', ms: 0 }
      const elapsed = Math.max(0, now - startedAt)
      const gotFirstToken = step.firstTokenAt > 0
      if (!gotFirstToken) {
        // R255 修复：DSH 0.4 的 sessionStats.openStep.firstTokenTime 正常步骤全程是 null
        // （fold 只在失败重试/中断的 assistant/attempt 上写它，正常步骤只有 step/start 与 assistant/message）。
        // 所以「没有首字时间」≠「还没吐字」：不能按耗时判久无响应/卡住了，否则任何跑过 90s/240s 的
        // 正常长思考、长输出步骤都会被误判，打上 data-stall 后六层动画全停 —— 任务在跑却看着像卡死。
        // 没有首字时间就只报「进行中」+ 已用时，转圈照常转。
        return { kind: 'active', ms: elapsed }
      }
      if (state.turnOpen === true) { const fromFirst = Math.max(0, now - step.firstTokenAt)
        return { kind: 'streaming', ms: fromFirst }
      }
      return { kind: 'none', ms: 0 }
    }
    function verdictOf(state) { const v = state === null || state === undefined ? null : state.verify
      if (v === null || v === undefined) return { kind: 'unknown', toolErrors: 0, code: '' }
      const toolErrors = typeof v.toolErrors === 'number' ? v.toolErrors : 0
      const code = typeof v.lastToolError === 'string' ? v.lastToolError : ''
      const end = typeof v.lastEnd === 'string' ? v.lastEnd : ''
      if (end === 'completed') { return { kind: toolErrors > 0 ? 'errored' : 'clean', toolErrors, code }
      }
      if (end === 'aborted') return { kind: 'aborted', toolErrors, code }
      if (end === 'interrupted') return { kind: 'interrupted', toolErrors, code }
      if (end === 'error' || end === 'max-tokens' || end === 'blocked') { return { kind: 'errored', toolErrors, code }
      }
      return { kind: 'unknown', toolErrors, code }
    }
function IconRefresh() { return h('svg', { className: PREFIX + '-ico', width: '1em', height: '1em', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { d: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9' }), h('path', { d: 'M13.5 2.5v3h-3' }))
}
function IconClose() { return h('svg', { className: PREFIX + '-ico', width: '1em', height: '1em', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { d: 'M4 4l8 8M12 4l-8 8' }))
}
function IconWidth(props) { return h('svg', { className: PREFIX + '-ico', width: '1em', height: '1em', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { d: 'M2.5 3.5v9M13.5 3.5v9' }), h('path', { d: props.full ? 'M10 8H5.5M8 5.5L5.5 8 8 10.5' : 'M6 8h4.5M8 5.5L10.5 8 8 10.5' }))
}
function IconDock(props) { const right = props !== null && props !== undefined && props.side === 'right'
  return h('svg', { className: PREFIX + '-ico', width: '1em', height: '1em', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { d: right ? 'M3.4 3v10' : 'M12.6 3v10' }), h('path', { d: right ? 'M12.6 8H6.2M8.6 5.6L6 8l2.6 2.4' : 'M3.4 8H9.8M7.4 5.6L10 8l-2.6 2.4' }))
}
function IconPeriod() { return h('svg', { className: PREFIX + '-ico', width: '12', height: '12', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('rect', { x: 2, y: 3, width: 12, height: 11, rx: 2.2 }), h('path', { d: 'M2 6.6h12M5.2 1.6v3M10.8 1.6v3' }))
}
function IconCaret() { return h('svg', { className: PREFIX + '-ico', width: '1em', height: '1em', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { d: 'M3.5 5.5l4.5 5 4.5-5' }))
}
// R255：窄版底栏在跑指标的小图标（8px，与数值同高）。类名不用 -ico：那条 CSS 在底栏里会把它撑到 10px。
function IconUsers() { return h('svg', { className: PREFIX + '-mico', width: '8', height: '8', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('circle', { cx: 6, cy: 5, r: 2.3 }), h('path', { d: 'M2.2 13c.3-2.2 1.8-3.4 3.8-3.4s3.5 1.2 3.8 3.4' }), h('path', { d: 'M10.8 3.2a2 2 0 0 1 0 3.8M11.6 9.9c1.2.3 2 1.3 2.2 2.8' }))
}
function IconBolt() { return h('svg', { className: PREFIX + '-mico', width: '8', height: '8', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { d: 'M9 1.8 3.6 9h4L7 14.2 12.4 7h-4L9 1.8Z' }))
}
function IconTimer() { return h('svg', { className: PREFIX + '-mico', width: '8', height: '8', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('circle', { cx: 8, cy: 8.8, r: 5.1 }), h('path', { d: 'M8 6v3l1.8 1.2M6 1.8h4' }))
}
function IconStack() { return h('svg', { className: PREFIX + '-mico', width: '8', height: '8', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('ellipse', { cx: 8, cy: 4, rx: 4.6, ry: 1.9 }), h('path', { d: 'M3.4 4v3.6c0 1 2 1.9 4.6 1.9s4.6-.9 4.6-1.9V4' }), h('path', { d: 'M3.4 7.8v3.6c0 1 2 1.9 4.6 1.9s4.6-.9 4.6-1.9V7.8' }))
}
function WhaleMark(props) { const size = props && props.size === "lg" ? 26 : 20
  const hh = Math.round(size * 17 / 26)
  return h('svg', { className: PREFIX + '-whale', width: size, height: hh, viewBox: '0 0 26 17', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }), h('path', { d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }), h('path', { d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }), h('circle', { cx: 19.2, cy: 8.2, r: 1.05, fill: 'currentColor', stroke: 'none' }), )
}
    function WhaleGirlMark() { return h('svg', { className: PREFIX + '-whalegirl', width: 13, height: 10, viewBox: '0 0 24 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('ellipse', { cx: 10.6, cy: 13.4, rx: 7.4, ry: 4.9 }), h('path', { d: 'M17.4 13.4c2.3-.2 4.1-1.1 5.6-2.6v5.2c-1.5-1.5-3.3-2.4-5.6-2.6' }), h('circle', { cx: 7, cy: 11.8, r: 0.8, fill: 'currentColor', stroke: 'none' }))
    }
    // R271：wait（跃起悬停）/ fail（跳起落水）的状态鲸鱼——复用既有鲸鱼 SVG，纯装饰。
    function WhaleStateSprite(props) { const state = props.state === 'fail' ? 'fail' : 'wait'
      return h('span', { className: 'bio-whale-state', 'data-state': state, 'aria-hidden': 'true' },
        h('i', { className: 'b-splash' }), h('i', { className: 'b-wave' }), h('i', { className: 'b-wave b-wave-2' }), h('i', { className: 'b-wave b-wave-3' }),
        h('i', { className: 'b-whale' }, h('svg', { viewBox: '0 0 26 17', width: '26', height: '17', 'aria-hidden': 'true' },
          h('path', { className: 'w-body', d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }),
          h('path', { className: 'w-tail', d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }),
          h('path', { className: 'w-fin', d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }),
          h('circle', { className: 'w-eye', cx: '19.2', cy: '8.2', r: '1.05' }))))
    }
    // R275/R277 状态图标五套风格：鎏金珐琅 ENAMEL（默认）/ 琉璃 GLASS / 果冻软胶 JELLY / 霓虹灯管 NEON / 月晕细线 HALO（复用既有运动层类名以省规则）。
    // 每套依然是五态各不相同的徽章/水滴/软胶/灯管；取色走 currentColor，渐变/遮罩 id 用 row.id 隔离。
    // 静态 SVG 由 _scratch/icons-v3/art.mjs 生成；这里只做 __UID__ 替换，不把任何用户数据拼进 HTML。
    // 尺寸由 CSS 变量控制（A 层 17/18/18/17px，B 层紧凑统一 15px）；GLASS 研究时 20/16，实测到标题只剩 2–2.5px，收到 18/15。
    const ICON_SVG = {
      enamel: {
        run: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-enamel-metal\" x1=\"2.2\" y1=\"0.8\" x2=\"13.8\" y2=\"15.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fff8e4\" stop-opacity=\"1\"/><stop offset=\"0.15\" stop-color=\"#f4dfb2\" stop-opacity=\"1\"/><stop offset=\"0.36\" stop-color=\"#c89a58\" stop-opacity=\"1\"/><stop offset=\"0.54\" stop-color=\"#996b33\" stop-opacity=\"1\"/><stop offset=\"0.69\" stop-color=\"#edd3a0\" stop-opacity=\"1\"/><stop offset=\"0.86\" stop-color=\"#c89955\" stop-opacity=\"1\"/><stop offset=\"1\" stop-color=\"#7c5527\" stop-opacity=\"1\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-fill\" x1=\"2.8\" y1=\"1.5\" x2=\"13.2\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.46\" stop-color=\"currentColor\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.62\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-gloss\" x1=\"3\" y1=\"1.2\" x2=\"8.2\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.46\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.56\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-shade\" x1=\"4.2\" y1=\"3\" x2=\"12.6\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.52\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.34\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-sweep\" x1=\"4.2\" y1=\"4\" x2=\"11.4\" y2=\"4.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"0.45\" stop-color=\"#ffffff\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.35\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-enamel-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.94\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient></defs><g><g class=\"dsh-pitwall-sico-run-spin\"><path d=\"M8 1A7 7 0 1 0 8 15A7 7 0 1 0 8 1Z M8 5.95A2.05 2.05 0 1 1 8 10.05A2.05 2.05 0 1 1 8 5.95Z\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\" fill-rule=\"evenodd\"/><path d=\"M8 2.05A5.95 5.95 0 1 0 8 13.95A5.95 5.95 0 1 0 8 2.05Z M8 5.279999999999999A2.72 2.72 0 1 1 8 10.72A2.72 2.72 0 1 1 8 5.279999999999999Z\" fill=\"url(#pw-sico-__UID__-enamel-fill)\" opacity=\"1\" fill-rule=\"evenodd\"/><path d=\"M8 2.05A5.95 5.95 0 1 0 8 13.95A5.95 5.95 0 1 0 8 2.05Z M8 5.279999999999999A2.72 2.72 0 1 1 8 10.72A2.72 2.72 0 1 1 8 5.279999999999999Z\" fill=\"url(#pw-sico-__UID__-enamel-gloss)\" opacity=\"1\" fill-rule=\"evenodd\"/><path d=\"M8 2.05A5.95 5.95 0 1 0 8 13.95A5.95 5.95 0 1 0 8 2.05Z M8 5.279999999999999A2.72 2.72 0 1 1 8 10.72A2.72 2.72 0 1 1 8 5.279999999999999Z\" fill=\"url(#pw-sico-__UID__-enamel-shade)\" opacity=\"1\" fill-rule=\"evenodd\"/><path d=\"M1.75 5.95A6.55 6.55 0 0 1 8 1.45\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.9\"/><path d=\"M5.1 7.55A2.9 2.9 0 0 1 7.55 5.1\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.7\"/><path d=\"M2.5 11.8A6.4 6.4 0 0 0 5.1 13.95\" fill=\"none\" stroke=\"#000000\" stroke-width=\"0.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.28\"/><g class=\"dsh-pitwall-sico-run-trail\"><path d=\"M3.95 8.35A4.35 4.35 0 0 1 9.3 3.95\" fill=\"none\" stroke=\"url(#pw-sico-__UID__-enamel-sweep)\" stroke-width=\"0.95\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.7\"/><path d=\"M3.35 6.85A4.45 4.45 0 0 1 7.6 3.5\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/><circle cx=\"8.7\" cy=\"3.9\" r=\"0.48\" fill=\"#ffffff\" opacity=\"0.58\"/><circle cx=\"6.85\" cy=\"4.35\" r=\"0.34\" fill=\"#ffffff\" opacity=\"0.46\"/><circle cx=\"5.1\" cy=\"5.2\" r=\"0.26\" fill=\"#ffffff\" opacity=\"0.36\"/></g><path d=\"M4.05 6.25A4.35 4.35 0 0 1 11.45 5.55\" fill=\"none\" stroke=\"url(#pw-sico-__UID__-enamel-sweep)\" stroke-width=\"1.38\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"1\"/><path d=\"M4.25 6.45A4.15 4.15 0 0 1 9.15 4.42\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.44\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.6\"/><circle cx=\"11.5\" cy=\"5.55\" r=\"0.55\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"11.5\" cy=\"5.55\" r=\"1.15\" fill=\"#ffffff\" opacity=\"0.22\"/></g><path d=\"M3.85 3.2A5.9 5.9 0 0 1 12.0 4.4\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.46\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0\" class=\"dsh-pitwall-sico-full-orbit\" stroke-dasharray=\".55 2.6\"/></g></svg>",
        wait: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-enamel-metal\" x1=\"2.2\" y1=\"0.8\" x2=\"13.8\" y2=\"15.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fff8e4\" stop-opacity=\"1\"/><stop offset=\"0.15\" stop-color=\"#f4dfb2\" stop-opacity=\"1\"/><stop offset=\"0.36\" stop-color=\"#c89a58\" stop-opacity=\"1\"/><stop offset=\"0.54\" stop-color=\"#996b33\" stop-opacity=\"1\"/><stop offset=\"0.69\" stop-color=\"#edd3a0\" stop-opacity=\"1\"/><stop offset=\"0.86\" stop-color=\"#c89955\" stop-opacity=\"1\"/><stop offset=\"1\" stop-color=\"#7c5527\" stop-opacity=\"1\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-fill\" x1=\"2.8\" y1=\"1.5\" x2=\"13.2\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.46\" stop-color=\"currentColor\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.62\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-gloss\" x1=\"3\" y1=\"1.2\" x2=\"8.2\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.46\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.56\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-shade\" x1=\"4.2\" y1=\"3\" x2=\"12.6\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.52\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.34\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-sweep\" x1=\"4.2\" y1=\"4\" x2=\"11.4\" y2=\"4.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"0.45\" stop-color=\"#ffffff\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.35\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-enamel-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.94\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient></defs><g><g class=\"dsh-pitwall-sico-wait-l\" data-side=\"l\"><rect x=\"2.45\" y=\"2.15\" width=\"4.5\" height=\"11.7\" rx=\"2.25\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><rect x=\"3.1500000000000004\" y=\"2.85\" width=\"3.1\" height=\"10.3\" rx=\"1.55\" fill=\"url(#pw-sico-__UID__-enamel-fill)\" opacity=\"1\"/><rect x=\"3.1500000000000004\" y=\"2.85\" width=\"3.1\" height=\"10.3\" rx=\"1.55\" fill=\"url(#pw-sico-__UID__-enamel-gloss)\" opacity=\"1\"/><rect x=\"3.1500000000000004\" y=\"2.85\" width=\"3.1\" height=\"10.3\" rx=\"1.55\" fill=\"url(#pw-sico-__UID__-enamel-shade)\" opacity=\"1\"/><ellipse cx=\"3.95\" cy=\"4.95\" rx=\"0.6\" ry=\"1.85\" fill=\"#ffffff\" opacity=\"0.78\" transform=\"rotate(-14 3.95 4.95)\"/><circle cx=\"4.6\" cy=\"6.95\" r=\"0.33\" fill=\"#ffffff\" opacity=\"0.55\"/><path d=\"M3.25 12.3Q4.7 12.7 6.15 12.2\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.45\"/></g><g class=\"dsh-pitwall-sico-wait-r\" data-side=\"r\"><rect x=\"9.05\" y=\"2.15\" width=\"4.5\" height=\"11.7\" rx=\"2.25\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><rect x=\"9.75\" y=\"2.85\" width=\"3.1\" height=\"10.3\" rx=\"1.55\" fill=\"url(#pw-sico-__UID__-enamel-fill)\" opacity=\"1\"/><rect x=\"9.75\" y=\"2.85\" width=\"3.1\" height=\"10.3\" rx=\"1.55\" fill=\"url(#pw-sico-__UID__-enamel-gloss)\" opacity=\"1\"/><rect x=\"9.75\" y=\"2.85\" width=\"3.1\" height=\"10.3\" rx=\"1.55\" fill=\"url(#pw-sico-__UID__-enamel-shade)\" opacity=\"1\"/><ellipse cx=\"10.55\" cy=\"4.95\" rx=\"0.6\" ry=\"1.85\" fill=\"#ffffff\" opacity=\"0.78\" transform=\"rotate(-14 10.55 4.95)\"/><circle cx=\"11.200000000000001\" cy=\"6.95\" r=\"0.33\" fill=\"#ffffff\" opacity=\"0.55\"/><path d=\"M9.850000000000001 12.3Q11.3 12.7 12.75 12.2\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.45\"/></g><path d=\"M7.78 3.2V13.0\" fill=\"none\" stroke=\"#000000\" stroke-width=\"0.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.2\"/></g></svg>",
        fail: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-enamel-metal\" x1=\"2.2\" y1=\"0.8\" x2=\"13.8\" y2=\"15.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fff8e4\" stop-opacity=\"1\"/><stop offset=\"0.15\" stop-color=\"#f4dfb2\" stop-opacity=\"1\"/><stop offset=\"0.36\" stop-color=\"#c89a58\" stop-opacity=\"1\"/><stop offset=\"0.54\" stop-color=\"#996b33\" stop-opacity=\"1\"/><stop offset=\"0.69\" stop-color=\"#edd3a0\" stop-opacity=\"1\"/><stop offset=\"0.86\" stop-color=\"#c89955\" stop-opacity=\"1\"/><stop offset=\"1\" stop-color=\"#7c5527\" stop-opacity=\"1\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-fill\" x1=\"2.8\" y1=\"1.5\" x2=\"13.2\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.46\" stop-color=\"currentColor\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.62\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-gloss\" x1=\"3\" y1=\"1.2\" x2=\"8.2\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.46\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.56\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-shade\" x1=\"4.2\" y1=\"3\" x2=\"12.6\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.52\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.34\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-sweep\" x1=\"4.2\" y1=\"4\" x2=\"11.4\" y2=\"4.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"0.45\" stop-color=\"#ffffff\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.35\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-enamel-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.94\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient></defs><g class=\"dsh-pitwall-sico-fail-body\"><path d=\"M5.05 1.3H10.95L14.7 5.05V10.95L10.95 14.7H5.05L1.3 10.95V5.05Z\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><path d=\"M5.43 2.25H10.57L13.75 5.43V10.57L10.57 13.75H5.43L2.25 10.57V5.43Z\" fill=\"url(#pw-sico-__UID__-enamel-fill)\" opacity=\"1\"/><path d=\"M5.43 2.25H10.57L13.75 5.43V10.57L10.57 13.75H5.43L2.25 10.57V5.43Z\" fill=\"url(#pw-sico-__UID__-enamel-gloss)\" opacity=\"1\"/><path d=\"M5.43 2.25H10.57L13.75 5.43V10.57L10.57 13.75H5.43L2.25 10.57V5.43Z\" fill=\"url(#pw-sico-__UID__-enamel-shade)\" opacity=\"1\"/><path d=\"M2.35 8.8V5.8L5.8 2.35\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.9\"/><path d=\"M6.8 13.5L10.3 13.5\" fill=\"none\" stroke=\"#000000\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.26\"/><path d=\"M5.25 5.55L10.95 11.25M10.95 5.55L5.25 11.25\" fill=\"none\" stroke=\"#241706\" stroke-width=\"2.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.48\" transform=\"translate(0 .34)\"/><path d=\"M5.15 5.15L10.9 10.9M10.9 5.15L5.15 10.9\" fill=\"none\" stroke=\"url(#pw-sico-__UID__-enamel-metal)\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"1\"/><path d=\"M5.5 5.35L7.0 6.85M10.65 5.35L9.55 6.45\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.75\"/></g></svg>",
        done: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-enamel-metal\" x1=\"2.2\" y1=\"0.8\" x2=\"13.8\" y2=\"15.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fff8e4\" stop-opacity=\"1\"/><stop offset=\"0.15\" stop-color=\"#f4dfb2\" stop-opacity=\"1\"/><stop offset=\"0.36\" stop-color=\"#c89a58\" stop-opacity=\"1\"/><stop offset=\"0.54\" stop-color=\"#996b33\" stop-opacity=\"1\"/><stop offset=\"0.69\" stop-color=\"#edd3a0\" stop-opacity=\"1\"/><stop offset=\"0.86\" stop-color=\"#c89955\" stop-opacity=\"1\"/><stop offset=\"1\" stop-color=\"#7c5527\" stop-opacity=\"1\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-fill\" x1=\"2.8\" y1=\"1.5\" x2=\"13.2\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.46\" stop-color=\"currentColor\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.62\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-gloss\" x1=\"3\" y1=\"1.2\" x2=\"8.2\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.46\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.56\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-shade\" x1=\"4.2\" y1=\"3\" x2=\"12.6\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.52\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.34\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-sweep\" x1=\"4.2\" y1=\"4\" x2=\"11.4\" y2=\"4.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"0.45\" stop-color=\"#ffffff\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.35\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-enamel-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.94\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient></defs><g><g class=\"dsh-pitwall-sico-done-burst\"><circle cx=\"8\" cy=\"8\" r=\"6.9\" fill=\"none\" opacity=\"0\" stroke=\"currentColor\" stroke-width=\"0.85\" class=\"dsh-pitwall-sico-burst\"/></g><g class=\"dsh-pitwall-sico-done-in\"><circle cx=\"13.36\" cy=\"8\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"11.790092347159895\" cy=\"11.790092347159895\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"8\" cy=\"13.36\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"4.209907652840105\" cy=\"11.790092347159895\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"2.6399999999999997\" cy=\"8\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"4.209907652840104\" cy=\"4.209907652840105\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"7.999999999999999\" cy=\"2.6399999999999997\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"11.790092347159895\" cy=\"4.209907652840104\" r=\"1.95\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"8\" cy=\"8\" r=\"5.93\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><circle cx=\"8\" cy=\"8\" r=\"4.87\" fill=\"url(#pw-sico-__UID__-enamel-fill)\" opacity=\"1\"/><circle cx=\"8\" cy=\"8\" r=\"4.87\" fill=\"url(#pw-sico-__UID__-enamel-gloss)\" opacity=\"1\"/><circle cx=\"8\" cy=\"8\" r=\"4.87\" fill=\"url(#pw-sico-__UID__-enamel-shade)\" opacity=\"1\"/><circle cx=\"8\" cy=\"8\" r=\"4.87\" fill=\"none\" opacity=\"0.55\" stroke=\"#000000\" stroke-width=\"0.35\" transform=\"translate(0 .25)\"/><path d=\"M2.55 10.5A6.15 6.15 0 0 1 10.5 2.3\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.44\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.85\"/><path d=\"M5.25 8.6L7.35 10.68L11.3 6.3\" fill=\"none\" stroke=\"#241706\" stroke-width=\"2.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.45\" transform=\"translate(0 .34)\"/><path d=\"M5.05 8.28L7.16 10.38L11.15 5.98\" fill=\"none\" stroke=\"url(#pw-sico-__UID__-enamel-metal)\" stroke-width=\"1.95\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"1\"/><path d=\"M5.4 8.15L7.0 9.75\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.75\"/></g></g></svg>",
        idle: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-enamel-metal\" x1=\"2.2\" y1=\"0.8\" x2=\"13.8\" y2=\"15.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fff8e4\" stop-opacity=\"1\"/><stop offset=\"0.15\" stop-color=\"#f4dfb2\" stop-opacity=\"1\"/><stop offset=\"0.36\" stop-color=\"#c89a58\" stop-opacity=\"1\"/><stop offset=\"0.54\" stop-color=\"#996b33\" stop-opacity=\"1\"/><stop offset=\"0.69\" stop-color=\"#edd3a0\" stop-opacity=\"1\"/><stop offset=\"0.86\" stop-color=\"#c89955\" stop-opacity=\"1\"/><stop offset=\"1\" stop-color=\"#7c5527\" stop-opacity=\"1\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-fill\" x1=\"2.8\" y1=\"1.5\" x2=\"13.2\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.46\" stop-color=\"currentColor\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.62\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-gloss\" x1=\"3\" y1=\"1.2\" x2=\"8.2\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.46\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.56\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-shade\" x1=\"4.2\" y1=\"3\" x2=\"12.6\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.52\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.34\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-enamel-sweep\" x1=\"4.2\" y1=\"4\" x2=\"11.4\" y2=\"4.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"0.45\" stop-color=\"#ffffff\" stop-opacity=\"0.95\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.35\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-enamel-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.94\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient></defs><defs><mask id=\"pw-sico-__UID__-enamel-moon\"><rect x=\"-1\" y=\"-1\" width=\"18\" height=\"18\" rx=\"0\" fill=\"#ffffff\" opacity=\"1\"/><circle cx=\"9.3\" cy=\"7.3\" r=\"2.15\" fill=\"#000000\" opacity=\"1\"/></mask></defs><g><rect x=\"1.55\" y=\"4.35\" width=\"12.9\" height=\"7.3\" rx=\"3.65\" fill=\"url(#pw-sico-__UID__-enamel-metal)\" opacity=\"1\"/><rect x=\"2.5\" y=\"5.3\" width=\"11\" height=\"5.4\" rx=\"2.7\" fill=\"url(#pw-sico-__UID__-enamel-fill)\" opacity=\"1\"/><rect x=\"2.5\" y=\"5.3\" width=\"11\" height=\"5.4\" rx=\"2.7\" fill=\"url(#pw-sico-__UID__-enamel-gloss)\" opacity=\"1\"/><rect x=\"2.5\" y=\"5.3\" width=\"11\" height=\"5.4\" rx=\"2.7\" fill=\"url(#pw-sico-__UID__-enamel-shade)\" opacity=\"1\"/><path d=\"M4.1 6.75Q6.0 5.8 8.0 5.75\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.46\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.66\"/><path d=\"M4.2 10.3Q8 11.0 11.8 10.15\" fill=\"none\" stroke=\"#000000\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.24\"/><g mask=\"url(#pw-sico-__UID__-enamel-moon)\"><circle cx=\"7.9\" cy=\"8.28\" r=\"2.72\" fill=\"#241706\" opacity=\"0.38\"/><circle cx=\"7.88\" cy=\"8.02\" r=\"2.68\" fill=\"#fff5e1\" opacity=\"1\"/></g><circle cx=\"11.38\" cy=\"5.85\" r=\"0.48\" fill=\"#ffffff\" opacity=\"0.8\"/><circle cx=\"11.38\" cy=\"5.85\" r=\"0.86\" fill=\"#ffffff\" opacity=\"0.14\"/></g><g class=\"dsh-pitwall-sico-idle-drift\"><path d=\"M12.2 3.3L12.45 4.15L13.3 4.4L12.45 4.65L12.2 5.5L11.95 4.65L11.1 4.4L11.95 4.15Z\" fill=\"#FFF3D6\" opacity=\"0.55\"/></g></svg>",
      },
      glass: {
        run: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-glass-body\" cx=\"6\" cy=\"5.2\" r=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.38\" stop-color=\"currentColor\" stop-opacity=\"0.92\"/><stop offset=\"0.74\" stop-color=\"currentColor\" stop-opacity=\"0.72\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.46\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-rim\" x1=\"2.4\" y1=\"1.2\" x2=\"13.6\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0.14\"/><stop offset=\"0.82\" stop-color=\"currentColor\" stop-opacity=\"0.55\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-light\" x1=\"2.6\" y1=\"1\" x2=\"8.6\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.34\" stop-color=\"#ffffff\" stop-opacity=\"0.16\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-shade\" x1=\"4.2\" y1=\"3.2\" x2=\"12.6\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.55\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.38\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-glass-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.42\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-inner\" x1=\"4\" y1=\"4\" x2=\"12\" y2=\"13\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.02\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.36\"/></linearGradient></defs><g><g class=\"dsh-pitwall-sico-gl-run-spin\"><path d=\"M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"4.05\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.2\"/><path d=\"M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.96\"/><path d=\"M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7\" fill=\"none\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"3.34\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.55\"/><path d=\"M11.2 5.55A4.15 4.15 0 1 0 11.2 10.45\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.66\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.82\" transform=\"translate(-.25 -.52)\"/><path d=\"M10.8 10.9A4.05 4.05 0 0 1 9.8 12.1\" fill=\"none\" stroke=\"#000000\" stroke-width=\"0.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.3\" transform=\"translate(.25 .35)\"/><circle cx=\"11.42\" cy=\"5.3\" r=\"1.28\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"1\"/><circle cx=\"11.42\" cy=\"5.3\" r=\"0.62\" fill=\"#ffffff\" opacity=\"0.92\"/><circle cx=\"11.42\" cy=\"5.3\" r=\"1.8\" fill=\"#ffffff\" opacity=\"0.12\"/><g class=\"dsh-pitwall-sico-gl-run-trail\"><path d=\"M4.35 9.9A4.6 4.6 0 0 1 6.9 3.65\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.62\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.48\"/><circle cx=\"10.25\" cy=\"4.15\" r=\"0.72\" fill=\"#ffffff\" opacity=\"0.46\"/><circle cx=\"8.65\" cy=\"3.78\" r=\"0.52\" fill=\"#ffffff\" opacity=\"0.36\"/><circle cx=\"7\" cy=\"3.98\" r=\"0.36\" fill=\"#ffffff\" opacity=\"0.28\"/><circle cx=\"5.55\" cy=\"4.7\" r=\"0.26\" fill=\"#ffffff\" opacity=\"0.2\"/></g></g><g class=\"dsh-pitwall-sico-gl-full-flow\" opacity=\"0\"><path d=\"M9.75 4.0A4.9 4.9 0 0 1 12.5 7.1\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.85\" stroke-dasharray=\".9 2.0\"/><circle cx=\"12.15\" cy=\"4.15\" r=\"0.38\" fill=\"#ffffff\" opacity=\"0.95\"/></g></g></svg>",
        wait: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-glass-body\" cx=\"6\" cy=\"5.2\" r=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.38\" stop-color=\"currentColor\" stop-opacity=\"0.92\"/><stop offset=\"0.74\" stop-color=\"currentColor\" stop-opacity=\"0.72\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.46\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-rim\" x1=\"2.4\" y1=\"1.2\" x2=\"13.6\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0.14\"/><stop offset=\"0.82\" stop-color=\"currentColor\" stop-opacity=\"0.55\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-light\" x1=\"2.6\" y1=\"1\" x2=\"8.6\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.34\" stop-color=\"#ffffff\" stop-opacity=\"0.16\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-shade\" x1=\"4.2\" y1=\"3.2\" x2=\"12.6\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.55\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.38\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-glass-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.42\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-inner\" x1=\"4\" y1=\"4\" x2=\"12\" y2=\"13\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.02\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.36\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-glass-clip-wl\"><path d=\"M2.75 4.4C2.75 3.05 3.75 2.2 5.0 2.2C6.25 2.2 7.25 3.05 7.25 4.4V11.55C7.25 12.95 6.25 13.82 5.0 13.82C3.75 13.82 2.75 12.95 2.75 11.55Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath><clipPath id=\"pw-sico-__UID__-glass-clip-wr\"><path d=\"M8.75 4.4C8.75 3.05 9.75 2.2 11.0 2.2C12.25 2.2 13.25 3.05 13.25 4.4V11.55C13.25 12.95 12.25 13.82 11.0 13.82C9.75 13.82 8.75 12.95 8.75 11.55Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><g class=\"dsh-pitwall-sico-gl-wait-l\"><path d=\"M2.75 4.4C2.75 3.05 3.75 2.2 5.0 2.2C6.25 2.2 7.25 3.05 7.25 4.4V11.55C7.25 12.95 6.25 13.82 5.0 13.82C3.75 13.82 2.75 12.95 2.75 11.55Z\" fill=\"url(#pw-sico-__UID__-glass-body)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"0.52\" stroke-linejoin=\"round\"/><g clip-path=\"url(#pw-sico-__UID__-glass-clip-wl)\"><path d=\"M2.75 4.4C2.75 3.05 3.75 2.2 5.0 2.2C6.25 2.2 7.25 3.05 7.25 4.4V11.55C7.25 12.95 6.25 13.82 5.0 13.82C3.75 13.82 2.75 12.95 2.75 11.55Z\" fill=\"url(#pw-sico-__UID__-glass-shade)\" opacity=\"1\"/><path d=\"M2.75 4.4C2.75 3.05 3.75 2.2 5.0 2.2C6.25 2.2 7.25 3.05 7.25 4.4V11.55C7.25 12.95 6.25 13.82 5.0 13.82C3.75 13.82 2.75 12.95 2.75 11.55Z\" fill=\"url(#pw-sico-__UID__-glass-inner)\" opacity=\"1\"/><ellipse cx=\"6\" cy=\"4.7\" rx=\"2.75\" ry=\"1.35\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.95\" transform=\"rotate(-32 6.0 4.7)\"/><path d=\"M3.8 11.9Q5.0 13.35 6.9 13.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.45\"/></g><ellipse cx=\"4.25\" cy=\"4.9\" rx=\"0.72\" ry=\"2.05\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.9\" transform=\"rotate(-16 4.25 4.9)\"/><circle cx=\"5.8\" cy=\"6.1\" r=\"0.38\" fill=\"#ffffff\" opacity=\"0.55\"/><ellipse cx=\"4.5\" cy=\"12.25\" rx=\"1.1\" ry=\"0.42\" fill=\"#ffffff\" opacity=\"0.24\"/></g><g class=\"dsh-pitwall-sico-gl-wait-r\"><path d=\"M8.75 4.4C8.75 3.05 9.75 2.2 11.0 2.2C12.25 2.2 13.25 3.05 13.25 4.4V11.55C13.25 12.95 12.25 13.82 11.0 13.82C9.75 13.82 8.75 12.95 8.75 11.55Z\" fill=\"url(#pw-sico-__UID__-glass-body)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"0.52\" stroke-linejoin=\"round\"/><g clip-path=\"url(#pw-sico-__UID__-glass-clip-wr)\"><path d=\"M8.75 4.4C8.75 3.05 9.75 2.2 11.0 2.2C12.25 2.2 13.25 3.05 13.25 4.4V11.55C13.25 12.95 12.25 13.82 11.0 13.82C9.75 13.82 8.75 12.95 8.75 11.55Z\" fill=\"url(#pw-sico-__UID__-glass-shade)\" opacity=\"1\"/><path d=\"M8.75 4.4C8.75 3.05 9.75 2.2 11.0 2.2C12.25 2.2 13.25 3.05 13.25 4.4V11.55C13.25 12.95 12.25 13.82 11.0 13.82C9.75 13.82 8.75 12.95 8.75 11.55Z\" fill=\"url(#pw-sico-__UID__-glass-inner)\" opacity=\"1\"/><ellipse cx=\"6\" cy=\"4.7\" rx=\"2.75\" ry=\"1.35\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.95\" transform=\"rotate(-32 6.0 4.7)\"/><path d=\"M3.8 11.9Q5.0 13.35 6.9 13.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.45\"/></g><ellipse cx=\"10.25\" cy=\"4.9\" rx=\"0.72\" ry=\"2.05\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.9\" transform=\"rotate(-16 10.25 4.9)\"/><circle cx=\"11.8\" cy=\"6.1\" r=\"0.38\" fill=\"#ffffff\" opacity=\"0.55\"/><ellipse cx=\"10.5\" cy=\"12.25\" rx=\"1.1\" ry=\"0.42\" fill=\"#ffffff\" opacity=\"0.24\"/></g></g></svg>",
        fail: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-glass-body\" cx=\"6\" cy=\"5.2\" r=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.38\" stop-color=\"currentColor\" stop-opacity=\"0.92\"/><stop offset=\"0.74\" stop-color=\"currentColor\" stop-opacity=\"0.72\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.46\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-rim\" x1=\"2.4\" y1=\"1.2\" x2=\"13.6\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0.14\"/><stop offset=\"0.82\" stop-color=\"currentColor\" stop-opacity=\"0.55\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-light\" x1=\"2.6\" y1=\"1\" x2=\"8.6\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.34\" stop-color=\"#ffffff\" stop-opacity=\"0.16\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-shade\" x1=\"4.2\" y1=\"3.2\" x2=\"12.6\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.55\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.38\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-glass-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.42\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-inner\" x1=\"4\" y1=\"4\" x2=\"12\" y2=\"13\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.02\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.36\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-glass-clip-fl\"><path d=\"M2.05 6.35C2.1 3.65 3.75 2.05 5.75 1.6L6.95 3.95L5.9 6.3L7.45 8.15L5.55 9.25L5.95 11.65L4.5 14.05C3.0 12.65 2.0 9.75 2.05 6.35Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath><clipPath id=\"pw-sico-__UID__-glass-clip-fr\"><path d=\"M13.95 6.15C13.85 3.65 12.3 2.15 10.35 1.65L9.15 3.95L10.15 6.05L8.6 8.0L10.45 9.2L10.15 11.45L11.6 13.95C13.1 12.55 14.05 9.6 13.95 6.15Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath><clipPath id=\"pw-sico-__UID__-glass-clip-fc\"><path d=\"M7.15 11.65L9.25 12.15L8.25 13.95Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><g class=\"dsh-pitwall-sico-gl-fail-l\"><path d=\"M2.05 6.35C2.1 3.65 3.75 2.05 5.75 1.6L6.95 3.95L5.9 6.3L7.45 8.15L5.55 9.25L5.95 11.65L4.5 14.05C3.0 12.65 2.0 9.75 2.05 6.35Z\" fill=\"url(#pw-sico-__UID__-glass-body)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"0.5\"/><g clip-path=\"url(#pw-sico-__UID__-glass-clip-fl)\"><path d=\"M2.05 6.35C2.1 3.65 3.75 2.05 5.75 1.6L6.95 3.95L5.9 6.3L7.45 8.15L5.55 9.25L5.95 11.65L4.5 14.05C3.0 12.65 2.0 9.75 2.05 6.35Z\" fill=\"url(#pw-sico-__UID__-glass-shade)\" opacity=\"1\"/><path d=\"M2.05 6.35C2.1 3.65 3.75 2.05 5.75 1.6L6.95 3.95L5.9 6.3L7.45 8.15L5.55 9.25L5.95 11.65L4.5 14.05C3.0 12.65 2.0 9.75 2.05 6.35Z\" fill=\"url(#pw-sico-__UID__-glass-light)\" opacity=\"1\"/><ellipse cx=\"4.45\" cy=\"4.45\" rx=\"1.5\" ry=\"0.85\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.95\" transform=\"rotate(-40 4.45 4.45)\"/><path d=\"M6.95 3.95L5.9 6.3L7.45 8.15L5.55 9.25L5.95 11.65\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.8\"/></g><path d=\"M2.7 7.9Q2.7 10.2 3.65 12.25\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.55\"/></g><g class=\"dsh-pitwall-sico-gl-fail-r\"><path d=\"M13.95 6.15C13.85 3.65 12.3 2.15 10.35 1.65L9.15 3.95L10.15 6.05L8.6 8.0L10.45 9.2L10.15 11.45L11.6 13.95C13.1 12.55 14.05 9.6 13.95 6.15Z\" fill=\"url(#pw-sico-__UID__-glass-body)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"0.5\"/><g clip-path=\"url(#pw-sico-__UID__-glass-clip-fr)\"><path d=\"M13.95 6.15C13.85 3.65 12.3 2.15 10.35 1.65L9.15 3.95L10.15 6.05L8.6 8.0L10.45 9.2L10.15 11.45L11.6 13.95C13.1 12.55 14.05 9.6 13.95 6.15Z\" fill=\"url(#pw-sico-__UID__-glass-shade)\" opacity=\"1\"/><path d=\"M13.95 6.15C13.85 3.65 12.3 2.15 10.35 1.65L9.15 3.95L10.15 6.05L8.6 8.0L10.45 9.2L10.15 11.45L11.6 13.95C13.1 12.55 14.05 9.6 13.95 6.15Z\" fill=\"url(#pw-sico-__UID__-glass-light)\" opacity=\"1\"/><ellipse cx=\"11.5\" cy=\"4.25\" rx=\"1.45\" ry=\"0.8\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.9\" transform=\"rotate(38 11.5 4.25)\"/><path d=\"M9.15 3.95L10.15 6.05L8.6 8.0L10.45 9.2L10.15 11.45\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.78\"/></g><path d=\"M13.25 7.4Q13.3 9.75 12.45 11.8\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g><g class=\"dsh-pitwall-sico-gl-fail-chip\"><path d=\"M7.15 11.65L9.25 12.15L8.25 13.95Z\" fill=\"url(#pw-sico-__UID__-glass-body)\" opacity=\"0.95\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"0.42\"/><path d=\"M7.45 11.9L8.9 12.25\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.7\"/></g><path d=\"M8.1 5.25L7.6 6.85M8.9 7.3L9.35 8.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.36\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.65\"/><circle cx=\"8.25\" cy=\"4.35\" r=\"0.3\" fill=\"#ffffff\" opacity=\"0.8\"/></g></svg>",
        done: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-glass-body\" cx=\"6\" cy=\"5.2\" r=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.38\" stop-color=\"currentColor\" stop-opacity=\"0.92\"/><stop offset=\"0.74\" stop-color=\"currentColor\" stop-opacity=\"0.72\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.46\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-rim\" x1=\"2.4\" y1=\"1.2\" x2=\"13.6\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0.14\"/><stop offset=\"0.82\" stop-color=\"currentColor\" stop-opacity=\"0.55\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-light\" x1=\"2.6\" y1=\"1\" x2=\"8.6\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.34\" stop-color=\"#ffffff\" stop-opacity=\"0.16\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-shade\" x1=\"4.2\" y1=\"3.2\" x2=\"12.6\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.55\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.38\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-glass-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.42\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-inner\" x1=\"4\" y1=\"4\" x2=\"12\" y2=\"13\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.02\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.36\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-glass-clip-done\"><path d=\"M8 1.2C9.65 3.8 12.65 6.5 12.65 9.55C12.65 12.25 10.57 14.25 8 14.25C5.43 14.25 3.35 12.25 3.35 9.55C3.35 6.5 6.35 3.8 8 1.2Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><g class=\"dsh-pitwall-sico-gl-done-burst\"><circle cx=\"8\" cy=\"8\" r=\"6.7\" fill=\"none\" opacity=\"0\" stroke=\"currentColor\" stroke-width=\"0.85\" class=\"dsh-pitwall-sico-gl-burst\"/></g><g class=\"dsh-pitwall-sico-gl-done-in\"><path d=\"M8 1.2C9.65 3.8 12.65 6.5 12.65 9.55C12.65 12.25 10.57 14.25 8 14.25C5.43 14.25 3.35 12.25 3.35 9.55C3.35 6.5 6.35 3.8 8 1.2Z\" fill=\"url(#pw-sico-__UID__-glass-body)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"0.55\"/><g clip-path=\"url(#pw-sico-__UID__-glass-clip-done)\"><path d=\"M8 1.2C9.65 3.8 12.65 6.5 12.65 9.55C12.65 12.25 10.57 14.25 8 14.25C5.43 14.25 3.35 12.25 3.35 9.55C3.35 6.5 6.35 3.8 8 1.2Z\" fill=\"url(#pw-sico-__UID__-glass-shade)\" opacity=\"1\"/><path d=\"M8 1.2C9.65 3.8 12.65 6.5 12.65 9.55C12.65 12.25 10.57 14.25 8 14.25C5.43 14.25 3.35 12.25 3.35 9.55C3.35 6.5 6.35 3.8 8 1.2Z\" fill=\"url(#pw-sico-__UID__-glass-inner)\" opacity=\"1\"/><ellipse cx=\"6.35\" cy=\"5.75\" rx=\"1.05\" ry=\"2.1\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.96\" transform=\"rotate(-24 6.35 5.75)\"/><ellipse cx=\"6.2\" cy=\"4\" rx=\"0.52\" ry=\"0.78\" fill=\"#ffffff\" opacity=\"0.85\" transform=\"rotate(-24 6.2 4.0)\"/><circle cx=\"10.55\" cy=\"11.35\" r=\"0.7\" fill=\"#ffffff\" opacity=\"0.32\"/><circle cx=\"10.75\" cy=\"9.65\" r=\"0.27\" fill=\"#ffffff\" opacity=\"0.6\"/><path d=\"M4.3 11.55Q5.0 12.65 6.1 13.25\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.55\"/></g><path d=\"M5.55 9.35L7.3 11.0L10.65 7.45\" fill=\"none\" stroke=\"#241706\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.3\" transform=\"translate(0 .32)\"/><path d=\"M5.55 9.35L7.3 11.0L10.65 7.45\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"1.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.95\"/><path d=\"M5.6 9.2L6.1 8.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.7\"/></g></g></svg>",
        idle: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-glass-body\" cx=\"6\" cy=\"5.2\" r=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.38\" stop-color=\"currentColor\" stop-opacity=\"0.92\"/><stop offset=\"0.74\" stop-color=\"currentColor\" stop-opacity=\"0.72\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.46\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-rim\" x1=\"2.4\" y1=\"1.2\" x2=\"13.6\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.3\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0.14\"/><stop offset=\"0.82\" stop-color=\"currentColor\" stop-opacity=\"0.55\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.32\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-light\" x1=\"2.6\" y1=\"1\" x2=\"8.6\" y2=\"9.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.62\"/><stop offset=\"0.34\" stop-color=\"#ffffff\" stop-opacity=\"0.16\"/><stop offset=\"0.62\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-glass-shade\" x1=\"4.2\" y1=\"3.2\" x2=\"12.6\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.55\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.38\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-glass-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.42\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-glass-inner\" x1=\"4\" y1=\"4\" x2=\"12\" y2=\"13\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.55\" stop-color=\"#ffffff\" stop-opacity=\"0.02\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.36\"/></linearGradient></defs><defs><mask id=\"pw-sico-__UID__-glass-moonmask\"><rect x=\"-1\" y=\"-1\" width=\"18\" height=\"18\" rx=\"0\" fill=\"#ffffff\" opacity=\"1\"/><circle cx=\"10.15\" cy=\"7.2\" r=\"5.1\" fill=\"#000000\" opacity=\"1\"/></mask><clipPath id=\"pw-sico-__UID__-glass-moonclip\"><circle cx=\"8\" cy=\"8\" r=\"6.3\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><g mask=\"url(#pw-sico-__UID__-glass-moonmask)\"><circle cx=\"8\" cy=\"8\" r=\"6.3\" fill=\"url(#pw-sico-__UID__-glass-body)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-glass-rim)\" stroke-width=\"0.55\"/><g clip-path=\"url(#pw-sico-__UID__-glass-moonclip)\"><circle cx=\"8\" cy=\"8\" r=\"6.3\" fill=\"url(#pw-sico-__UID__-glass-shade)\" opacity=\"1\"/><circle cx=\"8\" cy=\"8\" r=\"6.3\" fill=\"url(#pw-sico-__UID__-glass-inner)\" opacity=\"1\"/><ellipse cx=\"5.15\" cy=\"5.45\" rx=\"1.15\" ry=\"2.35\" fill=\"url(#pw-sico-__UID__-glass-spec)\" opacity=\"0.92\" transform=\"rotate(-34 5.15 5.45)\"/><circle cx=\"9.9\" cy=\"12.1\" r=\"0.62\" fill=\"#ffffff\" opacity=\"0.35\"/><path d=\"M3.4 10.6Q4.2 12.4 6.1 13.5\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g></g><path d=\"M3.1 7.15A5.0 5.0 0 0 0 4.0 11.4\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.75\"/><g class=\"dsh-pitwall-sico-gl-idle-star\"><path d=\"M11.75 3.8L12.05 4.7L12.95 5.0L12.05 5.3L11.75 6.2L11.45 5.3L10.55 5.0L11.45 4.7Z\" fill=\"#ffffff\" opacity=\"0.92\"/><circle cx=\"11.75\" cy=\"5\" r=\"0.55\" fill=\"#ffffff\" opacity=\"0.22\"/></g></g></svg>",
      },
      clay: {
        run: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-clay-body\" cx=\"5.6\" cy=\"4.7\" r=\"10.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.34\" stop-color=\"currentColor\" stop-opacity=\"0.96\"/><stop offset=\"0.7\" stop-color=\"currentColor\" stop-opacity=\"0.76\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-light\" x1=\"2.8\" y1=\"1.2\" x2=\"8.8\" y2=\"9.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.48\"/><stop offset=\"0.32\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.58\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-clay-shade\" x1=\"4\" y1=\"3\" x2=\"12.8\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.5\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.42\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.97\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.4\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-bounce\" x1=\"6\" y1=\"8\" x2=\"12.5\" y2=\"13.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"0.6\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.44\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-bead\" cx=\"0.38\" cy=\"0.32\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.42\" stop-color=\"#ffffff\" stop-opacity=\"0.78\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient></defs><defs><clipPath id=\"pw-sico-__UID__-clay-clip-run\"><path d=\"M8 1.25A6.75 6.75 0 1 0 8 14.75A6.75 6.75 0 1 0 8 1.25Z M8 5.2A2.8 2.8 0 1 1 8 10.8A2.8 2.8 0 1 1 8 5.2Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g class=\"dsh-pitwall-sico-cl-run-jelly\"><path d=\"M8 1.25A6.75 6.75 0 1 0 8 14.75A6.75 6.75 0 1 0 8 1.25Z M8 5.2A2.8 2.8 0 1 1 8 10.8A2.8 2.8 0 1 1 8 5.2Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"0.55\" fill-rule=\"evenodd\" transform=\"translate(0 .35)\"/><path d=\"M8 1.25A6.75 6.75 0 1 0 8 14.75A6.75 6.75 0 1 0 8 1.25Z M8 5.2A2.8 2.8 0 1 1 8 10.8A2.8 2.8 0 1 1 8 5.2Z\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"1\" fill-rule=\"evenodd\"/><g clip-path=\"url(#pw-sico-__UID__-clay-clip-run)\"><path d=\"M8 1.25A6.75 6.75 0 1 0 8 14.75A6.75 6.75 0 1 0 8 1.25Z M8 5.2A2.8 2.8 0 1 1 8 10.8A2.8 2.8 0 1 1 8 5.2Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"1\" fill-rule=\"evenodd\"/><path d=\"M8 1.25A6.75 6.75 0 1 0 8 14.75A6.75 6.75 0 1 0 8 1.25Z M8 5.2A2.8 2.8 0 1 1 8 10.8A2.8 2.8 0 1 1 8 5.2Z\" fill=\"url(#pw-sico-__UID__-clay-light)\" opacity=\"1\" fill-rule=\"evenodd\"/><path d=\"M8 1.25A6.75 6.75 0 1 0 8 14.75A6.75 6.75 0 1 0 8 1.25Z M8 5.2A2.8 2.8 0 1 1 8 10.8A2.8 2.8 0 1 1 8 5.2Z\" fill=\"url(#pw-sico-__UID__-clay-bounce)\" opacity=\"1\" fill-rule=\"evenodd\"/><ellipse cx=\"5\" cy=\"3.7\" rx=\"2.9\" ry=\"1.15\" fill=\"url(#pw-sico-__UID__-clay-spec)\" opacity=\"0.9\" transform=\"rotate(-26 5.0 3.7)\"/><path d=\"M10.9 12.6Q9.2 14.0 7.2 14.0\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.32\"/><path d=\"M4.9 8.05A3.2 3.2 0 0 1 6.4 5.7\" fill=\"none\" stroke=\"#000000\" stroke-width=\"0.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.32\"/></g><g class=\"dsh-pitwall-sico-cl-run-orbit\"><g class=\"dsh-pitwall-sico-cl-run-trail\"><circle cx=\"9.55\" cy=\"4.18\" r=\"0.7\" fill=\"url(#pw-sico-__UID__-clay-bead)\" opacity=\"0.82\"/><circle cx=\"8.15\" cy=\"3.58\" r=\"0.5\" fill=\"url(#pw-sico-__UID__-clay-bead)\" opacity=\"0.62\"/><circle cx=\"6.75\" cy=\"3.68\" r=\"0.34\" fill=\"url(#pw-sico-__UID__-clay-bead)\" opacity=\"0.46\"/><circle cx=\"5.55\" cy=\"4.25\" r=\"0.24\" fill=\"url(#pw-sico-__UID__-clay-bead)\" opacity=\"0.34\"/></g><circle cx=\"11.15\" cy=\"5.45\" r=\"1.3\" fill=\"#000000\" opacity=\"0.22\"/><circle cx=\"11.02\" cy=\"5.2\" r=\"1.24\" fill=\"url(#pw-sico-__UID__-clay-bead)\" opacity=\"1\"/><circle cx=\"10.72\" cy=\"4.86\" r=\"0.44\" fill=\"#ffffff\" opacity=\"0.96\"/><circle cx=\"11.02\" cy=\"5.2\" r=\"1.72\" fill=\"#ffffff\" opacity=\"0.1\"/></g><g class=\"dsh-pitwall-sico-cl-full-glint\" opacity=\"0\"><path d=\"M9.9 3.95A4.7 4.7 0 0 1 12.2 6.4\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.8\" stroke-dasharray=\".8 2.0\"/><circle cx=\"12\" cy=\"4.1\" r=\"0.34\" fill=\"#ffffff\" opacity=\"0.9\"/></g></g></svg>",
        wait: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-clay-body\" cx=\"5.6\" cy=\"4.7\" r=\"10.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.34\" stop-color=\"currentColor\" stop-opacity=\"0.96\"/><stop offset=\"0.7\" stop-color=\"currentColor\" stop-opacity=\"0.76\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-light\" x1=\"2.8\" y1=\"1.2\" x2=\"8.8\" y2=\"9.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.48\"/><stop offset=\"0.32\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.58\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-clay-shade\" x1=\"4\" y1=\"3\" x2=\"12.8\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.5\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.42\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.97\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.4\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-bounce\" x1=\"6\" y1=\"8\" x2=\"12.5\" y2=\"13.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"0.6\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.44\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-bead\" cx=\"0.38\" cy=\"0.32\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.42\" stop-color=\"#ffffff\" stop-opacity=\"0.78\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient></defs><defs><clipPath id=\"pw-sico-__UID__-clay-clip-cl-wl\"><path d=\"M2.7 4.35C2.7 2.95 3.65 2.15 4.95 2.15C6.25 2.15 7.2 2.95 7.2 4.35V11.55C7.2 13.0 6.25 13.85 4.95 13.85C3.65 13.85 2.7 13.0 2.7 11.55Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath><clipPath id=\"pw-sico-__UID__-clay-clip-cl-wr\"><path d=\"M8.8 4.35C8.8 2.95 9.75 2.15 11.05 2.15C12.35 2.15 13.3 2.95 13.3 4.35V11.55C13.3 13.0 12.35 13.85 11.05 13.85C9.75 13.85 8.8 13.0 8.8 11.55Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><g class=\"dsh-pitwall-sico-cl-wait-l\"><path d=\"M2.7 4.35C2.7 2.95 3.6500000000000004 2.15 4.95 2.15C6.25 2.15 7.2 2.95 7.2 4.35V11.55C7.2 13.0 6.25 13.85 4.95 13.85C3.6500000000000004 13.85 2.7 13.0 2.7 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"0.5\" transform=\"translate(0 .32)\"/><path d=\"M2.7 4.35C2.7 2.95 3.6500000000000004 2.15 4.95 2.15C6.25 2.15 7.2 2.95 7.2 4.35V11.55C7.2 13.0 6.25 13.85 4.95 13.85C3.6500000000000004 13.85 2.7 13.0 2.7 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"1\"/><g clip-path=\"url(#pw-sico-__UID__-clay-clip-cl-wait-l)\"><path d=\"M2.7 4.35C2.7 2.95 3.6500000000000004 2.15 4.95 2.15C6.25 2.15 7.2 2.95 7.2 4.35V11.55C7.2 13.0 6.25 13.85 4.95 13.85C3.6500000000000004 13.85 2.7 13.0 2.7 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"1\"/><path d=\"M2.7 4.35C2.7 2.95 3.6500000000000004 2.15 4.95 2.15C6.25 2.15 7.2 2.95 7.2 4.35V11.55C7.2 13.0 6.25 13.85 4.95 13.85C3.6500000000000004 13.85 2.7 13.0 2.7 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-light)\" opacity=\"1\"/><path d=\"M2.7 4.35C2.7 2.95 3.6500000000000004 2.15 4.95 2.15C6.25 2.15 7.2 2.95 7.2 4.35V11.55C7.2 13.0 6.25 13.85 4.95 13.85C3.6500000000000004 13.85 2.7 13.0 2.7 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-bounce)\" opacity=\"1\"/><ellipse cx=\"4.2\" cy=\"4.8\" rx=\"1.1\" ry=\"2.1\" fill=\"url(#pw-sico-__UID__-clay-spec)\" opacity=\"0.92\" transform=\"rotate(-18 4.2 4.8)\"/><circle cx=\"5.7\" cy=\"6\" r=\"0.36\" fill=\"#ffffff\" opacity=\"0.6\"/><path d=\"M3.35 11.7Q3.9000000000000004 12.8 4.95 13.15\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.48\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.38\"/></g></g><g class=\"dsh-pitwall-sico-cl-wait-r\"><path d=\"M8.8 4.35C8.8 2.95 9.75 2.15 11.05 2.15C12.350000000000001 2.15 13.3 2.95 13.3 4.35V11.55C13.3 13.0 12.350000000000001 13.85 11.05 13.85C9.75 13.85 8.8 13.0 8.8 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"0.5\" transform=\"translate(0 .32)\"/><path d=\"M8.8 4.35C8.8 2.95 9.75 2.15 11.05 2.15C12.350000000000001 2.15 13.3 2.95 13.3 4.35V11.55C13.3 13.0 12.350000000000001 13.85 11.05 13.85C9.75 13.85 8.8 13.0 8.8 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"1\"/><g clip-path=\"url(#pw-sico-__UID__-clay-clip-cl-wait-r)\"><path d=\"M8.8 4.35C8.8 2.95 9.75 2.15 11.05 2.15C12.350000000000001 2.15 13.3 2.95 13.3 4.35V11.55C13.3 13.0 12.350000000000001 13.85 11.05 13.85C9.75 13.85 8.8 13.0 8.8 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"1\"/><path d=\"M8.8 4.35C8.8 2.95 9.75 2.15 11.05 2.15C12.350000000000001 2.15 13.3 2.95 13.3 4.35V11.55C13.3 13.0 12.350000000000001 13.85 11.05 13.85C9.75 13.85 8.8 13.0 8.8 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-light)\" opacity=\"1\"/><path d=\"M8.8 4.35C8.8 2.95 9.75 2.15 11.05 2.15C12.350000000000001 2.15 13.3 2.95 13.3 4.35V11.55C13.3 13.0 12.350000000000001 13.85 11.05 13.85C9.75 13.85 8.8 13.0 8.8 11.55Z\" fill=\"url(#pw-sico-__UID__-clay-bounce)\" opacity=\"1\"/><ellipse cx=\"10.3\" cy=\"4.8\" rx=\"1.1\" ry=\"2.1\" fill=\"url(#pw-sico-__UID__-clay-spec)\" opacity=\"0.92\" transform=\"rotate(-18 10.3 4.8)\"/><circle cx=\"11.8\" cy=\"6\" r=\"0.36\" fill=\"#ffffff\" opacity=\"0.6\"/><path d=\"M9.450000000000001 11.7Q10 12.8 11.05 13.15\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.48\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.38\"/></g></g></g></svg>",
        fail: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-clay-body\" cx=\"5.6\" cy=\"4.7\" r=\"10.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.34\" stop-color=\"currentColor\" stop-opacity=\"0.96\"/><stop offset=\"0.7\" stop-color=\"currentColor\" stop-opacity=\"0.76\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-light\" x1=\"2.8\" y1=\"1.2\" x2=\"8.8\" y2=\"9.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.48\"/><stop offset=\"0.32\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.58\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-clay-shade\" x1=\"4\" y1=\"3\" x2=\"12.8\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.5\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.42\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.97\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.4\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-bounce\" x1=\"6\" y1=\"8\" x2=\"12.5\" y2=\"13.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"0.6\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.44\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-bead\" cx=\"0.38\" cy=\"0.32\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.42\" stop-color=\"#ffffff\" stop-opacity=\"0.78\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient></defs><defs><clipPath id=\"pw-sico-__UID__-clay-clip-fail\"><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><g class=\"dsh-pitwall-sico-cl-fail-a\"><g transform=\"rotate(42 8 8)\"><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"0.5\" transform=\"translate(-0.25 .35)\"/><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"1\"/><g clip-path=\"url(#pw-sico-__UID__-clay-clip-fail)\"><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"1\"/><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-light)\" opacity=\"1\"/><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-bounce)\" opacity=\"1\"/><ellipse cx=\"6.65\" cy=\"4\" rx=\"0.7\" ry=\"2.2\" fill=\"url(#pw-sico-__UID__-clay-spec)\" opacity=\"0.92\" transform=\"rotate(-8 6.65 4.0)\"/><circle cx=\"9.1\" cy=\"5.1\" r=\"0.36\" fill=\"#ffffff\" opacity=\"0.55\"/></g></g></g><g class=\"dsh-pitwall-sico-cl-fail-b\"><g transform=\"rotate(-42 8 8)\"><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"0.5\" transform=\"translate(0.35 .35)\"/><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"1\"/><g clip-path=\"url(#pw-sico-__UID__-clay-clip-fail)\"><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"1\"/><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-light)\" opacity=\"1\"/><path d=\"M6.65 1.45H9.35C10.08 1.45 10.55 1.95 10.55 2.68V13.3C10.55 14.03 10.08 14.55 9.35 14.55H6.65C5.92 14.55 5.45 14.03 5.45 13.3V2.68C5.45 1.95 5.92 1.45 6.65 1.45Z\" fill=\"url(#pw-sico-__UID__-clay-bounce)\" opacity=\"1\"/><ellipse cx=\"6.65\" cy=\"4\" rx=\"0.7\" ry=\"2.2\" fill=\"url(#pw-sico-__UID__-clay-spec)\" opacity=\"0.92\" transform=\"rotate(-8 6.65 4.0)\"/><circle cx=\"9.1\" cy=\"5.1\" r=\"0.36\" fill=\"#ffffff\" opacity=\"0.55\"/></g></g></g><circle cx=\"4.6\" cy=\"12.6\" r=\"0.55\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"0.8\"/><circle cx=\"11.5\" cy=\"3.3\" r=\"0.45\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"0.75\"/><circle cx=\"4.6\" cy=\"12.6\" r=\"0.2\" fill=\"#ffffff\" opacity=\"0.8\"/></g></svg>",
        done: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-clay-body\" cx=\"5.6\" cy=\"4.7\" r=\"10.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.34\" stop-color=\"currentColor\" stop-opacity=\"0.96\"/><stop offset=\"0.7\" stop-color=\"currentColor\" stop-opacity=\"0.76\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-light\" x1=\"2.8\" y1=\"1.2\" x2=\"8.8\" y2=\"9.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.48\"/><stop offset=\"0.32\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.58\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-clay-shade\" x1=\"4\" y1=\"3\" x2=\"12.8\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.5\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.42\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.97\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.4\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-bounce\" x1=\"6\" y1=\"8\" x2=\"12.5\" y2=\"13.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"0.6\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.44\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-bead\" cx=\"0.38\" cy=\"0.32\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.42\" stop-color=\"#ffffff\" stop-opacity=\"0.78\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient></defs><defs><clipPath id=\"pw-sico-__UID__-clay-clip-done\"><path d=\"M8 1.55C11.45 1.55 14.2 4.35 14.2 7.9C14.2 11.45 11.5 14.35 8 14.35C4.5 14.35 1.8 11.45 1.8 7.9C1.8 4.35 4.55 1.55 8 1.55Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><g class=\"dsh-pitwall-sico-cl-done-burst\"><circle cx=\"8\" cy=\"8\" r=\"6.85\" fill=\"none\" opacity=\"0\" stroke=\"currentColor\" stroke-width=\"0.85\" class=\"dsh-pitwall-sico-cl-burst\"/></g><g class=\"dsh-pitwall-sico-cl-done-in\"><path d=\"M8 1.55C11.45 1.55 14.2 4.35 14.2 7.9C14.2 11.45 11.5 14.35 8 14.35C4.5 14.35 1.8 11.45 1.8 7.9C1.8 4.35 4.55 1.55 8 1.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"0.55\" transform=\"translate(0 .42)\"/><path d=\"M8 1.55C11.45 1.55 14.2 4.35 14.2 7.9C14.2 11.45 11.5 14.35 8 14.35C4.5 14.35 1.8 11.45 1.8 7.9C1.8 4.35 4.55 1.55 8 1.55Z\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"1\"/><g clip-path=\"url(#pw-sico-__UID__-clay-clip-done)\"><path d=\"M8 1.55C11.45 1.55 14.2 4.35 14.2 7.9C14.2 11.45 11.5 14.35 8 14.35C4.5 14.35 1.8 11.45 1.8 7.9C1.8 4.35 4.55 1.55 8 1.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"1\"/><path d=\"M8 1.55C11.45 1.55 14.2 4.35 14.2 7.9C14.2 11.45 11.5 14.35 8 14.35C4.5 14.35 1.8 11.45 1.8 7.9C1.8 4.35 4.55 1.55 8 1.55Z\" fill=\"url(#pw-sico-__UID__-clay-light)\" opacity=\"1\"/><path d=\"M8 1.55C11.45 1.55 14.2 4.35 14.2 7.9C14.2 11.45 11.5 14.35 8 14.35C4.5 14.35 1.8 11.45 1.8 7.9C1.8 4.35 4.55 1.55 8 1.55Z\" fill=\"url(#pw-sico-__UID__-clay-bounce)\" opacity=\"1\"/><ellipse cx=\"5.65\" cy=\"5\" rx=\"2\" ry=\"1.25\" fill=\"url(#pw-sico-__UID__-clay-spec)\" opacity=\"0.95\" transform=\"rotate(-30 5.65 5.0)\"/><ellipse cx=\"5.35\" cy=\"3.75\" rx=\"0.7\" ry=\"0.95\" fill=\"#ffffff\" opacity=\"0.8\" transform=\"rotate(-28 5.35 3.75)\"/><circle cx=\"10.7\" cy=\"11.2\" r=\"0.85\" fill=\"#ffffff\" opacity=\"0.28\"/><path d=\"M4.2 11.3Q5.0 12.6 6.35 13.3\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.42\"/></g><path d=\"M5.05 8.25L7.15 10.35L11.1 5.95\" fill=\"none\" stroke=\"#241706\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.72\" transform=\"translate(0 .42)\"/><path d=\"M5.05 8.25L7.15 10.35L11.1 5.95\" fill=\"none\" stroke=\"#241706\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.38\"/><path d=\"M5.05 8.25L7.15 10.35L11.1 5.95\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"1.72\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.98\"/><path d=\"M5.15 8.05L7.15 10.05\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.85\"/></g></g></svg>",
        idle: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-clay-body\" cx=\"5.6\" cy=\"4.7\" r=\"10.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"1\"/><stop offset=\"0.34\" stop-color=\"currentColor\" stop-opacity=\"0.96\"/><stop offset=\"0.7\" stop-color=\"currentColor\" stop-opacity=\"0.76\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-light\" x1=\"2.8\" y1=\"1.2\" x2=\"8.8\" y2=\"9.4\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.48\"/><stop offset=\"0.32\" stop-color=\"#ffffff\" stop-opacity=\"0.12\"/><stop offset=\"0.58\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-clay-shade\" x1=\"4\" y1=\"3\" x2=\"12.8\" y2=\"15\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"0.5\" stop-color=\"#000000\" stop-opacity=\"0\"/><stop offset=\"1\" stop-color=\"#000000\" stop-opacity=\"0.42\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-spec\" cx=\"0.4\" cy=\"0.36\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.97\"/><stop offset=\"0.5\" stop-color=\"#ffffff\" stop-opacity=\"0.4\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-clay-bounce\" x1=\"6\" y1=\"8\" x2=\"12.5\" y2=\"13.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0\"/><stop offset=\"0.6\" stop-color=\"#ffffff\" stop-opacity=\"0.05\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0.44\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-clay-bead\" cx=\"0.38\" cy=\"0.32\" r=\"0.72\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.98\"/><stop offset=\"0.42\" stop-color=\"#ffffff\" stop-opacity=\"0.78\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.42\"/></radialGradient></defs><defs><clipPath id=\"pw-sico-__UID__-clay-clip-idle\"><path d=\"M4.3 4.55H11.7C13.65 4.55 14.65 5.6 14.65 8C14.65 10.4 13.65 11.45 11.7 11.45H4.3C2.35 11.45 1.35 10.4 1.35 8C1.35 5.6 2.35 4.55 4.3 4.55Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath><mask id=\"pw-sico-__UID__-clay-moonmask\"><rect x=\"-1\" y=\"-1\" width=\"18\" height=\"18\" rx=\"0\" fill=\"#ffffff\" opacity=\"1\"/><circle cx=\"9.38\" cy=\"7.28\" r=\"2.2\" fill=\"#000000\" opacity=\"1\"/></mask></defs><g class=\"dsh-pitwall-sico-cl-idle-breathe\"><path d=\"M4.3 4.55H11.7C13.65 4.55 14.65 5.6 14.65 8C14.65 10.4 13.65 11.45 11.7 11.45H4.3C2.35 11.45 1.35 10.4 1.35 8C1.35 5.6 2.35 4.55 4.3 4.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"0.5\" transform=\"translate(0 .42)\"/><path d=\"M4.3 4.55H11.7C13.65 4.55 14.65 5.6 14.65 8C14.65 10.4 13.65 11.45 11.7 11.45H4.3C2.35 11.45 1.35 10.4 1.35 8C1.35 5.6 2.35 4.55 4.3 4.55Z\" fill=\"url(#pw-sico-__UID__-clay-body)\" opacity=\"1\"/><g clip-path=\"url(#pw-sico-__UID__-clay-clip-idle)\"><path d=\"M4.3 4.55H11.7C13.65 4.55 14.65 5.6 14.65 8C14.65 10.4 13.65 11.45 11.7 11.45H4.3C2.35 11.45 1.35 10.4 1.35 8C1.35 5.6 2.35 4.55 4.3 4.55Z\" fill=\"url(#pw-sico-__UID__-clay-shade)\" opacity=\"1\"/><path d=\"M4.3 4.55H11.7C13.65 4.55 14.65 5.6 14.65 8C14.65 10.4 13.65 11.45 11.7 11.45H4.3C2.35 11.45 1.35 10.4 1.35 8C1.35 5.6 2.35 4.55 4.3 4.55Z\" fill=\"url(#pw-sico-__UID__-clay-light)\" opacity=\"1\"/><path d=\"M4.3 4.55H11.7C13.65 4.55 14.65 5.6 14.65 8C14.65 10.4 13.65 11.45 11.7 11.45H4.3C2.35 11.45 1.35 10.4 1.35 8C1.35 5.6 2.35 4.55 4.3 4.55Z\" fill=\"url(#pw-sico-__UID__-clay-bounce)\" opacity=\"1\"/><ellipse cx=\"4.3\" cy=\"5.9\" rx=\"2\" ry=\"0.72\" fill=\"url(#pw-sico-__UID__-clay-spec)\" opacity=\"0.88\" transform=\"rotate(-12 4.3 5.9)\"/><circle cx=\"10.6\" cy=\"10.2\" r=\"0.62\" fill=\"#ffffff\" opacity=\"0.28\"/></g><g mask=\"url(#pw-sico-__UID__-clay-moonmask)\"><circle cx=\"7.88\" cy=\"8.26\" r=\"2.62\" fill=\"#241706\" opacity=\"0.34\"/><circle cx=\"7.88\" cy=\"8.02\" r=\"2.56\" fill=\"#fff8ec\" opacity=\"0.96\"/></g><circle cx=\"11.85\" cy=\"5.55\" r=\"0.3\" fill=\"#ffffff\" opacity=\"0.75\"/></g></svg>",
      },
      neon: {
        run: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-neon-base\" x1=\"2\" y1=\"1.2\" x2=\"13.4\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#1d2432\" stop-opacity=\"0.99\"/><stop offset=\"0.46\" stop-color=\"#0d131e\" stop-opacity=\"0.99\"/><stop offset=\"1\" stop-color=\"#05070c\" stop-opacity=\"0.99\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-neon-hi\" x1=\"2.2\" y1=\"1.2\" x2=\"8\" y2=\"9\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.26\"/><stop offset=\"0.35\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-neon-halo\" cx=\"8\" cy=\"8\" r=\"7.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"0.34\"/><stop offset=\"0.55\" stop-color=\"currentColor\" stop-opacity=\"0.12\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-neon-rim\" x1=\"2\" y1=\"1.2\" x2=\"14\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.3\"/><stop offset=\"0.4\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.2\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-neon-clip\"><path d=\"M8 1.05A6.95 6.95 0 1 0 8 14.95A6.95 6.95 0 1 0 8 1.05Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g class=\"dsh-pitwall-sico-ne-run-spin\"><path d=\"M8 1.05A6.95 6.95 0 1 0 8 14.95A6.95 6.95 0 1 0 8 1.05Z\" fill=\"url(#pw-sico-__UID__-neon-base)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-neon-rim)\" stroke-width=\"0.5\"/><g clip-path=\"url(#pw-sico-__UID__-neon-clip)\"><path d=\"M8 1.05A6.95 6.95 0 1 0 8 14.95A6.95 6.95 0 1 0 8 1.05Z\" fill=\"url(#pw-sico-__UID__-neon-halo)\" opacity=\"1\"/><path d=\"M8 1.05A6.95 6.95 0 1 0 8 14.95A6.95 6.95 0 1 0 8 1.05Z\" fill=\"url(#pw-sico-__UID__-neon-hi)\" opacity=\"1\"/><path d=\"M3.15 3.1Q4.0 2.1 5.5 1.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g><g class=\"dsh-pitwall-sico-ne-run-flicker\"><path d=\"M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.4800000000000004\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.13\"/><path d=\"M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.33\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.28\"/><path d=\"M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.28\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.96\"/><path d=\"M11.42 5.3A4.38 4.38 0 1 0 11.42 10.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.4864\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.94\"/><circle cx=\"11.42\" cy=\"5.3\" r=\"1.88\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"11.42\" cy=\"5.3\" r=\"1.23\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"11.42\" cy=\"5.3\" r=\"0.68\" fill=\"#ffffff\" opacity=\"0.98\"/><path d=\"M4.7 9.35A3.95 3.95 0 0 0 6.35 11.75\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"0.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.55\"/></g><g class=\"dsh-pitwall-sico-ne-run-trail\"><path d=\"M4.25 9.25A4.35 4.35 0 0 1 7.1 3.7\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.36\"/><circle cx=\"8.2\" cy=\"3.55\" r=\"0.8\" fill=\"currentColor\" opacity=\"0.28\"/><circle cx=\"7\" cy=\"4\" r=\"0.55\" fill=\"currentColor\" opacity=\"0.22\"/><path d=\"M4.35 9.6A4.2 4.2 0 0 1 6.3 4.2\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.45\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g><circle cx=\"8\" cy=\"8\" r=\"0.38\" fill=\"#ffffff\" opacity=\"0.8\"/><path d=\"M7.72 7.1L8.28 7.1M7.72 8.9L8.28 8.9\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.55\"/></g></svg>",
        wait: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-neon-base\" x1=\"2\" y1=\"1.2\" x2=\"13.4\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#1d2432\" stop-opacity=\"0.99\"/><stop offset=\"0.46\" stop-color=\"#0d131e\" stop-opacity=\"0.99\"/><stop offset=\"1\" stop-color=\"#05070c\" stop-opacity=\"0.99\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-neon-hi\" x1=\"2.2\" y1=\"1.2\" x2=\"8\" y2=\"9\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.26\"/><stop offset=\"0.35\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-neon-halo\" cx=\"8\" cy=\"8\" r=\"7.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"0.34\"/><stop offset=\"0.55\" stop-color=\"currentColor\" stop-opacity=\"0.12\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-neon-rim\" x1=\"2\" y1=\"1.2\" x2=\"14\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.3\"/><stop offset=\"0.4\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.2\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-neon-clip\"><path d=\"M5.05 1.95H10.95C12.4 1.95 13.45 3.0 13.45 4.45V11.55C13.45 13.0 12.4 14.05 10.95 14.05H5.05C3.6 14.05 2.55 13.0 2.55 11.55V4.45C2.55 3.0 3.6 1.95 5.05 1.95Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><path d=\"M5.05 1.95H10.95C12.4 1.95 13.45 3.0 13.45 4.45V11.55C13.45 13.0 12.4 14.05 10.95 14.05H5.05C3.6 14.05 2.55 13.0 2.55 11.55V4.45C2.55 3.0 3.6 1.95 5.05 1.95Z\" fill=\"url(#pw-sico-__UID__-neon-base)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-neon-rim)\" stroke-width=\"0.5\"/><g clip-path=\"url(#pw-sico-__UID__-neon-clip)\"><path d=\"M5.05 1.95H10.95C12.4 1.95 13.45 3.0 13.45 4.45V11.55C13.45 13.0 12.4 14.05 10.95 14.05H5.05C3.6 14.05 2.55 13.0 2.55 11.55V4.45C2.55 3.0 3.6 1.95 5.05 1.95Z\" fill=\"url(#pw-sico-__UID__-neon-halo)\" opacity=\"1\"/><path d=\"M5.05 1.95H10.95C12.4 1.95 13.45 3.0 13.45 4.45V11.55C13.45 13.0 12.4 14.05 10.95 14.05H5.05C3.6 14.05 2.55 13.0 2.55 11.55V4.45C2.55 3.0 3.6 1.95 5.05 1.95Z\" fill=\"url(#pw-sico-__UID__-neon-hi)\" opacity=\"1\"/><path d=\"M3.15 3.1Q4.0 2.1 5.5 1.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g><g class=\"dsh-pitwall-sico-ne-wait-l\"><path d=\"M5.55 4.5V11.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.13\"/><path d=\"M5.55 4.5V11.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.28\"/><path d=\"M5.55 4.5V11.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.96\"/><path d=\"M5.55 4.5V11.5\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.5700000000000001\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.94\"/><circle cx=\"5.55\" cy=\"4.5\" r=\"1.8199999999999998\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"5.55\" cy=\"4.5\" r=\"1.17\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"5.55\" cy=\"4.5\" r=\"0.62\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"5.55\" cy=\"11.5\" r=\"1.8199999999999998\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"5.55\" cy=\"11.5\" r=\"1.17\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"5.55\" cy=\"11.5\" r=\"0.62\" fill=\"#ffffff\" opacity=\"0.98\"/></g><g class=\"dsh-pitwall-sico-ne-wait-r\"><path d=\"M10.45 4.5V11.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.13\"/><path d=\"M10.45 4.5V11.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.28\"/><path d=\"M10.45 4.5V11.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.96\"/><path d=\"M10.45 4.5V11.5\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.5700000000000001\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.94\"/><circle cx=\"10.45\" cy=\"4.5\" r=\"1.8199999999999998\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"10.45\" cy=\"4.5\" r=\"1.17\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"10.45\" cy=\"4.5\" r=\"0.62\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"10.45\" cy=\"11.5\" r=\"1.8199999999999998\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"10.45\" cy=\"11.5\" r=\"1.17\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"10.45\" cy=\"11.5\" r=\"0.62\" fill=\"#ffffff\" opacity=\"0.98\"/></g><path d=\"M7.9 3.4V12.6\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.35\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.25\"/></g></svg>",
        fail: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-neon-base\" x1=\"2\" y1=\"1.2\" x2=\"13.4\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#1d2432\" stop-opacity=\"0.99\"/><stop offset=\"0.46\" stop-color=\"#0d131e\" stop-opacity=\"0.99\"/><stop offset=\"1\" stop-color=\"#05070c\" stop-opacity=\"0.99\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-neon-hi\" x1=\"2.2\" y1=\"1.2\" x2=\"8\" y2=\"9\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.26\"/><stop offset=\"0.35\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-neon-halo\" cx=\"8\" cy=\"8\" r=\"7.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"0.34\"/><stop offset=\"0.55\" stop-color=\"currentColor\" stop-opacity=\"0.12\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-neon-rim\" x1=\"2\" y1=\"1.2\" x2=\"14\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.3\"/><stop offset=\"0.4\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.2\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-neon-clip\"><path d=\"M5.2 1.55H10.8L14.45 5.2V10.8L10.8 14.45H5.2L1.55 10.8V5.2Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><path d=\"M5.2 1.55H10.8L14.45 5.2V10.8L10.8 14.45H5.2L1.55 10.8V5.2Z\" fill=\"url(#pw-sico-__UID__-neon-base)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-neon-rim)\" stroke-width=\"0.5\"/><g clip-path=\"url(#pw-sico-__UID__-neon-clip)\"><path d=\"M5.2 1.55H10.8L14.45 5.2V10.8L10.8 14.45H5.2L1.55 10.8V5.2Z\" fill=\"url(#pw-sico-__UID__-neon-halo)\" opacity=\"1\"/><path d=\"M5.2 1.55H10.8L14.45 5.2V10.8L10.8 14.45H5.2L1.55 10.8V5.2Z\" fill=\"url(#pw-sico-__UID__-neon-hi)\" opacity=\"1\"/><path d=\"M3.15 3.1Q4.0 2.1 5.5 1.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g><g class=\"dsh-pitwall-sico-ne-fail-body\"><path d=\"M5.15 5.15L10.85 10.85M10.85 5.15L5.15 10.85\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.13\"/><path d=\"M5.15 5.15L10.85 10.85M10.85 5.15L5.15 10.85\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.28\"/><path d=\"M5.15 5.15L10.85 10.85M10.85 5.15L5.15 10.85\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.55\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.96\"/><path d=\"M5.15 5.15L10.85 10.85M10.85 5.15L5.15 10.85\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.5890000000000001\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.94\"/><circle cx=\"5.15\" cy=\"5.15\" r=\"1.72\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"5.15\" cy=\"5.15\" r=\"1.07\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"5.15\" cy=\"5.15\" r=\"0.52\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"10.85\" cy=\"5.15\" r=\"1.72\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"10.85\" cy=\"5.15\" r=\"1.07\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"10.85\" cy=\"5.15\" r=\"0.52\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"5.15\" cy=\"10.85\" r=\"1.72\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"5.15\" cy=\"10.85\" r=\"1.07\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"5.15\" cy=\"10.85\" r=\"0.52\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"10.85\" cy=\"10.85\" r=\"1.72\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"10.85\" cy=\"10.85\" r=\"1.07\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"10.85\" cy=\"10.85\" r=\"0.52\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"8\" cy=\"8\" r=\"0.55\" fill=\"#ffffff\" opacity=\"0.75\"/><g class=\"dsh-pitwall-sico-ne-spark\" opacity=\"0\"><circle cx=\"3.3\" cy=\"3.6\" r=\"0.42\" fill=\"#ffffff\" opacity=\"0.9\"/><circle cx=\"12.5\" cy=\"11.9\" r=\"0.34\" fill=\"#ffffff\" opacity=\"0.85\"/><circle cx=\"4\" cy=\"11.6\" r=\"0.3\" fill=\"#ffffff\" opacity=\"0.8\"/></g></g></g></svg>",
        done: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-neon-base\" x1=\"2\" y1=\"1.2\" x2=\"13.4\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#1d2432\" stop-opacity=\"0.99\"/><stop offset=\"0.46\" stop-color=\"#0d131e\" stop-opacity=\"0.99\"/><stop offset=\"1\" stop-color=\"#05070c\" stop-opacity=\"0.99\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-neon-hi\" x1=\"2.2\" y1=\"1.2\" x2=\"8\" y2=\"9\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.26\"/><stop offset=\"0.35\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-neon-halo\" cx=\"8\" cy=\"8\" r=\"7.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"0.34\"/><stop offset=\"0.55\" stop-color=\"currentColor\" stop-opacity=\"0.12\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-neon-rim\" x1=\"2\" y1=\"1.2\" x2=\"14\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.3\"/><stop offset=\"0.4\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.2\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-neon-clip\"><path d=\"M5.2 1.6H10.8C12.8 1.6 14.4 3.2 14.4 5.2V10.8C14.4 12.8 12.8 14.4 10.8 14.4H5.2C3.2 14.4 1.6 12.8 1.6 10.8V5.2C1.6 3.2 3.2 1.6 5.2 1.6Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g><path d=\"M5.2 1.6H10.8C12.8 1.6 14.4 3.2 14.4 5.2V10.8C14.4 12.8 12.8 14.4 10.8 14.4H5.2C3.2 14.4 1.6 12.8 1.6 10.8V5.2C1.6 3.2 3.2 1.6 5.2 1.6Z\" fill=\"url(#pw-sico-__UID__-neon-base)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-neon-rim)\" stroke-width=\"0.5\"/><g clip-path=\"url(#pw-sico-__UID__-neon-clip)\"><path d=\"M5.2 1.6H10.8C12.8 1.6 14.4 3.2 14.4 5.2V10.8C14.4 12.8 12.8 14.4 10.8 14.4H5.2C3.2 14.4 1.6 12.8 1.6 10.8V5.2C1.6 3.2 3.2 1.6 5.2 1.6Z\" fill=\"url(#pw-sico-__UID__-neon-halo)\" opacity=\"1\"/><path d=\"M5.2 1.6H10.8C12.8 1.6 14.4 3.2 14.4 5.2V10.8C14.4 12.8 12.8 14.4 10.8 14.4H5.2C3.2 14.4 1.6 12.8 1.6 10.8V5.2C1.6 3.2 3.2 1.6 5.2 1.6Z\" fill=\"url(#pw-sico-__UID__-neon-hi)\" opacity=\"1\"/><path d=\"M3.15 3.1Q4.0 2.1 5.5 1.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g><g class=\"dsh-pitwall-sico-ne-done-burst\"><circle cx=\"8\" cy=\"8\" r=\"6.7\" fill=\"none\" opacity=\"0\" stroke=\"currentColor\" stroke-width=\"0.85\" class=\"dsh-pitwall-sico-ne-burst\"/></g><g class=\"dsh-pitwall-sico-ne-done-in\"><path d=\"M4.85 8.35L7.15 10.6L11.2 6.0\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.95\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.13\"/><path d=\"M4.85 8.35L7.15 10.6L11.2 6.0\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.28\"/><path d=\"M4.85 8.35L7.15 10.6L11.2 6.0\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.96\"/><path d=\"M4.85 8.35L7.15 10.6L11.2 6.0\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.665\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.94\"/><circle cx=\"4.85\" cy=\"8.35\" r=\"1.76\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"4.85\" cy=\"8.35\" r=\"1.11\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"4.85\" cy=\"8.35\" r=\"0.56\" fill=\"#ffffff\" opacity=\"0.98\"/><circle cx=\"11.2\" cy=\"6\" r=\"1.72\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"11.2\" cy=\"6\" r=\"1.07\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"11.2\" cy=\"6\" r=\"0.52\" fill=\"#ffffff\" opacity=\"0.98\"/><path d=\"M4.4 8.1L7.0 10.9\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.35\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.55\"/></g></g></svg>",
        idle: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><linearGradient id=\"pw-sico-__UID__-neon-base\" x1=\"2\" y1=\"1.2\" x2=\"13.4\" y2=\"14.8\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#1d2432\" stop-opacity=\"0.99\"/><stop offset=\"0.46\" stop-color=\"#0d131e\" stop-opacity=\"0.99\"/><stop offset=\"1\" stop-color=\"#05070c\" stop-opacity=\"0.99\"/></linearGradient><linearGradient id=\"pw-sico-__UID__-neon-hi\" x1=\"2.2\" y1=\"1.2\" x2=\"8\" y2=\"9\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.26\"/><stop offset=\"0.35\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"#ffffff\" stop-opacity=\"0\"/></linearGradient><radialGradient id=\"pw-sico-__UID__-neon-halo\" cx=\"8\" cy=\"8\" r=\"7.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\"0.34\"/><stop offset=\"0.55\" stop-color=\"currentColor\" stop-opacity=\"0.12\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><linearGradient id=\"pw-sico-__UID__-neon-rim\" x1=\"2\" y1=\"1.2\" x2=\"14\" y2=\"14.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#ffffff\" stop-opacity=\"0.3\"/><stop offset=\"0.4\" stop-color=\"#ffffff\" stop-opacity=\"0.06\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0.2\"/></linearGradient></defs><defs><clipPath id=\"pw-sico-__UID__-neon-clip\"><path d=\"M4.5 4.55H11.5C13.5 4.55 14.55 5.75 14.55 8C14.55 10.25 13.5 11.45 11.5 11.45H4.5C2.5 11.45 1.45 10.25 1.45 8C1.45 5.75 2.5 4.55 4.5 4.55Z\" fill=\"#ffffff\" opacity=\"1\"/></clipPath></defs><g class=\"dsh-pitwall-sico-ne-idle-breathe\"><path d=\"M4.5 4.55H11.5C13.5 4.55 14.55 5.75 14.55 8C14.55 10.25 13.5 11.45 11.5 11.45H4.5C2.5 11.45 1.45 10.25 1.45 8C1.45 5.75 2.5 4.55 4.5 4.55Z\" fill=\"url(#pw-sico-__UID__-neon-base)\" opacity=\"1\" stroke=\"url(#pw-sico-__UID__-neon-rim)\" stroke-width=\"0.5\"/><g clip-path=\"url(#pw-sico-__UID__-neon-clip)\"><path d=\"M4.5 4.55H11.5C13.5 4.55 14.55 5.75 14.55 8C14.55 10.25 13.5 11.45 11.5 11.45H4.5C2.5 11.45 1.45 10.25 1.45 8C1.45 5.75 2.5 4.55 4.5 4.55Z\" fill=\"url(#pw-sico-__UID__-neon-halo)\" opacity=\"1\"/><path d=\"M4.5 4.55H11.5C13.5 4.55 14.55 5.75 14.55 8C14.55 10.25 13.5 11.45 11.5 11.45H4.5C2.5 11.45 1.45 10.25 1.45 8C1.45 5.75 2.5 4.55 4.5 4.55Z\" fill=\"url(#pw-sico-__UID__-neon-hi)\" opacity=\"1\"/><path d=\"M3.15 3.1Q4.0 2.1 5.5 1.7\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.42\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.5\"/></g><g class=\"dsh-pitwall-sico-ne-idle-star\"><path d=\"M6.35 5.95A2.85 2.85 0 1 0 9.55 10.15A2.3 2.3 0 1 1 6.35 5.95Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.13\"/><path d=\"M6.35 5.95A2.85 2.85 0 1 0 9.55 10.15A2.3 2.3 0 1 1 6.35 5.95Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.35\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.28\"/><path d=\"M6.35 5.95A2.85 2.85 0 1 0 9.55 10.15A2.3 2.3 0 1 1 6.35 5.95Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.96\"/><path d=\"M6.35 5.95A2.85 2.85 0 1 0 9.55 10.15A2.3 2.3 0 1 1 6.35 5.95Z\" fill=\"none\" stroke=\"#ffffff\" stroke-width=\"0.49400000000000005\" stroke-linecap=\"round\" stroke-linejoin=\"round\" opacity=\"0.94\"/><circle cx=\"11.25\" cy=\"6.6\" r=\"1.6199999999999999\" fill=\"currentColor\" opacity=\"0.16\"/><circle cx=\"11.25\" cy=\"6.6\" r=\"0.97\" fill=\"#ffffff\" opacity=\"0.25\"/><circle cx=\"11.25\" cy=\"6.6\" r=\"0.42\" fill=\"#ffffff\" opacity=\"0.98\"/></g></g></svg>",
      },
      halo: {
        run: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-ha-halo\" cx=\"8\" cy=\"8\" r=\"7.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\".40\"/><stop offset=\".45\" stop-color=\"currentColor\" stop-opacity=\".16\"/><stop offset=\".8\" stop-color=\"currentColor\" stop-opacity=\".04\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><radialGradient id=\"pw-sico-__UID__-ha-warm\" cx=\"8\" cy=\"8\" r=\"6.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fddabe\" stop-opacity=\".58\"/><stop offset=\".5\" stop-color=\"#f2c29a\" stop-opacity=\".22\"/><stop offset=\"1\" stop-color=\"#f2c29a\" stop-opacity=\"0\"/></radialGradient></defs><circle cx=\"8\" cy=\"8\" r=\"7.6\" fill=\"url(#pw-sico-__UID__-ha-halo)\"/><circle cx=\"8\" cy=\"8\" r=\"6.2\" fill=\"url(#pw-sico-__UID__-ha-warm)\" opacity=\".8\"/><circle class=\"dsh-pitwall-sico-full-orbit\" cx=\"8\" cy=\"8\" r=\"7.4\" stroke=\"currentColor\" stroke-width=\".8\" stroke-linecap=\"round\" stroke-dasharray=\"1.2 2.6\" opacity=\"0\"/><g class=\"dsh-pitwall-sico-run-spin\"><circle cx=\"8\" cy=\"8\" r=\"6\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-dasharray=\"25.1 12.6\" transform=\"rotate(-90 8 8)\"/><circle cx=\"8\" cy=\"8\" r=\"3.9\" stroke=\"currentColor\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-dasharray=\".1 3.98\" opacity=\".7\"/><path class=\"dsh-pitwall-sico-run-trail\" d=\"M3.76 3.76A6 6 0 0 1 8 2\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path class=\"dsh-pitwall-sico-run-trail\" d=\"M3.1 4.6A6 6 0 0 1 6.6 2.3\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"6.6\" cy=\"2.9\" r=\".9\" fill=\"currentColor\" opacity=\".55\"/><circle cx=\"8\" cy=\"2\" r=\"1.7\" fill=\"currentColor\"/><circle cx=\"8\" cy=\"2\" r=\".8\" fill=\"#fddabe\" opacity=\".95\"/></g></svg>",
        wait: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-ha-halo\" cx=\"8\" cy=\"8\" r=\"7.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\".40\"/><stop offset=\".45\" stop-color=\"currentColor\" stop-opacity=\".16\"/><stop offset=\".8\" stop-color=\"currentColor\" stop-opacity=\".04\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><radialGradient id=\"pw-sico-__UID__-ha-warm\" cx=\"8\" cy=\"8\" r=\"6.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fddabe\" stop-opacity=\".58\"/><stop offset=\".5\" stop-color=\"#f2c29a\" stop-opacity=\".22\"/><stop offset=\"1\" stop-color=\"#f2c29a\" stop-opacity=\"0\"/></radialGradient></defs><g class=\"dsh-pitwall-sico-ha-wait\"><circle cx=\"8\" cy=\"8\" r=\"7.6\" fill=\"url(#pw-sico-__UID__-ha-halo)\"/><circle cx=\"8\" cy=\"8\" r=\"6.2\" fill=\"url(#pw-sico-__UID__-ha-warm)\" opacity=\".8\"/><g class=\"dsh-pitwall-sico-ha-wait-ring\"><circle cx=\"8\" cy=\"8\" r=\"7\" stroke=\"currentColor\" stroke-width=\"1.3\" stroke-linecap=\"round\" stroke-dasharray=\".1 5.42\" opacity=\".65\"/></g><g fill=\"currentColor\" fill-opacity=\".5\"><circle cx=\"12.3\" cy=\"8\" r=\"1.6\"/><circle cx=\"10.15\" cy=\"11.72\" r=\"1.6\"/><circle cx=\"5.85\" cy=\"11.72\" r=\"1.6\"/><circle cx=\"3.7\" cy=\"8\" r=\"1.6\"/><circle cx=\"5.85\" cy=\"4.28\" r=\"1.6\"/><circle cx=\"10.15\" cy=\"4.28\" r=\"1.6\"/></g><circle cx=\"8\" cy=\"8\" r=\"1.6\" fill=\"currentColor\"/><circle cx=\"8\" cy=\"8\" r=\".8\" fill=\"#fddabe\" opacity=\".95\"/></g></svg>",
        fail: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-ha-halo\" cx=\"8\" cy=\"8\" r=\"7.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\".40\"/><stop offset=\".45\" stop-color=\"currentColor\" stop-opacity=\".16\"/><stop offset=\".8\" stop-color=\"currentColor\" stop-opacity=\".04\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><radialGradient id=\"pw-sico-__UID__-ha-warm\" cx=\"8\" cy=\"8\" r=\"6.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fddabe\" stop-opacity=\".58\"/><stop offset=\".5\" stop-color=\"#f2c29a\" stop-opacity=\".22\"/><stop offset=\"1\" stop-color=\"#f2c29a\" stop-opacity=\"0\"/></radialGradient></defs><g class=\"dsh-pitwall-sico-ha-fail\"><circle cx=\"8\" cy=\"8\" r=\"7.6\" fill=\"url(#pw-sico-__UID__-ha-halo)\"/><circle cx=\"8\" cy=\"8\" r=\"6.2\" fill=\"url(#pw-sico-__UID__-ha-warm)\" opacity=\".8\"/><circle cx=\"8\" cy=\"8\" r=\"6\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-dasharray=\"9.4 3.4 9.3 3.4 8.8 3.4\" transform=\"rotate(14 8 8)\"/><path d=\"M12.9 2.1L11.2 3.8L11.8 4.5L10.6 5.6\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M13 1.9L13.8 1.1M13.7 5.2L14.7 5.5\" stroke=\"currentColor\" stroke-width=\"1.2\" stroke-linecap=\"round\" opacity=\".9\"/></g></svg>",
        done: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-ha-halo\" cx=\"8\" cy=\"8\" r=\"7.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\".40\"/><stop offset=\".45\" stop-color=\"currentColor\" stop-opacity=\".16\"/><stop offset=\".8\" stop-color=\"currentColor\" stop-opacity=\".04\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><radialGradient id=\"pw-sico-__UID__-ha-warm\" cx=\"8\" cy=\"8\" r=\"6.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fddabe\" stop-opacity=\".58\"/><stop offset=\".5\" stop-color=\"#f2c29a\" stop-opacity=\".22\"/><stop offset=\"1\" stop-color=\"#f2c29a\" stop-opacity=\"0\"/></radialGradient></defs><circle cx=\"8\" cy=\"8\" r=\"7.6\" fill=\"url(#pw-sico-__UID__-ha-halo)\"/><circle cx=\"8\" cy=\"8\" r=\"6.2\" fill=\"url(#pw-sico-__UID__-ha-warm)\" opacity=\".8\"/><g class=\"dsh-pitwall-sico-ha-done-aura\" opacity=\".8\"><circle cx=\"8\" cy=\"8\" r=\"7.2\" fill=\"url(#pw-sico-__UID__-ha-warm)\"/></g><g class=\"dsh-pitwall-sico-done-burst\" opacity=\"0\"><circle cx=\"8\" cy=\"8\" r=\"7.2\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linecap=\"round\" stroke-dasharray=\".1 3.67\" opacity=\".85\"/><circle cx=\"8\" cy=\"8\" r=\"7\" fill=\"url(#pw-sico-__UID__-ha-warm)\" opacity=\".55\"/></g><g class=\"dsh-pitwall-sico-done-in\"><circle cx=\"8\" cy=\"8\" r=\"6\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-dasharray=\".1 4.61\"/><path d=\"M4.6 8.3L6.9 10.7L11.5 5.7\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"11.5\" cy=\"5.7\" r=\"1.4\" fill=\"#fddabe\" opacity=\".95\"/></g></svg>",
        idle: "<svg class=\"dsh-pitwall-sico-svg\" viewBox=\"0 0 16 16\" fill=\"none\" aria-hidden=\"true\" focusable=\"false\" data-uid=\"__UID__\" width=\"100%\" height=\"100%\" style=\"display:block;overflow:visible\"><defs><radialGradient id=\"pw-sico-__UID__-ha-halo\" cx=\"8\" cy=\"8\" r=\"7.6\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"currentColor\" stop-opacity=\".40\"/><stop offset=\".45\" stop-color=\"currentColor\" stop-opacity=\".16\"/><stop offset=\".8\" stop-color=\"currentColor\" stop-opacity=\".04\"/><stop offset=\"1\" stop-color=\"currentColor\" stop-opacity=\"0\"/></radialGradient><radialGradient id=\"pw-sico-__UID__-ha-warm\" cx=\"8\" cy=\"8\" r=\"6.2\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#fddabe\" stop-opacity=\".58\"/><stop offset=\".5\" stop-color=\"#f2c29a\" stop-opacity=\".22\"/><stop offset=\"1\" stop-color=\"#f2c29a\" stop-opacity=\"0\"/></radialGradient></defs><g class=\"dsh-pitwall-sico-ha-idle\"><circle cx=\"8\" cy=\"8\" r=\"7.6\" fill=\"url(#pw-sico-__UID__-ha-halo)\"/><circle cx=\"8\" cy=\"8\" r=\"6.2\" fill=\"url(#pw-sico-__UID__-ha-warm)\" opacity=\".8\"/><path d=\"M9.7 2.7C6.5 3.6 4.6 6.3 4.9 9.3C5.2 11.7 7.4 13.4 10.2 13.3C8.2 12 7.1 10.1 7.2 8.1C7.3 6 8.2 4.1 9.7 2.7Z\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" fill=\"currentColor\" fill-opacity=\".18\"/></g><g class=\"dsh-pitwall-sico-idle-drift\" opacity=\".55\"><g class=\"dsh-pitwall-sico-ha-idle-stars\"><path d=\"M12.6 3.2L13 3.7L13.5 4.1L13 4.5L12.6 5L12.2 4.5L11.7 4.1L12.2 3.7Z\" fill=\"currentColor\"/><path d=\"M13.3 7.9L13.55 8.35L14 8.6L13.55 8.85L13.3 9.3L13.05 8.85L12.6 8.6L13.05 8.35Z\" fill=\"currentColor\" opacity=\".85\"/><circle cx=\"12.2\" cy=\"11.2\" r=\".8\" fill=\"currentColor\" opacity=\".85\"/><circle cx=\"4.2\" cy=\"3.2\" r=\".75\" fill=\"currentColor\" opacity=\".8\"/><circle cx=\"14.2\" cy=\"13\" r=\".75\" fill=\"currentColor\" opacity=\".8\"/></g></g></svg>",
      },
    }
    // R276：SVG 内 id 必须唯一但原 id 可能含 . / : / Unicode；清洗会碰撞（a.b 与 ab → 同 id）。
    // 用逐 UTF-16 码元定长 4 位 hex 的可逆编码（数学上严格单射、零碰撞）：空串 'u0'，非空 'uh' + 每码元 4 位小写 hex。
    // 不保留按会话缓存的 HTML Map（key 含唯一 row.id，永不清理会随会话数驻留内存）；直接 replace 微秒级。
    function iconUid(raw) { const s = String(raw)
      if (s.length === 0) return 'u0'
      let out = 'uh'
      for (let i = 0; i < s.length; i += 1) out += s.charCodeAt(i).toString(16).padStart(4, '0')
      return out
    }
    // R300（icon-crisp）：图标盒原点整数对齐——.sico 绝对定位，实测 A 行 x=.5 / done 行 y=.5 / 紧凑行 y=.3125~.8125。
    // 不改 .dot / 行高 / 标题 x：用一个 rAF 批量读一次（getComputedStyle + rect），再批量写 --pw-sico-sx/sy 两个变量（CSS 里 left/top 加 var）。
    // crisp 修复：目标改按**设备像素**取整（DPR 1.25/1.5 下 CSS 整数仍落在半设备像素上）；DPR 变化（跨屏/系统缩放）时重吸；
    // 观察目标（row/card/sico）在元素卸载后扫除并 unobserve，不再泄漏。
    const iconSnapQueue = new Set()
    const iconSnapTargets = new Set()
    let iconSnapRaf = 0
    let iconSnapSweepRaf = 0
    let iconSnapDpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
    let iconSnapMql = null
    // R301（drag-smooth C8）：把「重吸」限定在给定根内（本面板卡片/节点），不再 document 全量扫。
    // 全局 iconSnapAll 只留给 window resize / DPR 变化这类真正全页场合。
    function iconSnapIn(root) { if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return
      const ns = root.querySelectorAll('.' + PREFIX + '-dot .' + PREFIX + '-sico')
      for (let i = 0; i < ns.length; i += 1) queueIconSnap(ns[i])
    }
    function iconSnapAll() { if (typeof document === 'undefined') return
      iconSnapIn(document)
    }
    function armIconSnapDpr() { if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
      if (iconSnapMql !== null && iconSnapMql.removeEventListener) iconSnapMql.removeEventListener('change', onIconSnapDpr)
      iconSnapMql = null
      try { iconSnapMql = window.matchMedia('(resolution: ' + iconSnapDpr + 'dppx)') } catch (_) { iconSnapMql = null; return }
      if (iconSnapMql !== null && iconSnapMql.addEventListener) iconSnapMql.addEventListener('change', onIconSnapDpr)
    }
    function onIconSnapDpr() { const d = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
      if (d === iconSnapDpr) return
      iconSnapDpr = d
      armIconSnapDpr()
      iconSnapAll()
    }
    function flushIconSnap() { iconSnapRaf = 0
      const dprNow = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
      if (dprNow !== iconSnapDpr) { iconSnapDpr = dprNow
        armIconSnapDpr()
        iconSnapAll() }
      const d = Math.min(4, dprNow)
      const list = Array.from(iconSnapQueue)
      iconSnapQueue.clear()
      const todo = []
      for (const el of list) { if (!el || !el.isConnected || el.offsetParent === null) continue
        const dot = el.parentElement
        if (!dot || !dot.classList || !dot.classList.contains(PREFIX + '-dot')) continue
        const dr = dot.getBoundingClientRect()
        if (!dr.width || !dr.height) continue
        const ax = dr.width / (dot.offsetWidth || 1)
        const ay = dr.height / (dot.offsetHeight || 1)
        const rect = el.getBoundingClientRect()
        if (!rect.width || !rect.height) continue
        const sx = parseFloat(el.style.getPropertyValue('--pw-sico-sx')) || 0
        const sy = parseFloat(el.style.getPropertyValue('--pw-sico-sy')) || 0
        const x0 = rect.left + rect.width / 2 - el.offsetWidth * ax / 2
        const y0 = rect.top + rect.height / 2 - el.offsetHeight * ay / 2
        const tx = Math.round(x0 * d) / d
        const ty = Math.round(y0 * d) / d
        todo.push([el, sx + (tx - x0) / ax, sy + (ty - y0) / ay])
      }
      for (const t of todo) { t[0].style.setProperty('--pw-sico-sx', t[1].toFixed(3) + 'px'); t[0].style.setProperty('--pw-sico-sy', t[2].toFixed(3) + 'px') }
    }
    let iconSnapRO = null
    let iconSnapIO = null
    function watchIconSnap(el) { if (!el || !el.getAttribute) return
      const row = el.closest ? el.closest('.' + PREFIX + '-row') : null
      const card = el.closest ? el.closest('.' + PREFIX + '-card') : null
      if (typeof ResizeObserver === 'function') {
        if (iconSnapRO === null) iconSnapRO = new ResizeObserver(function () { const ns = document.querySelectorAll('.' + PREFIX + '-dot .' + PREFIX + '-sico')
            for (let i = 0; i < ns.length; i += 1) queueIconSnap(ns[i]) })
        if (row) { iconSnapRO.observe(row); iconSnapTargets.add(row) }
        if (card) { iconSnapRO.observe(card); iconSnapTargets.add(card) }
      }
      // 视口外（content-visibility:auto 跳过的紧凑行）挂载时 offsetParent=null 吸不到 → 进视口时 IntersectionObserver 再吸一次
      if (typeof IntersectionObserver === 'function') { if (iconSnapIO === null) iconSnapIO = new IntersectionObserver(function (entries) { for (const e of entries) { if (e.isIntersecting) queueIconSnap(e.target) } })
        iconSnapIO.observe(el); iconSnapTargets.add(el) }
    }
    // crisp 修复：ref 的 null 分支（组件卸载 / key 重挂载）触发 rAF 扫除——只对已脱离文档的观察目标 unobserve。
    // 用 rAF 延迟是因为 React 卸载时 ref(null) 可能早于 DOM 节点真正移除；同一次渲染内的 ref 抖动（节点仍连接）不会误解除。
    function sweepIconSnapTargets() { iconSnapSweepRaf = 0
      for (const t of Array.from(iconSnapTargets)) { if (t && t.isConnected) continue
        if (iconSnapRO !== null) { try { iconSnapRO.unobserve(t) } catch (_) {} }
        if (iconSnapIO !== null) { try { iconSnapIO.unobserve(t) } catch (_) {} }
        iconSnapTargets.delete(t)
        iconSnapQueue.delete(t) }
      sweepIconLoopRows() }
    function scheduleIconSweep() { if (iconSnapSweepRaf) return
      if (typeof requestAnimationFrame !== 'function') { sweepIconSnapTargets(); return }
      iconSnapSweepRaf = requestAnimationFrame(sweepIconSnapTargets) }
    function queueIconSnap(el) { if (!el) { scheduleIconSweep(); return }
      watchIconSnap(el)
      iconSnapQueue.add(el)
      if (iconSnapRaf) return
      if (typeof requestAnimationFrame !== 'function') { flushIconSnap(); return }
      iconSnapRaf = requestAnimationFrame(flushIconSnap)
    }
    // crisp 修复：图标常驻循环的视口门控。只给视口内 / 临近视口（卡片滚动容器 rootMargin 160px）的已渲染行保留 data-iloop="1"；
    // 屏幕外摘掉 → CSS 里 [data-iloop="1"] 门控的无限循环停止（一次性 done-in/burst 不挂 data-iloop，摘/挂不会重播）。
    // full 档额外层（外轨/流光/闪烁）只给视口内前 3 条 run 行（data-ilfull="1"，由本管理器维护，React 不写该属性）。
    const iconLoopRows = new Set()
    const iconLoopVisible = new Set()
    let iconLoopIO = null
    let iconLoopRoot = null
    let iconLoopPublishRaf = 0
    function iconLoopPublish() { iconLoopPublishRaf = 0
      if (typeof document === 'undefined') return
      const vis = []
      for (const el of iconLoopVisible) { if (el && el.isConnected && iconLoopRows.has(el)) vis.push(el) }
      vis.sort(function (a, b) { return (a.compareDocumentPosition(b) & 4) ? -1 : 1 })
      const keep = new Set(vis)
      const full = new Set()
      let n = 0
      for (let i = 0; i < vis.length; i += 1) { const el = vis[i]
        if (el.getAttribute('data-iloop') !== '1') el.setAttribute('data-iloop', '1')
        if (el.getAttribute('data-phase') === 'run' && n < 3) { full.add(el); n += 1 } }
      for (const el of iconLoopRows) { if (keep.has(el)) continue
        if (el.getAttribute('data-iloop') !== null) el.removeAttribute('data-iloop')
        if (el.getAttribute('data-ilfull') !== null) el.removeAttribute('data-ilfull') }
      for (const el of iconLoopRows) { if (full.has(el)) { if (el.getAttribute('data-ilfull') !== '1') el.setAttribute('data-ilfull', '1') } else if (el.getAttribute('data-ilfull') !== null) el.removeAttribute('data-ilfull') }
    }
    function scheduleIconLoopPublish() { if (iconLoopPublishRaf) return
      if (typeof requestAnimationFrame !== 'function') { iconLoopPublish(); return }
      iconLoopPublishRaf = requestAnimationFrame(iconLoopPublish) }
    function watchIconLoopRow(el) { if (!el || !el.getAttribute || iconLoopRows.has(el)) return
      iconLoopRows.add(el)
      if (typeof IntersectionObserver !== 'function') { iconLoopVisible.add(el); scheduleIconLoopPublish(); return }
      // root 用卡片滚动容器（.pwp-body）：rootMargin 160px 在容器裁剪边缘外再留 ~3 行的余量，滚动时不闪；
      // 比窗口级 root 更精确——容器外的几百行不会被算进视口。
      const root = el.closest ? el.closest('.' + PREFIX + '-body') : null
      if (iconLoopIO === null || iconLoopRoot !== root || (root !== null && !root.isConnected)) {
        if (iconLoopIO !== null) { try { iconLoopIO.disconnect() } catch (_) {} }
        iconLoopRoot = root
        iconLoopIO = new IntersectionObserver(function (entries) {
          for (let i = 0; i < entries.length; i += 1) { const e = entries[i]
            if (e.isIntersecting) iconLoopVisible.add(e.target)
            else iconLoopVisible.delete(e.target) }
          scheduleIconLoopPublish() }, { root: root, rootMargin: '160px 0px 160px 0px', threshold: 0 })
        for (const r of iconLoopRows) { if (r && r.isConnected) iconLoopIO.observe(r) }
      }
      iconLoopIO.observe(el)
    }
    function sweepIconLoopRows() {
      for (const el of Array.from(iconLoopRows)) { if (el && el.isConnected) continue
        if (iconLoopIO !== null) { try { iconLoopIO.unobserve(el) } catch (_) {} }
        iconLoopVisible.delete(el)
        iconLoopRows.delete(el) }
      if (iconLoopRows.size > 0 || iconLoopVisible.size > 0) scheduleIconLoopPublish() }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', iconSnapAll)
      iconSnapDpr = window.devicePixelRatio || 1
      armIconSnapDpr()
      // CDP / 部分环境下 DPR 变化不发 resize 也不发 matchMedia change：低频兜底轮询（只读 devicePixelRatio，不摸 DOM）
      if (typeof window.setInterval === 'function') { window.setInterval(function () { const d = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
        if (d !== iconSnapDpr) onIconSnapDpr() }, 700) }
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') { const resnap = function (ev) { const t = ev && ev.target
        const row = t && t.closest ? t.closest('.' + PREFIX + '-row') : null
        const card = t && t.closest ? t.closest('.' + PREFIX + '-card') : null
        const node = t && t.closest ? t.closest('.' + PREFIX + '-node') : null
        // R301（drag-smooth C8）：只重吸本面板（行 → 卡片 → 节点）里的图标，不再以 document 兜底扫全页。
        const scope = row || card || node
        if (scope === null || scope === undefined) return
        const ns = scope.querySelectorAll('.' + PREFIX + '-sico')
        for (let i = 0; i < ns.length; i += 1) queueIconSnap(ns[i]) }
      document.addEventListener('animationend', resnap, true)
      document.addEventListener('transitionend', resnap, true) }
    function StatusIcon(props) { const style = props.iconStyle === 'glass' || props.iconStyle === 'clay' || props.iconStyle === 'neon' || props.iconStyle === 'halo' ? props.iconStyle : 'enamel'
      const eff = props.eff === 'wait' || props.eff === 'fail' || props.eff === 'done' || props.eff === 'idle' ? props.eff : 'run'
      const rawId = iconUid(props.uid === undefined || props.uid === null ? eff : props.uid)
      const size = style === 'glass' ? 18 : style === 'clay' ? 18 : style === 'halo' ? 16 : 17
      const csize = style === 'halo' ? 16 : 15
      const html = ICON_SVG[style][eff].replace(/__UID__/g, rawId)
      return h('span', { key: style + ':' + size, className: PREFIX + '-sico ' + PREFIX + '-sico-' + style, 'data-icon-style': style, 'aria-hidden': 'true', ref: queueIconSnap, style: { '--pw-ico': size + 'px', '--pw-ico-m': (-size / 2) + 'px', '--pw-ico-c': csize + 'px', '--pw-ico-cm': (-csize / 2) + 'px' }, dangerouslySetInnerHTML: { __html: html } })
    }
    function EcgLine(props) { return h('svg', { className: PREFIX + '-ecg', 'data-on': props.active ? '1' : undefined, width: 34, height: 14, viewBox: '0 0 44 14', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', }, h('path', { pathLength: 100, d: 'M0 8h9l2.5-6 3 12 3-9 2 3h5' }))
    }
    function FlipTok(props) { const text = props.text || ''
      const prevRef = React.useRef(text)
      const [, tick] = React.useState(0)
      React.useEffect(() => { prevRef.current = text
        const timer = window.setTimeout(() => tick((n) => n + 1), 460)
        return () => window.clearTimeout(timer)
      }, [text])
      const prev = prevRef.current
      if (props.on !== true) return h('span', { className: 'bio-fliptok' }, text)
      const chars = Array.from(text)
      const swapped = prev.length !== 0 && prev.length !== text.length
      return h('span', { className: 'bio-fliptok' + (swapped ? ' bio-fliptok-swap' : ''), 'aria-hidden': 'false' }, chars.map((ch, i) => { const old = prev[i]
          const changed = typeof old === 'string' && old !== ch && prev.length === text.length
          if (!changed) return h('span', { className: 'bio-fliptok-c', key: i }, ch)
          return h('span', { className: 'bio-fliptok-c bio-fliptok-anim', key: i }, h('span', { className: 'n' }, ch), h('span', { className: 'o' }, old), )
        }), )
    }
    // 每行一个：把 state.tl 收成 { pct, blocked }；pct<=0 直接 null（行不画条）
    function rowTlOf(state) { if (state === null || state === undefined || typeof state !== 'object') return null
      const tl = state.tl
      if (tl === null || tl === undefined || typeof tl !== 'object') return null
      const pct = typeof tl.pct === 'number' && Number.isFinite(tl.pct) && tl.pct > 0 ? (tl.pct > 100 ? 100 : tl.pct) : 0
      if (pct <= 0) return null
      return { pct: pct, blocked: tl.blocked === true }
    }
    // 行底 2px 条：只画完成段（--bio-mint）与阻塞段（--bio-rose），未完成部分全透明（不画轨道）。
    // absolute 定位在行内 bottom:0，行的 overflow:hidden + 圆角负责收口；不参与 flex、不改行高。
    function RowTl(props) { const tl = props.tl
      if (tl === null || tl === undefined) return null
      const blk = tl.blocked === true && tl.pct < 100 ? Math.min(TL_BLOCK_W, 100 - tl.pct) : 0
      return h('div', { className: PREFIX + '-rowtl', 'aria-hidden': 'true', 'data-tl': String(Math.round(tl.pct)) + (tl.blocked === true ? 'b' : '') },
        h('i', { key: 'tl-done', style: { width: tl.pct + '%', background: 'var(--bio-mint,var(--dsw-alias-brand-primary,#1476ff))' } }),
        blk > 0 ? h('i', { key: 'tl-blocked', style: { width: blk + '%', background: 'var(--bio-rose,var(--dsw-alias-state-error-primary,#e5484d))' } }) : null)
    }
    function Row(props) { const { row, t, onOpen, tabIndex, registerRow, loading, onMenu, beam, unread, avatar, flip, fx , narrow, compactW, compactRow, loopFx, kidsOpen, onToggleKids, remind, remindPulse, whaleState, iconStyle, iconLoop } = props
      const state = row.state !== undefined && row.state !== null ? row.state : null
      const prov = providerOf(state)
      const pi = (row.status !== undefined && row.status !== null) ? row.status.pendingInteraction : undefined
      const canAnswer = pi !== undefined && pi !== null && pi.kind === 'approval'
        && pi.answerable === true && typeof pi.answer === 'function'
      const [answered, setAnswered] = React.useState(false)
      const answeredRef = React.useRef(false)
      const piKey = pi !== undefined && pi !== null
        ? (typeof pi.key === 'string' ? pi.key : (typeof pi.callId === 'string' ? pi.callId : ''))
        : ''
      React.useEffect(() => { answeredRef.current = false
        setAnswered(false)
      }, [piKey])
      const answerApproval = (id, outcome) => { if (answeredRef.current) return
        if (pi === undefined || pi === null || typeof pi.answer !== 'function') return
        answeredRef.current = true
        setAnswered(true)
        try { const p = pi.answer(outcome)
          if (p !== undefined && p !== null && typeof p.then === 'function') { p.catch(() => { answeredRef.current = false; setAnswered(false) })
          }
        } catch (_) { answeredRef.current = false; setAnswered(false) }
      }
      const canStop = row.phase === 'run' && CANCEL_AVAILABLE === true
      const [stopping, setStopping] = React.useState(false)
      const [stopArmed, setStopArmed] = React.useState(false)
      const stopArmTimer = React.useRef(0)
      const stopTimerRef = React.useRef(0)
      React.useEffect(() => () => { if (stopTimerRef.current !== 0) { try { window.clearTimeout(stopTimerRef.current) } catch (_) {}
          stopTimerRef.current = 0
        }
      }, [])
      React.useEffect(() => { if (stopping && row.phase !== 'run') setStopping(false)
      }, [stopping, row.phase])
      React.useEffect(() => () => { if (stopArmTimer.current !== 0) { try { window.clearTimeout(stopArmTimer.current) } catch (_) {} }
      }, [])
      React.useEffect(() => { if (row.phase !== 'run') setStopArmed(false) }, [row.phase])
      const [stopError, setStopError] = React.useState('')
      const stopErrTimer = React.useRef(0)
      React.useEffect(() => () => { if (stopErrTimer.current !== 0) { try { window.clearTimeout(stopErrTimer.current) } catch (_) {} }
      }, [])
      const askStop = () => { if (!canStop || stopping) return
        if (!stopArmed) { setStopArmed(true)
          if (stopArmTimer.current !== 0) { try { window.clearTimeout(stopArmTimer.current) } catch (_) {} }
          stopArmTimer.current = window.setTimeout(() => { stopArmTimer.current = 0; setStopArmed(false) }, 3000)
          return
        }
        setStopArmed(false)
        if (stopArmTimer.current !== 0) { try { window.clearTimeout(stopArmTimer.current) } catch (_) {} ; stopArmTimer.current = 0 }
        setStopping(true)
        if (stopTimerRef.current !== 0) { try { window.clearTimeout(stopTimerRef.current) } catch (_) {}
          stopTimerRef.current = 0
        }
        stopTimerRef.current = window.setTimeout(() => { stopTimerRef.current = 0
          setStopping(false)
          setStopError(t('stopTimeout'))
          if (stopErrTimer.current !== 0) { try { window.clearTimeout(stopErrTimer.current) } catch (_) {} }
          stopErrTimer.current = window.setTimeout(() => { stopErrTimer.current = 0
            setStopError('')
          }, 4000)
        }, 12000)
        try { const url = new URL('plugin/dsh-pitwall/cancel', new URL('./', document.baseURI)).toString()
          const p = window.fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: row.id }), })
          if (p !== undefined && p !== null && typeof p.then === 'function') { p.then((res) => (res !== undefined && res !== null && res.ok ? res.json() : null))
              .then((out) => { const failed = out === null || out === undefined || out.ok !== true || out.accepted !== true
                if (failed) { setStopping(false)
                  setStopError(t('stopFailed'))
                  if (stopErrTimer.current !== 0) { try { window.clearTimeout(stopErrTimer.current) } catch (_) {} }
                  stopErrTimer.current = window.setTimeout(() => { stopErrTimer.current = 0
                    setStopError('')
                  }, 4000)
                }
              })
              .catch(() => { setStopping(false) })
          } else { setStopping(false)
          }
        } catch (_) { setStopping(false)
        }
      }
      const _groupWaitMs = row.subCounts !== null && row.subCounts !== undefined
        && typeof row.subCounts.groupWaitMs === 'number' ? row.subCounts.groupWaitMs : 0
      const _selfWait = row.phase === 'wait' || row.phase === 'fail'
      const _waitMsForAge = _selfWait
        ? row.waitMs
        : (_groupWaitMs > 0 ? _groupWaitMs : -1)
      const _effWaitPhase = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
      const waitAge = (_effWaitPhase === 'wait' || _effWaitPhase === 'fail') && _waitMsForAge >= 0
        ? waitAgeLabel(_waitMsForAge)
        : ''
      const waitedLong = (_effWaitPhase === 'wait' || _effWaitPhase === 'fail') && _waitMsForAge >= 30 * 60000
      const eff = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
      const doneFresh = eff === 'done' && row.waitMs <= 90000 && fx !== 'off'
      // 本地记忆恢复的未读达成/中止行：挂载时重播一遍既有庆祝层（独立 key、不碰 data-fresh，轮询重渲染不重播）。
      const reviveFresh = (row.restoredKind === 'done' || row.restoredKind === 'abort') && !doneFresh && fx !== 'off'
      const settleTokens = (() => { if (state === null || state.last === undefined || state.last === null) return 0
        const b = state.last.buckets
        if (b === null || b === undefined) return 0
        const sum = (b.uncachedInputTokens || 0) + (b.outputTokens || 0) + (b.cacheReadTokens || 0) + (b.cacheWriteTokens || 0)
        return sum > 0 ? sum : 0
      })()
      const settleFresh = eff === 'done' && row.waitMs <= 90000 && settleTokens > 0
      const settleTotal = state !== null && state !== undefined && typeof state.total === 'number' ? state.total : 0
      const settleShare = settleTotal > settleTokens && settleTokens > 0
        ? Math.round((settleTokens / settleTotal) * 100)
        : 0
      const showSettle = settleFresh
      const settleInUltra = settleFresh && doneFresh
      const doneUnread = eff === 'done' && row.unread === true
      const remindKind = remind === 'done' || remind === 'wait' || remind === 'fail' ? remind : ''
      const remindTitle = remindKind === 'done' ? t('remindDone') : remindKind === 'wait' ? t('remindWait') : remindKind === 'fail' ? t('remindFail') : ''
      const remindShort = remindKind === 'done' ? t('remindBadgeDone') : remindKind === 'wait' || remindKind === 'fail' ? t('remindBadgeNeed') : ''
      const baseTagRaw = eff === 'wait'
        ? waitLabel(row.status !== undefined && row.status.pendingInteraction !== undefined
          ? row.status.pendingInteraction.kind
          : undefined, t)
        : eff === 'fail' ? t('fail')
          : eff === 'run' ? t('running')
            : eff === 'done' ? t('done') : row.time
      const baseTag = (function () { let bw = 0
        let out = ''
        for (let ci = 0; ci < baseTagRaw.length; ci += 1) { const w1 = baseTagRaw.charCodeAt(ci) > 0x2e80 ? 2 : 1
          if (bw + w1 > 8) return out + '…'
          bw += w1
          out += baseTagRaw[ci]
        }
        return out
      })()
      const tag = waitAge === '' ? baseTag : baseTag + ' · ' + waitAge
      const shownTag = row.demo === true ? t('demoTag') + ' ' + tag : tag
      const activity = activityOf(state, Date.now())
      const activityLabel = activity.kind === 'none'
        ? ''
        : (activity.kind === 'active' ? t('actActive')
          : activity.kind === 'tools' ? t('actTools') + (activity.count > 1 ? ' ×' + activity.count : '')
            : activity.kind === 'streaming' ? t('actStreaming') : t('actThinking'))
          + (activity.ms >= 1000 ? ' ' + fmtSpan(activity.ms) : '')
      const subParts = []
      const lastEvent = (function () { const ev = row.events
        if (!Array.isArray(ev) || ev.length === 0) return ''
        for (let k = ev.length - 1; k >= 0; k -= 1) { const e = ev[k]
          if (e === null || e === undefined) continue
          const txt = typeof e.text === 'string' ? e.text : ''
          if (txt === '') continue
          const t = typeof e.t === 'number' ? e.t : 0
          const mark = e.kind === 'error' ? '⚠ ' : (e.kind === 'end' ? '✓ ' : '↻ ')
          if (t === 0) return mark + txt
          const d = new Date(t)
          const hh = String(d.getHours()).padStart(2, '0')
          const mm = String(d.getMinutes()).padStart(2, '0')
          return mark + hh + ':' + mm + ' ' + txt
        }
        return ''
      })()
      if (typeof row.hlKey === 'string' && row.hlKey !== '') { const key = row.hlKey.toLowerCase().replace(/^@(?:pin|done)(?:\s+|$)/, '').trim()
        const keyTerms = key === '' ? [] : key.split(/\s+/).filter(Boolean)
        const allKeyIn = (low) => keyTerms.length > 0 && keyTerms.every((word) => low.indexOf(word) >= 0)
        const titleLow = typeof row.title === 'string' ? row.title.toLowerCase() : ''
        if (!allKeyIn(titleLow)) { const cwdLow = typeof row.cwd === 'string' ? row.cwd.toLowerCase() : ''
          const idLow = typeof row.id === 'string' ? row.id.toLowerCase() : ''
          if (allKeyIn(cwdLow)) { const parts = String(row.cwd).split(/[\\/]/).filter(Boolean)
            subParts.push({ text: t('hitCwd') + ' ' + parts.slice(-2).join('/'), tone: 'idhit' })
          } else if (allKeyIn(idLow)) { subParts.push({ text: t('hitId') + ' ' + String(row.id).slice(0, 8), tone: 'idhit' })
          } else { const git = row.state !== null && row.state !== undefined ? row.state.git : null
            const branch = git !== null && git !== undefined && typeof git.branch === 'string' ? git.branch : ''
            if (branch !== '' && allKeyIn(branch.toLowerCase())) { subParts.push({ text: t('hitBranch') + ' ' + branch, tone: 'idhit' })
            }
          }
        }
      }
      if (row.phase === 'wait' && row.status !== undefined && row.status !== null
        && row.status.pendingInteraction !== undefined && row.status.pendingInteraction !== null) { const detail = waitDetail(row.status.pendingInteraction, t)
        if (detail !== '') { subParts.push({ text: detail, tone: row.status.pendingInteraction.kind === 'approval' ? 'bad' : 'warn' })
        }
      }
        if (row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0) { const sc = row.subCounts
          const nWait = typeof sc.waiting === 'number' ? sc.waiting : 0
          const nDone = typeof sc.done === 'number' ? sc.done : 0
          const bits = []
          if (nWait > 0) bits.push(nWait + ' 等')
          if (sc.running > 0) bits.push(sc.running + ' 跑')
          if (sc.failed > 0) bits.push(sc.failed + ' 败')
          if (nDone > 0 && bits.length === 0) bits.push(nDone + ' 成')
          const nUnknown = typeof sc.unknown === 'number' ? sc.unknown : 0
          if (nUnknown > 0 && bits.length === 0) bits.push(nUnknown + ' ?')
          if (bits.length > 0) { subParts.push({ must: nWait > 0, text: bits.join('·'), tone: (nWait > 0 || sc.failed > 0 || sc.running > 0) ? 'warn' : 'idle' })
          }
        }
        if (lastEvent !== '') subParts.push({ text: lastEvent, tone: 'idle' })
      if (row.phase === 'wait' && baseTag !== '') { subParts.push({ id: 'basetag', must: true, text: baseTag, tone: row.status !== undefined && row.status.pendingInteraction !== undefined
          && row.status.pendingInteraction !== null && row.status.pendingInteraction.kind === 'approval' ? 'bad' : 'warn' })
      }
      if (waitAge !== '') { subParts.push({ must: true, text: '等了' + waitAge, tone: waitedLong ? 'bad' : 'warn' })
      }
      if (row.demo === true) subParts.push({ text: t('demoTag'), tone: 'demo' })
      const verdict = verdictOf(state)
      if (verdict.kind === 'errored') { subParts.push({ text: verdict.code !== '' ? t('vErrored') + ' ' + verdict.code : t('vErrored'), tone: 'bad' })
      } else if (verdict.kind === 'aborted') { subParts.push({ text: t('vAborted'), tone: 'warn' })
      } else if (verdict.kind === 'interrupted') { subParts.push({ text: t('vInterrupted'), tone: 'warn' })
      } else if (row.restoredKind === 'abort' && eff === 'done') { subParts.push({ text: row.restoredV === 'interrupted' ? t('vInterrupted') : t('vAborted'), tone: 'warn' })
      }
      if (activityLabel !== '') { subParts.push({ text: activityLabel, tone: activity.kind === 'stalled' ? 'warn' : '' })
      }
      const busyNow = state !== null && state.todos !== null && state.todos !== undefined
        && typeof state.todos.current === 'string' && state.todos.current !== ''
      if (busyNow) { subParts.push({ text: state.todos.current, tone: '' })
      }
      const g = state !== null ? state.git : null
      const wt = g !== null && g !== undefined && typeof g.worktree === 'string' ? g.worktree : ''
      let usedLen = 0
      for (let sp = 0; sp < subParts.length; sp += 1) { const tx = subParts[sp] !== undefined && subParts[sp] !== null && typeof subParts[sp].text === 'string' ? subParts[sp].text : ''
        for (let ci = 0; ci < tx.length; ci += 1) usedLen += tx.charCodeAt(ci) > 0x2e80 ? 2 : 1
      }
      const roomForCwd = usedLen <= 16
      if (wt !== '') { if (roomForCwd) subParts.push({ text: '⑂' + wt, tone: '' })
      } else { const tail = roomForCwd ? tailOf(row.cwd) : ''
        if (tail !== '') subParts.push({ text: tail, tone: '' })
        if (g !== null && g !== undefined && typeof g.branch === 'string' && g.branch !== '') { subParts.push({ text: g.branch, tone: '' })
        }
      }
      if (state !== null && state.plan === true) subParts.push({ text: t('planTag'), tone: '' })
      if (state !== null && state.todos !== null && state.todos !== undefined) { subParts.push({ text: progressGlyph(state.todos.done, state.todos.total) + ' ' + state.todos.done + '/' + state.todos.total, tone: state.todos.done >= state.todos.total ? 'done' : '', })
      }
      const ranked = subParts.slice().sort((a, b) => { const wa = a !== null && a !== undefined && typeof a.tone === 'string' && a.tone !== '' ? 0 : 1
        const wb = b !== null && b !== undefined && typeof b.tone === 'string' && b.tone !== '' ? 0 : 1
        return wa - wb
      })
      const SUB_BUDGET = 30
      const subW = (s) => { let w = 0
        for (let ci = 0; ci < s.length; ci += 1) w += s.charCodeAt(ci) > 0x2e80 ? 2 : 1
        return w
      }
      let mustW = 0
      for (let mi = 0; mi < ranked.length; mi += 1) { if (ranked[mi].must !== true) continue
        mustW += subW(ranked[mi].text) + 3
      }
      const detailBudget = Math.max(0, SUB_BUDGET - mustW)
      const subPartsKept = []
      let subUsed = 0
      let detailFull = false
      for (let si = 0; si < ranked.length; si += 1) { const part = ranked[si]
        if (part.text === '') continue
        if (part.must !== true && detailFull) continue
        const w = subW(part.text)
        const sepW = subPartsKept.length > 0 ? 3 : 0
        const cap = part.must === true ? SUB_BUDGET : detailBudget
        if (subUsed + sepW + w <= cap) { subUsed += sepW + w
          subPartsKept.push(part)
          continue
        }
        const room = cap - subUsed - sepW
        if (room >= 2) { let cut = ''
          let cw = 0
          for (let ci = 0; ci < part.text.length; ci += 1) { const w1 = part.text.charCodeAt(ci) > 0x2e80 ? 2 : 1
            if (cw + w1 > room - 1) break
            cw += w1
            cut += part.text[ci]
          }
          if (cut !== '') { subUsed += sepW + cw + 1
            subPartsKept.push({ text: cut + '…', tone: part.tone, must: part.must })
          }
        }
        if (part.must !== true) detailFull = true
      }
      if (subPartsKept.length === 0 && ranked.length > 0) { const first = ranked[0]
        const txt = first.text
        let cut = ''
        let cw = 0
        for (let ci = 0; ci < txt.length; ci += 1) { const w1 = txt.charCodeAt(ci) > 0x2e80 ? 2 : 1
          if (cw + w1 > SUB_BUDGET - 2) break
          cw += w1
          cut += txt[ci]
        }
        subPartsKept.push({ text: cut === txt ? txt : cut + '…', tone: first.tone })
      }
      const subNodes = []
      for (let i = 0; i < subPartsKept.length; i += 1) { const part = subPartsKept[i]
        if (part.text === '') continue
        if (i > 0 && subNodes.length > 0) subNodes.push(' · ')
        subNodes.push(part.tone === ''
          ? part.text
          : h('b', { key: 'sb' + i, 'data-tone': part.tone }, part.text))
      }
      const subFull = subParts.map((p) => p.text).filter((x) => x !== '').join(' · ')
      const _subBase = (function () { if (baseTag === '' || subFull === '') return subFull
        let dropped = false
        const kept = []
        for (let i = 0; i < subParts.length; i += 1) { const p = subParts[i]
          if (p.text === '') continue
          if (!dropped && p.id === 'basetag') { dropped = true; continue }
          kept.push(p.text)
        }
        return dropped ? kept.join(' · ') : subFull
      })()
      const sub = subPartsKept.map((p) => p.text).filter((x) => x !== '').join(' · ')
      let subTitle = subFull
      const piFull = (row.status !== undefined && row.status !== null) ? row.status.pendingInteraction : undefined
      let fullDetail = ''
      if (piFull !== undefined && piFull !== null) { fullDetail = waitDetailFull(piFull)
        if (fullDetail !== '' && subFull.indexOf(fullDetail) < 0) { subTitle = fullDetail + (subFull !== '' ? '\n' + subFull : '')
        }
      }
      const subFullForLabel = (function () { if (fullDetail === '') return _subBase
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
      if (pi0 !== undefined && pi0 !== null && Array.isArray(pi0.questions) && pi0.questions.length > 0) { const q0x = pi0.questions[0]
        const opts = q0x !== null && q0x !== undefined && Array.isArray(q0x.options) ? q0x.options : []
        const labels = []
        for (let oi = 0; oi < opts.length && oi < 8; oi += 1) { const op = opts[oi]
          if (op !== null && op !== undefined && typeof op.label === 'string' && op.label !== '') labels.push(op.label)
        }
        if (labels.length > 0) { const multi = q0x !== null && q0x !== undefined && q0x.multiSelect === true
          subTitle = subTitle + '\n' + (multi ? '可多选' : '可选项') + '：' + labels.join(' / ')
        }
      }
      if (Array.isArray(row.children) && row.children.length > 0) { const lines = []
        for (let ci2 = 0; ci2 < row.children.length; ci2 += 1) { const k = row.children[ci2]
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
      const spd = state !== null && Number.isFinite(state.spd) ? state.spd : 2
      const iconRate = state !== null && state !== undefined && typeof state.spdRate === 'number' ? state.spdRate : 0
      const iconDurMs = iconRunCycleMs(iconRate)
      const iconBoost = iconRunBoost(iconRate)
      const ratio = state !== null ? ctxRatio(state) : null
      const level = ratio === null ? '' : ratio >= 0.95 ? 'danger' : ratio >= 0.8 ? 'warn' : 'ok'
      const tokenEl = React.useRef(null)
      const prevTotal = React.useRef(total)
      const [spark, setSpark] = React.useState([])
      const sparkTotalRef = React.useRef(0)
      React.useEffect(() => { if (total <= 0) return
        if (sparkTotalRef.current === total) return
        const prev = sparkTotalRef.current
        sparkTotalRef.current = total
        if (prev === 0) return
        const delta = total - prev
        const now = Date.now()
        setSpark((old) => { const next = old.concat([{ t: now, delta: delta < 0 ? 0 : delta }])
          return next.length > 40 ? next.slice(next.length - 40) : next
        })
      }, [total])
      React.useEffect(() => { const el = tokenEl.current
        if (el !== null && total > 0 && prevTotal.current > 0 && total !== prevTotal.current) { el.setAttribute('data-flash', '1')
          const timer = window.setTimeout(() => el.removeAttribute('data-flash'), 120)
          prevTotal.current = total
          return () => window.clearTimeout(timer)
        }
        prevTotal.current = total
        return undefined
      }, [total])
      const verdictText = verdict.kind === 'errored'
          ? (verdict.code !== '' ? t('vErrored') + ' ' + verdict.code : t('vErrored'))
          : verdict.kind === 'aborted' ? t('vAborted')
            : verdict.kind === 'interrupted' ? t('vInterrupted') : ''
      const label = [row.title, remindTitle, prov !== null ? prov.name : '', shownTag, row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0
          ? row.subCounts.total + ' 个子会话' : '', subFullForLabel, verdict.kind === 'errored' ? verdictText : '', activityLabel !== '' && subFullForLabel.indexOf(activityLabel) < 0 ? activityLabel : '', state !== null && state.todos !== null && state.todos !== undefined
          && typeof state.todos.current === 'string' ? state.todos.current : '', state !== null && state.plan === true ? t('planTag') : '', state !== null && state.todos !== null && state.todos !== undefined
          ? t('todosTag') + ' ' + state.todos.done + '/' + state.todos.total : '', total > 0 ? formatTokens(total) + ' ' + t('tokens') : '', ratio !== null ? Math.round(ratio * 100) + '%' : '', eff === 'run' && state !== null && typeof state.spdRate === 'number' && state.spdRate > 0
          ? t('speedTip') + ' ' + t('speedApprox') + ' ' + state.spdRate + ' ' + t('speedUnit') : '', ].filter((part) => part !== '').join(' · ')
      const detailText = (row.cwd === '' ? row.title : row.title + '\n' + row.cwd)
        + (state !== null && state !== undefined ? '\n' + tokenTip(state, t) : '')
      return h('div', { className: PREFIX + '-row', style: { '--row-i': String(typeof props.bootIndex === 'number' ? props.bootIndex : 0), '--pw-icon-dur': iconDurMs + 'ms', '--pw-icon-boost': String(iconBoost) }, ref: (el) => { if (typeof registerRow === 'function') registerRow(row.id, el)
          }, 'data-cur': row.isCurrent ? '1' : undefined, 'data-rowid': row.id, 'data-phase': eff, 'data-spd': eff === 'run' ? String(spd) : undefined, 'data-fail': eff === 'fail' ? '1' : undefined, 'data-done': eff === 'done' ? '1' : undefined, 'data-fresh': eff === 'done' && doneFresh ? '1' : undefined, 'data-alert': remindKind === '' ? undefined : remindKind, 'data-alert-pulse': remindKind !== '' && remindPulse === true ? '1' : undefined, 'data-loop': loopFx === true ? '1' : undefined, 'data-iloop': iconLoop === true ? '1' : undefined, 'data-waited': waitedLong ? '1' : undefined, 'data-stall': activity.kind === 'stalled' ? '1' : undefined, 'data-compact': (compactRow === true || shouldCompactRow(row, narrow)) ? '1' : undefined, 'data-kids': (onToggleKids !== null && onToggleKids !== undefined && row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0) ? '1' : undefined, 'data-narrow': narrow === true ? '1' : undefined, 'data-compact-w': compactW === true ? '1' : undefined, 'data-settle': showSettle ? '1' : undefined, role: 'listitem', tabIndex: tabIndex, 'aria-label': label, 'aria-current': row.isCurrent ? 'true' : undefined, title: row.cwd === '' ? row.title : row.title + '\n' + row.cwd, onClick: () => onOpen(row.id), onFocus: () => { if (typeof props.onFocus === 'function') props.onFocus(row.id) }, onContextMenu: (event) => { event.preventDefault()
            event.stopPropagation()
            if (typeof onMenu === 'function') onMenu(row, event, detailText)
          }, onKeyDown: (event) => { if (event.target !== event.currentTarget) return
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault()
              onOpen(row.id)
            }
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault()
              if (typeof onMenu === 'function') { onMenu(row, { clientX: 0, clientY: 0, currentTarget: event.currentTarget }, detailText)
              }
            }
          }, }, ...(remindKind !== '' ? [h('span', { className: PREFIX + '-rowalert', 'aria-hidden': 'true', key: 'sk-rowalert' })] : []), ...(whaleState === true && (eff === 'wait' || eff === 'fail') ? [h(WhaleStateSprite, { key: 'sk-whale-state', state: eff })] : []), ...(doneUnread
          ? [h('span', { className: 'bio-unread', 'data-hot': unread === true ? '1' : undefined, 'aria-hidden': 'true', key: 'sk-unread' })]
          : []), ...(eff === 'done' && doneUnread && loopFx === true
            ? [h('span', { className: 'bio-burst bio-burst-loop', 'aria-hidden': 'true', key: 'sk-burst-loop' }, h('i', { className: 'b-splash' }), h('i', { className: 'b-wave' }), h('i', { className: 'b-wave b-wave-2' }), h('i', { className: 'b-wave b-wave-3' }), h('i', { className: 'b-whale' }, h('svg', { viewBox: '0 0 26 17', width: '26', height: '17', 'aria-hidden': 'true' }, h('path', { className: 'w-body', d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }), h('path', { className: 'w-tail', d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }), h('path', { className: 'w-fin', d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }), h('circle', { className: 'w-eye', cx: '19.2', cy: '8.2', r: '1.05' }))))]
            : []), ...(eff === 'run' && beam === true
          ? [h('span', { className: 'bio-rowbeam', 'aria-hidden': 'true', key: 'sk-beam' }, h('i'))]
          : []), ...(eff === 'done' && (doneFresh || reviveFresh)
          ? [h('span', { className: 'bio-clear', 'aria-hidden': 'true', key: doneFresh ? 'sk-clear' : 'sk-revive-clear' }, h('i')), h('span', { className: 'bio-ultra', 'aria-hidden': 'true', key: doneFresh ? 'sk-ultra' : 'sk-revive-ultra', 'data-settle-on': doneFresh && showSettle ? '1' : undefined, }, h('i', { className: 'u-flash' }), h('i', { className: 'u-rays' }), h('i', { className: 'u-ring' }), h('i', { className: 'u-ring r2' }), h('i', { className: 'u-bar' }), h('i', { className: 'u-neon' }), h('i', { className: 'u-stamp' }), settleInUltra
                  ? h('span', { className: 'bio-settle' }, h('b', null, '+' + formatTokens(settleTokens)), h('i', null, t('tokens')), settleShare > 0 ? h('span', { className: 'bio-settle-s' }, '· ' + settleShare + '%') : null)
                  : null), h('span', { className: 'bio-burst', 'aria-hidden': 'true', key: doneFresh ? 'sk-burst' : 'sk-revive-burst' }, h('i', { className: 'b-splash' }), h('i', { className: 'b-wave' }), h('i', { className: 'b-wave b-wave-2' }), h('i', { className: 'b-wave b-wave-3' }), h('i', { className: 'b-whale' }, h('svg', { viewBox: '0 0 26 17', width: '26', height: '17', 'aria-hidden': 'true' },  h('path', { className: 'w-body', d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }),  h('path', { className: 'w-tail', d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }),  h('path', { className: 'w-fin', d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }),  h('circle', { className: 'w-eye', cx: '19.2', cy: '8.2', r: '1.05' }))), h('i', { className: 'b-star' })), ]
          : []), settleFresh && fx !== 'full'
          ? h('span', { className: 'bio-settle bio-settle-lite' }, h('b', null, '+' + formatTokens(settleTokens)), h('i', null, t('tokens')), settleShare > 0 ? h('span', { className: 'bio-settle-s' }, '· ' + settleShare + '%') : null)
          : null, h('span', { className: PREFIX + '-sbar', 'aria-hidden': 'true' }), h('span', { className: PREFIX + '-dot', 'data-run': eff === 'run' ? '1' : undefined, 'data-ping': eff === 'wait' ? '1' : undefined, 'data-fail': eff === 'fail' ? '1' : undefined, 'data-done': eff === 'done' ? '1' : undefined, 'data-fresh': eff === 'done' && doneFresh ? '1' : undefined, }, h(StatusIcon, { eff: eff, uid: row.id, iconStyle: iconStyle })), h(ProviderIcon, { provider: prov }), h(RowTl, { key: 'sk-tlrow', tl: rowTlOf(row.state) }), h('span', { className: PREFIX + '-txt' }, h('span', { className: PREFIX + '-ttlrow' }, remindKind !== '' ? h('span', { className: PREFIX + '-remind', 'aria-hidden': 'true', title: remindTitle, key: 'sk-remind' }, remindShort) : null, h('span', { className: PREFIX + '-ttl' }, highlightTitle(row.title, row.hlKey, PREFIX)), row.periodTag !== null && row.periodTag !== undefined
              ? h('span', { className: PREFIX + '-ptag', 'data-k': row.periodTag.key, 'data-src': row.periodTag.source === 'auto' ? 'auto' : 'manual', style: { '--pw-pc': PERIOD_COLOR[row.periodTag.key] || PERIOD_COLOR.custom }, title: periodName(row.periodTag, t)
                  + (row.periodTag.source === 'auto' ? ' · ' + t('periodAutoHint') : '')
                  + (row.periodTag.evidence !== '' ? '\n' + t('periodEvidence') + '：' + row.periodTag.evidence : ''), }, periodName(row.periodTag, t))
              : null, row.time !== '' ? h('span', { className: PREFIX + '-time', key: 'sk-time', title: t('timeTip') + ' ' + new Date(row.at).toLocaleString('zh-CN', { hour12: false }) }, row.time) : null, ), sub === '' ? null : h('span', { className: PREFIX + '-sub', title: subTitle }, subNodes), ), total > 0
          ? h('span', { className: PREFIX + '-tok', ref: tokenEl, title: tokenTip(state, t) }, h(FlipTok, { text: formatTokens(total), on: flip === true }))
          : (loading
            ? h('span', { className: PREFIX + '-pxload', 'aria-hidden': 'true', title: t('loading') }, h('i', { className: PREFIX + '-pxcore-flare', key: 'f' }), h('i', { className: PREFIX + '-pxring', key: 'r' }), h('i', { className: PREFIX + '-pxload-par', key: 'p' }), h('i', { className: PREFIX + '-pxcomet', key: 'c' }), h('i', { className: PREFIX + '-pxcore', key: 'k' }), )
            : null), spark.length >= 1
          ? h('svg', { className: PREFIX + '-spk', key: 'sk-spk', viewBox: '0 0 40 12', width: 40, height: 12, 'aria-hidden': 'true', }, [h('title', { key: 'sk-t' }, (function () { var sum = 0
              var peak = 0
              var nowSlotT = Math.floor(Date.now() / 10000)
              for (var si = 0; si < spark.length; si += 1) { var back = nowSlotT - Math.floor(spark[si].t / 10000)
                if (back >= 0 && back < 20) { sum += spark[si].delta
                  if (spark[si].delta > peak) peak = spark[si].delta
                }
              }
              var win = sparkWindowOf(state)
              var ratio = win > 0 ? Math.round((sum / win) * 100) : 0
              return '最近 200 秒共 +' + formatTokens(sum) + '（窗口 ' + formatTokens(win) + ' 的 ' + ratio + '%）'
                + (peak > 0 ? ' · 最快一格 +' + formatTokens(peak) : '')
            })()), ].concat((function () { var SLOT_MS = 10000
            var SLOTS = 20
            var nowSlot = Math.floor(Date.now() / SLOT_MS)
            var slots = []
            for (var zi = 0; zi < SLOTS; zi += 1) slots.push(0)
            for (var pi = 0; pi < spark.length; pi += 1) { var idx = SLOTS - 1 - (nowSlot - Math.floor(spark[pi].t / SLOT_MS))
              if (idx >= 0 && idx < SLOTS) slots[idx] += spark[pi].delta
            }
            var fullWin = sparkWindowOf(state)
            var nodes = []
            var bw = 40 / SLOTS
            for (var bi = 0; bi < SLOTS; bi += 1) { var v = slots[bi]
              var pct = v <= 0 ? 0 : v / fullWin
              var hv = 0
              if (pct > 0) { if (pct < 0.01) hv = 3
                else if (pct < 0.05) hv = 6
                else if (pct < 0.15) hv = 9
                else if (pct < 0.40) hv = 11
                else hv = 12
              }
              nodes.push(h('rect', { key: 'sb' + bi, x: bi * bw, y: hv > 0 ? 12 - hv : 11.2, width: bw - 0.4, height: hv > 0 ? hv : 0.8, fill: 'currentColor', opacity: hv > 0 ? 1 : 0.28, }))
            }
            return nodes
          })()))
          : null, avatar === true && row.phase === 'wait'
          ? h('span', { className: PREFIX + '-avatar', key: 'sk-avatar', title: '在等你' }, h(WhaleGirlMark))
          : null, (onToggleKids !== null && onToggleKids !== undefined
          && row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0)
          ? h('button', { type: 'button', className: PREFIX + '-kidbtn', key: 'sk-kidbtn', 'data-open': kidsOpen === true ? '1' : undefined, title: kidsOpen === true
              ? '收起 ' + row.subCounts.total + ' 个子会话'
              : '展开 ' + row.subCounts.total + ' 个子会话', 'aria-label': (kidsOpen === true ? '收起 ' : '展开 ') + row.subCounts.total + ' 个子会话', 'aria-expanded': kidsOpen === true ? 'true' : 'false', onClick: (e) => { e.stopPropagation(); onToggleKids(row.id) }, }, String(row.subCounts.total), h('span', { key: 'km-ico', className: PREFIX + '-kidmore-ico' + (kidsOpen === true ? ' is-open' : ''), }, h(IconCaret, null)))
          : null, canStop === true
          ? h('span', { className: PREFIX + '-stop', key: 'sk-stop' }, stopError !== ''
              ? h('b', { className: PREFIX + '-stoperr', title: stopError, 'aria-label': stopError }, '⚠')
              : null, h('button', { type: 'button', className: PREFIX + '-stopb', 'data-busy': stopping ? '1' : undefined, 'data-armed': stopArmed ? '1' : undefined, disabled: stopping, title: stopping ? t('stopping') : (stopArmed ? t('stopConfirm') : t('stopTurnHint')), 'aria-label': stopping ? t('stopping') : (stopArmed ? t('stopConfirm') : t('stopTurn')), onClick: (e) => { e.stopPropagation(); askStop() }, }, stopping ? '…' : (stopArmed ? '!' : '■')), )
          : null, canAnswer === true && row.phase === 'wait'
          ? h('span', { className: PREFIX + '-ans', key: 'sk-ans' }, h('button', { type: 'button', className: PREFIX + '-ansy', disabled: answered === true, 'data-busy': answered === true ? '1' : undefined, 'aria-busy': answered === true ? 'true' : undefined, title: t('allowOnceHint'), 'aria-label': t('allowOnce'), onClick: (e) => { e.stopPropagation(); answerApproval(row.id, 'allowed-once') }, }, '✓'), h('button', { type: 'button', className: PREFIX + '-ansn', disabled: answered === true, 'data-busy': answered === true ? '1' : undefined, 'aria-busy': answered === true ? 'true' : undefined, title: t('rejectOnceHint'), 'aria-label': t('rejectOnce'), onClick: (e) => { e.stopPropagation(); answerApproval(row.id, 'rejected') }, }, '✗'), )
          : null, ratio === null || level === 'ok'
          ? null
          : h('span', { className: PREFIX + '-ctx', 'data-level': level, title: t('ctxLabel') + ' ' + Math.round(ratio * 100) + '%', }, h('i', { className: PREFIX + '-ctxring', style: { '--p': String(Math.round(ratio * 100)) }, 'aria-hidden': 'true', }), Math.round(ratio * 100) + '%'), )
    }
    // R239：窄版专属 CompactRow —— 与满宽 Row 完全不同的一套元素清单，
    // 不引入新 hook（R232 静态守卫），完整信息留给 title / aria-label / 右键菜单。
    // R265：窄版补回状态动效层（达成 / 未读循环 / 在跑光束 / 结算），复用满宽同一套
    // 触发条件与 DOM；fx=off 仍全停，lite 档按既有 CSS 只保留允许的动画，行高/布局不变。
    function CompactRow(props) {
      const { row, t, onOpen, tabIndex, registerRow, narrow, compactW, compactRow, fx, beam, loopFx, remind, remindPulse, whaleState, iconStyle, iconLoop } = props
      const state = row.state !== undefined && row.state !== null ? row.state : null
      const prov = providerOf(state)
      const pi = row.status !== undefined && row.status !== null ? row.status.pendingInteraction : undefined
      const eff = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
      const isB = compactRow === true
      const _groupWaitMs = row.subCounts !== null && row.subCounts !== undefined
        && typeof row.subCounts.groupWaitMs === 'number' ? row.subCounts.groupWaitMs : 0
      const _selfWait = eff === 'wait' || eff === 'fail'
      const _waitMsForAge = _selfWait ? row.waitMs : (_groupWaitMs > 0 ? _groupWaitMs : -1)
      const waitAge = (eff === 'wait' || eff === 'fail') && _waitMsForAge >= 0
        ? waitAgeLabel(_waitMsForAge) : ''
      const waitedLong = (eff === 'wait' || eff === 'fail') && _waitMsForAge >= 30 * 60000
      const doneUnread = eff === 'done' && row.unread === true
      const remindKind = remind === 'done' || remind === 'wait' || remind === 'fail' ? remind : ''
      const remindTitle = remindKind === 'done' ? t('remindDone') : remindKind === 'wait' ? t('remindWait') : remindKind === 'fail' ? t('remindFail') : ''
      const remindShort = remindKind === 'done' ? t('remindBadgeDone') : remindKind === 'wait' || remindKind === 'fail' ? t('remindBadgeNeed') : ''
      const compactDoneFresh = eff === 'done' && row.waitMs <= 90000 && fx !== 'off'
      const compactReviveFresh = (row.restoredKind === 'done' || row.restoredKind === 'abort') && !compactDoneFresh && fx !== 'off'
      const compactSettleTokens = (() => { if (state === null || state.last === undefined || state.last === null) return 0
        const b = state.last.buckets
        if (b === null || b === undefined) return 0
        const sum = (b.uncachedInputTokens || 0) + (b.outputTokens || 0) + (b.cacheReadTokens || 0) + (b.cacheWriteTokens || 0)
        return sum > 0 ? sum : 0
      })()
      const compactSettleFresh = eff === 'done' && row.waitMs <= 90000 && compactSettleTokens > 0
      const compactSettleTotal = state !== null && state !== undefined && typeof state.total === 'number' ? state.total : 0
      const compactSettleShare = compactSettleTotal > compactSettleTokens && compactSettleTokens > 0
        ? Math.round((compactSettleTokens / compactSettleTotal) * 100)
        : 0
      const compactShowSettle = compactSettleFresh && fx !== 'off'
      const total = state !== null ? state.total : 0
      const spd = state !== null && Number.isFinite(state.spd) ? state.spd : 2
      const iconRate = state !== null && state !== undefined && typeof state.spdRate === 'number' ? state.spdRate : 0
      const iconDurMs = iconRunCycleMs(iconRate)
      const iconBoost = iconRunBoost(iconRate)
      const ratio = state !== null ? ctxRatio(state) : null
      const activity = activityOf(state, Date.now())
      const activityLabel = activity.kind === 'none'
        ? ''
        : (activity.kind === 'active' ? t('actActive')
          : activity.kind === 'tools' ? t('actTools') + (activity.count > 1 ? ' ×' + activity.count : '')
            : activity.kind === 'streaming' ? t('actStreaming') : t('actThinking'))
          + (activity.ms >= 1000 ? ' ' + fmtSpan(activity.ms) : '')
      const rowVerdict = verdictOf(state)
      const verdictText = rowVerdict.kind === 'errored'
          ? (rowVerdict.code !== '' ? t('vErrored') + ' ' + rowVerdict.code : t('vErrored'))
          : rowVerdict.kind === 'aborted' ? t('vAborted')
            : rowVerdict.kind === 'interrupted' ? t('vInterrupted') : ''
      const restoredAbortText = row.restoredKind === 'abort' && eff === 'done' && verdictText === ''
        ? (row.restoredV === 'interrupted' ? t('vInterrupted') : t('vAborted')) : ''
      const todo = state !== null && state.todos !== null && state.todos !== undefined
        && typeof state.todos.current === 'string' ? state.todos.current : ''
      const baseTagRaw = eff === 'wait'
        ? waitLabel(pi !== undefined && pi !== null ? pi.kind : undefined, t)
        : eff === 'fail' ? t('fail')
          : eff === 'run' ? t('running')
            : eff === 'done' ? t('done') : row.time
      const baseTag = (function () { let bw = 0
        let out = ''
        for (let ci = 0; ci < baseTagRaw.length; ci += 1) { const w1 = baseTagRaw.charCodeAt(ci) > 0x2e80 ? 2 : 1
          if (bw + w1 > 8) return out + '…'
          bw += w1
          out += baseTagRaw[ci]
        }
        return out
      })()
      const waitDetailText = waitDetail(pi, t)
      const fullDetail = waitDetailFull(pi)
      const lastEventErr = (function () { const ev = row.events
        if (!Array.isArray(ev) || ev.length === 0) return ''
        for (let k = ev.length - 1; k >= 0; k -= 1) { const e = ev[k]
          if (e === null || e === undefined || e.kind !== 'error') continue
          const txt = typeof e.text === 'string' ? e.text : ''
          if (txt !== '') return txt.length > 20 ? txt.slice(0, 20) + '…' : txt
        }
        return ''
      })()
      const cw = (s) => { let w = 0
        for (let ci = 0; ci < s.length; ci += 1) w += s.charCodeAt(ci) > 0x2e80 ? 2 : 1
        return w
      }
      const cutTo = (s, budget) => { let cut = ''
        let used = 0
        for (let ci = 0; ci < s.length; ci += 1) { const w1 = s.charCodeAt(ci) > 0x2e80 ? 2 : 1
          if (used + w1 > budget - 1) break
          used += w1
          cut += s[ci]
        }
        return cut === '' ? '' : cut + '…'
      }
      const joinBudget = (parts, budget) => { let out = ''
        for (let i = 0; i < parts.length; i += 1) { const p = parts[i]
          if (p === '') continue
          const sep = out === '' ? '' : ' · '
          if (cw(out + sep + p) <= budget) { out += sep + p
            continue
          }
          const room = budget - cw(out) - cw(sep)
          if (room >= 3) out += sep + cutTo(p, room)
          break
        }
        return out
      }
      // A 层：按优先级只取一条窄版专属介入理由；B 层：完全不给副行内容。
      const reason = (function () {
        if (isB) return ''
        if (eff === 'wait') {
          const parts = [baseTag, waitAge === '' ? '' : '等了' + waitAge, waitDetailText]
          const head = joinBudget([baseTag, waitAge === '' ? '' : '等了' + waitAge], 30)
          // waitDetail 只在能完整放进单行预算时才补，绝不截出半句；详情始终进 title / aria-label
          return waitDetailText !== '' && cw(head) + 3 + cw(waitDetailText) <= 30
            ? head + ' · ' + waitDetailText : head
        }
        if (eff === 'fail') {
          const parts = [verdictText !== '' ? verdictText : t('fail'), lastEventErr, waitAge === '' ? '' : '等了' + waitAge]
          return joinBudget(parts, 30)
        }
        if (eff === 'run') return joinBudget([activityLabel, todo], 30)
        // done（未读）一般留空；本地记忆恢复的 abort 且超 2h 无 verify 时副行补「被中止 / 被打断」
        return restoredAbortText
      })()
      const subTitle = (fullDetail !== '' ? fullDetail : reason)
        + (verdictText !== '' ? '\n' + verdictText : '')
        + (lastEventErr !== '' ? '\n' + lastEventErr : '')
        + (todo !== '' ? '\n' + todo : '')
      const kidsTotal = row.subCounts !== null && row.subCounts !== undefined && row.subCounts.total > 0
        ? row.subCounts.total : 0
      // R243：仅 A 层在标题行尾挂工作区名极淡微标，0 额外请求，查不到就不渲染
      const wsName = isB ? null : workspaceNameOf(props.workspaceSnapshot, row.id, row.cwd)
      const wsShort = wsName === null ? '' : shortWorkspaceLabel(wsName)
      // R282 方案 A「哪空放哪」：先量标题行还空不空——够放就贴标题行尾（top），不够就落到副行右端（sub）。
      // 只有真要渲染微标时才做量测（无工作区行、B 层一律不算）。
      // R283：副行是否真有字——先把这个判定算在前面，副行为空（如 done 未读）时锁死 top，不为标签撑起空副行。
      const wsPos = wsShort === '' ? null : (function () {
        // 与 .ttl 真实字体对齐：紧凑卡 11.5px / 行内 13px，字重 600、当前行 700、拉丁用系统 UI 字体
        const titleFont = '600 ' + (compactRow === true ? 11.5 : 13) + 'px system-ui, "Segoe UI", sans-serif'
        // 标签内联 fontWeight 500，但 .ttl 里 font-weight:600 会继承进标签，实际是 600；按真实字重量，避免把窄标签误判成「放得下」
        const labelFont = '600 8.5px system-ui, "Segoe UI", sans-serif'
        return workspaceLabelPosOf({
          title: row.title,
          label: wsShort,
          titleFont,
          labelFont,
          hasRemind: remindKind !== '',
          // R283：A 层副行实际渲染的文本就是 reason（B 层不渲染标签，走不到这里）；
          // 只有 reason 去掉空白后为空才允许锁 top——副行有字时一律按原有「哪空放哪」判。
          subEmpty: reason.trim() === '',
        }).pos
      })()
      const wsOnSub = wsPos === 'sub'
      const wsOnTop = wsPos === 'top'
      const wsWhaleRow = eff === 'wait' || eff === 'fail'
      const wsWhaleSafe = wsOnSub && wsWhaleRow
      // R283：wait/fail 行标签若落在标题行右端，右下角小鲸鱼（wait 态还会上抬 13px）可能压到标签，
      // 所以标题行让出 32px 内联 padding（只缩内容、不撑高，也不新增 CSS 规则）。
      const wsTopWhaleSafe = wsOnTop && wsWhaleRow
      const wsTtlRowStyle = wsTopWhaleSafe ? { paddingRight: '32px' } : undefined
      // R252/V1a：A/B 行都按工作区着色标题（--ws-color 只留给微标等装饰）；不再染行背景/左边框。查不到工作区的行保持原样。
      const wsColor = workspaceColorOf(props.workspaceSnapshot, row.id, row.cwd, props.workspaceColorMap)
      const wsAccent = wsColor !== null ? wsColor.color : 'var(--dsw-alias-brand-primary,#1476ff)'
      // R282：微标外观（颜色/圆角/底色/描边与原版完全一致），只有位置、字号 8.5px、maxWidth 84px 随方案 A 调整
      const wsLabelSkin = {
        fontSize: '8.5px', lineHeight: '11px', fontWeight: '500', letterSpacing: '.02em',
        color: 'color-mix(in srgb, var(--dsw-alias-label-primary,#222) 46%, ' + wsAccent + ' 54%)',
        background: 'color-mix(in srgb, var(--dsw-alias-card-fill,#fff) 76%, ' + wsAccent + ' 24%)',
        opacity: '.92', border: '0', borderRadius: '4px', padding: '1px 4px', whiteSpace: 'nowrap', overflow: 'hidden',
        textOverflow: 'ellipsis', maxWidth: '84px', pointerEvents: 'none',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, ' + wsAccent + ' 40%, transparent), 0 1px 2px rgba(0,0,0,.22)',
      }
      // top：普通 flex 子项（不再 absolute，绝不悬浮盖字）
      const wsLabelStyle = Object.assign({ position: 'static', flex: 'none', marginLeft: 'auto' }, wsLabelSkin)
      // sub：副行 flex 的右端子项，marginLeft:auto 让文字先省略、标签始终靠右
      const wsLabelStyleSub = Object.assign({ flex: 'none', marginLeft: 'auto' }, wsLabelSkin)
      const label = [row.title, remindTitle, prov !== null ? prov.name : '', baseTag,
        row.periodTag !== null && row.periodTag !== undefined ? periodName(row.periodTag, t) : '',
        kidsTotal > 0 ? kidsTotal + ' 个子会话' : '',
        fullDetail !== '' ? fullDetail : reason,
        row.cwd !== '' ? tailOf(row.cwd) : '',
        wsName !== null ? '工作区 ' + wsName : '',
        verdictText !== '' ? verdictText : '',
        lastEventErr !== '' ? lastEventErr : '',
        activityLabel !== '' ? activityLabel : '',
        todo !== '' ? todo : '',
        state !== null && state.plan === true ? t('planTag') : '',
        state !== null && state.todos !== null && state.todos !== undefined
          ? t('todosTag') + ' ' + state.todos.done + '/' + state.todos.total : '',
        total > 0 ? formatTokens(total) + ' ' + t('tokens') : '',
        ratio !== null ? Math.round(ratio * 100) + '%' : '',
        eff === 'run' && state !== null && typeof state.spdRate === 'number' && state.spdRate > 0
          ? t('speedTip') + ' ' + t('speedApprox') + ' ' + state.spdRate + ' ' + t('speedUnit') : '',
      ].filter((part) => part !== '').join(' · ')
      const detailText = (row.cwd === '' ? row.title : row.title + '\n' + row.cwd)
        + (row.periodTag !== null && row.periodTag !== undefined ? '\n周期：' + periodName(row.periodTag, t) : '')
        + (state !== null ? '\n' + tokenTip(state, t) : '')
        + (wsName !== null ? '\n工作区：' + wsName : '')
      const rowStyle = { '--row-i': String(typeof props.bootIndex === 'number' ? props.bootIndex : 0), '--pw-icon-dur': iconDurMs + 'ms', '--pw-icon-boost': String(iconBoost) }
      if (wsColor !== null) {
        rowStyle['--ws-color'] = wsColor.color
        // R280：暗/亮标题直接取该工作区色板项专属标题色（与标签同源、对比度≥4.5），不再写死 70% 80% / 70% 21%
        rowStyle['--ws-title'] = wsColor.title
        rowStyle['--ws-title-light'] = wsColor.titleLight
      }
      return h('div', { className: PREFIX + '-row', style: rowStyle, ref: (el) => { if (typeof registerRow === 'function') registerRow(row.id, el)
          }, 'data-cur': row.isCurrent ? '1' : undefined, 'data-rowid': row.id, 'data-phase': eff, 'data-spd': eff === 'run' ? String(spd) : undefined, 'data-fail': eff === 'fail' ? '1' : undefined, 'data-done': eff === 'done' ? '1' : undefined, 'data-fresh': compactDoneFresh ? '1' : undefined, 'data-alert': remindKind === '' ? undefined : remindKind, 'data-alert-pulse': remindKind !== '' && remindPulse === true ? '1' : undefined, 'data-loop': loopFx === true ? '1' : undefined, 'data-iloop': iconLoop === true ? '1' : undefined, 'data-waited': waitedLong ? '1' : undefined, 'data-stall': activity.kind === 'stalled' ? '1' : undefined, 'data-compact': isB ? '1' : undefined, 'data-kids': kidsTotal > 0 ? '1' : undefined, 'data-narrow': narrow === true ? '1' : undefined, 'data-compact-w': compactW === true ? '1' : undefined, 'data-settle': compactShowSettle ? '1' : undefined, role: 'listitem', tabIndex: tabIndex, 'aria-label': label, 'aria-current': row.isCurrent ? 'true' : undefined, title: detailText, onClick: () => onOpen(row.id), onFocus: () => { if (typeof props.onFocus === 'function') props.onFocus(row.id) }, onContextMenu: (event) => { event.preventDefault()
            event.stopPropagation()
            if (typeof props.onMenu === 'function') props.onMenu(row, event, detailText)
          }, onKeyDown: (event) => { if (event.target !== event.currentTarget) return
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault()
              onOpen(row.id)
            }
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault()
              if (typeof props.onMenu === 'function') { props.onMenu(row, { clientX: 0, clientY: 0, currentTarget: event.currentTarget }, detailText)
              }
            }
          }, }, ...(remindKind !== '' ? [h('span', { className: PREFIX + '-rowalert', 'aria-hidden': 'true', key: 'sk-rowalert' })] : []), ...(whaleState === true && (eff === 'wait' || eff === 'fail') ? [h(WhaleStateSprite, { key: 'sk-whale-state', state: eff })] : []), ...(doneUnread
          ? [h('span', { className: 'bio-unread', 'data-hot': props.unread === true ? '1' : undefined, 'aria-hidden': 'true', key: 'sk-unread' })]
          : []), ...(eff === 'done' && doneUnread && loopFx === true
            ? [h('span', { className: 'bio-burst bio-burst-loop', 'aria-hidden': 'true', key: 'sk-burst-loop' }, h('i', { className: 'b-splash' }), h('i', { className: 'b-wave' }), h('i', { className: 'b-wave b-wave-2' }), h('i', { className: 'b-wave b-wave-3' }), h('i', { className: 'b-whale' }, h('svg', { viewBox: '0 0 26 17', width: '26', height: '17', 'aria-hidden': 'true' }, h('path', { className: 'w-body', d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }), h('path', { className: 'w-tail', d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }), h('path', { className: 'w-fin', d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }), h('circle', { className: 'w-eye', cx: '19.2', cy: '8.2', r: '1.05' }))))]
            : []), ...(eff === 'run' && beam === true
          ? [h('span', { className: 'bio-rowbeam', 'aria-hidden': 'true', key: 'sk-beam' }, h('i'))]
          : []), ...(eff === 'done' && (compactDoneFresh || compactReviveFresh)
          ? [h('span', { className: 'bio-clear', 'aria-hidden': 'true', key: compactDoneFresh ? 'sk-clear' : 'sk-revive-clear' }, h('i')), h('span', { className: 'bio-ultra', 'aria-hidden': 'true', key: compactDoneFresh ? 'sk-ultra' : 'sk-revive-ultra' }, h('i', { className: 'u-flash' }), h('i', { className: 'u-rays' }), h('i', { className: 'u-ring' }), h('i', { className: 'u-ring r2' }), h('i', { className: 'u-bar' }), h('i', { className: 'u-neon' }), h('i', { className: 'u-stamp' })), h('span', { className: 'bio-burst', 'aria-hidden': 'true', key: compactDoneFresh ? 'sk-burst' : 'sk-revive-burst' }, h('i', { className: 'b-splash' }), h('i', { className: 'b-wave' }), h('i', { className: 'b-wave b-wave-2' }), h('i', { className: 'b-wave b-wave-3' }), h('i', { className: 'b-whale' }, h('svg', { viewBox: '0 0 26 17', width: '26', height: '17', 'aria-hidden': 'true' }, h('path', { className: 'w-body', d: 'M4.6 14.2C4.6 8.4 8.9 4.1 14.6 4.1c4.9 0 8.1 2.6 9.4 6.2.5 1.5-.3 2.6-1.8 2.6-5.1 0-12.4.5-16.2 1.5-.9.2-1.4-.1-1.4-1.2z' }), h('path', { className: 'w-tail', d: 'M5.1 13.2 1.1 9.4l.9 5.5 3.1-1.7z' }), h('path', { className: 'w-fin', d: 'M13.2 13.1c1.2 1.6 3 2.4 4.9 2.3-1.2 1.2-3.2 1.4-4.6.4-.6-.4-.9-1-.9-1.7 0-.4.2-.7.6-1z' }), h('circle', { className: 'w-eye', cx: '19.2', cy: '8.2', r: '1.05' }))), h('i', { className: 'b-star' })), ]
          : []), compactShowSettle
          ? h('span', { className: 'bio-settle bio-settle-lite', 'aria-hidden': 'true', key: 'sk-settle', style: { animation: 'bio-settle-in 2.4s var(--bio-ease-out) 1 forwards' } }, h('b', null, '+' + formatTokens(compactSettleTokens)), h('i', null, t('tokens')), compactSettleShare > 0 ? h('span', { className: 'bio-settle-s' }, '· ' + compactSettleShare + '%') : null)
          : null, h('span', { className: PREFIX + '-sbar', 'aria-hidden': 'true' }), h('span', { className: PREFIX + '-dot', 'data-run': eff === 'run' ? '1' : undefined, 'data-ping': eff === 'wait' ? '1' : undefined, 'data-fail': eff === 'fail' ? '1' : undefined, 'data-done': eff === 'done' ? '1' : undefined, 'data-fresh': compactDoneFresh ? '1' : undefined, }, h(StatusIcon, { eff: eff, uid: row.id, iconStyle: iconStyle })), h(ProviderIcon, { provider: prov, rail: false }), h(RowTl, { key: 'sk-tlrow', tl: rowTlOf(row.state) }), h('span', { className: PREFIX + '-txt' }, h('span', { className: PREFIX + '-ttlrow', style: wsTtlRowStyle }, remindKind !== '' ? h('span', { className: PREFIX + '-remind', 'aria-hidden': 'true', title: remindTitle, key: 'sk-remind' }, remindShort) : null, h('span', { className: PREFIX + '-ttl' }, highlightTitle(row.title, row.hlKey, PREFIX)), isB && row.time !== ''
            ? h('span', { className: PREFIX + '-time', key: 'sk-time', title: t('timeTip') + ' ' + new Date(row.at).toLocaleString('zh-CN', { hour12: false }) }, row.time)
            : null, wsPos === 'top'
            // R282 方案 A：标题行还有空就贴在标题右侧（普通 flex 子项 + marginLeft:auto 靠右），标题 flex:1 收缩但不额外截断
            ? h('span', { className: 'dsh-pitwall-wslabel', key: 'sk-wslabel', 'data-ws-tag': '1', 'data-ws-pos': 'top', title: wsName, style: wsLabelStyle }, wsShort)
            : null, ), isB
            ? h('span', { className: PREFIX + '-sub' })
            : wsOnSub
              // R282 方案 A：标题行放不下 → 落到副行右端。副行文字原样包一个可收缩省略的 span，绝不添演示文案；
              // wait/fail 行右下角有小鲸鱼挂件，副行加 paddingRight 让出 32px（padding 不撑 13px 行高）。
              ? h('span', { className: PREFIX + '-sub', title: subTitle, style: wsWhaleSafe ? { display: 'flex', alignItems: 'center', gap: '4px', paddingRight: '32px' } : { display: 'flex', alignItems: 'center', gap: '4px' } },
                h('span', { className: PREFIX + '-subtxt', style: { flex: '0 1 auto', minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, reason === '' ? null : reason),
                h('span', { className: 'dsh-pitwall-wslabel', key: 'sk-wslabel', 'data-ws-tag': '1', 'data-ws-pos': 'sub', title: wsName, style: wsLabelStyleSub }, wsShort))
              : h('span', { className: PREFIX + '-sub', title: subTitle }, reason === '' ? null : reason), ))
    }
    function Board(props) { const useSessions = props.useSessions
      const useSessionStatus = props.useSessionStatus
      const useWorkspaces = props.useWorkspaces
      const usePanelInfo = props.usePanelInfo
      const openSession = props.openSession
      const t = props.t
      const [openKids, setOpenKids] = React.useState({})
      // R259：点底栏「跑/等/败」跳到下一条同状态会话的循环游标（每个状态各记一个最近跳到的 id）
      const jumpCursorRef = React.useRef({})
      // R259：底栏指标字号自适应（10/8 好读；放不下时退回 9/7）——记上一次量过的内容签名，内容没变不重复量
      const footFitRef = React.useRef('')
      const footStructRef = React.useRef('')
      // R260（P1-5）：在跑指标「图例」浮层——点 runbar（或聚焦后 Enter/Space）展开；Esc / 点外面 / 再点一次收起
      const [legendOpen, setLegendOpen] = React.useState(false)
      const runBarRef = React.useRef(null)
      const legendElRef = React.useRef(null)
      // R263（P0-3 / P1-4）：多枚在跑会话时可以切换指标主体（1/N 微标，不切走当前会话）；速度趋势小火花（内存采样，0 新请求）
      const [runPick, setRunPick] = React.useState(0)
      const [sparkState, setSparkState] = React.useState({ id: '', pts: [] })
      // 底栏在跑指标：默认汇总（Σ）；点切换钮进单条 1/N，末页后再点回汇总。
      const [runSingle, setRunSingle] = React.useState(false)
      // R301（三支合并）：底栏分级退化统一成一条链（唯一状态 barFitLevel）——
      // 方案 B（先生拍板）：先缩轮换胶囊再动数据——
      // 0 默认 → 1 藏小火花 → 2 自动轮换胶囊收成 18×18「⟳」→ 3 藏指标小图标 → 4 藏「平均首字」→ 5 藏「总 token」→ 6 数值/单位退回 9/7。
      // 全程保住：子在跑数、总速度、Σ/1/N 切换钮、范围钮「全」、右侧跑/等/败三态计数；不换行、不撑高底栏（24px）、不横向裁切。
      // 级别只在结构/状态/宽度变化时回到 0；流式 token/速度每拍变化只在当前级别重测，避免每秒抖闪。
      const [barFitLevel, setBarFitLevel] = React.useState(0)
      const barExtraHidden = barFitLevel >= 1
      const barIconsHidden = barFitLevel >= 3
      const toggleKids = (rid) => { setOpenKids((old) => { const next = Object.assign({}, old)
          if (next[rid] === true) delete next[rid]
          else next[rid] = true
          return next
        })
      }
      // R213：带相等函数订阅 —— 快照换了内容没换（流式每帧几乎都这样）时不让整块 Board 重渲染
      const list = useSessions((snapshot) => snapshot, sameBoardList)
      const rawStatusMap = useSessionStatus((snapshot) => snapshot, sameBoardStatus)
      // R235：shell.overlay 标准 props 透传 useWorkspaces；props 在组件生命周期内不变，
      // 因此固定位置的 typeof 判断不会改变 hook 数量；不传时恒为 null → 回退旧 cwd 口径。
      const workspaceSnapshot = typeof useWorkspaces === 'function'
        ? useWorkspaces((snapshot) => snapshot, sameWorkspaces) : null
      let panelCurrent
      let panelRightbarLeft = null
      if (typeof usePanelInfo === 'function') { panelCurrent = usePanelInfo((info) => (info === undefined || info === null ? undefined : (info.activePanel !== undefined ? info.activePanel : info.activePanelId)))
        // R236：0.4 的 usePanelInfo 真实只给 { activePanelId }，没有右栏几何；
        // 这里前向兼容宿主/测试快照里可能携带的 rightbarLeft / layoutInfo，没有时回退 DOM 缓存。
        panelRightbarLeft = usePanelInfo((info) => {
          if (info === undefined || info === null) return null
          if (typeof info.rightbarLeft === 'number' && Number.isFinite(info.rightbarLeft) && info.rightbarLeft > 0) return Math.round(info.rightbarLeft)
          const li = info.layoutInfo
          if (li !== undefined && li !== null && li.rightbarShown === true && typeof li.rightbar === 'number' && li.rightbar > 0) {
            const vpw = typeof li.viewportWidth === 'number' && li.viewportWidth > 0 ? li.viewportWidth : (typeof window !== 'undefined' ? Number(window.innerWidth) || 0 : 0)
            return vpw > 0 ? Math.round(vpw - li.rightbar) : null
          }
          return null
        })
      }
      const currentId = findCurrentId(props.services, list !== undefined && list !== null && Array.isArray(list.ids) ? list.ids : [], panelCurrent, list !== undefined && list !== null ? list.byId : undefined, )
      const curSummary = currentId !== undefined && currentId !== null && list !== null && list !== undefined && list.byId ? list.byId[currentId] : undefined
      const workspaceScope = workspaceScopeOf(workspaceSnapshot, currentId,
        curSummary !== undefined && curSummary !== null ? curSummary.cwd : undefined, props.workspaceEnvironments)
      // R277：按当前快照的工作区集合生成一次 id→颜色映射（快照不变则缓存命中），所有行/标签/标题共用这一份。
      const workspaceColors = workspaceColorMapOf(workspaceSnapshot)

      const [rightbarLeft, setRightbarLeft] = React.useState(() => measureRightbarLeft())
      const __pitwallHarness = typeof window !== 'undefined' && !window.__PITWALL_NO_COLLAPSE
        && (typeof window.__set === 'function' || !navigator.userAgent)
      const [expanded, setExpandedRaw] = React.useState(() => (__pitwallHarness ? readFlag(EXPAND_KEY, false) : true))
      const setExpanded = React.useCallback((value) => { if (__pitwallHarness) setExpandedRaw(value) }, [])
      const [standbyDismissed, setStandbyDismissed] = React.useState(false)
      const [showAll, setShowAll] = React.useState(() => readFlag(SCOPE_KEY, true))
      const [dock, setDock] = React.useState(readDock)
      const [{ vw, vh }, setViewport] = React.useState(viewport)
      const [sidebarEdge, setSidebarEdge] = React.useState(() => sidebarRight())
      const seed = React.useRef(undefined)
      if (seed.current === undefined) seed.current = readStateSeed()
      const [stateMap, setStateMap] = React.useState(() => readStatePayload(seed.current, { noSpeed: true }))
      React.useEffect(() => { try { window.__stateMapDebug = { size: stateMap !== null && stateMap !== undefined ? stateMap.size : -1, keys: stateMap !== null && stateMap !== undefined ? Array.from(stateMap.keys()).slice(0, 5) : null, a1: stateMap !== null && stateMap !== undefined && typeof stateMap.get === 'function' ? stateMap.get('a1') : null, }
        } catch (_) {}
      }, [stateMap])
      const [tokenReady, setTokenReady] = React.useState(() => seed.current !== null)
      const [buildMismatch, setBuildMismatch] = React.useState('')
  const [failStreak, setFailStreak] = React.useState(0)
      const pollMsRef = React.useRef(TOKEN_REFRESH_MS)
      const standbyRef = React.useRef(false)
      const prevStandbyRef = React.useRef(false)
      const blurredRef = React.useRef(false)
      const nextPollMs = () => (blurredRef.current
        ? TOKEN_REFRESH_BLURRED_MS
        : standbyRef.current ? TOKEN_REFRESH_STANDBY_MS : pollMsRef.current)
      const loadRef = React.useRef(null)
      const [fx, setFx] = React.useState(readFx)
      // R269：已确认表从 localStorage 载入（重启/刷新后读过的不再提醒）；没有存过就是空 Set，行为同旧版。
      const [alertAcks, setAlertAcks] = React.useState(() => new Set(readAlertAcks()))
      // R269：持久「待读达成」表（sessionId → 记录时刻）。DSH 重启后报 idle 也继续提醒，直到读过/被清。
      const [pendingDone, setPendingDone] = React.useState(readPendingDone)
      const pendingDoneRef = React.useRef(pendingDone)
      pendingDoneRef.current = pendingDone
      // 动画未读持久记忆：初始载入时一次性合并旧 pending-done 的 7 天内条目（迁移函数幂等，仅在此初始化调用）。
      // 旧 pendingDone 保留给 R269 自身状态兼容，但 buildRows 的第 14 参恒传空集合，恢复只走第 15 参 animUnread。
      const [animUnread, setAnimUnread] = React.useState(readInitialAnimUnread)
      const animUnreadRef = React.useRef(animUnread)
      animUnreadRef.current = animUnread
      const animStatusRef = React.useRef({ statusMap: null, stateMap: null })
      const dismissedTurnRef = React.useRef({})
      const prevAnimLiveRef = React.useRef({})
      // 断流重连基线：readingReady 变 false 的那一刻把「上一连接最后观测到的 completionUnread===true」集合存进 keepAnimLiveRef；
      // 同时在 brokenAnimLiveRef 记下断流帧的 statusMap，重连后据此只放行「断流帧里仍是 true」或「重连后新变 true」的 id 走 prevLive 清除，
      // 上一连接里先塌陷成 false 的（残留基线）绝不当作「亲眼见 true→false」。
      const keepAnimLiveRef = React.useRef({})
      const brokenAnimLiveRef = React.useRef({ map: null })
      const prevAnimCurrentRef = React.useRef({ seen: false, id: undefined })
      const [readingItems, setReadingItems] = React.useState(null)
      const readingItemsRef = React.useRef(null)
      readingItemsRef.current = readingItems
      const clearAnimUnread = React.useCallback((ids, clearLive) => { if (!Array.isArray(ids) || ids.length === 0) return
        const old = animUnreadRef.current !== null && typeof animUnreadRef.current === 'object' ? animUnreadRef.current : {}
        const next = Object.assign({}, old)
        let changed = false
        for (let i = 0; i < ids.length; i += 1) { const id = ids[i]
          if (typeof id !== 'string' || id === '') continue
          const ri = readingItemsRef.current !== null && readingItemsRef.current !== undefined
            ? (typeof readingItemsRef.current.get === 'function' ? readingItemsRef.current.get(id) : readingItemsRef.current[id]) : null
          const ct = ri !== undefined && ri !== null && typeof ri.completedTurn === 'number' && ri.completedTurn > 0 ? ri.completedTurn : 0
          const cur = Object.prototype.hasOwnProperty.call(next, id) ? next[id] : null
          const et = cur !== null && typeof cur === 'object' && typeof cur.turn === 'number' && cur.turn > ct ? cur.turn : ct
          if (!(dismissedTurnRef.current[id] >= et)) dismissedTurnRef.current[id] = et
          // clearLive：用户主动标为已读 / 一键已完成（markSessions(·,false)）时把 id 从上一连接基线里摘掉，
          // 避免 ack 延迟使基线残留 true 而被当成「断流重连后的残留基线」保留（openRow 不清，留给 prevLive 自然处理）。
          if (clearLive === true) { delete keepAnimLiveRef.current[id]; delete prevAnimLiveRef.current[id] }
          if (cur !== null) { delete next[id]; changed = true }
        }
        if (changed) { const saved = writeAnimUnread(next)
          animUnreadRef.current = saved
          setAnimUnread(saved)
        }
      }, [])
      // 手动「标为未读」（markSessions(ids,true) 成功）：解除 dismissed 锁并立即乐观补写未读记录（按当前可知的官方信息判 k），
      // 之后主 effect 在官方 completionUnread 到位时按同轮规则升级（done→abort/fail），不会降级。
      const restoreAnimUnread = React.useCallback((ids) => { if (!Array.isArray(ids) || ids.length === 0) return
        const old = animUnreadRef.current !== null && typeof animUnreadRef.current === 'object' ? animUnreadRef.current : {}
        const next = Object.assign({}, old)
        const sm0 = animStatusRef.current
        const now = Date.now()
        let changed = false
        for (let i = 0; i < ids.length; i += 1) { const id = ids[i]
          if (typeof id !== 'string' || id === '') continue
          delete dismissedTurnRef.current[id]
          const ri = readingItemsRef.current !== null && readingItemsRef.current !== undefined
            ? (typeof readingItemsRef.current.get === 'function' ? readingItemsRef.current.get(id) : readingItemsRef.current[id]) : null
          const ct = ri !== undefined && ri !== null && typeof ri.completedTurn === 'number' && isFinite(ri.completedTurn) && ri.completedTurn > 0 ? ri.completedTurn : 0
          const cur = Object.prototype.hasOwnProperty.call(next, id) ? next[id] : null
          if (cur !== null && (cur.turn || 0) >= ct) continue
          const kc = animKindFor(animStatusOf(sm0.statusMap, id), sm0.stateMap !== null && sm0.stateMap !== undefined ? animStatusOf(sm0.stateMap, id) : undefined, ri)
          const entry = { k: kc.k, at: now, turn: ct }
          if (kc.k === 'abort') entry.v = kc.v
          next[id] = entry
          changed = true
        }
        if (changed) { const saved = writeAnimUnread(next)
          animUnreadRef.current = saved
          setAnimUnread(saved)
        }
      }, [])
      const prevAlertLiveRef = React.useRef(null)
      const sawSessionsRef = React.useRef(false)
      const listIsLoaded = list !== null && list !== undefined && Array.isArray(list.ids)
      if (listIsLoaded && list.ids.length > 0) sawSessionsRef.current = true
      // 冷启动时 useSessions 可能先给空快照：只有真加载到过会话（或这次已经见过非空列表）才算列表就绪，
      // 避免空快照把持久表里的待读/确认误清。真把最后一个会话删掉时（见过非空→空）仍按就绪处理。
      const sessionsReady = listIsLoaded && (list.ids.length > 0 || sawSessionsRef.current)
      const clearPendingDone = React.useCallback((ids) => { if (!Array.isArray(ids) || ids.length === 0) return
        setPendingDone((old) => { let changed = false
          const next = Object.assign({}, old)
          for (let i = 0; i < ids.length; i += 1) { const id = ids[i]
            if (Object.prototype.hasOwnProperty.call(next, id)) { delete next[id]; changed = true }
          }
          if (!changed) return old
          writePendingDone(next)
          return next
        })
      }, [])
      const [density, setDensity] = React.useState(readDensity)
      const [hinted, setHinted] = React.useState(() => readFlag(HINT_KEY, false))
      const [flash, setFlash] = React.useState('')
      const [panelFlash, setPanelFlash] = React.useState(false)
      const [beat, setBeat] = React.useState(0)
      const [skin, setSkin] = React.useState(() => readSkin())
      const [iconStyle, setIconStyle] = React.useState(readIconStyle)
      const [iconRotate, setIconRotate] = React.useState(readIconRotate)
      const [iconPulse, setIconPulse] = React.useState(false)
      const iconStyleRef = React.useRef(iconStyle)
      iconStyleRef.current = iconStyle
      const iconRotateRef = React.useRef(iconRotate)
      iconRotateRef.current = iconRotate
      const fxRef = React.useRef(fx)
      fxRef.current = fx
      const iconPulseTimerRef = React.useRef(0)
      const iconRotateTimerRef = React.useRef(0)
      const iconRotateActiveRef = React.useRef(false)
      const iconFadeSeqRef = React.useRef(0)
      const iconFadeAnimsRef = React.useRef([])
      const [focusId, setFocusId] = React.useState('')
      const [filter, setFilter] = React.useState(readFilter)
      const [pinned, setPinned] = React.useState(readPinned)
      const [periodTags, setPeriodTags] = React.useState(readPeriodTags)
      const [periodView, setPeriodView] = React.useState(readPeriodView)
      const [periodGroupCollapsed, setPeriodGroupCollapsed] = React.useState(() => readFlag(PERIOD_GROUP_KEY, false))
      const [pinGroupCollapsed, setPinGroupCollapsed] = React.useState(() => readFlag(PIN_GROUP_KEY, false))
      const [groupFold, setGroupFold] = React.useState(readGroupFold)
      const [period, setPeriod] = React.useState(readPeriod)
      const [search, setSearch] = React.useState(readSearch)
      const [showMore, setShowMore] = React.useState(() => readFlag(SHOWMORE_KEY, false))
      const [moreStep, setMoreStep] = React.useState(0)
      const [demoFail, setDemoFail] = React.useState(() => demoFromUrl() || readDemoMode())
      const [hiddenIds, setHiddenIds] = React.useState(readHidden)
      const [archivedIds, setArchivedIds] = React.useState(() => new Set(ACTIVE_ARCHIVED))
      const [archivedItems, setArchivedItems] = React.useState(null)
      const [archiveOpen, setArchiveOpen] = React.useState(false)
      const [trashIds, setTrashIds] = React.useState([])
      const [trashItems, setTrashItems] = React.useState([])
      const [trashOpen, setTrashOpen] = React.useState(false)
      const [trashAllArmed, setTrashAllArmed] = React.useState(false)
      const archiveBtnRef = React.useRef(null)
      const trashBtnRef = React.useRef(null)
      const [trashedNow, setTrashedNow] = React.useState(() => new Set())
      // R227：未读（已达成）直接用 DSH 原版 SessionStatus.completionUnread（useSessionStatus 快照）。
      // R211 的插件本地账本（unread 本地表 / done-ack / 事件监听）整体退役。
      const statusMap = rawStatusMap
      animStatusRef.current = { statusMap: statusMap, stateMap: stateMap }
      const sessionStatusService = (() => { try { const svc = props.services
          const ui = svc !== null && svc !== undefined ? (svc.uiSession !== undefined && svc.uiSession !== null ? svc.uiSession : (typeof svc.get === 'function' ? svc.get('uiSession') : null)) : null
          return ui !== null && ui !== undefined && ui.sessionStatus !== undefined && ui.sessionStatus !== null ? ui.sessionStatus : null
        } catch (_) { return null }
      })()
      const [readingReady, setReadingReady] = React.useState(() => readReadingReady(sessionStatusService))
      const narrowCacheRef = React.useRef(null)
      // R248：只保留「当前选中且曾在窄版为完成态」的会话，避免点开未读完成行被原版标已读后从窄版消失；
      // 换到别的会话即释放，不能把所有旧 idle 都塞进 A 层（否则 R237 待机胶囊永远不触发）。
      const keepCurrentDoneRef = React.useRef({ seenCurrentId: undefined, pendingId: '', activeId: '', rows: null, currentId: undefined })
      React.useEffect(() => { setReadingReady(readReadingReady(sessionStatusService))
        const rr = sessionStatusService !== null && sessionStatusService !== undefined ? sessionStatusService.readingReady : null
        if (rr === null || rr === undefined || typeof rr.subscribe !== 'function') return undefined
        try { const off = rr.subscribe(() => setReadingReady(readReadingReady(sessionStatusService)))
          return typeof off === 'function' ? off : undefined
        } catch (_) { return undefined }
      }, [sessionStatusService])
      // 订阅官方 reading store（sessionStatus.reading.state：getSnapshot() -> { items, ready }，subscribe(fn)）。
      // 老桩 / 旧宿主没有 reading.state 时安全降级 readingItems = null（走信号 B、prevLive、openRow/markSessions）。
      React.useEffect(() => { const svc = sessionStatusService
        const store = svc !== null && svc !== undefined && svc.reading !== null && svc.reading !== undefined ? svc.reading.state : null
        if (store === null || store === undefined || typeof store.getSnapshot !== 'function') {
          readingItemsRef.current = null
          setReadingItems(null)
          return undefined
        }
        const pull = () => { let next = null
          try { const snap = store.getSnapshot()
            next = snap !== null && typeof snap === 'object' && snap.items !== undefined && snap.items !== null && typeof snap.items === 'object' ? snap.items : null
          } catch (_) { next = null }
          readingItemsRef.current = next
          setReadingItems((old) => sameReadingItems(old, next) ? old : next)
        }
        pull()
        if (typeof store.subscribe !== 'function') return undefined
        try { const off = store.subscribe(pull)
          return typeof off === 'function' ? off : undefined
        } catch (_) { return undefined }
      }, [sessionStatusService, readingReady])
      const markSessions = React.useCallback((ids, unread) => { if (!Array.isArray(ids) || ids.length === 0) return Promise.resolve(false)
        const svc = sessionStatusService
        if (svc === null || svc === undefined || typeof svc.mark !== 'function') return Promise.resolve(false)
        if (readReadingReady(svc) === false) return Promise.resolve(false)
        // R269：一键已完成 / 右键「标为已读」成功（unread=false）→ 同步清掉这些会话的持久待读标记与动画记忆；
        // 手动「标为未读」（unread=true）成功 → 解除 dismissedTurn 锁，允许官方后续正常重新记录。
        try { return Promise.all(ids.map((id) => svc.mark(id, unread))).then(() => { if (unread === false) { clearPendingDone(ids); clearAnimUnread(ids, true) }
            if (unread === true) restoreAnimUnread(ids)
            return true
          }, () => false) } catch (_) { return Promise.resolve(false) }
      }, [sessionStatusService, clearPendingDone, clearAnimUnread, restoreAnimUnread])
      const [widthPref, setWidthPref] = React.useState(readWidthPref)
      const [dragW, setDragW] = React.useState(readDragW)
      const [dragH, setDragH] = React.useState(readDragH)
      const [resizing, setResizing] = React.useState(false)
      const resizingRef = React.useRef(false)
      React.useEffect(() => { resizingRef.current = resizing }, [resizing])
      // R213 对抗审查抓的两个回归：① 拖宽中 place() 需要「正在拖到的实际宽」（旧代码读 offsetWidth）；
      // 现在由 startResize 的 onMove 记进 resizeWRef，不读布局。② 拖完整块松手要强制定位一次——
      // endDrag 算出的 dock 数值可能和拖前一样（居中带内水平拖），依赖数组不会变，旧代码靠「每帧都跑
      // effect」白捡回位；现在用 placeTick 显式顶一次。
      const resizeWRef = React.useRef(0)
      const [placeTick, setPlaceTick] = React.useState(0)
      const [sizes, setSizes] = React.useState({ rail: 0, card: 0 })
      const [menu, setMenu] = React.useState(null)
      // R262（P2-8）：窄版右键菜单「更多…」折叠——低频项（四角停靠/紧凑密度/动效/皮肤/管理/演示）默认收起
      const [menuMore, setMenuMore] = React.useState(false)
      // R239：窄版行内行动按钮全收进右键菜单，对应状态挂在 Board 上（全部 hook 位于条件 return 之前）
      const [compactAnsBusy, setCompactAnsBusy] = React.useState(false)
      const [compactStopArmed, setCompactStopArmed] = React.useState(false)
      const [compactStopping, setCompactStopping] = React.useState(false)
      const [compactStopError, setCompactStopError] = React.useState('')
      const compactStopArmTimer = React.useRef(0)
      const compactStopTimer = React.useRef(0)
      const compactStopErrTimer = React.useRef(0)
      React.useEffect(() => () => {
        if (compactStopArmTimer.current !== 0) { try { window.clearTimeout(compactStopArmTimer.current) } catch (_) {} }
        if (compactStopTimer.current !== 0) { try { window.clearTimeout(compactStopTimer.current) } catch (_) {} }
        if (compactStopErrTimer.current !== 0) { try { window.clearTimeout(compactStopErrTimer.current) } catch (_) {} }
      }, [])
      React.useEffect(() => { if (compactStopError !== '') showFlash(compactStopError)
      }, [compactStopError])
      const menuRef = React.useRef(null)
      const menuOpenerRef = React.useRef(null)
      const menuWasOpen = React.useRef(false)
      React.useLayoutEffect(() => { const el = menuRef.current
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
        if (!menuWasOpen.current) { const first = el.querySelector('[role="menuitem"],[role="menuitemradio"]')
          if (first !== null && first !== undefined && typeof first.focus === 'function') first.focus()
        }
        // 矮视口下菜单整体高过可用高度时，把四角区完整滚进菜单框（不裁剪、不放宽断言）
        if (menu.kind === 'head' && el.scrollHeight > el.clientHeight) {
          const corners = el.querySelectorAll('[data-corner]')
          if (corners.length > 0) {
            const firstCorner = corners[0]
            const lastCorner = corners[corners.length - 1]
            const need = lastCorner.offsetTop + lastCorner.offsetHeight - el.clientHeight + 6
            const roomAbove = firstCorner.offsetTop - 4
            if (need > 0 && need <= roomAbove) el.scrollTop = need
          }
        }
        menuWasOpen.current = true
        // R262：展开「更多…」会变高——菜单变高后要重新夹一次顶边（否则底部顶出视口、条目点不到）
      }, [menu, menuMore])
      const [renaming, setRenaming] = React.useState(null)
      const railRef = React.useRef(null)
      const cardRef = React.useRef(null)
      const cardElOf = () => { const node = cardRef.current
        if (node === null || node === undefined) return null
        return typeof node.querySelector === 'function' ? node.querySelector('.' + PREFIX + '-card') : null
      }
      const searchRef = React.useRef(null)
      const hintLeft = React.useRef(null)
      const hintRight = React.useRef(null)
      const rowEls = React.useRef(new Map())
      const [undo, setUndo] = React.useState(null)
      const undoTimer = React.useRef(0)
      const armUndo = (payload) => { setUndo(payload)
        if (undoTimer.current !== 0) window.clearTimeout(undoTimer.current)
        undoTimer.current = window.setTimeout(() => setUndo(null), 4000)
      }
      React.useEffect(() => () => { if (undoTimer.current !== 0) window.clearTimeout(undoTimer.current)
      }, [])
      const [atGroup, setAtGroup] = React.useState('')
      const [farScrolled, setFarScrolled] = React.useState(false)
      const [keysOpen, setKeysOpen] = React.useState(false)
      const keysRef = React.useRef(null)
      const keysOpenerRef = React.useRef(null)
      const bodyEl = React.useRef(null)
      const layoutRef = React.useRef(new Map())
      const groupLayoutRef = React.useRef([])
      const contentKeyRef = React.useRef('')
      const rowsSigRef = React.useRef('')
      const snapshotLayout = (box) => { if (box === null || box === undefined) return
        const table = new Map()
        const list = box.querySelectorAll('.' + PREFIX + '-row')
        for (let i = 0; i < list.length; i += 1) { const idAttr = list[i].getAttribute('data-rowid')
          if (idAttr !== null) table.set(idAttr, { top: list[i].offsetTop, h: list[i].offsetHeight, phase: list[i].getAttribute('data-phase') || '' })
        }
        layoutRef.current = table
        const groups = box.querySelectorAll('.' + PREFIX + '-group')
        const groupTable = []
        for (let i = 0; i < groups.length; i += 1) { groupTable.push({ top: groups[i].offsetTop, name: (groups[i].textContent || '').replace(/\d+$/, '') })
        }
        groupLayoutRef.current = groupTable
      }
      React.useEffect(() => { const box = bodyEl.current
        if (box === null || box === undefined) return undefined
        let alive = true
        const refresh = () => { if (alive) snapshotLayout(box) }
        if (document.fonts !== undefined && document.fonts !== null && document.fonts.ready !== undefined && typeof document.fonts.ready.then === 'function') { document.fonts.ready.then(refresh).catch(function () {})
        }
        const late1 = window.setTimeout(refresh, 350)
        const late2 = window.setTimeout(refresh, 1200)
        window.addEventListener('resize', refresh)
        return function () { alive = false
          window.clearTimeout(late1)
          window.clearTimeout(late2)
          window.removeEventListener('resize', refresh)
        }
      }, [])
      const scrollRafRef = React.useRef(0)
      const scrollTimerRef = React.useRef(0)
      const scrollBusyRef = React.useRef(false)
      const pendingGroupRef = React.useRef('')
      const syncAtGroup = () => { const box = bodyEl.current
        if (box === null || box === undefined) return
        const st = box.scrollTop
        if (st <= 2) { pendingGroupRef.current = ''
          return
        }
        const groups = groupLayoutRef.current
        let current = ''
        for (let i = 0; i < groups.length; i += 1) { if (groups[i].top <= st + 10) current = groups[i].name
        }
        if (current === '' && groups.length === 0) { const rows = layoutRef.current
          for (const row of rows.values()) { if (row.top + row.h <= st + 4) continue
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
      React.useEffect(() => { const box = bodyEl.current
        if (box === null || box === undefined) return undefined
        const onScroll = () => { scrollBusyRef.current = true
          if (box.getAttribute('data-scrolling') !== '1') box.setAttribute('data-scrolling', '1')
          if (scrollRafRef.current !== 0) return
          scrollRafRef.current = window.requestAnimationFrame(() => { scrollRafRef.current = 0
            syncAtGroup()
          })
          window.clearTimeout(scrollTimerRef.current)
          scrollTimerRef.current = window.setTimeout(() => { scrollBusyRef.current = false
            box.removeAttribute('data-scrolling')
            setAtGroup(pendingGroupRef.current)
            setFarScrolled(box.scrollTop > box.clientHeight)
            snapshotLayout(box)
          }, 160)
        }
        box.addEventListener('scroll', onScroll, { passive: true })
        return () => { box.removeEventListener('scroll', onScroll)
          box.removeAttribute('data-scrolling')
          if (scrollRafRef.current !== 0) window.cancelAnimationFrame(scrollRafRef.current)
          window.clearTimeout(scrollTimerRef.current)
        }
      }, [])
      const commitRename = (restoreFocus) => { const target = renaming
        if (target === null || target === undefined) return
        const next = String(target.value || '').trim()
        const wantFocus = restoreFocus === true
        const backToRow = () => { if (wantFocus) focusRowById(target.id)
        }
        if (next === '' || next === target.title) { setRenaming(null)
          backToRow()
          return
        }
        const fail = (msg) => { setFlash(msg)
          window.setTimeout(() => setFlash(''), 2200)
        }
        const failWhy = (r) => { const detail = r && r.error && typeof r.error.message === 'string' ? r.error.message : ''
          setRenaming(null)
          backToRow()
          fail(detail === '' ? t('renameFailed') : t('renameFailed') + '：' + detail)
        }
        let api = null
        try { api = props.services && typeof props.services.get === 'function' ? props.services.get('sessions') : null
        } catch (_) { api = null }
        if (api === null || api === undefined || typeof api.using !== 'function') { setRenaming(null)
          backToRow()
          fail(t('renameUnsupported'))
          return
        }
        setRenaming(null)
        let out
        try { out = api.using(target.id, { source: 'workspaceOperation' }, (ref) => { if (ref === null || ref === undefined) throw new Error('no reference')
            const binding = ref.binding
            const face = binding !== null && binding !== undefined ? binding.session : null
            if (face === null || face === undefined || typeof face.rename !== 'function') { throw new Error('session face has no rename')
            }
            return face.rename(next)
          })
        } catch (err) { backToRow()
          const detail = err && typeof err.message === 'string' ? err.message : ''
          fail(detail === '' ? t('renameFailed') : t('renameFailed') + '：' + detail)
          return
        }
        Promise.resolve(out).then((r) => { if (r && r.ok) backToRow()
          else failWhy(r)
        }, (err) => { backToRow()
          const detail = err && typeof err.message === 'string' ? err.message : ''
          fail(detail === '' ? t('renameFailed') : t('renameFailed') + '：' + detail)
        })
      }
      const resizeBounds = () => { const avail = dock.side === 'right' || !(sidebarEdge > 0)
          ? vw - EDGE * 2
          : vw - (sidebarEdge + EDGE) - EDGE
        const room = Math.max(80, avail - READING_RESERVE)
        return { min: Math.min(DRAG_MIN_W, room), max: Math.max(80, Math.min(DRAG_MAX_W, room)) }
      }
      const commitWidth = (w) => { setDragW(w)
        writeDragW(w)
      }
      const resetWidthAuto = () => { setDragW(0)
        writeDragW(0)
        showFlash(t('widthAuto'))
      }
      const onResizerKeyDown = (event) => { const k = event.key
        if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return
        event.preventDefault()
        event.stopPropagation()
        if (k === 'Home') { resetWidthAuto(); return }
        const el = cardRef.current
        const cur = dragW > 0 ? dragW : (el !== null && el !== undefined ? Math.round(el.getBoundingClientRect().width) : 0)
        const b = resizeBounds()
        if (k === 'End') { if (b.max !== cur) { commitWidth(b.max); showFlash(t('widthNow') + ' ' + b.max + 'px') }
          return
        }
        const step = event.shiftKey ? 4 : 16
        const dir = k === 'ArrowRight' ? 1 : -1
        const grow = dir * (dock.side === 'right' ? -1 : 1)
        const next = Math.max(b.min, Math.min(b.max, Math.round(cur + grow * step)))
        if (next === cur) return
        commitWidth(next)
        showFlash(t('widthNow') + ' ' + next + 'px')
      }
      const onResizerDoubleClick = (event) => { event.preventDefault()
        event.stopPropagation()
        resetWidthAuto()
      }
      const heightBounds = (top) => ({ min: DRAG_MIN_H, max: Math.max(DRAG_MIN_H, Math.round(vh - top - 8)) })
      const commitHeight = (h) => { setDragH(h)
        writeDragH(h)
      }
      const resetHeightAuto = () => { setDragH(0)
        writeDragH(0)
        showFlash(t('heightAuto'))
      }
      const anchorTopForHeight = () => { const el = cardElOf()
        const rect = el !== null && el !== undefined ? el.getBoundingClientRect() : null
        const top = rect !== null ? Math.round(rect.top) : (dock.center ? 8 : dock.top)
        if (dock.center) { const nd = { side: dock.side, center: false, top }
          setDock(nd)
          writeDock(nd)
        }
        return top
      }
      const onHeightResizerKeyDown = (event) => { const k = event.key
        if (k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'Home' && k !== 'End') return
        event.preventDefault()
        event.stopPropagation()
        if (k === 'Home') { resetHeightAuto(); return }
        const el = cardElOf()
        const rect = el !== null && el !== undefined ? el.getBoundingClientRect() : null
        const cur = dragH > 0 ? dragH : (rect !== null ? Math.round(rect.height) : DRAG_MIN_H)
        const top = rect !== null ? Math.round(rect.top) : (dock.center ? 8 : dock.top)
        const b = heightBounds(top)
        if (k === 'End') { if (b.max !== cur) { if (dock.center) anchorTopForHeight(); commitHeight(b.max); showFlash(t('heightNow') + ' ' + b.max + 'px') }
          return
        }
        const step = event.shiftKey ? 4 : 16
        const next = Math.max(b.min, Math.min(b.max, Math.round(cur + (k === 'ArrowDown' ? step : -step))))
        if (next === cur) return
        if (dock.center) anchorTopForHeight()
        commitHeight(next)
        showFlash(t('heightNow') + ' ' + next + 'px')
      }
      const onHeightResizerDoubleClick = (event) => { event.preventDefault()
        event.stopPropagation()
        resetHeightAuto()
      }
      const startHeightResize = (event) => { if (event.button !== 0) return
        try { event.preventDefault(); event.stopPropagation() } catch (_) {}
        const el = cardElOf()
        if (el === null || el === undefined) return
        const rect = el.getBoundingClientRect()
        const prevDock = { side: dock.side, center: dock.center, top: dock.top }
        const wasCentered = dock.center === true
        const top = Math.round(rect.top)
        if (wasCentered) { const nd = { side: dock.side, center: false, top }
          setDock(nd)
          writeDock(nd)
        }
        const startY = event.clientY
        const startH = Math.round(rect.height)
        const b = heightBounds(top)
        let lastH = startH
        const onMove = (e) => { const next = Math.round(startH + (e.clientY - startY))
          lastH = Math.max(b.min, Math.min(b.max, next))
          el.style.height = lastH + 'px'
        }
        let done = false
        const cleanup = () => { window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', finish)
          window.removeEventListener('pointercancel', finish)
          setResizing(false)
          resizingRef.current = false
        }
        const finish = () => { if (done) return
          done = true
          cleanup()
          if (lastH === startH) { if (wasCentered) { setDock(prevDock); writeDock(prevDock) }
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
      const startResize = (event) => { try { event.preventDefault()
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
        resizeWRef.current = lastW
        const host = typeof el.closest === 'function' ? el.closest('.dsh-pitwall-node') : null
        const onMove = (e) => { const next = Math.round(startW + (e.clientX - startX) * side)
          lastW = Math.max(b.min, Math.min(b.max, next))
          resizeWRef.current = lastW
          if (host !== null && host !== undefined) host.style.setProperty('--pw-resize-w', lastW + 'px')
          el.style.width = lastW + 'px'
          if (dock.side === 'right') { const nx = Math.max(EDGE, vw - lastW - EDGE)
            el.style.transform = 'translate3d(' + Math.round(nx) + 'px,' + startY + 'px,0)'
          }
        }
        let done = false
        const cleanup = () => { window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', finish)
          window.removeEventListener('pointercancel', finish)
          resizeWRef.current = 0
          if (host !== null && host !== undefined) { setResizing(false)
            resizingRef.current = false
            host.style.removeProperty('--pw-resize-w')
          }
        }
        const finish = () => { if (done) return
          done = true
          cleanup()
          if (lastW === Math.round(startW)) return
          commitWidth(lastW)
          showFlash(t('widthNow') + ' ' + lastW + 'px')
        }
        resizingRef.current = true
        setResizing(true)
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', finish)
        window.addEventListener('pointercancel', finish)
      }
      const jumpToCurrent = () => { if (currentId === undefined || currentId === null) return
        const el = rowEls.current.get(currentId)
        if (el === undefined || el === null) { if (typeof showFlash === 'function') showFlash(t('jumpMissing'))
          return
        }
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        } catch (_) { el.scrollIntoView()
        }
        el.setAttribute('data-jump', '1')
        window.setTimeout(() => el.removeAttribute('data-jump'), 1200)
      }
      const prevTops = React.useRef(null)
      const orderIds = React.useRef(null)
      const centerH = React.useRef({ rail: 0, card: 0 })
      const structure = React.useRef('')
      const dragRef = React.useRef(null)
      const rafRef = React.useRef(0)
      const pendingRef = React.useRef(null)
      const suppressClick = React.useRef(false)
      const lastWait = React.useRef(0)
      const lastFail = React.useRef(0)
      const [failPing, setFailPing] = React.useState(false)
      const [, setTick] = React.useState(0)
      const pingTimer = React.useRef(0)
      const flashTimer = React.useRef(0)
      const titleStash = React.useRef(null)
      const closeMenu = React.useCallback((restoreFocus) => { setConfirmAct('')
        setCompactAnsBusy(false)
        setCompactStopArmed(false)
        const stash = titleStash.current
        if (stash !== null && stash !== undefined) { try { if (stash.el !== null && typeof stash.el.setAttribute === 'function') { stash.el.setAttribute('title', stash.title)
            }
          } catch (_) {}
          titleStash.current = null
        }
        setMenu(null)
        setMenuMore(false)
        menuWasOpen.current = false
        if (restoreFocus !== false) { const op = menuOpenerRef.current
          if (op !== null && op !== undefined && op.isConnected === true && typeof op.focus === 'function') { try { op.focus() } catch (_) {}
          }
        }
        setConfirmAct('')
      }, [])
      const onMenuKeyDown = (event) => { const root = menuRef.current
        if (root === null || root === undefined) return
        const items = Array.prototype.slice.call(root.querySelectorAll('[role="menuitem"],[role="menuitemradio"]'))
          .filter((x) => x.offsetParent !== null && !x.disabled)
        if (items.length === 0) return
        const active = document.activeElement
        const idx = items.indexOf(active)
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') { event.preventDefault()
          event.stopPropagation()
          let next = idx
          if (event.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length
          else if (event.key === 'ArrowUp') next = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length
          else if (event.key === 'Home') next = 0
          else if (event.key === 'End') next = items.length - 1
          items[next].focus()
        } else if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault()
          event.stopPropagation()
          closeMenu(true)
        }
      }
      React.useEffect(() => { const onResize = () => setViewport(viewport())
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [])
      const skipIds = skipIdsOf(hiddenIds, archivedIds, trashedNow)
      const periodTagIds = new Set()
      for (const pk of Object.keys(periodTags)) { const pv = periodTags[pk]
        if (pv !== undefined && pv !== null && pv.key !== 'none') periodTagIds.add(pk)
      }
      const mode = modeOf(expanded, vw, dock.side, sidebarEdge, widthPref, dragW, READING_RESERVE)
      // R250：全模式统一 2s 桶；满宽时间标签也是分钟级，updatedAt 只影响排序/今日筛选，
      // 跨 2s 桶立即重渲染；午夜是 2000ms 整数倍，跨午夜必跨桶。相等函数引用保持稳定。
      // R230：窄版隐藏了筛选 chip（.filters display:none），不能让满宽留下的 fail/done/today 等隐藏 filter 暗中截断四类聚焦集合；
      // 窄版 buildRows 固定按 'all' 取（scope showAll 与 search 仍照常生效），满宽照旧传 filter。
      // 持久恢复统一走第 15 参 animUnread（done/fail/abort 全覆盖）；第 14 参旧 pendingDone 恒传空集合防双表冲突。
      const allRows = buildRows(list, statusMap, showAll, currentId, t, stateMap, mode === 'compact' ? 'all' : filter, demoFail, search, skipIds, orderIds.current, periodTagIds, workspaceScope, EMPTY_ANIM_DONE_SET, animUnread)
      for (let pi = 0; pi < allRows.length; pi += 1) { const tg = periodTags[allRows[pi].id]
        if (tg !== undefined && tg !== null && tg.key !== 'none') allRows[pi].periodTag = tg
      }
      // R248：记录/释放当前完成会话。openRow 在点击瞬间把完成行放进 pendingId，
      // 等 currentId 真正切过来时激活，覆盖「切当前会话」与「原版标已读」同帧发生的竞态。
      const keepDone = keepCurrentDoneRef.current
      keepDone.rows = allRows
      keepDone.currentId = currentId
      if (keepDone.seenCurrentId !== currentId) {
        keepDone.activeId = keepDone.pendingId !== '' && keepDone.pendingId === currentId ? keepDone.pendingId : ''
        keepDone.pendingId = ''
        keepDone.seenCurrentId = currentId
      }
      const keepCurrentRow = allRows.find((row) => row.isCurrent === true)
      if (keepCurrentRow !== undefined && keepCurrentRow !== null && keepCurrentRow.phase === 'done') keepDone.activeId = keepCurrentRow.id
      if (keepDone.activeId !== currentId) keepDone.activeId = ''
      const keepCurrentDoneId = keepDone.activeId
      // R237：待机判定与胶囊尺寸提前算好，供 place() / applyWidth() 与渲染共用（不读 offsetWidth）
      const narrowLiveReady = readReadingReady(sessionStatusService)
      const compactTiers = mode === 'compact' ? compactTierRows(allRows, Date.now(), keepCurrentDoneId) : null
      // R238：窄版底栏只保留状态计数 + 定位当前 + 异常提示；低频管理入口收进表头右键菜单
      const compactFoot = mode === 'compact'
      const standby = mode === 'compact' && narrowLiveReady === true && compactTiers !== null
        && compactTiers.a.length === 0 && compactTiers.b.length === 0 && !standbyDismissed
      standbyRef.current = standby
      const placeCardW = cardWOf(mode, vw, dragW, dock.side, sidebarEdge, READING_RESERVE)
      React.useEffect(() => { if (stateMap === null || stateMap === undefined || typeof stateMap.forEach !== 'function') return
        const cur = readPeriodTags()
        let changed = false
        stateMap.forEach((v, id) => { if (v === null || v === undefined || v.period === null || v.period === undefined) return
          if (cur[id] !== undefined) return
          const p = v.period
          if (p === null || typeof p !== 'object' || typeof p.key !== 'string') return
          if (PERIOD_KEYS.indexOf(p.key) < 0) return
          cur[id] = { key: p.key, label: typeof p.label === 'string' ? p.label.slice(0, 20) : '', source: 'auto', at: Date.now(), evidence: typeof p.evidence === 'string' ? p.evidence.slice(0, 120) : '', }
          changed = true
        })
        if (changed) { writePeriodTags(cur); setPeriodTags(cur) }
      }, [stateMap])
      const counts = countsOf(allRows)
      const chipCounts = allRows.tally !== undefined ? allRows.tally : counts
      // 提醒层（R268）：达成未读 / 阻塞待处理（wait/fail）在用户点开对应行之前持续强调。
      // 判定：done 跟随 DSH completionUnread（row.unread）；wait/fail 用本地确认表 alertAcks ——
      // 点行（openRow）记下 kind|id，相位一离开就清掉，下次再发生会重新强提醒。
      const alertInfo = (() => {
        const alertCounts = { wait: 0, fail: 0, done: 0 }
        const list = []
        for (let ai = 0; ai < allRows.length; ai += 1) { const r = allRows[ai]
          if (r === null || r === undefined) continue
          const ep = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
          if (ep !== 'done' && ep !== 'wait' && ep !== 'fail') continue
          if (ep === 'done' && r.unread !== true) continue
          const sig = ep + '|' + r.id
          if (alertAcks.has(sig)) continue
          list.push({ id: r.id, kind: ep, sig })
          alertCounts[ep] += 1
        }
        let kind = ''
        if (alertCounts.wait > 0) kind = 'wait'
        else if (alertCounts.fail > 0) kind = 'fail'
        else if (alertCounts.done > 0) kind = 'done'
        return { list: list, counts: alertCounts, kind: kind, count: kind === '' ? 0 : alertCounts[kind] }
      })()
      const alertKindById = new Map()
      const alertSigById = new Map()
      ;['wait', 'fail', 'done'].forEach((k) => {
        for (let ai = 0; ai < alertInfo.list.length; ai += 1) { const a = alertInfo.list[ai]
          if (a.kind !== k) continue
          alertKindById.set(a.id, a.kind)
          alertSigById.set(a.id, a.sig)
        }
      })
      // K3：ack 清理看「未过滤的全量相位表」，不看被 filter/search/showAll/hidden/折叠/limit 截过的 allRows。
      // 否则点开→相位一变、行从 allRows 消失→旧 ack 残留→下次同类事件被吞。过滤只是暂时移出视野：
      // 相位没变就保留 ack（不误清刚点过的确认），相位变了/会话不在了即使不在 allRows 也清。
      // 口径与 buildRows 的 effectivePhaseOf 一致：自相位 + 子会话只贡献 wait / run（R278：子失败不上浮）。
      // R281：子会话同样按 byId 全量收集（含不进 ids 的 catalog / retained fallback 行），running 口径同
      // kidRunningOf：statusMap 优先，缺失/undefined 时回退 byId 行的 running。
      const livePhaseById = (() => {
        const allIds = list !== null && list !== undefined && Array.isArray(list.ids) ? list.ids : []
        const byId = list !== null && list !== undefined && list.byId ? list.byId : {}
        const kidsWait = new Set()
        const kidsRun = new Set()
        const kidRunningOfLive = (kidId) => { const kst = statusOf(statusMap, kidId)
          if (kst !== undefined && kst !== null && kst.running !== undefined && kst.running !== null) return kst.running === true
          const ksum = byId[kidId]
          return ksum !== undefined && ksum !== null && ksum.running === true
        }
        for (const s of Object.values(byId)) {
          if (s === null || s === undefined || s.origin !== 'subagent') continue
          const pid = typeof s.parentId === 'string' ? s.parentId : ''
          if (pid === '') continue
          const kst = statusOf(statusMap, s.id)
          if (kst !== undefined && kst !== null && kst.pendingInteraction !== undefined && kst.pendingInteraction !== null) { kidsWait.add(pid); continue }
          if (kidRunningOfLive(s.id)) kidsRun.add(pid)
        }
        const phases = new Map()
        for (let i = 0; i < allIds.length; i += 1) { const s = byId[allIds[i]]
          if (s === null || s === undefined || s.origin === 'subagent') continue
          const st = statusOf(statusMap, s.id)
          const sm = stateMap !== null && stateMap !== undefined ? stateMap.get(s.id) : undefined
          let ph = phaseOf(s, st, sm)
          if (ph === 'wait' || kidsWait.has(s.id)) ph = 'wait'
          else if (ph === 'run' || kidsRun.has(s.id)) ph = 'run'
          phases.set(s.id, ph)
        }
        return phases
      })()
      const alertAckRef = React.useRef(null)
      alertAckRef.current = alertSigById
      const alertAckKey = Array.from(livePhaseById.entries()).map((e) => e[0] + ':' + e[1]).join(',')
      const demoAlertKind = demoFail === true ? 'fail' : (demoFail === 'wait' || demoFail === 'fail' || demoFail === 'done') ? demoFail : ''
      // R269：openRow 记 ack 前要确认「DSH 当前相位（或演示态）确实处在这个提醒 kind」——
      // 重启恢复出来的 done 行 DSH 侧其实是 idle，去掉持久待读就不再提醒，不该留一个会压住
      // 下次「标为未读 / 再达成」的旧 ack。用 ref 取当帧最新值（openRow 是 useCallback，不挂这些依赖）。
      const openerCtxRef = React.useRef({ live: null, demoKind: '' })
      openerCtxRef.current = { live: livePhaseById, demoKind: demoAlertKind }
      React.useEffect(() => { if (readingReady !== true || sessionsReady !== true) return
        setAlertAcks((old) => {
          if (old.size === 0) return old
          let changed = false
          const next = new Set()
          old.forEach((sig) => { const cut = sig.indexOf('|')
            const kind = cut < 0 ? '' : sig.slice(0, cut)
            const id = cut < 0 ? sig : sig.slice(cut + 1)
            const live = livePhaseById.get(id)
            if (live === undefined) { changed = true; return }
            if (live !== kind) { if (demoAlertKind === kind) { next.add(sig); return } changed = true; return }
            next.add(sig)
          })
          return changed ? next : old
        })
      }, [alertAckKey, readingReady, sessionsReady])
      // R269：已确认表持久化。K3 清理从 Set 里删掉旧确认后，这里同步写回 localStorage；
      // 冷启动 readingReady/会话列表未就绪时上面的清理不跑，所以不会把持久确认误删。
      React.useEffect(() => { writeAlertAcks(Array.from(alertAcks)) }, [alertAcks])
      // R269：持久「待读达成」的记录与清理（一次 effect 里算完，只在真的变了才写盘 + setState）。
      // 记录：本次运行里 DSH 报 done（completionUnread=true）且不在主视图当前会话、也没被确认过的 id。
      // 清理：① openRow 成功 / markSessions(false) 成功时直接清（见 openRow / markSessions）；
      //       ② 这里是状态驱动的兜底：当前会话(isCurrent)、不在会话列表、相位离开 done/idle、
      //          同一运行期亲眼看到 DSH 的 unread 从 true→false（live done→idle）。
      // 重启后 DSH 报 idle 不在清理条件里（旧历史按已读处理），所以持久表能继续提醒。
      React.useEffect(() => { if (readingReady !== true || sessionsReady !== true) return
        const prev = prevAlertLiveRef.current
        const next = Object.assign({}, pendingDoneRef.current)
        let changed = false
        livePhaseById.forEach((ph, id) => { if (ph !== 'done') return
          if (id === currentId) return
          if (alertAcks.has('done|' + id)) return
          if (Object.prototype.hasOwnProperty.call(next, id)) return
          next[id] = Date.now()
          changed = true
        })
        const keys = Object.keys(next)
        for (let i = 0; i < keys.length; i += 1) { const id = keys[i]
          const live = livePhaseById.get(id)
          let drop = false
          if (live === undefined) drop = true
          else if (id === currentId) drop = true
          else if (live !== 'done' && live !== 'idle') drop = true
          else if (live === 'idle' && prev !== null && prev.get(id) === 'done') drop = true
          if (drop) { delete next[id]; changed = true }
        }
        prevAlertLiveRef.current = new Map(livePhaseById)
        if (changed) { writePendingDone(next); setPendingDone(next) }
      }, [alertAckKey, currentId, alertAcks, readingReady, sessionsReady])
      // 动画未读持久记忆的记录与清理（纯 localStorage，不碰网络）：
      // - 未就绪（readingReady!==true 或 sessionsReady!==true）：不动表、清空 prevAnimLiveRef 观测基线、只同步 currentId ref；
      // - 就绪：先用上一次 prevAnimLiveRef.current 计算，算完再更新为本次 completionUnread===true 集合（顺序不能反）。
      React.useEffect(() => {
        const prevCur = prevAnimCurrentRef.current
        const currentChanged = prevCur !== null && prevCur.seen === true && prevCur.id !== currentId
        prevAnimCurrentRef.current = { seen: true, id: currentId }
        const listIds = list !== null && list !== undefined && Array.isArray(list.ids) ? list.ids : []
        const listById = list !== null && list !== undefined && list.byId ? list.byId : {}
        // 同页断流时 setReadingReady(false) 与 statusMap 塌陷可能落在同一个 React 批次里：effect 闭包里 readingReady 仍是上一帧的 true，
        // 但 sessionStatus 服务此刻的真实 readingReady 已是 false。以服务当前快照为准判定「本次就绪」，否则会把断流错当成「看见 completionUnread true→false」而误删记忆
        // （无 readingReady 服务 / 老桩时 readReadingReady 恒为 true，行为不变）。
        const readyNow = readReadingReady(sessionStatusService)
        if (readingReady !== true || readyNow !== true || sessionsReady !== true) {
          // 进入未就绪（冷启动首段 / 同页断流）：先把「上一连接最后观测到的 completionUnread===true 集合」冻结进 keepAnimLiveRef，
          // 并把本帧 statusMap 记为断流帧；prevAnimLiveRef 清空作为下一次就绪连接的新基线。冷启动时 prevAnimLiveRef 本来就是空的，冻进去的是 {}。
          keepAnimLiveRef.current = Object.assign({}, prevAnimLiveRef.current)
          brokenAnimLiveRef.current.map = statusMap
          prevAnimLiveRef.current = {}
          return
        }
        const prevLive = prevAnimLiveRef.current
        const brokenMap = brokenAnimLiveRef.current.map
        // 刚经历过 readingReady!==true：上一连接基线是 keepAnimLiveRef（断流重置逻辑保留）；否则就是上一帧 prevAnimLiveRef。
        const baseLive = brokenMap !== null && brokenMap !== undefined ? keepAnimLiveRef.current : prevLive
        const nextLive = {}
        for (let i = 0; i < listIds.length; i += 1) { const id = listIds[i]
          const st = animStatusOf(statusMap, id)
          if (st !== undefined && st !== null && st.completionUnread === true) nextLive[id] = true
        }
        // 断流重连区分「残留基线」与「持续为 true」：断流帧里仍为 true 的 id 不受 prevLive 约束（上一连接观测不可信，交给信号 A/B 与后续就绪连接判定）；
        // 断流帧里已是 false/缺失而 baseLive 里仍是 true 的（断流与重连之间才塌陷的残留基线）也不当作亲眼 true→false；
        // 只有本连接里新变成 completionUnread===true（nextLive 有、brokenMap 里没有）的 id 才正常走 prevLive 清除。
        const liveBroken = {}
        if (brokenMap !== null && brokenMap !== undefined) { for (const id of Object.keys(baseLive)) { if (baseLive[id] !== true) continue
            // brokenMap 可能是 Map 也可能已经是快照数组（[id, st] 对），统一用 animStatusOf 取。
            const bs = animStatusOf(brokenMap, id)
            const bTrue = bs !== undefined && bs !== null && bs.completionUnread === true
            if (bTrue || nextLive[id] !== true) liveBroken[id] = true
          } }
        const prev = animUnreadRef.current
        const next = computeAnimUnreadNext(prev, {
          now: Date.now(), readingReady: readingReady, sessionsReady: sessionsReady,
          ids: listIds, byId: listById, statusMap: statusMap, stateMap: stateMap,
          readingItems: readingItems, currentId: currentId, currentChanged: currentChanged,
          isVisible: typeof document === 'undefined' || document.visibilityState !== 'hidden',
          dismissed: dismissedTurnRef.current, prevLive: baseLive, broken: liveBroken,
        })
        // 本轮跳过了 prevLive 清除的 id（因刚断流重连）把其「上一连接基线」带到下一次就绪帧；其余 id 以本帧 nextLive 为新基线。
        const keepLive = next !== null && typeof next === 'object' && next[ANIM_KEEP_LIVE] !== null && typeof next[ANIM_KEEP_LIVE] === 'object' ? next[ANIM_KEEP_LIVE] : null
        const mergedLive = {}
        for (const id of Object.keys(nextLive)) mergedLive[id] = true
        if (keepLive !== null) { for (const id of Object.keys(keepLive)) { if (keepLive[id] === true && baseLive[id] === true && mergedLive[id] !== true) mergedLive[id] = true } }
        keepAnimLiveRef.current = {}
        brokenAnimLiveRef.current.map = null
        prevAnimLiveRef.current = mergedLive
        if (next !== prev) {
          for (const id of Object.keys(prev)) { if (Object.prototype.hasOwnProperty.call(next, id)) continue
            const e = prev[id]
            let turn = e !== null && typeof e === 'object' && typeof e.turn === 'number' && e.turn > 0 ? e.turn : 0
            if (readingItems !== null && readingItems !== undefined) { const rr = typeof readingItems.get === 'function' ? readingItems.get(id) : readingItems[id]
              if (rr !== undefined && rr !== null && typeof rr.completedTurn === 'number' && rr.completedTurn > turn) turn = rr.completedTurn
            }
            if (!(dismissedTurnRef.current[id] >= turn)) dismissedTurnRef.current[id] = turn
          }
          const saved = writeAnimUnread(next)
          animUnreadRef.current = saved
          setAnimUnread(saved)
        }
      }, [list, statusMap, stateMap, readingItems, currentId, readingReady, sessionsReady])
      const alertLabelText = alertInfo.kind === '' ? '' : t(alertInfo.kind === 'done' ? 'remindDone' : alertInfo.kind === 'wait' ? 'remindWait' : 'remindFail') + ' ' + String(alertInfo.count)
      // R270 返工：不再渲染整卡环（.cardalert）——只保留克制的小计数徽标（16px 高、无光晕/无动画）；
      // 提醒力量全部落在目标行的 .rowalert + 放大 .remind 上；rail 不做整卡提醒。
      const cardAlertNodes = alertInfo.kind === '' ? []
        : [h('span', { className: PREFIX + '-cardbadge', 'aria-hidden': 'true', key: 'sk-cardbadge' }, alertLabelText)]
      const runBadgeNode = h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } }, h('i', { style: { background: DOT.run, marginBottom: 0 } }), h('b', { style: { fontWeight: 500 } }, String(chipCounts.run) + ' ' + t('running')))
      // R241：窄版状态带用紧凑短标取代全称计数（读屏仍给全称）。
      // R255：去掉独立圆点与「·」分隔符——语义色单字本身就是标签（跑/等/败），紧跟数字。
      // 方案 D（纯数字着色）：单字不再显示（保留 data-r241-short 节点并把 short 设为 display:none），
      // 只显示按语义色着色的数字（跑=DOT.run / 等=DOT.wait / 败=DOT.fail），顺序固定 跑→等→败、组内 gap 3px；
      // 右侧宽度从约 50px 降到约 22px，264 宽普通值回到 fit=2、四枚指标小图标可见。语义（title/aria 全称）不变。
      const compactStatusNode = (() => {
        const parts = []
        const aria = []
        // R259（P0-1）：点三态数字跳到下一条同状态会话（再点下一条、循环）。
        // 候选＝当前 allRows 里有效相位（groupPhase ?? phase）等于该状态的会话，顺序同列表；
        // 走同一个 openRow（含 R248 的完成行保持、不可切换时的 flash）。
        const jump = (key) => { const list = []
          for (let i = 0; i < allRows.length; i += 1) { const r = allRows[i]
            const gp = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
            if (gp === key) list.push(r.id)
          }
          if (list.length === 0) return
          const cur = jumpCursorRef.current[key]
          let at = typeof cur === 'string' ? list.indexOf(cur) : -1
          if (at < 0 && typeof currentId === 'string') at = list.indexOf(currentId)
          const next = list[(at + 1) % list.length]
          jumpCursorRef.current[key] = next
          openRow(next)
        }
        const push = (key, num, short, full) => {
          if (!(num > 0)) return
          parts.push(h('button', { key: 'st-' + key, type: 'button', 'data-r241-k': key, 'data-r241-jump': key,
            title: String(num) + ' ' + full + ' · ' + t('jumpNextHint'), 'aria-label': String(num) + ' ' + full + ' · ' + t('jumpNextHint'),
            onClick: (event) => { if (event !== null && event !== undefined && typeof event.stopPropagation === 'function') event.stopPropagation()
              jump(key)
            },
            // R261：命中区扩展 —— 按钮盒仍只有 9px 字那么高（≈10px），底栏 24px 里其余地方全是 grab 拖动区，鼠标稍偏就是巴掌、点不到。
            // 不改盒模型（不 padding、不 margin）：按钮里放一个绝对定位的透明 <i> 当「命中扩展层」——
            // 上下各伸出 7px（盖满底栏 20px 内高）；R301（drag-smooth B6）起左右改为 0：不再横向溢出到相邻计数之间/底栏空隙，
            // 底栏里的空隙仍是可按住拖动面板的 foot 本体。不占布局、不改宽度、文字位置不变；点击/键盘仍落在按钮上。
            style: { position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '1px', flex: 'none', whiteSpace: 'nowrap', lineHeight: '1', margin: '0', padding: '0', border: '0', background: 'transparent', font: 'inherit', color: 'inherit', cursor: 'pointer' } },
            h('span', { 'data-r241-short': key, 'aria-hidden': 'true', style: { display: 'none' } }, short),
            h('b', { style: { fontSize: '9px', fontWeight: 600, lineHeight: '1', color: DOT[key], fontVariantNumeric: 'tabular-nums', letterSpacing: '-.02em' } }, String(num)),
            h('i', { 'aria-hidden': 'true', 'data-hit': key, style: { position: 'absolute', left: '0', right: '0', top: '-7px', bottom: '-7px' } })))
          aria.push(String(num) + ' ' + full)
        }
        push('run', chipCounts.run || 0, '跑', t('running'))
        push('wait', chipCounts.wait || 0, '等', t('waiting'))
        push('fail', chipCounts.fail || 0, '败', t('fail'))
        if (parts.length === 0) {
          parts.push(h('span', { key: 'st-idle', 'data-r241-k': 'idle', title: t('idle'), style: { display: 'inline-flex', alignItems: 'center', gap: '2px', flex: 'none' } },
            h('span', { style: { fontSize: '9px', fontWeight: 600, lineHeight: '1', color: DOT.idle } }, '闲')))
          aria.push(t('idle'))
        }
        return h('span', { 'data-r241-status': '1', role: 'group', 'aria-label': aria.join(' '), style: { display: 'inline-flex', alignItems: 'center', gap: '3px', flex: 'none', flexWrap: 'nowrap', whiteSpace: 'nowrap', lineHeight: '1' } }, parts)
      })()
      // R254：窄版在跑指标并入底栏（不再单独占一行）。只在 compact 且有在跑行时出现。
      // R230/R233：窄版两层可见集合（A 重点 + B 1 小时内）先算好，底栏汇总与候选都只看这批真实显示的行。
      // 仅窄版维护「上次 readingReady=true 的可见项」缓存（带原 compactRow 标记，避免重连期间行高/形态闪变）；
      // 未就绪期间按当前 allRows 过滤掉已删除会话 id，列表不塌成空态；满宽/窄条不读也不污染缓存。
      let narrowItems = null
      if (mode === 'compact') { const readyItems = compactTiers.a.map((row) => ({ row, compactRow: false })).concat(compactTiers.b.map((row) => ({ row, compactRow: true })))
        if (narrowLiveReady) { narrowCacheRef.current = readyItems; narrowItems = readyItems }
        else if (narrowCacheRef.current !== null) { const alive = new Set(allRows.map((row) => row.id))
          narrowItems = narrowCacheRef.current.filter((it) => alive.has(it.row.id))
        } else narrowItems = readyItems
      }
      // R263（P0-3）：列出所有在跑行（当前在跑排第一），底栏指标可以「1/N」切换主体——只切指标，不切走当前会话。
      // R281：候选与右侧「跑 N」计数同源（有效相位 eff = groupPhase ?? phase），自身在跑优先于只有子会话在跑。
      // 汇总口径：候选/汇总都只取窄版实际显示的行，不拿 allRows 里没显示的行凑数。
      const visibleRunRows = mode === 'compact' && narrowItems !== null ? narrowItems.map((it) => it.row) : allRows
      const runRows = selectRunBarRows(visibleRunRows)
      const runPageCount = runRows.length
      const runPage = runPageCount > 1 ? ((runPick % runPageCount) + runPageCount) % runPageCount : 0
      const runRow = runRows.length > 0 ? runRows[runPage] : null
      // 汇总签名只用行字段（绝不用每次新建的 allRows 数组身份）；可见行/字段没变时 useMemo 直接复用上次纯算术结果。
      const runAggSig = (() => { if (mode !== 'compact') return ''
        const parts = []
        for (let i = 0; i < visibleRunRows.length; i += 1) { const r = visibleRunRows[i]
          if (r === null || r === undefined) continue
          const st = r.state !== undefined && r.state !== null ? r.state : null
          const sc = r.subCounts !== undefined && r.subCounts !== null ? r.subCounts : null
          const tt = st !== null && st.ttft !== undefined && st.ttft !== null ? st.ttft : null
          const step = st !== null && st.step !== undefined && st.step !== null ? st.step : null
          const eff = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
          parts.push(r.id + ':' + eff + ':' + r.phase + ':' + (st !== null ? String(st.spdRate) : '') + ':' + (st !== null ? String(st.total) : '') + ':' + (tt !== null ? String(tt.ms) + '/' + String(tt.steps) : '') + ':' + (step !== null ? String(step.startedAt) + '/' + String(step.firstTokenAt) : '') + ':' + (sc !== null ? String(sc.running) : '') + ':' + (sc !== null ? String(sc.total) : ''))
        }
        return parts.join('|')
      })()
      const runAgg = React.useMemo(() => summarizeRunRows(visibleRunRows), [runAggSig])
      const runAggregate = runSingle !== true
      const runAggWaiting = runAggregate && runAgg.ownCount > 0 && runAgg.ownTotalSum === 0 && runAgg.speedSamples === 0 && runAgg.ttftSamples === 0
      // R281：只有自身相位是 run 的行才有自己的速度/首字/累计 token；其余（idle/done + 子会话在跑）走精简形态。
      const runSelf = runRow !== null && runRow !== undefined && runRow.phase === 'run'
      // P1-4：当前主体的速度（与 runbar 同源，取已是解码优先的 spdRate）；用于内存采样画小火花
      const runSpeedNow = (() => {
        if (!runSelf) return null
        const rs = runRow !== null && runRow !== undefined && runRow.state !== undefined && runRow.state !== null ? runRow.state : null
        return rs !== null && typeof rs.spdRate === 'number' && Number.isFinite(rs.spdRate) && rs.spdRate > 0 ? Math.round(rs.spdRate) : null
      })()
      React.useEffect(() => {
        if (runSingle !== true || runSpeedNow === null || runRow === null || runRow === undefined) return
        setSparkState((old) => {
          const same = old.id === runRow.id
          const pts = same ? old.pts : []
          if (same && pts.length > 0 && pts[pts.length - 1].v === runSpeedNow) return old
          return { id: runRow.id, pts: pts.concat([{ v: runSpeedNow, t: Date.now() }]).slice(-8) }
        })
      }, [runSingle, runSpeedNow, runRow !== null && runRow !== undefined ? runRow.id : ''])
      let legendNode = null
      let runBarFullKey = ''
      let runBarHasFirst = false
      let runBarHasTotal = false
      const runBarNode = (() => {
        if (!compactFoot || runRow === null || runRow === undefined) return null
        const selfRun = runSelf
        const rs = runRow.state !== undefined && runRow.state !== null ? runRow.state : null
        const sc = runRow.subCounts !== null && runRow.subCounts !== undefined ? runRow.subCounts : null
        const subs = sc !== null && typeof sc.total === 'number' ? sc.total : 0
        const subRun = sc !== null && typeof sc.running === 'number' ? sc.running : 0
        const speed = rs !== null && typeof rs.spdRate === 'number' && rs.spdRate > 0 ? rs.spdRate : null
        const total = rs !== null && typeof rs.total === 'number' && rs.total > 0 ? rs.total : 0
        const step = rs !== null && rs.step !== null && rs.step !== undefined ? rs.step : null
        const ttft = step !== null && typeof step.startedAt === 'number' && typeof step.firstTokenAt === 'number'
          && step.startedAt > 0 && step.firstTokenAt >= step.startedAt ? step.firstTokenAt - step.startedAt : 0
        // R254：当前步的 firstTokenAt 在 DSH 0.4 里实测恒为 0/null（宿主不再回写），导致首字永远显示「—」。
        // 回退：用 sessionStats 的历史均值 ttftMs/ttftSteps（已完成步骤的平均首字耗时），标注为「均值」。
        const avgTtft = rs !== null && rs.ttft !== null && rs.ttft !== undefined && typeof rs.ttft === 'object'
          && typeof rs.ttft.ms === 'number' && typeof rs.ttft.steps === 'number' && rs.ttft.ms > 0 && rs.ttft.steps > 0
          ? Math.round(rs.ttft.ms / rs.ttft.steps) : 0
        const ttftFromAvg = ttft <= 0 && avgTtft > 0
        const speedText = speed !== null ? String(Math.round(speed)) + ' ' + t('speedUnit') : '—'
        const firstText = ttft > 0 ? firstTokenLabel(ttft) : (avgTtft > 0 ? '≈' + firstTokenLabel(avgTtft) : '—')
        const firstTip = ttftFromAvg ? t('firstTokenAvgTip') + ' ' + firstTokenLabel(avgTtft) : t('firstTokenTip')
        const totalText = total > 0 ? formatTokens(total) : '0'
        // R264：在跑但尚无任何 token/首字数据（如新会话刚起步）时，不显示「— — 0」，
        // 改为明确的「等待首字…」；数据一出现（total/decode/ttft 任一）立即恢复四枚指标。
        // R281：只有自身在跑才可能是等待首字；只有子会话在跑的行不得落进 waiting（会误导成自己在跑）。
        const waiting = selfRun && total === 0 && speed === null && ttft <= 0 && avgTtft <= 0
        const runTitle = runRow.title !== '' ? runRow.title : runRow.id
        const subTip = t('subagentTip') + ' ' + String(subs) + (subRun > 0 ? '（' + String(subRun) + ' ' + t('running') + '）' : '')
        // 汇总态显示值：与可见数字同源（速度只加自身在跑的行，首字平均任一样本来自历史均值就带 ≈）。
        const aggSub = runAgg.subRunning
        const aggSpeed = runAgg.speedSamples > 0 ? Math.round(runAgg.speedSum) : null
        const aggFirstMs = runAgg.ttftSamples > 0 ? Math.round(runAgg.ttftSumMs / runAgg.ttftSamples) : 0
        const aggFirstText = runAggWaiting ? t('runWaiting') : (runAgg.ttftSamples > 0 ? (runAgg.ttftFromAvg ? '≈' : '') + firstTokenLabel(aggFirstMs) : '—')
        const aggSpeedText = aggSpeed !== null ? String(aggSpeed) + ' ' + t('speedUnit') : '—'
        const aggTotalText = runAgg.totalSum > 0 ? formatTokens(runAgg.totalSum) : '0'
        const aggSubText = String(aggSub)
        const aggSubTip = t('subagentTip') + ' ' + String(aggSub) + (runAgg.subTotal > 0 ? '（共 ' + String(runAgg.subTotal) + '）' : '')
        const aggFirstTip = runAggWaiting ? t('runWaiting') : (runAgg.ttftFromAvg && runAgg.ttftSamples > 0 ? t('firstTokenAvgTip') + ' ' + aggFirstText : t('legendFirstLabel') + ' ' + aggFirstText)
        // R259（P0-2）：子智能体 = 0 时整项不渲染（跟计数不画 0 同一逻辑：0 不占位），aria/title 也一并省掉这一项。
        const aria = runAggregate
          ? t('runAggregateAria') + (aggSub > 0 ? ' · ' + aggSubTip : '')
            + ' · ' + t('aggSpeedLabel') + ' ' + aggSpeedText
            + ' · ' + t('legendFirstLabel') + ' ' + aggFirstText
            + ' · ' + t('totalTokensTip') + ' ' + aggTotalText
          : (selfRun
            ? t('runMetricsAria') + ' ' + runTitle
              + (subs > 0 ? ' · ' + subTip : '')
              + (waiting ? ' · ' + t('runWaiting')
                : ' · ' + t('speedShort') + ' ' + speedText
                  + ' · ' + firstTip + ' ' + firstText
                  + ' · ' + t('totalTokensTip') + ' ' + totalText)
            // R281：自身未在跑、只有子会话在跑——title/aria 明说，不报速度/首字/token。
            : t('runSubsOnlyAria') + ' ' + String(subRun) + (subs > 0 ? ' · ' + subTip : ''))
        const firstTitle = ttftFromAvg ? t('firstTokenAvgTip') + ' ' + firstTokenLabel(avgTtft) : t('firstTokenTip') + ' ' + firstText
        // R255：可见层用「8px 图标 + 数值（速度带 tok/s 单位）」替代「子/速度/首字/总」四个文字标签；
        // 图标语义：users=子智能体、bolt=解码速度、timer=首字耗时、stack=累计 token；全称仍由 title 与 aria-label 给出。
        // R259（P0-2）：数值 9→10px、单位 7→8px（一眼更好读）；挤的时候整组自动退回 9/7（见下面的 fit 效果），不隐藏任何数据。
        const metric = (key, icon, value, unit, tip) => h('span', { key: key, 'data-r253-k': key, title: tip, style: { display: 'inline-flex', alignItems: 'center', gap: '1px', flex: 'none', whiteSpace: 'nowrap', lineHeight: '1' } },
          h('span', { 'aria-hidden': 'true', 'data-run-ico': '1', style: { display: barIconsHidden ? 'none' : 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', color: 'var(--dsw-alias-label-secondary,#8a8f98)', opacity: .82 } }, icon),
          h('b', { style: { fontSize: '10px', fontWeight: 600, lineHeight: '1', color: 'var(--dsw-alias-label-primary,#222)', fontVariantNumeric: 'tabular-nums', letterSpacing: '-.02em' } }, value),
          unit !== '' ? h('em', { style: { fontSize: '8px', fontStyle: 'normal', lineHeight: '1', color: 'var(--dsw-alias-label-secondary,#8a8f98)', opacity: .85, letterSpacing: '-.01em' } }, unit) : null)
        // P1-4：速度趋势小火花——只用内存里最近 8 次采样（0 新请求）；挤的时候（barExtraHidden）不画；汇总态不画。
        const spark = (() => {
          if (runAggregate || !selfRun || barExtraHidden || sparkState.id !== runRow.id || sparkState.pts.length < 2) return null
          const pts = sparkState.pts.slice(-8)
          const vals = pts.map((p) => p.v)
          const min = Math.min.apply(null, vals)
          const max = Math.max.apply(null, vals)
          const span = max - min
          const poly = pts.map((p, i) => { const x = (i / (pts.length - 1)) * 16 + 1
              const y = span <= 0 ? 4 : 7 - ((p.v - min) / span) * 6
              return x.toFixed(1) + ',' + y.toFixed(1)
            }).join(' ')
          const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
          const tip = t('runSparkTip') + ' ' + String(vals[vals.length - 1]) + ' ' + t('speedUnit') + ' · ' + t('runSparkPeak') + ' ' + String(max) + ' · ' + t('runSparkAvg') + ' ' + String(avg)
          return { poly, tip }
        })()
        // R260（P1-5）：图例浮层——四枚小图标不再靠猜：点一下给全称 + 当前值 + 口径说明。
        // 汇总态固定四行汇总口径（value 与可见数字同源）；单条态内容不变（子=0 不列）。
        if (legendOpen) {
          const row = (key, icon, label, value, desc) => h('div', { key: key, 'data-legend-k': key, style: { display: 'flex', alignItems: 'flex-start', gap: '6px', padding: '3px 0' } },
            h('span', { 'aria-hidden': 'true', style: { flex: 'none', marginTop: '2px', display: 'inline-flex', color: 'var(--dsw-alias-label-secondary,#8a8f98)' } }, icon),
            h('div', { style: { minWidth: '0', flex: '1 1 auto', textAlign: 'left' } },
              h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '5px', whiteSpace: 'nowrap' } },
                h('span', { style: { fontSize: '10px', fontWeight: 600, color: 'var(--dsw-alias-label-primary,#222)' } }, label),
                h('span', { style: { fontSize: '10px', fontWeight: 600, color: 'var(--dsw-alias-label-primary,#222)', fontVariantNumeric: 'tabular-nums' } }, value)),
              h('div', { style: { fontSize: '9px', lineHeight: '1.4', color: 'var(--dsw-alias-label-secondary,#8a8f98)', marginTop: '1px', whiteSpace: 'normal' } }, desc)))
          const closeLegend = () => { setLegendOpen(false)
            try { if (runBarRef.current !== null && typeof runBarRef.current.focus === 'function') runBarRef.current.focus() } catch (_) {}
          }
          legendNode = h('div', { key: 'legend', ref: legendElRef, id: PREFIX + '-legend', 'data-r259-legend': '1', role: 'dialog', 'aria-label': t('legendTitle'),
            onClick: (event) => { if (event !== null && event !== undefined && typeof event.stopPropagation === 'function') event.stopPropagation() },
            style: { position: 'absolute', left: '6px', right: '6px', bottom: '30px', zIndex: 6, boxSizing: 'border-box', padding: '8px 9px', borderRadius: '9px', background: 'var(--dsw-alias-card-fill,#fff)', border: '1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12))', boxShadow: '0 8px 22px rgba(0,0,0,.35)', color: 'var(--dsw-alias-label-primary,#222)', cursor: 'default', whiteSpace: 'normal', lineHeight: '1.2', textAlign: 'left' } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '2px' } },
              h('span', { style: { fontSize: '10px', fontWeight: 700 } }, t('legendTitle')),
              h('button', { type: 'button', onClick: closeLegend, style: { margin: '0', padding: '2px 6px', border: '0', background: 'transparent', font: 'inherit', fontSize: '10px', lineHeight: '1', color: 'var(--dsw-alias-label-secondary,#8a8f98)', cursor: 'pointer' } }, t('legendClose'))),
            runAggregate
              ? [row('sub', IconUsers(), t('subagentTip'), aggSubText, t('legendAggSubDesc')),
                row('speed', IconBolt(), t('aggSpeedLabel'), aggSpeedText, t('legendAggSpeedDesc')),
                row('first', IconTimer(), t('legendFirstLabel'), aggFirstText, t('legendAggFirstDesc')),
                row('total', IconStack(), t('totalTokensTip'), aggTotalText, t('legendAggTotalDesc'))]
              : [subs > 0 ? row('sub', IconUsers(), t('subagentTip'), String(subs) + (subRun > 0 ? '（' + String(subRun) + ' ' + t('running') + '）' : ''), t('legendSubDesc')) : null,
                // R281：只有子会话在跑的行，图例只列子会话这一项，不列速度/首字/总 token。
                selfRun ? row('speed', IconBolt(), t('speedShort'), speedText, t('legendSpeedDesc')) : null,
                selfRun ? row('first', IconTimer(), ttftFromAvg ? t('legendFirstLabel') : t('firstTokenTip'), firstText, ttftFromAvg ? t('legendFirstAvgDesc') : t('legendFirstDesc')) : null,
                selfRun ? row('total', IconStack(), t('totalTokensTip'), totalText, t('legendTotalDesc')) : null])
        }
        const barLabel = aria + ' · ' + t('legendOpenHint')
        runBarHasFirst = runAggregate ? true : (selfRun && !waiting)
        runBarHasTotal = runAggregate ? true : (selfRun && !waiting)
        runBarFullKey = runAggregate
          ? 'sum|' + aggSubText + '|' + (aggSpeed !== null ? String(aggSpeed) : '') + '|' + aggFirstText + '|' + aggTotalText + '|' + (runAggWaiting ? '1' : '0')
          : 'one|' + runRow.id + '|' + (selfRun ? 's' : 'u') + '|' + subs + '|' + subRun + '|' + speedText + '|' + firstText + '|' + totalText + '|' + (waiting ? '1' : '0')
        const parts = []
        parts.push(h('i', { key: 'run', 'aria-hidden': 'true', style: { width: '5px', height: '5px', borderRadius: '50%', flex: 'none', background: DOT.run, boxShadow: '0 0 0 2px color-mix(in srgb, ' + DOT.run + ' 18%, transparent)' } }))
        if (runAggregate) {
          if (aggSub > 0) parts.push(metric('sub', IconUsers(), aggSubText, '', aggSubTip))
          parts.push(metric('speed', IconBolt(), aggSpeed !== null ? String(aggSpeed) : '—', aggSpeed !== null ? t('speedUnit') : '', t('aggSpeedLabel') + ' ' + aggSpeedText))
          if (barFitLevel < 4) parts.push(metric('first', IconTimer(), aggFirstText, '', aggFirstTip))
          if (barFitLevel < 5) parts.push(metric('total', IconStack(), aggTotalText, '', t('totalTokensTip') + ' ' + aggTotalText))
        } else if (selfRun) {
          if (subs > 0) parts.push(metric('sub', IconUsers(), String(subs), '', subTip))
          if (waiting) parts.push(h('span', { key: 'wait', 'data-run-wait': '1', style: { fontSize: '9px', lineHeight: '1', color: 'var(--dsw-alias-label-secondary,#8a8f98)', whiteSpace: 'nowrap', flex: 'none' } }, t('runWaiting')))
          else parts.push(metric('speed', IconBolt(), speed !== null ? String(Math.round(speed)) : '—', speed !== null ? t('speedUnit') : '', t('speedShort') + ' ' + speedText))
          if (!waiting && spark !== null) parts.push(h('span', { key: 'spark', 'data-run-spark': '1', title: spark.tip, style: { display: 'inline-flex', alignItems: 'center', flex: 'none' } },
            h('svg', { width: 18, height: 8, viewBox: '0 0 18 8', 'aria-hidden': 'true', focusable: 'false' },
              h('polyline', { points: spark.poly, fill: 'none', stroke: 'var(--dsw-alias-label-secondary,#8a8f98)', strokeWidth: 1.5, strokeLinejoin: 'round', strokeLinecap: 'round', opacity: .95 }))))
          if (!waiting && barFitLevel < 4) parts.push(metric('first', IconTimer(), firstText, '', firstTitle))
          if (!waiting && barFitLevel < 5) parts.push(metric('total', IconStack(), totalText, '', t('totalTokensTip') + ' ' + totalText))
        } else {
          // R281：只有子会话在跑——精简形态只给子会话总数与其中在跑数。
          parts.push(metric('sub', IconUsers(), String(subs), subRun > 0 ? '（' + String(subRun) + ' ' + t('running') + '）' : '', subTip))
        }
        const dataAttrs = runAggregate
          ? { 'data-r253-runbar': '1', 'data-run-id': '', 'data-run-mode': 'sum', 'data-run-view': 'sum', 'data-run-sub': String(aggSub), 'data-run-speed': aggSpeed !== null ? String(aggSpeed) : '', 'data-run-ttft': runAgg.ttftSamples > 0 ? String(aggFirstMs) : '', 'data-run-total': String(runAgg.totalSum), 'data-run-wait': runAggWaiting ? '1' : undefined, 'data-run-first-avg': runAgg.ttftFromAvg && runAgg.ttftSamples > 0 ? '1' : undefined }
          : { 'data-r253-runbar': '1', 'data-run-id': runRow.id, 'data-run-mode': selfRun ? 'self' : 'subs', 'data-run-view': 'single', 'data-run-sub': String(subs), 'data-run-speed': selfRun && speed !== null ? String(Math.round(speed)) : '', 'data-run-ttft': selfRun && ttft > 0 ? String(ttft) : '', 'data-run-total': selfRun ? String(total) : '', 'data-run-wait': waiting ? '1' : undefined, 'data-run-first-avg': ttftFromAvg ? '1' : undefined }
        // R254：不单独成行，直接作为底栏左侧的指标组（与状态计数同一行；不再带自己的边框/底色）。
        // R255：组内 gap 4→2.5px、去掉「·」分隔符与「当前在跑」文字（保留 5px 绿色在跑点），三态/极端值下也整组放得下。
        return h('span', Object.assign({ key: 'runbar', ref: runBarRef, className: PREFIX + '-runbar' }, dataAttrs, {
          role: 'button', tabIndex: 0, 'aria-haspopup': 'dialog', 'aria-expanded': legendOpen ? 'true' : 'false', 'aria-controls': legendOpen ? PREFIX + '-legend' : undefined, 'data-legend-open': legendOpen ? '1' : undefined, 'aria-label': barLabel, title: barLabel,
          onClick: (event) => { if (suppressClick.current) return
            if (event !== null && event !== undefined && typeof event.stopPropagation === 'function') event.stopPropagation()
            setLegendOpen((v) => !v)
          },
          onKeyDown: (event) => { const k = event.key
            if (k === 'Enter' || k === ' ' || k === 'Spacebar') { if (typeof event.preventDefault === 'function') event.preventDefault()
              if (typeof event.stopPropagation === 'function') event.stopPropagation()
              setLegendOpen((v) => !v)
            } else if (k === 'Escape' && legendOpen) { if (typeof event.stopPropagation === 'function') event.stopPropagation()
              setLegendOpen(false)
            }
          },
          style: { flex: '0 1 auto', minWidth: '0', display: 'inline-flex', alignItems: 'center', gap: '1.8px', height: '24px', boxSizing: 'border-box', padding: '0', fontSize: '9px', lineHeight: '1', color: 'var(--dsw-alias-label-secondary,#8a8f98)', whiteSpace: 'nowrap', overflow: 'hidden', cursor: 'pointer' },
        }), parts)
      })()
      // R263（P0-3）：页码位与汇总/单条合一 —— 默认显示「Σ」（汇总），点一下进单条「1/N」，末页后再点回汇总。
      // 这枚切换钮永不随 barExtraHidden 隐藏（否则进了单条回不了汇总）；附加物只藏小火花。
      let runPagerNode = null
      let runPagerText = ''
      if (compactFoot && runPageCount > 0) {
        runPagerText = runAggregate ? 'Σ' : String(runPage + 1) + '/' + String(runPageCount)
        const pagerTip = runPagerText + ' · ' + (runAggregate ? t('runAggPagerTip') : t('runPagerTip'))
        runPagerNode = h('button', { key: 'pager', type: 'button', 'data-run-pager': '1', 'data-run-view': runAggregate ? 'sum' : 'single', title: pagerTip, 'aria-label': pagerTip,
          onClick: (event) => { if (event !== null && event !== undefined && typeof event.stopPropagation === 'function') event.stopPropagation()
            if (runAggregate) { setRunPick(0); setRunSingle(true)
              return
            }
            const next = (runPage + 1) % Math.max(1, runPageCount)
            if (next === 0) { setRunSingle(false); setRunPick(0) } else setRunPick(next)
          },
          style: { position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', margin: '0', padding: '0', border: '0', background: 'transparent', font: 'inherit', fontSize: '9px', lineHeight: '1', color: 'var(--dsw-alias-label-secondary,#8a8f98)', fontVariantNumeric: 'tabular-nums', cursor: 'pointer', whiteSpace: 'nowrap' } },
          h('span', null, runPagerText),
          h('i', { 'aria-hidden': 'true', style: { position: 'absolute', left: '0', right: '0', top: '-7px', bottom: '-7px' } }))
      }
      // R260（P1-5）：图例的开关副作用——离开窄版 / 没有在跑行就收起；打开时点外面或按 Esc 关闭（Esc 后焦点回 runbar）。
      React.useEffect(() => { if (!compactFoot || runRow === null || runRow === undefined) setLegendOpen(false) }, [compactFoot, runRow === null || runRow === undefined])
      // 离开窄版 / 没有在跑行时回到默认汇总态（下次再出现汇总条时从 Σ 开始）。
      React.useEffect(() => { if ((!compactFoot || runPageCount === 0) && (runSingle || runPick !== 0)) { setRunSingle(false); setRunPick(0) }
      }, [compactFoot, runPageCount, runSingle, runPick])
      React.useEffect(() => { if (!legendOpen) return undefined
        const onDown = (event) => { const tgt = event.target
          try { if (legendElRef.current !== null && legendElRef.current.contains(tgt)) return
            if (runBarRef.current !== null && runBarRef.current.contains(tgt)) return
          } catch (_) {}
          setLegendOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') { setLegendOpen(false)
            try { if (runBarRef.current !== null && typeof runBarRef.current.focus === 'function') runBarRef.current.focus() } catch (_) {}
          } }
        document.addEventListener('pointerdown', onDown, true)
        document.addEventListener('keydown', onKey)
        return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey) }
      }, [legendOpen])
      // R220：有活跃会话（在跑/等我/失败）时不做静置休眠——那些动画就是「它还在动」的信儿
      const activeNow = (chipCounts.run || 0) + (chipCounts.wait || 0) + (chipCounts.fail || 0) > 0
      React.useLayoutEffect(() => { if (filter === 'all') orderIds.current = allRows.map((row) => row.id)
      })
      React.useEffect(() => { const busy = (chipCounts.run || 0) + (chipCounts.wait || 0) + (chipCounts.fail || 0)
        pollMsRef.current = busy > 0 ? TOKEN_REFRESH_MS : TOKEN_REFRESH_IDLE_MS
      }, [chipCounts.run, chipCounts.wait, chipCounts.fail])
      const availH = Math.max(180, (typeof window !== "undefined" ? window.innerHeight : 800) - CARD_CHROME_H)
      const rowsByHeight = Math.max(3, Math.floor(availH / 44))
      const rowLimit = mode === 'compact' ? Math.min(compactRowLimit(allRows), rowsByHeight) : MAX_ROWS
      React.useLayoutEffect(() => { if (dragRef.current !== null) return
        const cardW = placeCardW
        const rightPanelLeft = (dock.corner === 'tr' || dock.corner === 'br')
          ? rightPanelLeftOf(panelRightbarLeft, rightbarLeft, vw, sidebarEdge)
          : null
        const rightLine = (w) => cornerRightLine(vw, w, rightPanelLeft, sidebarEdge)
        const leftLine = (w) => Math.max(EDGE, Math.min(sidebarEdge > 0 ? sidebarEdge + EDGE : EDGE, Math.max(EDGE, vw - w - EDGE)))
        const sig = (expanded ? '1' : '0') + '|' + dock.side + '|' + (dock.center ? '1' : '0') + '|' + vw + '|' + vh + '|' + mode
        if (structure.current !== sig) { structure.current = sig
          centerH.current.rail = 0
          centerH.current.card = 0
        }
        const place = (el, w, h, slot) => { if (el === null) return
          const nw = Math.round(w)
          if (!resizingRef.current && el.style.width !== nw + 'px') el.style.width = nw + 'px'
          // R213：不再读 el.offsetWidth —— 刚写完 width 就读 = 强制同步重算整页样式（剖面里 29 秒）。
          // 宽度就是刚设的 nw；只有「拖宽中」实际宽不是 nw（onMove 直接写 style.width），用 resizeWRef 记的值。
          const liveW = resizingRef.current && resizeWRef.current > 0 ? resizeWRef.current : nw
          const x = dock.side === 'right' ? rightLine(liveW) : leftLine(liveW)
          const maxX = rightPanelLeft !== null ? Math.max(EDGE, rightPanelLeft - liveW - EDGE) : Math.max(EDGE, vw - liveW - EDGE)
          const minX = rightPanelLeft !== null && sidebarEdge > 0 ? sidebarEdge + EDGE : EDGE
          const safeX = Math.max(minX, Math.min(x, maxX))
          let y
          if (isCornerKey(dock.corner)) { centerH.current[slot] = 0
            y = cornerPosOf(dock.corner, vw, vh, liveW, h || 0, sidebarEdge).y
          } else if (dock.center) { const real = h || 0
            const anchor = centerH.current[slot]
            // R229：窄版一旦定心就不再因内容增减重新定心（顶边钉住）；只有底边要出屏时才由下面夹紧上移
            if (anchor <= 0 || (mode !== 'compact' && Math.abs(anchor - real) > 140)) centerH.current[slot] = real
            y = Math.max(2, Math.round((vh - centerH.current[slot]) / 2))
            // R229：定心高度防抖动，但内容撑高逼近视口底时不能把底边推出屏外
            y = Math.min(y, Math.max(2, vh - real - EDGE))
          } else { centerH.current[slot] = 0
            y = clamp(dock.top, 8, Math.max(8, vh - (h || 0) - 8))
          }
          const next = 'translate3d(' + Math.round(safeX) + 'px,' + Math.round(y) + 'px,0)'
          if (el.style.transform !== next) el.style.transform = next
        }
        // R244：expanded 已由 mode 编码、dragW 已由 placeCardW 编码，剔除两项冗余依赖；
        // standby 仍保留（胶囊宽高 104×32 与卡片不同），sizes.card / placeTick 静态守卫不动。
        place(railRef.current, RAIL_W, sizes.rail, 'rail')
        // R237：待机胶囊的 104×32 直接进 place()，四角 x/y 与卡片同口径，不读 offsetWidth
        place(cardRef.current, standby ? STANDBY_W : cardW, standby ? STANDBY_H : sizes.card, 'card')
        // crisp 修复：卡片 transform 定位变化（侧栏边距测量完成、宽窄切换等）后重新吸附本面板卡片内已渲染图标
        // R301（drag-smooth C8）：限定在本面板 cardRef 内，不再 document 全量扫。
        iconSnapIn(cardRef.current)
      }, [mode, vw, vh, dock.side, dock.center, dock.top, dock.corner, sidebarEdge, sizes.rail, sizes.card, placeTick, rightbarLeft, panelRightbarLeft, standby, placeCardW])
      // R259/R301（三支合并）：底栏分级退化的唯一量布局处（统一链；方案 B：先缩胶囊再动数据）——
      // 0 默认(10/8 + 小火花 + 指标图标 + 平均首字 + 总 token + 42×18 胶囊)
      // → 1 藏小火花 → 2 自动轮换胶囊收成 18×18「⟳」→ 3 藏指标小图标 → 4 藏「平均首字」
      // → 5 藏「总 token」→ 6 数值/单位退回 9/7。
      // 全程保住：子在跑数、总速度、Σ/1/N 切换钮、范围钮「全」、右侧跑/等/败三态计数；不换行、不撑高（24px）、不横向裁切。
      // 级别只在结构/状态/宽度变化时回到 0；流式 token/速度每拍变化只在当前级别重测，避免每秒抖闪。
      React.useLayoutEffect(() => {
        const card = cardRef.current
        const foot = card !== null && card !== undefined ? card.querySelector('.' + PREFIX + '-foot') : null
        const bar = foot !== null && foot !== undefined ? foot.querySelector('.' + PREFIX + '-runbar') : null
        if (foot === null || foot === undefined || bar === null || bar === undefined) { footFitRef.current = ''
          return
        }
        // 附加物/可藏项是否真的存在：不存在的那一级直接跳过，避免「让了一步却没变化」白烧一次重排
        const sparkPresent = runSingle === true && runSelf && sparkState.id === runRow.id && sparkState.pts.length >= 2
        const iconsPresent = bar.querySelectorAll('[data-run-ico]').length > 0
        const pillPresent = foot.querySelector('[data-icon-rotate]') !== null
        const statusEl = foot.querySelector('[data-r241-status="1"]')
        const statusSig = statusEl !== null && statusEl !== undefined ? statusEl.textContent : ''
        const structSig = String(runRow !== null && runRow !== undefined ? runRow.id : '') + '|' + String(runPageCount) + '|' + (mode || '')
          + '|' + (runSingle === true ? 'single' : 'sum') + '|' + String(placeCardW)
          + '|' + String(chipCounts.run || 0) + '/' + String(chipCounts.wait || 0) + '/' + String(chipCounts.fail || 0)
          + '|' + (showAll ? '1' : '0') + '|' + String(failStreak) + '|' + (buildMismatch || '')
          + '|' + (sparkPresent ? '1' : '0') + '|' + (runBarHasFirst ? '1' : '0') + '|' + (runBarHasTotal ? '1' : '0')
        if (footStructRef.current !== structSig) { footStructRef.current = structSig
          footFitRef.current = ''
          if (barFitLevel > 0) { setBarFitLevel(0)
            return
          }
        }
        const sig = runBarFullKey + '|' + runPagerText + '|' + statusSig + '|' + String(placeCardW) + '|' + String(barFitLevel)
        if (footFitRef.current === sig) return
        footFitRef.current = sig
        const vals = bar.querySelectorAll('b')
        const units = bar.querySelectorAll('em')
        const setSizes = (v, u) => { for (let i = 0; i < vals.length; i += 1) vals[i].style.fontSize = v
          for (let i = 0; i < units.length; i += 1) units[i].style.fontSize = u
        }
        const over = () => bar.scrollWidth > bar.clientWidth + 0.5 || foot.scrollWidth > foot.clientWidth + 0.5
        setSizes(barFitLevel >= 6 ? '9px' : '10px', barFitLevel >= 6 ? '7px' : '8px')
        // 注意：runbar 是 flex: 0 1 auto + min-width:0 + overflow:hidden —— 挤的时候是**它自己被压缩**（scrollWidth > clientWidth），
        // 外层 foot 的 scrollWidth 不一定涨；所以两处都要看。
        if (!over()) return
        if (barFitLevel >= 6) return
        // 每级只让一步；跳过「这一级本来就没有可藏的东西」的级别
        let next = barFitLevel + 1
        for (let guard = 0; guard < 8; guard += 1) {
          if (next === 1 && !sparkPresent) { next = 2
            continue
          }
          if (next === 2 && !pillPresent) { next = 3
            continue
          }
          if (next === 3 && !iconsPresent) { next = 4
            continue
          }
          if (next === 4 && !runBarHasFirst) { next = 5
            continue
          }
          if (next === 5 && !runBarHasTotal) { next = 6
            continue
          }
          break
        }
        if (next > 6) next = 6
        if (next !== barFitLevel) { setBarFitLevel(next)
          footFitRef.current = ''
        }
      })

      // R236：右栏边界用 ResizeObserver / MutationObserver 维护缓存，place() 只读缓存不摸 DOM 几何
      React.useEffect(() => { const sync = () => { const next = measureRightbarLeft()
          setRightbarLeft((prev) => (prev === next ? prev : next))
        }
        sync()
        try { window.__pitwallSyncRightbar = sync } catch (_) {}
        let ro = null
        let mo = null
        try { if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(sync)
            const col = document.querySelector('[data-rightbar-col]')
            if (col !== null) { ro.observe(col)
              if (col.parentElement !== null) ro.observe(col.parentElement)
            }
          }
          if (typeof MutationObserver === 'function') { mo = new MutationObserver(sync)
            mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-rightbar-collapsed', 'data-rightbar-fullscreen', 'data-animating'] })
            mo.observe(document.body, { childList: true })
          }
        } catch (_) {}
        window.addEventListener('resize', sync)
        return () => { window.removeEventListener('resize', sync)
          if (ro !== null) { try { ro.disconnect() } catch (_) {} }
          if (mo !== null) { try { mo.disconnect() } catch (_) {} }
          try { if (window.__pitwallSyncRightbar === sync) delete window.__pitwallSyncRightbar } catch (_) {}
        }
      }, [])
      React.useEffect(() => { if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(() => { const rail = railRef.current
          const card = cardRef.current
          const next = { rail: rail === null ? 0 : rail.getBoundingClientRect().height, card: card === null ? 0 : card.getBoundingClientRect().height, }
          setSizes((prev) => (Math.abs(prev.rail - next.rail) < 1 && Math.abs(prev.card - next.card) < 1 ? prev : next))
        })
        if (railRef.current !== null) observer.observe(railRef.current)
        if (cardRef.current !== null) observer.observe(cardRef.current)
        return () => observer.disconnect()
      }, [])
      React.useEffect(() => { let alive = true
        let busy = false
        let routeIndex = 0
        let degradedAt = 0
        const load = () => { if (busy) return Promise.resolve(null)
          if (typeof document !== 'undefined' && document.hidden) return Promise.resolve(null)
          if (shouldRetryPrimary(routeIndex, degradedAt, Date.now())) { routeIndex = 0
            degradedAt = 0
          }
          busy = true
          let request
          try { request = window.fetch(stateRouteUrl(routeIndex), { headers: { accept: 'application/json' } })
          } catch (_) { busy = false
            return Promise.resolve(false)
          }
          let ok = false
          return request
            .then((res) => { if (res !== undefined && res !== null && res.ok) return res.json()
              if (routeIndex + 1 < STATE_ROUTES.length) { routeIndex += 1
                degradedAt = Date.now()
                busy = false
                return load().then((v) => ({ skip: true, ok: v }))
              }
              return null
            })
            .then((body) => { if (body !== null && typeof body === 'object' && body.skip === true) { ok = body.ok === true
                return
              }
              if (!alive || body === null || body === undefined) { setFailStreak((n) => n + 1)
          return
        }
              const next = readStatePayload(body)
              setStateMap((prev) => (sameStateMap(prev, next) ? prev : next))
              setArchivedIds((prev) => (sameIdSet(prev, ACTIVE_ARCHIVED) ? prev : new Set(ACTIVE_ARCHIVED)))
              setTokenReady(true)
              writeStateSeed(body)
      setFailStreak(0)
              ok = true
              const hostBuild = typeof body.build === 'string' ? body.build : ''
              setBuildMismatch(hostBuild !== '' && hostBuild !== BUILD ? hostBuild : '')
            })
            .catch(() => { setFailStreak((n) => n + 1)
    })
            .then(() => { busy = false
              return ok
            })
        }
        load()
        if (!__pitwallHarness) { loadRef.current = load
          try { const onVis = () => { if (typeof document !== 'undefined' && !document.hidden) load() }
            document.addEventListener('visibilitychange', onVis)
            return () => { alive = false; loadRef.current = null; document.removeEventListener('visibilitychange', onVis) }
          } catch (_) { return () => { alive = false; loadRef.current = null }
          }
        }
        if (!expanded) { loadRef.current = load
          return () => { alive = false }
        }
        loadRef.current = load
        let timer = 0
        const tick = () => { if (!alive) return
          if (typeof document !== 'undefined' && document.hidden) { timer = 0
            return
          }
          if (scrollBusyRef.current) { timer = window.setTimeout(tick, 300)
            return
          }
          load()
          timer = window.setTimeout(tick, nextPollMs())
        }
        const start = () => { if (timer !== 0) return
          timer = window.setTimeout(tick, nextPollMs())
        }
        const stop = () => { if (timer === 0) return
          window.clearTimeout(timer)
          timer = 0
        }
        const onVisible = () => { stop()
          if (typeof document !== 'undefined' && document.hidden) return
          load()
          start()
        }
        if (typeof document === 'undefined' || !document.hidden) start()
        try { document.addEventListener('visibilitychange', onVisible)
        } catch (_) {}
        return () => { alive = false
          loadRef.current = null
          stop()
          try { document.removeEventListener('visibilitychange', onVisible)
          } catch (_) {}
        }
      }, [expanded, standby])
      React.useEffect(() => { const onBlur = () => { blurredRef.current = true
        }
        const onFocus = () => { if (!blurredRef.current) return
          blurredRef.current = false
          if (typeof loadRef.current === 'function') loadRef.current()
        }
        window.addEventListener('blur', onBlur)
        window.addEventListener('focus', onFocus)
        return () => { window.removeEventListener('blur', onBlur)
          window.removeEventListener('focus', onFocus)
        }
      }, [])
      React.useEffect(() => { const sync = () => { if (typeof document !== 'undefined' && document.hidden) return
          const next = sidebarRight(true)
          setSidebarEdge((prev) => (Math.abs(prev - next) < 8 ? prev : next))
        }
        sync()
        let observer = null
        try { if (typeof ResizeObserver === 'function') { const bar = document.querySelector('[class*="sidebarCol"]')
            if (bar !== null) { observer = new ResizeObserver(sync)
              observer.observe(bar)
            }
          }
        } catch (_) {}
        let timer = 0
        // R244：侧栏兜底轮询 10s→20s，待机态完全停掉（侧栏 ResizeObserver / visibilitychange 仍实时生效）；
        // 跨标签页同步走 storage 事件，不依赖此定时器。
        const startPoll = () => { if (!__pitwallHarness || standbyRef.current) return
          if (timer !== 0) return
          timer = window.setInterval(sync, 20000)
        }
        const stopPoll = () => { if (timer === 0) return
          window.clearInterval(timer)
          timer = 0
        }
        const onVisible = () => { if (typeof document !== 'undefined' && document.hidden) { stopPoll()
            return
          }
          sync()
          startPoll()
        }
        if (typeof document === 'undefined' || !document.hidden) startPoll()
        try { document.addEventListener('visibilitychange', onVisible)
        } catch (_) {}
        return () => { stopPoll()
          try { document.removeEventListener('visibilitychange', onVisible)
          } catch (_) {}
          if (observer !== null) { try { observer.disconnect()
            } catch (_) {}
          }
        }
      }, [vw, vh, standby])
      React.useEffect(() => { if (!expanded || fx !== 'full') return undefined
        if (readFlag(FX_HINTED_KEY, false)) return undefined
        let raf = 0
        let last = 0
        let frames = 0
        let total = 0
        const tick = (now) => { if (last > 0) { total += now - last
            frames += 1
          }
          last = now
          if (frames >= 90) { if (total / frames > 55) { showFlash(t('fxSlowHint'))
              writeFlag(FX_HINTED_KEY, true)
            }
            return
          }
          raf = window.requestAnimationFrame(tick)
        }
        raf = window.requestAnimationFrame(tick)
        return () => window.cancelAnimationFrame(raf)
      }, [expanded, fx])
      React.useEffect(() => { if (!expanded || hinted) return
        const timer = window.setTimeout(() => { setHinted(true)
          writeFlag(HINT_KEY, true)
        }, 6000)
        return () => window.clearTimeout(timer)
      }, [expanded, hinted])
      React.useEffect(() => { const onKey = (event) => { if (event.key === '/' && expanded && menu === null) { const active = typeof document !== 'undefined' ? document.activeElement : null
            const host = cardRef.current
            if (active !== null && active !== undefined && host !== null && host !== undefined
              && typeof host.contains === 'function' && host.contains(active)
              && active !== searchRef.current) { event.preventDefault()
              if (searchRef.current !== null && typeof searchRef.current.focus === 'function') searchRef.current.focus()
              return
            }
          }
          if (event.key === '?') { const act = document.activeElement
            const typing = act !== null && act !== undefined && (act.tagName === 'INPUT' || act.tagName === 'TEXTAREA' || act.isContentEditable === true)
            if (typing || !expanded) return
            event.preventDefault()
            setKeysOpen((v) => !v)
            return
          }
          if (event.key !== 'Escape') return
          // R236：已有处理程序接手（例如打开的菜单）、输入法组字、正在编辑的输入框都不归看板
          if (event.defaultPrevented === true) return
          if (event.isComposing === true || event.keyCode === 229) return
          const escActive = document.activeElement
          const escTyping = escActive !== null && escActive !== undefined
            && (escActive.tagName === 'INPUT' || escActive.tagName === 'TEXTAREA' || escActive.isContentEditable === true)
          if (escTyping) return
          // 看板处理完 Esc 一律 stopPropagation + preventDefault，不让宿主把这次按键当作「停止当前轮次」
          if (dragRef.current !== null) { cancelDrag()
            event.preventDefault()
            event.stopPropagation()
            return
          }
          if (keysOpen) { setKeysOpen(false)
            event.preventDefault()
            event.stopPropagation()
            return
          }
          if (menu !== null) { closeMenu(true)
            event.preventDefault()
            event.stopPropagation()
            return
          }
          if (archiveOpen) { setArchiveOpen(false)
            window.setTimeout(() => { const el = archiveBtnRef.current
              if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
            }, 30)
            event.preventDefault()
            event.stopPropagation()
            return
          }
          if (trashOpen) { setTrashOpen(false)
            window.setTimeout(() => { const el = trashBtnRef.current
              if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
            }, 30)
            event.preventDefault()
            event.stopPropagation()
            return
          }
          if (__pitwallHarness && expanded) { setExpanded(false)
            writeFlag(EXPAND_KEY, false)
            window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-railstat-main')
              if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
            }, 30)
            event.preventDefault()
            event.stopPropagation()
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [expanded, menu, keysOpen, archiveOpen, trashOpen])
      React.useEffect(() => { if (!__pitwallHarness) return undefined
        if (!expanded) return undefined
        const onDown = (event) => { const target = event !== null && event !== undefined ? event.target : null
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
      React.useEffect(() => { if (!archiveOpen && !trashOpen) return undefined
        const sel = trashOpen ? ('.' + PREFIX + '-trashpop button') : ('.' + PREFIX + '-archivepop button')
        const timer = window.setTimeout(() => { const host = cardRef.current
          const el = host !== null && host !== undefined && typeof host.querySelector === 'function'
            ? host.querySelector(sel)
            : null
          if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
        }, 0)
        return () => window.clearTimeout(timer)
      }, [archiveOpen, trashOpen])
      React.useEffect(() => { if (menu === null) return undefined
        const close = (event) => { const target = event !== null && event !== undefined ? event.target : null
          if (target !== null && target !== undefined && typeof target.closest === 'function'
            && target.closest('.' + PREFIX + '-menu') !== null) return
          if (event !== null && event !== undefined) { event.preventDefault()
            event.stopPropagation()
            if (event.button === undefined || event.button === 0) { document.addEventListener('click', (clickEvent) => { clickEvent.preventDefault()
                clickEvent.stopPropagation()
              }, { capture: true, once: true })
            }
          }
          closeMenu(false)
        }
        const timer = window.setTimeout(() => { document.addEventListener('pointerdown', close)
          window.addEventListener('blur', close)
        }, 0)
        return () => { window.clearTimeout(timer)
          document.removeEventListener('pointerdown', close)
          window.removeEventListener('blur', close)
        }
      }, [menu])
      React.useEffect(() => { if (menu === null) return undefined
        const onScroll = (event) => { const el = menuRef.current
          const target = event !== null && event !== undefined ? event.target : null
          if (el !== null && el !== undefined && target !== null && target !== undefined
            && typeof el.contains === 'function' && el.contains(target)) return
          if (target !== null && target !== undefined && target.nodeType !== 1) return
          closeMenu(false)
        }
        const onResize = () => closeMenu(false)
        const timer = window.setTimeout(() => { window.addEventListener('scroll', onScroll, true)
          window.addEventListener('resize', onResize)
        }, 220)
        return () => { window.clearTimeout(timer)
          window.removeEventListener('scroll', onScroll, true)
          window.removeEventListener('resize', onResize)
        }
      }, [menu, closeMenu])
      React.useEffect(() => { if (!__pitwallHarness) return undefined
        let timer = 0
        let midnight = 0
        // R242：待机态没有 B 层 1h 动态需超时剔除，停掉 30s 强制 setTick 重渲染；
        // standby 由 true→false 时补一次 tick 并重启定时器；非待机、非 rail 行为不变。
        // R267：rail 折叠态不显示行，30s tick 只会重渲染隐藏卡片（240 会话实测约 147ms 长任务）；
        // 改为只在本地午夜补一次（doneToday / 今天圆点跨日），非 rail 仍保留 30s tick。
        const start = () => { if (timer !== 0 || midnight !== 0 || standbyRef.current) return
          if (mode === 'rail') { const d = new Date()
            const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 50)
            midnight = window.setTimeout(() => { midnight = 0
              setTick((n) => n + 1)
              start()
            }, Math.max(1000, next.getTime() - d.getTime()))
            return
          }
          timer = window.setInterval(() => setTick((n) => n + 1), 30000)
        }
        const stop = () => { if (timer !== 0) { window.clearInterval(timer)
            timer = 0
          }
          if (midnight !== 0) { window.clearTimeout(midnight)
            midnight = 0
          }
        }
        const onVisible = () => { if (typeof document !== 'undefined' && document.hidden) { stop()
            return
          }
          setTick((n) => n + 1)
          start()
        }
        if (standby === false && prevStandbyRef.current === true) setTick((n) => n + 1)
        prevStandbyRef.current = standby
        if (typeof document === 'undefined' || !document.hidden) start()
        try { document.addEventListener('visibilitychange', onVisible)
        } catch (_) {}
        return () => { stop()
          try { document.removeEventListener('visibilitychange', onVisible)
          } catch (_) {}
        }
      }, [standby, mode])
      React.useEffect(() => () => { if (flashTimer.current !== 0) window.clearTimeout(flashTimer.current)
        if (pingTimer.current !== 0) window.clearTimeout(pingTimer.current)
        if (rafRef.current !== 0) window.cancelAnimationFrame(rafRef.current)
      }, [])
      React.useEffect(() => { const onStorage = (e) => { if (e === null || e.key === null) return
          if (e.key === PIN_KEY) setPinned(readPinned())
          else if (e.key === HIDDEN_KEY) setHiddenIds(readHidden())
          else if (e.key === PERIOD_KEY) setPeriodTags(readPeriodTags())
          else if (e.key === PENDING_DONE_KEY) setPendingDone(readPendingDone())
          else if (e.key === ALERT_ACK_KEY) setAlertAcks(new Set(readAlertAcks()))
          else if (e.key === ANIM_UNREAD_KEY) { const nextAnim = readAnimUnread()
            animUnreadRef.current = nextAnim
            setAnimUnread(nextAnim)
          }
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
      }, [])
      const limitCap = allRows.length
      const limit = mode === 'compact'
        ? projectBatchLimit(Math.min(rowLimit, allRows.length), moreStep, limitCap, MORE_BATCH)
        : limitCap
      const pinnedSet = new Set(pinned)
      const pinRows = mode === 'full' ? allRows.filter((row) => pinnedSet.has(row.id)) : []
      const pinIdSet = new Set(pinRows.map((row) => row.id))
      const isPeriodicRow = (row) => row.periodTag !== null && row.periodTag !== undefined && row.periodTag.key !== 'none'
      const isActiveGroupRow = (row) => { const p = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
        return p === 'wait' || p === 'fail' || p === 'run'
      }
      const periodFilterActive = search.trim() !== '' || (filter !== undefined && filter !== null && filter !== 'all')
      const periodAll = mode === 'full'
        ? allRows.filter((row) => !pinIdSet.has(row.id) && isPeriodicRow(row) && !isActiveGroupRow(row)).slice()
          .sort((a, b) => { const rankOf = (r) => { const k = PERIOD_RANK[r.periodTag.key]
              return typeof k === 'number' ? k : PERIOD_RANK.custom
            }
            return rankOf(a) - rankOf(b)
          })
        : []
      const periodExpanded = periodView || !periodGroupCollapsed || periodFilterActive
      const pinExpanded = !pinGroupCollapsed || periodFilterActive
      const periodAllIdSet = new Set(periodAll.map((row) => row.id))
      const normalRowsAllNonPeriod = mode === 'full'
        ? allRows.filter((row) => !pinIdSet.has(row.id) && !periodAllIdSet.has(row.id))
        : allRows
      const groupRunCounts = {}
      const groupTotals = {}
      for (let gri = 0; gri < normalRowsAllNonPeriod.length; gri += 1) { const gr = normalRowsAllNonPeriod[gri]
        const gp = gr.groupPhase !== undefined && gr.groupPhase !== null ? gr.groupPhase : gr.phase
        groupTotals[gp] = (groupTotals[gp] || 0) + 1
        if (gp === 'run') groupRunCounts[gp] = (groupRunCounts[gp] || 0) + 1
      }
      for (let gri = 0; gri < pinRows.length; gri += 1) { const gp = pinRows[gri].groupPhase !== undefined && pinRows[gri].groupPhase !== null ? pinRows[gri].groupPhase : pinRows[gri].phase
        if (gp === 'run') groupRunCounts.pinned = (groupRunCounts.pinned || 0) + 1
      }
      for (let gri = 0; gri < periodAll.length; gri += 1) { const gp = periodAll[gri].groupPhase !== undefined && periodAll[gri].groupPhase !== null ? periodAll[gri].groupPhase : periodAll[gri].phase
        if (gp === 'run') groupRunCounts.periodic = (groupRunCounts.periodic || 0) + 1
      }
      let periodRows = []
      let restRows = []
      if (mode === 'compact') { restRows = narrowItems.map((it) => it.row)
      } else if (periodView) { periodRows = periodRowsWithin(periodAll, limit)
        restRows = normalRowsAllNonPeriod.slice(0, Math.max(0, limit - periodRows.length))
      } else if (mode === 'full') { const urgentNormalCount = Math.max(Math.min(3, normalRowsAllNonPeriod.length), normalRowsAllNonPeriod.reduce((n, r) => { const gp = r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase
            return gp === 'wait' || gp === 'fail' || gp === 'run' ? n + 1 : n
          }, 0), )
        const periodCap = Math.max(1, Math.floor(limit / 4))
        const periodBudget = periodExpanded
          ? Math.min(periodAll.length, Math.max(periodCap, limit - normalRowsAllNonPeriod.length), Math.max(0, limit - urgentNormalCount), )
          : 0
        restRows = normalRowsAllNonPeriod.slice(0, Math.max(0, limit - periodBudget))
        periodRows = periodExpanded ? periodRowsWithin(periodAll, Math.min(periodBudget, Math.max(0, limit - restRows.length))) : []
      } else { restRows = allRows.slice(0, Math.max(0, limit))
      }
      const rows = pinRows.concat(periodRows).concat(restRows)
      // R237：窄版出现任意行（A 或 B）或看板收起（含 Esc）时复位待机收起标记；
      // 用户主动点胶囊展开看、仍无任务时不会立刻缩回。
      const standbyHasRows = mode === 'compact' && rows.length > 0
      React.useEffect(() => { if (standbyHasRows || !expanded) setStandbyDismissed(false)
      }, [standbyHasRows, expanded])
      const navRows = mode === 'full'
        ? rows.filter((row) => { if (periodGroupCollapsed && !periodFilterActive && isPeriodicRow(row)) return false
          if (pinGroupCollapsed && !periodFilterActive && pinIdSet.has(row.id)) return false
          const gpr = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase
          if (!periodFilterActive && groupFold[gpr] === true) return false
          return true
        })
        : rows
      const contentKey = search + '\u0001' + filter + '\u0001' + (showAll ? '1' : '0') + '\u0001' + mode
      const rowsSig = rows.map((row) => row.id).join(',')
      React.useLayoutEffect(() => { const box = bodyEl.current
        if (box === null || box === undefined) return
        const keyPrev = contentKeyRef.current
        const sigPrev = rowsSigRef.current
        contentKeyRef.current = contentKey
        rowsSigRef.current = rowsSig
        if (keyPrev !== contentKey) { box.scrollTop = 0
          setAtGroup('')
          setFarScrolled(false)
          layoutRef.current = new Map()
        } else if (sigPrev !== '' && sigPrev !== rowsSig && box.scrollTop > 2) { const st = box.scrollTop
          let anchorId = null
          let anchorTop = 0
          layoutRef.current.forEach(function (v, k) { if (v.top + v.h <= st) return
            if (anchorId === null || v.top < anchorTop) { anchorId = k; anchorTop = v.top }
          })
          if (anchorId !== null) { const el = rowEls.current.get(anchorId)
            if (el !== undefined && el !== null) { const drift = el.offsetTop - anchorTop
              if (Math.abs(drift) >= 1) box.scrollTop = st + drift
            }
          }
        }
        snapshotLayout(box)
      }, [contentKey, rowsSig])
      let grouped
      if (mode === 'compact') { grouped = narrowItems.map((it) => ({ kind: 'row', row: it.row, compactRow: it.compactRow }))
        // R238：A/B 轻分界（复用 .group/.glabel 样式 + 内联细线，0 新增 CSS 规则）
        const firstB = narrowItems.findIndex((it) => it.compactRow === true)
        if (firstB > 0) grouped.splice(firstB, 0, { kind: 'sep' })
      } else if (mode !== 'full') { grouped = rows.map((row) => ({ kind: 'row', row }))
      } else if (periodView) { const parts = []
        if (pinRows.length > 0) { parts.push({ kind: 'group', phase: 'pinned', count: pinRows.length, collapsible: !periodFilterActive, collapsed: pinGroupCollapsed && !periodFilterActive, })
          if (pinExpanded) for (const row of pinRows) parts.push({ kind: 'row', row })
        }
        if (periodAll.length > 0) { parts.push({ kind: 'group', phase: 'periodic', count: periodAll.length, collapsible: !periodFilterActive, collapsed: periodGroupCollapsed && !periodFilterActive, })
          if (!periodGroupCollapsed || periodFilterActive) for (const row of periodRows) parts.push({ kind: 'row', row })
        }
        for (const item of groupRows(restRows)) parts.push(item)
        grouped = parts
      } else { const parts = []
        if (pinRows.length > 0) { parts.push({ kind: 'group', phase: 'pinned', count: pinRows.length, collapsible: !periodFilterActive, collapsed: pinGroupCollapsed && !periodFilterActive, })
          if (pinExpanded) for (const row of pinRows) parts.push({ kind: 'row', row })
        }
        const phaseGroups = groupRows(restRows)
        for (const item of phaseGroups) parts.push(item)
        if (periodAll.length > 0) { parts.push({ kind: 'group', phase: 'periodic', count: periodAll.length, collapsible: !periodFilterActive, collapsed: periodGroupCollapsed && !periodFilterActive, })
          if (!periodGroupCollapsed || periodFilterActive) for (const row of periodRows) parts.push({ kind: 'row', row })
        }
        grouped = parts
      }
      if (mode === 'full') { const out = []
        let cur = null
        const pushMore = () => { if (cur !== null && cur.collapsible !== true) cur.collapsible = !periodFilterActive
          if (cur !== null && cur.collapsible && !cur.collapsed && cur.hiddenCount > 0) { out.push({ kind: 'gmore', phase: cur.phase, rest: cur.hiddenCount })
          }
        }
        for (let gi = 0; gi < grouped.length; gi += 1) { const it = grouped[gi]
          if (it.kind === 'group') { pushMore()
            if (it.phase !== 'pinned' && it.phase !== 'periodic') { it.collapsible = !periodFilterActive
              it.collapsed = !periodFilterActive && groupFold[it.phase] === true
              const beforeCount = it.count
              if (groupTotals[it.phase] !== undefined && groupTotals[it.phase] > beforeCount) it.count = groupTotals[it.phase]
              it.hiddenCount = Math.max(0, (groupTotals[it.phase] || beforeCount) - beforeCount)
            } else if (it.phase === 'periodic') { it.hiddenCount = Math.max(0, periodAll.length - periodRows.length)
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
      if (mode === 'full') { const withAck = []
        for (let gi = 0; gi < grouped.length; gi += 1) { const it = grouped[gi]
          withAck.push(it)
          if (it.kind === 'group' && it.phase === 'done' && it.count > 0) withAck.push({ kind: 'gack', phase: 'done', count: it.count })
        }
        grouped = withAck
      }
      const freshNow = []
      for (const r of rows) { if (r.phase === 'done' && r.waitMs <= 90000) freshNow.push(r.id)
      }
      const freshKey = freshNow.slice().sort().join(',')
      const freshSeen = React.useRef(new Set())
      React.useEffect(() => { const next = new Set(freshNow)
        let isNew = false
        for (const id of next) if (!freshSeen.current.has(id)) isNew = true
        freshSeen.current = next
        if (!isNew) return undefined
        if (fx !== 'full') return undefined
        setPanelFlash(true)
        setBeat((n) => n + 1)
        const timer = window.setTimeout(() => setPanelFlash(false), 560)
        return () => window.clearTimeout(timer)
      }, [freshKey])
      const avatarIds = new Set()
      let avatarCount = 0
      const unreadIds = new Set()
      let unreadCount = 0
      const loopIds = new Set()
      let loopCount = 0
      const beamIds = new Set()
      let beamCount = 0
      { const expanded = []
        for (let gi = 0; gi < grouped.length; gi += 1) { const item = grouped[gi]
          expanded.push(item)
          if (item.kind !== 'row') continue
          const kids = item.row.children
          if (!Array.isArray(kids) || kids.length === 0) continue
          if (openKids[item.row.id] !== true) continue
          const shownKids = kids.length > 8 ? 8 : kids.length
          for (let kj = 0; kj < shownKids; kj += 1) { expanded.push({ kind: 'kid', parent: item.row, kid: kids[kj] })
          }
          if (kids.length > shownKids) { expanded.push({ kind: 'kidmore', parent: item.row, rest: kids.length - shownKids })
          }
        }
        grouped = expanded
      }
      for (const item of grouped) { if (item.kind === 'group') continue
        if (item.kind !== 'row') continue
        if ((item.row.groupPhase !== undefined ? item.row.groupPhase : item.row.phase) === 'run' && beamCount < 4) { beamIds.add(item.row.id)
          beamCount += 1
        }
if (item.row.phase === 'wait' && avatarCount < 3) { avatarIds.add(item.row.id)
          avatarCount += 1
        }
        if ((item.row.groupPhase !== undefined ? item.row.groupPhase : item.row.phase) === 'done' && unreadCount < 3) { unreadIds.add(item.row.id)
          unreadCount += 1
        }
          if ((item.row.groupPhase !== undefined ? item.row.groupPhase : item.row.phase) === 'done' && item.row.unread === true && loopCount < 3 && fx !== 'off' ) { loopIds.add(item.row.id)
            loopCount += 1
          }
      }
      // N5：行内呼吸名额按「实际渲染行」取前 3（折叠组 / limit 截断 / 被筛掉的行不占名额），顺序即显示顺序。
      const alertPulseIds = new Set()
      for (const item of grouped) { if (item.kind !== 'row') continue
        if (!alertKindById.has(item.row.id)) continue
        if (alertPulseIds.size < 3) alertPulseIds.add(item.row.id)
        else break
      }
      // R271：wait/fail 状态鲸鱼名额（最多 3 条，按实际渲染行顺序；不要求有提醒 ack）
      const whaleStateIds = new Set()
      for (const item of grouped) { if (item.kind !== 'row') continue
        const ep = item.row.groupPhase !== undefined && item.row.groupPhase !== null ? item.row.groupPhase : item.row.phase
        if (ep !== 'wait' && ep !== 'fail') continue
        if (whaleStateIds.size < 3) whaleStateIds.add(item.row.id)
        else break
      }
      // R273：图标常驻动画——全部已渲染行（ICON_LOOP_LIMIT=999 封顶；折叠/被 limit 截掉的行不占名额）都带 data-iloop="1"。
      const iconLoopIds = new Set()
      const iconLoopSeen = {}
      for (const item of grouped) { if (item.kind !== 'row') continue
        const ep = item.row.groupPhase !== undefined && item.row.groupPhase !== null ? item.row.groupPhase : item.row.phase
        if (ep !== 'run' && ep !== 'wait' && ep !== 'fail' && ep !== 'done' && ep !== 'idle') continue
        const n = iconLoopSeen[ep] || 0
        if (n >= ICON_LOOP_LIMIT) continue
        iconLoopIds.add(item.row.id)
        iconLoopSeen[ep] = n + 1
      }
      const weekStart = (() => { const d = new Date()
        d.setHours(0, 0, 0, 0)
        const dow = (d.getDay() + 6) % 7
        d.setDate(d.getDate() - dow)
        return d.getTime()
      })()
      const monthStart = (() => { const d = new Date()
        d.setDate(1)
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      const todayStart = (() => { const d = new Date()
        d.setHours(0, 0, 0, 0)
        return d.getTime()
      })()
      let doneToday = 0
      let doneWeek = 0
      let doneMonth = 0
      const allIds = list !== null && list !== undefined && Array.isArray(list.ids) ? list.ids : []
      for (let i = 0; i < allIds.length; i += 1) { const id = allIds[i]
        const s = list.byId !== undefined ? list.byId[id] : undefined
        if (s === null || s === undefined) continue
        const at = typeof s.updatedAt === 'number' ? s.updatedAt : 0
        if (phaseOf(s, statusOf(statusMap, id), stateMap.get(id)) !== 'done') continue
        if (at >= monthStart) doneMonth += 1
        if (at >= weekStart) doneWeek += 1
        if (at >= todayStart) doneToday += 1
      }
      const periodCount = period === 'week' ? doneWeek : period === 'month' ? doneMonth : doneToday
      let tokenSum = 0
      for (let i = 0; i < allRows.length; i += 1) { const entry = stateMap.get(allRows[i].id)
        if (entry === undefined) continue
        tokenSum += entry.total
      }
      const normalRowsAll = allRows.filter((row) => !pinIdSet.has(row.id) && !periodAllIdSet.has(row.id))
      const periodHiddenByCap = periodExpanded ? Math.max(0, periodAll.length - periodRows.length) : 0
      const hiddenCount = mode === 'full'
        ? Math.max(0, normalRowsAll.length - restRows.length) + periodHiddenByCap
        : Math.max(0, allRows.length - rows.length)
      const otherScopeCount = showAll ? 0 : (() => { const otherIds = list !== null && list !== undefined && Array.isArray(list.ids) ? list.ids : []
        const otherById = list !== null && list !== undefined && list.byId ? list.byId : {}
        const curSum = currentId !== undefined && currentId !== null ? otherById[currentId] : undefined
        const curCwd = curSum !== undefined && curSum !== null ? curSum.cwd : undefined
        let otherN = 0
        for (let oi = 0; oi < otherIds.length; oi += 1) { const oid = otherIds[oi]
          const os = otherById[oid]
          if (os === undefined || os === null) continue
          if (os.origin === 'subagent') continue
          if (skipIds.has(oid)) continue
          if (curCwd !== undefined && curCwd !== null && os.cwd === curCwd) continue
          const ost = stateMap !== null && stateMap !== undefined ? stateMap.get(oid) : undefined
          const ophase = phaseOf(os, statusOf(statusMap, oid), ost)
          if (ophase === 'wait' || ophase === 'fail' || ophase === 'run') continue
          if (periodTagIds.has(oid)) continue
          if (pinnedSet.has(oid)) continue
          if (os.blank === true && ophase === 'idle' && oid !== currentId) continue
          otherN += 1
        }
        return otherN
      })()
      React.useLayoutEffect(() => { const map = rowEls.current
        if (!expanded || fx !== 'full') { prevTops.current = null
          return
        }
        const nextTops = new Map()
        map.forEach((el, id) => { if (el !== null && el !== undefined) nextTops.set(id, el.offsetTop)
        })
        const before = prevTops.current
        prevTops.current = nextTops
        if (before === null || before.size === 0 || nextTops.size === 0) return
        let shared = 0
        before.forEach((_, id) => { if (nextTops.has(id)) shared += 1
        })
        if (shared * 2 < Math.max(before.size, nextTops.size)) return
        map.forEach((el, id) => { if (el === null || el === undefined) return
          const prev = before.get(id)
          const next = nextTops.get(id)
          if (prev === undefined || next === undefined) return
          const dy = prev - next
          if (Math.abs(dy) < 1) return
          if (typeof el.animate === 'function') { el.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'translateY(0)' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }, )
          }
        })
      })
      const toggle = React.useCallback(() => { setExpanded((value) => { const next = !value
          writeFlag(EXPAND_KEY, next)
          return next
        })
      }, [])
      const railExpandHit = React.useRef(false)
      React.useEffect(() => { let lastRailExpand = 0
        const hit = (event) => { const target = event !== null && event !== undefined ? event.target : null
          if (target === null || target === undefined || typeof target.closest !== 'function') return false
          return target.closest('.' + PREFIX + '-railexpand') !== null
        }
        const block = (event) => { if (!hit(event)) return
          event.stopPropagation()
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
          { const idleNodes = Array.from(document.querySelectorAll('.' + PREFIX + '-node.dsh-pitwall-idle'))
            if (idleNodes.length > 0) { for (let i = 0; i < idleNodes.length; i += 1) idleNodes[i].classList.remove('dsh-pitwall-idle')
              window.dispatchEvent(new Event('pointermove'))
            }
          }
        }
        const onClick = (event) => { if (!hit(event)) return
          event.preventDefault()
          event.stopPropagation()
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
          const now = Date.now()
          if (now - lastRailExpand < 50) return
          lastRailExpand = now
          railExpandHit.current = true
          toggle()
          window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-h')
            if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
          }, 80)
          window.setTimeout(() => { railExpandHit.current = false }, 600)
        }
        window.addEventListener('pointerdown', block, true)
        window.addEventListener('mousedown', block, true)
        window.addEventListener('click', onClick, true)
        return () => { window.removeEventListener('pointerdown', block, true)
          window.removeEventListener('mousedown', block, true)
          window.removeEventListener('click', onClick, true)
        }
      }, [toggle])
      const scopeTo = React.useCallback((next) => { const all = next === 'all'
        setShowAll(all)
        writeFlag('dsh-pitwall:showall', all)
      }, [])
      React.useEffect(() => { const waiting = counts.wait > 0 && lastWait.current === 0
        const failing = counts.realFail > 0 && lastFail.current === 0
        if (waiting || failing) { setExpanded(true)
          writeFlag(EXPAND_KEY, true)
        }
        if (failing) { setFailPing(true)
          if (pingTimer.current !== 0) window.clearTimeout(pingTimer.current)
          pingTimer.current = window.setTimeout(() => setFailPing(false), 1400)
        }
        lastWait.current = counts.wait
        lastFail.current = counts.realFail
      }, [counts.wait, counts.realFail])
      const showFlash = React.useCallback((text) => { setFlash(text)
        if (flashTimer.current !== 0) window.clearTimeout(flashTimer.current)
        flashTimer.current = window.setTimeout(() => setFlash(''), 1600)
      }, [])
      const openRow = React.useCallback((id) => { const keep = keepCurrentDoneRef.current
        const rows = Array.isArray(keep.rows) ? keep.rows : []
        let wasDone = false
        for (let i = 0; i < rows.length; i += 1) { if (rows[i].id === id) { wasDone = rows[i].phase === 'done'; break } }
        if (wasDone) { keep.pendingId = id
          if (id === keep.currentId) { keep.activeId = id; keep.pendingId = '' }
        } else { keep.pendingId = ''
          if (id === keep.currentId) keep.activeId = ''
        }
        const ok = openSession(id)
        if (ok === false) { showFlash(t('cannotSwitch')); return }
        // N2：openSession（插件包装器）只在「宿主有 openSession 方法且调用未抛异常」时返回 true；
        // 返回 false 时保留提醒，避免打不开会话却先把提醒清掉。
        // R269：成功点开这一行 = 读过了 → 从持久「待读达成」表里移除（跨刷新不再提醒）。
        clearPendingDone([id])
        clearAnimUnread([id])
        const alertSig = alertAckRef.current !== null && alertAckRef.current !== undefined ? alertAckRef.current.get(id) : undefined
        const openCtx = openerCtxRef.current
        const liveKind = openCtx.live !== null && openCtx.live !== undefined ? openCtx.live.get(id) : undefined
        const sigKind = alertSig !== undefined ? alertSig.slice(0, alertSig.indexOf('|')) : ''
        const needAck = alertSig !== undefined && (liveKind === sigKind || openCtx.demoKind === sigKind)
        if (needAck) setAlertAcks((old) => { if (old.has(alertSig)) return old
          const next = new Set(old)
          next.add(alertSig)
          return next
        })
      }, [openSession, showFlash, t, clearPendingDone, clearAnimUnread])
      const RESIST = 0.25
      const MAGNET = 6
      const flush = () => { rafRef.current = 0
        const pending = pendingRef.current
        pendingRef.current = null
        if (pending === null || pending.el === null) return
        pending.el.style.transform = 'translate3d(' + Math.round(pending.x) + 'px,' + Math.round(pending.y) + 'px,0)'
      }
      const applyWidth = (el, w) => { if (el !== null && el !== undefined && !resizingRef.current) {
          const nw = Math.round(w) + 'px'
          if (el.style.width !== nw) el.style.width = nw
        }
      }
      const applyHeight = () => { if (resizingRef.current) return
        const el = cardElOf()
        if (el === null || el === undefined) return
        // R229：手动拖高只对满宽生效（高度把手也只在满宽渲染）；窄版始终按内容自动高。
        // 满宽留下的 dragH（如 800）不在窄版清除，切回满宽继续沿用，窄版下也不再撑出大片空白。
        const want = mode === 'full' && dragH > 0 ? Math.round(Math.min(dragH, Math.max(DRAG_MIN_H, vh - 20))) + 'px' : ''
        if (el.style.height !== want) el.style.height = want
      }
      const scheduleWrite = (el, x, y) => { pendingRef.current = { el, x, y }
        if (rafRef.current !== 0) return
        rafRef.current = window.requestAnimationFrame(flush)
      }
      // R244：expanded 由 mode 编码、vw 由 placeCardW 编码，剔除冗余依赖；保留 mode/vh/dragH 供 applyHeight
      React.useLayoutEffect(() => { applyWidth(railRef.current, RAIL_W)
        applyWidth(cardRef.current, standby ? STANDBY_W : placeCardW)
        applyHeight()
      }, [mode, vh, dragH, standby, placeCardW])
      const setHint = (side) => { const l = hintLeft.current
        const r = hintRight.current
        if (l !== null) { if (side === 'left') l.setAttribute('data-on', '1')
          else l.removeAttribute('data-on')
        }
        if (r !== null) { if (side === 'right') r.setAttribute('data-on', '1')
          else r.removeAttribute('data-on')
        }
      }
      const boundsFor = (w) => { const edge = sidebarEdge > 0 ? sidebarEdge : 0
        const left = Math.max(EDGE, Math.min(edge > 0 ? edge + EDGE : EDGE, Math.max(EDGE, vw - w - 2)))
        const right = Math.max(EDGE, vw - w - EDGE)
        return { left, right }
      }
      // R301（drag-smooth）：按下起拖的排除表。B4 把 [role="button"] / [data-hit] 也算「控件」——
      // runbar（span role=button）与三态/分页/范围微标的命中层一律纯点击，不再被误判成拖动。
      // 例外：满宽表头标题 .pwp-h（role=button）是 R209 既有拖动面（interaction-r209 / corner-dock-r231 / perf-r213 都按它测），只保留这一处；
      // compact 底栏的 role=button 全部排除。待机胶囊由外层容器 force 起拖（见 shell 的 onPointerDown）。
      const dragBlockedBy = (target) => { if (target === null || target === undefined || typeof target.closest !== 'function') return false
        const hit = target.closest('button, input, textarea, select, a, [role="button"], [data-hit]')
        if (hit === null) return false
        if (typeof hit.matches === 'function' && hit.matches('.' + PREFIX + '-head .' + PREFIX + '-h')) return false
        return true
      }
      const startDrag = (event, opts) => { if (event.button !== 0) return
        const target = event.target
        if (opts !== 'standby' && dragBlockedBy(target)) return
        const host = event.currentTarget
        const node = host !== null && host !== undefined && typeof host.closest === 'function'
          ? host.closest('.' + PREFIX + '-node')
          : null
        if (node === null || node === undefined) return
        // R301：顶部 6px 拖动条贴着卡片最上缘、待机胶囊只有 104×32 —— 按下后第一帧往上/往外甩就可能离开节点，
        // 而 moveDrag 要等超过阈值才 setPointerCapture。这两个新拖动面在按下时就把指针捕获到自身
        // （handle 捕在拖动条、standby 捕在胶囊按钮）：move/up 仍冒泡到节点；无位移的点击目标不变（胶囊仍展开）。
        // 老表头/底栏/rail 维持原「阈值后才捕获」，满宽标题的点击开菜单、底栏双击复位一律不动。
        if (opts === 'capture' || opts === 'standby') { try {
            const cap = opts === 'standby' && target !== null && target !== undefined && typeof target.closest === 'function'
              ? target.closest('.' + PREFIX + '-standby')
              : host
            if (cap !== null && cap !== undefined && typeof cap.setPointerCapture === 'function') cap.setPointerCapture(event.pointerId)
          } catch (_) {} }
        const box = node.getBoundingClientRect()
        const bounds = boundsFor(box.width)
        dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, offsetX: event.clientX - box.left, offsetY: event.clientY - box.top, w: box.width, h: box.height, moved: false, node, bounds, lastX: box.left, lastY: box.top, originX: box.left, originY: box.top, snapSide: '', samples: [], }
    node.setAttribute('data-dragging', '1')
      }
      const moveDrag = (event) => { const drag = dragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        const dx = event.clientX - drag.startX
        const dy = event.clientY - drag.startY
        if (!drag.moved && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return
        if (!drag.moved) { drag.moved = true
          drag.node.setAttribute('data-dragging', '1')
          try { drag.node.setPointerCapture(drag.pointerId)
          } catch (_) {}
        }
        let x = event.clientX - drag.offsetX
        let y = event.clientY - drag.offsetY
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
        const centerX = x + drag.w / 2
        let side = drag.snapSide
        if (side === '' || Math.abs(centerX - vw / 2) > 24) side = centerX < vw / 2 ? 'left' : 'right'
        if (side !== drag.snapSide) { drag.snapSide = side
          setHint(side)
          drag.node.setAttribute('data-snap', side)
        }
        const line = side === 'left' ? drag.bounds.left : drag.bounds.right
        const dist = side === 'left' ? x - line : line - x
        let visualX = x
        if (dist > 0 && dist <= SNAP_EDGE) visualX = x + (side === 'left' ? -1 : 1) * Math.min(MAGNET, dist * 0.25)
        scheduleWrite(drag.node, visualX, y)
      }
      const endDrag = (event) => { const drag = dragRef.current
        if (drag === null || drag.pointerId !== event.pointerId) return
        dragRef.current = null
        setHint(null)
        drag.node.removeAttribute('data-dragging')
        if (rafRef.current !== 0) { window.cancelAnimationFrame(rafRef.current)
          rafRef.current = 0
          flush()
        }
        if (!drag.moved) { pendingRef.current = null
          return
        }
        suppressClick.current = true
        window.setTimeout(() => { suppressClick.current = false }, 120)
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
        setPlaceTick((n) => n + 1)
      }
      const cancelDrag = () => { const drag = dragRef.current
        if (drag === null) return
        dragRef.current = null
        setHint(null)
        drag.node.removeAttribute('data-dragging')
        drag.node.removeAttribute('data-snap')
        if (rafRef.current !== 0) { window.cancelAnimationFrame(rafRef.current)
          rafRef.current = 0
        }
        pendingRef.current = null
        drag.node.style.transform = 'translate3d(' + Math.round(drag.originX) + 'px,' + Math.round(drag.originY) + 'px,0)'
        suppressClick.current = true
        window.setTimeout(() => { suppressClick.current = false }, 120)
      }
      const nodeHandlers = { onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: endDrag, }
      const resetDock = () => { const next = { side: 'right', center: true, top: 0 }
        setDock(next)
        writeDock(next)
      }
      const applyCorner = (corner) => { if (!isCornerKey(corner)) return
        const next = { side: cornerSideOf(corner), center: false, top: dock.top, corner }
        setDock(next)
        writeDock(next)
        closeMenu()
      }
      const openHeadMenuAt = (opener, x, y) => { menuOpenerRef.current = opener || null
        setMenu({ kind: 'head', x: Math.max(8, Math.min(x, vw - 150)), y: Math.max(8, Math.min(y, Math.max(8, vh - 300))) })
      }
      const onHeadMenu = (event) => { event.preventDefault()
        const btn = event.target !== null && event.target !== undefined && typeof event.target.closest === 'function'
          ? event.target.closest('button,[role="button"]')
          : null
        openHeadMenuAt(btn || event.currentTarget || null, event.clientX, event.clientY)
      }
      // R240：窄版无表头，底栏承接表头菜单；菜单从底栏上方弹出，沿用 openHeadMenuAt 的视口夹紧
      const onCompactFootMenu = (event) => { event.preventDefault()
        const btn = event.target !== null && event.target !== undefined && typeof event.target.closest === 'function'
          ? event.target.closest('button,[role="button"]')
          : null
        const host = event.currentTarget
        const r = host !== null && host !== undefined && typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null
        const x = r !== null ? Math.max(8, Math.min(r.left + 8, vw - 150)) : event.clientX
        const y = r !== null ? Math.max(8, Math.min(r.top - 420, vh - 300)) : event.clientY
        openHeadMenuAt(btn || host || null, x, y)
      }
      const onHeadKeyDown = (event) => { if (event.target !== event.currentTarget) return
        const k = event.key
        if (k !== 'Enter' && k !== ' ' && !(k === 'F10' && event.shiftKey)) return
        event.preventDefault()
        const r = event.currentTarget.getBoundingClientRect()
        openHeadMenuAt(event.currentTarget, r.left + 8, r.bottom + 4)
      }
      const formatEvents = (list) => { if (list === undefined || list === null || !Array.isArray(list) || list.length === 0) return ''
        const parts = []
        for (let i = 0; i < list.length; i += 1) { const e = list[i]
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
      const onRowMenu = (row, event, detail) => { const el = event !== null && event !== undefined ? event.currentTarget : null
        menuOpenerRef.current = el
        if (el !== null && el !== undefined && typeof el.getAttribute === 'function') { const prev = el.getAttribute('title')
          if (typeof prev === 'string' && prev !== '') { titleStash.current = { el, title: prev }
            el.removeAttribute('title')
          }
        }
        if (row === null || row === undefined) return
        const target = event !== null && event !== undefined ? event.currentTarget : null
        let x = typeof event.clientX === 'number' && event.clientX > 0 ? event.clientX : 0
        let y = typeof event.clientY === 'number' && event.clientY > 0 ? event.clientY : 0
        if ((x === 0 || y === 0) && target !== null && typeof target.getBoundingClientRect === 'function') { const box = target.getBoundingClientRect()
          x = box.left + 24
          y = box.top + 12
        }
        setMenu({ kind: 'row', rowId: row.id, rowTitle: row.title, rowCwd: row.cwd === undefined ? '' : row.cwd, rowDetail: typeof detail === 'string' ? detail : '', rowEvents: formatEvents(row.events), rowPi: row.status !== undefined && row.status !== null ? row.status.pendingInteraction : undefined, rowPhase: row.phase, rowCanStop: row.phase === 'run' && CANCEL_AVAILABLE === true, x: Math.min(x, vw - 168), y: Math.min(y, vh - 300), })
      }
      // R239：窄版右键「允许一次 / 拒绝」复用与 Row.ans 相同的 pendingInteraction.answer 与 answered 防重
      const answerFromCompactMenu = (outcome) => { if (menu === null || menu.kind !== 'row' || compactAnsBusy) return
        const pi = menu.rowPi
        if (pi === undefined || pi === null || typeof pi.answer !== 'function') return
        setCompactAnsBusy(true)
        try { const p = pi.answer(outcome)
          if (p !== undefined && p !== null && typeof p.then === 'function') { p.catch(() => { setCompactAnsBusy(false) })
          }
        } catch (_) { setCompactAnsBusy(false)
        }
        closeMenu()
      }
      // R239：窄版右键「停止这一轮」复用 Row.stop 的二次确认与超时/失败文案
      const askCompactStop = () => { if (menu === null || menu.kind !== 'row' || menu.rowCanStop !== true || compactStopping) return
        if (!compactStopArmed) { setCompactStopArmed(true)
          if (compactStopArmTimer.current !== 0) { try { window.clearTimeout(compactStopArmTimer.current) } catch (_) {} }
          compactStopArmTimer.current = window.setTimeout(() => { compactStopArmTimer.current = 0; setCompactStopArmed(false) }, 3000)
          return
        }
        setCompactStopArmed(false)
        if (compactStopArmTimer.current !== 0) { try { window.clearTimeout(compactStopArmTimer.current) } catch (_) {} ; compactStopArmTimer.current = 0 }
        setCompactStopping(true)
        if (compactStopTimer.current !== 0) { try { window.clearTimeout(compactStopTimer.current) } catch (_) {} ; compactStopTimer.current = 0 }
        compactStopTimer.current = window.setTimeout(() => { compactStopTimer.current = 0
          setCompactStopping(false)
          setCompactStopError(t('stopTimeout'))
          if (compactStopErrTimer.current !== 0) { try { window.clearTimeout(compactStopErrTimer.current) } catch (_) {} }
          compactStopErrTimer.current = window.setTimeout(() => { compactStopErrTimer.current = 0; setCompactStopError('') }, 4000)
        }, 12000)
        const sid = menu.rowId
        closeMenu()
        try { const url = new URL('plugin/dsh-pitwall/cancel', new URL('./', document.baseURI)).toString()
          const p = window.fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: sid }), })
          if (p !== undefined && p !== null && typeof p.then === 'function') { p.then((res) => (res !== undefined && res !== null && res.ok ? res.json() : null))
              .then((out) => { const failed = out === null || out === undefined || out.ok !== true || out.accepted !== true
                if (failed) { setCompactStopping(false)
                  setCompactStopError(t('stopFailed'))
                  if (compactStopErrTimer.current !== 0) { try { window.clearTimeout(compactStopErrTimer.current) } catch (_) {} }
                  compactStopErrTimer.current = window.setTimeout(() => { compactStopErrTimer.current = 0; setCompactStopError('') }, 4000)
                }
              })
              .catch(() => { setCompactStopping(false) })
          } else { setCompactStopping(false)
          }
        } catch (_) { setCompactStopping(false)
        }
      }
      const refreshFromMenu = () => { closeMenu()
        if (typeof loadRef.current === 'function') { showFlash(t('refreshing'))
          const ret = loadRef.current()
          if (ret !== null && ret !== undefined && typeof ret.then === 'function') { ret.then((ok) => { if (ok === true) showFlash(t('refreshed'))
              else if (ok === false) showFlash(t('refreshFailed'))
            }).catch(() => { showFlash(t('refreshFailed')) })
          }
        }
      }
      const copyFromMenu = (text) => { closeMenu()
        copyText(text).then((ok) => { showFlash(ok ? t('copiedOk') : t('copyFailed'))
        })
      }
      const exportCsv = (scope) => { closeMenu()
        const rowsForExport = scope === 'week' || scope === 'month'
          ? buildRows(list, statusMap, true, currentId, t, stateMap, scope, '', '', skipIds, orderIds.current, workspaceScope, EMPTY_ANIM_DONE_SET, animUnread)
          : scope === 'all'
          ? buildRows(list, statusMap, showAll, currentId, t, stateMap, 'all', '', '', skipIds, orderIds.current, workspaceScope, EMPTY_ANIM_DONE_SET, animUnread)
          : rows
        const labels = { state: t('csvState'), title: t('csvTitle'), wait: t('csvWait'), tokens: t('csvTokens'), cwd: t('csvCwd'), id: t('csvId'), waitState: t('csvStateWait'), failState: t('csvStateFail'), runState: t('csvStateRun'), doneState: t('csvStateDone'), idleState: t('csvStateIdle'), }
        const csv = rowsToCsv(rowsForExport, labels)
        if (csv === '') { showFlash(t('copyFailed')); return }
        let downloaded = false
        try { const blob = new window.Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
          const url = window.URL.createObjectURL(blob)
          const a = document.createElement('a')
          const d = new Date()
          const pad = (n) => (n < 10 ? '0' + n : String(n))
          a.href = url
a.download = '会话看板-' + t('csvScope' + (scope === 'all' ? 'All' : scope === 'week' ? 'Week' : scope === 'month' ? 'Month' : 'View')) + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
  + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.csv'
          document.body.appendChild(a)
          a.click()
          document.body.removeChild(a)
          window.setTimeout(() => window.URL.revokeObjectURL(url), 4000)
          downloaded = true
        } catch (_) { downloaded = false
        }
        if (downloaded) { showFlash(t('csvDone') + ' ' + String(rowsForExport.length))
          return
        }
        copyText(csv).then((ok) => { showFlash(ok ? t('csvCopied') : t('copyFailed'))
        })
      }
      const [confirmAct, setConfirmAct] = React.useState('')
  React.useEffect(() => { if (confirmAct === '') return undefined
    const timer = window.setTimeout(() => setConfirmAct(''), 4000)
    return () => window.clearTimeout(timer)
  }, [confirmAct])
      const hideOthers = (keepId) => { const prev = new Set(hiddenIds)
        const next = new Set(hiddenIds)
        for (let i = 0; i < allRows.length; i += 1) { const r = allRows[i]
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
      const focusRowNear = (id) => { const all = Array.prototype.slice.call(document.querySelectorAll('.' + PREFIX + '-body .' + PREFIX + '-row'))
        const at = all.findIndex((el) => el.getAttribute('data-rowid') === id)
        window.setTimeout(() => { const now = Array.prototype.slice.call(document.querySelectorAll('.' + PREFIX + '-body .' + PREFIX + '-row'))
          if (now.length === 0) { const fallback = document.querySelector('.' + PREFIX + '-h') || document.querySelector('.' + PREFIX + '-railstat-main')
            if (fallback !== null && fallback !== undefined && typeof fallback.focus === 'function') { try { fallback.focus() } catch (_) {}
            }
            return
          }
          const i = at < 0 ? 0 : Math.min(at, now.length - 1)
          if (typeof now[i].focus === 'function') { try { now[i].focus() } catch (_) {} }
        }, 70)
      }
      const focusRowById = (id) => { window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-body .' + PREFIX + '-row[data-rowid="' + id + '"]')
          if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {}
          }
        }, 40)
      }
      const hideOne = (id) => { focusRowNear(id)
        closeMenu()
        const prev = new Set(hiddenIds)
        const next = new Set(hiddenIds)
        next.add(id)
        setHiddenIds(next)
        writeHidden(next)
        armUndo({ kind: 'hide', restore: () => { setHiddenIds(prev); writeHidden(prev) } })
      }
      const restoreHidden = () => { if (hiddenIds.size === 0) return
        setHiddenIds(new Set())
        writeHidden(new Set())
        showFlash(t('hiddenRestored'))
      }
      const flashSoon = (text) => { showFlash(text)
      }
      const applyArchivedPayload = (out) => { const ids = Array.isArray(out.ids) ? out.ids.filter((x) => typeof x === 'string') : null
        if (ids !== null) setArchivedIds(new Set(ids))
        if (Array.isArray(out.items)) { setArchivedItems(out.items.filter((x) => x !== null && typeof x === 'object' && typeof x.id === 'string').map((x) => ({ id: x.id, title: typeof x.title === 'string' ? x.title : '', })))
        } else if (ids !== null) { setArchivedItems(ids.map((id) => ({ id, title: '' })))
        }
      }
      const loadArchived = () => { getJson(writeRouteUrl('archive')).then((r) => { if (r.net || r.out === null || r.out === undefined || r.out.ok !== true) return
          applyArchivedPayload(r.out)
        })
      }
      const doArchive = (id, un) => { closeMenu()
        if (ARCHIVE_AVAILABLE !== true) { flashSoon(t('archiveUnavailable')); return }
        postJson(writeRouteUrl('archive'), { action: un ? 'unarchive' : 'archive', sessionId: id, }).then((r) => { if (r.net) { flashSoon(t('archiveFailed')); return }
          if (r.out === null || r.out === undefined) { flashSoon(t('archiveFailed')); return }
          if (r.out.ok !== true) { const code = typeof r.out.error === 'string' ? r.out.error : ''
            flashSoon(code === 'workspace/session-active' ? t('archiveBusy')
              : code === 'workspaceRegistry-unavailable' ? t('archiveUnavailable')
                : t('archiveFailed'))
            return
          }
          if (un === true) focusRowById(id)
          else focusRowNear(id)
          if (Array.isArray(r.out.ids) || Array.isArray(r.out.items)) applyArchivedPayload(r.out)
          else { setArchivedIds((prev) => { const next = new Set(prev)
              if (un) next.delete(id)
              else next.add(id)
              return next
            })
          }
          if (!Array.isArray(r.out.items)) loadArchived()
        })
      }
      const doTrash = (id) => { closeMenu()
        const liveRow = allRows.find((row) => row.id === id)
        if (liveRow !== undefined && (liveRow.isCurrent === true || liveRow.phase === 'run')) { flashSoon(t('trashBusy'))
          return
        }
        postJson(writeRouteUrl('trash'), { action: 'trash', sessionId: id }).then((r) => { if (r.net || r.out === null || r.out === undefined) { flashSoon(t('trashFailed')); return }
          if (r.out.ok !== true) { const code = typeof r.out.error === 'string' ? r.out.error : ''
            flashSoon(code === 'session-active' ? t('trashBusy') : code === 'session-unverified' ? t('trashUnverified') : t('trashFailed'))
            return
          }
          focusRowNear(id)
          setArchivedIds((prev) => { const next = new Set(prev)
            next.delete(id)
            return next
          })
          setTrashedNow((prev) => { const next = new Set(prev)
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
      const loadTrash = () => { getJson(writeRouteUrl('trash')).then((r) => { if (r.net || r.out === null || r.out === undefined || r.out.ok !== true) return
          const items = Array.isArray(r.out.items) ? r.out.items : []
          const nextItems = items.filter((x) => x !== null && typeof x === 'object' && typeof x.id === 'string')
          setTrashItems(nextItems)
          setTrashIds(nextItems.map((x) => x.id))
        })
      }
      const restoreTrashIds = (idsToRestore) => { const ids = Array.isArray(idsToRestore) ? idsToRestore.slice() : []
        if (ids.length === 0) return
        const results = []
        const step = (i) => { if (i >= ids.length) { const bad = results.filter((ok) => ok !== true).length
            flashSoon(bad === 0 ? t('trashRestored') : t('trashRestoreFailed') + ' ' + String(bad))
            if (bad === 0 && typeof loadRef.current === 'function') loadRef.current()
            loadTrash()
            return
          }
          postJson(writeRouteUrl('trash'), { action: 'restore', sessionId: ids[i] }).then((r) => { const ok = r.net === false && r.out !== null && r.out !== undefined && r.out.ok === true
            results.push(ok)
            if (ok) { setTrashedNow((prev) => { if (!prev.has(ids[i])) return prev
                const next = new Set(prev)
                next.delete(ids[i])
                return next
              })
              setTrashIds((prev) => prev.filter((x) => x !== ids[i]))
              setTrashItems((prev) => prev.filter((x) => x.id !== ids[i]))
              focusRowById(ids[i])
            }
            step(i + 1)
          })
        }
        step(0)
      }
      const toggleTrashPanel = () => { if (trashOpen) { setTrashOpen(false)
          return
        }
        setArchiveOpen(false)
        setTrashOpen(true)
        loadTrash()
      }
      React.useEffect(() => { loadTrash()
        return undefined
      }, [])
      React.useEffect(() => {
        // R242：待机胶囊没有动画可暂停，跳过 querySelectorAll / classList 空转；
        // 退出待机时重挂，恢复 R199/R220 的休眠与唤醒逻辑。
        if (standby) return undefined
        // R216: idle 只挂在本插件节点上。原来挂 <html>，静置/唤醒各触发一次整页 1 万+ 元素重算样式（实测 ~0.5s/次）。
        const idleNodes = () => { try { return Array.from(document.querySelectorAll('.' + PREFIX + '-node')) } catch (_) { return [] } }
        const setIdle = (on) => { const list = idleNodes()
          for (let i = 0; i < list.length; i += 1) { try { if (on) list[i].classList.add('dsh-pitwall-idle'); else list[i].classList.remove('dsh-pitwall-idle') } catch (_) {} }
        }
        const idleMs = (typeof window.__PITWALL_IDLE_MS === 'number' && window.__PITWALL_IDLE_MS > 0) ? window.__PITWALL_IDLE_MS : 60000
        let timer = 0
        const sleep = () => { if (activeNow) { timer = window.setTimeout(sleep, idleMs)
            return
          }
          setIdle(true)
        }
        const arm = () => { setIdle(false)
          window.clearTimeout(timer)
          timer = window.setTimeout(sleep, idleMs)
        }
        const onVis = () => { if (document.hidden) setIdle(true)
          else arm()
        }
        const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'input']
        for (const name of events) window.addEventListener(name, arm, true)
        document.addEventListener('visibilitychange', onVis)
        arm()
        return () => { window.clearTimeout(timer)
          for (const name of events) window.removeEventListener(name, arm, true)
          document.removeEventListener('visibilitychange', onVis)
          setIdle(false)
        }
      }, [activeNow, standby])
      React.useEffect(() => { if (archivedIds.size === 0 && archiveOpen) setArchiveOpen(false)
      }, [archivedIds.size, archiveOpen])
      React.useEffect(() => { if (trashAllArmed !== true) return undefined
        const timer = window.setTimeout(() => setTrashAllArmed(false), 4000)
        return () => window.clearTimeout(timer)
      }, [trashAllArmed])
      React.useEffect(() => { if (trashIds.length === 0 && trashOpen) setTrashOpen(false)
      }, [trashIds.length, trashOpen])
      React.useEffect(() => { if (!archiveOpen && !trashOpen) return undefined
        const onDown = (event) => { const el = event.target
          if (event.button !== 0) return
          if (el !== null && el !== undefined && typeof el.closest === 'function') { if (el.closest('.' + PREFIX + '-archivepop') !== null) return
            if (el.closest('.' + PREFIX + '-menu') !== null) return
            if (el.closest('.' + PREFIX + '-head') !== null) return
            if (el.closest('.' + PREFIX + '-archived') !== null) return
            if (el.closest('.' + PREFIX + '-trash') !== null) return
          }
          if (archiveOpen) setArchiveOpen(false)
          if (trashOpen) setTrashOpen(false)
        }
        document.addEventListener('pointerdown', onDown)
        return () => document.removeEventListener('pointerdown', onDown)
      }, [archiveOpen, trashOpen])
      const toggleArchivePanel = () => { if (archiveOpen) { setArchiveOpen(false)
          return
        }
        setTrashOpen(false)
        setArchivedItems(null)
        loadArchived()
        setArchiveOpen(true)
      }
      const unarchiveAll = () => { if (archivedIds.size === 0) return
        if (ARCHIVE_AVAILABLE !== true) { flashSoon(t('archiveUnavailable')); return }
        const ids = Array.from(archivedIds)
        let left = ids.length
        let bad = 0
        ids.forEach((id) => { postJson(writeRouteUrl('archive'), { action: 'unarchive', sessionId: id }).then((r) => { const ok = r.net === false && r.out !== null && r.out !== undefined && r.out.ok === true
            if (!ok) bad += 1
            else if (Array.isArray(r.out.ids) || Array.isArray(r.out.items)) applyArchivedPayload(r.out)
            left -= 1
            if (left === 0) { if (bad === 0) { focusRowNear(ids[0])
                setArchivedItems([])
                setArchiveOpen(false)
              } else { loadArchived()
              }
              flashSoon(bad === 0 ? t('archiveRestored') : t('archiveFailed') + ' ' + String(bad))
            }
          })
        })
      }
      const onListKeyDown = (event) => { if (navRows.length === 0) return
        const index = navRows.findIndex((row) => row.id === focusId)
        let next = index
        if (event.key === 'ArrowDown') next = index < 0 ? 0 : Math.min(navRows.length - 1, index + 1)
        else if (event.key === 'ArrowUp') next = index < 0 ? 0 : Math.max(0, index - 1)
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = navRows.length - 1
        else if (event.key === 'PageDown' || event.key === 'PageUp') { const box = bodyEl.current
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
        if (el !== null && el !== undefined) { el.focus()
          if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
        }
      }
      const searching = search.trim() !== ''
      const filtering = filter !== undefined && filter !== null && filter !== 'all'
      const keepAlive = searching || filtering || hiddenIds.size > 0
        || archivedIds.size > 0 || trashIds.length > 0
        || allRows.length === 0
      const booting = !tokenReady && !keepAlive && expanded && mode !== 'rail' && allRows.length === 0
      let others = 0
      for (let i = 0; i < allRows.length; i += 1) { if (!allRows[i].isCurrent) others += 1
      }
      const cardW = cardWOf(mode, vw, dragW, dock.side, sidebarEdge, READING_RESERVE)
      const focusIndex = navRows.findIndex((row) => row.id === focusId)
      const railCounts = chipCounts
      const needCount = railCounts.wait + railCounts.fail
      const pvPhaseOf = (r) => (r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase)
      const previewSide = dock.side === 'right' ? 'right' : 'left'
      const previewDoneCount = (() => { let n = 0
        for (let i = 0; i < rows.length; i += 1) if (pvPhaseOf(rows[i]) === 'done') n += 1
        return n
      })()
      const previewTitleText = needCount > 0
        ? t('previewTitle') + ' ' + needCount
        : (railCounts.run > 0
          ? t('previewRunning')
          : (previewDoneCount > 0 ? t('previewDone') + ' ' + previewDoneCount : t('previewTitle')))
      const previewRows = []
      for (let i = 0; i < rows.length && previewRows.length < 3; i += 1) { if (pvPhaseOf(rows[i]) === 'wait' || pvPhaseOf(rows[i]) === 'fail') previewRows.push(rows[i])
      }
      ;['wait', 'fail'].forEach(function (wantPhase) { const hasOne = previewRows.some(function (r) { return pvPhaseOf(r) === wantPhase })
        if (hasOne) return
        let missing = null
        for (let i = 0; i < rows.length; i += 1) { if (pvPhaseOf(rows[i]) === wantPhase && previewRows.indexOf(rows[i]) < 0) { missing = rows[i]; break }
        }
        if (missing === null) return
        for (let i = previewRows.length - 1; i >= 0; i -= 1) { if (pvPhaseOf(previewRows[i]) !== wantPhase) { previewRows[i] = missing; return }
        }
      })
      for (let i = 0; i < rows.length && previewRows.length < 3; i += 1) { if (pvPhaseOf(rows[i]) === 'run' && previewRows.indexOf(rows[i]) < 0) previewRows.push(rows[i])
      }
      for (let i = 0; i < rows.length && previewRows.length < 3; i += 1) { if (previewRows.indexOf(rows[i]) < 0) previewRows.push(rows[i])
      }
      const needListed = (function () { let n = 0
        for (let i = 0; i < previewRows.length; i += 1) { const p = pvPhaseOf(previewRows[i])
          if (p === 'wait' || p === 'fail') n += 1
        }
        return n
      })()
      const needVisible = (function () { let n = 0
        for (let i = 0; i < rows.length; i += 1) { const p = pvPhaseOf(rows[i])
          if (p === 'wait' || p === 'fail') n += 1
        }
        return n
      })()
      const needHidden = needVisible - needListed
      const restCount = allRows.length - previewRows.length - needHidden
      const firstWaiting = (function () { for (let i = 0; i < rows.length; i += 1) if (pvPhaseOf(rows[i]) === 'wait' || pvPhaseOf(rows[i]) === 'fail') return rows[i].id
        return null
      })()
      const autoEmpty = allRows.length === 0 && !searching && !filtering && mode !== 'rail'
      const cardVisible = (expanded || autoEmpty) && mode !== 'rail'
      // ── 图标风格自动轮换（R301）────────────────────────────────────────────
      // 节奏：每 60 秒换下一套，不补跳不累计；整板统一换（iconStyle 只升一次 React state，全行同一套）。
      // 开关：iconRotate（默认关）单独存 dsh-pitwall:icon-rotate；当前风格沿用 ICON_STYLE_KEY。
      // 淡入淡出：稳定父节点 .dot 上 WAAPI 只动 opacity（140ms 出 → 换风格 → 180ms 进，共约 320ms），
      // fx=off（含 reduced-motion）由 JS 判断不播；只在视口内行（复用 data-iloop="1" 的 IntersectionObserver 门控）播；
      // 拖动那一拍跳过且不补跳；WAAPI 不触发 animationend/transitionend，不会惊动 resnap。
      const iconRotateNextKey = nextIconStyle(iconStyle)
      const iconRotateTipText = t('iconRotateNow') + '：' + iconStyleLabel(t, iconStyle) + ' → ' + t('iconRotateNext') + '：' + iconStyleLabel(t, iconRotateNextKey)
      const iconRotateTitle = t('menuIconRotate') + ' · ' + (iconRotate ? t('iconRotateOn') : t('iconRotateOff')) + '（60 秒）\n' + iconRotateTipText + '\n' + (iconRotate ? '点击关闭' : '点击开启')
      const pickIconStyle = React.useCallback((style) => {
        iconStyleRef.current = style
        setIconStyle(style)
        writeIconStyle(style)
        // 手动选某一套 → 自动把轮换关掉（写 '0'，胶囊变灰/关闭态）；想恢复再点一下胶囊/菜单开关。
        iconRotateRef.current = false
        setIconRotate(false)
        writeIconRotate(false)
      }, [])
      const toggleIconRotate = React.useCallback(() => {
        const next = !iconRotateRef.current
        iconRotateRef.current = next
        setIconRotate(next)
        writeIconRotate(next)
      }, [])
      const runIconRotate = React.useCallback(() => {
        const cur = iconStyleRef.current
        const next = nextIconStyle(cur)
        if (next === cur) return
        const card = cardRef.current
        // fx 用 JS 判断（readFx 还含 prefers-reduced-motion）；off 直接换，不播任何动画。
        const motionOff = fxRef.current === 'off' || readFx() === 'off'
        const dots = []
        if (!motionOff && card !== null && card !== undefined) {
          const list = card.querySelectorAll('.' + PREFIX + '-dot')
          for (let i = 0; i < list.length; i += 1) { const dot = list[i]
            const row = dot.closest ? dot.closest('.' + PREFIX + '-row') : null
            if (row === null || row.getAttribute('data-iloop') !== '1') continue // 只对视口内行播
            dots.push(dot)
          }
        }
        const commit = () => { iconStyleRef.current = next
          setIconStyle(next)
          writeIconStyle(next)
        }
        if (dots.length === 0) { commit(); return }
        const seq = iconFadeSeqRef.current + 1
        iconFadeSeqRef.current = seq
        const outs = []
        for (let i = 0; i < dots.length; i += 1) {
          try { outs.push(dots[i].animate([{ opacity: 1 }, { opacity: 0 }], { duration: ICON_ROTATE_FADE_OUT_MS, easing: 'linear', fill: 'forwards' }))
          } catch (_) {}
        }
        if (outs.length === 0) { commit(); return }
        iconFadeAnimsRef.current = iconFadeAnimsRef.current.concat(outs)
        const dropAnims = (anims) => { iconFadeAnimsRef.current = iconFadeAnimsRef.current.filter((a) => anims.indexOf(a) < 0) }
        Promise.all(outs.map((a) => a.finished.catch(() => null))).then(() => {
          if (seq !== iconFadeSeqRef.current) return
          // 拖动掐在淡出途中：放弃这一拍（不换、不补跳），把透明度还原。
          if (dragRef.current !== null || resizingRef.current === true) { for (const a of outs) { try { a.cancel() } catch (_) {} }
            dropAnims(outs)
            return
          }
          commit()
          const after = () => {
            if (seq !== iconFadeSeqRef.current) return
            const ins = []
            for (let i = 0; i < dots.length; i += 1) { const dot = dots[i]
              if (!dot || !dot.isConnected) continue
              try { ins.push(dot.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ICON_ROTATE_FADE_IN_MS, easing: 'linear', fill: 'forwards' })) } catch (_) {}
            }
            for (const a of outs) { try { a.cancel() } catch (_) {} }
            dropAnims(outs)
            if (ins.length === 0) return
            iconFadeAnimsRef.current = iconFadeAnimsRef.current.concat(ins)
            Promise.all(ins.map((a) => a.finished.catch(() => null))).then(() => { for (const a of ins) { try { a.cancel() } catch (_) {} }
              dropAnims(ins)
            })
          }
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(after)
          else window.setTimeout(after, 0)
        })
      }, [])
      // 切换那一拍：胶囊描边亮约 1.2 秒（任何风格切换，含手动/轮换）。
      const prevIconStyleRef = React.useRef(iconStyle)
      React.useEffect(() => {
        if (prevIconStyleRef.current === iconStyle) return undefined
        prevIconStyleRef.current = iconStyle
        setIconPulse(true)
        if (iconPulseTimerRef.current !== 0) { try { window.clearTimeout(iconPulseTimerRef.current) } catch (_) {} }
        iconPulseTimerRef.current = window.setTimeout(() => { iconPulseTimerRef.current = 0
          setIconPulse(false)
        }, ICON_ROTATE_PULSE_MS)
        return undefined
      }, [iconStyle])
      // 定时器：仅「开关开 + 页面非 hidden + 非 standby + 卡片可见」时启用；条件不满足/卸载即清掉；
      // 恢复可见/重新满足时重新起一个完整 60 秒周期（不按错过的拍数补跳）。
      iconRotateActiveRef.current = iconRotate === true && standby !== true && cardVisible === true
      React.useEffect(() => {
        if (!iconRotateActiveRef.current) return undefined
        let timer = 0
        const stop = () => { if (timer !== 0) { const id = timer
            timer = 0
            try { window.clearInterval(id) } catch (_) {}
            if (iconRotateTimerRef.current === id) iconRotateTimerRef.current = 0
          } }
        const start = () => {
          stop()
          if (typeof document !== 'undefined' && document.hidden) return
          timer = window.setInterval(() => {
            if (!iconRotateActiveRef.current) return
            if (typeof document !== 'undefined' && document.hidden) return
            if (dragRef.current !== null || resizingRef.current === true) return // 拖动那一拍跳过且不补跳
            runIconRotate()
          }, ICON_ROTATE_MS)
          iconRotateTimerRef.current = timer
        }
        start()
        const onVis = () => { if (typeof document !== 'undefined' && document.hidden) stop()
          else start()
        }
        try { if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onVis) } catch (_) {}
        return () => { stop()
          try { if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onVis) } catch (_) {}
        }
      }, [iconRotate, standby, cardVisible, runIconRotate])
      // 卸载清理：定时器 + 脉冲计时 + 进行中的 WAAPI 动画（别把 fill:forwards 的 opacity 留在半截）。
      React.useEffect(() => () => {
        iconFadeSeqRef.current += 1
        if (iconRotateTimerRef.current !== 0) { try { window.clearInterval(iconRotateTimerRef.current) } catch (_) {}
          iconRotateTimerRef.current = 0
        }
        if (iconPulseTimerRef.current !== 0) { try { window.clearTimeout(iconPulseTimerRef.current) } catch (_) {}
          iconPulseTimerRef.current = 0
        }
        for (const a of iconFadeAnimsRef.current) { try { a.cancel() } catch (_) {} }
        iconFadeAnimsRef.current = []
      }, [])
      const iconRotateTight = barFitLevel >= 2
      const iconRotateButton = h('button', {
        key: 'icon-rotate', type: 'button', className: PREFIX + '-rotate',
        'data-icon-rotate': iconRotate ? '1' : '0',
        'data-tight': iconRotateTight ? '1' : undefined,
        'data-pulse': iconPulse ? '1' : undefined,
        'aria-pressed': iconRotate ? 'true' : 'false',
        'aria-label': t('menuIconRotate') + ' · ' + (iconRotate ? t('iconRotateOn') : t('iconRotateOff')) + ' · ' + iconRotateTipText,
        title: iconRotateTitle,
        onClick: (event) => { if (event !== null && event !== undefined && typeof event.stopPropagation === 'function') event.stopPropagation()
          toggleIconRotate()
        },
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '1px', flex: '0 0 auto', boxSizing: 'border-box', height: '18px', minWidth: iconRotateTight ? '18px' : '42px', width: iconRotateTight ? '18px' : undefined, padding: iconRotateTight ? '0' : '0 3px', margin: '0',
          border: '1px solid ' + (iconRotate || iconPulse ? 'var(--dsw-alias-brand-primary,#1476ff)' : 'var(--dsw-alias-border-l2,rgba(0,0,0,.16))'),
          borderRadius: '999px', background: iconRotate ? 'var(--pw-tint-soft)' : 'transparent',
          color: iconRotate || iconPulse ? 'var(--dsw-alias-brand-primary,#1476ff)' : 'var(--dsw-alias-label-secondary,#8a8f98)',
          boxShadow: iconPulse ? '0 0 0 2px var(--pw-tint-line)' : 'none',
          font: 'inherit', fontSize: '9px', fontWeight: 600, lineHeight: '1', whiteSpace: 'nowrap', cursor: 'pointer',
          opacity: iconRotate ? '.95' : '.78', touchAction: 'none' },
      }, h('span', { 'aria-hidden': 'true', style: { fontSize: iconRotateTight ? '12px' : '10px', lineHeight: '1', display: 'inline-block' } }, '⟳'), iconRotateTight ? null : h('span', null, t('iconRotateAuto')))
      const railNode = h('div', Object.assign({ className: PREFIX + '-node', 'data-boot': Date.now() - BOOT_AT < 2500 ? '1' : undefined, 'data-skin': skin === 'none' ? undefined : skin, 'data-hour': hourKind() || undefined, ref: railRef, 'data-active': cardVisible ? '0' : '1', 'data-dragging': resizing ? '1' : undefined, 'data-fx': fx, 'data-alert': alertInfo.kind === '' ? undefined : alertInfo.kind, 'aria-hidden': cardVisible ? 'true' : undefined, inert: cardVisible ? '' : undefined, role: 'group', 'aria-label': t('expand') + ' · ' + String(railCounts.run) + ' ' + t('running') + ' · ' + String(railCounts.wait) + ' ' + t('waiting')
            + (railCounts.fail > 0 ? ' · ' + String(railCounts.fail) + ' ' + t('fail') : '')
            + (tokenSum > 0 ? ' · ' + formatTokens(tokenSum) + ' ' + t('tokens') : ''), title: undefined, onPointerDown: startDrag, onContextMenu: onHeadMenu, onClick: () => { if (suppressClick.current) { suppressClick.current = false
              return
            }
            if (dragRef.current === null) toggle()
          }, onDoubleClick: () => { if (firstWaiting !== null) openRow(firstWaiting)
            else toggle()
          }, }, nodeHandlers), h('div', { className: PREFIX + '-shell' }, h('div', { className: PREFIX + '-rail', 'data-busy': railCounts.run > 0 ? '1' : undefined, role: 'group', 'aria-label': t('title'), onMouseEnter: () => { if (mode === 'rail') setTick((n) => n + 1) }, onFocusCapture: () => { if (mode === 'rail') setTick((n) => n + 1) }, }, h('div', { className: PREFIX + '-railstat', 'data-idle': needCount === 0 ? '1' : undefined, 'data-tone': railCounts.fail > 0 ? 'fail' : railCounts.wait > 0 ? 'wait' : undefined, 'data-wait-lv': needCount >= 3 ? '2' : needCount > 0 ? '1' : undefined, 'data-ping': failPing ? '1' : undefined, role: 'group', 'aria-label': t('title'), title: t('railExpandTip') || t('railFilterTip'), }, h('button', { type: 'button', className: PREFIX + '-railstat-main', 'aria-expanded': expanded ? 'true' : 'false', 'aria-label': t('expand') + ' · ' + t('railExpandTip'), onClick: (event) => { event.stopPropagation()
                  if (suppressClick.current) { suppressClick.current = false; return }
                  toggle()
                  window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-h')
                    if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                  }, 80)
                }, onKeyDown: (event) => { if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  event.stopPropagation()
                  toggle()
                  window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-h')
                    if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                  }, 80)
                }, }, h('b', null, String(needCount)), h('i', { className: PREFIX + '-railmode', 'aria-hidden': 'true' }, h('s', { className: PREFIX + '-railmode-dot', 'data-mode': filter === undefined || filter === null ? 'all' : filter, }), doneToday > 0 ? filterMark(filter, t) + ' ✓' + String(doneToday) : filterMark(filter, t)), needCount === 0
                ? null
                : h('u', null, railCounts.fail > 0 ? h('i', { style: { background: DOT.fail } }) : null, railCounts.wait > 0 ? h('i', { style: { background: DOT.wait } }) : null, ), ), h('div', { className: PREFIX + '-raildots' }, (function () { const day = new Date()
                    day.setHours(0, 0, 0, 0)
                    const dayStart = day.getTime()
                    const picked = []
                    const has = function (r) { return picked.indexOf(r) >= 0 }
                    const rdPhase = function (r) { return r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase }
                    rows.forEach(function (r) { if (rdPhase(r) === 'wait' || rdPhase(r) === 'fail') picked.push(r) })
                    rows.forEach(function (r) { if (rdPhase(r) === 'done' && r.unread === true && !has(r)) picked.push(r) })
                    rows.forEach(function (r) { const at = typeof r.at === "number" ? r.at : 0
                      if (at >= dayStart && !has(r) && rdPhase(r) !== "run") picked.push(r)
                    })
                    const over = picked.length > RAIL_MAX_DOTS
                    const shown = over ? picked.slice(0, RAIL_MAX_DOTS - 1) : picked
                    const hidden = picked.length - shown.length
                    const curAt = shown.findIndex(function (x) { return x.id === currentId })
                    const tabAt = curAt >= 0 ? curAt : 0
                    const moveDot = function (e, i) { const k = e.key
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
                    const dots = shown.map(function (r, i) { const isUnread = rdPhase(r) === 'done' && r.unread === true
                      const at = typeof r.at === "number" ? r.at : 0
                      const isToday = at >= dayStart
                      const kind = rdPhase(r) === 'wait' || rdPhase(r) === 'fail' ? rdPhase(r) : (isUnread ? 'unread' : (isToday ? 'today' : 'other'))
                      const prov = providerOf(r.state)
                      return h('button', { key: 'rd-' + r.id, type: 'button', className: PREFIX + '-raildot', 'data-dot': kind, 'data-current': r.id === currentId ? '1' : undefined, 'aria-current': r.id === currentId ? 'true' : undefined, title: (prov !== null && prov !== undefined ? prov.name + ' · ' : '') + r.title + (isUnread ? ' · ' + t('previewDone') : ''), 'aria-label': (kind === 'wait' ? t('filterWait') : kind === 'fail' ? t('fail') : kind === 'unread' ? t('previewDone') : '') + ((kind === 'wait' || kind === 'fail' || kind === 'unread') ? ' · ' : '') + (prov !== null && prov !== undefined ? prov.name + ' · ' : '') + r.title + '（' + (i + 1) + '/' + shown.length + '）', tabIndex: i === tabAt ? 0 : -1, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') e.stopPropagation()
                          moveDot(e, i)
                        }, onClick: function (event) { event.stopPropagation()
                          openRow(r.id)
                        }, }, prov !== null && prov !== undefined
                          ? h(ProviderIcon, { provider: prov, rail: true })
                          : h('i', { className: PREFIX + '-railgen', 'aria-hidden': 'true' }), h('i', { className: PREFIX + '-railbadge', 'aria-hidden': 'true' }), )
                    })
                    if (!over) return dots
                    const moreLabel = hidden > 99 ? '+99' : '+' + hidden
                    dots.push(h('button', { key: 'rd-more', type: 'button', className: PREFIX + '-raildot ' + PREFIX + '-railmore', 'data-dot': 'more', 'data-long': moreLabel.length > 2 ? '1' : undefined, tabIndex: -1, title: t('railMoreTip') + '（' + hidden + '）', 'aria-label': t('railMoreAria') + '（' + hidden + '）', onClick: function (event) { event.stopPropagation()
                        toggle()
                      }, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') e.stopPropagation()
                        moveDot(e, shown.length)
                      }, }, moreLabel))
                    return dots
                  })()), ), skin === 'cyber' && fx === 'full' && railCounts.run > 0
              ? h('span', { className: 'bio-railscan', 'aria-hidden': 'true', key: 'sk-rscan' }, h('i'))
              : (skin === 'biotech' && fx === 'full' && railCounts.run > 0
                ? h('span', { className: PREFIX + '-radar', 'aria-hidden': 'true', key: 'sk-radar' }, h('i', { className: 'sweep' }), h('i', { className: 'blip b1' }), h('i', { className: 'blip b2' }), h('i', { className: 'blip b3' }))
                : null), railCounts.run > 0
              ? h('span', { className: PREFIX + '-railnum' }, h('span', { className: PREFIX + '-dna', 'aria-hidden': 'true' }, h('i'), h('i')), String(railCounts.run))
              : null, h('button', { type: 'button', className: PREFIX + '-railexpand', 'aria-label': t('expand') + ' · ' + t('railExpandTip'), title: t('railExpandTip'), onClick: (event) => { event.preventDefault()
                event.stopPropagation()
                if (railExpandHit.current) { railExpandHit.current = false; return }
                toggle()
                window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-h')
                  if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                }, 80)
              }, }, h('span', { className: PREFIX + '-chev', 'aria-hidden': 'true' }), h('span', { className: PREFIX + '-railexpandtxt', 'aria-hidden': 'true' }, t('expand'))), h('div', { className: PREFIX + '-preview', 'data-side': previewSide, role: 'group', 'aria-label': t('previewTitle') }, h('div', { className: PREFIX + '-pv-card' }, h('h4', null, previewTitleText), previewRows.length === 0
                  ? h('div', { className: PREFIX + '-pv-empty' }, t('previewEmpty'))
                  : previewRows.map((row) => h('button', { key: row.id, type: 'button', tabIndex: -1, onClick: (event) => { event.stopPropagation()
                        openRow(row.id)
                      }, }, h('span', { className: PREFIX + '-pv-dot', style: { background: DOT[row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase] } }), h('span', { className: PREFIX + '-pv-txt' }, row.title), h('span', { className: PREFIX + '-pv-age' }, (row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase) === 'run' ? t('running')
                        : ((row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase) === 'wait' || (row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase) === 'fail')
                          ? (waitAgeLabel(row.waitMs) || row.time)
                          : row.time), )), needHidden > 0
                  ? h('div', { className: PREFIX + '-pv-more ' + PREFIX + '-pv-needmore' }, t('previewMore') + ' ' + String(needHidden) + ' ' + t('previewNeedHidden'))
                  : null, restCount > 0
                  ? h('div', { className: PREFIX + '-pv-more' }, t('previewMore') + ' ' + String(restCount))
                  : null, doneToday > 0
                  ? h('div', { className: PREFIX + '-pv-more ' + PREFIX + '-pv-today' }, t('todayDone') + ' ' + String(doneToday))
                  : null, tokenSum > 0
                  ? h('div', { className: PREFIX + '-pv-more ' + PREFIX + '-pv-tok', title: formatExact(tokenSum) + ' tokens' }, formatTokens(tokenSum) + ' ' + t('tokens'))
                  : null, ), ), ), ), )
      // R241：窄版范围切换改「全/本」轻量微标，与状态带融为一体；保留「1 枚可见 + 2 枚隐藏兼容钮」结构
      const compactScopeColor = showAll ? 'var(--dsw-alias-brand-primary,#1476ff)' : 'var(--dsw-alias-label-secondary,#8a8f98)'
      // R255：范围钮 marginLeft 改 auto —— 指标在左、范围+状态贴右；指标短时中间留白，不再全部挤在左端。
      const compactScopeNode = h('div', { key: 'scope', className: PREFIX + '-seg', role: 'group', 'aria-label': t('scopeGroup'), style: { display: 'flex', flex: '0 0 auto', marginLeft: 'auto', marginRight: '0', padding: '0', gap: '0', border: '0', background: 'transparent', alignItems: 'center' }, },
        h('button', { type: 'button', style: { display: 'none' }, 'data-on': showAll ? undefined : '1', 'aria-pressed': showAll ? 'false' : 'true', 'aria-hidden': 'true', tabIndex: -1, onClick: () => scopeTo('workspace') }, t('scopeWorkspace')),
        h('button', { type: 'button', style: { display: 'none' }, 'data-on': showAll ? '1' : undefined, 'aria-pressed': showAll ? 'true' : 'false', 'aria-hidden': 'true', tabIndex: -1, onClick: () => scopeTo('all') }, t('scopeAll')),
        h('button', { type: 'button', 'data-scope-toggle': '1', 'data-on': showAll ? '1' : undefined, 'aria-pressed': showAll ? 'true' : 'false', style: { position: 'relative', boxSizing: 'border-box', minWidth: '16px', width: '20px', maxWidth: '22px', minHeight: '0', height: '14px', padding: '0', border: '0', borderStyle: 'none', borderWidth: '0', borderRadius: '0', background: 'transparent', backgroundColor: 'transparent', backgroundImage: 'none', boxShadow: 'none', fontSize: '9px', lineHeight: '14px', textAlign: 'center', color: compactScopeColor, opacity: '.78', fontWeight: 600, cursor: 'pointer', transition: 'opacity var(--pw-dur-1) linear,color var(--pw-dur-1) linear' }, title: showAll ? '当前：' + t('scopeAll') + ' · 点击切' + t('scopeWorkspace') : '当前：' + t('scopeWorkspace') + ' · 点击切' + t('scopeAll'), 'aria-label': showAll ? '当前：' + t('scopeAll') + ' · 点击切' + t('scopeWorkspace') : '当前：' + t('scopeWorkspace') + ' · 点击切' + t('scopeAll'), onMouseEnter: (e) => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.color = 'var(--dsw-alias-brand-primary,#1476ff)' }, onMouseLeave: (e) => { e.currentTarget.style.opacity = '.78'; e.currentTarget.style.color = compactScopeColor }, onClick: () => scopeTo(showAll ? 'workspace' : 'all') }, showAll ? '全' : '本', h('i', { 'aria-hidden': 'true', 'data-hit': 'scope', style: { position: 'absolute', left: '0', right: '0', top: '-3px', bottom: '-3px' } })))
      const standbyButton = h('button', { type: 'button', className: PREFIX + '-standby', 'data-standby': '1', title: t('compactQuiet'), 'aria-label': t('standbyAria'), onContextMenu: onHeadMenu, onClick: (event) => { if (suppressClick.current) { suppressClick.current = false
          return
        }
        setStandbyDismissed(true)
      }, }, h('i', { className: PREFIX + '-standby-dot', 'aria-hidden': 'true' }), h('span', { className: PREFIX + '-standby-txt' }, t('standbyLabel')))
      // R301（drag-smooth A/B）：窄版不许把整卡/行做成拖动面，只在卡片顶部「已有 6px 内边距」上覆盖一条 6px 高拖动条——
      // 绝对定位不占布局 → 卡片高度/行高/标签位置一字不动，也不压到第一行（6px 正好是 .body 的顶部 padding）。
      // 待机胶囊外层 shell 整颗可拖（force），未移动的点击仍走 button 的 onClick 展开；点按排重沿用 suppressClick。
      const cardNode = h('div', Object.assign({ className: PREFIX + '-node', 'data-boot': Date.now() - BOOT_AT < 2500 ? '1' : undefined, 'data-skin': skin === 'none' ? undefined : skin, 'data-hour': hourKind() || undefined, ref: cardRef, 'data-dragging': resizing ? '1' : undefined, 'data-active': cardVisible ? '1' : '0', 'data-build': BUILD, 'data-fx': fx, 'data-alert': alertInfo.kind === '' ? undefined : alertInfo.kind, 'data-standby': standby ? '1' : undefined, 'aria-hidden': cardVisible ? undefined : 'true', inert: cardVisible ? undefined : '', }, nodeHandlers), h('div', { className: PREFIX + '-shell', onPointerDown: standby ? (event) => startDrag(event, 'standby') : undefined }, standby ? standbyButton : h('div', { className: PREFIX + '-card', 'data-density': density, 'data-mode': mode, 'data-tight': cardW < 420 ? '1' : undefined, 'data-narrow': cardW < 260 ? '1' : undefined, 'data-panel-flash': panelFlash ? '1' : undefined, 'data-dragging': resizing ? '1' : undefined, 'data-dock': dock.side, role: 'complementary', 'aria-label': t('title') }, ...(skin !== 'none' && skin !== 'deepseek' ? [h('span', { className: 'bio-corner', 'data-at': 'tl', 'aria-hidden': 'true', key: 'sk-c1' }), h('span', { className: 'bio-corner', 'data-at': 'tr', 'aria-hidden': 'true', key: 'sk-c2' }), h('span', { className: 'bio-corner', 'data-at': 'bl', 'aria-hidden': 'true', key: 'sk-c3' }), h('span', { className: 'bio-corner', 'data-at': 'br', 'aria-hidden': 'true', key: 'sk-c4' }), h('span', { className: 'bio-holo', 'aria-hidden': 'true', key: 'sk-holo' }, h('i')), h('span', { className: 'bio-gloss', 'aria-hidden': 'true', key: 'sk-gloss' }, h('i')), h('span', { className: 'bio-aurora', 'aria-hidden': 'true', key: 'sk-aurora' }, h('i'), h('i')), h('span', { className: 'bio-panel-flash', 'aria-hidden': 'true', key: 'sk-pflash' }), ] : []), mode !== 'compact' ? h('i', { className: PREFIX + '-resizer', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': t('resizeLabel'), 'aria-valuemin': 240, 'aria-valuemax': DRAG_MAX_W, 'aria-valuenow': Math.round(cardW), tabIndex: 0, title: t('resizeTip'), onPointerDown: startResize, onDoubleClick: onResizerDoubleClick, onKeyDown: onResizerKeyDown, }) : null, mode === 'compact' ? h('div', { key: 'drag-handle', className: PREFIX + '-draghandle', 'data-drag-handle': 'compact', 'aria-hidden': 'true', title: t('drag'), onPointerDown: (event) => startDrag(event, 'capture'), style: { position: 'absolute', top: '0', left: '0', right: '0', height: '6px', zIndex: 5, cursor: 'grab', touchAction: 'none', userSelect: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent' } }, h('i', { 'aria-hidden': 'true', style: { display: 'block', width: '26px', height: '2px', borderRadius: '2px', background: 'var(--dsw-alias-label-secondary,#8a8f98)', opacity: '.38' } })) : null, mode === 'full'
              ? h('i', { className: PREFIX + '-hresizer', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': t('hresizeLabel'), 'aria-valuemin': DRAG_MIN_H, 'aria-valuemax': Math.max(DRAG_MIN_H, Math.round(vh - 20)), 'aria-valuenow': Math.round(dragH > 0 ? dragH : (sizes.card || 0)), tabIndex: 0, title: t('hresizeTip'), onPointerDown: startHeightResize, onDoubleClick: onHeightResizerDoubleClick, onKeyDown: onHeightResizerKeyDown, })
              : null, renaming !== null && renaming !== undefined
              ? h('div', { className: PREFIX + '-rename', key: 'rename' }, h('input', { type: 'text', autoFocus: true, value: renaming.value, maxLength: 120, 'aria-label': t('menuRename'), onChange: (e) => setRenaming({ id: renaming.id, title: renaming.title, value: e.target.value }), onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); commitRename(true) }
                    else if (e.key === 'Escape') { e.preventDefault()
              e.stopPropagation()
              const backTo = renaming.id
              setRenaming(null)
              window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-body .' + PREFIX + '-row[data-rowid="' + backTo + '"]')
                if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
              }, 40)
            }
                  }, onBlur: () => commitRename(false), }))
              : null, mode !== 'compact' ? h('div', Object.assign({ className: PREFIX + '-head', title: t('drag') }, { role: 'toolbar', 'aria-label': t('title'), onPointerDown: startDrag, onDoubleClick: resetDock, onContextMenu: onHeadMenu, }), h('span', { className: PREFIX + '-grip', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')), h('span', { className: PREFIX + '-h', title: t('title'), role: 'button', tabIndex: 0, 'aria-haspopup': 'menu', 'aria-expanded': menu !== null && menu.kind === 'head' ? 'true' : 'false', 'aria-label': t('title') + ' — ' + t('menuLabel'), onContextMenu: (event) => { event.stopPropagation(); onHeadMenu(event) }, onClick: (event) => { if (suppressClick.current) { suppressClick.current = false; return }
                  const r = event.currentTarget.getBoundingClientRect()
                  openHeadMenuAt(event.currentTarget, r.left + 8, r.bottom + 4)
                }, onKeyDown: onHeadKeyDown, }, skin !== 'none' ? h(WhaleMark) : null, h('span', { className: PREFIX + '-htxt' }, t('title'))), skin !== 'none' ? h(EcgLine, { key: 'ecg-' + beat, active: beat > 0 && fx === 'full' }) : null, h(React.Fragment, null, h('div', { className: PREFIX + '-seg', role: 'group', 'aria-label': t('scopeGroup') }, h('button', { type: 'button', title: t('scopeWorkspaceTip'), 'data-on': showAll ? undefined : '1', 'aria-pressed': showAll ? 'false' : 'true', onClick: () => scopeTo('workspace') }, t('scopeWorkspace')), h('button', { type: 'button', title: t('scopeAllTip'), 'data-on': showAll ? '1' : undefined, 'aria-pressed': showAll ? 'true' : 'false', onClick: () => scopeTo('all') }, t('scopeAll')), ), h('button', { type: 'button', className: PREFIX + '-pv', 'data-on': periodView ? '1' : undefined, 'aria-pressed': periodView ? 'true' : 'false', disabled: mode !== 'full', title: mode !== 'full' ? t('periodViewNeedsFull') : (periodView ? t('periodViewOffHint') : t('periodViewOnHint')), 'aria-label': t('periodViewOn'), onClick: () => { const next = !periodView
                  setPeriodView(next)
                  writePeriodView(next)
                  setMoreStep(0)
                }, }, h(IconPeriod)), h('button', { type: 'button', className: PREFIX + '-rf', title: t('refresh'), 'aria-label': t('refresh'), onClick: () => { if (typeof loadRef.current === 'function') { showFlash(t('refreshing'))
                    const ret = loadRef.current()
                    if (ret !== null && ret !== undefined && typeof ret.then === 'function') { ret.then((ok) => { if (ok === true) showFlash(t('refreshed'))
                        else if (ok === false) showFlash(t('refreshFailed'))
                      }).catch(() => { showFlash(t('refreshFailed')) })
                    }
                  }
                }, }, h(IconRefresh)), h('button', { type: 'button', className: PREFIX + '-dock', title: (dock.side === 'right' ? t('menuDockToLeft') : t('menuDockToRight')) + '（' + t('menuDockToggle') + '）', 'aria-label': dock.side === 'right' ? t('menuDockToLeft') : t('menuDockToRight'), 'data-side': dock.side, onClick: () => { const next = { side: dock.side === 'right' ? 'left' : 'right', center: dock.center, top: dock.top }
                  setDock(next)
                  writeDock(next)
                }, }, h(IconDock, { side: dock.side })), h('button', { type: 'button', className: PREFIX + '-w', title: mode === 'full' ? t('menuWidthCompact') : t('menuWidthFull'), 'aria-label': mode === 'full' ? t('menuWidthCompact') : t('menuWidthFull'), onClick: () => { const next = mode === 'full' ? 'compact' : 'full'
                  setWidthPref(next)
                  writeWidthPref(next)
                  setDragW(0)
                  writeDragW(0)
                }, }, h(IconWidth, { full: mode === 'full' })), __pitwallHarness ? h('button', { type: 'button', className: PREFIX + '-x', title: t('collapse'), 'aria-label': t('collapse'), onClick: () => { toggle()
                  window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-railstat-main')
                    if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
                  }, 30)
                }, }, h(IconClose)) : null)) : null, mode !== 'compact' && expanded && !hinted ? h('div', { className: PREFIX + '-hint' }, t('hint')) : null, h('div', { className: PREFIX + '-search' }, h('input', { type: 'text', ref: searchRef, value: search, placeholder: t('searchPlaceholder'), 'aria-label': t('searchPlaceholder'), spellCheck: false, onChange: (event) => { const value = event.target.value
                  setSearch(value)
                  writeSearch(value)
                }, onKeyDown: (event) => { if (event.key === 'Escape') { event.preventDefault()
                    event.stopPropagation()
                    if (search !== '') { setSearch(''); writeSearch('') }
                  }
                }, }), search !== ''
                ? h('button', { type: 'button', className: PREFIX + '-searchclear', 'aria-label': t('clearSearch'), title: t('clearSearch'), onClick: () => { setSearch('')
                    writeSearch('')
                    if (searchRef.current !== null && searchRef.current !== undefined && typeof searchRef.current.focus === 'function') { try { searchRef.current.focus() } catch (_) {}
                    }
                  }, }, '×')
                : null, ), h('div', { className: PREFIX + '-filters', role: 'group', 'aria-label': t('filterGroup') }, filter === 'today' || filter === 'week' || filter === 'month'
                ? h('button', { type: 'button', 'data-on': '1', 'aria-pressed': 'true', title: filter === 'week' ? t('weekDoneTip') : filter === 'month' ? t('monthDoneTip') : t('todayDoneTip'), onClick: () => { setFilter('all')
                    writeFilter('all')
                  }, }, (filter === 'week' ? t('filterWeek') : filter === 'month' ? t('filterMonth') : t('filterToday')) + ' ×')
                : null, h('button', { type: 'button', 'data-on': filter === 'all' ? '1' : undefined, 'aria-pressed': filter === 'all' ? 'true' : 'false', onClick: () => { setFilter('all')
                  writeFilter('all')
                }, }, t('filterAll')), h('button', { type: 'button', 'data-on': filter === 'wait' ? '1' : undefined, 'aria-pressed': filter === 'wait' ? 'true' : 'false', onClick: () => { setFilter('wait')
                  writeFilter('wait')
                }, }, t('filterWait') + (chipCounts.wait > 0 ? ' ' + chipCounts.wait : '')), h('button', { type: 'button', 'data-on': filter === 'run' ? '1' : undefined, 'aria-pressed': filter === 'run' ? 'true' : 'false', onClick: () => { setFilter('run')
                  writeFilter('run')
                }, }, t('filterRun') + (chipCounts.run > 0 ? ' ' + chipCounts.run : '')), h('button', { type: 'button', 'data-on': filter === 'fail' ? '1' : undefined, 'aria-pressed': filter === 'fail' ? 'true' : 'false', 'data-fail': chipCounts.fail > 0 ? '1' : undefined, onClick: () => { setFilter('fail')
                  writeFilter('fail')
                }, }, t('filterFail') + (chipCounts.fail > 0 ? ' ' + chipCounts.fail : '')), ), rows.length === 0
              ? (mode === 'compact' ? h('div', { className: PREFIX + '-quiet', 'data-compact-quiet': '1', 'data-syncing': narrowLiveReady ? undefined : '1', role: 'status' }, t(narrowLiveReady ? 'compactQuiet' : 'readingSyncing')) : (!tokenReady && search.trim() === ''
                ? h('div', { className: PREFIX + '-boot', role: 'status', 'aria-live': 'polite', 'aria-label': t('bootLoading') }, h('div', { className: PREFIX + '-boot-stage', 'aria-hidden': 'true' }, h('i', { className: PREFIX + '-boot-halo', key: 'h1' }), h('i', { className: PREFIX + '-boot-halo', key: 'h2' }), h('i', { className: PREFIX + '-boot-halo', key: 'h3' }), h('i', { className: PREFIX + '-boot-ring3', key: 'r3' }), h('i', { className: PREFIX + '-boot-ring2', key: 'r2' }), h('i', { className: PREFIX + '-boot-sat', key: 's1' }), h('i', { className: PREFIX + '-boot-ring1', key: 'r1' }), h('i', { className: PREFIX + '-boot-flare', key: 'f' }), h('i', { className: PREFIX + '-boot-core', key: 'c' }), h('i', { className: PREFIX + '-boot-scan', key: 'sc' }), ), h('div', { className: PREFIX + '-boot-txt' }, t('bootLoading'), h('span', { className: PREFIX + '-boot-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))), h('div', { className: PREFIX + '-boot-bar', 'aria-hidden': 'true' }), )
                : h('div', { className: PREFIX + '-empty' }, h('div', { className: PREFIX + '-emptyart', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('div', { className: PREFIX + '-emptytitle' }, t(search.trim() !== '' ? 'searchEmpty' : filter === 'all' ? 'empty' : 'filterEmpty')), search.trim() !== ''
                    ? h('button', { type: 'button', className: PREFIX + '-emptyact', onClick: () => { setSearch('')
                        writeSearch('')
                        window.setTimeout(() => { if (searchRef.current !== null && searchRef.current !== undefined && typeof searchRef.current.focus === 'function') { try { searchRef.current.focus() } catch (_) {}
                          }
                        }, 30)
                      }, }, t('clearSearch'))
                    : (filter !== 'all'
                      ? h('button', { type: 'button', className: PREFIX + '-emptyact', onClick: () => { setFilter('all')
                          writeFilter('all')
                          window.setTimeout(() => { if (searchRef.current !== null && searchRef.current !== undefined && typeof searchRef.current.focus === 'function') { try { searchRef.current.focus() } catch (_) {}
                            }
                          }, 30)
                        }, }, t('clearFilter'))
                      : null), )))
              : h('div', { className: PREFIX + '-body', role: 'group', 'aria-label': t('title'), ref: bodyEl, onKeyDown: onListKeyDown, }, grouped.map((item, index) => (item.kind === 'group'
                  ? h('div', { key: 'g-' + (item.period !== undefined ? 'p-' + item.period : item.phase) + '-' + index, className: PREFIX + '-group', 'data-phase': item.period === undefined ? item.phase : undefined, 'data-period': item.period, 'data-count': item.count, 'data-fold': item.collapsible ? '1' : undefined, 'data-collapsed': item.collapsible && item.collapsed ? '1' : undefined, role: item.collapsible ? 'button' : 'presentation', tabIndex: item.collapsible ? 0 : undefined, 'aria-expanded': item.collapsible ? (item.collapsed ? 'false' : 'true') : undefined, 'aria-label': item.collapsible
                        ? ((item.phase === 'pinned' ? t('groupPinned')
                          : item.phase === 'periodic' ? t('groupPeriodic')
                            : t('group' + item.phase.charAt(0).toUpperCase() + item.phase.slice(1))) + ' ' + item.count + ' · ' + (item.phase === 'pinned'
                            ? t(item.collapsed ? 'groupPinnedUnfold' : 'groupPinnedFold')
                            : item.phase === 'periodic'
                              ? t(item.collapsed ? 'groupPeriodicUnfold' : 'groupPeriodicFold')
                              : (item.collapsed ? t('showMore') : t('collapse'))))
                        : undefined, onClick: item.collapsible
                        ? (e) => { e.preventDefault()
                          e.stopPropagation()
                          if (item.phase === 'pinned') { const next = !pinGroupCollapsed
                            setPinGroupCollapsed(next)
                            writeFlag(PIN_GROUP_KEY, next)
                          } else if (item.phase === 'periodic') { const next = !periodGroupCollapsed
                            setPeriodGroupCollapsed(next)
                            writeFlag(PERIOD_GROUP_KEY, next)
                          } else { const next = Object.assign({}, groupFold)
                            if (groupFold[item.phase] === true) delete next[item.phase]
                            else next[item.phase] = true
                            setGroupFold(next)
                            writeGroupFold(next)
                          }
                        }
                        : undefined, onKeyDown: item.collapsible
                        ? (e) => { if (e.key !== 'Enter' && e.key !== ' ') return
                          e.preventDefault()
                          e.stopPropagation()
                          if (item.phase === 'pinned') { const next = !pinGroupCollapsed
                            setPinGroupCollapsed(next)
                            writeFlag(PIN_GROUP_KEY, next)
                          } else if (item.phase === 'periodic') { const next = !periodGroupCollapsed
                            setPeriodGroupCollapsed(next)
                            writeFlag(PERIOD_GROUP_KEY, next)
                          } else { const next = Object.assign({}, groupFold)
                            if (groupFold[item.phase] === true) delete next[item.phase]
                            else next[item.phase] = true
                            setGroupFold(next)
                            writeGroupFold(next)
                          }
                        }
                        : undefined, style: { '--row-i': String(index), '--pw-pc': item.period !== undefined ? (PERIOD_COLOR[item.period] || PERIOD_COLOR.none) : undefined, }, }, item.collapsible ? h('span', { className: PREFIX + '-gchev', 'aria-hidden': 'true' }, h(IconCaret)) : null, h('u', { style: { background: item.period !== undefined ? (PERIOD_COLOR[item.period] || PERIOD_COLOR.none) : (item.phase === 'pinned' ? DOT.wait : (item.phase === 'periodic' ? PERIOD_COLOR.month : (DOT[item.phase] || 'transparent'))) } }), h('span', { className: PREFIX + '-glabel' }, item.period !== undefined
                        ? h('span', { className: PREFIX + '-pglabel', 'data-k': item.period }, item.period === 'none' ? t('periodNone') : periodName({ key: item.period, label: '' }, t))
                        : t('group' + item.phase.charAt(0).toUpperCase() + item.phase.slice(1))), h('b', null, String(item.count)), item.collapsed && (groupRunCounts[item.phase] || 0) > 0
                      ? h('span', { className: PREFIX + '-grun', 'data-run-count': String(groupRunCounts[item.phase]) }, String(groupRunCounts[item.phase]) + ' ' + t('running'))
                      : null, )
                  : item.kind === 'sep'
                    ? h('div', { key: 'compact-sep-' + index, className: PREFIX + '-group', 'data-compact-sep': '1', role: 'presentation', style: { padding: '3px 8px 0', marginTop: '2px', borderTop: '1px solid var(--dsw-alias-border-l2,var(--pw-tint-line))', fontSize: '9px', fontWeight: 500, lineHeight: '13px', letterSpacing: '.2px', opacity: '.8', }, }, h('span', { className: PREFIX + '-glabel' }, t('compactRecent')))
                  : item.kind === 'kid'
                    ? h('div', { key: 'kid-' + item.kid.id, className: PREFIX + '-kid', 'data-phase': item.kid.phase, role: 'button', tabIndex: 0, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault()
                          e.stopPropagation()
                          openSession(item.kid.id)
                        }
                      }, 'aria-label': (function () { const k = item.kid
                        const nm = k.title !== '' ? k.title : String(k.id).slice(0, 10)
                        const ph = k.phase === 'run' ? '在跑'
                          : k.phase === 'wait' ? '等我'
                            : k.phase === 'fail' ? '失败'
                              : k.phase === 'done' ? '完成' : '空闲'
                        return nm + ' · ' + ph + (k.last !== '' ? ' · ' + k.last : '')
                      })(), title: item.kid.title + (item.kid.last !== '' ? '\n' + item.kid.last : ''), onClick: () => openSession(item.kid.id), style: { '--row-i': String(index) }, }, h('span', { className: PREFIX + '-kiddot', 'aria-hidden': 'true' }), h('span', { className: PREFIX + '-kidttl' }, (function () { var kt = item.kid.title !== '' ? item.kid.title : String(item.kid.id).slice(0, 10)
                      if (kt.length <= 8) return kt
                      return [h('span', { className: PREFIX + '-kidhead', key: 'kh' }, kt.slice(0, kt.length - 4)), h('span', { className: PREFIX + '-kidtail', key: 'kt' }, '…' + kt.slice(kt.length - 4)), ]
                    })()), item.kid.last !== '' ? h('span', { className: PREFIX + '-kidsub' }, item.kid.last) : null, )
                    : item.kind === 'kidmore'
                      ? h('div', { key: 'kidmore-' + item.parent.id + '-' + index, className: PREFIX + '-kidmore', role: 'button', tabIndex: 0, 'aria-label': '还有 ' + item.rest + ' 个子会话没展开，按回车在父会话里看全部', title: '还有 ' + item.rest + ' 个子会话没展开（点父行进会话看全部）', onClick: () => openSession(item.parent.id), onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault()
                            openSession(item.parent.id)
                          }
                        }, style: { '--row-i': String(index) }, }, '还有 ' + item.rest + ' 个 ▸')
                      : item.kind === 'gmore'
                        ? h('button', { key: 'gmore-' + item.phase + '-' + index, type: 'button', className: PREFIX + '-gmore', 'aria-label': t('showMore') + ' ' + item.rest + ' ' + (item.phase === 'pinned' ? t('groupPinned') : item.phase === 'periodic' ? t('groupPeriodic') : t('group' + item.phase.charAt(0).toUpperCase() + item.phase.slice(1))), onClick: (event) => { event.preventDefault()
                            event.stopPropagation()
                            setShowMore(true)
                            writeFlag(SHOWMORE_KEY, true)
                            setMoreStep((n) => n + 1)
                          }, }, t('showMore') + ' ' + item.rest + ' 条')
                      : item.kind === 'gack'
                        ? h('button', { type: 'button', className: PREFIX + '-gack', key: 'gack-' + index, disabled: !readingReady, 'aria-label': t('ackAllDoneAria'), title: readingReady ? t('ackAllDoneTip') : t('readingSyncing'), onClick: (event) => { event.preventDefault()
                            event.stopPropagation()
                            const ids = []
                            for (let k = 0; k < restRows.length; k += 1) { const rr = restRows[k]
                              if ((rr.groupPhase !== undefined && rr.groupPhase !== null ? rr.groupPhase : rr.phase) === 'done') ids.push(rr.id)
                            }
                            if (ids.length === 0) return
                            markSessions(ids, false).then((ok) => { if (ok === true) armUndo({ kind: 'ack', count: ids.length, restore: () => { markSessions(ids, true) } }) })
                          } }, t('ackAllDone'))
                      : h(mode === 'compact' ? CompactRow : Row, { key: item.row.id, bootIndex: index, row: Object.assign({}, item.row, { hlKey: search }), narrow: mode !== 'rail', compactW: mode === 'compact', compactRow: item.compactRow === true, workspaceSnapshot, workspaceColorMap: workspaceColors, t, iconStyle: iconStyle, iconLoop: iconLoopIds.has(item.row.id), beam: skin !== 'none' && fx !== 'off' && beamIds.has(item.row.id), unread: skin !== 'none' && fx !== 'off' && unreadIds.has(item.row.id), loopFx: loopIds.has(item.row.id), whaleState: whaleStateIds.has(item.row.id), remind: alertKindById.get(item.row.id), remindPulse: alertPulseIds.has(item.row.id), avatar: skin !== 'none' && avatarIds.has(item.row.id), flip: skin !== 'none' && fx === 'full', fx: fx, loading: !tokenReady, onOpen: openRow, onFocus: (id) => setFocusId(id), onMenu: onRowMenu, kidsOpen: openKids[item.row.id] === true, onToggleKids: mode === 'rail' ? null : toggleKids, tabIndex: focusIndex < 0
                      ? (item.row.id === ((grouped.find((x) => x.kind === 'row') || {}).row || {}).id ? 0 : -1)
                      : (item.row.id === focusId ? 0 : -1), registerRow: (id, el) => { if (el === null || el === undefined) { rowEls.current.delete(id); scheduleIconSweep() }
                      else { rowEls.current.set(id, el); watchIconLoopRow(el) }
                    }, }))), ), archiveOpen && archivedIds.size > 0
                ? h('div', { className: PREFIX + '-archivepop', role: 'group', 'aria-label': t('archivePanelTitle'), }, h('div', { className: PREFIX + '-archivepop-head' }, h('span', { className: PREFIX + '-archivepop-heading' }, t('archiveN') + ' ' + String(archivedIds.size)), h('button', { type: 'button', className: PREFIX + '-archivepop-all', onClick: unarchiveAll, }, t('archiveRestoreAll')), ), archivedItems === null
                  ? h('div', { className: PREFIX + '-archivepop-empty' }, t('archiveLoading'))
                  : archivedItems.length === 0
                    ? h('div', { className: PREFIX + '-archivepop-empty' }, t('archiveEmpty'))
                    : archivedItems.map((item, index) => { const label = item.title !== '' ? item.title : t('newSession') + ' · ' + item.id.slice(-8)
                    return h('div', { key: 'ap-' + item.id, className: PREFIX + '-archivepop-row' }, h('span', { className: PREFIX + '-archivepop-title', title: item.title !== '' ? item.title : item.id }, label), h('button', { type: 'button', className: PREFIX + '-archivepop-btn', autoFocus: index === 0, 'aria-label': t('archiveRestore') + ' ' + label, onClick: () => doArchive(item.id, true), }, t('archiveRestore')), )
                  }), )
                : null, trashOpen && trashIds.length > 0
                ? h('div', { className: PREFIX + '-archivepop ' + PREFIX + '-trashpop', role: 'group', 'aria-label': t('trashPanelTitle'), }, h('div', { className: PREFIX + '-archivepop-head' }, h('span', { className: PREFIX + '-archivepop-heading' }, t('trashPanelTitle') + ' ' + String(trashIds.length)), h('button', { type: 'button', className: PREFIX + '-archivepop-all', 'data-danger': trashAllArmed ? '1' : undefined, onClick: () => { if (trashIds.length === 0) return
                      if (trashAllArmed !== true) { setTrashAllArmed(true)
                        return
                      }
                      setTrashAllArmed(false)
                      restoreTrashIds(trashIds)
                    }, }, trashAllArmed ? t('trashRestoreAllConfirm') : t('trashRestore')), ), trashItems.length === 0
                  ? h('div', { className: PREFIX + '-archivepop-empty' }, t('archiveLoading'))
                  : trashItems.map((item, index) => { const label = item.title !== '' ? item.title : t('newSession') + ' · ' + item.id.slice(-8)
                    return h('div', { key: 'tp-' + item.id, className: PREFIX + '-archivepop-row' }, h('span', { className: PREFIX + '-archivepop-title', title: item.title !== '' ? item.title : item.id }, label), h('button', { type: 'button', className: PREFIX + '-archivepop-btn', autoFocus: index === 0, 'aria-label': t('trashRestoreOne') + ' ' + label, onClick: () => restoreTrashIds([item.id]), }, t('trashRestoreOne')), )
                  }), )
                : null, h('div', Object.assign({ className: PREFIX + '-foot' }, compactFoot ? { role: 'toolbar', 'aria-label': t('title'), title: t('drag'), tabIndex: 0, 'data-fit': String(barFitLevel), onPointerDown: startDrag, onDoubleClick: resetDock, onContextMenu: onCompactFootMenu, onKeyDown: onHeadKeyDown, style: { flexWrap: 'nowrap', padding: '2px 6px', gap: '2.5px', fontSize: '9px', lineHeight: '1', height: '24px', boxSizing: 'border-box', overflow: 'hidden', cursor: 'grab', touchAction: 'none', userSelect: 'none' } } : {}), compactFoot ? (runBarNode !== null ? [runBarNode, runPagerNode, iconRotateButton, compactScopeNode] : [iconRotateButton, compactScopeNode]) : null, compactFoot ? null : h(React.Fragment, null, undo === null || undo === undefined
                ? null
                : h('button', { type: 'button', className: PREFIX + '-more ' + PREFIX + '-undo', title: t('undoTip'), onClick: () => { undo.restore()
                    setUndo(null)
                  }, }, (undo.kind === 'pin'
                  ? (undo.replaced ? t('undoPinFull') : t('undoPin'))
                  : undo.kind === 'ack' ? (t('undoAck') + ' ' + String(undo.count || 0) + ' 条') : t('undoHide')) + ' · ' + t('undoAction')), farScrolled
                ? h('button', { type: 'button', className: PREFIX + '-more ' + PREFIX + '-top', title: t('toTopTip'), onClick: () => { const box = bodyEl.current
                    if (box !== null && box !== undefined) box.scrollTo({ top: 0, behavior: 'smooth' })
                  }, }, '↑')
                : null, atGroup !== ''
                ? h('span', { className: PREFIX + '-badge ' + PREFIX + '-atgroup', title: t('atGroupTip') }, '↓ ' + atGroup)
                : null), compactFoot
                ? compactStatusNode
                : h(React.Fragment, null, chipCounts.run > 0 && atGroup !== ''
                  ? runBadgeNode
                  : null, chipCounts.run > 0 && atGroup === ''
                  ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } }, h('i', { style: { background: DOT.run, marginBottom: 0 } }), h('b', { style: { fontWeight: 500 } }, String(chipCounts.run) + ' ' + t('running')))
                  : null, chipCounts.wait > 0
                  ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } }, h('i', { style: { background: DOT.wait, marginBottom: 0 } }), h('b', { style: { fontWeight: 500 } }, String(chipCounts.wait) + ' ' + t('waiting')))
                  : null, chipCounts.fail > 0
                  ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } }, h('i', { style: { background: DOT.fail, marginBottom: 0 } }), h('b', { style: { fontWeight: 700, color: 'var(--bio-ink, inherit)' } }, String(chipCounts.fail) + ' ' + t('fail')))
                  : null, (chipCounts.run || 0) + (chipCounts.wait || 0) + (chipCounts.fail || 0) === 0
                  ? h('span', { className: PREFIX + '-badge', style: { flexDirection: 'row', gap: 4 } }, h('b', { style: { fontWeight: 500 } }, t('idle')))
                  : null), failStreak >= 3
              ? h('button', { type: 'button', className: PREFIX + '-stale', title: t('offlineHint'), onClick: () => { try { if (typeof loadRef.current === 'function') loadRef.current() } catch (_) {} }, }, t('offline'))
              : null, buildMismatch !== ''
                ? h('button', { type: 'button', className: PREFIX + '-stale', title: t('staleHint') + '（宿主 ' + buildMismatch + ' / 本页 ' + BUILD + '）', onClick: () => { try { window.location.reload()
                    } catch (_) {}
                  }, }, t('staleBadge'))
                : null, compactFoot ? null : h(React.Fragment, null, hiddenIds.size > 0
                ? h('button', { type: 'button', className: PREFIX + '-more', title: t('hiddenRestoreHint'), onClick: restoreHidden, }, t('hiddenN') + ' ' + String(hiddenIds.size) + ' · ' + t('hiddenRestore'))
                : null, archivedIds.size > 0
                ? h('button', { type: 'button', className: PREFIX + '-more ' + PREFIX + '-archived', title: t('archiveRestoreHint'), ref: archiveBtnRef, 'aria-expanded': archiveOpen ? 'true' : 'false', onClick: toggleArchivePanel, }, t('archiveN') + ' ' + String(archivedIds.size) + ' · ' + t('archiveRestore'))
                : null, trashIds.length > 0
                ? h('button', { type: 'button', className: PREFIX + '-more ' + PREFIX + '-trash', title: t('trashRestoreHint'), ref: trashBtnRef, 'aria-expanded': trashOpen ? 'true' : 'false', onClick: toggleTrashPanel, }, t('trashN') + ' ' + String(trashIds.length) + ' · ' + t('trashRestore'))
                : null, h('i', { className: PREFIX + '-foot-break', 'aria-hidden': 'true' }), h('button', { type: 'button', className: PREFIX + '-skin', title: t('menuSkin') + ' · ' + (() => { const cur = SKIN_LIST.find((x) => x.key === skin)
                  return cur === undefined ? skin : t(cur.labelKey)
                })(), 'aria-label': t('menuSkin') + ' · ' + (() => { const cur = SKIN_LIST.find((x) => x.key === skin)
                  return cur === undefined ? skin : t(cur.labelKey)
                })(), onClick: () => { const idx = SKIN_LIST.findIndex((x) => x.key === skin)
                  const next = SKIN_LIST[(idx + 1) % SKIN_LIST.length]
                  setSkin(next.key)
                  try { window.localStorage.setItem(SKIN_KEY, next.key) } catch (_) {}
                }, }, '◐'), !showAll && otherScopeCount > 0
              ? h('button', { type: 'button', className: PREFIX + '-more', title: t('otherScopeHint'), onClick: () => scopeTo('all'), }, t('otherScope') + ' ', h('b', { className: PREFIX + '-dim' }, String(otherScopeCount)))
              : null, h('button', { type: 'button', className: PREFIX + '-badge ' + PREFIX + '-todaybtn', style: { flexDirection: 'row', gap: 4 }, 'data-on': filter === period ? '1' : undefined, title: period === 'week' ? t('weekDoneTip') : period === 'month' ? t('monthDoneTip') : t('todayDoneTip'), onClick: () => { const next = filter === period ? 'all' : period
                  setFilter(next)
                  writeFilter(next)
                }, }, h('i', { style: { background: DOT.done, marginBottom: 0, opacity: periodCount === 0 ? 0.35 : 1 } }), h('b', { style: { fontWeight: 500 } }, (period === 'week' ? t('weekDone') : period === 'month' ? t('monthDone') : t('todayDone')) + ' ' + String(periodCount))), h('button', { type: 'button', className: PREFIX + '-badge ' + PREFIX + '-periodbtn', title: t('periodTip'), onClick: () => { const next = period === 'today' ? 'week' : period === 'week' ? 'month' : 'today'
                  setPeriod(next)
                  writePeriod(next)
                  if (filter === period) { setFilter(next)
                    writeFilter(next)
                  }
                }, }, h(IconCaret))), compactFoot
                ? null
                : (currentId !== undefined && currentId !== null
                ? h('button', { type: 'button', className: PREFIX + '-more ' + PREFIX + '-jump', title: t('jumpCurrentTip'), onClick: jumpToCurrent, }, t('jumpCurrent'))
                : null), tokenSum > 0
                ? (compactFoot ? null : h('span', { className: PREFIX + '-tok', style: { marginLeft: 'auto' }, title: formatExact(tokenSum) + ' tokens', }, formatTokens(tokenSum) + ' ' + t('tokens')))
                : null, ), flash === '' ? null : h('div', { className: PREFIX + '-flash', role: 'status' }, flash), ), ), legendNode, ...(cardVisible ? cardAlertNodes : []), )
      const curPeriod = menu !== null && menu.kind === 'row' && periodTags[menu.rowId] !== undefined
        && periodTags[menu.rowId].key !== 'none' ? periodTags[menu.rowId] : null
      const menuRow = menu !== null && menu.kind === 'row' ? allRows.find((row) => row.id === menu.rowId) : undefined
      const trashBlocked = menuRow !== undefined && (menuRow.isCurrent === true || menuRow.phase === 'run')
      // R234：菜单文案对当前行状态诚实（未读 → 标为已读，已读 → 标为未读）；不乐观更新，等宿主 useSessionStatus 快照刷新。
      const menuRowStatus = menu !== null && menu.kind === 'row' ? statusOf(statusMap, menu.rowId) : undefined
      const menuAnimEntry = menu !== null && menu.kind === 'row' && animUnread !== null && animUnread !== undefined ? animUnread[menu.rowId] : undefined
      const menuAnimHas = menuAnimEntry !== undefined && menuAnimEntry !== null && animKindOk(menuAnimEntry.k)
        && typeof menuAnimEntry.at === 'number' && isFinite(menuAnimEntry.at) && Date.now() - menuAnimEntry.at <= ANIM_UNREAD_TTL_MS
      const menuRowUnread = (menuRowStatus !== undefined && menuRowStatus !== null && menuRowStatus.completionUnread === true) || menuAnimHas
      const rowMenuNode = menu === null || menu.kind !== 'row' ? null : h('div', { className: PREFIX + '-menu', ref: menuRef, 'data-skin': skin === 'none' ? undefined : skin, 'data-hour': hourKind() || undefined, style: { left: menu.x, top: menu.y }, role: 'menu', tabIndex: -1, 'aria-label': t('menuLabel'), onKeyDown: onMenuKeyDown, }, h('button', { type: 'button', role: 'menuitem', onClick: () => { closeMenu()
            openRow(menu.rowId)
          }, }, t('menuOpen')), mode === 'compact' && menu.rowCanStop === true
          ? h('button', { type: 'button', role: 'menuitem', 'data-r239-stop': '1', 'data-armed': compactStopArmed ? '1' : undefined, 'data-busy': compactStopping ? '1' : undefined, disabled: compactStopping, title: compactStopError !== '' ? compactStopError : (compactStopping ? t('stopping') : (compactStopArmed ? t('stopConfirm') : t('stopTurnHint'))), 'aria-label': compactStopping ? t('stopping') : (compactStopArmed ? t('stopConfirm') : t('stopTurn')), onClick: () => askCompactStop(), }, compactStopping ? t('stopping') : (compactStopArmed ? t('stopConfirm') : t('stopTurn')))
          : null, mode === 'compact' && menu.rowPhase === 'wait' && menu.rowPi !== undefined && menu.rowPi !== null
            && menu.rowPi.kind === 'approval' && menu.rowPi.answerable === true && typeof menu.rowPi.answer === 'function'
          ? h(React.Fragment, null, h('button', { type: 'button', role: 'menuitem', 'data-r239-allow': '1', disabled: compactAnsBusy, 'data-busy': compactAnsBusy ? '1' : undefined, 'aria-busy': compactAnsBusy ? 'true' : undefined, title: t('allowOnceHint'), 'aria-label': t('allowOnce'), onClick: () => answerFromCompactMenu('allowed-once'), }, t('allowOnce')), h('button', { type: 'button', role: 'menuitem', 'data-r239-reject': '1', disabled: compactAnsBusy, 'data-busy': compactAnsBusy ? '1' : undefined, 'aria-busy': compactAnsBusy ? 'true' : undefined, title: t('rejectOnceHint'), 'aria-label': t('rejectOnce'), onClick: () => answerFromCompactMenu('rejected'), }, t('rejectOnce')))
          : null, h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }), h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuPeriod')), h('div', { className: PREFIX + '-pmenu', role: 'group', 'aria-label': t('menuPeriod') }, PERIOD_KEYS.map((k) => h('button', { key: 'pk-' + k, type: 'button', role: 'menuitemradio', className: PREFIX + '-pbtn', 'data-k': k, 'data-on': curPeriod !== null && curPeriod.key === k ? '1' : undefined, 'aria-checked': curPeriod !== null && curPeriod.key === k ? 'true' : 'false', style: { '--pw-pc': PERIOD_COLOR[k] || PERIOD_COLOR.custom }, onClick: () => { const next = readPeriodTags()
              next[menu.rowId] = { key: k, label: '', source: 'manual', at: Date.now(), evidence: '' }
              writePeriodTags(next)
              setPeriodTags(next)
              closeMenu()
              showFlash(t('periodTagged') + ' · ' + periodName({ key: k, label: '' }, t))
            }, }, periodName({ key: k, label: '' }, t)))), h('div', { className: PREFIX + '-pmenu-foot' }, h('span', { className: PREFIX + '-pmenu-note', title: curPeriod !== null && curPeriod.evidence !== '' ? curPeriod.evidence : undefined }, curPeriod === null
              ? ''
              : (curPeriod.source === 'auto' ? t('periodAutoHint') : '')
                + (curPeriod.evidence !== '' ? (curPeriod.source === 'auto' ? ' · ' : '') + curPeriod.evidence : '')), curPeriod === null
            ? null
            : h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-pbtn', style: { '--pw-pc': PERIOD_COLOR.none }, onClick: () => { const next = readPeriodTags()
                next[menu.rowId] = { key: 'none', label: '', source: 'manual', at: Date.now(), evidence: '' }
                writePeriodTags(next)
                setPeriodTags(next)
                closeMenu()
                showFlash(t('periodCleared'))
              }, }, t('menuPeriodClear'))), h('button', { type: 'button', role: 'menuitem', onClick: () => { closeMenu(false)
            setRenaming({ id: menu.rowId, title: menu.rowTitle, value: menu.rowTitle })
          }, }, t('menuRename')), h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupCopy')), h('button', { type: 'button', role: 'menuitem', onClick: () => copyFromMenu(menu.rowTitle), }, t('menuCopyTitle')), menu.rowCwd === ''
          ? null
          : h('button', { type: 'button', role: 'menuitem', onClick: () => copyFromMenu(menu.rowCwd), }, t('menuCopyPath')), h('button', { type: 'button', role: 'menuitem', onClick: () => copyFromMenu(menu.rowId), }, t('menuCopyId')), menu.rowDetail === ''
          ? null
          : h('button', { type: 'button', role: 'menuitem', onClick: () => copyFromMenu(menu.rowDetail), }, t('menuCopyDetail')), menu.rowEvents === undefined || menu.rowEvents === ''
          ? null
          : h('button', { type: 'button', role: 'menuitem', onClick: () => copyFromMenu(menu.rowEvents), }, t('menuCopyEvents')), h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }), h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupManage')), h('button', { type: 'button', role: 'menuitem', 'data-on': pinnedSet.has(menu.rowId) ? '1' : undefined, onClick: () => { const prev = pinned.slice()
            const already = pinnedSet.has(menu.rowId)
            const replaced = !already && pinned.length >= PIN_MAX
            const next = already
              ? pinned.filter((id) => id !== menu.rowId)
              : [menu.rowId].concat(pinned).slice(0, PIN_MAX)
            setPinned(next)
            writePinned(next)
            closeMenu()
            if (!already) { const bodyNow = document.querySelector('.' + PREFIX + '-body')
              const prevFirst = bodyNow === null ? null : bodyNow.querySelector('.' + PREFIX + '-row')
              const prevId = prevFirst === null ? null : prevFirst.getAttribute('data-rowid')
              let tries = 0
              let seen = false
              const settle = () => { tries += 1
                const body = document.querySelector('.' + PREFIX + '-body')
                const row = body === null ? null : body.querySelector('.' + PREFIX + '-row')
                if (row !== null && row.getAttribute('data-rowid') !== prevId) { if (!seen) { seen = true
                    if (tries < 50) window.setTimeout(settle, 20)
                    return
                  }
                  body.scrollTop = 0
                  row.focus({ preventScroll: true })
                  return
                }
                if (tries < 50) window.setTimeout(settle, 20)
              }
              window.setTimeout(settle, 0)
            }
            armUndo({ kind: 'pin', replaced, restore: () => { setPinned(prev); writePinned(prev) } })
          }, }, pinnedSet.has(menu.rowId) ? t('menuUnpin') : t('menuPin')), h('button', { type: 'button', role: 'menuitem', 'data-on': menuRowUnread ? '1' : undefined, disabled: !readingReady, title: readingReady ? undefined : t('readingSyncing'), onClick: () => { closeMenu()
            markSessions([menu.rowId], !menuRowUnread)
          }, }, menuRowUnread ? t('menuMarkRead') : t('menuMarkUnread')), h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }), h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupDanger')), h('button', { type: 'button', role: 'menuitem', 'data-on': '1', onClick: () => hideOne(menu.rowId), }, t('menuHide')), h('button', { type: 'button', role: 'menuitem', 'data-danger': confirmAct === 'hideOthers' ? '1' : undefined, onClick: () => { if (confirmAct === 'hideOthers') { setConfirmAct('')
              hideOthers(menu.rowId)
              return
            }
            setConfirmAct('hideOthers')
          }, }, confirmAct === 'hideOthers'
          ? t('menuHideOthersConfirm')
          : t('menuHideOthers') + ' ' + String(Math.max(0, allRows.length - 1))), h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }), h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupArchive')), h('button', { type: 'button', role: 'menuitem', 'data-on': archivedIds.has(menu.rowId) ? '1' : undefined, title: ARCHIVE_AVAILABLE === true ? undefined : t('archiveUnavailable'), onClick: () => doArchive(menu.rowId, archivedIds.has(menu.rowId)), }, archivedIds.has(menu.rowId) ? t('menuUnarchive') : t('menuArchive')), h('button', { type: 'button', role: 'menuitem', 'data-danger': confirmAct === 'trash' ? '1' : undefined, 'data-disabled': trashBlocked ? '1' : undefined, 'aria-disabled': trashBlocked ? 'true' : undefined, title: trashBlocked ? t('trashBusy') : undefined, onClick: () => { if (trashBlocked) { flashSoon(t('trashBusy')); return }
            if (confirmAct === 'trash') { setConfirmAct('')
              doTrash(menu.rowId)
              return
            }
            setConfirmAct('trash')
          }, }, confirmAct === 'trash' ? t('menuTrashConfirm') : t('menuTrash')), )
      const demoMenuItem = (mode, label) => h('button', { type: 'button', role: 'menuitem', 'data-on': demoFail === mode ? '1' : undefined, onClick: () => { const next = demoFail === mode ? 'off' : mode
          setDemoFail(next)
          writeDemoMode(next)
          closeMenu()
        }, }, label)
      const KEYS = [['/', t('keySearch')], ['Esc', t('keyCollapse')], ['?', t('keyHelp')], ['↑ ↓ PgUp PgDn', t('keyMove') + ' / ' + t('keyPage')], ['Enter', t('keyOpen')], ['右键', t('keyMenu')], ['表头右键', t('keyHeadMenu')], ['双击表头', t('keyReset')], ]
      React.useEffect(() => { if (!keysOpen) return undefined
        const op = document.activeElement
        keysOpenerRef.current = op !== null && op !== undefined && op !== document.body ? op : null
        const id = window.setTimeout(() => { const root = keysRef.current
          if (root === null || root === undefined) return
          const b = root.querySelector('.' + PREFIX + '-keys-x')
          if (b !== null && typeof b.focus === 'function') b.focus()
        }, 0)
        return () => { window.clearTimeout(id)
          const back = keysOpenerRef.current
          keysOpenerRef.current = null
          if (back !== null && back !== undefined && back.isConnected === true && typeof back.focus === 'function') { try { back.focus() } catch (_) {}
          }
        }
      }, [keysOpen])
      // R232：所有 hooks 之后再做条件 return，避免 hooks 数不一致白屏
      if (booting) { const bootInner = h('div', { className: PREFIX + '-boot', role: 'status', 'aria-live': 'polite', 'aria-label': t('bootLoading') }, h('div', { className: PREFIX + '-boot-stage', 'aria-hidden': 'true' }, h('i', { className: PREFIX + '-boot-halo', key: 'h1' }), h('i', { className: PREFIX + '-boot-halo', key: 'h2' }), h('i', { className: PREFIX + '-boot-halo', key: 'h3' }), h('i', { className: PREFIX + '-boot-ring3', key: 'r3' }), h('i', { className: PREFIX + '-boot-ring2', key: 'r2' }), h('i', { className: PREFIX + '-boot-sat', key: 's1' }), h('i', { className: PREFIX + '-boot-ring1', key: 'r1' }), h('i', { className: PREFIX + '-boot-flare', key: 'f' }), h('i', { className: PREFIX + '-boot-core', key: 'c' }), h('i', { className: PREFIX + '-boot-scan', key: 'sc' }), ), h('div', { className: PREFIX + '-boot-txt' }, t('bootLoading'), h('span', { className: PREFIX + '-boot-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))), h('div', { className: PREFIX + '-boot-bar', 'aria-hidden': 'true' }), )
        return h('div', Object.assign({ className: PREFIX + '-node', 'data-skin': skin === 'none' ? undefined : skin, 'data-hour': hourKind() || undefined, ref: cardRef, 'data-active': expanded ? '1' : '0', 'data-build': BUILD, 'data-fx': fx, 'aria-hidden': expanded ? undefined : 'true', inert: expanded ? undefined : '', }, nodeHandlers), h('div', { className: PREFIX + '-shell' }, h('div', { className: PREFIX + '-card', 'data-mode': 'full', 'data-dock': dock.side, role: 'complementary', 'aria-label': t('title'), style: { width: cardWOf('full', vw, 0, dock.side, sidebarEdge, READING_RESERVE) + 'px' }, }, bootInner)), )
      }
      if (allRows.length === 0 && !keepAlive) return null
      if (others === 0 && !keepAlive && chipCounts.wait + chipCounts.fail === 0) return null
      const keysNode = keysOpen !== true ? null : h('div', { className: PREFIX + '-keys', role: 'dialog', ref: keysRef, tabIndex: -1, 'aria-modal': 'true', 'aria-label': t('keyHelpTitle'), onKeyDown: (event) => { if (event.key === 'Escape') { event.preventDefault()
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
          if (event.shiftKey && (!inside || active === first)) { event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (!inside || active === last)) { event.preventDefault()
            first.focus()
          }
        }, onClick: (event) => { if (event.target === event.currentTarget) setKeysOpen(false)
        }, }, h('div', { className: PREFIX + '-keys-panel' }, h('div', { className: PREFIX + '-keys-head' }, t('keyHelpTitle'), h('button', { type: 'button', className: PREFIX + '-keys-x', 'aria-label': t('collapse'), onClick: () => setKeysOpen(false), }, h(IconClose))), KEYS.map((row, i) => h('div', { key: 'k' + i, className: PREFIX + '-keys-row' }, h('kbd', { className: PREFIX + '-keys-k' }, row[0]), h('span', null, row[1])))))
      // 菜单「管理」区：换肤 / 图标风格整行文字项（显示当前值；◐ / ✦ 仅作字形前缀）
      const menuSkinName = (() => { const cur = SKIN_LIST.find((x) => x.key === skin)
        return cur === undefined ? (skin === 'none' ? t('skinNone') : skin) : t(cur.labelKey)
      })()
      const menuIconName = iconStyleLabel(t, iconStyle)
      const menuNode = menu === null || menu.kind === 'row' ? null : h('div', { className: PREFIX + '-menu', ref: menuRef, 'data-skin': skin === 'none' ? undefined : skin, 'data-hour': hourKind() || undefined, style: { left: menu.x, top: menu.y }, role: 'menu', tabIndex: -1, 'aria-label': t('menuLabel'), onKeyDown: onMenuKeyDown, }, h('button', { type: 'button', role: 'menuitem', onClick: () => exportCsv('view'), }, t('menuExportCsv') + ' · ' + String(rows.length)), h('button', { type: 'button', role: 'menuitem', onClick: () => exportCsv('all'), }, t('menuExportAll')), h('button', { type: 'button', role: 'menuitem', onClick: () => exportCsv('week'), }, t('menuExportWeek')), h('button', { type: 'button', role: 'menuitem', onClick: () => exportCsv('month'), }, t('menuExportMonth')), h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }), mode === 'compact' ? h(React.Fragment, null, h('button', { type: 'button', role: 'menuitem', 'data-r239-refresh': '1', onClick: refreshFromMenu, }, t('refresh')), h('button', { type: 'button', role: 'menuitem', 'data-r239-width': '1', onClick: () => { setWidthPref('full')
            writeWidthPref('full')
            setDragW(0)
            writeDragW(0)
            closeMenu()
          }, }, t('menuWidthFull')), h('button', { type: 'button', role: 'menuitem', 'data-r239-pv': '1', disabled: true, 'data-disabled': '1', 'aria-disabled': 'true', title: t('periodViewNeedsFull') }, t('periodViewOn')), h('button', { type: 'button', role: 'menuitem', 'data-r239-collapse': '1', onClick: () => { closeMenu()
            toggle()
            window.setTimeout(() => { const el = document.querySelector('.' + PREFIX + '-railstat-main')
              if (el !== null && el !== undefined && typeof el.focus === 'function') { try { el.focus() } catch (_) {} }
            }, 30)
          }, }, t('collapse')), h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' })) : null, h('button', { type: 'button', role: 'menuitem', onClick: () => { const next = { side: 'left', center: dock.center, top: dock.top }
            setDock(next)
            writeDock(next)
            closeMenu()
          }, }, t('menuLeft')), h('button', { type: 'button', role: 'menuitem', onClick: () => { const next = { side: 'right', center: dock.center, top: dock.top }
            setDock(next)
            writeDock(next)
            closeMenu()
          }, }, t('menuRight')), h('button', { type: 'button', role: 'menuitem', onClick: () => { const next = { side: dock.side, center: true, top: 0 }
            setDock(next)
            writeDock(next)
            closeMenu()
          }, }, t('menuCenter')), h('button', { type: 'button', role: 'menuitem', onClick: () => { resetDock()
            closeMenu()
                }, }, t('menuReset')), compactFoot ? h('button', { type: 'button', role: 'menuitem', 'data-menu-more': '1', 'aria-expanded': menuMore ? 'true' : 'false', onClick: () => { setMenuMore((v) => !v) } }, menuMore ? t('menuLess') : t('menuMore')) : null, (compactFoot && !menuMore) ? null : h(React.Fragment, null, h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }), h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuCornerPos')), CORNER_LIST.map((it) => h('button', { key: 'ck-' + it.key, type: 'button', role: 'menuitem', 'data-corner': it.key, 'data-on': dock.corner === it.key ? '1' : undefined, title: t(it.labelKey), onClick: () => applyCorner(it.key) }, t(it.labelKey))), h('button', { type: 'button', role: 'menuitem', onClick: () => { const next = density === 'compact' ? 'cozy' : 'compact'
            setDensity(next)
            writeDensity(next)
            closeMenu()
          }, }, t('menuDensity')), h('button', { type: 'button', role: 'menuitem', onClick: () => { const next = fx === 'full' ? 'lite' : fx === 'lite' ? 'off' : 'full'
            setFx(next)
            writeFx(next)
            writeFlag(FX_MANUAL_KEY, true)
            closeMenu()
          }, }, t('menuFx') + '：' + (fx === 'full' ? t('fxFull') : fx === 'lite' ? t('fxLite') : t('fxOff'))), h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuSkin')), h('div', { className: PREFIX + '-skingrid', role: 'group', 'aria-label': t('menuSkin') }, SKIN_LIST.map((it) => h('button', { key: 'sk-' + it.key, type: 'button', role: 'menuitemradio', className: PREFIX + '-skinbtn', 'data-on': skin === it.key ? '1' : undefined, 'aria-checked': skin === it.key ? 'true' : 'false', title: t(it.labelKey), style: { background: skin === it.key ? undefined : it.dot + '14', borderColor: it.dot + '3d', }, onClick: () => { setSkin(it.key)
              try { window.localStorage.setItem(SKIN_KEY, it.key) } catch (_) {}
              closeMenu()
            }, }, h('span', { className: PREFIX + '-skinprev', style: { background: 'linear-gradient(160deg,' + it.dot + '33,' + it.dot + '0d)' }, 'aria-hidden': 'true' }, h('span', { className: PREFIX + '-skindot', style: { background: it.dot, boxShadow: 'inset -3px -3px 0 0 ' + (it.dot2 || it.dot) } })
          ), h('span', { className: PREFIX + '-skinname' }, t(it.labelKey))
          )),
        ),
          h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuIconStyle')),
          h('div', { className: PREFIX + '-skingrid', role: 'group', 'aria-label': t('menuIconStyle'), style: { gridTemplateColumns: 'repeat(5,minmax(46px,1fr))' } }, ICON_STYLE_LIST.map((it) => h('button', { key: 'is-' + it.key, type: 'button', role: 'menuitemradio', className: PREFIX + '-skinbtn ' + PREFIX + '-iconbtn', 'data-on': iconStyle === it.key ? '1' : undefined, 'data-icon-style-opt': it.key, 'aria-checked': iconStyle === it.key ? 'true' : 'false', title: t(it.labelKey), style: { background: iconStyle === it.key ? undefined : it.dot + '14', borderColor: it.dot + '3d', }, onClick: () => { pickIconStyle(it.key)
              closeMenu()
            }, }, h('span', { className: PREFIX + '-skinprev ' + PREFIX + '-iconprev', 'aria-hidden': 'true' }, h(StatusIcon, { eff: 'run', uid: 'menu-' + it.key, iconStyle: it.key })), h('span', { className: PREFIX + '-skinname' }, t(it.labelKey)))))
        // 宽版：自动轮换开关放在风格五宫格下方（窄版在底栏有胶囊，菜单里不再重复；不藏进「更多…」）。
        , !compactFoot ? h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more ' + PREFIX + '-rotateopt', 'data-icon-rotate-opt': '1', title: iconRotateTitle, 'aria-label': t('menuIconRotate') + ' · ' + (iconRotate ? t('iconRotateOn') : t('iconRotateOff')),
          onClick: () => { toggleIconRotate() },
        }, '⟳ ' + t('menuIconRotate') + ' · ' + (iconRotate ? t('iconRotateOn') + '（每 60 秒）' : t('iconRotateOff'))) : null
        , compactFoot ? h(React.Fragment, null,
          h('div', { className: PREFIX + '-menu-sep', role: 'separator', 'aria-hidden': 'true' }),
          h('div', { className: PREFIX + '-menu-label', 'aria-hidden': 'true' }, t('menuGroupManage')),
          // R238：窄版底栏瘦身，低频管理入口迁进表头右键菜单（行为/回调沿用底栏；菜单里用整行文字项，不再复用小方钮样式）
          h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more', title: t('menuSkin') + ' · ' + menuSkinName, 'aria-label': t('menuSkin') + ' · ' + menuSkinName,
            onClick: () => { const idx = SKIN_LIST.findIndex((x) => x.key === skin)
              const next = SKIN_LIST[(idx + 1) % SKIN_LIST.length]
              setSkin(next.key)
              try { window.localStorage.setItem(SKIN_KEY, next.key) } catch (_) {}
              closeMenu()
            }, }, h('span', { className: PREFIX + '-skin', title: t('menuSkin') + ' · ' + menuSkinName, 'aria-hidden': 'true' }, '◐'), ' ' + t('menuSkin') + ' · ' + menuSkinName),
          h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more', 'data-icon-style-opt': 'cycle', title: t('menuIconStyle') + ' · ' + menuIconName, 'aria-label': t('menuIconStyle') + ' · ' + menuIconName,
            onClick: () => { const idx = ICON_STYLE_LIST.findIndex((x) => x.key === iconStyle)
              const next = ICON_STYLE_LIST[(idx + 1) % ICON_STYLE_LIST.length]
              pickIconStyle(next.key)
              closeMenu()
            }, }, h('span', { className: PREFIX + '-skin ' + PREFIX + '-iconstyle', title: t('menuIconStyle') + ' · ' + menuIconName, 'aria-hidden': 'true' }, '✦'), ' ' + t('menuIconStyle') + ' · ' + menuIconName),
          archivedIds.size > 0
            ? h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more ' + PREFIX + '-archived', title: t('archiveRestoreHint'), ref: archiveBtnRef, 'aria-expanded': archiveOpen ? 'true' : 'false', onClick: () => { closeMenu()
                toggleArchivePanel()
              }, }, t('archiveN') + ' ' + String(archivedIds.size) + ' · ' + t('archiveRestore'))
            : null,
          trashIds.length > 0
            ? h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more ' + PREFIX + '-trash', title: t('trashRestoreHint'), ref: trashBtnRef, 'aria-expanded': trashOpen ? 'true' : 'false', onClick: () => { closeMenu()
                toggleTrashPanel()
              }, }, t('trashN') + ' ' + String(trashIds.length) + ' · ' + t('trashRestore'))
            : null,
          hiddenIds.size > 0
            ? h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more', title: t('hiddenRestoreHint'), onClick: () => { closeMenu()
                restoreHidden()
              }, }, t('hiddenN') + ' ' + String(hiddenIds.size) + ' · ' + t('hiddenRestore'))
            : null,
          !showAll && otherScopeCount > 0
            ? h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more', title: t('otherScopeHint'), onClick: () => { closeMenu()
                scopeTo('all')
              }, }, t('otherScope') + ' ', h('b', { className: PREFIX + '-dim' }, String(otherScopeCount)))
            : null,
          undo === null || undo === undefined
            ? null
            : h('button', { type: 'button', role: 'menuitem', className: PREFIX + '-more ' + PREFIX + '-undo', title: t('undoTip'), onClick: () => { undo.restore()
                setUndo(null)
                closeMenu()
              }, }, (undo.kind === 'pin'
              ? (undo.replaced ? t('undoPinFull') : t('undoPin'))
              : undo.kind === 'ack' ? (t('undoAck') + ' ' + String(undo.count || 0) + ' 条') : t('undoHide')) + ' · ' + t('undoAction')),
        ) : null, demoMenuItem('wait', t('menuDemoWait')), demoMenuItem('fail', t('menuDemoFail')), demoMenuItem('done', t('menuDemoDone')), ))
      return h(React.Fragment, null, railNode, cardNode, h('div', { key: 'sl', className: PREFIX + '-snap', ref: hintLeft, style: { left: (sidebarEdge > 0 ? sidebarEdge : EDGE) + 'px' } }), h('div', { key: 'sr', className: PREFIX + '-snap', ref: hintRight, style: { right: '0px' } }), h('div', { className: PREFIX + '-sr', 'aria-live': 'polite' }, String(chipCounts.wait || 0) + t('srWaiting') + (chipCounts.done > 0 ? '，' + chipCounts.done + t('srDone') : '') + (counts.realFail > 0 ? '，' + counts.realFail + t('srFailed') : '')), menuNode, rowMenuNode, keysNode, )
    }
    // R235：PitwallOverlay 用 Object.assign({}, props, ...) 把 shell.overlay 标准 props
    // （含 useWorkspaces）整包透给 Panel → Board，老桩不传该 prop 也能照常工作。
    function Panel(props) { const missing = []
      if (typeof props.useSessions !== 'function') missing.push('useSessions')
      if (typeof props.useSessionStatus !== 'function') missing.push('useSessionStatus')
      if (missing.length === 0) return h(Board, props)
      return h('div', { className: PREFIX + '-rail', style: { position: 'fixed', zIndex: 40, right: EDGE, top: '50%', transform: 'translateY(-50%)', color: 'var(--dsw-alias-state-error-primary,#d33)' }, title: props.t('title') + ': ' + missing.join(', ') + ' — ' + props.t('init'), }, h('div', { className: PREFIX + '-badge' }, h('b', null, '!')), )
    }
    function makeLocalizer(t, fallback) { return function translate(key) { if (typeof t === 'function') { try { const value = t(key)
            if (typeof value === 'string' && value !== '' && value !== key) return value
          } catch (_) {}
        }
        return fallback[key] !== undefined ? fallback[key] : key
      }
    }
    return { inject: ['slots', 'locale', 'sessions', 'uiSession', 'uiSession:sessionStatus'], __test: { shouldCompactRow, computeSidebarRight, cardWidthOf, PHASE_ORDER, makeLocalizer, DICT, waitLabel, firstTokenLabel, shouldRetryPrimary, ROUTE_RETRY_MS, buildRows, modeOf, COMPACT_W, COMPACT_ROWS, compactRowLimit, selectRunBarRows, summarizeRunRows, groupRows, activityOf, verdictOf, ctxRatio, readHidden, writeHidden, copyText, csvEscape, HIDDEN_KEY, Row, writeRouteUrl, postJson, getJson, sameIdSet, sameStateMap, ACTIVE_ARCHIVED, ARCHIVE_AVAILABLE, runSpeedLevel, speedRateOf, readStatePayload, SPEED_BOUNDS, SPEED_MULT, tokenTip, makeLocalizer, READING_RESERVE, migrateScopeDefaultV2, SCOPE_KEY, SCOPE_DEFAULT_V2_KEY, compactTierRows, sortCompactUrgent, readReadingReady, isCornerKey, normCorner, cornerSideOf, cornerPosOf, readDock, writeDock, normWorkspacePath, pathInsideWorkspace, sameWorkspaces, sameBoardList, sameBoardListStrict, sameBoardListNarrow, workspaceScopeOf, workspaceNameOf, workspaceColorOf, workspaceColorMapOf, wsColorCiede2000, shortWorkspaceLabel, workspaceLabelPosOf, measureTextPx, WS_LABEL_ROW_TEXT_W, WS_LABEL_SAFE_GAP, inWorkspaceScope, cornerRightLine, rightPanelLeftOf, PENDING_DONE_KEY, ALERT_ACK_KEY, PENDING_DONE_MAX, ALERT_ACK_MAX, readPendingDone, writePendingDone, readAlertAcks, writeAlertAcks, readIconStyle, writeIconStyle, ICON_STYLE_KEY, ICON_STYLE_LIST, readIconRotate, writeIconRotate, nextIconStyle, ICON_ROTATE_KEY, ICON_ROTATE_MS, iconRunCycleMs, iconRunBoost, ICON_LOOP_LIMIT, ICON_RUN_STOPS, ICON_RUN_DEFAULT_MS, ANIM_UNREAD_KEY, ANIM_UNREAD_MAX, ANIM_UNREAD_TTL_MS, readAnimUnread, writeAnimUnread, computeAnimUnreadNext, readInitialAnimUnread, trimAnimUnreadMap },
      apply(ctx) { let fallback = zh
        try { if (typeof navigator !== 'undefined' && typeof navigator.language === 'string'
            && !/^zh/i.test(navigator.language)) fallback = en
        } catch (_) {}
        try { if (typeof window.__set !== 'function') migrateScopeDefaultV2()
        } catch (_) {}
        try { ctx.locale.register(NS, { zh, en })
        } catch (_) {}
        try { ctx.effect(() => { const style = document.createElement('style')
            style.setAttribute('data-plugin', 'dsh-pitwall')
            style.textContent = CSS
            document.head.appendChild(style)
            return () => { try { style.remove()
              } catch (_) {}
            }
          })
        } catch (_) {}
        const openSession = (id) => { try { const workspace = ctx.get('uiWorkspace')
            if (workspace !== undefined && workspace !== null && typeof workspace.openSession === 'function') { workspace.openSession(id)
              return true
            }
          } catch (_) {}
          return false
        }
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'dsh-pitwall', order: 60, locale: NS, }, function PitwallOverlay(props) {
          // R256：只在会话/对话主视图里显示。切到插件页、设置页、用量页等 MainPanel 时，DSH 会把
          // layout 的 activePanelId 设成非 null；这时浮层再挂在 shell.overlay 上就会盖住那些页面
          // （先生：「插件窗口在非对话界面不应该显示，比如说插件页面不应该显示，反而产生了遮挡」）。
          // 桩/旧版只给 activePanel（会话 id）、没有 activePanelId —— undefined 按「会话视图」处理，
          // 保证测试夹具与老宿主都不被误伤。
          const usePanelInfo = props.usePanelInfo
          const info = typeof usePanelInfo === 'function' ? usePanelInfo((value) => value) : null
          const panelId = info !== null && info !== undefined && typeof info === 'object' && info.activePanelId !== undefined
            ? info.activePanelId : null
          // R258：同一个会话里还有「对话 / 上下文 / 编队 / 统计 …」这些标签页（dsh-context 等注册在 DSH 的
          // conversation.view 槽位上）。切到它们时 activePanelId 仍是 null，R256 的 guard 拦不住，浮层照样盖在上面
          // （先生截图：停在「编队」页，看板盖住了它）。shell.overlay 是 root 作用域、拿不到会话内 hook，
          // 所以读 DSH 自己渲染的视图标签条：`[data-conversation-tabs]` 里 role="tab" 的 aria-selected。
          // 「对话」是 DSH 的 chat 视图（order 0），永远是第一个可见标签；第一个标签不是选中态 = 当前不在对话页。
          // 没有标签条（空白新会话 / 只有对话一个视图 / 测试夹具）一律按对话页处理，宁可不隐藏也不错杀。
          const readChatTab = () => { try {
              const strip = document.querySelector('[data-conversation-tabs]')
              if (strip === null || strip === undefined) return true
              const tabs = strip.querySelectorAll('[role="tab"]')
              if (tabs.length === 0) return true
              return tabs[0].getAttribute('aria-selected') === 'true'
            } catch (_) { return true }
          }
          const [chatTab, setChatTab] = React.useState(readChatTab)
          React.useEffect(() => {
            let last = readChatTab()
            let scheduled = false
            const run = () => { scheduled = false
              const next = readChatTab()
              if (next !== last) { last = next; setChatTab(next) }
            }
            const schedule = () => { if (scheduled) return
              scheduled = true
              if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run)
              else window.setTimeout(run, 50)
            }
            schedule()
            let mo = null
            try { if (typeof MutationObserver === 'function') { mo = new MutationObserver(schedule)
                mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] })
              } } catch (_) {}
            return () => { try { if (mo !== null) mo.disconnect() } catch (_) {} }
          }, [])
          if (panelId !== null && panelId !== '') return null
          if (!chatTab) return null
          return h(Panel, Object.assign({}, props, { services: ctx, openSession, t: makeLocalizer(props.t, fallback) }))
        }))
      }, }
  }, })
