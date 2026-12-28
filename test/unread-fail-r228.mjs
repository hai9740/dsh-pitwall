// R228 — 原版未读判定 + 插件状态动画：DSH completionFailed 必须走插件的「失败」相，不能用「已达成」动画
//
// 先生：「用原版的逻辑，但是动画要用插件的。现在插件里失败和等待等状态的动画都没有做，
//        有时候失败怎么能用达成的动画呢？这是不对的。」
// DSH 原版 SessionStatus.completionUnread 对失败/取消完成也是 true（另给 completionFailed=true）。
// phaseOf 只看 completionUnread 会把失败塞进「已达成」组、播鲸鱼循环 → 改为 completionFailed 先判 fail；
// wait 仍由 pendingInteraction 判（原版字段），各相由插件自己的 data-phase 动画负责。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.PITWALL_R228_PORT || 9179)
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const here = path.dirname(fileURLToPath(import.meta.url))
const CLIENT_PATH = process.env.PITWALL_CLIENT || path.join(here, '..', 'client.js')
const SRC = fs.readFileSync(CLIENT_PATH, 'utf8')
// 说明：以下 3 条为 token 级静态守卫（不按行精确匹配、不按区间切片，代码重排不应误报）：
// ① R228 守 phaseOf 仍把自身 completionFailed 排在 completionUnread 之前（行为由 f1/f2 用例覆盖）；
// ② R228/R278 守 kidFailedOf 仍认 state.failed/completionFailed（只用于 subCounts 的「x 败」，行为由 R278-2/R278-5 覆盖）；
// ③ R278 守 kidFailedOf 只在 subCounts 调用一次、livePhaseById 不聚合子失败且仍聚合子 wait/run——
//    livePhaseById 只影响 ack 清理时机，DOM 上没有可直接断言的信号，故保留这一条标识符级守卫。
check('R228 phaseOf 认 DSH 原版 completionFailed → fail', SRC.includes("status.completionFailed === true") && SRC.indexOf("status.completionFailed === true") < SRC.indexOf("status.completionUnread === true"))
check('R228/R278 子会话失败计数仍认 completionFailed（只用于 subCounts，不上浮父行）', SRC.includes('kst.completionFailed === true'))
const liveBlockStart = SRC.indexOf('const livePhaseById')
const liveBlockEnd = liveBlockStart >= 0 ? SRC.indexOf('const alertAckRef', liveBlockStart) : -1
const liveBlock = liveBlockEnd > liveBlockStart ? SRC.slice(liveBlockStart, liveBlockEnd) : ''
check('R278 静态守卫：kidFailedOf 只在 subCounts 调用一次；livePhaseById 不聚合子失败（无 kidsFail/completionFailed），仍聚合子 wait/run',
  (SRC.match(/kidFailedOf\(/g) || []).length === 1
    && SRC.indexOf('kidsFail') < 0
    && liveBlock !== '' && liveBlock.indexOf('completionFailed') < 0
    && liveBlock.indexOf('kidsRun') >= 0 && liveBlock.indexOf('kidsWait') >= 0)

const now = Date.now()
const ids = ['f1', 'f2', 'w1', 'r1']
const byId = {}
for (const id of ids) byId[id] = { id, title: 'R228 ' + id, cwd: 'D:/x', updatedAt: now - 300000, origin: 'user' }
const sessions = {}; for (const id of ids) sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
sessions.K7 = { total: 100, ctx: null, todos: null, events: null, phase: 'idle', failed: true }   // R278：子会话已停且 state.failed=true → 不上浮父行 fail（父 idle，只在 subCounts 显示「1 败」）
sessions.K10 = { total: 100, ctx: null, todos: null, events: null, phase: 'idle', failed: true }  // R277：子会话 running=true 时旧 state.failed 不得判失败
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 500, hour: 14, context: { viewport: { width: 760, height: 700 } },
  beforeMount: async (p) => {
    await p.evaluate(() => { localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', filter: 'all', showall: '1', skin: 'deepseek', fx: 'full' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([
      ['f1', { completionUnread: true, completionFailed: true }],
      ['f2', { completionUnread: true }],
      ['w1', { pendingInteraction: { kind: 'approval' } }],
      ['r1', { running: true }],
    ])), { ids, byId })
  },
})
await page.waitForTimeout(500)

const snap = await page.evaluate(() => {
  const row = (id) => document.querySelector('.dsh-pitwall-row[data-rowid="' + id + '"]')
  const st = (id) => { const r = row(id); if (!r) return null; const cs = getComputedStyle(r); return { phase: r.getAttribute('data-phase'), fail: r.getAttribute('data-fail'), done: r.getAttribute('data-done'), cls: r.className,
    sbarAnim: getComputedStyle(r.querySelector('.dsh-pitwall-sbar')).animationName || '', sbarAfterAnim: getComputedStyle(r.querySelector('.dsh-pitwall-sbar'), '::after').animationName || '',
    ttlAnim: getComputedStyle(r.querySelector('.dsh-pitwall-ttl')).animationName || '', dotPing: (r.querySelector('.dsh-pitwall-dot') || {}).getAttribute ? r.querySelector('.dsh-pitwall-dot').getAttribute('data-ping') : null } }
  const groups = [...document.querySelectorAll('.dsh-pitwall-group')].map((g) => ({ phase: g.getAttribute('data-phase'), count: g.getAttribute('data-count') }))
  return { f1: st('f1'), f2: st('f2'), w1: st('w1'), r1: st('r1'), groups,
    loopTotal: document.querySelectorAll('.bio-burst-loop').length,
    loopInF1: row('f1') ? row('f1').querySelectorAll('.bio-burst-loop').length : -1,
    unreadF1: row('f1') ? row('f1').querySelectorAll('.bio-unread').length : -1,
    unreadF2: row('f2') ? row('f2').querySelectorAll('.bio-unread').length : -1 }
})

check('R228 completionUnread+completionFailed → 失败相（不是已达成）', snap.f1 && snap.f1.phase === 'fail' && snap.f1.fail === '1' && snap.f1.done === null, JSON.stringify(snap.f1))
check('R228 普通 completionUnread → 仍是已达成', snap.f2 && snap.f2.phase === 'done' && snap.f2.done === '1', JSON.stringify(snap.f2))
check('R228 pendingInteraction → wait；running → run', snap.w1 && snap.w1.phase === 'wait' && snap.w1.dotPing === '1' && snap.r1 && snap.r1.phase === 'run', JSON.stringify({ w1: snap.w1, r1: snap.r1 }))
check('R228 失败不进已达成组：组里只有 f2 一条，另有 fail 组', !!snap.groups.find((g) => g.phase === 'fail' && g.count === '1') && !!snap.groups.find((g) => g.phase === 'done' && g.count === '1'), JSON.stringify(snap.groups))
check('R228 失败行没有达成鲸鱼循环/未读描边', snap.loopInF1 === 0 && snap.unreadF1 === 0 && snap.loopTotal === 1 && snap.unreadF2 === 1, JSON.stringify({ loopInF1: snap.loopInF1, unreadF1: snap.unreadF1, loopTotal: snap.loopTotal, unreadF2: snap.unreadF2 }))
check('R228 失败行用插件自己的失败动画（sbar pixel-blink / ttl glitch）', snap.f1.sbarAnim.includes('pixel-blink') || snap.f1.ttlAnim.includes('glitch'), JSON.stringify({ sbar: snap.f1.sbarAnim, ttl: snap.f1.ttlAnim }))
check('R228 等待行用插件自己的等待动画（sbar::after pixel-fill）', snap.w1.sbarAfterAnim.includes('pixel-fill') || snap.w1.sbarAnim.includes('pixel-fill'), JSON.stringify({ after: snap.w1.sbarAfterAnim, sbar: snap.w1.sbarAnim }))

// ── R277：父行聚合优先级 wait > run（自身或任一子在跑）> 自身 fail > done > idle ──
// ── R278：父行 fail 只来自父会话自身；子会话只贡献 wait / run，子失败不再上浮到父行 ──
// 背景：官方 completionFailed = 「上一轮失败且未读」的历史标记，不是当前失败；子智能体上一轮报错后被打断续跑时
// 仍为 true 且 running=true（R277 修：在跑优先）。官方默认会话列表只列主会话，点开父会话只会清父自己的
// completionFailed，子会话的 completionFailed 永远没机会被读掉 → 子失败不能上浮成父行失败（R278 修）。
// 子失败仍体现在子会话自己的行（展开可见）与父行 subCounts「x 败」里。
const pNow = Date.now()
const pIds = []
const pById = {}
const pStatus = {}
const addP = (id, status) => { pIds.push(id); pById[id] = { id, title: 'R277 父 ' + id, cwd: 'D:/r277', updatedAt: pNow - 60000, blank: false, origin: 'user' }; pStatus[id] = status || {} }
const addK = (id, parentId, status) => { pIds.push(id); pById[id] = { id, parentId, title: 'R277 子 ' + id, cwd: 'D:/r277', updatedAt: pNow - 30000, blank: false, origin: 'subagent' }; pStatus[id] = status || {} }
addP('P1', {}); addK('K1', 'P1', { running: true, completionUnread: true, completionFailed: true })
addP('P2', {}); addK('K2', 'P2', { running: false, completionUnread: true, completionFailed: true })
addP('P3', { running: true, completionFailed: true }); addK('K3', 'P3', { completionFailed: true })
addP('P4', { completionUnread: true, completionFailed: true }); addK('K4', 'P4', { running: true })
addP('P5', {}); addK('K5', 'P5', { pendingInteraction: { kind: 'approval' } }); addK('K5B', 'P5', { running: true })
addP('P6', {}); addK('K6', 'P6', { completionUnread: true })
addP('P7', {}); addK('K7', 'P7', {})
addP('P8', {}); addK('K8', 'P8', { running: true }); addK('K8B', 'P8', { completionUnread: true, completionFailed: true })
addP('P9', { completionUnread: true }); addK('K9', 'P9', { completionUnread: true })
addP('P10', {}); addK('K10', 'P10', { running: true, completionFailed: true })
addP('P11', {}); addK('K11', 'P11', { running: true, pendingInteraction: { kind: 'approval' } })
addP('P12', { completionUnread: true, completionFailed: true })
addP('P13', { completionUnread: true, completionFailed: true }); addK('K13', 'P13', { completionUnread: true, completionFailed: true })
const { ctx: ctx2, page: page2 } = await openBoard({
  browser, port: PORT, settle: 700, hour: 14, context: { viewport: { width: 760, height: 900 } },
  beforeMount: async (p) => {
    await p.evaluate((arg) => { localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', filter: 'all', showall: '1', skin: 'deepseek', fx: 'lite', demo: 'off' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const st = new Map(); for (const [id, raw] of Object.entries(arg.status)) st.set(id, Object.assign({}, raw))
      window.__set(arg.ids, arg.byId, st)
    }, { ids: pIds, byId: pById, status: pStatus })
  },
})
// 等 /state 载荷真正到齐再读：K7 的 state.failed 来自服务端 sessions 载荷，到齐的 UI 信号是 P7 的 sub 出现「1 败」。
// 不依赖 __stateMapDebug.keys（client 只保留前 5 个 key，夹具调整就会等不到）；也不 catch —— 超时直接判红，不静默退化。
await page2.waitForFunction(() => {
  const el = document.querySelector('.dsh-pitwall-row[data-rowid="P7"] .dsh-pitwall-sub')
  return el !== null && el.textContent.indexOf('1 败') >= 0
}, null, { timeout: 15000 })
await page2.waitForTimeout(200)
const readP = () => page2.evaluate(() => {
  const out = {}
  for (const el of document.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) {
    const id = el.getAttribute('data-rowid')
    const sub = el.querySelector('.dsh-pitwall-sub')
    out[id] = { phase: el.getAttribute('data-phase'), fail: el.getAttribute('data-fail'), done: el.getAttribute('data-done'), alert: el.getAttribute('data-alert'), failInner: el.querySelector('[data-phase="fail"]') !== null, text: el.textContent, sub: sub ? sub.textContent : '' }
  }
  const card = document.querySelector('.dsh-pitwall-card')
  return { rows: out, mode: card ? card.getAttribute('data-mode') : null }
})
const ps = await readP()
const pr = ps.rows
check('R277-1 父 idle + 子 {running:true, completionUnread:true, completionFailed:true} → 父行 run、无 fail、无 data-phase="fail"',
  pr.P1 && pr.P1.phase === 'run' && pr.P1.fail === null && pr.P1.failInner === false && ps.mode === 'full' && !pr.K1,
  JSON.stringify({ mode: ps.mode, P1: pr.P1, renderedIds: Object.keys(pr) }))
check('R278-2 子失败不上浮：子停+completionFailed、子 state.failed（未 running）→ 父行都 idle 不是 fail；父行仍显示子计数「1 败」；无跑/等/失败子 → idle；自身未读 → done',
  pr.P2 && pr.P2.phase === 'idle' && pr.P2.fail === null && /1\s*败/.test(pr.P2.sub) && pr.P2.alert === null
    && pr.P7 && pr.P7.phase === 'idle' && pr.P7.fail === null && pr.P7.alert === null
    && pr.P6 && pr.P6.phase === 'idle' && pr.P9 && pr.P9.phase === 'done',
  JSON.stringify({ P2: pr.P2, P7: pr.P7, P6: pr.P6, P9: pr.P9 }))
check('R278-3 父会话自身 completionFailed（未读）仍判 fail：单独 P12 与带停着失败子会话的 P13 都是 fail、data-fail=1；父被读掉后由动态段验证清除',
  pr.P12 && pr.P12.phase === 'fail' && pr.P12.fail === '1' && pr.P13 && pr.P13.phase === 'fail' && pr.P13.fail === '1',
  JSON.stringify({ P12: pr.P12, P13: pr.P13 }))
check('R277-3 自身在跑 + 子旧 completionFailed → run；自身 completionFailed + 子 running → run；两行都不再出现「失败」',
  pr.P3 && pr.P3.phase === 'run' && pr.P3.fail === null && pr.P3.failInner === false && pr.P3.text.indexOf('失败') < 0
    && pr.P4 && pr.P4.phase === 'run' && pr.P4.fail === null && pr.P4.failInner === false && pr.P4.text.indexOf('失败') < 0,
  JSON.stringify({ P3: pr.P3, P4: pr.P4 }))
check('R277-4 wait 仍最先：子在等+另一子在跑 → 父 wait；一子在跑+另一子旧失败 → run；子在跑+旧 state.failed → run；子在等且 running → wait',
  pr.P5 && pr.P5.phase === 'wait' && pr.P8 && pr.P8.phase === 'run' && pr.P10 && pr.P10.phase === 'run' && pr.P11 && pr.P11.phase === 'wait',
  JSON.stringify({ P5: pr.P5, P8: pr.P8, P10: pr.P10, P11: pr.P11 }))
check('R277-5 / R278-4 全表 fail 只有父自身失败的 P12 / P13（子失败不上浮）；子会话行默认不渲染',
  Object.keys(pr).filter((id) => pr[id].phase === 'fail').sort().join(',') === 'P12,P13'
    && Object.keys(pr).filter((id) => /^K/.test(id)).length === 0,
  JSON.stringify({ rendered: Object.keys(pr).sort(), fail: Object.keys(pr).filter((id) => pr[id].phase === 'fail').sort() }))
check('R278-5 subCounts「在跑不记败」：P10 子 {running:true, completionFailed:true} 只进「1 跑」不出现「1 败」；P8 一跑一停着失败 → 「1 跑·1 败」',
  /1\s*跑/.test(pr.P10.sub) && !/1\s*败/.test(pr.P10.sub) && /1\s*跑/.test(pr.P8.sub) && /1\s*败/.test(pr.P8.sub),
  JSON.stringify({ P10sub: pr.P10.sub, P8sub: pr.P8.sub }))
// 展开 P2 的子会话行：子会话自己仍是 fail（父行 idle 不影响子行自身相位）
await page2.evaluate(() => { const b = document.querySelector('.dsh-pitwall-row[data-rowid="P2"] .dsh-pitwall-kidbtn'); if (b) b.click() })
await page2.waitForTimeout(400)
const kidRows = await page2.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-kid')].map((el) => {
  const ttl = el.querySelector('.dsh-pitwall-kidttl')
  return { title: ttl ? ttl.textContent : '', phase: el.getAttribute('data-phase') }
}))
check('R278-6 子会话行自身仍是 fail：展开 P2 的子会话，K2（completionFailed、未跑）data-phase=fail；父行 P2 仍 idle',
  kidRows.some((r) => r.title.indexOf('K2') >= 0 && r.phase === 'fail') && pr.P2 && pr.P2.phase === 'idle',
  JSON.stringify({ kidRows, P2phase: pr.P2 && pr.P2.phase }))

// 动态流转：子 running+旧失败 → 完成 → 停且失败（父仍 idle，不上浮）→ 再 running+旧失败
// 以及：父自身旧失败 + 子停 → 父 fail → 官方标已读 → 清除 → 子再跑 → run；子 state.failed 停后不上浮；父自身被读后清除
const applyStatus = async (over) => {
  await page2.evaluate((arg) => {
    const st = new Map()
    for (const [id, raw] of Object.entries(arg.base)) st.set(id, Object.assign({}, raw))
    for (const [id, raw] of Object.entries(arg.over)) st.set(id, Object.assign({}, raw))
    window.__set(arg.ids, arg.byId, st)
  }, { base: pStatus, over, ids: pIds, byId: pById })
  await page2.waitForTimeout(450)
}
const pRow = async (id) => page2.evaluate((rid) => { const el = document.querySelector('.dsh-pitwall-body .dsh-pitwall-row[data-rowid="' + rid + '"]'); return el ? { phase: el.getAttribute('data-phase'), fail: el.getAttribute('data-fail') } : null }, id)
await applyStatus({ K1: { running: false, completionUnread: true } })
const d1 = await pRow('P1')
await applyStatus({ K1: { running: false, completionUnread: true, completionFailed: true } })
const d2 = await pRow('P1')
await applyStatus({ K1: { running: true, completionUnread: true, completionFailed: true }, K4: { running: false, completionUnread: true } })
const d3 = await pRow('P1')
const d4 = await pRow('P4')
await applyStatus({ K4: { running: false, completionUnread: true }, P4: { completionUnread: false, completionFailed: false } })
const d5 = await pRow('P4')
await applyStatus({ P4: { completionUnread: true, completionFailed: true }, P12: { completionUnread: false, completionFailed: false }, K10: { running: false } })
const d6 = await pRow('P4')
const d7 = await pRow('P12')
const d8 = await pRow('P10')
await applyStatus({ K1: { running: false, completionUnread: true } })
const d9 = await pRow('P1')
check('R277-6 / R278-7 动态流转：子跑+旧失败→完成父 idle；子停+completionFailed 父仍 idle（不上浮）；子再跑父 run；父自身旧失败+子停→fail；父被读掉→idle；子再跑→run；父被读掉→idle；子 state.failed 停后父 idle',
  d1 && d1.phase === 'idle' && d1.fail === null
    && d2 && d2.phase === 'idle' && d2.fail === null
    && d3 && d3.phase === 'run' && d3.fail === null
    && d4 && d4.phase === 'fail' && d4.fail === '1'
    && d5 && d5.phase === 'idle' && d5.fail === null
    && d6 && d6.phase === 'run' && d6.fail === null
    && d7 && d7.phase === 'idle' && d7.fail === null
    && d8 && d8.phase === 'idle' && d8.fail === null
    && d9 && d9.phase === 'idle' && d9.fail === null,
  JSON.stringify({ afterComplete: d1, afterStoppedFailed: d2, afterRunAgain: d3, P4ChildStopped: d4, P4AfterRead: d5, P4ChildRunningAgain: d6, P12AfterRead: d7, P10ChildStoppedStateFailed: d8, P1FinalComplete: d9 }))
// 对照 DSH 官方源码 sessionStatuses（@deepseek-ai/dsh-client-ui-workspace/src/client/rows/Rows.tsx）：
// pendingInteraction > running（自身 running；runningSubagentCount>0 也是 ongoing）> unread completion（failed→error 否则 done）> idle；
// completionFailed = completionUnread && record.failed（dsh-client-ui-session-status/src/client/status.ts），acknowledge 只作用于主视图选中的主会话。
check('R278-10 对照官方 sessionStatuses 顺序：主 completionFailed=true + 子 running → 父 run（P4）；主 completionFailed=true 且无子 running → 父 fail（P13 / d4）；点开主会话使 completionFailed=false → 立即不 fail（d5）',
  pr.P4 && pr.P4.phase === 'run' && pr.P13 && pr.P13.phase === 'fail'
    && d4 && d4.phase === 'fail' && d4.fail === '1'
    && d5 && d5.phase === 'idle' && d5.fail === null,
  JSON.stringify({ P4: pr.P4 && pr.P4.phase, P13: pr.P13 && pr.P13.phase, afterChildStopped: d4, afterParentRead: d5 }))
await ctx2.close()

// 窄版紧凑行：旧代码把 A 层「自身在跑 / 自身 completionFailed + 子在跑」两行标红「失败」，新口径都是「在跑」；
// R278：父自身正常、子停+completionFailed 时父行不再 fail（C_DONE 达成未读、C_BAD 空闲两行）
const cNow = Date.now()
const cIds = []
const cById = {}
const cStatus = {}
const addC = (id, parentId, status) => { cIds.push(id); cById[id] = parentId === null
  ? { id, title: 'R277 紧凑父 ' + id, cwd: 'D:/r277c', updatedAt: cNow - 60000, blank: false, origin: 'user' }
  : { id, parentId, title: 'R277 紧凑子 ' + id, cwd: 'D:/r277c', updatedAt: cNow - 30000, blank: false, origin: 'subagent' }; cStatus[id] = status }
addC('C_RUN', null, { running: true }); addC('CK_RUN', 'C_RUN', { running: true, completionUnread: true, completionFailed: true })
addC('C_SELF', null, { completionFailed: true }); addC('CK_SELF', 'C_SELF', { running: true })
addC('C_IDLE', null, {}); addC('CK_IDLE', 'C_IDLE', { running: true, completionUnread: true, completionFailed: true })
addC('C_BAD', null, {}); addC('CK_BAD', 'C_BAD', { running: false, completionUnread: true, completionFailed: true })
addC('C_DONE', null, { completionUnread: true }); addC('CK_DONE', 'C_DONE', { completionUnread: true, completionFailed: true })
addC('C_FAILA', null, { completionUnread: true, completionFailed: true }); addC('CK_FAILA', 'C_FAILA', { completionUnread: true })
const { ctx: ctx3, page: page3 } = await openBoard({
  browser, port: PORT, settle: 700, hour: 14, context: { viewport: { width: 760, height: 900 } },
  beforeMount: async (p) => {
    await p.evaluate((arg) => { localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'compact', filter: 'all', showall: '1', skin: 'deepseek', fx: 'lite', demo: 'off' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const st = new Map(); for (const [id, raw] of Object.entries(arg.status)) st.set(id, Object.assign({}, raw))
      window.__set(arg.ids, arg.byId, st)
    }, { ids: cIds, byId: cById, status: cStatus })
  },
})
await page3.waitForTimeout(500)
const cs = await page3.evaluate(() => {
  const out = {}
  for (const el of document.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) {
    const id = el.getAttribute('data-rowid')
    out[id] = { phase: el.getAttribute('data-phase'), fail: el.getAttribute('data-fail'), compact: el.getAttribute('data-compact'), text: el.textContent }
  }
  const card = document.querySelector('.dsh-pitwall-card')
  return { rows: out, mode: card ? card.getAttribute('data-mode') : null }
})
const cr = cs.rows
check('R277-7 窄版紧凑行：A 层「自身在跑+子在跑+旧失败」和「自身旧失败+子在跑」都显示 run、无「失败」字样；B 层父 idle+子在跑+旧失败也是 run',
  cs.mode === 'compact' && cr.C_RUN && cr.C_RUN.compact === null && cr.C_RUN.phase === 'run' && cr.C_RUN.fail === null && cr.C_RUN.text.indexOf('失败') < 0
    && cr.C_SELF && cr.C_SELF.compact === null && cr.C_SELF.phase === 'run' && cr.C_SELF.fail === null && cr.C_SELF.text.indexOf('失败') < 0
    && cr.C_IDLE && cr.C_IDLE.phase === 'run' && cr.C_IDLE.fail === null,
  JSON.stringify({ mode: cs.mode, C_RUN: cr.C_RUN, C_SELF: cr.C_SELF, C_IDLE: cr.C_IDLE }))
check('R278-8 窄版本 bug 复现：父自身正常（C_DONE 达成未读 / C_BAD 空闲）+ 子停且 completionFailed → 父行都不是 fail、无 data-fail、无「失败」字样；对照 C_FAILA（父自身未读失败）仍 fail 且 A 层真显示「失败」',
  cr.C_DONE && cr.C_DONE.phase === 'done' && cr.C_DONE.fail === null && cr.C_DONE.text.indexOf('失败') < 0
    && cr.C_BAD && cr.C_BAD.phase === 'idle' && cr.C_BAD.fail === null && cr.C_BAD.text.indexOf('失败') < 0
    && cr.C_FAILA && cr.C_FAILA.compact === null && cr.C_FAILA.phase === 'fail' && cr.C_FAILA.text.indexOf('失败') >= 0,
  JSON.stringify({ C_DONE: cr.C_DONE, C_BAD: cr.C_BAD, C_FAILA: cr.C_FAILA }))
await ctx3.close()

// 第 3 个 bug 的对照（窄版）：父自身 completionFailed 未读 → 窄版出现「失败」；官方把它标成已读（completionFailed/completionUnread→false）后消失
const oNow = Date.now()
const oIds = ['C_ONLY']
const oById = { C_ONLY: { id: 'C_ONLY', title: 'R278 窄版父 C_ONLY', cwd: 'D:/r278', updatedAt: oNow - 60000, blank: false, origin: 'user' } }
const oBase = { C_ONLY: { completionUnread: true, completionFailed: true } }
const { ctx: ctx4, page: page4 } = await openBoard({
  browser, port: PORT, settle: 700, hour: 14, context: { viewport: { width: 760, height: 900 } },
  beforeMount: async (p) => {
    await p.evaluate((arg) => { localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'compact', filter: 'all', showall: '1', skin: 'deepseek', fx: 'lite', demo: 'off' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const st = new Map(); for (const [id, raw] of Object.entries(arg.status)) st.set(id, Object.assign({}, raw))
      window.__set(arg.ids, arg.byId, st)
    }, { ids: oIds, byId: oById, status: oBase })
  },
})
await page4.waitForTimeout(500)
const oRead = () => page4.evaluate(() => { const el = document.querySelector('.dsh-pitwall-body .dsh-pitwall-row[data-rowid="C_ONLY"]')
  return el ? { phase: el.getAttribute('data-phase'), fail: el.getAttribute('data-fail'), text: el.textContent, compact: el.getAttribute('data-compact') } : null })
const o1 = await oRead()
await page4.evaluate((arg) => { const st = new Map([['C_ONLY', { completionUnread: false, completionFailed: false }]]); window.__set(arg.ids, arg.byId, st) }, { ids: oIds, byId: oById })
await page4.waitForTimeout(450)
const o2 = await oRead()
check('R278-9 窄版对照：父自身 completionFailed 未读且非当前 → 行 fail、data-fail=1、显示「失败」；官方标已读（completionFailed/completionUnread→false）→ 不再 fail、无 data-fail、无「失败」',
  o1 && o1.compact === null && o1.phase === 'fail' && o1.fail === '1' && o1.text.indexOf('失败') >= 0
    && o2 && o2.phase === 'idle' && o2.fail === null && o2.text.indexOf('失败') < 0,
  JSON.stringify({ before: o1, afterRead: o2 }))
await ctx4.close()

await ctx.close(); await browser.close(); await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
