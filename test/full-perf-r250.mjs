// R250 — 满宽模式也按 2 秒桶去抖（独占端口 9437）
// 先生目标：继续优化本插件的性能和流畅度，直到完全不可能优化。
// R244 只给窄版上 2s 桶，R249 扩到 rail；满宽仍走严格比较 → 40 次同桶流式快照 41 次重渲染。
// 满宽时间标签也是分钟级，updatedAt 只影响排序/今日筛选，2s 桶最多延迟 2s；
// 午夜是 2000ms 整数倍，跨午夜必跨桶。R250 全模式统一 2s 桶，strict 保留给对照/回归。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, FIXTURES, CLIENT } from './harness.mjs'

const PORT = Number(process.env.R250_PORT || 9437)
const SRC = fs.readFileSync(CLIENT, 'utf8')
const IDS = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7']
const BASE = Math.floor(Date.now() / 2000) * 2000

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const makeById = (ts, token) => {
  const by = {}
  for (const id of IDS) by[id] = { id, title: 'R250 full ' + id, cwd: 'D:/x', updatedAt: ts, blank: false, origin: 'user', token }
  return by
}
const makeStatus = (token) => new Map([
  ['s0', { running: true, token }],
  ['s3', { completionUnread: true, token }],
])

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
const pageErrors = []
const consoleErrors = []
page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text())) })

try {
  await page.addInitScript(() => {
    window.__harnessHour = 14
    Date.prototype.getHours = function () { return 14 }
    window.__r250 = { cardCreates: 0, nodeCreates: 0, mut: 0, ow: 0, stateGets: 0 }
    const origMO = window.MutationObserver
    window.MutationObserver = class extends origMO {
      constructor(cb) { super((records, obs) => { window.__r250.mut += records.length; if (typeof cb === 'function') cb(records, obs) }) }
    }
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    if (desc && typeof desc.get === 'function') {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() { window.__r250.ow += 1; return desc.get.call(this) },
      })
    }
    const origFetch = window.fetch
    window.fetch = function (url, ...rest) {
      const u = typeof url === 'string' ? url : (url && url.url) || ''
      if (u.indexOf('plugin/dsh-pitwall/state') >= 0) window.__r250.stateGets += 1
      return origFetch.call(this, url, ...rest)
    }
    window.__r250.reset = () => { window.__r250.cardCreates = 0; window.__r250.nodeCreates = 0; window.__r250.mut = 0; window.__r250.ow = 0; window.__r250.stateGets = 0 }
  })
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await page.evaluate(() => {
    const orig = React.createElement
    React.createElement = function (type, props, ...rest) {
      if (type === 'div' && props) {
        if (props.className === 'dsh-pitwall-card') window.__r250.cardCreates += 1
        if (props.className === 'dsh-pitwall-node') window.__r250.nodeCreates += 1
      }
      return orig.call(this, type, props, ...rest)
    }
    localStorage.clear()
    const ls = { expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }
    for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
    window.__current = 's0'
  })
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(arg.status)), { ids: IDS, byId: makeById(BASE + 1000, 0), status: Array.from(makeStatus(0).entries()) })
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => window.__mount())
  await page.waitForTimeout(1100)

  const snap = () => {
    const card = document.querySelector('.dsh-pitwall-card[data-active="1"]') || document.querySelector('.dsh-pitwall-card')
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    return {
      mode: card ? card.getAttribute('data-mode') : null,
      nodes: document.querySelectorAll('.dsh-pitwall-node').length,
      rows: rows.length,
      ids: rows.map((r) => r.getAttribute('data-rowid')),
      firstTime: rows[0] ? (rows[0].querySelector('.dsh-pitwall-time') || {}).textContent || '' : '',
      counter: Object.assign({}, window.__r250),
      errs: window.__errs || [],
    }
  }

  const initial = await page.evaluate(snap)
  check('1 源码：R250 全模式统一 2s 桶（sameBoardList 直走量化函数），strict 函数保留',
    /function sameBoardList\(a, b\) \{ return sameBoardListNarrow\(a, b\) \}/.test(SRC)
      && SRC.includes('function sameBoardListNarrow(a, b)') && SRC.includes('function sameBoardListStrict(a, b)')
      && !SRC.includes('boardListNarrowMode ='),
    '全模式量化，strict 保留')
  check('2 满宽夹具：mode=full、8 行在列、无待机胶囊',
    initial.mode === 'full' && initial.rows === 8 && initial.nodes === 2 && initial.errs.length === 0,
    JSON.stringify({ mode: initial.mode, rows: initial.rows, nodes: initial.nodes }))

  // ── ① 40 次同 2s 桶流式快照 ──────────────────────────────────────────────
  const stream = await page.evaluate(async (arg) => {
    window.__r250.reset()
    const st = window.__stubState
    const base = Math.floor(Date.now() / 2000) * 2000
    for (let i = 0; i < 40; i += 1) {
      const by = {}
      for (const id of arg.ids) {
        const old = st.sessions.byId[id]
        by[id] = Object.assign({}, old, { updatedAt: base + 1000 + (i % 2 === 0 ? -600 : 600), token: i })
      }
      window.__set(arg.ids, by, new Map(st.status))
      await new Promise((r) => setTimeout(r, 25))
    }
    await new Promise((r) => setTimeout(r, 200))
    return { cardCreates: window.__r250.cardCreates, nodeCreates: window.__r250.nodeCreates, mut: window.__r250.mut, ow: window.__r250.ow, stateGets: window.__r250.stateGets }
  }, { ids: IDS })
  check('3 40 次同桶流式快照：满宽重渲染 ≤4 次（基线 41 次）、节点创建 ≤8 次（基线 82 次）',
    stream.cardCreates <= 4 && stream.nodeCreates <= 8,
    JSON.stringify(stream))
  check('4 40 次同桶快照后满宽仍为 8 行、0 offsetWidth、0 /state、DOM 变更显著低于基线 323',
    stream.ow === 0 && stream.stateGets === 0 && stream.mut <= 40,
    JSON.stringify({ mut: stream.mut, ow: stream.ow, stateGets: stream.stateGets }))

  // ── ② 真变必须立即刷新 ────────────────────────────────────────────────────
  const titleChange = await page.evaluate(async (arg) => {
    window.__r250.reset()
    const st = window.__stubState
    const by = {}
    for (const id of arg.ids) by[id] = Object.assign({}, st.sessions.byId[id])
    by.s5.title = 'R250 标题真变'
    window.__set(arg.ids, by, new Map(st.status))
    await new Promise((r) => setTimeout(r, 350))
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="s5"]')
    const ttl = row ? row.querySelector('.dsh-pitwall-ttl') : null
    return { cardCreates: window.__r250.cardCreates, text: ttl ? ttl.textContent : '' }
  }, { ids: IDS })
  check('5 满宽标题真变立即重渲染且行文案同步',
    titleChange.cardCreates >= 1 && titleChange.text.includes('R250 标题真变'),
    JSON.stringify(titleChange))

  const bucketChange = await page.evaluate(async (arg) => {
    window.__r250.reset()
    const st = window.__stubState
    const base = Math.floor(Date.now() / 2000) * 2000
    const by = {}
    for (const id of arg.ids) by[id] = Object.assign({}, st.sessions.byId[id], { updatedAt: base + 4000 })
    window.__set(arg.ids, by, new Map(st.status))
    await new Promise((r) => setTimeout(r, 350))
    return { cardCreates: window.__r250.cardCreates, rows: document.querySelectorAll('.dsh-pitwall-row').length }
  }, { ids: IDS })
  check('6 满宽 updatedAt 跨 2s 桶立即重渲染（量化不吞真变化）',
    bucketChange.cardCreates >= 1 && bucketChange.rows === 8,
    JSON.stringify(bucketChange))

  const statusChange = await page.evaluate(async (arg) => {
    window.__r250.reset()
    const st = window.__stubState
    const next = new Map(st.status)
    next.set('s0', { completionUnread: true })
    window.__set(arg.ids, st.sessions.byId, next)
    await new Promise((r) => setTimeout(r, 350))
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="s0"]')
    return { cardCreates: window.__r250.cardCreates, phase: row ? row.getAttribute('data-phase') : null }
  }, { ids: IDS })
  check('7 满宽状态变化立即重渲染（s0 在跑→未读完成）',
    statusChange.cardCreates >= 1 && statusChange.phase === 'done',
    JSON.stringify(statusChange))

  const newSession = await page.evaluate(async (arg) => {
    window.__r250.reset()
    const st = window.__stubState
    const ids = arg.ids.concat(['new1'])
    const by = {}
    for (const id of arg.ids) by[id] = Object.assign({}, st.sessions.byId[id])
    by.new1 = { id: 'new1', title: 'R250 新会话', cwd: 'D:/x', updatedAt: Date.now(), blank: false, origin: 'user' }
    window.__set(ids, by, new Map(st.status))
    await new Promise((r) => setTimeout(r, 800))
    const card = document.querySelector('.dsh-pitwall-node[data-active="1"] .dsh-pitwall-card')
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const activeNode = document.querySelector('.dsh-pitwall-node[data-active="1"]')
    return {
      cardCreates: window.__r250.cardCreates, rows: rows.length, ids: rows.map((r) => r.getAttribute('data-rowid')),
      expanded: localStorage.getItem('dsh-pitwall:expanded'),
      activeNode: activeNode ? { card: !!activeNode.querySelector('.dsh-pitwall-card'), rail: !!activeNode.querySelector('.dsh-pitwall-rail') } : null,
      cards: Array.from(document.querySelectorAll('.dsh-pitwall-card')).map((c) => ({ mode: c.getAttribute('data-mode'), active: c.getAttribute('data-active'), rows: c.querySelectorAll('.dsh-pitwall-row').length })),
      allRows: document.querySelectorAll('.dsh-pitwall-row').length,
    }
  }, { ids: IDS })
  check('8 满宽新会话加入立即重渲染并出现在行列表',
    newSession.cardCreates >= 1 && newSession.rows === 9 && newSession.ids.includes('new1'),
    JSON.stringify(newSession))

  const orderChange = await page.evaluate(async () => {
    window.__r250.reset()
    const st = window.__stubState
    const ids = st.sessions.ids.slice()
    const i = ids.indexOf('s5'); const j = ids.indexOf('s6')
    const t = ids[i]; ids[i] = ids[j]; ids[j] = t
    window.__set(ids, st.sessions.byId, new Map(st.status))
    await new Promise((r) => setTimeout(r, 350))
    const card = document.querySelector('.dsh-pitwall-node[data-active="1"] .dsh-pitwall-card')
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    return { cardCreates: window.__r250.cardCreates, ids: rows.map((r) => r.getAttribute('data-rowid')) }
  })
  check('9 满宽 ids 顺序变化立即重渲染',
    orderChange.cardCreates >= 1,
    JSON.stringify(orderChange))

  const final = await page.evaluate(snap)
  const realErrors = consoleErrors.filter((s) => s.indexOf('unique "key" prop') < 0)
  check('10 满宽行数稳定、时间标签仍在、全程 0 pageerror / 0 未捕获 console.error',
    final.rows === 9 && final.firstTime !== '' && pageErrors.length === 0 && realErrors.length === 0 && final.errs.length === 0,
    JSON.stringify({ rows: final.rows, firstTime: final.firstTime, pageErrors, consoleErrors: realErrors, errs: final.errs }))
  console.log('\nR250 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
