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
// ⚠ 可被 PITWALL_CLIENT 覆盖（第 123 轮）。
// 上一轮我用二分定位「是谁改坏的」，连试三个 rev 全红，结论是「早就坏了」——
// 结果是因为 smoke.mjs 硬读 ../client.js，无视 PITWALL_CLIENT，三次测的是同一份文件。
// 这个文件原来也是硬读的，一并改掉：以后真二分不用再建临时目录。
const CLIENT = process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))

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

// 五行。第 108 轮之前只有前三行，而它们**全是 1M 窗口** ——
// 产品对标十一审实测：「我变异第二行，把 fullWin 直接写死成 1000000
//（等于删掉『按 ctx.window 分档』整条特性），sparkline-window.mjs ✓ 9/9 全绿。」
// 因为「分档」这个自变量从头到尾没被变过。
//
//   A：1M 窗口，每格 +112k → 11.2% → 9px
//   B：1M 窗口，每格 +423k → 42.3% → 12px
//   C：ctx 缺失 → 兜底 1M → 与 A 同档（9px）
//   D：**128k 窗口**，每格同样 +112k → 87.5% → 12px
//       ← 这一行才是真正的自变量：同增量、不同窗口。
//         写死 1M 时 D 会掉到 9px，立刻红。
//   E：**零增长**（total 不动）→ 20 格全是 0.8px 底线
//       ← 负控。唯一能守住「空窗可见」的东西。
const payload = {
  build: '2026-12-01.18',
  sessions: {
    a: sess(20000, ctx1m()),
    b: sess(20000, ctx1m()),
    c: sess(20000, null),
    d: sess(20000, { window: 128000, pressure: 1000, surface: 100 }),
    e: sess(20000, ctx1m()),
  },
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
    const ids = ['a', 'b', 'c', 'd', 'e']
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
    payload.sessions.d.total += 112000   // 与 A 同增量，但窗口小 8 倍
    // e 只在第一个 tick 加 1000（让 sparkline 有一根柱子、整块画得出来），
    // 之后完全不动 —— 负控。注意：**一直零增长的行根本不画 sparkline**
    // （client.js 的 spark.length >= 1 才渲染），所以「全空窗」只能这样造：
    // 先有一个点 → 读 A-D → 把时钟拨快 220 秒让那个点老出 20 格窗口 → 再读 E。
    if (i === 1) payload.sessions.e.total += 1000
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
      // ⚠ 补 min（第 116 轮，产品对标十二审 M4）：
      // 原来只回 max，于是「20 格底线只画了一半」实测全绿 ——
      // E.max===0.8 只证明「最高的那根是 0.8」，不证明「20 格都在」。
      min: Math.min.apply(null, heights),
      title: titleEl !== null ? titleEl.textContent : null,
    }
  }, ttl)

  const A = await readRow('会话 A')
  const B = await readRow('会话 B')
  const C = await readRow('会话 C')
  const D = await readRow('会话 D')
  // e 的那个点要老出 20 格窗口（20 × 10s = 200s，多给 20s 余量），
  // 才能造出「整块画得出来、但 20 格全空」的负控场景。
  await page.evaluate(() => window.__adv(220000))
  await page.waitForTimeout(9000)
  const E = await readRow('会话 E')

  check('五行都渲染出了 sparkline',
    A.svg === true && B.svg === true && C.svg === true && D.svg === true && E.svg === true,
    'A=' + A.svg + ' B=' + B.svg + ' C=' + C.svg + ' D=' + D.svg + ' E=' + E.svg)
  check('20 格（时间窗）',
    A.n === 20 && B.n === 20 && C.n === 20 && D.n === 20 && E.n === 20,
    'A=' + A.n + ' B=' + B.n + ' C=' + C.n + ' D=' + D.n + ' E=' + E.n)

  // ① 硬断言：同一窗口下，增量差 3.8 倍，柱高必须不同
  //   A: 112k/1M = 11.2% → 9px
  //   B: 423k/1M = 42.3% → 12px
  check('**同一窗口下 +112k 与 +423k 柱高必须不同**（这是本组存在的理由）',
    A.max !== B.max, 'A.max=' + A.max + ' B.max=' + B.max)
  check('+112k 落在第 3 档（9px）', A.max === 9, 'A.max=' + A.max)
  check('+423k 落在第 5 档（12px）', B.max === 12, 'B.max=' + B.max)

  // ①b ⚠ 真正的自变量：**同增量、不同窗口**（第 109 轮补，产品对标十一审要求的）。
  // 他那句：「三行 fixture 全是 1M 窗口 ——『分档』这个自变量从头到尾没被变过。
  // 我把 fullWin 直接写死成 1000000，sparkline-window.mjs ✓ 9/9 全绿。」
  //   D：128k 窗口，每格同样 +112k → 87.5% → 12px
  //   写死 1M 时 D 会掉到 9px，这条立刻红。
  check('**同增量 +112k，128k 窗口必须比 1M 窗口高**（写死 1M 就靠这条抓）',
    D.max === 12 && A.max === 9, 'D.max=' + D.max + '（128k）A.max=' + A.max + '（1M）')

  // ①c 负控：零增长的行必须是「20 个空窗」—— 唯一能守住「空窗可见」的东西。
  // ⚠ 产品对标十一审给的是「E.max === 0.8 && E.nonEmpty === 20」，
  // 但 readRow 里 nonEmpty 的定义是 heights.filter((h) => h > 0.81).length ——
  // 它数的是「有数据」的格子，**不含 0.8 的底线**。所以零增长行的正确口径是
  // E.nonEmpty === 0（一格数据都没有）+ E.max === 0.8（底线还在）。
  // 照他写的 20 会是假红 —— 而假红和假绿一样坏。
  check('**零增长的行：一格数据都没有，但 20 格的 0.8px 底线都在**（空窗可见的负控）',
    E.max === 0.8 && E.nonEmpty === 0 && E.n === 20,
    'E.max=' + E.max + '（底线）E.nonEmpty=' + E.nonEmpty + '（有数据的格）E.n=' + E.n)

  // ①c2 ⚠ 标题侧也要钉住非 1M 窗口（第 116 轮，产品对标十二审 M3）。
  // 原来 title 那条只验 A（1M）含「窗口」和「%」、B 的百分比大于 A ——
  // 把 var win 写成常量 1000000，13 条照样全绿。
  check('D（128k 窗口）的 title 里写的是「128k」',
    typeof D.title === 'string' && D.title.indexOf('128k') >= 0, String(D.title))

  // ①c3 ⚠ 20 格底线全都要在（M4）：min 才能证明这一点，max 不行。
  check('**零增长行的 20 格底线「全都在」**（min=0.8，M4 就靠这条抓）',
    E.min === 0.8, 'E.min=' + E.min + ' E.max=' + E.max)

  // ①d 「20 格 / 3 个采样点」的语义固定下来（A 只有 3 格有柱）
  check('A 只有 3 格有柱（20 格 / 3 个采样点）', A.nonEmpty === 3, 'A.nonEmpty=' + A.nonEmpty)

  // ② ctx 缺失走兜底 1M —— 和 A 同档，而且 title 要写出来是 1M
  check('ctx 缺失的行兜底 1M，与 A 同档（9px）', C.max === A.max, 'C.max=' + C.max + ' A.max=' + A.max)
  // ⚠ 这条原来只查 `indexOf('1M') >= 0`（第 140 轮，可观测十二审遗留①）。
  // 只查子串的病跟 A 那条一模一样：把兜底写成 `return 1000000` 时它照样绿，
  // 而它的名字恰好叫「兜底 1M」。
  // 现在要求三件事同时成立：
  //   ① 出现完整串「窗口 1M」（不是零散含个 1M —— 比如「1M」出现在别处也能过）
  //   ② 百分比是 34%（C 与 A 同增量 336k / 1M = 33.6% → 34%）
  //   ③ 与 A 的 title 完全一致（同一档就该是同一个标签）
  check('C（ctx 缺失）的 title 是完整的「窗口 1M」且百分比 34%（原来只查含 1M）',
    (function () {
      if (typeof C.title !== 'string') return false
      if (C.title.indexOf('窗口 1M') < 0) return false
      const m = C.title.match(/的\s*(\d+)%/)
      if (m === null || Number(m[1]) !== 34) return false
      // 同一档 → 标签必须逐字相同，避免「兜底成了别的窗口但刚好也含 1M」
      return C.title === A.title
    })(), String(C.title) + ' | A=' + String(A.title))

  // ③ title 写的是窗口百分比
  // ⚠ 这条原来只查「含『窗口』」和「含 %」—— 产品对标十二审实测：
  //   「A 的 title 含「窗口 1M」只查了「窗口」和「%」，变异后照样通过。」
  // 也就是说把 `var win` 写成常量 1000000，这条仍然绿（而它恰好就叫「含窗口 1M」）。
  // 现在要求真的出现「窗口 1M」这个完整串，并把百分比也钉住。
  check('A 的 title 含「窗口 1M」与百分比（原来只查了「窗口」和 %）',
    typeof A.title === 'string' && A.title.indexOf('窗口 1M') >= 0 && /\d+%/.test(A.title), String(A.title))
  // 百分比的具体值也要对：336k / 1M = 33.6% → 34%（四舍五入）
  // 这条能抓住「分母写错但窗口标签没错」那种变异。
  check('A 的百分比是 34%（336k / 1M）',
    (function () {
      const m = String(A.title).match(/的\s*(\d+)%/)
      return m !== null && Number(m[1]) === 34
    })(), String(A.title))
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
