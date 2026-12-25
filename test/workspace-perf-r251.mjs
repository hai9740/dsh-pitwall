// R251 — workspace 快照比较器忽略未使用的 updatedAt（独占端口 9447）
// 目标：继续优化本插件的性能和流畅度，直到完全不可能优化。
// Board 只用 workspace 的 title/path/sessionIds/defaultEnvironmentId/resources，不读 items/environments 的 updatedAt；
// 但 sameWorkspaces 之前严格比较 updatedAt → 宿主只刷新工作区/环境时间戳时也会绕过 sessions 去抖整块重渲染。
import fs from 'node:fs'
import { startServer, launch, FIXTURES, CLIENT } from './harness.mjs'

const PORT = Number(process.env.R251_PORT || 9447)
const SRC = fs.readFileSync(CLIENT, 'utf8')
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const ids = ['CUR', 'SAME', 'WB', 'OTHER']
const now = Date.now()
const byId = {
  CUR: { id: 'CUR', title: 'R251 当前', cwd: 'D:/work/a', updatedAt: now - 60e3, blank: false, origin: 'user' },
  SAME: { id: 'SAME', title: 'R251 同目录', cwd: 'D:/work/a', updatedAt: now - 65e3, blank: false, origin: 'user' },
  WB: { id: 'WB', title: 'R251 同工作区 b', cwd: 'D:/work/z', updatedAt: now - 70e3, blank: false, origin: 'user' },
  OTHER: { id: 'OTHER', title: 'R251 别的工作区', cwd: 'D:/other/d', updatedAt: now - 80e3, blank: false, origin: 'user' },
}
const SNAP = {
  items: [
    { workspaceId: 'w1', defaultEnvironmentId: 'e1', path: 'D:/work/a', title: 'Workspace A', sessionIds: ['CUR', 'SAME', 'WB'], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
    { workspaceId: 'w2', defaultEnvironmentId: 'e2', path: 'D:/other/d', title: 'Workspace Other', sessionIds: ['OTHER'], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
  ],
  environments: [
    { environmentId: 'e1', resources: [{ kind: 'dir', path: 'D:/work/a' }], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
  ],
  archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
}
const clone = (v) => JSON.parse(JSON.stringify(v))

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
const pageErrors = []
const consoleErrors = []
page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text())) })

try {
  await page.addInitScript(() => {
    window.__harnessHour = 14
    Date.prototype.getHours = function () { return 14 }
    window.__r251 = { cardCreates: 0, nodeCreates: 0, mut: 0, ow: 0 }
    const origMO = window.MutationObserver
    window.MutationObserver = class extends origMO {
      constructor(cb) { super((records, obs) => { window.__r251.mut += records.length; if (typeof cb === 'function') cb(records, obs) }) }
    }
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    if (desc && typeof desc.get === 'function') {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() { window.__r251.ow += 1; return desc.get.call(this) },
      })
    }
    window.__r251.reset = () => { window.__r251.cardCreates = 0; window.__r251.nodeCreates = 0; window.__r251.mut = 0; window.__r251.ow = 0 }
  })
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await page.evaluate((arg) => {
    localStorage.clear()
    const ls = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '0', demo: 'off' }
    for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
    window.__current = 'CUR'
    window.__set(arg.ids, arg.byId, new Map([['CUR', { running: true }]]))
    let snap = arg.snap
    const subs = new Set()
    window.__setWorkspaces = (next) => { snap = next; Array.from(subs).forEach((f) => { try { f() } catch (e) { window.__wsErr = String(e) } }) }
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
          element = Object.assign({}, element, { props: Object.assign({}, element.props, { useWorkspaces: window.__useWorkspaces }) })
        }
        return origRender(element)
      }
      return root
    }
    const origCreate = React.createElement
    React.createElement = function (type, props, ...rest) {
      if (type === 'div' && props) {
        if (props.className === 'dsh-pitwall-card') window.__r251.cardCreates += 1
        if (props.className === 'dsh-pitwall-node') window.__r251.nodeCreates += 1
      }
      return origCreate.call(this, type, props, ...rest)
    }
  }, { ids, byId, snap: SNAP })
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => window.__mount())
  await page.waitForTimeout(1000)

  const snap = () => {
    const node = document.querySelector('.dsh-pitwall-node[data-active="1"]')
    const card = node ? node.querySelector('.dsh-pitwall-card') : null
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const labels = card ? Array.from(card.querySelectorAll('.dsh-pitwall-wslabel')) : []
    return {
      mode: card ? card.getAttribute('data-mode') : null,
      rows: rows.length,
      ids: rows.map((r) => r.getAttribute('data-rowid')),
      labels: labels.map((l) => ({ text: l.textContent || '', title: l.getAttribute('title') || '' })),
      counter: Object.assign({}, window.__r251),
      errs: window.__errs || [],
    }
  }

  const initial = await page.evaluate(snap)
  const sameWsSrc = (() => {
    const start = SRC.indexOf('function sameWorkspaces(')
    const end = SRC.indexOf('function workspaceScopeOf(', start)
    return start >= 0 && end > start ? SRC.slice(start, end) : ''
  })()
  check('1 源码：sameWorkspaces 忽略未使用的 updatedAt/state/phase/error/archived/pinned，仍比较 title/path/sessionIds/resources',
    sameWsSrc.length > 0
      && !sameWsSrc.includes('updatedAt')
      && !sameWsSrc.includes('a.state !== b.state')
      && !sameWsSrc.includes('archivedSessionIds')
      && !sameWsSrc.includes('pinnedSessionIds')
      && sameWsSrc.includes('x.path !== y.path')
      && sameWsSrc.includes('!sameWorkspaceIds(x.sessionIds, y.sessionIds)')
      && sameWsSrc.includes('xr[j].kind !== yr[j].kind || xr[j].path !== yr[j].path'),
    'unused fields ignored; used fields strict')
  check('2 真实注入 useWorkspaces：compact 本工作区 3 行，CUR 当前行有 Workspace A 标签',
    initial.mode === 'compact' && initial.rows === 3 && initial.ids.includes('CUR') && initial.labels.some((l) => l.title === 'Workspace A'),
    JSON.stringify({ mode: initial.mode, ids: initial.ids, labels: initial.labels }))

  // ── ① 只刷新 workspace / environment updatedAt 20 次 ───────────────────────
  const churn = await page.evaluate(async (arg) => {
    window.__r251.reset()
    let cur = JSON.parse(JSON.stringify(arg.snap))
    for (let i = 0; i < 20; i += 1) {
      cur.items[0].updatedAt = '2026-12-25T00:00:' + String(i).padStart(2, '0') + '.000Z'
      cur.environments[0].updatedAt = '2026-12-25T00:00:' + String(i).padStart(2, '0') + '.000Z'
      cur.state = i % 2 ? 'busy' : 'idle'
      cur.phase = i % 2 ? 'loading' : 'ready'
      cur.error = i % 2 ? 'err' : null
      cur.archivedSessionIds = ['SAME']
      cur.pinnedSessionIds = ['CUR']
      cur = JSON.parse(JSON.stringify(cur))
      window.__setWorkspaces(cur)
      await new Promise((r) => setTimeout(r, 10))
    }
    await new Promise((r) => setTimeout(r, 300))
    return { cardCreates: window.__r251.cardCreates, nodeCreates: window.__r251.nodeCreates, mut: window.__r251.mut, ow: window.__r251.ow }
  }, { snap: SNAP })
  check('3 只刷新 workspace/environment 未使用字段 20 次：Board 重渲染 ≤1 次（基线实测 10 次）',
    churn.cardCreates <= 1 && churn.ow === 0,
    JSON.stringify(churn))

  // ── ② 真变必须刷新 ────────────────────────────────────────────────────────
  const titleChange = await page.evaluate(async (arg) => {
    window.__r251.reset()
    const next = JSON.parse(JSON.stringify(arg.snap))
    next.items[0].title = 'Workspace A2'
    window.__setWorkspaces(next)
    await new Promise((r) => setTimeout(r, 400))
    const labels = Array.from(document.querySelectorAll('.dsh-pitwall-wslabel'))
    return { cardCreates: window.__r251.cardCreates, titles: labels.map((l) => l.getAttribute('title') || '') }
  }, { snap: SNAP })
  check('4 workspace title 真变立即重渲染，标签 title 同步到 Workspace A2',
    titleChange.cardCreates >= 1 && titleChange.titles.includes('Workspace A2'),
    JSON.stringify(titleChange))

  const sessionIdsChange = await page.evaluate(async (arg) => {
    window.__r251.reset()
    const next = JSON.parse(JSON.stringify(arg.snap))
    next.items[0].sessionIds = ['CUR', 'SAME']
    window.__setWorkspaces(next)
    await new Promise((r) => setTimeout(r, 400))
    const card = document.querySelector('.dsh-pitwall-node[data-active="1"] .dsh-pitwall-card')
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    return { cardCreates: window.__r251.cardCreates, ids: rows.map((r) => r.getAttribute('data-rowid')) }
  }, { snap: SNAP })
  check('5 workspace sessionIds 真变立即重渲染，本工作区行从 3 降到 2（WB 移出）',
    sessionIdsChange.cardCreates >= 1 && sessionIdsChange.ids.length === 2 && !sessionIdsChange.ids.includes('WB'),
    JSON.stringify(sessionIdsChange))

  const resourcesChange = await page.evaluate(async (arg) => {
    window.__r251.reset()
    const next = JSON.parse(JSON.stringify(arg.snap))
    next.environments[0].resources.push({ kind: 'dir', path: 'D:/work/c' })
    window.__setWorkspaces(next)
    await new Promise((r) => setTimeout(r, 400))
    return { cardCreates: window.__r251.cardCreates, expanded: localStorage.getItem('dsh-pitwall:expanded') }
  }, { snap: SNAP })
  check('6 environment resources 真变立即重渲染',
    resourcesChange.cardCreates >= 1 && resourcesChange.expanded === '1',
    JSON.stringify(resourcesChange))

  const pure = await page.evaluate((arg) => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const base = JSON.parse(JSON.stringify(arg.snap))
    const ts = JSON.parse(JSON.stringify(base)); ts.items[0].updatedAt = '2026-12-26T00:00:00.000Z'; ts.environments[0].updatedAt = '2026-12-26T00:00:00.000Z'
    const title = JSON.parse(JSON.stringify(base)); title.items[0].title = 'X'
    const sids = JSON.parse(JSON.stringify(base)); sids.items[0].sessionIds.push('X')
    const res = JSON.parse(JSON.stringify(base)); res.environments[0].resources[0].path = 'D:/x'
    const state = JSON.parse(JSON.stringify(base)); state.state = 'busy'; state.phase = 'loading'; state.error = 'x'; state.archivedSessionIds = ['X']; state.pinnedSessionIds = ['Y']
    return {
      ts: T.sameWorkspaces(base, ts), title: T.sameWorkspaces(base, title),
      sids: T.sameWorkspaces(base, sids), res: T.sameWorkspaces(base, res), state: T.sameWorkspaces(base, state),
    }
  }, { snap: SNAP })
  check('7 纯函数：未使用字段变化返回 true；title/sessionIds/resources 变化返回 false',
    pure.ts === true && pure.state === true && pure.title === false && pure.sids === false && pure.res === false,
    JSON.stringify(pure))

  const final = await page.evaluate(snap)
  const realErrors = consoleErrors.filter((s) => s.indexOf('unique "key" prop') < 0)
  check('8 全程 0 pageerror、0 未捕获 console.error、0 hooks 报错',
    pageErrors.length === 0 && realErrors.length === 0 && final.errs.length === 0,
    JSON.stringify({ pageErrors, consoleErrors: realErrors, errs: final.errs }))
  console.log('\nR251 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
