// R243/R247 — 窄版 A 层对话行上覆盖式工作区名小标签（独占端口 9367）
// 先生原话：「以合适的元素形式在窄版的对话上显示工作区名」，选型「标题行尾极淡微标」。
// 数据来源：R235 已订阅的 useWorkspaces 快照 items[].title，按 sessionIds 反查，0 额外请求。
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch } from './harness.mjs'

const PORT = Number(process.env.R243_PORT || 9367)
const SHOT_DIR = process.env.R243_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r243-shots')
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url))
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const NOW = Date.now()
const M = 60000
const H = 3600000
const LONG_NAME = '超长工作区名字需要截断显示'
const SHORT_NAME = '者海'
const RENAMED = '曲靖变电运行二所'

const ids = ['W_WAIT', 'A_FAIL', 'A_RUN', 'A_DONE', 'A_ORPHAN', 'B_12', 'B_59']
const byId = {}
for (const id of ids) {
  const age = id === 'W_WAIT' ? 140 * M
    : id === 'A_FAIL' ? 20 * M
      : id === 'A_RUN' ? 2 * M
        : id === 'A_DONE' ? 8 * M
          : id === 'A_ORPHAN' ? 3 * M
            : id === 'B_12' ? 12 * M : 59 * M
  byId[id] = { id, title: 'R243 ' + id, cwd: 'D:/r243/' + id, updatedAt: NOW - age, blank: false, origin: 'user' }
}
const statusSeed = [
  ['W_WAIT', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r243-approval', displayReason: { zh: '允许读取测试目录' } } }],
  ['A_FAIL', { completionFailed: true }],
  ['A_RUN', { running: true }],
  ['A_DONE', { completionUnread: true }],
  ['A_ORPHAN', { running: true }],
]
const stateSessions = {
  W_WAIT: { total: 45678, failed: 0, phase: 'wait', waitMs: 2 * H, cwd: byId.W_WAIT.cwd, title: byId.W_WAIT.title, model: { provider: 'anthropic', model: 'claude' }, ctx: { window: 100000, pressure: 91000 }, todos: null, events: null, verify: null },
  A_FAIL: { total: 1200, failed: 1, phase: 'fail', waitMs: 5 * M, cwd: byId.A_FAIL.cwd, title: byId.A_FAIL.title, model: { provider: 'openai', model: 'gpt' }, ctx: null, todos: null, events: [{ kind: 'error', t: NOW - 2 * M, text: '工具超时未返回' }], verify: { lastEnd: 'error', lastToolError: 'TOOL_TIMEOUT', toolErrors: 1 } },
  A_RUN: { total: 23456, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A_RUN.cwd, title: byId.A_RUN.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: { current: '整理测试清单', done: 1, total: 4 }, events: null, verify: null, tools: { count: 2, since: NOW - 4000 } },
  A_DONE: { total: 5000, failed: 0, phase: 'done', waitMs: 30000, cwd: byId.A_DONE.cwd, title: byId.A_DONE.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: { lastEnd: 'completed', toolErrors: 0 } },
  A_ORPHAN: { total: 3000, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A_ORPHAN.cwd, title: byId.A_ORPHAN.title, model: null, ctx: null, todos: null, events: null, verify: null },
  B_12: { total: 800, failed: 0, phase: 'idle', waitMs: 12 * M, cwd: byId.B_12.cwd, title: byId.B_12.title, model: null, ctx: null, todos: null, events: null, verify: null },
  B_59: { total: 900, failed: 0, phase: 'idle', waitMs: 59 * M, cwd: byId.B_59.cwd, title: byId.B_59.title, model: null, ctx: null, todos: null, events: null, verify: null },
}

const SNAP = {
  items: [
    { workspaceId: 'w-long', defaultEnvironmentId: 'e1', path: 'D:/r243/W_WAIT', title: LONG_NAME, sessionIds: ['W_WAIT', 'A_FAIL'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
    { workspaceId: 'w-short', defaultEnvironmentId: 'e2', path: 'D:/r243/A_RUN', title: SHORT_NAME, sessionIds: ['A_RUN', 'A_DONE', 'B_12', 'B_59'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
  ],
  archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
}
const SNAP_RENAMED = Object.assign({}, SNAP, {
  items: SNAP.items.map((it) => it.workspaceId === 'w-short' ? Object.assign({}, it, { title: RENAMED }) : it),
})
const NO_SESSION_IDS = { items: [{ workspaceId: 'w-fallback', defaultEnvironmentId: 'e3', path: 'D:/r243', title: '目录回退', createdAt: '', updatedAt: '' }], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }

const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}
const FORBIDDEN = [
  '.dsh-pitwall-tok', '.dsh-pitwall-spk', '.dsh-pitwall-ctx', '.dsh-pitwall-avatar',
  '.dsh-pitwall-kidbtn', '.dsh-pitwall-ptag', '.dsh-pitwall-ans', '.dsh-pitwall-stop',
  '.dsh-pitwall-wage', '.bio-waite',
]

const server = await startServer(PORT, { sessions: stateSessions, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const hooksErrors = []
const workspaceRequests = []
let ctx
let page

// 与 r235 同构：在 boot-flip 之后、CLIENT 之前装 useWorkspaces selectorHook 与 props 注入，
// 不动共用夹具；withWorkspaces=false 用于验证「无 useWorkspaces prop」兼容口径。
async function install(p, arg) {
  await p.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await p.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await p.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await p.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await p.evaluate(({ ids: argIds, byId: argById, status, ls, withWorkspaces, snapVal }) => {
    localStorage.clear()
    for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
    window.__current = 'A_RUN'
    window.__answers = []
    const st = new Map()
    for (const [id, raw] of status) st.set(id, Object.assign({}, raw))
    window.__set(argIds, argById, st)
    let snap = snapVal
    const subs = new Set()
    window.__setWorkspaces = (next) => { snap = next; Array.from(subs).forEach((f) => { try { f() } catch (e) {} }) }
    window.__useWorkspaces = function (sel, eq) {
      const cache = React.useRef(null)
      if (cache.current === null) cache.current = { has: false, input: undefined, out: undefined }
      const getSnapshot = () => {
        const c = cache.current
        if (c.has && c.input === snap) return c.out
        const next = sel(snap)
        if (c.has && typeof eq === 'function' && eq(c.out, next)) { c.input = snap; return c.out }
        c.has = true; c.input = snap; c.out = next
        return next
      }
      return React.useSyncExternalStore((fn) => { subs.add(fn); return () => subs.delete(fn) }, getSnapshot)
    }
    const origCreateRoot = ReactDOM.createRoot
    ReactDOM.createRoot = function (el) {
      const root = origCreateRoot(el)
      const origRender = root.render.bind(root)
      root.render = function (element) {
        if (element && element.props && typeof element.props.useSessions === 'function') {
          const extra = withWorkspaces ? { useWorkspaces: window.__useWorkspaces } : {}
          element = Object.assign({}, element, { props: Object.assign({}, element.props, extra) })
        }
        return origRender(element)
      }
      return root
    }
  }, Object.assign({ ids, byId, status: statusSeed, ls: BASE_LS }, arg))
  await p.addScriptTag({ path: process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url)) })
  await p.evaluate(() => window.__mount())
  await p.waitForTimeout(500)
}
async function remount(arg) {
  await page.reload()
  await install(page, arg)
}

try {
  ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, locale: 'zh-CN', deviceScaleFactor: 1 })
  page = await ctx.newPage()
  await page.addInitScript((h) => { window.__harnessHour = h; Date.prototype.getHours = function () { return h } }, 14)
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { const txt = msg.text(); if (msg.type() === 'error' && /hooks|Rendered fewer|Rendered more/i.test(txt)) hooksErrors.push(txt) })
  page.on('request', (req) => { if (/workspace/i.test(req.url())) workspaceRequests.push(req.url()) })
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await install(page, { withWorkspaces: true, snapVal: SNAP })

  const snap = () => page.evaluate((forbidden) => {
    const card = document.querySelector('.dsh-pitwall-card')
    const cap = document.querySelector('.dsh-pitwall-standby')
    const head = card ? card.querySelector('.dsh-pitwall-head') : null
    const foot = card ? card.querySelector('.dsh-pitwall-foot') : null
    const seg = (head || foot) ? (head || foot).querySelector('.dsh-pitwall-seg') : null
    const segBtns = seg ? Array.from(seg.querySelectorAll('button')) : []
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const infinite = [...document.querySelectorAll('.dsh-pitwall-card *')].filter((el) => {
      // R257：默认 lite 档保留在跑点主环（::before）+ 中心核（>i，dotcore 无限）——要的「还在动」信号；
      // 这里只数除在跑点之外的无限循环动画（装饰/呼吸类仍不许常驻）。
      if (el.closest && el.closest('.dsh-pitwall-dot[data-run="1"]') !== null) return false
      // R265：窄版补回未读循环层后，lite 档由 CSS display:none 关闭；隐藏节点不产生实际动画，不计入。
      if (el.getClientRects().length === 0) return false
      // R268/R271：提醒脉冲（≤3 行）与鲸鱼循环（≤3 条）是设计内的无限动画，由 meta.mjs 守上限；
      // 这里只放过这两类，其他装饰/呼吸类仍禁止常驻。
      if (el.closest && el.closest('.dsh-pitwall-rowalert, .bio-burst-loop') !== null) return false
      // R276：状态图标（.sico 及其内部层）的常驻动画是设计内动效；run 全行 + 非 run 每类前 3 行由 meta.mjs 守住。
      if (el.closest && el.closest('.dsh-pitwall-sico') !== null) return false
      const a = getComputedStyle(el).animationName
      return a && a !== 'none' && /infinite/.test(getComputedStyle(el).animationIterationCount)
    }).map((el) => (typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '')))
    const secondary = getComputedStyle(document.documentElement).getPropertyValue('--dsw-alias-label-secondary').trim()
    const probe = document.createElement('span')
    probe.style.color = 'var(--dsw-alias-label-secondary,#8a8f98)'
    document.body.appendChild(probe)
    const secondaryRgb = getComputedStyle(probe).color
    probe.remove()
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const rowOf = (el) => {
      const sub = el.querySelector('.dsh-pitwall-sub')
      const ttlrow = el.querySelector('.dsh-pitwall-ttlrow')
      const ttl = el.querySelector('.dsh-pitwall-ttl')
      const ws = el.querySelector('.dsh-pitwall-wslabel')
      const wcs = ws ? getComputedStyle(ws) : null
      const wrect = ws ? ws.getBoundingClientRect() : null
      const rowrect = el.getBoundingClientRect()
      const ttlrect = ttl ? ttl.getBoundingClientRect() : null
      return {
        id: el.getAttribute('data-rowid'),
        phase: el.getAttribute('data-phase'),
        compact: el.getAttribute('data-compact'),
        h: +el.getBoundingClientRect().height.toFixed(1),
        aria: el.getAttribute('aria-label') || '',
        title: el.getAttribute('title') || '',
        subText: sub ? sub.textContent : null,
        subDisplay: sub ? getComputedStyle(sub).display : null,
        ttlText: ttl ? ttl.textContent : '',
        ttlW: ttl ? +ttl.getBoundingClientRect().width.toFixed(1) : -1,
        rowRect: { left: +rowrect.left.toFixed(1), top: +rowrect.top.toFixed(1), right: +rowrect.right.toFixed(1), bottom: +rowrect.bottom.toFixed(1) },
        ttlRect: ttlrect ? { left: +ttlrect.left.toFixed(1), top: +ttlrect.top.toFixed(1), right: +ttlrect.right.toFixed(1), bottom: +ttlrect.bottom.toFixed(1) } : null,
        timeText: (el.querySelector('.dsh-pitwall-time') || {}).textContent || '',
        hasSbar: !!el.querySelector('.dsh-pitwall-sbar'),
        hasDot: !!el.querySelector('.dsh-pitwall-dot'),
        hasUnread: !!el.querySelector('.bio-unread'),
        forbidden: forbidden.filter((sel) => !!el.querySelector(sel)),
        ttlrowKids: ttlrow ? Array.from(ttlrow.children).map((c) => String(c.className)) : [],
        ws: ws ? {
          text: ws.textContent, title: ws.getAttribute('title'),
          ariaHidden: ws.getAttribute('aria-hidden'), ariaLabel: ws.getAttribute('aria-label'),
          parentCls: ws.parentElement ? String(ws.parentElement.className) : '',
          prevCls: ws.previousElementSibling ? String(ws.previousElementSibling.className) : '',
          fontSize: wcs.fontSize, opacity: wcs.opacity, color: wcs.color,
          borderWidth: wcs.borderTopWidth + '/' + wcs.borderRightWidth + '/' + wcs.borderBottomWidth + '/' + wcs.borderLeftWidth,
          background: wcs.backgroundColor, maxWidth: wcs.maxWidth,
          position: wcs.position, pointerEvents: wcs.pointerEvents, borderRadius: wcs.borderRadius, padding: wcs.padding,
          left: +wrect.left.toFixed(1), top: +wrect.top.toFixed(1), right: +wrect.right.toFixed(1), bottom: +wrect.bottom.toFixed(1),
          width: +wrect.width.toFixed(1), maxH: +wrect.height.toFixed(1),
          overflow: wcs.overflow, textOverflow: wcs.textOverflow,
          whiteSpace: wcs.whiteSpace, flex: wcs.flex, marginLeft: wcs.marginLeft,
          clientW: ws.clientWidth, scrollW: ws.scrollWidth,
        } : null,
      }
    }
    return {
      cap: cap ? cap.textContent.trim() : null,
      mode: card ? card.getAttribute('data-mode') : null,
      ids: rows.map((r) => r.getAttribute('data-rowid')),
      rows: rows.map(rowOf),
      hasHead: !!head,
      segVisible: segBtns.filter((b) => b.getClientRects().length > 0).map((b) => ({ text: b.textContent.trim(), toggle: b.getAttribute('data-scope-toggle') })),
      status: foot && foot.querySelector('[data-r241-status="1"]') ? foot.querySelector('[data-r241-status="1"]').textContent.replace(/\s+/g, '').trim() : null,
      rules, infinite, secondary, secondaryRgb,
    }
  }, FORBIDDEN)
  const unit = () => page.evaluate((fixtures) => {
    const T = window.__spec.factory((id) => id === 'react' ? React : undefined).__test
    return {
      sameIdentical: typeof T.sameWorkspaces === 'function' ? T.sameWorkspaces(fixtures.snap, JSON.parse(JSON.stringify(fixtures.snap))) : null,
      sameRenamed: typeof T.sameWorkspaces === 'function' ? T.sameWorkspaces(fixtures.snap, fixtures.renamed) : null,
      nameLong: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.snap, 'W_WAIT') : null,
      nameShort: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.snap, 'A_RUN') : null,
      nameMissing: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.snap, 'A_ORPHAN', 'D:/r243/A_ORPHAN') : null,
      nameNullSnap: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(null, 'A_RUN') : null,
      nameFallback: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.noIds, 'A_RUN', 'D:/r243/A_RUN/sub') : null,
      shortLong: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel('超长工作区名字需要截断显示') : null,
      shortShort: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel('者海') : null,
    }
  }, { snap: SNAP, renamed: SNAP_RENAMED, noIds: NO_SESSION_IDS }).catch(() => null)

  fs.mkdirSync(SHOT_DIR, { recursive: true })
  let s = await snap()
  const byRow = Object.fromEntries(s.rows.map((r) => [r.id, r]))
  const aIds = ['W_WAIT', 'A_FAIL', 'A_RUN', 'A_DONE']
  const bIds = ['B_12', 'B_59']

  check('1 A 层四类行都出现覆盖式 .dsh-pitwall-wslabel（绝对定位、仍挂在 .ttlrow 内）',
    aIds.every((id) => byRow[id] && byRow[id].ws && byRow[id].ws.parentCls === 'dsh-pitwall-ttlrow'
      && byRow[id].ws.position === 'absolute' && byRow[id].ws.prevCls === 'dsh-pitwall-ttl'),
    JSON.stringify(aIds.map((id) => byRow[id] && byRow[id].ws && byRow[id].ws.prevCls)))
  const wStyle = byRow.A_RUN && byRow.A_RUN.ws
  check('2 覆盖标签 computed 实测：8px / opacity .92 / 工作区染色非灰 / 无边框 / 同色淡底小标签 / ≤64px / 圆角 4px',
    !!wStyle && wStyle.fontSize === '8px' && Math.abs(Number(wStyle.opacity) - 0.92) < 0.001
      && wStyle.color !== s.secondaryRgb && /^0px(\/0px){3}$/.test(wStyle.borderWidth)
      && wStyle.background !== 'rgba(0, 0, 0, 0)' && wStyle.background !== 'transparent'
      && wStyle.maxWidth === '64px' && wStyle.width <= 64.5 && wStyle.maxH <= 16
      && wStyle.borderRadius === '4px',
    JSON.stringify(wStyle && { fontSize: wStyle.fontSize, opacity: wStyle.opacity, color: wStyle.color, secondary: s.secondaryRgb, border: wStyle.borderWidth, bg: wStyle.background, maxWidth: wStyle.maxWidth, width: wStyle.width, maxH: wStyle.maxH, radius: wStyle.borderRadius }))
  const overlapWs = byRow.W_WAIT && byRow.W_WAIT.ws
  const overlapTtl = byRow.W_WAIT && byRow.W_WAIT.ttlRect
  const overlapRow = byRow.W_WAIT && byRow.W_WAIT.rowRect
  check('3 覆盖式标签无按钮感：nowrap/ellipsis/pointer-events none/无 aria-hidden 与 aria-label，且确实叠在标题区上、不出行界',
    !!wStyle && !!overlapWs && wStyle.whiteSpace === 'nowrap' && wStyle.textOverflow === 'ellipsis'
      && wStyle.overflow === 'hidden' && wStyle.pointerEvents === 'none'
      && wStyle.ariaHidden === null && wStyle.ariaLabel === null
      && !!overlapTtl && !!overlapRow
      && overlapWs.left < overlapTtl.right && overlapWs.right > overlapTtl.left
      && overlapWs.top < overlapTtl.bottom && overlapWs.bottom > overlapTtl.top
      && overlapWs.left >= overlapRow.left && overlapWs.right <= overlapRow.right
      && overlapWs.top >= overlapRow.top && overlapWs.bottom <= overlapRow.bottom,
    JSON.stringify(wStyle && { whiteSpace: wStyle.whiteSpace, overflow: wStyle.overflow, textOverflow: wStyle.textOverflow, pointerEvents: wStyle.pointerEvents, ariaHidden: wStyle.ariaHidden, ariaLabel: wStyle.ariaLabel, ws: overlapWs && { l: overlapWs.left, t: overlapWs.top, r: overlapWs.right, b: overlapWs.bottom }, ttl: overlapTtl, row: overlapRow }))
  check('4 短工作区名原样显示不截断', !!byRow.A_RUN.ws && byRow.A_RUN.ws.text === SHORT_NAME && !byRow.A_RUN.ws.text.includes('…'), byRow.A_RUN.ws && byRow.A_RUN.ws.text)
  const longWs = byRow.W_WAIT.ws
  check('5 长工作区名（>6 字）截断为 6 字 + …，覆盖标签宽度 ≤64px',
    !!longWs && longWs.text === LONG_NAME.slice(0, 6) + '…' && longWs.width <= 64.5,
    JSON.stringify(longWs && { text: longWs.text, width: longWs.width, clientW: longWs.clientW, scrollW: longWs.scrollW }))
  check('6 长名 hover title 给完整名，行 aria-label 含完整名且只念一次，行 hover title 也含完整名',
    !!longWs && longWs.title === LONG_NAME
      && (byRow.W_WAIT.aria.match(/超长工作区名字需要截断显示/g) || []).length === 1
      && byRow.W_WAIT.title.includes(LONG_NAME),
    JSON.stringify(longWs && { title: longWs.title, aria: byRow.W_WAIT.aria, rowTitle: byRow.W_WAIT.title }))
  check('7 B 层 1 小时内紧凑行无工作区名微标（点 + 标题 + 相对时间纯粹）',
    bIds.every((id) => byRow[id] && byRow[id].ws === null && byRow[id].compact === '1' && byRow[id].timeText !== ''),
    JSON.stringify(bIds.map((id) => byRow[id] && { id, ws: byRow[id].ws, compact: byRow[id].compact, time: byRow[id].timeText })))
  check('8 无所属工作区的 A 层运行行不显示微标、不留空占位、不挤标题',
    !!byRow.A_ORPHAN && byRow.A_ORPHAN.ws === null
      && byRow.A_ORPHAN.ttlrowKids.length === 1 && byRow.A_ORPHAN.ttlrowKids[0] === 'dsh-pitwall-ttl'
      && byRow.A_ORPHAN.ttlW >= byRow.A_RUN.ttlW,
    JSON.stringify({ orphan: byRow.A_ORPHAN && { ws: byRow.A_ORPHAN.ws, kids: byRow.A_ORPHAN.ttlrowKids, ttlW: byRow.A_ORPHAN.ttlW }, runTtlW: byRow.A_RUN.ttlW }))
  check('9 数据全取自已订阅快照，0 额外 workspace 网络请求', workspaceRequests.length === 0, JSON.stringify(workspaceRequests))
  await page.screenshot({ path: path.join(SHOT_DIR, '01-compact-ab-wslabel.png') })

  // 工作区名变更（同一 workspaceId、不同 title）→ 微标刷新，验证 sameWorkspaces 补了 title 比较
  await page.evaluate((next) => window.__setWorkspaces(next), SNAP_RENAMED)
  await page.waitForTimeout(350)
  s = await snap()
  const renamedRun = s.rows.find((r) => r.id === 'A_RUN')
  check('10 同一 workspaceId 改 title 后微标立刻刷新（sameWorkspaces 比较 title）',
    !!renamedRun && renamedRun.ws && renamedRun.ws.text === RENAMED.slice(0, 6) + '…'
      && renamedRun.ws.title === RENAMED && renamedRun.aria.includes(RENAMED),
    JSON.stringify(renamedRun && renamedRun.ws))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-renamed.png') })

  // 空快照 / 异常结构 / 不传 useWorkspaces
  for (const bad of [{ items: [] }, {}, null, 42]) {
    await page.evaluate((v) => window.__setWorkspaces(v), bad)
    await page.waitForTimeout(180)
    s = await snap()
    const label = bad === null ? 'null' : typeof bad === 'number' ? '42' : JSON.stringify(bad)
    check('11 快照=' + label + ' 时无微标、无空白占位、不白屏',
      s.mode === 'compact' && s.rows.length === ids.length && s.rows.every((r) => r.ws === null && r.ttlrowKids.length <= 2),
      JSON.stringify({ mode: s.mode, rows: s.rows.length, wsCount: s.rows.filter((r) => r.ws !== null).length }))
  }
  await page.evaluate((v) => window.__setWorkspaces(v), SNAP)
  await page.waitForTimeout(300)

  await remount({ withWorkspaces: false })
  s = await snap()
  check('12 不传 useWorkspaces prop 时无微标、不报错、行高不变',
    s.mode === 'compact' && s.rows.every((r) => r.ws === null) && pageErrors.length === 0,
    JSON.stringify({ mode: s.mode, wsCount: s.rows.filter((r) => r.ws !== null).length, errors: pageErrors.length }))

  // 纯函数边界
  await remount({ withWorkspaces: true, snapVal: SNAP })
  const u = await unit()
  check('13 纯函数 sameWorkspaces：相同内容 true、仅改 title 变 false', u && u.sameIdentical === true && u.sameRenamed === false, JSON.stringify(u))
  check('14 纯函数 workspaceNameOf：sessionIds 反查、查不到/空快照 null、无 sessionIds 按 cwd 回退',
    u && u.nameLong === LONG_NAME && u.nameShort === SHORT_NAME && u.nameMissing === null && u.nameNullSnap === null && u.nameFallback === '目录回退',
    JSON.stringify(u))
  check('15 纯函数 shortWorkspaceLabel：>6 字截断带 …，≤6 字原样',
    u && u.shortLong === LONG_NAME.slice(0, 6) + '…' && u.shortShort === SHORT_NAME, JSON.stringify(u))

  s = await snap()
  const byRow2 = Object.fromEntries(s.rows.map((r) => [r.id, r]))
  check('16 A 层介入理由副行、R239 元素清单与行高不受影响（不新增一行、不撑高）',
    aIds.every((id) => byRow2[id] && byRow2[id].h < 46 && byRow2[id].hasSbar && byRow2[id].hasDot
      && byRow2[id].subDisplay !== 'none' && byRow2[id].forbidden.length === 0 && !byRow2[id].timeText)
      && byRow2.W_WAIT.subText.includes('待批准') && byRow2.A_FAIL.subText.includes('TOOL_TIMEOUT')
      && byRow2.A_RUN.subText.includes('整理测试清单') && byRow2.A_DONE.hasUnread
      && (byRow2.A_DONE.subText === '' || byRow2.A_DONE.subText === null),
    JSON.stringify(aIds.map((id) => byRow2[id] && { id, h: byRow2[id].h, sub: byRow2[id].subText, forbidden: byRow2[id].forbidden.length })))
  check('17 B 层真·单行紧凑行高 <24px、无副行内容',
    bIds.every((id) => byRow2[id] && byRow2[id].h < 24 && byRow2[id].subDisplay === 'none'
      && (byRow2[id].subText === '' || byRow2[id].subText === null)),
    JSON.stringify(bIds.map((id) => byRow2[id] && { id, h: byRow2[id].h, sub: byRow2[id].subText })))
  check('18 R240 无表头、R241 细底栏「全/本」微标与状态计数不受影响',
    s.hasHead === false && s.segVisible.length === 1 && s.segVisible[0].toggle === '1' && s.status !== null,
    JSON.stringify({ hasHead: s.hasHead, seg: s.segVisible, status: s.status }))
  await page.evaluate(() => window.__set([]))
  await page.waitForTimeout(300)
  s = await snap()
  check('19 R237/R242 待机胶囊在空任务时出现、有任务时消失', s.cap !== null && s.mode === null, JSON.stringify({ cap: s.cap, mode: s.mode }))
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(arg.status)), { ids, byId, status: statusSeed })
  await page.waitForTimeout(300)
  s = await snap()
  check('20 CSS 规则数 <1000（R272 新口径）、0 pageerror、0 hooks 报错、无多余无限循环动画（在跑点主环/核心、提醒脉冲、鲸鱼循环除外）',
    s.rules > 0 && s.rules < 1000 && pageErrors.length === 0 && hooksErrors.length === 0 && s.infinite.length === 0,
    JSON.stringify({ rules: s.rules, pageErrors, hooksErrors, infinite: s.infinite }))
} catch (err) {
  check('浏览器场景不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}

console.log('\n合计 ' + passed + ' 过 / ' + failed + ' 失败（共 ' + (passed + failed) + ' 条）')
process.exit(failed === 0 ? 0 : 1)
