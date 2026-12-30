// R263 — ①(P0-3) 多枚在跑会话时底栏指标可「1/N」切换主体（不切走当前会话）；②(P1-4) 速度趋势小火花（内存采样，0 新请求）
//
// 先生选做 P0-3 与 P1-4。
//   P0-3：原先 runbar 只会显示「当前在跑行，否则第一枚在跑行」；两条并行时另一个会话的速度/子智能体在底栏永远看不到。
//         现在列出所有在跑行（当前在跑排第一），底栏后面多一枚 1/N 微标，点一下切到下一个在跑会话的指标——只切指标、不切走当前会话。
//   P1-4：单个 tok/s 看不出是加速还是掉速；用最近 8 次采样（内存、0 请求）在速度后画 18×8 静态小火花，title 给 最近/峰值/均值。
//   方案B（先生拍板）后：底栏统一退化链（barFitLevel 0→6）第 1 级先藏小火花、第 2 级把轮换胶囊收成 18×18「⟳」、第 3 级才藏指标图标；页码 Σ/1/N 永不藏（foot-aggregate 口径）；
//   极端值场景由 test/foot-display-r255 与 test/foot-aggregate 的 worst 断言守。
//
// 反假对照（手工）：PITWALL_CLIENT=部署前（R262 之前）的 client → 没有 1/N 与火花节点，第 2~7 条会红。
// @browser-group
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R263_PORT || 9504)
const NOW = Date.now()
const M = 60000
const ids = ['R1', 'R2', 'S1', 'I1']
const byId = {}
const titles = { R1: 'R263 在跑甲', R2: 'R263 在跑乙', S1: 'R263 子智能体', I1: 'R263 空闲' }
for (const id of ids) {
  byId[id] = { id, title: titles[id], cwd: 'D:/r263', updatedAt: NOW - (ids.indexOf(id) + 1) * M, blank: false, origin: id === 'S1' ? 'subagent' : 'user', parentId: id === 'S1' ? 'R1' : undefined }
}
const states = {}
for (const id of ids) states[id] = { total: 800, failed: 0, phase: 'idle', waitMs: 0, cwd: 'D:/r263', title: titles[id], model: null, ctx: null, todos: null, events: null, verify: null }
states.R1.total = 134680179
states.R1.phase = 'run'
states.R1.turnOpen = true
states.R1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
states.R1.decode = { tokens: 80000, ms: 298483 }
states.R1.ttft = { ms: 84000, steps: 10 }
states.R2.total = 2400000
states.R2.phase = 'run'
states.R2.turnOpen = true
states.R2.step = { turn: 1, step: 1, startedAt: NOW - 2000, firstTokenAt: 0 }
states.R2.decode = { tokens: 51200, ms: 100000 }
const status = [['R1', { running: true }], ['R2', { running: true }]]
const LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'dark', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions: states, totals: {}, archived: [] })
const browser = await launch()
let ctx
const pageErrors = []
const consoleErrors = []
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1500, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.LS)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__opened = []
        window.__current = 'R1'
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { LS, ids, byId, status })
    },
  })
  ctx = opened.ctx
  const page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await page.waitForTimeout(1100)

  const snap = () => page.evaluate(() => {
    const bar = document.querySelector('[data-r253-runbar]')
    const pager = document.querySelector('[data-run-pager]')
    const spark = document.querySelector('[data-run-spark]')
    const foot = document.querySelector('.dsh-pitwall-foot')
    const fr = foot.getBoundingClientRect()
    const br = bar ? bar.getBoundingClientRect() : null
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const poly = spark ? spark.querySelector('polyline') : null
    return {
      barId: bar ? bar.getAttribute('data-run-id') : null, barText: bar ? bar.textContent.replace(/\s+/g, ' ').trim() : '',
      speed: bar ? bar.querySelector('[data-r253-k="speed"] b') ? bar.querySelector('[data-r253-k="speed"] b').textContent.trim() : '' : '',
      speedText: bar ? bar.querySelector('[data-r253-k="speed"]') ? bar.querySelector('[data-r253-k="speed"]').textContent.trim() : '' : '',
      total: bar ? bar.getAttribute('data-run-total') : null,
      pagerText: pager ? pager.textContent.trim() : null, pagerTitle: pager ? pager.title : null, pagerAria: pager ? pager.getAttribute('aria-label') : null,
      pagerCursor: pager ? getComputedStyle(pager).cursor : null, pagerInside: pager ? (pager.getBoundingClientRect().right <= fr.right + 0.5 && pager.getBoundingClientRect().left >= fr.left - 0.5) : null,
      pagerRect: pager ? { h: +pager.getBoundingClientRect().height.toFixed(1), w: +pager.getBoundingClientRect().width.toFixed(1) } : null,
      spark: spark !== null, sparkPts: poly ? String(poly.getAttribute('points')).trim().split(/\s+/).length : 0,
      sparkTitle: spark ? spark.getAttribute('title') || '' : '', sparkHidden: spark ? spark.querySelector('svg').getAttribute('aria-hidden') : null,
      sparkPoints: poly ? poly.getAttribute('points') : null,
      fit: foot ? foot.getAttribute('data-fit') : null,
      pill: (() => { const p = foot ? foot.querySelector('.dsh-pitwall-rotate') : null; if (p === null) return null
        const pr = p.getBoundingClientRect()
        return { w: +pr.width.toFixed(1), h: +pr.height.toFixed(1), tight: p.getAttribute('data-tight'), text: p.textContent } })(),
      icoTotal: bar ? bar.querySelectorAll('[data-run-ico]').length : 0,
      icoVisible: bar ? [...bar.querySelectorAll('[data-run-ico]')].filter((el) => el.getClientRects().length > 0).length : 0,
      keys: bar ? [...bar.querySelectorAll('[data-r253-k]')].map((e) => e.getAttribute('data-r253-k')).join(',') : '',
      fonts: bar ? [...bar.querySelectorAll('b')].map((b) => getComputedStyle(b).fontSize).join('/') + '|' + [...bar.querySelectorAll('em')].map((b) => getComputedStyle(b).fontSize).join('/') : '',
      footH: +fr.height.toFixed(1), footOverflow: foot.scrollWidth - foot.clientWidth, barOverflow: bar ? bar.scrollWidth - bar.clientWidth : null,
      current: window.__current === undefined ? null : window.__current, opened: (window.__opened || []).slice(), rules,
    }
  })

  // 默认汇总态：先核对汇总，再点 Σ 进单条；下面 1–8 条单条/分页断言按新规则调整。
  let s = await snap()
  check('0 默认汇总态：Σ 总速度 780 tok/s（R1 268 + R2 512）、平均首字 ≈8.4s、总 token 137.1M（含空闲 I1 800）；子在跑=0 不显示，页码 Σ',
    s.barId === '' && s.barText.includes('780tok/s') && s.barText.includes('≈8.4s') && s.barText.includes('137.1M')
      && s.pagerText === 'Σ' && s.footH === 24 && s.footOverflow === 0 && s.barOverflow <= 0,
    JSON.stringify({ barId: s.barId, barText: s.barText, pager: s.pagerText }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(400)
  s = await snap()
  check('1 两条在跑会话时底部出现「1/2」微标：文本 1/2、cursor=pointer、落在底栏内、title/aria 说明可切换（不切走当前会话）',
    s.pagerText === '1/2' && s.pagerCursor === 'pointer' && s.pagerInside === true
      && (s.pagerTitle || '').includes('切换在跑会话') && (s.pagerAria || '').includes('不切走当前会话')
      && s.barId === 'R1' && s.footH === 24 && s.footOverflow === 0 && s.barOverflow === 0,
    JSON.stringify({ pager: s.pagerText, title: s.pagerTitle, cursor: s.pagerCursor, barId: s.barId, footH: s.footH, rect: s.pagerRect }))

  // ── 火花：同一主体更新一次速度 → 第二次采样后出现 ───────────────────────────
  // 改的是 Node 侧夹具对象（/plugin 响应直接读它）；visibilitychange 会让插件立刻重新 load 一次 /state
  states.R1.decode = { tokens: 90000, ms: 298483 }
  await page.evaluate((arg) => {
    window.__set(arg.ids, arg.byId, new Map(arg.status))
    document.dispatchEvent(new Event('visibilitychange'))
  }, { ids, byId, status })
  await page.waitForTimeout(1100)
  s = await snap()
  // 方案B：264 宽常驻 42×18「⟳ 自动」胶囊——统一退化链第 1 级先藏小火花、第 2 级把胶囊收成 18×18「⟳」（不藏图标）。
  // 方案 D（右侧三态纯数字着色，省约 28px）后：这个 264 宽度只走到第 1 级（藏小火花），胶囊保持完整 42×18「⟳ 自动」（tight=null），
  // 第 2 级 18×18「⟳」由 foot-display-r255（264 普通值 fit=2）与 foot-aggregate（最坏值 fit=3）守。
  check('2 速度变化后（264 宽）：方案D 后统一链只走到第 1 级（藏小火花）；胶囊保持完整 42×18「⟳ 自动」（data-tight=null），四枚指标小图标（4 枚可见）与数值全留、10/8 字号、页码 1/2 仍在',
    s.spark === false && s.sparkPts === 0
      && s.barId === 'R1' && s.speedText === '302tok/s'
      && s.keys === 'sub,speed,first,total' && s.fit === '1'
      && s.pill !== null && s.pill.w === 42 && s.pill.h === 18 && s.pill.tight === null && s.pill.text === '⟳自动'
      && s.icoTotal === 4 && s.icoVisible === 4
      && s.fonts === '10px/10px/10px/10px|8px'
      && s.pagerText === '1/2' && s.footH === 24 && s.footOverflow === 0 && s.barOverflow <= 0,
    JSON.stringify({ spark: s.spark, fit: s.fit, pill: s.pill, ico: [s.icoVisible, s.icoTotal], keys: s.keys, fonts: s.fonts, speed: s.speedText, pager: s.pagerText }))

  // ── 点 1/2：切到第二个在跑会话的指标（不切走当前会话）─────────────────────────
  const pager = page.locator('[data-run-pager]')
  await pager.click({ timeout: 6000 })
  await page.waitForTimeout(300)
  s = await snap()
  check('3 点「1/2」：指标切到 R2（speed 512、total 2.4M、pager 2/2），当前会话没被切走、没有打开任何会话',
    s.barId === 'R2' && s.speedText === '512tok/s' && s.total === '2400000' && s.pagerText === '2/2'
      && s.current === 'R1' && s.opened.length === 0,
    JSON.stringify({ barId: s.barId, speed: s.speedText, total: s.total, pager: s.pagerText, current: s.current, opened: s.opened }))
  check('4 R2 只有一次采样 → 火花暂时不出现（换主体=换曲线，不拿别人的历史冒充）',
    s.spark === false, JSON.stringify({ spark: s.spark, barId: s.barId }))

  await pager.click({ timeout: 6000 })
  await page.waitForTimeout(300)
  s = await snap()
  const backSum = s.pagerText === 'Σ' && s.barId === '' && s.barText.includes('814tok/s')
  await pager.click({ timeout: 6000 })
  await page.waitForTimeout(300)
  s = await snap()
  check('5 末页后再点回汇总（Σ，总速度 814 tok/s = R1 302 + R2 512）；再点 Σ 进单条回到 R1（pager 1/2，302 tok/s）',
    backSum && s.barId === 'R1' && s.pagerText === '1/2' && s.speedText === '302tok/s',
    JSON.stringify({ backSum, barId: s.barId, pager: s.pagerText, speed: s.speedText }))

  await pager.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  s = await snap()
  check('6 键盘：聚焦 1/N 后按 Enter 也能切主体（到 R2、2/2）', s.barId === 'R2' && s.pagerText === '2/2', JSON.stringify({ barId: s.barId, pager: s.pagerText }))

  check('7 全程底栏仍 24px 单行、0 横向溢出、runbar 未被压缩；CSS 规则数 <1000（R272 新口径）',
    s.footH === 24 && s.footOverflow === 0 && s.barOverflow === 0 && s.rules > 0 && s.rules < 1000 && s.pagerInside === true,
    JSON.stringify({ footH: s.footH, footOverflow: s.footOverflow, barOverflow: s.barOverflow, rules: s.rules, pagerInside: s.pagerInside }))
  check('8 全程 0 pageerror、0 console.error', pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify({ pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))

  console.log('\nR263 主体切换 + 速度火花合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) { try { await ctx.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
