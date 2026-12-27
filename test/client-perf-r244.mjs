// R244 — 纯客户端深度性能优化（独占端口 9387）
// 先生「针对 dsh0.4 最新版，深度优化插件性能」拍板：只做纯客户端，不动 index.js、不整体重启 DSH。
// R242 已做完待机专项；本组覆盖非待机（流式输出 / 窗口变化 / 跨标签页同步）的客户端常驻与突发开销。
//
// 实测口径（全部是 page.addInitScript 真实 hook，不写死假数字）：
//   · window.fetch → stateGets / otherGets
//   · window.setInterval → intervals（真实 ms 列表）
//   · window.setTimeout → timeout8（8s 活跃轮询起拍）
//   · MutationObserver 子类 → mut（DOM 变更条数）
//   · HTMLElement.prototype.offsetWidth getter → ow（同步布局读取次数）
//   · React.createElement 包装 → cardCreates（Board 整块重渲染次数，创建 .dsh-pitwall-card 一次即一次）
//
// 反假对照（父提交 / 451ff45 的 client.js 副本放 %TEMP%，同一脚本、同一窗口）：
//   PITWALL_CLIENT=<基线副本> R244_MEASURE=1 node test/client-perf-r244.mjs
// 基线在「窄版 40 次流式快照 → Board 重渲染 / DOM 变更」「定时器 20s 侧栏轮询」「窄版相等函数」
// 等关键断言上必须变红；功能类断言仍绿。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, FIXTURES, CLIENT, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = Number(process.env.R244_PORT || 9387)
const MEASURE = process.env.R244_MEASURE === '1'
const BASELINE_LINE = typeof process.env.R244_BASELINE === 'string' ? process.env.R244_BASELINE : ''
const EDGE = 10
const SIDEBAR = 240
const RIGHTBAR = 660
const HERE = path.dirname(fileURLToPath(import.meta.url))
// 跟随 PITWALL_CLIENT：基线反假对照时静态守卫也读基线副本
const SRC = fs.readFileSync(CLIENT, 'utf8')

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const IDS = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7']
const BASE = Math.floor(Date.now() / 2000) * 2000
const makeById = (ts, token) => {
  const by = {}
  for (const id of IDS) by[id] = { id, title: 'R244 会话 ' + id, cwd: 'D:/x', updatedAt: ts, blank: false, origin: 'user', token }
  return by
}
const makeStatus = (token) => new Map([
  ['s0', { running: true, token }],
  ['s1', { pendingInteraction: { kind: 'approval' }, token }],
  ['s2', { completionFailed: true, token }],
  ['s3', { completionUnread: true, token }],
])
const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}

// 与 harness.openBoard 同构，但在 page.goto 之前用 addInitScript 注入真实计数器。
async function openInstrumented(browser, port, opts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 }, opts.context || {}))
  const page = await ctx.newPage()
  const pageErrors = []
  const consoleErrors = []
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text())) })
  await page.addInitScript(() => {
    window.__harnessHour = 14
    Date.prototype.getHours = function () { return 14 }
    window.__r244 = { stateGets: 0, otherGets: 0, intervals: [], timeout8: 0, mut: 0, ow: 0, cardCreates: 0 }
    const origFetch = window.fetch
    window.fetch = function (url, ...rest) {
      const u = typeof url === 'string' ? url : (url && url.url) || ''
      if (u.indexOf('plugin/dsh-pitwall/state') >= 0) window.__r244.stateGets += 1
      else window.__r244.otherGets += 1
      return origFetch.call(this, url, ...rest)
    }
    const origSI = window.setInterval
    window.setInterval = function (fn, ms, ...rest) {
      window.__r244.intervals.push(ms)
      return origSI.call(this, fn, ms, ...rest)
    }
    const origST = window.setTimeout
    window.setTimeout = function (fn, ms, ...rest) {
      if (ms === 8000) window.__r244.timeout8 += 1
      return origST.call(this, fn, ms, ...rest)
    }
    const origMO = window.MutationObserver
    window.MutationObserver = class extends origMO {
      constructor(cb) {
        super((records, obs) => { window.__r244.mut += records.length; if (typeof cb === 'function') cb(records, obs) })
      }
    }
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    if (desc && typeof desc.get === 'function') {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() { window.__r244.ow += 1; return desc.get.call(this) },
      })
    }
    window.__r244.reset = () => {
      window.__r244.stateGets = 0
      window.__r244.otherGets = 0
      window.__r244.intervals = []
      window.__r244.timeout8 = 0
      window.__r244.mut = 0
      window.__r244.ow = 0
      window.__r244.cardCreates = 0
    }
  })
  await page.goto('http://127.0.0.1:' + port + '/')
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await page.evaluate(() => {
    const origCreate = React.createElement
    React.createElement = function (type, props, ...rest) {
      if (type === 'div' && props && props.className === 'dsh-pitwall-card') window.__r244.cardCreates += 1
      return origCreate.call(this, type, props, ...rest)
    }
  })
  if (typeof opts.beforeMount === 'function') await opts.beforeMount(page)
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => window.__mount())
  // 真实 DOM 变更观测：常驻一个 MutationObserver 统计整页 attributes/childList/characterData，
  // 上方 addInitScript 的 MutationObserver 子类会把每条 record 计入 __r244.mut。
  await page.evaluate(() => {
    window.__r244.mo = new MutationObserver(() => {})
    window.__r244.mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  })
  await page.waitForTimeout(opts.settle || 900)
  return { ctx, page, pageErrors, consoleErrors }
}

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
let ctx = null
let page = null
let ctxFull = null
let pageFull = null
let metrics = {}
try {
  // ── ① 源码形状静态守卫 ────────────────────────────────────────────
  check('1 全模式 2s 桶量化相等函数存在，严格函数保留给对照，sameBoardList 引用稳定',
    SRC.includes('function sameBoardListNarrow(a, b)') && SRC.includes('function sameBoardListStrict(a, b)')
    && /function sameBoardList\(a, b\) \{ return sameBoardListNarrow\(a, b\) \}/.test(SRC)
    && /const list = useSessions\(\(snapshot\) => snapshot, sameBoardList\)/.test(SRC)
    && !SRC.includes('boardListNarrowMode ='),
    'narrow=' + SRC.includes('function sameBoardListNarrow(a, b)') + ' strict=' + SRC.includes('function sameBoardListStrict(a, b)'))
  check('2 定时器收口：侧栏兜底 10s→20s 且待机停，30s 时间滴答与 R242 待机口径不动',
    SRC.includes('timer = window.setInterval(sync, 20000)')
    && !SRC.includes('timer = window.setInterval(sync, 10000)')
    && SRC.includes('const startPoll = () => { if (!__pitwallHarness || standbyRef.current) return')
    && SRC.includes('setTick((n) => n + 1), 30000')
    && SRC.includes('const TOKEN_REFRESH_STANDBY_MS = 40000'),
    'sidebar=20000ms, tick=30000ms')
  const placeDeps = /place\(cardRef\.current,[^\n]*\n\s*\}, \[([^\]]+)\]\)/.exec(SRC)
  const applyDeps = /React\.useLayoutEffect\(\(\) => \{ applyWidth\(railRef\.current[\s\S]*?\n\s*\}, \[([^\]]+)\]\)/.exec(SRC)
  const pd = placeDeps ? placeDeps[1].split(',').map((s) => s.trim()) : []
  const ad = applyDeps ? applyDeps[1].split(',').map((s) => s.trim()) : []
  check('3 布局依赖瘦身：place 17→15、applyWidth 7→5，且 applyWidth 值未变不写 DOM',
    pd.length === 15 && !pd.includes('expanded') && !pd.includes('dragW')
    && pd.includes('sizes.card') && pd.includes('placeTick')
    && ad.length === 5 && !ad.includes('expanded') && !ad.includes('vw')
    && /const nw = Math\.round\(w\) \+ 'px'\s+if \(el\.style\.width !== nw\) el\.style\.width = nw/.test(SRC),
    'placeDeps=' + pd.length + '(' + pd.join(',') + ') applyDeps=' + ad.length + '(' + ad.join(',') + ')')

  // ── ② 窄版非待机夹具 ──────────────────────────────────────────────
  const opened = await openInstrumented(browser, PORT, {
    settle: 1000,
    context: { viewport: { width: 1200, height: 760 } },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 's0'
        window.__pitwallRightbarLeft = arg.rightbar
        const bar = document.createElement('div')
        bar.className = 'sidebarCol'
        bar.style.cssText = 'position:fixed;left:0;top:0;width:' + arg.sidebar + 'px;height:100vh;z-index:1;pointer-events:none;background:#15171a'
        document.body.appendChild(bar)
      }, { ls: BASE_LS, sidebar: SIDEBAR, rightbar: RIGHTBAR })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(arg.status)), {
        ids: IDS, byId: makeById(BASE + 1000, 0), status: Array.from(makeStatus(0).entries()),
      })
    },
  })
  ctx = opened.ctx
  page = opened.page
  const initial = await page.evaluate(() => ({
    mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null,
    standby: !!document.querySelector('.dsh-pitwall-standby'),
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    intervals: window.__r244.intervals.slice(),
  }))
  check('4 夹具：窄版非待机态 8 行就位、无待机胶囊', initial.mode === 'compact' && !initial.standby && initial.rows === 8, JSON.stringify(initial))

  // ── ③ 40 次流式快照（仅 updatedAt ±600ms 与 token 变，同 2s 桶）────
  const stream = await page.evaluate(async (arg) => {
    window.__r244.reset()
    const st = window.__stubState
    for (let i = 0; i < 40; i += 1) {
      const by = {}
      for (const id of arg.ids) {
        by[id] = Object.assign({}, st.sessions.byId[id], { updatedAt: arg.base + 1000 + (i % 2 ? 600 : -600), token: i })
      }
      const status = new Map()
      for (const [k, v] of st.status) status.set(k, Object.assign({}, v, { token: i }))
      window.__set(arg.ids, by, status)
      await new Promise((r) => setTimeout(r, 25))
    }
    await new Promise((r) => setTimeout(r, 150))
    return { n: 40, renders: window.__r244.cardCreates, mut: window.__r244.mut, ow: window.__r244.ow, stateGets: window.__r244.stateGets }
  }, { ids: IDS, base: BASE })
  metrics.stream = stream
  if (BASELINE_LINE) metrics.baseline = BASELINE_LINE
  console.log('R244_METRICS ' + JSON.stringify(metrics))
  // 基线同一组实测约 40 次整板重渲染 / 120+ 条 DOM 变更；优化后应降一个数量级以上。
  check('5 窄版 40 次流式快照 → Board 重渲染 ≤4 次（基线实测 41 次）', stream.renders <= 4, JSON.stringify(stream))
  check('6 窄版 40 次流式快照 → DOM 变更 ≤40 条（基线实测 163 条）', stream.mut <= 40, JSON.stringify(stream))
  check('7 窄版 40 次流式快照 → offsetWidth 读取 = 0', stream.ow === 0, 'ow=' + stream.ow)

  // ── ④ 真变必刷新守卫（防假优化）────────────────────────────────────
  const feedAndMeasure = async (mutate) => {
    return await page.evaluate(async (arg) => {
      window.__r244.reset()
      const st = window.__stubState
      const ids = st.sessions.ids.slice()
      const by = Object.assign({}, st.sessions.byId)
      const status = new Map(st.status)
      // eslint-disable-next-line no-new-func
      const fn = new Function('ids', 'by', 'status', 'arg', arg.code)
      fn(ids, by, status, arg)
      window.__set(ids, by, status)
      await new Promise((r) => setTimeout(r, 220))
      return { renders: window.__r244.cardCreates, mut: window.__r244.mut, ow: window.__r244.ow }
    }, { code: mutate })
  }
  const rTitle = await feedAndMeasure('by.s4 = Object.assign({}, by.s4, { title: "R244 标题真变" });')
  const titleOk = await page.locator('.dsh-pitwall-row[data-rowid="s4"] .dsh-pitwall-ttl').textContent()
  check('8 真变必刷新：标题变化立即重渲染且 DOM 文案同步', rTitle.renders >= 1 && rTitle.mut > 0 && titleOk.includes('标题真变'),
    JSON.stringify(rTitle) + ' title=' + titleOk)

  const rBucket = await feedAndMeasure('for (const k of Object.keys(by)) by[k] = Object.assign({}, by[k], { updatedAt: by[k].updatedAt + 2200 });')
  check('9 真变必刷新：updatedAt 跨 2s 桶立即重渲染（量化不吞真变化）', rBucket.renders >= 1 && rBucket.mut > 0, JSON.stringify(rBucket))

  const rPhase = await feedAndMeasure('status.set("s4", { pendingInteraction: { kind: "approval" } });')
  const phaseOk = await page.locator('.dsh-pitwall-row[data-rowid="s4"]').getAttribute('data-phase')
  check('10 真变必刷新：phase 转 wait 立即重渲染', rPhase.renders >= 1 && phaseOk === 'wait', JSON.stringify(rPhase) + ' phase=' + phaseOk)

  const rNew = await feedAndMeasure('ids.push("new1"); by.new1 = { id: "new1", title: "R244 新会话", cwd: "D:/x", updatedAt: Date.now(), blank: false, origin: "user" };')
  const newOk = await page.locator('.dsh-pitwall-row[data-rowid="new1"]').count()
  check('11 真变必刷新：新会话加入立即重渲染', rNew.renders >= 1 && newOk === 1, JSON.stringify(rNew) + ' newRow=' + newOk)

  const orderBefore = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row')).map((e) => e.getAttribute('data-rowid')).join(','))
  const rOrder = await feedAndMeasure('ids.reverse();')
  const orderAfter = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row')).map((e) => e.getAttribute('data-rowid')).join(','))
  check('12 真变必刷新：ids 顺序变化立即重渲染且行序随之变化',
    rOrder.renders >= 1 && rOrder.mut > 0 && orderBefore !== orderAfter,
    JSON.stringify(rOrder) + ' before=' + orderBefore + ' after=' + orderAfter)

  // ── ⑤ B 层 1h 边界与时间标签（time-label-r219 / R230 不破）────────
  const timeProbe = await page.evaluate(async () => {
    const now = Date.now()
    const mod = window.__spec.factory(function (id) { if (id === 'react') return window.React; throw new Error('req:' + id) })
    const T = mod.__test
    const mk = (at) => ({ id: 'x', title: 'x', cwd: 'D:/x', updatedAt: at, blank: false, origin: 'user' })
    const a = { ids: ['x'], byId: { x: mk(1000000) } }
    const b = { ids: ['x'], byId: { x: mk(1000001) } }       // 同 2s 桶
    const c = { ids: ['x'], byId: { x: mk(1002000) } }       // 跨 2s 桶
    const d = { ids: ['x'], byId: { x: mk(1000000) } }
    d.byId.x.title = '变标题'
    const e = { ids: ['x', 'y'], byId: { x: mk(1000000), y: mk(1000000) } }
    const narrow = typeof T.sameBoardListNarrow === 'function' ? T.sameBoardListNarrow : null
    const strict = typeof T.sameBoardListStrict === 'function' ? T.sameBoardListStrict : null
    const guards = {
      sameBucket: narrow ? narrow(a, b) : null,
      crossBucket: narrow ? narrow(a, c) : null,
      titleChanged: narrow ? narrow(a, d) : null,
      newSession: narrow ? narrow(a, e) : null,
      strictCrossBucket: strict ? strict(a, b) : null,
    }
    // B 层 1h 边界：59 分钟前入 B，61 分钟前不入 B
    const rows = [
      { id: 't30', phase: 'idle', at: now - 30 * 60000 },
      { id: 't59', phase: 'idle', at: now - 59 * 60000 },
      { id: 't61', phase: 'idle', at: now - 61 * 60000 },
    ]
    const tiers = T.compactTierRows(rows, now)
    return { guards, bIds: tiers.b.map((r) => r.id), t: (k) => k }
  })
  check('13 B 层 1h 边界与窄版相等守卫：同桶去重/跨桶必刷/标题必刷/新会话必刷、59min 入 B、61min 不入 B',
    timeProbe.guards.sameBucket === true && timeProbe.guards.crossBucket === false
    && timeProbe.guards.titleChanged === false && timeProbe.guards.newSession === false
    && timeProbe.guards.strictCrossBucket === false
    && timeProbe.bIds.join(',') === 't30,t59', JSON.stringify(timeProbe))

  // 真实 DOM 时间标签仍按分钟输出（不因量化变成错误文案）
  const labels = await page.evaluate(async () => {
    const st = window.__stubState
    const ids = ['m5', 'm59']
    const by = {}
    const now = Date.now()
    for (const [id, delta] of [['m5', 5 * 60000], ['m59', 59 * 60000]]) {
      by[id] = { id, title: '时间 ' + id, cwd: 'D:/x', updatedAt: now - delta, blank: false, origin: 'user' }
    }
    window.__set(ids, by, new Map())
    await new Promise((r) => setTimeout(r, 220))
    return Array.from(document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-time')).map((e) => e.textContent)
  })
  check('14 时间标签仍准确：5 分钟前 / 59 分钟前（量化未改动 timeLabel）',
    labels.includes('5 分钟前') && labels.includes('59 分钟前'), JSON.stringify(labels))

  // ── ⑥ 定时器收口与跨标签页同步 ─────────────────────────────────────
  // 用挂载瞬间的原始 intervals（后续测量重置过计数器）
  const timers = initial.intervals
  check('15 定时器收口：仅 30s 时间滴答 + 20s 侧栏兜底，无 10s 常驻轮询',
    timers.includes(30000) && timers.includes(20000) && !timers.includes(10000),
    'intervals=' + JSON.stringify(timers))

  // 恢复基础 8 行夹具，再验 storage 事件驱动的跨标签页同步
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(arg.status)), {
    ids: IDS, byId: makeById(BASE + 1000, 0), status: Array.from(makeStatus(0).entries()),
  })
  await page.waitForTimeout(220)
  const storageOk = await page.evaluate(async () => {
    localStorage.setItem('dsh-pitwall:hidden', 's0')
    window.dispatchEvent(new StorageEvent('storage', { key: 'dsh-pitwall:hidden', newValue: 's0' }))
    await new Promise((r) => setTimeout(r, 220))
    const gone = document.querySelector('.dsh-pitwall-row[data-rowid="s0"]') === null
    localStorage.removeItem('dsh-pitwall:hidden')
    window.dispatchEvent(new StorageEvent('storage', { key: 'dsh-pitwall:hidden', newValue: null }))
    await new Promise((r) => setTimeout(r, 220))
    const back = document.querySelector('.dsh-pitwall-row[data-rowid="s0"]') !== null
    return { gone, back }
  })
  check('16 跨标签页同步仍生效：storage 事件即时隐藏/恢复行（不靠轮询）', storageOk.gone && storageOk.back, JSON.stringify(storageOk))

  // ── ⑦ R250：满宽同样 2s 桶去抖（可见行为不变，40 次同桶抖动不再全重渲染）──────
  const fullOpen = await openInstrumented(browser, PORT, {
    settle: 1100,
    context: { viewport: { width: 760, height: 900 } },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = 's0'
      }, { ls: Object.assign({}, BASE_LS, { width: 'full' }) })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(arg.status)), {
        ids: IDS, byId: makeById(BASE + 1000, 0), status: Array.from(makeStatus(0).entries()),
      })
    },
  })
  ctxFull = fullOpen.ctx
  pageFull = fullOpen.page
  const fullStream = await pageFull.evaluate(async (arg) => {
    window.__r244.reset()
    const st = window.__stubState
    for (let i = 0; i < 40; i += 1) {
      const by = {}
      for (const id of arg.ids) by[id] = Object.assign({}, st.sessions.byId[id], { updatedAt: arg.base + 1000 + (i % 2 ? 600 : -600), token: i })
      window.__set(arg.ids, by, st.status)
      await new Promise((r) => setTimeout(r, 25))
    }
    await new Promise((r) => setTimeout(r, 150))
    return {
      mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null,
      renders: window.__r244.cardCreates, mut: window.__r244.mut, ow: window.__r244.ow,
    }
  }, { ids: IDS, base: BASE })
  metrics.fullStream = fullStream
  check('17 满宽同样 2s 桶去抖：同组 40 次同桶抖动重渲染 ≤4 次（基线 41 次）、0 offsetWidth',
    fullStream.mode === 'full' && fullStream.renders <= 4 && fullStream.ow === 0,
    JSON.stringify(fullStream))

  // ── ⑧ 布局依赖瘦身：四角停靠 + 窗口缩放不抖动 ─────────────────────
  await page.evaluate(() => window.__r244.reset())
  const corners = {}
  for (const corner of ['tl', 'tr', 'bl', 'br']) {
    await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 6000 })
    // R262：四角停靠在「更多…」里
    await expandMenuMore(page)
    await page.locator('.dsh-pitwall-menu [data-corner="' + corner + '"]').click()
    await page.waitForTimeout(250)
    corners[corner] = await page.evaluate(() => {
      const card = document.querySelector('.dsh-pitwall-node[data-active="1"]')
      const r = card ? card.getBoundingClientRect() : null
      return r ? { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight,
        dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || 'null') } : null
    })
  }
  const cornersOk = ['tl', 'tr', 'bl', 'br'].every((c) => corners[c] && corners[c].dock && corners[c].dock.corner === c
    && corners[c].left >= 0 && corners[c].top >= 0 && corners[c].right <= corners[c].vw + 1 && corners[c].bottom <= corners[c].vh + 1)
  check('18 place/applyWidth 依赖瘦身后四角停靠准确、不越视口', cornersOk, JSON.stringify(corners))

  for (const [w, h] of [[900, 620], [1400, 820], [1200, 760]]) {
    await page.setViewportSize({ width: w, height: h })
    await page.waitForTimeout(180)
  }
  // R273：弱机全量并发时 180ms 内 React 位置状态可能还没落定，卡片会短暂停在旧视口的角落；
  // 等它钉回视口内再量（最多 2 秒；2 秒后仍越界才算真回退）。
  await page.waitForFunction(() => {
    const card = document.querySelector('.dsh-pitwall-node[data-active="1"]')
    if (!card) return false
    const r = card.getBoundingClientRect()
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1
  }, null, { timeout: 2000 }).catch(() => {})
  const resized = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-node[data-active="1"]')
    const r = card ? card.getBoundingClientRect() : null
    return { r: r ? { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) } : null,
      vw: innerWidth, vh: innerHeight, ow: window.__r244.ow }
  })
  // R262：窄版菜单的「更多…」展开后要重新夹顶边，每次开菜单多读 1 次 offsetWidth（4 次开菜单 + 3 次 resize ≤ 8）。
  check('19 窗口缩放后卡片钉在角落不抖动、无额外 offsetWidth 读取（sidebarRight 3 次/3 次 resize；菜单展开多夹一次 ≤8）',
    resized.r && resized.r.left >= 0 && resized.r.top >= 0 && resized.r.right <= resized.vw + 1 && resized.r.bottom <= resized.vh + 1 && resized.ow <= 8,
    JSON.stringify(resized))

  // ── ⑨ R242 待机收益不回退（31s 真等 + 快速唤醒）──────────────────
  await page.setViewportSize({ width: 1200, height: 760 })
  await page.evaluate(() => {
    const now = Date.now()
    const by = {}
    for (const id of ['o1', 'o2']) by[id] = { id, title: 'R244 旧空闲 ' + id, cwd: 'D:/x', updatedAt: now - 3 * 86400e3, blank: false, origin: 'user' }
    window.__set(['o1', 'o2'], by, new Map())
    window.__r244.reset()
  })
  await page.waitForTimeout(31000)
  const standby = await page.evaluate(() => {
    const cap = document.querySelector('.dsh-pitwall-standby')
    const cs = cap ? getComputedStyle(cap) : null
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const infinite = [...document.querySelectorAll('.dsh-pitwall-standby, .dsh-pitwall-standby-dot')]
      .filter((el) => String(getComputedStyle(el).animationIterationCount).includes('infinite')).length
    return {
      cap: !!cap, backdropFilter: cs ? cs.backdropFilter : null,
      tickCalls: window.__r244.intervals.filter((ms) => ms === 30000).length,
      intervals: window.__r244.intervals.slice(),
      stateGets: window.__r244.stateGets, ow: window.__r244.ow, rules, infinite,
      qsaNode: 0,
    }
  })
  metrics.standby = standby
  check('20 R242 不回退：待机 31s 内 30s tick = 0、/state ≤1',
    standby.cap && standby.tickCalls === 0 && standby.stateGets <= 1, JSON.stringify(standby))
  check('21 R242 不回退：待机态 0 侧栏轮询定时器、backdropFilter=none、0 offsetWidth、CSS <1000、0 无限动画',
    standby.intervals.length === 0 && standby.backdropFilter === 'none' && standby.ow === 0
    && standby.rules > 0 && standby.rules < 1000 && standby.infinite === 0, JSON.stringify(standby))

  const wake = await page.evaluate(async () => {
    const t0 = performance.now()
    const now = Date.now()
    const by = { o1: { id: 'o1', title: 'R244 旧空闲 o1', cwd: 'D:/x', updatedAt: now - 3 * 86400e3, blank: false, origin: 'user' },
      wake1: { id: 'wake1', title: 'R244 唤醒', cwd: 'D:/x', updatedAt: now, blank: false, origin: 'user' } }
    window.__set(['o1', 'wake1'], by, new Map([['wake1', { running: true }]]))
    const waitCard = () => new Promise((resolve) => {
      const done = () => {
        if (document.querySelector('.dsh-pitwall-standby') === null && document.querySelector('.dsh-pitwall-row[data-rowid="wake1"]') !== null) {
          resolve(performance.now() - t0); return true
        }
        return false
      }
      if (done()) return
      const mo = new MutationObserver(() => { if (done()) mo.disconnect() })
      mo.observe(document.body, { childList: true, subtree: true, attributes: true })
      setTimeout(() => { mo.disconnect(); resolve(-1) }, 2000)
    })
    const ms = await waitCard()
    return { ms: Math.round(ms), capGone: document.querySelector('.dsh-pitwall-standby') === null,
      row: !!document.querySelector('.dsh-pitwall-row[data-rowid="wake1"]') }
  })
  metrics.wake = wake
  check('22 R242 不回退：快速唤醒 ≤1500ms 自动展开卡片',
    wake.ms >= 0 && wake.ms <= 1500 && wake.capGone && wake.row, JSON.stringify(wake))

  // 基线副本同样会出 React dev 的 key 警告（满宽 Row 既有行为，与本轮无关），单独排除后要求 0 真错误
  const realErrors = (a) => a.filter((s) => s.indexOf('unique "key" prop') < 0)
  check('23 全程 0 pageerror、0 hooks 报错、0 未捕获 console.error（排除基线已有的 React key 警告）',
    opened.pageErrors.length === 0 && fullOpen.pageErrors.length === 0
    && realErrors(opened.consoleErrors).length === 0 && realErrors(fullOpen.consoleErrors).length === 0,
    JSON.stringify({ compact: realErrors(opened.consoleErrors.concat(opened.pageErrors)), full: realErrors(fullOpen.consoleErrors.concat(fullOpen.pageErrors)) }))
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  if (ctxFull) await ctxFull.close()
  await browser.close()
  server.close()
}
console.log('\n结果：' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条' + (MEASURE ? '（反假对照模式）' : ''))
process.exit(failed === 0 ? 0 : 1)
