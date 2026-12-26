/**
 * 贴边计算离线测试：验证 computeSidebarRight 在四种场景下的结果。
 * 不需要真实 DOM，直接喂 rect 与父链，确定性地覆盖关 UI 美化后暴露的 bug。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const code = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

let captured = null
const windowStub = {
  __ModuleLoader__: { load: (spec) => { captured = spec } },
  innerWidth: 1728,
  innerHeight: 990,
  addEventListener() {},
  removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {} },
}
const React = {
  Fragment: Symbol('Fragment'),
  createElement: () => ({}),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect() {}, useLayoutEffect() {},
  useRef: (v) => ({ current: v }), useCallback: (f) => f,
}
const documentStub = {
  createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
  head: { appendChild() {} },
  addEventListener() {}, removeEventListener() {},
  querySelector: () => null, elementFromPoint: () => null,
}

new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const plugin = captured.factory((name) => (name === 'react' ? React : undefined))
const { computeSidebarRight, PHASE_ORDER } = plugin.__test

const VW = 1728
const VH = 990
const MIN = 52 // SIDEBAR_COLLAPSED_MIN

function scene(name, sidebarRect, chain, expected, why) {
  const got = computeSidebarRight(sidebarRect, chain, [], VW, VH, MIN)
  if (got !== expected) throw new Error(`${name}: 期望 ${expected}，实际 ${got}（${why}）`)
  console.log(`✓ ${name}: ${got} — ${why}`)
}

// 1) 侧栏展开：宽 280，右边界 280 → 贴 280
scene('侧栏展开',
  { left: 0, right: 280, width: 280 },
  [],
  280,
  '量真实 sidebarCol 的右边界')

// 2) 侧栏收起（UI 美化关闭后的 bug 场景）：sidebarCol 宽度 0 → 不能贴 0，留 52
scene('侧栏收起（宽度 0）',
  { left: 0, right: 0, width: 0 },
  [],
  MIN,
  '宽度 0 时留图标条下限，别贴窗口边压正文')

// 3) 量不到 sidebarCol（选择器没命中）且父链也量不到 → 留 52
scene('完全量不到',
  null,
  [],
  MIN,
  '没有 DOM 可量时用下限兜底')

// 4) 量不到 sidebarCol，但父链里有贴左窄列（图标条 right=48）→ 取 48（>MIN 时）
scene('几何兜底命中图标条',
  null,
  [{ rect: { left: 0, right: 48, width: 48 } }, { rect: { left: 0, right: 900, width: 900 } }],
  MIN, // 48 < 52 → 被下限抬到 52
  '窄列 48px 小于下限 52，按下限走')

// 5) 父链里的宽主区（>45% 窗口）不能被当成侧栏
scene('父链含宽主区不被误认',
  null,
  [{ rect: { left: 0, right: 900, width: 900 } }],
  MIN,
  '900px 超过 45% 窗口，跳过，用下限')

// 6) 窄窗：MIN 仍生效，不越界
scene('窄窗兜底',
  null,
  [],
  MIN,
  '窄窗也一样留下限')

// 顺带确认排序权重把 fail 排在 run 前
if (!(PHASE_ORDER.fail < PHASE_ORDER.run)) throw new Error('失败应排在运行前')
console.log('✓ 排序权重：失败 < 在跑')

// ── 卡片宽度：窄窗时跟着缩，不能溢出被裁 ──────────────────────────
const { cardWidthOf } = plugin.__test
function widthCase(name, vw, expect, why) {
  const got = cardWidthOf(vw)
  if (got !== expect) throw new Error(`${name}: 期望 ${expect}，实际 ${got}（${why}）`)
  console.log(`✓ ${name}: ${got} — ${why}`)
}
widthCase('常规窗口', 1728, 344, '空间够就用上限 344')
widthCase('中等窗口', 500, 344, '500-20=480 仍大于上限')
widthCase('刚好够', 364, 344, '364-20=344，正好上限')
widthCase('偏窄窗口', 300, 280, '300-20=280，跟着窗口缩')
widthCase('极窄窗口', 180, 160, '180-20=160，小于最小宽也不溢出')
// 关键：任何宽度下，卡片都不该比窗口还宽
for (const vw of [120, 160, 180, 200, 240, 260, 300, 344, 400, 1728]) {
  const w = cardWidthOf(vw)
  if (w > vw - 4) throw new Error(`窗口 ${vw} 下卡片宽 ${w} 会溢出（应 ≤ ${vw - 4}）`)
}
console.log('✓ 任意窗口宽度下卡片都不溢出')

// ── 路由降级：降级后要能回到首选，不能一直卡在备选上 ────────────────
const { shouldRetryPrimary, ROUTE_RETRY_MS } = plugin.__test
function retryCase(name, idx, at, now, expect, why) {
  const got = shouldRetryPrimary(idx, at, now)
  if (got !== expect) throw new Error(`${name}: 期望 ${expect}，实际 ${got}（${why}）`)
  console.log(`✓ ${name}: ${got} — ${why}`)
}
retryCase('没降级时不动', 0, 0, 999999, false, '本来就在首选路由')
retryCase('刚降级不急着回', 1, 1000, 1000 + 10000, false, '才过 10 秒，还不到重试间隔')
retryCase('降级超时回首选', 1, 1000, 1000 + ROUTE_RETRY_MS + 1, true, '过了一分钟该回首选再试')
retryCase('没记录降级时间', 1, 0, 999999, false, '缺时间戳就不乱跳')
console.log('✓ 路由降级后会回首选重试（不是只降不升）')

// ── 三态切换：rail（窄条）/ compact（中间态）/ full（满宽）──────────
// 判据是「放不放得下」：侧栏或右栏展开后主区变窄，满宽会盖掉大半个正文，就缩中间态。
const { modeOf, COMPACT_W, COMPACT_ROWS } = plugin.__test
function modeCase(name, expanded, vw, side, sidebarRight, expect, why) {
  const got = modeOf(expanded, vw, side, sidebarRight)
  if (got !== expect) throw new Error(`${name}: 期望 ${expect}，实际 ${got}（${why}）`)
  console.log(`✓ ${name}: ${got} — ${why}`)
}
modeCase('收起 → 窄条', false, 1728, 'left', 280, 'rail', '没展开就是窄条')
modeCase('贴右·宽窗 → 满宽', true, 1728, 'right', 280, 'full', '贴右不受侧栏影响，放得下')
modeCase('贴左·宽窗 → 满宽', true, 1728, 'left', 280, 'full', '1728-290-10=1428，放得下 344')
modeCase('贴左·中等窗 → 满宽', true, 700, 'left', 280, 'full', '700-290-10=400 ≥ 344')
modeCase('贴左·侧栏挤占 → 中间态', true, 620, 'left', 280, 'compact', '620-290-10=320 < 344，缩半宽')
modeCase('贴左·侧栏很宽 → 窄条（放不下 200px 卡）', true, 560, 'left', 400, 'rail', '560-410-10=140 < 200，不画残卡')
modeCase('贴左·刚好够 200 → 中间态', true, 570, 'left', 350, 'compact', '570-360-10=200，正好放得下最小卡')
modeCase('贴左·极窄 → 窄条', true, 300, 'left', 280, 'rail', '300-290-10=0，回窄条')

// 尺寸关系要合理：中间态必须介于窄条与满宽之间，行数也要少
if (!(COMPACT_W < 344)) throw new Error('中间态宽度应小于满宽 344: ' + COMPACT_W)
if (!(COMPACT_W > 38)) throw new Error('中间态宽度应大于窄条 38: ' + COMPACT_W)
if (COMPACT_ROWS >= 10) throw new Error('中间态行数应少于满宽 10 行: ' + COMPACT_ROWS)
console.log(`✓ 中间态尺寸合理：${COMPACT_W}px / ${COMPACT_ROWS} 行（窄条 38 / 满宽 344·10 行）`)

// ── 中间态行数：在跑/等我/失败的一个都不能少 ──────────────────────
const { compactRowLimit } = plugin.__test
const mk = (phase) => ({ phase })
function limitCase(name, rows, expect, why) {
  const got = compactRowLimit(rows)
  if (got !== expect) throw new Error(`${name}: 期望 ${expect}，实际 ${got}（${why}）`)
  console.log(`✓ ${name}: ${got} — ${why}`)
}
limitCase('全空闲只留 3 条', [mk('idle'), mk('idle'), mk('idle'), mk('idle'), mk('idle')], 3, '没活儿就少列')
limitCase('5 个在跑要全显示', [mk('run'), mk('run'), mk('run'), mk('run'), mk('run'), mk('idle')], 7, '在跑的全列出，再补 2 条缩略行')
limitCase('在跑+等我+失败混合', [mk('wait'), mk('fail'), mk('run'), mk('run'), mk('idle')], 6, '活跃的 4 个全列出，再补 2 条缩略行')
limitCase('活跃超过 14 封顶', new Array(18).fill(mk('run')), 14, '不超过满宽行数 14')
// 关键不变量：无论怎么组合，limit 都必须 ≥ 活跃数（或顶到 10 上限）
for (const combo of [[1, 0, 0], [3, 2, 1], [0, 5, 0], [7, 0, 3], [10, 5, 0]]) {
  const rows = []
  for (let i = 0; i < combo[0]; i += 1) rows.push(mk('run'))
  for (let i = 0; i < combo[1]; i += 1) rows.push(mk('wait'))
  for (let i = 0; i < combo[2]; i += 1) rows.push(mk('fail'))
  for (let i = 0; i < 5; i += 1) rows.push(mk('idle'))
  const active = combo[0] + combo[1] + combo[2]
  const lim = compactRowLimit(rows)
  if (lim < Math.min(active, 10)) {
    throw new Error(`组合 ${combo.join('/')} 下 limit=${lim} < 活跃数 ${active}，会截掉活跃会话`)
  }
}
console.log('✓ 中间态行数不变量：活跃会话永不被截断')

// ── 状态分组：10 条读成「几类」而不是逐条比对 ────────────────────
const { groupRows } = plugin.__test
const g = (phase, id) => ({ phase, id })
const grouped = groupRows([
  g('wait', 'a'), g('wait', 'b'),
  g('fail', 'c'),
  g('run', 'd'), g('run', 'e'), g('run', 'f'),
  g('idle', 'h'),
])
// 期望：每组前插一个标题，标题带该组条数
const headers = grouped.filter((x) => x.kind === 'group')
if (headers.length !== 4) throw new Error('分组标题数应为 4，实际 ' + headers.length)
const byPhase = {}
for (const hd of headers) byPhase[hd.phase] = hd.count
if (byPhase.wait !== 2) throw new Error('等我组应为 2: ' + byPhase.wait)
if (byPhase.fail !== 1) throw new Error('失败组应为 1: ' + byPhase.fail)
if (byPhase.run !== 3) throw new Error('在跑组应为 3: ' + byPhase.run)
if (byPhase.idle !== 1) throw new Error('空闲组应为 1: ' + byPhase.idle)
// 行一条都不能丢
const rowCount = grouped.filter((x) => x.kind === 'row').length
if (rowCount !== 7) throw new Error('分组后行数应仍为 7，实际 ' + rowCount)
console.log('✓ 状态分组：4 组标题（等我2/失败1/在跑3/空闲1），7 行一条不丢')

// 单组场景不该插多余标题
const one = groupRows([g('idle', 'x'), g('idle', 'y')])
if (one.filter((x) => x.kind === 'group').length !== 1) throw new Error('单组应只有 1 个标题')
// 空列表安全
if (groupRows([]).length !== 0) throw new Error('空列表应返回空')
console.log('✓ 分组边界：单组只插 1 个标题，空列表安全')

// ── 活动状态：进行中 / 输出中 / 跑工具（R255：首字时间缺失不得凭耗时判卡住）────
const { activityOf } = plugin.__test
const NOW = 1794900000000
function actCase(name, state, expectKind, why) {
  const got = activityOf(state, NOW)
  if (got.kind !== expectKind) throw new Error(`${name}: 期望 ${expectKind}，实际 ${got.kind}（${why}）`)
  console.log(`✓ ${name}: ${got.kind}${got.ms ? ' ' + Math.round(got.ms / 1000) + 's' : ''} — ${why}`)
}
// 没有 step 数据 → 不知道，别瞎报
actCase('无活动数据', null, 'none', '没有 openStep 就不猜')
actCase('step 没有开始时间', { step: { turn: 1, step: 1, startedAt: 0, firstTokenAt: 0 } }, 'none', '缺时间戳不猜')
// R255 修复：DSH 0.4 的 sessionStats.openStep.firstTokenTime 在正常步骤里全程是 null
// （fold 只在失败重试/中断的 assistant/attempt 上写它）。没有首字时间 ≠ 还没吐字：
// 不能凭耗时判「久无响应 / 卡住了」—— 那会把正常的长思考、长输出步骤误判成卡住，
// 打上 data-stall 后六层动画全停，任务还在跑却看着像死了。
actCase('刚发出 10s（首字时间缺失）', { step: { startedAt: NOW - 10000, firstTokenAt: 0 }, turnOpen: true }, 'active', '10 秒：进行中，转圈照常')
actCase('85s 首字时间缺失', { step: { startedAt: NOW - 85000, firstTokenAt: 0 }, turnOpen: true }, 'active', '未到旧阈值也只是进行中')
actCase('95s 首字时间缺失', { step: { startedAt: NOW - 95000, firstTokenAt: 0 }, turnOpen: true }, 'active', '过了旧 90s 阈值也不能报久无响应')
actCase('239s 首字时间缺失', { step: { startedAt: NOW - 239000, firstTokenAt: 0 }, turnOpen: true }, 'active', '旧 240s 硬阈值左侧：不判卡住')
actCase('240s 首字时间缺失', { step: { startedAt: NOW - 240000, firstTokenAt: 0 }, turnOpen: true }, 'active', '旧硬阈值右侧也不能判卡住')
actCase('300s 首字时间缺失', { step: { startedAt: NOW - 300000, firstTokenAt: 0 }, turnOpen: true }, 'active', '5 分钟长步骤：进行中，转圈不停')
actCase('首字时间为 null', { step: { startedAt: NOW - 300000, firstTokenAt: null }, turnOpen: true }, 'active', 'null 与 0 同样按「没有首字时间」处理')

// 已经吐字（有首字时间）且 turn 还开着 → 输出中。时长要从**首字**算，不是从步骤开始：
// 中间可能花了几分钟思考/跑工具，那些不该算进「输出中」。
const streamAct = activityOf({ step: { startedAt: NOW - 300000, firstTokenAt: NOW - 5000 }, turnOpen: true }, NOW)
if (streamAct.kind !== 'streaming') throw new Error('已吐字且在 turn 里应判 streaming')
if (Math.round(streamAct.ms / 1000) !== 5) {
  throw new Error('输出中时长应从首字算（5s），不是从步骤开始（300s），实际: ' + Math.round(streamAct.ms / 1000) + 's')
}
console.log('✓ 已吐字且在 turn 里: streaming 5s — 从首字算，不算上前面思考的时间')
// 已吐字但 turn 关了 → 这轮结束了，不算活动
actCase('已吐字但 turn 已关', { step: { startedAt: NOW - 30000, firstTokenAt: NOW - 25000 }, turnOpen: false }, 'none', 'turn 关了就是结束了')
console.log('✓ 活动状态：进行中/输出中/已结束 三种都能分清，首字时间缺失不再误报卡住')

// 关键区分：工具执行中 ≠ 卡住。长任务跑脚本几分钟没输出是正常的，判成卡住就是误报。
actCase('工具在跑（长任务）', {
  tools: { count: 1, since: NOW - 600000 },
  step: { startedAt: NOW - 620000, firstTokenAt: 0 },
  turnOpen: true,
}, 'tools', '跑了 10 分钟工具，不该误判卡住')
const multi = activityOf({ tools: { count: 3, since: NOW - 5000 } }, NOW)
if (multi.kind !== 'tools' || multi.count !== 3) throw new Error('多工具并发应报 tools 且带 count')
console.log('✓ 工具执行中单独识别（×3），长任务不误报卡住')
// 工具跑完后回到无工具状态：首字时间缺失时仍只报进行中（不能再拿耗时当卡住证据）
actCase('工具跑完仍无首字时间', {
  tools: null,
  step: { startedAt: NOW - 300000, firstTokenAt: 0 },
  turnOpen: true,
}, 'active', '工具结束后仍只报进行中，不凭耗时判卡住')

// ── 验证车道：这一轮到底怎么结束的（idle ≠ done）──────────────────
const { verdictOf } = plugin.__test
function verdictCase(name, verify, expectKind, why) {
  const got = verdictOf({ verify })
  if (got.kind !== expectKind) throw new Error(`${name}: 期望 ${expectKind}，实际 ${got.kind}（${why}）`)
  console.log(`✓ ${name}: ${got.kind}${got.code ? ' ' + got.code : ''} — ${why}`)
}
verdictCase('正常完成无报错', { lastEnd: 'completed', toolErrors: 0 }, 'clean', '干净完成')
// 关键：完成但有工具报错，不能算干净——这就是「sanitised optimism」要防的
verdictCase('完成但工具报过错', { lastEnd: 'completed', toolErrors: 2, lastToolError: 'TOOL_TIMEOUT' }, 'errored', '别被「已完成」骗过去')
verdictCase('turn 以 error 结束', { lastEnd: 'error', toolErrors: 0 }, 'errored', '真报错')
verdictCase('被中止', { lastEnd: 'aborted' }, 'aborted', '用户取消')
verdictCase('被打断', { lastEnd: 'interrupted' }, 'interrupted', '进程被杀')
verdictCase('超 token 上限', { lastEnd: 'max-tokens' }, 'errored', '被截断，不算完成')
verdictCase('没有日志数据', null, 'unknown', '不知道就说不知道')
verdictCase('日志里没有 turn/end', { lastEnd: '', toolErrors: 0 }, 'unknown', '还没跑完一轮')
console.log('✓ 验证车道：干净/报错/中止/打断/未知 都能分清')

// ── 上下文比例：没占用就别画条（0% 的条是视觉噪音）────────────────
const { ctxRatio } = plugin.__test
function ratioCase(name, ctx, expect, why) {
  const got = ctxRatio({ ctx })
  if (got !== expect) throw new Error(`${name}: 期望 ${expect}，实际 ${got}（${why}）`)
  console.log(`✓ ${name}: ${got} — ${why}`)
}
ratioCase('正常占用', { window: 1000, pressure: 720 }, 0.72, '720/1000')
ratioCase('压力为 0', { window: 1000, pressure: 0 }, null, '没用过上下文，不该画 0% 的条')
ratioCase('没有 ctx', null, null, '没数据')
ratioCase('窗口为 0', { window: 0, pressure: 100 }, null, '除数为 0 要挡掉')
ratioCase('超过 100%', { window: 1000, pressure: 1500 }, 1, '封顶 1')
ratioCase('负数压力', { window: 1000, pressure: -50 }, null, '脏值不画')
console.log('✓ 上下文条：0 占用/脏值都不画，正常值按比例')

console.log('\n贴边测试全部通过。')
// ── 窄版缩略规则：抽成纯函数后在这里锁住（CSS 行高靠它驱动）
const { shouldCompactRow } = plugin.__test
function compactCase(name, row, narrow, expect) {
  const got = shouldCompactRow(row, narrow)
  if (got !== expect) throw new Error(`${name}: 期望 ${expect}，实际 ${got}`)
  console.log(`✓ ${name}`)
}
compactCase('窄版 + 今天有活动 → 不缩略', { phase: 'done', unread: false, isToday: true }, true, false)
compactCase('窄版 + 更早已读 → 缩略', { phase: 'done', unread: false, isToday: false }, true, true)
compactCase('窄版 + 更早未读 → 不缩略（要放演出）', { phase: 'done', unread: true, isToday: false }, true, false)
compactCase('宽版（narrow=false）永不缩略', { phase: 'done', unread: false, isToday: false }, false, false)
// ⚠ 这三条是补的漏洞：原来只豁免了「未读完成」，于是跨过零点之后，
// 一条挂着「待批准 · 等了2h」的会话会被压成 20px 单行，副标题整段消失
//（DOM 里字还在，屏幕上一个都看不到）。评审员实测 760 视口 wait/fail 行高 20px。
// 要你管 / 出事了 / 正在干活 —— 这三档哪怕不是今天的也绝不许缩略。
compactCase('窄版 + 更早等我 → 不缩略（要你管）', { phase: 'wait', unread: false, isToday: false }, true, false)
compactCase('窄版 + 更早失败 → 不缩略（出事了）', { phase: 'fail', unread: false, isToday: false }, true, false)
compactCase('窄版 + 更早在跑 → 不缩略（正在干活）', { phase: 'run', unread: false, isToday: false }, true, false)
compactCase('窄版 + 更早空闲 → 仍缩略（没活儿就该省地方）', { phase: 'idle', unread: false, isToday: false }, true, true)
