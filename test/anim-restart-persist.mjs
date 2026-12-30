// 达成与中断（失败 / 被中止·被打断）特殊动画记忆：跨重启持久保留 + 点看后持久消失 浏览器端到端测试
// 支持 PITWALL_ANIM_PORT 指定高端口（默认 9681）；截图仅写 %TEMP%（可用 PITWALL_ANIM_SHOTS 覆盖），不写仓库文件。
// 「重启」用关闭旧 BrowserContext、开启全新 BrowserContext 并注入此前 localStorage 快照模拟（Host reading 记录全归零），
// 另含同页面不刷新 Host reading 断流重连（readingReady true→false→true）场景。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = Number(process.env.PITWALL_ANIM_PORT || 9681)
const SHOT_DIR = process.env.PITWALL_ANIM_SHOTS || path.join(os.tmpdir(), 'pitwall-anim-shots')
fs.mkdirSync(SHOT_DIR, { recursive: true })

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail !== undefined && !ok ? '' : (ok && detail ? '  — ' + detail : ''))) }
  else { failed += 1; console.log('✗ ' + name + (detail !== undefined ? '  — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '')) }
}
const brief = (v) => { try { const s = JSON.stringify(v); return s.length > 260 ? s.slice(0, 260) + '…' : s } catch (_) { return String(v) } }

const UI_LS = {
  expanded: '1', hinted: '1', width: 'full', filter: 'all', showall: '1', skin: 'deepseek', fx: 'full', 'fx-manual': '1', demo: 'off',
}

const serverSessions = {}
const serverPayload = { sessions: serverSessions, totals: {}, archived: [] }
const server = await startServer(PORT, serverPayload)
const browser = await launch()

function mkById(ids, ageMs) {
  const now = Date.now()
  const byId = {}
  for (const id of ids) byId[id] = { id, title: '动画记忆测试 ' + id, cwd: 'D:/work/' + id, updatedAt: now - (ageMs || 120000), blank: false, origin: 'user' }
  return byId
}
function mkServerSessions(byId, verifyMap) {
  const out = {}
  for (const id of Object.keys(byId)) {
    out[id] = { total: 1200, failed: false, ctx: null, todos: null, events: null, phase: 'idle', title: byId[id].title, cwd: byId[id].cwd, verify: verifyMap && verifyMap[id] ? verifyMap[id] : null }
  }
  return out
}

// 注入官方 sessionStatus 桩：mark(id, unread)、readingReady HostObservable、reading.state snapshot store（{items, ready}）。
async function injectSim(p, cfg) {
  await p.evaluate((c) => {
    let ready = c.ready === true
    let items = Object.assign({}, c.items || {})
    const rSubs = new Set()
    const rrSubs = new Set()
    const markCalls = []
    const notifyReading = () => { Array.from(rSubs).forEach((f) => { try { f() } catch (_) {} }) }
    const notifyRr = () => { Array.from(rrSubs).forEach((f) => { try { f() } catch (_) {} }) }
    const svc = {
      mark: (id, unread) => {
        markCalls.push([id, unread === true])
        const st = window.__stubState
        const next = new Map(st.status || [])
        const cur = next.get(id) || {}
        next.set(id, Object.assign({}, cur, { completionUnread: unread === true, completionFailed: unread === true ? cur.completionFailed === true : false }))
        const rr = items[id] || { completedTurn: 0, readTurn: 0, manualUnread: false }
        const nextRr = unread
          ? Object.assign({}, rr, { manualUnread: true })
          : Object.assign({}, rr, { readTurn: Math.max(rr.readTurn || 0, rr.completedTurn || 0), manualUnread: false })
        items = Object.assign({}, items)
        items[id] = nextRr
        window.__set(st.sessions.ids, st.sessions.byId, next)
        notifyReading()
        return Promise.resolve()
      },
      readingReady: {
        getSnapshot: () => ready,
        subscribe: (fn) => { rrSubs.add(fn); return () => { rrSubs.delete(fn) } },
      },
      reading: {
        state: {
          getSnapshot: () => ({ items: items, ready: ready }),
          subscribe: (fn) => { rSubs.add(fn); return () => { rSubs.delete(fn) } },
        },
      },
    }
    if (window.uiSessionStub) window.uiSessionStub.sessionStatus = svc
    else if (window.sessionStatusStub) window.sessionStatusStub = svc
    let tick = 0
    window.__sim = {
      setReady: (v) => { ready = v === true; notifyRr(); notifyReading() },
      setItems: (next) => { items = next || {}; notifyReading() },
      items: () => items,
      setStatus: (obj) => { const st = window.__stubState; window.__set(st.sessions.ids, st.sessions.byId, new Map(Object.entries(obj || {}))) },
      forceRender: () => { tick += 1; const st = window.__stubState; const next = new Map(st.status || []); next.set('__anim_tick_' + tick, { completionUnread: false }); window.__set(st.sessions.ids, st.sessions.byId, next) },
      calls: () => markCalls.slice(),
      subCount: () => rSubs.size + rrSubs.size,
    }
  }, cfg)
}

async function openPhase(opts) {
  const opened = await openBoard({
    browser, port: PORT, settle: opts.settle || 550, hour: 14,
    context: { viewport: { width: 1100, height: 860 }, locale: 'zh-CN' },
    beforeMount: async (p) => {
      await injectSim(p, { ready: opts.ready, items: opts.items })
      await p.evaluate((arg) => {
        if (arg.ls) {
          for (let i = localStorage.length - 1; i >= 0; i -= 1) localStorage.removeItem(localStorage.key(i))
          for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem(k, v)
        } else {
          localStorage.clear()
        }
        for (const [k, v] of Object.entries(arg.ui)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        if (arg.preLs) for (const [k, v] of Object.entries(arg.preLs)) localStorage.setItem(k, v)
        window.__current = arg.currentId
        window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status)))
      }, { ls: opts.ls || null, ui: UI_LS, preLs: opts.preLs || null, currentId: opts.currentId, ids: opts.ids, byId: opts.byId, status: opts.status })
    },
  })
  return opened
}

const dumpLs = (page) => page.evaluate(() => {
  const o = {}
  for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i); o[k] = localStorage.getItem(k) }
  return o
})

const readAnimLs = (page) => page.evaluate(() => {
  const raw = localStorage.getItem('dsh-pitwall:anim-unread')
  if (!raw) return {}
  try { const o = JSON.parse(raw); return o && o.map && typeof o.map === 'object' ? o.map : {} } catch (_) { return {} }
})

const rowSel = (id) => '.dsh-pitwall-body .dsh-pitwall-row[data-rowid="' + id + '"]'

function snapPageFn(ids) {
  const row = (id) => document.querySelector('.dsh-pitwall-body .dsh-pitwall-row[data-rowid="' + id + '"]')
  const info = (id) => {
    const el = row(id)
    if (!el) return null
    const q = (s) => el.querySelector(s)
    const sub = q('.dsh-pitwall-sub')
    const sbar = q('.dsh-pitwall-sbar')
    return {
      phase: el.getAttribute('data-phase'), fail: el.getAttribute('data-fail'), done: el.getAttribute('data-done'),
      fresh: el.getAttribute('data-fresh'), cur: el.getAttribute('data-cur'), alert: el.getAttribute('data-alert'),
      unreadDot: !!q('.bio-unread'), loop: !!q('.bio-burst-loop'), ultra: !!q('.bio-ultra'), clear: !!q('.bio-clear'),
      burst: q('.bio-burst:not(.bio-burst-loop)') !== null, rowalert: !!q('.dsh-pitwall-rowalert'),
      sub: sub ? sub.textContent : '', text: el.textContent, compact: el.getAttribute('data-compact'),
      h: +el.getBoundingClientRect().height.toFixed(1),
      sbarAnim: sbar ? getComputedStyle(sbar).animationName : '',
      anims: el.getAnimations({ subtree: true }).length,
    }
  }
  const out = { rows: {}, cardMode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null }
  for (const id of ids) out.rows[id] = info(id)
  let rules = -1
  try {
    const sheet = Array.from(document.styleSheets).find((s) => { try { return Array.from(s.cssRules || []).some((r) => String(r.cssText).indexOf('dsh-pitwall') >= 0) } catch (_) { return false } })
    rules = sheet ? sheet.cssRules.length : -1
  } catch (_) {}
  out.rules = rules
  return out
}
const snapPage = (page, ids) => page.evaluate(snapPageFn, ids)

let ctx
try {
  // ═══════════════════════════════════════════════════════════════════════
  // 场景 1：达成 S1 跨重启 + isCurrent 冷启动不误删 + K3 旧 ack 不压恢复提醒 +
  //         庆祝重播挂载且 data-fresh 不变 + CSS 998（R301 拖动期暂停动画 1 条） + 官方侧栏已读（信号 A）清除 + 再重启不复活
  // ═══════════════════════════════════════════════════════════════════════
  const s1Ids = ['S1', 'R0']
  const s1ById = mkById(s1Ids, 120000) // updatedAt 2 分钟前（>90s，不走原生 doneFresh）
  const s1Srv1 = mkServerSessions(s1ById, null)
  Object.assign(serverSessions, s1Srv1)

  const p1 = await openPhase({
    byId: s1ById, ids: s1Ids, currentId: 'R0', ready: true,
    items: { S1: { completedTurn: 3, readTurn: 0, manualUnread: false } },
    status: { S1: { completionUnread: true }, R0: { running: true } },
    // 预置一条旧 done ack，专门验证重启恢复后 K3 会把它清掉、不压住恢复提醒
    preLs: { 'dsh-pitwall:alert-ack': JSON.stringify({ v: 1, list: ['done|S1'] }) },
  })
  ctx = p1.ctx
  await p1.page.waitForTimeout(500)
  const s1Live = await snapPage(p1.page, s1Ids)
  const s1LiveLs = await readAnimLs(p1.page)
  check('S1-1 重启前官方未读达成：S1 为 data-phase=done、有未读视觉层、localStorage 动画记忆已记录 S1（k=done, turn=3）',
    s1Live.rows.S1 && s1Live.rows.S1.phase === 'done' && (s1Live.rows.S1.unreadDot || s1Live.rows.S1.loop) && s1LiveLs.S1 && s1LiveLs.S1.k === 'done' && s1LiveLs.S1.turn === 3,
    brief({ phase: s1Live.rows.S1 && s1Live.rows.S1.phase, ls: s1LiveLs.S1 }))

  // ── 模拟重启：关闭 context，新建 context 注入原 localStorage；官方 unread 全 false、reading 空、readingReady 先 false 后 true，S1 为主视图 isCurrent ──
  const ls1 = await dumpLs(p1.page)
  await ctx.close(); ctx = null
  const s1Srv2 = mkServerSessions(s1ById, { S1: null, R0: null }) // state 不带 verify
  Object.keys(serverSessions).forEach((k) => delete serverSessions[k])
  Object.assign(serverSessions, s1Srv2)

  const p2 = await openPhase({
    byId: s1ById, ids: s1Ids, ls: ls1, currentId: 'S1', ready: false, items: {},
    status: { S1: { completionUnread: false, completionFailed: false }, R0: { running: true } },
  })
  ctx = p2.ctx
  await p2.page.waitForTimeout(350)
  const s1Cold = await snapPage(p2.page, s1Ids)
  const s1ColdLs = await readAnimLs(p2.page)
  check('S1-2 重启后 readingReady=false 首段：S1 虽为 isCurrent 主视图仍已从本地记忆恢复 data-phase=done，记忆未被 isCurrent 误删',
    s1Cold.rows.S1 && s1Cold.rows.S1.phase === 'done' && s1Cold.rows.S1.cur === '1' && s1ColdLs.S1 && s1ColdLs.S1.k === 'done',
    brief({ phase: s1Cold.rows.S1 && s1Cold.rows.S1.phase, cur: s1Cold.rows.S1 && s1Cold.rows.S1.cur, lsKeys: Object.keys(s1ColdLs) }))

  await p2.page.evaluate(() => { window.__sim.setReady(true); window.__sim.setItems({}) })
  await p2.page.waitForTimeout(650)
  const s1Rest = await snapPage(p2.page, s1Ids)
  const s1RestLs = await readAnimLs(p2.page)
  const ackAfterK3 = await p2.page.evaluate(() => localStorage.getItem('dsh-pitwall:alert-ack'))
  check('S1-3 重启后 readingReady=true（官方 unread 仍全 false、reading 空）：S1 持续 data-phase=done、.bio-unread 与 data-alert=done/.rowalert 提醒都在（旧 alert-ack 已被 K3 清掉）',
    s1Rest.rows.S1 && s1Rest.rows.S1.phase === 'done' && s1Rest.rows.S1.unreadDot && s1Rest.rows.S1.alert === 'done' && s1Rest.rows.S1.rowalert && (!ackAfterK3 || ackAfterK3.indexOf('done|S1') < 0) && s1RestLs.S1 !== undefined,
    brief({ s1: s1Rest.rows.S1, ack: ackAfterK3 }))
  check('S1-4 开场庆祝重播 DOM（.bio-clear/.bio-ultra/.bio-burst）挂载、超 90s 恢复行 data-fresh 保持 null、CSS 规则总数仍 998（R301）',
    s1Rest.rows.S1 && s1Rest.rows.S1.ultra && s1Rest.rows.S1.clear && s1Rest.rows.S1.burst && s1Rest.rows.S1.fresh === null && s1Rest.rules === 998,
    brief({ fresh: s1Rest.rows.S1 && s1Rest.rows.S1.fresh, ultra: s1Rest.rows.S1 && s1Rest.rows.S1.ultra, rules: s1Rest.rules }))
  await p2.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '01-s1-restored-after-restart.png') })

  // 模拟官方侧栏点开 S1（acknowledge：readingItems.S1 更新为 readTurn>=completedTurn 且 manualUnread=false）
  await p2.page.evaluate(() => {
    window.__sim.setItems({ S1: { completedTurn: 3, readTurn: 3, manualUnread: false } })
    window.__sim.setStatus({ S1: { completionUnread: false, completionFailed: false }, R0: { running: true } })
    window.__sim.forceRender()
  })
  await p2.page.waitForTimeout(600)
  const s1AfterRead = await snapPage(p2.page, s1Ids)
  const s1AfterReadLs = await readAnimLs(p2.page)
  check('S1-5 官方侧栏点开已读（信号 A：readingItems 确认已读）后：S1 动画/提醒/庆祝层立即消失、localStorage 无 S1 记录',
    s1AfterRead.rows.S1 && s1AfterRead.rows.S1.phase === 'idle' && !s1AfterRead.rows.S1.unreadDot && !s1AfterRead.rows.S1.ultra && s1AfterRead.rows.S1.alert === null && s1AfterReadLs.S1 === undefined,
    brief({ phase: s1AfterRead.rows.S1 && s1AfterRead.rows.S1.phase, lsKeys: Object.keys(s1AfterReadLs) }))
  const ls1Read = await dumpLs(p2.page)
  await ctx.close(); ctx = null

  // ── 再次重启（第 3 次挂载）验证已读后永不复活 ──
  const p3 = await openPhase({
    byId: s1ById, ids: s1Ids, ls: ls1Read, currentId: 'S1', ready: true, items: {},
    status: { S1: { completionUnread: false }, R0: { running: true } },
  })
  ctx = p3.ctx
  await p3.page.waitForTimeout(600)
  const s1Again = await snapPage(p3.page, s1Ids)
  const s1AgainLs = await readAnimLs(p3.page)
  check('S1-6 已读后再次重启：S1 不再恢复（data-phase=idle、无动画/提醒、localStorage 无 S1）',
    s1Again.rows.S1 && s1Again.rows.S1.phase === 'idle' && !s1Again.rows.S1.unreadDot && s1Again.rows.S1.alert === null && s1AgainLs.S1 === undefined,
    brief({ phase: s1Again.rows.S1 && s1Again.rows.S1.phase }))
  await ctx.close(); ctx = null

  // ═══════════════════════════════════════════════════════════════════════
  // 场景 2：同页面（不刷新）Host reading 服务重连：readingReady 短暂 false 再 true，
  //         官方 completionUnread 全部塌陷 false → 本地记忆不删、动画仍恢复
  // ═══════════════════════════════════════════════════════════════════════
  const rIds = ['L1', 'R0']
  const rById = mkById(rIds, 150000)
  Object.keys(serverSessions).forEach((k) => delete serverSessions[k])
  Object.assign(serverSessions, mkServerSessions(rById, { L1: null }))
  const rc = await openPhase({
    byId: rById, ids: rIds, currentId: 'R0', ready: true,
    items: { L1: { completedTurn: 2, readTurn: 0, manualUnread: false } },
    status: { L1: { completionUnread: true }, R0: { running: true } },
  })
  ctx = rc.ctx
  await rc.page.waitForTimeout(450)
  const rBefore = await readAnimLs(rc.page)
  // Host 重启断流：readingReady=false，官方 completionUnread 塌陷 false，readingItems 清空
  await rc.page.evaluate(() => {
    window.__sim.setReady(false)
    window.__sim.setItems({})
    window.__sim.setStatus({ L1: { completionUnread: false, completionFailed: false }, R0: { running: true } })
  })
  await rc.page.waitForTimeout(450)
  const rDuring = await snapPage(rc.page, rIds)
  await rc.page.evaluate(() => { window.__sim.setReady(true) }) // 新 Host baseline ready，但旧历史 turn 未读记录已随 Host 重启归零
  await rc.page.waitForTimeout(600)
  const rAfter = await snapPage(rc.page, rIds)
  const rAfterLs = await readAnimLs(rc.page)
  check('S2-1 同页断流重连（readingReady true→false→true、completionUnread 全变 false）：L1 本地记忆未被删且全程恢复 data-phase=done',
    rBefore.L1 && rDuring.rows.L1 && rDuring.rows.L1.phase === 'done' && rAfter.rows.L1 && rAfter.rows.L1.phase === 'done' && rAfterLs.L1 !== undefined,
    brief({ before: !!rBefore.L1, duringPhase: rDuring.rows.L1 && rDuring.rows.L1.phase, afterPhase: rAfter.rows.L1 && rAfter.rows.L1.phase, afterLs: rAfterLs.L1 }))
  // 重连后用户真正点开已读（官方 readingItems 记录 readTurn 到位）→ 仍能正常清除
  await rc.page.evaluate(() => {
    window.__sim.setItems({ L1: { completedTurn: 2, readTurn: 2, manualUnread: false } })
    window.__sim.forceRender()
  })
  await rc.page.waitForTimeout(450)
  const rReadLs = await readAnimLs(rc.page)
  const rReadSnap = await snapPage(rc.page, rIds)
  check('S2-2 断流重连恢复后的会话，随后官方 readingItems 确认已读仍能正常清除记忆与动画',
    rReadLs.L1 === undefined && rReadSnap.rows.L1 && rReadSnap.rows.L1.phase === 'idle',
    brief({ phase: rReadSnap.rows.L1 && rReadSnap.rows.L1.phase, lsKeys: Object.keys(rReadLs) }))
  await ctx.close(); ctx = null

  // ═══════════════════════════════════════════════════════════════════════
  // 场景 3：中断双覆盖 F1(fail) / B1(abort) 跨重启恢复 + 打开失败保留 + 看板点行成功清除 +
  //         dismissed 锁（openRow 后官方 unread 仍 true 不重写）+ 再重启 B1 不复活 F1 仍在
  // ═══════════════════════════════════════════════════════════════════════
  const mIds = ['F1', 'B1', 'L1', 'R0']
  const mById = mkById(mIds, 300000) // 5 分钟前（>90s）
  Object.keys(serverSessions).forEach((k) => delete serverSessions[k])
  Object.assign(serverSessions, mkServerSessions(mById, { F1: { lastEnd: 'error' }, B1: { lastEnd: 'aborted' }, L1: null }))

  const m1 = await openPhase({
    byId: mById, ids: mIds, currentId: 'R0', ready: true,
    items: { F1: { completedTurn: 5, readTurn: 2, manualUnread: false }, B1: { completedTurn: 2, readTurn: 0, manualUnread: false } },
    status: { F1: { completionUnread: true, completionFailed: true }, B1: { completionUnread: true }, L1: { completionUnread: true }, R0: { running: true } },
  })
  ctx = m1.ctx
  // 等 B1 的 /state verify.lastEnd='aborted' 真正进入 stateMap（行副行先出现「被中止」）再断言落盘 k
  await m1.page.waitForFunction(() => {
    const el = document.querySelector('.dsh-pitwall-body .dsh-pitwall-row[data-rowid="B1"]')
    return el !== null && el.textContent.indexOf('被中止') >= 0
  }, null, { timeout: 10000 }).catch(() => {})
  await m1.page.waitForTimeout(500)
  const m1Ls = await readAnimLs(m1.page)
  check('S3-1 中断双覆盖进入时写入本地表：F1 记为 k=fail，B1（lastEnd=aborted）记为 k=abort 且 v=aborted',
    m1Ls.F1 && m1Ls.F1.k === 'fail' && m1Ls.B1 && m1Ls.B1.k === 'abort' && m1Ls.B1.v === 'aborted' && m1Ls.L1 && m1Ls.L1.k === 'done',
    brief({ F1: m1Ls.F1, B1: m1Ls.B1 }))

  const mLs1 = await dumpLs(m1.page)
  await ctx.close(); ctx = null
  // 重启：官方 unread 全 false、state 不带 verify（模拟超 2h 扫不到 verify）、updatedAt 超 90s
  Object.keys(serverSessions).forEach((k) => delete serverSessions[k])
  Object.assign(serverSessions, mkServerSessions(mById, { F1: null, B1: null, L1: null }))

  const m2 = await openPhase({
    byId: mById, ids: mIds, ls: mLs1, currentId: 'R0', ready: false, items: {},
    status: { F1: { completionUnread: false, completionFailed: false }, B1: { completionUnread: false, completionFailed: false }, L1: { completionUnread: false }, R0: { running: true } },
  })
  ctx = m2.ctx
  await m2.page.waitForTimeout(400)
  await m2.page.evaluate(() => window.__sim.setReady(true))
  await m2.page.waitForTimeout(700)
  const m2Snap = await snapPage(m2.page, mIds)
  check('S3-2 重启恢复失败 F1：data-phase=fail、data-fail=1、提醒在，失败样式动画（pixel-blink/failflash/glitch 之一）生效',
    m2Snap.rows.F1 && m2Snap.rows.F1.phase === 'fail' && m2Snap.rows.F1.fail === '1' && (m2Snap.rows.F1.alert === 'fail' || m2Snap.rows.F1.rowalert)
      && (m2Snap.rows.F1.sbarAnim.indexOf('pixel-blink') >= 0 || m2Snap.rows.F1.anims > 0),
    brief({ F1: m2Snap.rows.F1 }))
  check('S3-3 重启恢复被中止 B1：data-phase=done、.bio-unread 在、副行/文案含「被中止」（verify 为 null 也补出）、庆祝重播挂载且 data-fresh=null',
    m2Snap.rows.B1 && m2Snap.rows.B1.phase === 'done' && m2Snap.rows.B1.unreadDot && m2Snap.rows.B1.sub.indexOf('被中止') >= 0
      && m2Snap.rows.B1.ultra && m2Snap.rows.B1.fresh === null,
    brief({ B1: m2Snap.rows.B1 }))
  await m2.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '02-f1-b1-restored-after-restart.png') })

  // 负面对照：F1 点击时 openSession 抛错（插件 openSession 包装器捕获后返回 false）→ 打开失败不删动画与记录
  await m2.page.evaluate(() => {
    const el = document.querySelector('.dsh-pitwall-node') || document.querySelector('.dsh-pitwall-card')
    const fk = Object.keys(el).find((k) => k.indexOf('__reactFiber$') === 0 || k.indexOf('__reactInternalInstance$') === 0)
    let f = fk ? el[fk] : null
    while (f && !(f.memoizedProps && f.memoizedProps.services && typeof f.memoizedProps.services.get === 'function')) f = f.return
    const services = f ? f.memoizedProps.services : null
    if (services) {
      window.__origServicesGet = services.get
      window.__failOpenIds = { F1: true }
      services.get = function (name) {
        if (name === 'uiWorkspace') {
          const origSvc = window.__origServicesGet.call(services, name)
          return { openSession: function (id) { if (window.__failOpenIds && window.__failOpenIds[id]) throw new Error('simulated open failure'); return origSvc.openSession(id) } }
        }
        return window.__origServicesGet.call(services, name)
      }
    }
  })
  await m2.page.click(rowSel('F1'))
  await m2.page.waitForTimeout(400)
  const f1FailLs = await readAnimLs(m2.page)
  const f1FailSnap = await snapPage(m2.page, ['F1'])
  check('S3-4 负面对照：点击 F1 但 openSession 失败（抛错返回 false）→ F1 动画（data-phase=fail）与本地记录都保留',
    f1FailLs.F1 !== undefined && f1FailSnap.rows.F1 && f1FailSnap.rows.F1.phase === 'fail',
    brief({ lsHasF1: !!f1FailLs.F1, phase: f1FailSnap.rows.F1 && f1FailSnap.rows.F1.phase }))
  await m2.page.evaluate(() => { window.__failOpenIds = {} })

  // 正面对照：看板点击 B1 行（openSession 成功）→ B1 动画消失、记录被删
  await m2.page.click(rowSel('B1'))
  await m2.page.waitForTimeout(450)
  const b1AfterClickLs = await readAnimLs(m2.page)
  const b1AfterClickSnap = await snapPage(m2.page, ['B1', 'F1'])
  const openedB1 = await m2.page.evaluate(() => (window.__opened || []).indexOf('B1') >= 0)
  check('S3-5 看板点击 B1 行成功（openSession 被调）→ B1 动画消失（data-phase=idle、无 .bio-unread、无「被中止」副行）、本地记录去掉 B1 而保留 F1',
    openedB1 && b1AfterClickLs.B1 === undefined && b1AfterClickLs.F1 !== undefined && b1AfterClickSnap.rows.B1 && b1AfterClickSnap.rows.B1.phase === 'idle' && !b1AfterClickSnap.rows.B1.unreadDot && b1AfterClickSnap.rows.B1.sub.indexOf('被中止') < 0,
    brief({ openedB1, B1: b1AfterClickSnap.rows.B1, lsKeys: Object.keys(b1AfterClickLs) }))

  // 跨窗口 storage 同步 + dismissed 防 ack 延迟复活锁：
  // 先通过 storage 事件写入 turn=1 的 F1 记忆（正向证明 storage 监听生效使 F1 恢复 fail）；
  // 再 openRow 点 F1 清除（__failOpenIds 已清空，openSession 成功），紧接着模拟 ack 延迟（同轮 completedTurn=1、completionUnread 回 true）→ dismissed 必须挡住重写。
  await m2.page.evaluate(() => {
    const raw = { v: 1, map: { F1: { k: 'fail', at: Date.now(), turn: 1 } } }
    localStorage.setItem('dsh-pitwall:anim-unread', JSON.stringify(raw))
    window.dispatchEvent(new StorageEvent('storage', { key: 'dsh-pitwall:anim-unread', newValue: JSON.stringify(raw) }))
  })
  await m2.page.waitForTimeout(450)
  const storageSnap = await snapPage(m2.page, ['F1'])
  const storageLs = await readAnimLs(m2.page)
  await m2.page.click(rowSel('F1'))
  await m2.page.waitForTimeout(300)
  await m2.page.evaluate(() => {
    window.__sim.setItems({ F1: { completedTurn: 1, readTurn: 0, manualUnread: false } })
    window.__sim.setStatus({ F1: { completionUnread: true, completionFailed: true }, B1: { completionUnread: false }, L1: { completionUnread: false }, R0: { running: true } })
  })
  await m2.page.waitForTimeout(800)
  const dismissedLs = await readAnimLs(m2.page)
  check('S3-6 storage 跨窗口同步与 dismissed 锁：storage 事件写入 F1 后看板立即恢复 fail；openRow 清除后同轮 completionUnread 延迟仍为 true 也不重记本地表',
    storageLs.F1 !== undefined && storageSnap.rows.F1 && storageSnap.rows.F1.phase === 'fail' && dismissedLs.F1 === undefined,
    brief({ storagePhase: storageSnap.rows.F1 && storageSnap.rows.F1.phase, afterLsKeys: Object.keys(dismissedLs) }))

  // 新一轮完成（completedTurn=2 > dismissed 1）且官方 completionUnread=true 时 F1 重新入表；保持未读状态立即关闭 context 进入下一次重启
  await m2.page.evaluate(() => {
    window.__sim.setItems({ F1: { completedTurn: 2, readTurn: 0, manualUnread: false } })
    window.__sim.setStatus({ F1: { completionUnread: true, completionFailed: true }, B1: { completionUnread: false }, L1: { completionUnread: false }, R0: { running: true } })
  })
  await m2.page.waitForTimeout(600)
  const mBeforeRebootLs = await readAnimLs(m2.page)
  const mLs2 = await dumpLs(m2.page)
  await ctx.close(); ctx = null

  const m3 = await openPhase({
    byId: mById, ids: mIds, ls: mLs2, currentId: 'R0', ready: true, items: {},
    status: { F1: { completionUnread: false, completionFailed: false }, B1: { completionUnread: false, completionFailed: false }, L1: { completionUnread: false }, R0: { running: true } },
  })
  ctx = m3.ctx
  await m3.page.waitForTimeout(650)
  const m3Snap = await snapPage(m3.page, mIds)
  const m3Ls = await readAnimLs(m3.page)
  check('S3-7 再重启一次：B1 不复活（idle、无未读层、无「被中止」），F1 仍在（恢复 fail 且本地记录仍在）',
    mBeforeRebootLs.F1 !== undefined && mBeforeRebootLs.B1 === undefined
      && m3Snap.rows.B1 && m3Snap.rows.B1.phase === 'idle' && !m3Snap.rows.B1.unreadDot && m3Snap.rows.B1.sub.indexOf('被中止') < 0
      && m3Snap.rows.F1 && m3Snap.rows.F1.phase === 'fail' && m3Ls.F1 !== undefined,
    brief({ B1: m3Snap.rows.B1 && m3Snap.rows.B1.phase, F1: m3Snap.rows.F1 && m3Snap.rows.F1.phase }))

  // ═══════════════════════════════════════════════════════════════════════
  // 场景 4：右键菜单对恢复 F1 显示「标为已读」→ 点击调 markSessions 清除 →
  //         再右键「标为未读」解除 dismissed 恢复记忆 → 再重启验证
  // ═══════════════════════════════════════════════════════════════════════
  await contextMenu(m3.page.locator(rowSel('F1')), { timeout: 6000 })
  await m3.page.waitForTimeout(350)
  const menuInfo = await m3.page.evaluate(() => {
    const m = document.querySelector('.dsh-pitwall-menu')
    if (!m) return { open: false, texts: [] }
    return { open: true, texts: Array.from(m.querySelectorAll('button[role="menuitem"]')).map((b) => (b.textContent || '').trim()) }
  })
  check('S4-1 本地记忆恢复行（官方 completionUnread=false）右键菜单显示「标为已读」（说明 menuRowUnread 已并入本地记忆）',
    menuInfo.open && menuInfo.texts.indexOf('标为已读') >= 0,
    brief(menuInfo))
  await m3.page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('.dsh-pitwall-menu button[role="menuitem"]')).find((x) => (x.textContent || '').trim() === '标为已读')
    if (b) b.click()
  })
  await m3.page.waitForTimeout(500)
  const m4Ls = await readAnimLs(m3.page)
  const m4Snap = await snapPage(m3.page, ['F1'])
  const callsAfterRead = await m3.page.evaluate(() => window.__sim.calls())
  check('S4-2 右键点「标为已读」走 markSessions(id,false)（svc.mark 收到 F1,false）→ F1 动画/提醒消失、本地记录被清',
    callsAfterRead.some((c) => c[0] === 'F1' && c[1] === false) && m4Ls.F1 === undefined && m4Snap.rows.F1 && m4Snap.rows.F1.phase === 'idle' && m4Snap.rows.F1.alert === null,
    brief({ calls: callsAfterRead, phase: m4Snap.rows.F1 && m4Snap.rows.F1.phase, lsKeys: Object.keys(m4Ls) }))

  // 手动「标为未读」解除 dismissed 锁：F1 清除时 turn 已是 2，同 turn 再标未读也应能重新记录
  await contextMenu(m3.page.locator(rowSel('F1')), { timeout: 6000 })
  await m3.page.waitForTimeout(300)
  await m3.page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('.dsh-pitwall-menu button[role="menuitem"]')).find((x) => (x.textContent || '').trim().indexOf('标为未读') >= 0)
    if (b) b.click()
  })
  await m3.page.waitForTimeout(550)
  const m5Ls = await readAnimLs(m3.page)
  const m5Snap = await snapPage(m3.page, ['F1'])
  check('S4-3 右键「标为未读」（markSessions(id,true)）清除 dismissed 锁：F1 重新被持久记录且恢复未读态（可再次被记忆）',
    m5Ls.F1 !== undefined && m5Snap.rows.F1 && (m5Snap.rows.F1.phase === 'done' || m5Snap.rows.F1.phase === 'fail'),
    brief({ ls: m5Ls.F1, phase: m5Snap.rows.F1 && m5Snap.rows.F1.phase }))
  await ctx.close(); ctx = null

  // ═══════════════════════════════════════════════════════════════════════
  // 场景 5：旧 pending-done 一次性迁移端到端 + 「一键已完成」gack 走 markSessions 清掉恢复的 done 行 + 已读重启不复活
  // ═══════════════════════════════════════════════════════════════════════
  const gIds = ['M1', 'R0']
  const gById = mkById(gIds, 400000)
  Object.keys(serverSessions).forEach((k) => delete serverSessions[k])
  Object.assign(serverSessions, mkServerSessions(gById, { M1: null }))
  const nowG = Date.now()
  const g5 = await openPhase({
    byId: gById, ids: gIds, currentId: 'R0', ready: true, items: {},
    status: { M1: { completionUnread: false }, R0: { running: true } },
    preLs: { 'dsh-pitwall:pending-done': JSON.stringify({ v: 1, map: { M1: nowG - 60000 } }) },
  })
  ctx = g5.ctx
  await g5.page.waitForTimeout(600)
  const g5Ls = await readAnimLs(g5.page)
  const g5Snap = await snapPage(g5.page, gIds)
  check('S5-1 旧 pending-done 迁移：仅有旧键时 M1 一次性迁入 anim-unread 并恢复 data-phase=done',
    g5Ls.M1 && g5Ls.M1.k === 'done' && g5Snap.rows.M1 && g5Snap.rows.M1.phase === 'done',
    brief({ ls: g5Ls.M1, phase: g5Snap.rows.M1 && g5Snap.rows.M1.phase }))

  const hasGack = await g5.page.evaluate(() => { const g = document.querySelector('.dsh-pitwall-gack'); return g ? { disabled: g.disabled } : null })
  await g5.page.evaluate(() => { const g = document.querySelector('.dsh-pitwall-gack'); if (g) g.click() })
  await g5.page.waitForTimeout(500)
  const g5AfterLs = await readAnimLs(g5.page)
  const g5AfterSnap = await snapPage(g5.page, gIds)
  check('S5-2 「一键已完成」gack 走 markSessions(...,false) 自动清掉本地恢复的 done 行（动画消失、anim-unread 无 M1）',
    hasGack && !hasGack.disabled && g5AfterLs.M1 === undefined && g5AfterSnap.rows.M1 && g5AfterSnap.rows.M1.phase === 'idle',
    brief({ hasGack, afterLs: g5AfterLs, phase: g5AfterSnap.rows.M1 && g5AfterSnap.rows.M1.phase }))

  const gLs2 = await dumpLs(g5.page)
  await ctx.close(); ctx = null
  const g6 = await openPhase({
    byId: gById, ids: gIds, ls: gLs2, currentId: 'R0', ready: true, items: {},
    status: { M1: { completionUnread: false }, R0: { running: true } },
  })
  ctx = g6.ctx
  await g6.page.waitForTimeout(500)
  const g6Snap = await snapPage(g6.page, gIds)
  check('S5-3 gack 清完后重启不再复活 M1（新表 anim-unread 与迁移来源 pending-done 均已去掉 M1）',
    g6Snap.rows.M1 && g6Snap.rows.M1.phase === 'idle' && !g6Snap.rows.M1.unreadDot,
    brief({ phase: g6Snap.rows.M1 && g6Snap.rows.M1.phase }))
  await ctx.close(); ctx = null
} catch (err) {
  check('测试全程无未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) { try { await ctx.close() } catch (_) {} }
  await browser.close()
  await new Promise((r) => server.close(r))
}

console.log('\n动画记忆跨重启浏览器端到端：' + passed + ' 通过 / ' + failed + ' 失败；截图目录 ' + SHOT_DIR)
process.exit(failed === 0 ? 0 : 1)
