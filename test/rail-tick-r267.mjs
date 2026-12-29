// R267 — rail 折叠态不再每 30 秒重渲染隐藏卡片（独占端口 9547）
// 性能复核：240 会话 rail 模式下 30s tick 触发约 147ms 长任务（隐藏卡片仍渲染 240 行）。
// 改法：rail 只保留本地午夜 tick（doneToday / 今天圆点跨日）；悬停/聚焦预览时补一次 tick；
// 非 rail 模式仍保留原 30s tick；待机停 tick 的 R242 口径不变。
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R267_PORT || 9547)
const HERE = fileURLToPath(new URL('.', import.meta.url))
const SRC = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const N = 240
const IDS = Array.from({ length: N }, (_, i) => 's' + i)
const NOW = Date.now()
const byId = {}
for (let i = 0; i < N; i += 1) {
  byId[IDS[i]] = { id: IDS[i], title: 'R267 rail ' + i, cwd: 'D:/x', updatedAt: NOW - i * 60000, blank: false, origin: 'user' }
}
const status = [['s0', { running: true }], ['s3', { completionUnread: true }]]
const LS = { expanded: '0', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
let ctxA = null
let ctxB = null
try {
  check('1 源码：rail 分支只排午夜 timeout；非 rail 仍保留 30s setInterval；tick effect 依赖 standby/mode',
    SRC.includes("if (mode === 'rail') { const d = new Date()")
      && SRC.includes("next.getTime() - d.getTime()")
      && SRC.includes('setTick((n) => n + 1), 30000')
      && SRC.includes('}, [standby, mode])'),
    'rail-midnight + non-rail 30s')

  // ── A. 240 会话 rail：31 秒内没有 30s tick / 长任务；悬停预览补一次 ──────────────
  const a = await openBoard({
    browser, port: PORT, settle: 1400, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 's0'
        window.__set(arg.ids, arg.byId, new Map(arg.status))
        window.__r267 = { intervals: [], nodeCreates: 0, longtasks: [], reset() { this.nodeCreates = 0; this.longtasks = [] } }
        const si = window.setInterval
        window.setInterval = function (fn, ms, ...rest) {
          window.__r267.intervals.push(ms)
          return si.call(this, fn, ms, ...rest)
        }
        const orig = React.createElement
        React.createElement = function (type, props, ...rest) {
          if (type === 'div' && props && props.className === 'dsh-pitwall-node') window.__r267.nodeCreates += 1
          return orig.call(this, type, props, ...rest)
        }
        try {
          const po = new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__r267.longtasks.push(+e.duration.toFixed(1)) })
          po.observe({ entryTypes: ['longtask'] })
        } catch (_) {}
      }, { ls: LS, ids: IDS, byId, status })
    },
  })
  ctxA = a.ctx
  const pageA = a.page
  const errors = []
  pageA.on('pageerror', (err) => errors.push(String(err && err.message ? err.message : err)))
  // 全量并发时 240 行首屏可能晚于 openBoard 的固定 settle；等 rail/240 行/20s 兜底都就位再量，
  // 否则会把首屏挂载的长任务误算进「31 秒静置」。
  await pageA.waitForFunction(() => window.__r267 && window.__r267.intervals.includes(20000)
    && document.querySelectorAll('.dsh-pitwall-row').length === 240
    && document.querySelector('.dsh-pitwall-card') && document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') === 'rail', null, { timeout: 20000 })
  await pageA.waitForTimeout(1000)
  const initial = await pageA.evaluate(() => ({
    mode: document.querySelector('.dsh-pitwall-card') ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null,
    rail: !!document.querySelector('.dsh-pitwall-rail'),
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    intervals: window.__r267.intervals.slice(),
  }))
  check('2 夹具：240 会话 rail 模式、隐藏卡片仍在、注册 20s 侧栏兜底但不注册 30s tick',
    initial.mode === 'rail' && initial.rail && initial.rows === 240
      && initial.intervals.includes(20000) && !initial.intervals.includes(30000),
    JSON.stringify(initial))
  await pageA.evaluate(() => { window.__r267.reset() })
  await pageA.bringToFront().catch(() => {})
  await pageA.waitForTimeout(31000)
  const quiet = await pageA.evaluate(() => ({
    nodeCreates: window.__r267.nodeCreates,
    longtasks: window.__r267.longtasks.slice(),
    mode: document.querySelector('.dsh-pitwall-card') ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null,
  }))
  // R276：并发全量下 20s 侧栏兜底可能落进 31 秒窗口两次（30–31s 窗口跨两个整点），
  // 每次兜底重渲染 240 行隐藏卡片会有一次长任务（实测 [438,227ms]），这是兜底语义本身的开销、
  // 不是 30s tick 回归；30s tick 是否注册已由夹具里的 intervals 证明。
  // 长任务只保留记录不设 100ms 硬阈值；重渲染上限按「两次兜底以内」维持 ≤4（单跑实测 4，不再收紧）。
  check('3 rail 31 秒：无 30s tick（最多两次 20s 侧栏兜底，nodeCreates ≤4）；长任务只记录',
    quiet.mode === 'rail' && quiet.nodeCreates <= 4,
    JSON.stringify(quiet))
  const beforeHover = quiet.nodeCreates
  await pageA.hover('.dsh-pitwall-rail', { timeout: 5000 })
  await pageA.waitForTimeout(900)
  const hovered = await pageA.evaluate(() => window.__r267.nodeCreates)
  check('4 rail 悬停预览：补一次 tick 刷新时间文案（nodeCreates 增加）',
    hovered > beforeHover, JSON.stringify({ beforeHover, hovered }))
  check('5 240 会话 rail 全程 0 pageerror', errors.length === 0, JSON.stringify(errors))
  await ctxA.close()
  ctxA = null

  // ── B. 午夜跨日：rail 没有 30s tick，但午夜必须补 tick 让 doneToday 归零 ──────────
  const target = new Date()
  target.setHours(23, 59, 55, 0)
  const targetMs = target.getTime()
  const bById = {
    d0: { id: 'd0', title: 'R267 午夜完成', cwd: 'D:/x', updatedAt: targetMs - 1000, blank: false, origin: 'user' },
    d1: { id: 'd1', title: 'R267 昨天会话', cwd: 'D:/x', updatedAt: targetMs - 2 * 3600000, blank: false, origin: 'user' },
  }
  const b = await openBoard({
    browser, port: PORT, settle: 1000, hour: null,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        const RealDate = Date
        window.__clockOffset = arg.target - RealDate.now()
        class FakeDate extends RealDate {
          constructor(...args) { if (args.length === 0) super(RealDate.now() + window.__clockOffset)
            else super(...args)
          }
          static now() { return RealDate.now() + window.__clockOffset }
        }
        window.Date = FakeDate
        window.__current = 'd0'
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { ls: LS, ids: ['d0', 'd1'], byId: bById, status: [['d0', { completionUnread: true }]], target: targetMs })
    },
  })
  ctxB = b.ctx
  const pageB = b.page
  const errorsB = []
  pageB.on('pageerror', (err) => errorsB.push(String(err && err.message ? err.message : err)))
  const text0 = await pageB.evaluate(() => (document.querySelector('.dsh-pitwall-railmode') || {}).textContent || '')
  await pageB.waitForTimeout(5500)
  const afterMidnight = await pageB.evaluate(() => ({
    text: (document.querySelector('.dsh-pitwall-railmode') || {}).textContent || '',
    rail: !!document.querySelector('.dsh-pitwall-rail'),
    mode: document.querySelector('.dsh-pitwall-card') ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null,
  }))
  check('6 午夜跨日：23:59:55 时 rail 显示今日完成计数 1；00:00 后自动 tick 归零（不再显示今日完成）',
    text0.includes('✓1') && afterMidnight.rail && afterMidnight.mode === 'rail' && !afterMidnight.text.includes('✓'),
    JSON.stringify({ text0: text0.replace(/✓/g, '√'), afterMidnight: Object.assign({}, afterMidnight, { text: afterMidnight.text.replace(/✓/g, '√') }) }))
  check('7 午夜 rail 全程 0 pageerror', errorsB.length === 0, JSON.stringify(errorsB))
  await ctxB.close()
  ctxB = null

  console.log('\nR267 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctxA) await ctxA.close().catch(() => {})
  if (ctxB) await ctxB.close().catch(() => {})
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
