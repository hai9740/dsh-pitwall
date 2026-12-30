// 窄版底栏「在跑指标默认全量汇总」— 口径与行为
//
// 覆盖：
//   1 默认汇总：Σ 显示行在跑子智能体、Σ 自身在跑速度、平均首字（任一样本来自历史均值带 ≈）、Σ 所有显示会话 total；
//   2 Σ 循环：汇总 → 1/N → … → 最后一页再点回汇总；只有 1 条在跑时单条态也显示 1/1；
//   3 统计范围只看窄版实际显示的行（A+B；>1 小时的空闲行不计入）；
//   4 只有子会话在跑的行在汇总态进汇总（子数进合计），速度/首字记 0 显示 —，不出「等待首字…」；单条态保留精简形态；
//   5 所有自身在跑行都没数据时才在平均首字位沿用「等待首字…」；无在跑不渲染汇总条；
//   6 汇总态图例四行汇总口径（value 与可见数字同源）；单条态图例内容不变；
//   7 264 宽最坏值（12 / 1234 tok/s / ≈10.0s / 999.9M + 右侧纯数字 12|3|2）在方案B统一退化链下：
//      底栏含 42×18 自动轮换胶囊 → 第 2 级胶囊先收成 18×18「⟳」→ 第 3 级藏指标小图标（四枚数值 子 12 / 1234 tok/s / ≈10.0s / 999.9M 全留），不溢出；
//      窗口压窄继续第 4 级藏「平均首字」（方案 D 省下约 22px，本夹具压到卡宽 200 只到第 4 级，第 5 级藏「总 token」/ 第 6 级 9/7 字号不再触发）；子数/总速度/Σ/范围「全」/右侧计数始终保；
//      方案 D（先生拍板纯数字着色）后右侧三态只显示数字（12|3|2，数字按语义色着色、单字隐藏），右侧约 50px→27.5px，264 最坏值仍停在第 3 级。
//   8 底栏 24px、不换行、0 横向溢出；CSS 规则数 998（R301 拖动期暂停动画 +1）。
// @browser-group
import path from 'node:path'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.FOOT_AGG_PORT || 23351)
const SHOT_DIR = process.env.FOOT_AGG_SHOTS || process.env.TEMP || process.env.TMP || '.'
const NOW = Date.now()
const M = 60000
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const user = (id, title, ageMin) => ({ id, title, cwd: 'D:/foot-agg', updatedAt: NOW - ageMin * M, blank: false, origin: 'user' })
const sub = (id, title, parent, ageMin) => ({ id, title, cwd: 'D:/foot-agg', updatedAt: NOW - ageMin * M, blank: false, origin: 'subagent', parentId: parent })
const state = (id, extra) => Object.assign({ total: 0, failed: 0, phase: 'idle', waitMs: 5 * M, cwd: 'D:/foot-agg', title: id, model: null, ctx: null, todos: null, events: null, verify: null }, extra || {})

/* ── 夹具 A：汇总数值 / 可见行范围 / Σ 循环 / 图例 ───────────────────────── */
const A_IDS = ['A1', 'B1', 'D1', 'D2', 'OLD', 'C1', 'C2', 'C3', 'C4']
const A_BY = {
  A1: user('A1', 'FA 自身在跑甲', 2), B1: user('B1', 'FA 自身在跑乙', 4),
  D1: user('D1', 'FA 空闲近', 5), D2: user('D2', 'FA 空闲近二', 10), OLD: user('OLD', 'FA 超过一小时的空闲', 120),
  C1: sub('C1', 'FA 子1', 'A1', 1), C2: sub('C2', 'FA 子2', 'A1', 1), C3: sub('C3', 'FA 子3', 'A1', 1), C4: sub('C4', 'FA 子4', 'A1', 1),
}
const A_STATES = {
  A1: state('A1', { total: 1000000, phase: 'run', waitMs: 10000, decode: { tokens: 80000, ms: 298483 }, ttft: { ms: 8000, steps: 4 }, step: { turn: 1, step: 1, startedAt: NOW - 5000, firstTokenAt: 0 } }),
  B1: state('B1', { total: 200000, phase: 'run', waitMs: 10000, decode: { tokens: 25000, ms: 100000 }, step: { turn: 1, step: 1, startedAt: NOW - 6000, firstTokenAt: NOW - 3000 } }),
  D1: state('D1', { total: 800, phase: 'idle', waitMs: 5 * M }),
  D2: state('D2', { total: 900, phase: 'idle', waitMs: 10 * M }),
  OLD: state('OLD', { total: 50000000, phase: 'idle', waitMs: 120 * M }),
  C1: state('C1', {}), C2: state('C2', {}), C3: state('C3', {}), C4: state('C4', {}),
}
const A_STATUS = [['A1', { running: true }], ['B1', { running: true }], ['C1', { running: true }], ['C2', { running: true }], ['C3', { running: true }]]
const A_FX = { states: A_STATES, ids: A_IDS, byId: A_BY, status: A_STATUS, current: 'A1' }

/* ── 夹具 B：只有子会话在跑 ─────────────────────────────────────────────── */
const B_IDS = ['P1', 'P2', 'K1']
const B_BY = { P1: user('P1', 'FA 自身空闲子会话在跑', 2), P2: user('P2', 'FA 空闲二', 3), K1: sub('K1', 'FA 子在跑', 'P1', 1) }
const B_STATES = {
  P1: state('P1', { total: 5000, phase: 'idle', waitMs: 2 * M, decode: { tokens: 30000, ms: 100000 }, ttft: { ms: 6000, steps: 2 }, step: { turn: 1, step: 1, startedAt: NOW - 3000, firstTokenAt: NOW - 1000 } }),
  P2: state('P2', { total: 700, phase: 'idle', waitMs: 3 * M }),
  K1: state('K1', {}),
}
const B_STATUS = [['K1', { running: true }]]
const B_FX = { states: B_STATES, ids: B_IDS, byId: B_BY, status: B_STATUS, current: 'P2' }

/* ── 夹具 C：无在跑 ─────────────────────────────────────────────────────── */
const C_IDS = ['C1', 'C2']
const C_BY = { C1: user('C1', 'FA 无在跑一', 2), C2: user('C2', 'FA 无在跑二', 3) }
const C_STATES = { C1: state('C1', { total: 500, phase: 'idle', waitMs: 2 * M }), C2: state('C2', { total: 600, phase: 'idle', waitMs: 3 * M }) }
const C_FX = { states: C_STATES, ids: C_IDS, byId: C_BY, status: [], current: 'C1' }

/* ── 夹具 D：264 最坏值 12 / 1234 tok/s / ≈10.0s / 999.9M + 12跑3等2败 ── */
const D_IDS = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10', 'W11', 'W12', 'Q1', 'Q2', 'Q3', 'E1', 'E2']
const D_BY = {}
const D_STATES = {}
const D_STATUS = []
const D_SUB = []
for (const id of D_IDS) {
  const isRun = /^W/.test(id)
  const isWait = /^Q/.test(id)
  const isFail = /^E/.test(id)
  D_BY[id] = { id, title: 'FA 极端 ' + id, cwd: 'D:/foot-agg', updatedAt: NOW - (D_IDS.indexOf(id) + 1) * 1000, blank: false, origin: 'user' }
  D_STATES[id] = state(id, { phase: isRun ? 'run' : 'idle', waitMs: isRun ? 10000 : (isWait ? 3 * M : 0), total: 0 })
  if (isRun) D_STATUS.push([id, { running: true }])
  if (isWait) D_STATUS.push([id, { pendingInteraction: { kind: 'approval', answerable: true, key: 'fa-' + id, displayReason: { zh: '等待确认' } } }])
  if (isFail) D_STATUS.push([id, { completionFailed: true }])
}
D_STATES.W1.total = 999900000
D_STATES.W1.decode = { tokens: 123400, ms: 100000 }
D_STATES.W1.ttft = { ms: 9990, steps: 1 }
D_STATES.W1.step = { turn: 1, step: 1, startedAt: NOW - 5000, firstTokenAt: 0 }
for (let i = 1; i <= 12; i += 1) {
  const id = 'Z' + i
  D_IDS.push(id)
  D_BY[id] = { id, title: 'FA 极端子 ' + id, cwd: 'D:/foot-agg', updatedAt: NOW - i * 1000, blank: false, origin: 'subagent', parentId: 'W1' }
  D_STATES[id] = state(id, {})
  D_STATUS.push([id, { running: true }])
  D_SUB.push(id)
}
const D_FX = { states: D_STATES, ids: D_IDS, byId: D_BY, status: D_STATUS, current: 'W1' }

/* ── 夹具 E：自身在跑但完全没数据（首字位沿用等待占位），可见空闲行有 total ── */
const E_IDS = ['N1', 'N2']
const E_BY = { N1: user('N1', 'FA 刚起步在跑', 1), N2: user('N2', 'FA 可见空闲', 5) }
const E_STATES = {
  N1: state('N1', { total: 0, phase: 'run', waitMs: 10000, step: { turn: 1, step: 1, startedAt: NOW - 2000, firstTokenAt: 0 } }),
  N2: state('N2', { total: 800, phase: 'idle', waitMs: 5 * M }),
}
const E_FX = { states: E_STATES, ids: E_IDS, byId: E_BY, status: [['N1', { running: true }]], current: 'N1' }

const LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }
const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
const opened = []

const openFixture = async (fx, opts) => {
  const o = opts || {}
  const res = await openBoard({
    browser, port: PORT, settle: o.settle || 1500, hour: 14,
    context: { viewport: o.viewport || { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.route('**/plugin**', async (route) => {
        if (/archive/i.test(route.request().url())) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: fx.states, totals: {}, archived: [] }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.LS)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__opened = []
        window.__current = arg.current
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { LS, ids: fx.ids, byId: fx.byId, status: fx.status, current: fx.current })
    },
  })
  res.page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  res.page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text()).slice(0, 200)) })
  opened.push(res.ctx)
  return res.page
}

const snap = (page) => page.evaluate(() => {
  const r2 = (x) => +x.toFixed(2)
  const card = document.querySelector('.dsh-pitwall-card')
  const foot = document.querySelector('.dsh-pitwall-foot')
  const bar = document.querySelector('[data-r253-runbar]')
  const pager = document.querySelector('[data-run-pager]')
  const legend = document.querySelector('[data-r259-legend]')
  const status = foot ? foot.querySelector('[data-r241-status="1"]') : null
  const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
  let rules = -1
  try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
  const fr = foot ? foot.getBoundingClientRect() : null
  const fcs = foot ? getComputedStyle(foot) : null
  const contentRight = fr ? r2(fr.right - parseFloat(fcs.paddingRight)) : null
  const metrics = {}
  if (bar) { for (const el of bar.querySelectorAll('[data-r253-k]')) { const k = el.getAttribute('data-r253-k')
      const b = el.querySelector('b')
      const em = el.querySelector('em')
      metrics[k] = { text: el.textContent.replace(/\s+/g, ''), title: el.getAttribute('title') || '', vs: b ? getComputedStyle(b).fontSize : '', us: em ? getComputedStyle(em).fontSize : '' }
    } }
  const legendRows = legend ? [...legend.querySelectorAll('[data-legend-k]')].map((el) => {
      const divs = [...el.querySelectorAll('div > div')].map((x) => x.textContent.trim())
      return { k: el.getAttribute('data-legend-k'), text: el.textContent.replace(/\s+/g, ' ').trim(), desc: divs.length > 1 ? divs[divs.length - 1] : '' }
    }) : []
  const statusParts = status ? [...status.querySelectorAll('[data-r241-k]')].map((el) => { const sr = el.getBoundingClientRect()
      const numEl = el.querySelector('b')
      const shortEl = el.querySelector('[data-r241-short]')
      return { k: el.getAttribute('data-r241-k'), text: el.textContent.trim(), num: numEl ? numEl.textContent.trim() : '', numColor: numEl ? getComputedStyle(numEl).color : '',
        shortDisplay: shortEl ? getComputedStyle(shortEl).display : '', right: r2(sr.right), inside: sr.right <= contentRight + 0.5 }
    }) : []
  // 方案 D：可见文字＝各按钮 <b> 数字（单字 display:none 仍留在 DOM，textContent 会带上单字，所以可见串单独取）。
  const statusVisible = status ? [...status.querySelectorAll('[data-r241-k] b')].map((el) => el.textContent.trim()).join('|') : null
  return {
    mode: card ? card.getAttribute('data-mode') : null,
    cardW: card ? r2(card.getBoundingClientRect().width) : 0,
    footH: fr ? r2(fr.height) : 0,
    footOverflow: foot ? foot.scrollWidth - foot.clientWidth : null,
    contentRight,
    bar: bar ? {
      id: bar.getAttribute('data-run-id'), mode: bar.getAttribute('data-run-mode'), view: bar.getAttribute('data-run-view'),
      sub: bar.getAttribute('data-run-sub'), speed: bar.getAttribute('data-run-speed'), ttft: bar.getAttribute('data-run-ttft'),
      total: bar.getAttribute('data-run-total'), wait: bar.getAttribute('data-run-wait'), firstAvg: bar.getAttribute('data-run-first-avg'),
      aria: bar.getAttribute('aria-label') || '', title: bar.getAttribute('title') || '', text: bar.textContent.replace(/\s+/g, ' ').trim(),
      h: r2(bar.getBoundingClientRect().height), overflow: bar.scrollWidth - bar.clientWidth,
      spark: bar.querySelector('[data-run-spark]') !== null, icons: bar.querySelectorAll('svg').length,
      icoVisible: [...bar.querySelectorAll('[data-run-ico]')].filter((el) => el.getClientRects().length > 0).length,
      metrics,
      keys: Object.keys(metrics).join(','),
    } : null,
    pager: pager ? { text: pager.textContent.trim(), view: pager.getAttribute('data-run-view'), title: pager.title || '', aria: pager.getAttribute('aria-label') || '', inside: (() => { const pr = pager.getBoundingClientRect(); return !!fr && pr.left >= fr.left - 0.5 && pr.right <= fr.right + 0.5 })() } : null,
    legendRows, legendText: legend ? legend.textContent.replace(/\s+/g, ' ').trim() : '',
    statusText: status ? status.textContent.replace(/\s+/g, '') : null, statusVisible, statusParts,
    statusRight: status ? r2(status.getBoundingClientRect().right) : null,
    scope: (() => { const b = document.querySelector('.dsh-pitwall-card [data-scope-toggle="1"]'); if (!b) return null
      const br = b.getBoundingClientRect()
      return { w: r2(br.width), visible: br.width > 0 && b.getClientRects().length > 0, inside: !!fr && br.left >= fr.left - 0.5 && br.right <= fr.right + 0.5 } })(),
    fit: foot ? foot.getAttribute('data-fit') : null,
    pill: (() => { const p = foot ? foot.querySelector('.dsh-pitwall-rotate') : null; if (p === null) return null
      const pr = p.getBoundingClientRect()
      return { w: r2(pr.width), h: r2(pr.height), tight: p.getAttribute('data-tight'), text: p.textContent } })(),
    rows: [...document.querySelectorAll('.dsh-pitwall-row')].map((r) => r.getAttribute('data-rowid')),
    rules,
  }
})

const saveShot = async (page, name) => { try { await page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, name) }) } catch (_) {} }

let page
try {
  /* ═══ A：汇总默认态、图例、Σ 循环、可见行范围 ═══ */
  page = await openFixture(A_FX)
  let s = await snap(page)
  check('1 默认汇总态：Σ 在跑子智能体 3、Σ 速度 518 tok/s、平均首字 ≈2.5s（含历史均值样本）、总 token 1.2M（含空闲行）',
    s.bar !== null && s.bar.view === 'sum' && s.bar.mode === 'sum' && s.bar.id === ''
      && s.bar.sub === '3' && s.bar.speed === '518' && s.bar.ttft === '2500' && s.bar.total === '1201700'
      && s.bar.wait === null && s.bar.firstAvg === '1'
      && s.bar.metrics.sub.text === '3' && s.bar.metrics.speed.text === '518tok/s'
      && s.bar.metrics.first.text === '≈2.5s' && s.bar.metrics.total.text === '1.2M'
      && s.bar.aria.includes('在跑指标汇总') && s.bar.aria.includes('子智能体 3（共 4）')
      && s.bar.aria.includes('总速度 518 tok/s') && s.bar.aria.includes('平均首字 ≈2.5s') && s.bar.aria.includes('总 token 1.2M')
      && s.bar.text === '3518tok/s≈2.5s1.2M',
    JSON.stringify({ bar: s.bar && { view: s.bar.view, sub: s.bar.sub, speed: s.bar.speed, ttft: s.bar.ttft, total: s.bar.total, text: s.bar.text, metrics: s.bar.metrics } }))
  check('2 页码位默认是 Σ（单一按钮，标题/aria 说明汇总与点击进单条；不切走当前会话）',
    s.pager !== null && s.pager.text === 'Σ' && s.pager.view === 'sum' && s.pager.inside
      && s.pager.title.includes('汇总所有显示行') && s.pager.title.includes('不切走当前会话')
      && s.pager.title.includes('点击查看单条在跑会话指标') && s.pager.title === s.pager.aria,
    JSON.stringify(s.pager))
  check('3 布局：卡片 264、底栏 24px 单行、0 横向溢出、汇总条与右缘都在内容区里',
    s.cardW === 264 && s.footH === 24 && s.footOverflow === 0 && s.bar.h <= 24 && s.bar.overflow <= 0
      && s.statusParts.every((p) => p.inside) && s.statusRight <= s.contentRight + 0.5,
    JSON.stringify({ cardW: s.cardW, footH: s.footH, footOverflow: s.footOverflow, barH: s.bar && s.bar.h, barOverflow: s.bar && s.bar.overflow }))
  await saveShot(page, 'foot-aggregate-01-sum.png')

  // 图例：汇总四行口径，value 与可见数字同源
  await page.locator('[data-r253-runbar]').click({ timeout: 6000 })
  await page.waitForTimeout(300)
  s = await snap(page)
  check('4 汇总态图例四行（子智能体 / 总速度 / 平均首字 / 总 token），value 与可见数字同源，口径文字都是汇总口径',
    s.legendRows.map((r) => r.k).join(',') === 'sub,speed,first,total'
      && s.legendRows[0].text.includes('子智能体') && s.legendRows[0].text.includes('3')
      && s.legendRows[1].text.includes('总速度') && s.legendRows[1].text.includes('518 tok/s')
      && s.legendRows[2].text.includes('平均首字') && s.legendRows[2].text.includes('≈2.5s')
      && s.legendRows[3].text.includes('总 token') && s.legendRows[3].text.includes('1.2M')
      && s.legendRows[0].desc.includes('所有显示行') && s.legendRows[1].desc.includes('所有自身在跑') && s.legendRows[1].desc.includes('只有子会话在跑')
      && s.legendRows[2].desc.includes('平均值') && s.legendRows[2].desc.includes('≈') && s.legendRows[3].desc.includes('所有显示会话') && s.legendRows[3].desc.includes('缓存读'),
    JSON.stringify(s.legendRows.map((r) => ({ k: r.k, text: r.text.slice(0, 50), desc: r.desc.slice(0, 50) }))))
  await page.locator('[data-r253-runbar]').click({ timeout: 6000 })
  await page.waitForTimeout(200)

  // Σ → 单条 1/2（A1）→ 2/2（B1）→ 回汇总
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap(page)
  check('5 点 Σ 进单条第 1 页（1/2，当前优先 A1）：单条态内容照旧（子 4 总数、速度 268、平均首字 ≈2.0s、总 1M）',
    s.pager !== null && s.pager.text === '1/2' && s.pager.view === 'single'
      && s.bar.view === 'single' && s.bar.id === 'A1' && s.bar.mode === 'self'
      && s.bar.metrics.sub.text === '4' && s.bar.metrics.speed.text === '268tok/s'
      && s.bar.metrics.first.text === '≈2.0s' && s.bar.metrics.total.text === '1M'
      && s.bar.aria.includes('当前在跑会话指标') && s.bar.aria.includes('FA 自身在跑甲'),
    JSON.stringify({ pager: s.pager, bar: s.bar && { id: s.bar.id, mode: s.bar.mode, metrics: s.bar.metrics } }))
  await saveShot(page, 'foot-aggregate-02-single.png')

  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap(page)
  check('6 再点 1/2 → 2/2（B1）：子项隐藏，速度 250、首字当前步 3.0s（无 ≈）、总 200k',
    s.pager.text === '2/2' && s.bar.id === 'B1' && s.bar.mode === 'self'
      && s.bar.keys === 'speed,first,total'
      && s.bar.metrics.speed.text === '250tok/s' && s.bar.metrics.first.text === '3.0s' && s.bar.metrics.total.text === '200k',
    JSON.stringify({ pager: s.pager, bar: s.bar && { id: s.bar.id, keys: s.bar.keys, metrics: s.bar.metrics } }))

  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap(page)
  check('7 最后一页再点回汇总：页码回 Σ，汇总数值与默认态一致（518 / ≈2.5s / 1.2M），当前会话没被切走',
    s.pager.text === 'Σ' && s.pager.view === 'sum' && s.bar.view === 'sum' && s.bar.mode === 'sum'
      && s.bar.metrics.sub.text === '3' && s.bar.metrics.speed.text === '518tok/s'
      && s.bar.metrics.first.text === '≈2.5s' && s.bar.metrics.total.text === '1.2M',
    JSON.stringify({ pager: s.pager, bar: s.bar && { view: s.bar.view, metrics: s.bar.metrics } }))

  // 可见行范围：OLD 不在 DOM；汇总 total 只含 A+B 可见行（1201700，不含 OLD 的 50000000）
  check('8 统计范围只看窄版实际显示的行：超过 1 小时的空闲行 OLD 不在列表里、它的 50M token 不计入汇总（1.2M 而非 51.2M）',
    !s.rows.includes('OLD') && s.rows.includes('D1') && s.rows.includes('D2')
      && s.bar.total === '1201700' && s.bar.metrics.total.text === '1.2M',
    JSON.stringify({ rows: s.rows, total: s.bar.total, totalText: s.bar.metrics.total.text }))

  // 纯算术：空闲行的速度/首字不进样本，但 total 与已在跑子数照算；当前步优先、历史均值记 ≈
  const unit = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    return T.summarizeRunRows([
      { id: 'r1', phase: 'run', state: { total: 1000, spdRate: 100, ttft: { ms: 6000, steps: 3 }, step: { startedAt: 10, firstTokenAt: 3010 } }, subCounts: { running: 2, total: 3 } },
      { id: 'r2', phase: 'run', state: { total: 500, spdRate: 50, ttft: { ms: 4000, steps: 2 }, step: { startedAt: 100, firstTokenAt: 0 } }, subCounts: { running: 0, total: 0 } },
      { id: 'r3', phase: 'idle', state: { total: 700, spdRate: 999, ttft: { ms: 1000, steps: 1 }, step: { startedAt: 10, firstTokenAt: 20 } }, subCounts: { running: 1, total: 2 } },
    ])
  })
  check('9 纯算术：自身在跑才进速度/首字样本（空闲行的 999 tok/s 不计），子数与 total 全可见行都算；首字 3000+2000 均值 2500、来自历史均值标 ≈',
    unit.count === 3 && unit.ownCount === 2 && unit.subRunning === 3 && unit.subTotal === 5
      && unit.speedSamples === 2 && unit.speedSum === 150
      && unit.ttftSamples === 2 && unit.ttftSumMs === 5000 && unit.ttftFromAvg === true
      && unit.totalSum === 2200 && unit.ownTotalSum === 1500,
    JSON.stringify(unit))
  await opened.pop().close()

  /* ═══ B：只有子会话在跑 ═══ */
  page = await openFixture(B_FX)
  s = await snap(page)
  check('10 只有子会话在跑的行：汇总态子数 1 进合计，速度/首字显示 —（样本 0）、不出「等待首字…」；total 仍含所有显示行（5.7k）',
    s.bar !== null && s.bar.view === 'sum' && s.bar.sub === '1' && s.bar.speed === '' && s.bar.ttft === ''
      && s.bar.total === '5700' && s.bar.wait === null
      && s.bar.keys === 'sub,speed,first,total'
      && s.bar.metrics.sub.text === '1' && s.bar.metrics.speed.text === '—'
      && s.bar.metrics.first.text === '—' && s.bar.metrics.total.text === '5.7k'
      && !s.bar.text.includes('等待首字') && !s.bar.text.includes('tok/s'),
    JSON.stringify(s.bar && { sub: s.bar.sub, speed: s.bar.speed, ttft: s.bar.ttft, total: s.bar.total, keys: s.bar.keys, text: s.bar.text }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap(page)
  check('11 只有 1 条在跑时单条态也有页码 1/1；子会话在跑的单条态保留精简形态（只列子 1（1 在跑），不报速度/首字/token、不 waiting）',
    s.pager.text === '1/1' && s.pager.view === 'single' && s.bar.view === 'single' && s.bar.mode === 'subs' && s.bar.id === 'P1'
      && s.bar.keys === 'sub' && s.bar.metrics.sub.text === '1（1在跑）'
      && s.bar.speed === '' && s.bar.ttft === '' && s.bar.total === '' && s.bar.wait === null
      && s.bar.aria.includes('该会话自身未在跑，子会话在跑 1'),
    JSON.stringify({ pager: s.pager, bar: s.bar && { id: s.bar.id, mode: s.bar.mode, keys: s.bar.keys, metrics: s.bar.metrics } }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap(page)
  check('12 1/1 再点回汇总 Σ', s.pager.text === 'Σ' && s.bar.view === 'sum' && s.bar.keys === 'sub,speed,first,total', JSON.stringify({ pager: s.pager, bar: s.bar && s.bar.keys }))
  await opened.pop().close()

  /* ═══ C：无在跑 ═══ */
  page = await openFixture(C_FX)
  s = await snap(page)
  check('13 无在跑会话：不渲染汇总条、也没有切换钮；底栏仍 24px、范围钮在',
    s.bar === null && s.pager === null && s.footH === 24 && s.footOverflow === 0
      && s.statusText === '闲',
    JSON.stringify({ bar: s.bar, pager: s.pager, footH: s.footH, status: s.statusText }))
  await opened.pop().close()

  /* ═══ E：自身在跑但完全没数据 → 首字位沿用等待占位 ═══ */
  page = await openFixture(E_FX)
  s = await snap(page)
  check('14 所有自身在跑行都没数据（total=0/无速度/无首字）：平均首字位沿用「等待首字…」，速度显示 —，总 token 仍汇总可见空闲行 800',
    s.bar !== null && s.bar.view === 'sum' && s.bar.wait === '1'
      && s.bar.keys === 'speed,first,total'
      && s.bar.metrics.speed.text === '—' && s.bar.metrics.first.text === '等待首字…' && s.bar.metrics.total.text === '800'
      && s.bar.aria.includes('等待首字…') && s.bar.total === '800',
    JSON.stringify(s.bar && { wait: s.bar.wait, keys: s.bar.keys, metrics: s.bar.metrics, aria: s.bar.aria.slice(0, 120) }))
  await opened.pop().close()

  /* ═══ D：264 最坏值 + 极窄退化链 ═══ */
  page = await openFixture(D_FX)
  s = await snap(page)
  // 方案B（先生拍板）：先缩轮换胶囊再动数据——底栏常驻 42×18「⟳ 自动」胶囊，264 宽最坏值走到第 3 级：
  // 第 2 级胶囊收成 18×18「⟳」、第 3 级藏指标小图标；四枚数值（子在跑数 / 总速度 / 平均首字 / 总 token）全部保留。
  check('15 264 宽最坏值（子12 / 1234 tok/s / ≈10.0s / 999.9M）且右侧纯数字 12|3|2（单字隐藏、三色互异）：方案D 后统一链仍停在第 3 级——胶囊 18×18「⟳」（data-tight=1）、指标小图标隐藏，四枚数值 子在跑数/总速度/平均首字/总 token + Σ + 三态数字全在、不溢出、底栏仍 24px',
    s.cardW === 264 && s.bar !== null && s.bar.keys === 'sub,speed,first,total'
      && s.bar.metrics.sub.text === '12' && s.bar.metrics.speed.text === '1234tok/s'
      && s.bar.metrics.first.text === '≈10.0s' && s.bar.metrics.total.text === '999.9M'
      && s.bar.sub === '12' && s.bar.speed === '1234' && s.bar.ttft === '9990' && s.bar.total === '999900000'
      && s.bar.metrics.sub.vs === '10px' && s.bar.metrics.speed.us === '8px'
      && s.fit === '3' && s.pill !== null && s.pill.w === 18 && s.pill.h === 18 && s.pill.tight === '1' && s.pill.text === '⟳'
      && s.bar.icons === 4 && s.bar.icoVisible === 0 && s.bar.aria.includes('平均首字 ≈10.0s')
      && s.statusVisible === '12|3|2'
      && s.statusParts.length === 3 && s.statusParts.every((p) => p.shortDisplay === 'none' && p.numColor && p.numColor !== 'rgba(0, 0, 0, 0)')
      && new Set(s.statusParts.map((p) => p.numColor)).size === 3
      && s.footH === 24 && s.footOverflow === 0 && s.bar.overflow <= 0
      && s.pager !== null && s.pager.text === 'Σ' && s.pager.inside
      && s.statusParts.length === 3 && s.statusParts.every((p) => p.inside) && s.statusRight <= s.contentRight + 0.5,
    JSON.stringify({ cardW: s.cardW, fit: s.fit, pill: s.pill, bar: s.bar && { keys: s.bar.keys, metrics: s.bar.metrics, text: s.bar.text, overflow: s.bar.overflow, icons: s.bar.icons, icoVisible: s.bar.icoVisible }, statusVisible: s.statusVisible, footH: s.footH, footOverflow: s.footOverflow, pager: s.pager }))
  await saveShot(page, 'foot-aggregate-03-worst.png')

  // 逐步压窄窗口（卡片宽 = vw - 210，上限 264）。方案B统一退化链：264 已是第 3 级(图标隐藏)→第 4 级(藏平均首字)
  // →第 5 级(藏总 token)→第 6 级(9/7 字号)。方案 D（右侧纯数字，省约 22px）后，本夹具汇总态压到卡宽 200 只走到第 4 级，
  // 第 5 级「藏总 token」在本夹具宽度范围内不再触发。
  const widths = [470, 465, 460, 455, 450, 445, 440, 435, 430, 425, 420, 415, 410]
  const rowsNarrow = []
  let shotFirstHidden = false
  let shotTokenHidden = false
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: 760 })
    await page.waitForTimeout(450)
    const n = await snap(page)
    rowsNarrow.push({ w, cardW: n.cardW, fit: n.fit, keys: n.bar ? n.bar.keys : '', pager: n.pager ? n.pager.text : null, footH: n.footH, overflow: n.footOverflow, barOverflow: n.bar ? n.bar.overflow : null, sub: n.bar ? n.bar.metrics.sub && n.bar.metrics.sub.text : null, speed: n.bar ? n.bar.metrics.speed && n.bar.metrics.speed.text : null, vs: n.bar ? n.bar.metrics.speed && n.bar.metrics.speed.vs : null, us: n.bar ? n.bar.metrics.speed && n.bar.metrics.speed.us : null, pillW: n.pill ? n.pill.w : null, pillTight: n.pill ? n.pill.tight : null, icoVisible: n.bar ? n.bar.icoVisible : null, status: n.statusVisible, statusOk: n.statusParts.every((p) => p.inside) && n.statusRight <= n.contentRight + 0.5, scopeOk: !!(n.scope && n.scope.visible && n.scope.inside), pause: n.bar ? n.bar.h : 0 })
    if (!shotFirstHidden && n.bar && n.bar.keys === 'sub,speed,total') { await saveShot(page, 'foot-aggregate-04-narrow-first-hidden.png'); shotFirstHidden = true }
    if (!shotTokenHidden && n.bar && n.bar.keys === 'sub,speed') { await saveShot(page, 'foot-aggregate-05-narrow-token-hidden.png'); shotTokenHidden = true }
  }
  const at240 = rowsNarrow.find((r) => r.cardW === 240)
  const firstHidden = rowsNarrow.find((r) => r.keys === 'sub,speed,total')
  const levelsSeen = Array.from(new Set(rowsNarrow.map((r) => r.fit)))
  check('16 窗口从卡宽 260 压到 200：方案D 后统一链逐级 3(图标隐藏)→4(藏平均首字)（第 5 级藏总 token 在 200 宽仍未触发：右侧纯数字省下的宽度），胶囊全程 18×18「⟳」；子在跑数 + 总速度 + Σ + 范围「全」+ 右侧纯数字计数始终在、10/8 字号、24px/不溢出',
    at240 !== undefined && firstHidden !== undefined
      && JSON.stringify(levelsSeen) === JSON.stringify(['3', '4'])
      && rowsNarrow.every((r) => r.pager === 'Σ' && r.footH === 24 && r.status === '12|3|2' && r.statusOk)
      && rowsNarrow.every((r) => r.scopeOk === true)
      && rowsNarrow.every((r) => r.sub === '12' && r.speed && r.speed.includes('1234tok/s'))
      && rowsNarrow.every((r) => r.overflow === 0 && r.barOverflow <= 0)
      && rowsNarrow.every((r) => r.keys === (r.fit === '3' ? 'sub,speed,first,total' : 'sub,speed,total'))
      && rowsNarrow.every((r) => r.icoVisible === 0 && r.pillW === 18 && r.pillTight === '1')
      && rowsNarrow.every((r) => r.vs === '10px' && r.us === '8px'),
    JSON.stringify(rowsNarrow))
  check('17 CSS 规则数 998（R301 拖动期暂停动画 +1）；全程 0 pageerror / 0 console.error',
    s.rules === 998 && pageErrors.length === 0 && consoleErrors.length === 0,
    JSON.stringify({ rules: s.rules, pageErrors: pageErrors.slice(0, 3), consoleErrors: consoleErrors.slice(0, 3) }))

  console.log('\nfoot-aggregate 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  for (const c of opened) { try { await c.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
