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

const PORT = 9179
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const here = path.dirname(fileURLToPath(import.meta.url))
const CLIENT_PATH = process.env.PITWALL_CLIENT || path.join(here, '..', 'client.js')
const SRC = fs.readFileSync(CLIENT_PATH, 'utf8')
check('R228 phaseOf 认 DSH 原版 completionFailed → fail', SRC.includes("status.completionFailed === true") && SRC.indexOf("status.completionFailed === true") < SRC.indexOf("status.completionUnread === true"))
check('R228 子会话失败也认 completionFailed', SRC.includes('kst.completionFailed === true'))

const now = Date.now()
const ids = ['f1', 'f2', 'w1', 'r1']
const byId = {}
for (const id of ids) byId[id] = { id, title: 'R228 ' + id, cwd: 'D:/x', updatedAt: now - 300000, origin: 'user' }
const sessions = {}; for (const id of ids) sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
sessions.K7 = { total: 100, ctx: null, todos: null, events: null, phase: 'idle', failed: true }   // R277：子会话已停且 state.failed=true → 父仍 fail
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

// ── R277：父行聚合优先级 wait > run（自身或任一子在跑）> fail（自身或子失败且不在跑）> done > idle ──
// 背景：官方 completionFailed = 「上一轮失败且未读」的历史标记，不是当前失败；子智能体上一轮 429 后被打断续跑，
// completionFailed 仍为 true、同时 running=true。旧口径 wait > fail > run 把「旧失败+在跑」的子会话当失败，父行误标「失败」。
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
// 等 /state 载荷真正到齐（K7 的 state.failed 来自服务端 sessions 载荷）再读，避免把「还没拉到」误判成「不生效」
await page2.waitForFunction(() => window.__stateMapDebug && window.__stateMapDebug.size >= 6
  && Array.isArray(window.__stateMapDebug.keys) && window.__stateMapDebug.keys.indexOf('K7') >= 0, null, { timeout: 10000 }).catch(() => {})
await page2.waitForTimeout(300)
const readP = () => page2.evaluate(() => {
  const out = {}
  for (const el of document.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) {
    const id = el.getAttribute('data-rowid')
    out[id] = { phase: el.getAttribute('data-phase'), fail: el.getAttribute('data-fail'), done: el.getAttribute('data-done'), failInner: el.querySelector('[data-phase="fail"]') !== null, text: el.textContent }
  }
  const card = document.querySelector('.dsh-pitwall-card')
  return { rows: out, mode: card ? card.getAttribute('data-mode') : null }
})
const ps = await readP()
const pr = ps.rows
check('R277-1 父 idle + 子 {running:true, completionUnread:true, completionFailed:true} → 父行 run、无 fail、无 data-phase="fail"',
  pr.P1 && pr.P1.phase === 'run' && pr.P1.fail === null && pr.P1.failInner === false && ps.mode === 'full' && !pr.K1,
  JSON.stringify({ mode: ps.mode, P1: pr.P1, renderedIds: Object.keys(pr) }))
check('R277-2 反例守住：子 not running + completionFailed → 父 fail；子 state.failed（未 running）→ 父 fail；无跑/等/失败子 → 父 idle；自身未读 → 父 done',
  pr.P2 && pr.P2.phase === 'fail' && pr.P2.fail === '1' && pr.P7 && pr.P7.phase === 'fail' && pr.P7.fail === '1'
    && pr.P6 && pr.P6.phase === 'idle' && pr.P9 && pr.P9.phase === 'done',
  JSON.stringify({ P2: pr.P2, P7: pr.P7, P6: pr.P6, P9: pr.P9 }))
check('R277-3 自身在跑 + 子旧 completionFailed → run；自身 completionFailed + 子 running → run；两行都不再出现「失败」',
  pr.P3 && pr.P3.phase === 'run' && pr.P3.fail === null && pr.P3.failInner === false && pr.P3.text.indexOf('失败') < 0
    && pr.P4 && pr.P4.phase === 'run' && pr.P4.fail === null && pr.P4.failInner === false && pr.P4.text.indexOf('失败') < 0,
  JSON.stringify({ P3: pr.P3, P4: pr.P4 }))
check('R277-4 wait 仍最先：子在等+另一子在跑 → 父 wait；一子在跑+另一子旧失败 → run；子在跑+旧 state.failed → run；子在等且 running → wait',
  pr.P5 && pr.P5.phase === 'wait' && pr.P8 && pr.P8.phase === 'run' && pr.P10 && pr.P10.phase === 'run' && pr.P11 && pr.P11.phase === 'wait',
  JSON.stringify({ P5: pr.P5, P8: pr.P8, P10: pr.P10, P11: pr.P11 }))
check('R277-5 全表只有真正失败的 P2 / P7 是 fail；子会话行不渲染',
  Object.keys(pr).filter((id) => pr[id].phase === 'fail').sort().join(',') === 'P2,P7'
    && Object.keys(pr).filter((id) => /^K/.test(id)).length === 0,
  JSON.stringify({ rendered: Object.keys(pr).sort(), fail: Object.keys(pr).filter((id) => pr[id].phase === 'fail').sort() }))

// 动态流转：子 running+旧失败 → 完成 → 停且失败 → 再 running+旧失败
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
await applyStatus({ K1: { running: true, completionUnread: true, completionFailed: true }, K4: { running: false, completionUnread: true }, K10: { running: false } })
const d3 = await pRow('P1')
const d4 = await pRow('P4')
const d5 = await pRow('P10')
await applyStatus({ K1: { running: false, completionUnread: true }, K4: { running: true } })
const d6 = await pRow('P1')
const d7 = await pRow('P4')
check('R277-6 动态流转：子跑+旧失败→完成后父回 idle；→停且完成失败→父 fail；→再在跑+旧失败→父 run；子停时自身/子旧 state.failed 分别回到 fail；复原后正确',
  d1 && d1.phase === 'idle' && d1.fail === null
    && d2 && d2.phase === 'fail' && d2.fail === '1'
    && d3 && d3.phase === 'run' && d3.fail === null
    && d4 && d4.phase === 'fail' && d4.fail === '1'
    && d5 && d5.phase === 'fail' && d5.fail === '1'
    && d6 && d6.phase === 'idle' && d6.fail === null
    && d7 && d7.phase === 'run' && d7.fail === null,
  JSON.stringify({ afterComplete: d1, afterStoppedFailed: d2, afterRunAgain: d3, P4Stopped: d4, P10Stopped: d5, P1FinalComplete: d6, P4RunningAgain: d7 }))
await ctx2.close()

// 窄版紧凑行：旧代码把 A 层「自身在跑 / 自身 completionFailed + 子在跑」两行标红「失败」，新口径都是「在跑」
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
check('R277-8 窄版正反例：子停+旧失败仍 fail；A 层真失败行仍显示「失败」（证明上一条的「无失败字样」不是空断言）',
  cr.C_BAD && cr.C_BAD.phase === 'fail' && cr.C_BAD.fail === '1'
    && cr.C_FAILA && cr.C_FAILA.compact === null && cr.C_FAILA.phase === 'fail' && cr.C_FAILA.text.indexOf('失败') >= 0,
  JSON.stringify({ C_BAD: cr.C_BAD, C_FAILA: cr.C_FAILA }))
await ctx3.close()

await ctx.close(); await browser.close(); await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
