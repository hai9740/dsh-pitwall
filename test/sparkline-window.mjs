// sparkline 的**行为**断言：按 ctx.window 分档，柱高必须真的不同。
//
// 为什么要单独一组（第 93 轮，产品对标十审）：
//   第 89 轮我把标度从「固定 4000/格」改成「按 ctx.window 归一 + 分档」时，
//   在 smoke.mjs 里加了 8 条**静态**断言（检查源码里有 pct < 0.01 / FULL 不再存在 这些字符串）。
//   对标十审做了一次我没有做过的实验：
//     把 client.js 里的 `v / fullWin` 改回 `v / 4000`（一行），其余不动 →
//     **那 8 条静态断言 8/8 全绿**，而三行不同窗口画出来的柱子一样高（都是 12px）。
//   他的原话：「这 8 条对这两条例题的鉴别力是 0。它们只保证『以后没人删掉这几行』，
//              不保证『这几行算得对』。」
//   这组就是补那个洞：真 Chromium + 真 client.js + 假时钟，**量柱子的像素高度**。
//
// 两条硬断言（他给的）：
//   ① 同一块板上，每 10 秒 +112k 与 +423k，柱高必须不同（1M 窗口下是 9px vs 12px）
//   ② ctx 缺失的行走兜底 1M，柱高与 1M 窗口一致（证明兜底没写错）
//
// 为什么必须用假时钟：真机上要造「持续每 10 秒烧 112k」等于拿烧 token 换截图。
import http from 'node:http'
import { fileURLToPath } from 'node:url'

const PW_PATH = process.env.PITWALL_PLAYWRIGHT ||
  'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js'
const PW = (await import(PW_PATH)).default
const pw = PW.default || PW
const chromium = pw.chromium
const CHROME = process.env.PITWALL_CHROME ||
  'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url))
const CLIENT = fileURLToPath(new URL('../client.js', import.meta.url))

if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

const HTML = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#0b0f0d;overflow:hidden}#overlay{position:fixed;inset:0}</style></head><body><div id="overlay"></div></body></html>'
const T0 = Date.UTC(2026, 11, 1, 2, 0, 0) // 2026-12-01 10:00:00 +08:00

function sess(total, ctx) {
  return {
    total, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
    verify: null, events: null, git: null, cwd: 'D:/x/probe', plan: false, goal: null,
    todos: null, model: null, ctx,
  }
}
const ctx1m = () => ({ window: 1000000, pressure: 200000, surface: 5000 })

// 三行：A 与 C 都是 1M 窗口，B 也是 1M —— 差别只在**每 10 秒增量**。
// A 每格 +112k（11.2% → 9px）、B 每格 +423k（42.3% → 12px）、C 的 ctx 缺失（兜底 1M，同 A → 9px）。
const payload = {
  build: '2026-12-01.18',
  sessions: { a: sess(20000, ctx1m()), b: sess(20000, ctx1m()), c: sess(20000, null) },
}

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const server = http.createServer((req, res) => {
  if (req.url && req.url.indexOf('plugin') >= 0) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(Object.assign({ at: Date.now(), source: 'seed' }, payload)))
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(HTML)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const PORT = server.address().port

const errs = []
const browser = await chromium.launch({ executablePath: CHROME, headless: true })
const ctx = await browser.newContext({ viewport: { width: 980, height: 760 } })
const page = await ctx.newPage()
page.on('pageerror', (e) => errs.push(e.name + ': ' + e.message))

try {
  await page.addInitScript(() => { Date.prototype.getHours = function () { return 14 } })
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addScriptTag({ path: FIX + 'react.development.js' })
  await page.addScriptTag({ path: FIX + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIX + 'boot-flip.js' })

  // 假时钟：sparkline 的「10 秒一格」全靠 Date.now，真等会跑不完
  await page.evaluate((t0) => {
    window.__fakeNow = t0
    Date.now = function () { return window.__fakeNow }
    window.__adv = function (ms) { window.__fakeNow += ms }
    localStorage.clear()
    localStorage.setItem('dsh-pitwall:expanded', '1')
    localStorage.setItem('dsh-pitwall:hinted', '1')
    localStorage.setItem('dsh-pitwall:width', 'full')
    localStorage.setItem('dsh-pitwall:skin', 'biotech')
    localStorage.setItem('dsh-pitwall:filter', 'all')
    localStorage.setItem('dsh-pitwall:showall', '1')
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
  }, T0)

  await page.evaluate(() => {
    const now = Date.now()
    const rows = {}
    const st = new Map()
    const ids = ['a', 'b', 'c']
    for (const id of ids) {
      rows[id] = { id, title: '会话 ' + id.toUpperCase(), cwd: 'D:/x/probe', updatedAt: now, blank: false, origin: 'user' }
      st.set(id, { running: true })
    }
    window.__set(ids, rows, st)
  })

  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => window.__mount())
  await page.waitForTimeout(2500)

  // 三次采样：A 每格 +112k、B 每格 +423k、C 每格 +112k（ctx 缺失 → 兜底 1M）
  for (let i = 1; i <= 3; i += 1) {
    await page.evaluate(() => window.__adv(10000))
    payload.sessions.a.total += 112000
    payload.sessions.b.total += 423000
    payload.sessions.c.total += 112000
    await page.waitForTimeout(9000)
  }

  const readRow = (ttl) => page.evaluate((title) => {
    const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
    const row = rows.find((r) => {
      const t = r.querySelector('.dsh-pitwall-ttl')
      return t !== null && t.textContent.indexOf(title) >= 0
    })
    if (!row) return { found: false, rowCount: rows.length }
    const svg = row.querySelector('.dsh-pitwall-spk')
    if (!svg) return { found: true, svg: false }
    const rects = [...svg.querySelectorAll('rect')]
    const heights = rects.map((r) => Number(r.getAttribute('height')))
    const titleEl = svg.querySelector('title')
    return {
      found: true, svg: true, n: rects.length,
      nonEmpty: heights.filter((h) => h > 0.81).length,
      max: Math.max.apply(null, heights),
      title: titleEl !== null ? titleEl.textContent : null,
    }
  }, ttl)

  const A = await readRow('会话 A')
  const B = await readRow('会话 B')
  const C = await readRow('会话 C')

  check('三行都渲染出了 sparkline', A.svg === true && B.svg === true && C.svg === true,
    'A=' + A.svg + ' B=' + B.svg + ' C=' + C.svg)
  check('20 格（时间窗）', A.n === 20 && B.n === 20 && C.n === 20, 'A=' + A.n + ' B=' + B.n + ' C=' + C.n)

  // ① 硬断言：同一窗口下，增量差 3.8 倍，柱高必须不同
  //   A: 112k/1M = 11.2% → 9px
  //   B: 423k/1M = 42.3% → 12px
  check('**同一窗口下 +112k 与 +423k 柱高必须不同**（这是本组存在的理由）',
    A.max !== B.max, 'A.max=' + A.max + ' B.max=' + B.max)
  check('+112k 落在第 3 档（9px）', A.max === 9, 'A.max=' + A.max)
  check('+423k 落在第 5 档（12px）', B.max === 12, 'B.max=' + B.max)

  // ② ctx 缺失走兜底 1M —— 和 A 同档
  check('ctx 缺失的行兜底 1M，与 A 同档（9px）', C.max === A.max, 'C.max=' + C.max + ' A.max=' + A.max)

  // ③ title 写的是窗口百分比
  check('A 的 title 含「窗口 1M」与百分比',
    typeof A.title === 'string' && A.title.indexOf('窗口') >= 0 && A.title.indexOf('%') >= 0, String(A.title))
  check('B 的百分比大于 A（42% vs 11%）', (function () {
    const pa = Number((String(A.title).match(/的\s*(\d+)%/) || [])[1] || -1)
    const pb = Number((String(B.title).match(/的\s*(\d+)%/) || [])[1] || -1)
    return pa >= 0 && pb > pa
  })(), 'A=' + A.title + ' B=' + B.title)

  check('页面没有未捕获的 JS 错误', errs.length === 0, errs.join(' | '))
} finally {
  try { await ctx.close() } catch (_) {}
  try { await browser.close() } catch (_) {}
  try { server.close() } catch (_) {}
}

console.log('')
if (failed === 0) console.log('sparkline 按 ctx.window 分档：柱高真的不同 ✅')
else console.log('有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
