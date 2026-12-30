// R234 — 会话行右键「标为未读 / 标为已读」：手动未读钉住窄版 A 层并同步原版未读
//
// 官方 @deepseek-ai/dsh-client-ui-session-status README：
//   ctx.uiSession.sessionStatus.mark(sessionId, true) 是「手动未读」，
//   窗口聚焦只推进自然已读、自动确认不会清除手动未读；
//   手动未读只在切主视图过去或主动标已读时清除，且连接同一宿主的多个前端共享。
// 看板复用 markSessions([id], unread)，不乐观更新，等 useSessionStatus 快照刷新；
// readingReady=false 时菜单项原生 disabled，老桩（无 readingReady / 无 mark）按已就绪兼容。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = Number(process.env.R234_PORT || 9277)
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const MIN = 60000
const HOUR = 3600000
const mkById = (id, ageMs) => ({
  id, title: 'R234 会话 ' + id, cwd: 'D:/x', updatedAt: now - ageMs, blank: false, origin: 'user',
})
const mkSess = (title) => ({
  total: 1000, failed: false, ctx: null, todos: null, events: null, phase: 'idle', title,
})

// 可控 sessionStatus 桩：记录 mark 调用参数并把 completionUnread 写回 statusMap 广播。
// cfg.ready=false 模拟 readingReady 未同步；cfg.noMark 模拟老桩无 mark；cfg.legacy 模拟无 readingReady。
async function injectService(p, cfg) {
  await p.evaluate((cfg) => {
    const state = { ready: cfg.ready !== false, subs: new Set(), calls: [] }
    const svc = {}
    if (!cfg.noMark) {
      svc.mark = (id, unread) => {
        state.calls.push([id, unread === true])
        const st = window.__stubState
        const next = new Map(st.status || [])
        const cur = next.get(id) || {}
        next.set(id, Object.assign({}, cur, { completionUnread: unread === true }))
        window.__set(st.sessions.ids, st.sessions.byId, next)
        return Promise.resolve()
      }
    }
    if (!cfg.legacy) {
      svc.readingReady = {
        getSnapshot: () => state.ready,
        subscribe: (fn) => { state.subs.add(fn); return () => { state.subs.delete(fn) } },
      }
    }
    window.__r234 = {
      calls: () => state.calls.slice(),
      setReady: (v) => { state.ready = v; Array.from(state.subs).forEach((fn) => { try { fn() } catch (_) {} }) },
      subCount: () => state.subs.size,
    }
    if (window.uiSessionStub) window.uiSessionStub.sessionStatus = svc
    else if (window.sessionStatusStub) Object.assign(window.sessionStatusStub, svc)
  }, cfg)
}

const narrowLs = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', dock: JSON.stringify({ side: 'left', center: false, top: 8 }) }
const fullLs = { expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', dock: JSON.stringify({ side: 'left', center: false, top: 8 }) }

const ids = ['c1', 'old1', 'u1', 'u2', 'run1']
const ages = { c1: 5 * MIN, old1: 3 * HOUR, u1: 10 * MIN, u2: 3 * HOUR, run1: 2 * MIN }
const byId = {}
const sessions = {}
for (const id of ids) {
  byId[id] = mkById(id, ages[id])
  sessions[id] = mkSess(byId[id].title)
}
const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()

async function openWith(opts) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1000, hour: 14,
    context: { viewport: { width: opts.width || 1000, height: opts.height || 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await injectService(p, opts.inject || {})
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
      }, { ls: opts.ls })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.st))), {
        ids: opts.ids, byId: opts.byId, st: opts.status || {},
      })
    },
  })
  await page.waitForTimeout(500)
  return { ctx, page }
}

async function openRowMenu(page, id) {
  await contextMenu(page.locator('.dsh-pitwall-row[data-rowid="' + id + '"]'), { timeout: 4000 })
  await page.waitForTimeout(320)
}

const menuItemInfo = (text) => {
  const m = document.querySelector('.dsh-pitwall-menu')
  if (!m) return { found: false, reason: 'no-menu' }
  const items = Array.from(m.querySelectorAll('button[role="menuitem"]'))
  const b = items.find((x) => (x.textContent || '').trim() === text)
  if (!b) return { found: false, reason: 'no-item', texts: items.map((x) => (x.textContent || '').trim()) }
  const r = m.getBoundingClientRect()
  return {
    found: true, role: b.getAttribute('role'), disabled: b.disabled, title: b.title,
    dataOn: b.getAttribute('data-on'),
    menuRect: { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), vh: window.innerHeight, vw: window.innerWidth },
    nestedButtons: document.querySelectorAll('button button, [role="button"] [role="button"]').length,
  }
}

const clickMenuItem = (text) => {
  const m = document.querySelector('.dsh-pitwall-menu')
  const b = m ? Array.from(m.querySelectorAll('button[role="menuitem"]')).find((x) => (x.textContent || '').trim() === text) : null
  if (!b) return false
  b.click()
  return true
}

const snapRows = () => {
  const card = document.querySelector('.dsh-pitwall-card')
  const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-row')) : []
  return {
    mode: card ? card.getAttribute('data-mode') : null,
    rows: rows.map((el) => {
      const dot = el.querySelector('.bio-unread')
      return {
        id: el.getAttribute('data-rowid'), phase: el.getAttribute('data-phase'),
        done: el.getAttribute('data-done'), compact: el.getAttribute('data-compact'),
        unreadDot: dot !== null, hot: dot !== null ? dot.getAttribute('data-hot') : null,
      }
    }),
    menuOpen: document.querySelector('.dsh-pitwall-menu') !== null,
    activeCls: document.activeElement ? String(document.activeElement.className) : '',
    errs: (window.__errs || []).slice(),
    calls: window.__r234 ? window.__r234.calls() : [],
  }
}

// ── 源码形状：字典 / 原生 menuitem / readingReady 联动 / 无新增 CSS ────────────────
check('R234 中英文字典齐备（菜单文案按状态诚实）',
  SRC.includes("menuMarkUnread: '标为未读（稍后再看）'") && SRC.includes("menuMarkRead: '标为已读'")
  && SRC.includes("menuMarkUnread: 'Mark unread (review later)'") && SRC.includes("menuMarkRead: 'Mark read'"))
check('R234 行菜单走 markSessions([menu.rowId], !menuRowUnread) 且未同步原生 disabled',
  SRC.includes('markSessions([menu.rowId], !menuRowUnread)') && SRC.includes('disabled: !readingReady')
  && SRC.includes("title: readingReady ? undefined : t('readingSyncing')"))
check('R234 不新增 CSS 规则（沿用 .menu > button 样式；R248 起 compactTierRows 仅追加可选 keepCurrentDoneId，默认语义不变）',
  !SRC.includes('menu-mark-unread') && SRC.includes('function compactTierRows(rows, nowMs, keepCurrentDoneId)') && SRC.includes('function shouldCompactRow(row, narrow)'))

// ── 场景 1：满宽行右键菜单 → 已读会话标为未读 → 原版未读视觉同步 ──────────────────
const f = await openWith({ ls: fullLs, width: 1100, height: 820, inject: {}, ids: ['c1', 'u1'], byId, status: { u1: { completionUnread: true } } })
await openRowMenu(f.page, 'c1')
const m1 = await f.page.evaluate(menuItemInfo, '标为未读（稍后再看）')
check('R234 已读会话行右键菜单有「标为未读（稍后再看）」且 role=menuitem、未禁用、无 data-on',
  m1.found && m1.role === 'menuitem' && m1.disabled === false && m1.dataOn === null, JSON.stringify(m1))
check('R234 菜单整体在视口内且无嵌套按钮',
  m1.found && m1.menuRect.top >= 7 && m1.menuRect.bottom <= m1.menuRect.vh - 7
  && m1.menuRect.left >= 7 && m1.menuRect.right <= m1.menuRect.vw - 7 && m1.nestedButtons === 0,
  JSON.stringify(m1.menuRect))
await f.page.evaluate(clickMenuItem, '标为未读（稍后再看）')
await f.page.waitForTimeout(400)
const s1 = await f.page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row[data-rowid="c1"]')
  const dot = row ? row.querySelector('.bio-unread') : null
  return {
    phase: row ? row.getAttribute('data-phase') : null, done: row ? row.getAttribute('data-done') : null,
    unreadDot: dot !== null, hot: dot ? dot.getAttribute('data-hot') : null,
    menuOpen: document.querySelector('.dsh-pitwall-menu') !== null,
    activeCls: document.activeElement ? String(document.activeElement.className) : '',
    calls: window.__r234.calls(),
    statusC1: window.__stubState.status.get('c1') || null,
  }
})
check('R234 点「标为未读」调 mark(c1, true)（参数正确）且菜单关闭、焦点归还行',
  JSON.stringify(s1.calls) === JSON.stringify([['c1', true]]) && s1.menuOpen === false && s1.activeCls.indexOf('dsh-pitwall-row') >= 0,
  JSON.stringify({ calls: s1.calls, menuOpen: s1.menuOpen, active: s1.activeCls }))
check('R234 状态同步 completionUnread=true 后该行 phase=done、原版未读点在',
  s1.statusC1 && s1.statusC1.completionUnread === true && s1.phase === 'done' && s1.done === '1' && s1.unreadDot && s1.hot === '1',
  JSON.stringify({ st: s1.statusC1, phase: s1.phase, dot: s1.unreadDot, hot: s1.hot }))
await f.ctx.close()

// ── 场景 2：窄版已读会话右键标为未读 → 自动钉进 A 层完整行 + 切换标已读按 R230 退层 ──
const nStatus = { u1: { completionUnread: true }, u2: { completionUnread: true }, run1: { running: true } }
const n = await openWith({ ls: narrowLs, width: 980, height: 860, inject: {}, ids, byId, status: nStatus })
const n0 = await n.page.evaluate(snapRows)
const n0map = Object.fromEntries(n0.rows.map((r) => [r.id, r]))
check('R230 基线：窄版 A 层是 unread/run，近期已读 c1 只在 B 层紧凑行、超 1 小时 old1 不出现',
  n0.mode === 'compact' && n0map.c1 && n0map.c1.compact === '1' && !n0map.old1
  && n0map.u1 && n0map.u1.compact !== '1' && n0map.run1 && n0map.run1.compact !== '1',
  JSON.stringify(n0.rows))

await openRowMenu(n.page, 'c1')
const m2 = await n.page.evaluate(menuItemInfo, '标为未读（稍后再看）')
check('R234 窄版行右键菜单同样有「标为未读（稍后再看）」menuitem', m2.found && m2.role === 'menuitem' && m2.disabled === false, JSON.stringify({ found: m2.found, role: m2.role, disabled: m2.disabled }))
await n.page.evaluate(clickMenuItem, '标为未读（稍后再看）')
await n.page.waitForTimeout(400)
const n1 = await n.page.evaluate(snapRows)
const n1map = Object.fromEntries(n1.rows.map((r) => [r.id, r]))
const aEnd = n1.rows.findIndex((r) => r.compact === '1')
const c1Idx = n1.rows.findIndex((r) => r.id === 'c1')
check('R234 窄版点标为未读：mark(c1, true) 调用正确、菜单关闭',
  JSON.stringify(n1.calls) === JSON.stringify([['c1', true]]) && n1.menuOpen === false, JSON.stringify(n1.calls))
check('R234 窄版 c1 自动钉进 A 层完整行（phase=done、data-compact 非 1、原版未读点在）',
  !!n1map.c1 && n1map.c1.phase === 'done' && n1map.c1.compact !== '1' && n1map.c1.unreadDot && n1map.c1.hot === '1'
  && c1Idx >= 0 && (aEnd < 0 || c1Idx < aEnd), JSON.stringify({ rows: n1.rows, c1Idx, aEnd }))

// 切换：已未读 u1（10 分钟前）显示「标为已读」，mark(id,false) 后落 B 层紧凑行
await openRowMenu(n.page, 'u1')
const m3 = await n.page.evaluate(menuItemInfo, '标为已读')
check('R234 已未读行菜单显示「标为已读」（data-on=1、role=menuitem）', m3.found && m3.role === 'menuitem' && m3.dataOn === '1', JSON.stringify({ found: m3.found, dataOn: m3.dataOn }))
await n.page.evaluate(clickMenuItem, '标为已读')
await n.page.waitForTimeout(400)
const n2 = await n.page.evaluate(snapRows)
const n2map = Object.fromEntries(n2.rows.map((r) => [r.id, r]))
check('R234 标已读调 mark(u1, false) 且窄版 1 小时内落 B 层紧凑行（A 层移除）',
  n2.calls.some((c) => c[0] === 'u1' && c[1] === false) && n2map.u1 && n2map.u1.compact === '1' && !n2map.u1.unreadDot,
  JSON.stringify({ calls: n2.calls, u1: n2map.u1 }))

// 切换：已未读 u2（3 小时前）标已读后超 1 小时从窄版消失
await openRowMenu(n.page, 'u2')
await n.page.evaluate(clickMenuItem, '标为已读')
await n.page.waitForTimeout(400)
const n3 = await n.page.evaluate(snapRows)
const n3map = Object.fromEntries(n3.rows.map((r) => [r.id, r]))
check('R234 标已读调 mark(u2, false) 且超 1 小时从窄版消失（R230 口径）',
  n3.calls.some((c) => c[0] === 'u2' && c[1] === false) && !n3map.u2, JSON.stringify({ calls: n3.calls, ids: n3.rows.map((r) => r.id) }))
await n.ctx.close()

// ── 场景 3：readingReady=false 禁用 + 点击不触发 mark；就绪后解禁 ──────────────────
const r = await openWith({ ls: fullLs, width: 1000, height: 820, inject: { ready: false }, ids: ['c1'], byId, status: {} })
await openRowMenu(r.page, 'c1')
const m4 = await r.page.evaluate(menuItemInfo, '标为未读（稍后再看）')
check('R234 readingReady=false 时菜单项 disabled=true 且 title=readingSyncing',
  m4.found && m4.disabled === true && m4.title === '正在同步阅读状态…', JSON.stringify({ found: m4.found, disabled: m4.disabled, title: m4.title }))
await r.page.evaluate(clickMenuItem, '标为未读（稍后再看）')
await r.page.waitForTimeout(300)
const rCalls = await r.page.evaluate(() => window.__r234.calls())
check('R234 未同步时点击不触发 svc.mark（calls=0）', rCalls.length === 0, JSON.stringify(rCalls))
await r.page.evaluate(() => window.__r234.setReady(true))
await r.page.waitForTimeout(400)
const m5 = await r.page.evaluate(menuItemInfo, '标为未读（稍后再看）')
await r.page.evaluate(clickMenuItem, '标为未读（稍后再看）')
await r.page.waitForTimeout(300)
const rCalls2 = await r.page.evaluate(() => window.__r234.calls())
check('R234 readingReady 就绪后解禁，点击正常调 mark(c1, true)',
  m5.found && m5.disabled === false && JSON.stringify(rCalls2) === JSON.stringify([['c1', true]]), JSON.stringify({ disabled: m5.disabled, calls: rCalls2 }))
await r.ctx.close()

// ── 场景 4：无 mark 的老桩（且无 readingReady）点击不抛错、不白屏 ──────────────────
const l = await openWith({ ls: fullLs, width: 1000, height: 820, inject: { noMark: true, legacy: true }, ids: ['c1', 'u1'], byId, status: { u1: { completionUnread: true } } })
await openRowMenu(l.page, 'c1')
const m6 = await l.page.evaluate(menuItemInfo, '标为未读（稍后再看）')
await l.page.evaluate(clickMenuItem, '标为未读（稍后再看）')
await l.page.waitForTimeout(350)
const sL = await l.page.evaluate(() => ({
  rows: Array.from(document.querySelectorAll('.dsh-pitwall-row')).map((x) => x.getAttribute('data-rowid')),
  menuOpen: document.querySelector('.dsh-pitwall-menu') !== null,
  errs: (window.__errs || []).slice(),
  calls: window.__r234.calls(),
}))
check('R234 无 mark 老桩：菜单项照常渲染、点击不抛错、不白屏、无 mark 调用',
  m6.found && m6.disabled === false && sL.rows.length === 2 && sL.menuOpen === false && sL.errs.length === 0 && sL.calls.length === 0,
  JSON.stringify({ found: m6.found, rows: sL.rows, menuOpen: sL.menuOpen, errs: sL.errs, calls: sL.calls }))
await l.ctx.close()

// ── 场景 5：运行时样式表规则数守 <1000 红线（R272 新口径）──────────────────────
const ruleShape = await (async () => {
  const t = await openWith({ ls: fullLs, inject: {}, ids: ['c1'], byId, status: {} })
  const out = await t.page.evaluate(() => {
    let rules = -1
    try {
      const sheet = Array.from(document.styleSheets).find((s) => {
        try { return Array.from(s.cssRules || []).some((r) => String(r.cssText).indexOf('dsh-pitwall') >= 0) } catch (_) { return false }
      })
      rules = sheet ? sheet.cssRules.length : -1
    } catch (_) {}
    return { rules }
  })
  await t.ctx.close()
  return out
})()
check('R234 运行时样式表规则数 <1000（R272 新口径；R268–R271 后实测 997；R301 后 998）', ruleShape.rules > 0 && ruleShape.rules < 1000, JSON.stringify(ruleShape))

await browser.close()
server.close()
console.log(failed === 0 ? '\nR234 手动标为未读 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
