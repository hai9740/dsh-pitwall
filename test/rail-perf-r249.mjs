// R249 — rail 折叠窄条流式去抖（独占端口 9427）
// 先生目标：继续优化本插件的性能和流畅度，直到完全不可能优化。
// R244 只给 compact 上了 2s 桶；rail 只用 updatedAt 判“是否今天”，不显示相对时间，
// 却仍走满宽严格比较 → 40 次同桶流式快照触发 40 次 rail 重渲染 / 80 次节点创建。
// R249 把窄版量化口径扩到 rail（mode !== 'full'），满宽仍严格；真变化必须立即刷新。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, FIXTURES, CLIENT } from './harness.mjs'

const PORT = Number(process.env.R249_PORT || 9427)
const HERE = path.dirname(fileURLToPath(import.meta.url))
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
  for (const id of IDS) by[id] = { id, title: 'R249 rail ' + id, cwd: 'D:/x', updatedAt: ts, blank: false, origin: 'user', token }
  return by
}
// 关键：不放 wait/fail，避免“有等待/失败自动展开”把 rail 顶成 compact
const makeStatus = (token) => new Map([
  ['s0', { running: true, token }],
  ['s3', { completionUnread: true, token }],
])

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
    window.__r249 = { railCreates: 0, nodeCreates: 0, mut: 0, ow: 0, stateGets: 0 }
    const origMO = window.MutationObserver
    window.MutationObserver = class extends origMO {
      constructor(cb) { super((records, obs) => { window.__r249.mut += records.length; if (typeof cb === 'function') cb(records, obs) }) }
    }
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    if (desc && typeof desc.get === 'function') {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() { window.__r249.ow += 1; return desc.get.call(this) },
      })
    }
    const origFetch = window.fetch
    window.fetch = function (url, ...rest) {
      const u = typeof url === 'string' ? url : (url && url.url) || ''
      if (u.indexOf('plugin/dsh-pitwall/state') >= 0) window.__r249.stateGets += 1
      return origFetch.call(this, url, ...rest)
    }
    window.__r249.reset = () => { window.__r249.railCreates = 0; window.__r249.nodeCreates = 0; window.__r249.mut = 0; window.__r249.ow = 0; window.__r249.stateGets = 0 }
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
        if (props.className === 'dsh-pitwall-rail') window.__r249.railCreates += 1
        if (props.className === 'dsh-pitwall-node') window.__r249.nodeCreates += 1
      }
      return orig.call(this, type, props, ...rest)
    }
    localStorage.clear()
    const ls = { expanded: '0', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }
    for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
    window.__current = 's0'
    window.__pitwallRightbarLeft = 660
    const bar = document.createElement('div')
    bar.className = 'sidebarCol'
    bar.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:100vh;z-index:1;pointer-events:none;background:#15171a'
    document.body.appendChild(bar)
  })
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(arg.status)), { ids: IDS, byId: makeById(BASE + 1000, 0), status: Array.from(makeStatus(0).entries()) })
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => window.__mount())
  await page.waitForTimeout(1000)

  const snap = () => {
    const active = document.querySelector('.dsh-pitwall-node[data-active="1"]')
    const rail = active ? active.querySelector('.dsh-pitwall-rail') : null
    const dots = rail ? Array.from(rail.querySelectorAll('.dsh-pitwall-raildot')) : []
    return {
      mode: rail ? 'rail' : (document.querySelector('.dsh-pitwall-card[data-active="1"]') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card[data-active="1"]').getAttribute('data-mode') : null,
      rail: !!rail,
      expanded: localStorage.getItem('dsh-pitwall:expanded'),
      rows: document.querySelectorAll('.dsh-pitwall-row').length,
      dots: dots.map((d) => ({ dot: d.getAttribute('data-dot'), title: d.getAttribute('title') || '', aria: d.getAttribute('aria-label') || '' })),
      counter: Object.assign({}, window.__r249),
      errs: window.__errs || [],
    }
  }

  const initial = await page.evaluate(snap)
  check('1 源码：R250 起全模式量化口径（含 rail），严格函数仍保留给对照',
    /function sameBoardList\(a, b\) \{ return sameBoardListNarrow\(a, b\) \}/.test(SRC)
      && SRC.includes('function sameBoardListNarrow(a, b)') && SRC.includes('function sameBoardListStrict(a, b)')
      && !SRC.includes('boardListNarrowMode ='),
    '全模式量化，strict 保留')
  check('2 真实 rail 夹具：expanded=0、当前活跃节点是 rail、无 card 活跃、8 行在隐藏列表里',
    initial.mode === 'rail' && initial.rail && initial.expanded === '0' && initial.rows === 8 && initial.dots.length > 0,
    JSON.stringify({ mode: initial.mode, rail: initial.rail, expanded: initial.expanded, rows: initial.rows, dots: initial.dots.length }))

  // ── ① 40 次同 2s 桶流式快照：rail 不应每次整块重渲染 ──────────────────────────
  const stream = await page.evaluate(async (arg) => {
    window.__r249.reset()
    const st = window.__stubState
    const base = Math.floor(Date.now() / 2000) * 2000
    for (let i = 0; i < 40; i += 1) {
      const by = {}
      for (const id of arg.ids) {
        const old = st.sessions.byId[id]
        by[id] = Object.assign({}, old, { updatedAt: base + 1000 + (i % 2 === 0 ? -600 : 600), token: i })
      }
      window.__set(arg.ids, by, new Map(st.status))
      await new Promise((r) => setTimeout(r, 8))
    }
    await new Promise((r) => setTimeout(r, 400))
    const active = document.querySelector('.dsh-pitwall-node[data-active="1"]')
    const rail = active ? active.querySelector('.dsh-pitwall-rail') : null
    return {
      railCreates: window.__r249.railCreates, nodeCreates: window.__r249.nodeCreates,
      mut: window.__r249.mut, ow: window.__r249.ow, stateGets: window.__r249.stateGets,
      dots: rail ? rail.querySelectorAll('.dsh-pitwall-raildot').length : -1,
      expanded: localStorage.getItem('dsh-pitwall:expanded'),
      railVisible: !!rail,
    }
  }, { ids: IDS })
  check('3 40 次同桶流式快照：rail 重渲染 ≤4 次（基线实测 40 次）、节点创建 ≤8 次（基线 80 次）',
    stream.railCreates <= 4 && stream.nodeCreates <= 8,
    JSON.stringify(stream))
  // R276：并发全量时偶发跨整分钟，8 个 rail 点会各刷新一次 title（8 条 mutation），
  // 40 次同桶流式本身仍应 0 次重渲染；单跑复核把上限从 12 收紧回 8（整分钟 title 一次刷新的量），
  // 真回归（40 次重渲染 → 数百条）仍能抓住。
  check('4 40 次同桶快照后 rail 仍折叠、点阵仍在、0 offsetWidth、0 /state、DOM 变更 ≤8（含整分钟 title 一次刷新）',
    stream.expanded === '0' && stream.railVisible && stream.dots === initial.dots.length
      && stream.ow === 0 && stream.stateGets === 0 && stream.mut <= 8,
    JSON.stringify({ dots: stream.dots, initialDots: initial.dots.length, mut: stream.mut, ow: stream.ow, stateGets: stream.stateGets }))

  // ── ② 真变必须立即刷新：标题 / 跨 2s 桶 / 状态 / 新会话 / ids 顺序 ──────────────
  const titleChange = await page.evaluate(async (arg) => {
    window.__r249.reset()
    const st = window.__stubState
    const by = {}
    for (const id of arg.ids) by[id] = Object.assign({}, st.sessions.byId[id])
    by.s5.title = 'R249 标题真变'
    window.__set(arg.ids, by, new Map(st.status))
    await new Promise((r) => setTimeout(r, 350))
    const dots = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
    return { railCreates: window.__r249.railCreates, titles: dots.map((d) => d.getAttribute('title') || '') }
  }, { ids: IDS })
  check('5 标题真变立即重渲染且 rail 点标题同步',
    titleChange.railCreates >= 1 && titleChange.titles.some((t) => t.includes('R249 标题真变')),
    JSON.stringify({ railCreates: titleChange.railCreates, hit: titleChange.titles.some((t) => t.includes('R249 标题真变')) }))

  const bucketChange = await page.evaluate(async (arg) => {
    window.__r249.reset()
    const st = window.__stubState
    const base = Math.floor(Date.now() / 2000) * 2000
    const by = {}
    for (const id of arg.ids) by[id] = Object.assign({}, st.sessions.byId[id], { updatedAt: base + 4000 })
    window.__set(arg.ids, by, new Map(st.status))
    await new Promise((r) => setTimeout(r, 350))
    return { railCreates: window.__r249.railCreates, expanded: localStorage.getItem('dsh-pitwall:expanded') }
  }, { ids: IDS })
  check('6 updatedAt 跨 2s 桶立即重渲染（量化不吞真变化），rail 不被顶开',
    bucketChange.railCreates >= 1 && bucketChange.expanded === '0',
    JSON.stringify(bucketChange))

  const statusChange = await page.evaluate(async (arg) => {
    window.__r249.reset()
    const st = window.__stubState
    const next = new Map(st.status)
    next.set('s0', { completionUnread: true })
    window.__set(arg.ids, st.sessions.byId, next)
    await new Promise((r) => setTimeout(r, 350))
    const dots = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
    return { railCreates: window.__r249.railCreates, unread: dots.filter((d) => d.getAttribute('data-dot') === 'unread').length }
  }, { ids: IDS })
  check('7 状态变化立即重渲染：s0 从在跑转未读完成，rail 出现 2 枚 unread 点',
    statusChange.railCreates >= 1 && statusChange.unread >= 2,
    JSON.stringify(statusChange))

  const newSession = await page.evaluate(async (arg) => {
    window.__r249.reset()
    const st = window.__stubState
    const ids = arg.ids.concat(['new1'])
    const by = {}
    for (const id of arg.ids) by[id] = Object.assign({}, st.sessions.byId[id])
    by.new1 = { id: 'new1', title: 'R249 新会话', cwd: 'D:/x', updatedAt: Date.now(), blank: false, origin: 'user' }
    window.__set(ids, by, new Map(st.status))
    await new Promise((r) => setTimeout(r, 350))
    const dots = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
    return { railCreates: window.__r249.railCreates, titles: dots.map((d) => d.getAttribute('title') || '') }
  }, { ids: IDS })
  check('8 新会话加入立即重渲染并出现在 rail 点阵',
    newSession.railCreates >= 1 && newSession.titles.some((t) => t.includes('R249 新会话')),
    JSON.stringify({ railCreates: newSession.railCreates, hit: newSession.titles.some((t) => t.includes('R249 新会话')) }))

  const orderChange = await page.evaluate(async () => {
    window.__r249.reset()
    const st = window.__stubState
    const ids = st.sessions.ids.slice()
    const i = ids.indexOf('s5'); const j = ids.indexOf('s6')
    const t = ids[i]; ids[i] = ids[j]; ids[j] = t
    window.__set(ids, st.sessions.byId, new Map(st.status))
    await new Promise((r) => setTimeout(r, 350))
    return { railCreates: window.__r249.railCreates, expanded: localStorage.getItem('dsh-pitwall:expanded') }
  })
  check('9 ids 顺序变化立即重渲染，rail 仍折叠',
    orderChange.railCreates >= 1 && orderChange.expanded === '0',
    JSON.stringify(orderChange))

  const final = await page.evaluate(snap)
  const realErrors = consoleErrors.filter((s) => s.indexOf('unique "key" prop') < 0)
  check('10 全程 0 pageerror、0 未捕获 console.error、0 hooks 报错',
    pageErrors.length === 0 && realErrors.length === 0 && final.errs.length === 0,
    JSON.stringify({ pageErrors, consoleErrors: realErrors, errs: final.errs }))
  console.log('\nR249 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
