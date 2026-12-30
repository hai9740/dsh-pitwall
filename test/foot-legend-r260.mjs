// R260（P1-5）— 在跑指标「图例」浮层：点 runbar（或聚焦后 Enter/Space）展开四项全称 + 当前值 + 口径说明
//
// 先生选做 P1-5：四枚 8px 图标（bolt/timer/stack/users）要猜；点一下给全称与口径，
// 不常驻、不占位、不改宽高。Esc / 点外面 / 再点一次 / 「知道了」关闭；Esc 与「知道了」把焦点还给 runbar。
// R301（drag-smooth B4）：runbar 是 role="button" 的 span，现在被 startDrag 排除 —— 按它只会点开/关图例，
// 不再起拖（窄版顶部另有一条 6px 拖动条负责起拖）。子智能体 = 0 时图例也不列该项（与可见项一致）。
//
// 反假对照（手工）：把 runbar 的 onClick 去掉（或让 legendNode 不渲染）→ 第 2 条起必红。
// @browser-group
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R260_PORT || 9502)
const NOW = Date.now()
const M = 60000
const ids = ['W1', 'R1', 'R2', 'S1']
const byId = {}
const titles = { W1: 'R260 等我', R1: 'R260 在跑甲', R2: 'R260 在跑乙', S1: 'R260 子智能体' }
for (const id of ids) {
  byId[id] = { id, title: titles[id], cwd: 'D:/r260', updatedAt: NOW - (ids.indexOf(id) + 1) * M, blank: false, origin: id === 'S1' ? 'subagent' : 'user', parentId: id === 'S1' ? 'R1' : undefined }
}
const states = {}
for (const id of ids) states[id] = { total: 800, failed: 0, phase: 'idle', waitMs: 0, cwd: 'D:/r260', title: titles[id], model: null, ctx: null, todos: null, events: null, verify: null }
states.W1.waitMs = 3 * M
states.R1.total = 134680179
states.R1.phase = 'run'
states.R1.turnOpen = true
states.R1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
states.R1.decode = { tokens: 80000, ms: 298483 }
states.R1.ttft = { ms: 84000, steps: 10 }
states.R2.total = 0
states.R2.phase = 'run'
states.R2.turnOpen = true
states.R2.step = { turn: 1, step: 1, startedAt: NOW - 2000, firstTokenAt: 0 }
const pending = { pendingInteraction: { kind: 'approval', answerable: true, key: 'r260-w1', displayReason: { zh: '等待确认' } } }
const status = [['W1', pending], ['R1', { running: true }], ['R2', { running: true }], ['S1', { running: true }]]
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
let ctx2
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
    const lg = document.querySelector('[data-r259-legend]')
    const foot = document.querySelector('.dsh-pitwall-foot')
    const card = document.querySelector('.dsh-pitwall-card')
    const node = document.querySelector('.dsh-pitwall-node')
    const R = (el) => { const r = el.getBoundingClientRect(); return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) } }
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const rows = lg ? [...lg.querySelectorAll('[data-legend-k]')].map((el) => {
      const spans = [...el.querySelectorAll('span')].map((x) => x.textContent.trim()).filter(Boolean)
      const divs = [...el.querySelectorAll('div > div')].map((x) => x.textContent.trim())
      return { k: el.getAttribute('data-legend-k'), text: el.textContent.replace(/\s+/g, ' ').trim(), desc: divs.length > 1 ? divs[divs.length - 1] : '', spans }
    }) : []
    const lgR = lg ? R(lg) : null
    const hit = lg ? (() => { const el = document.elementFromPoint((lgR.l + lgR.r) / 2, (lgR.t + lgR.b) / 2); return el !== null && lg.contains(el) })() : null
    return {
      barTag: bar ? bar.tagName : null, barRole: bar ? bar.getAttribute('role') : null, barTab: bar ? bar.tabIndex : null,
      barHaspopup: bar ? bar.getAttribute('aria-haspopup') : null, barExpanded: bar ? bar.getAttribute('aria-expanded') : null, barControls: bar ? bar.getAttribute('aria-controls') : null,
      barLabel: bar ? bar.getAttribute('aria-label') || '' : '', barTitle: bar ? bar.getAttribute('title') || '' : '', barOpenAttr: bar ? bar.getAttribute('data-legend-open') : null,
      barId: bar ? bar.getAttribute('data-run-id') : null, barCursor: bar ? getComputedStyle(bar).cursor : null,
      pager: (() => { const p = document.querySelector('[data-run-pager]'); return p ? p.textContent.trim() : null })(),
      legend: lg ? { role: lg.getAttribute('role'), label: lg.getAttribute('aria-label'), id: lg.id, rect: lgR, hit, scrollH: lg.scrollHeight, clientH: lg.clientHeight } : null,
      rows, legendText: lg ? lg.textContent.replace(/\s+/g, ' ').trim() : '',
      card: card ? R(card) : null, foot: foot ? R(foot) : null, node: node ? R(node) : null, rules,
      focus: document.activeElement ? (document.activeElement.getAttribute('data-r253-runbar') === '1' ? 'runbar' : document.activeElement.tagName + ':' + (document.activeElement.textContent || '').trim().slice(0, 12)) : null,
    }
  })

  // 默认汇总态：先核对汇总，再点 Σ 进单条；下面 1–13 条单条图例断言照旧验证（单条态图例内容不变）。
  let s = await snap()
  check('0 默认汇总态：页码 Σ、bar 说明为「在跑指标汇总」并带子 1（共 1）/总速度 268 tok/s/平均首字 ≈8.4s/总 token 134.7M；尚未打开图例',
    s.pager === 'Σ' && s.barId === '' && s.barLabel.includes('在跑指标汇总')
      && s.barLabel.includes('子智能体 1（共 1）') && s.barLabel.includes('总速度 268 tok/s')
      && s.barLabel.includes('平均首字 ≈8.4s') && s.barLabel.includes('总 token 134.7M')
      && s.legend === null,
    JSON.stringify({ pager: s.pager, barId: s.barId, label: s.barLabel.slice(0, 160) }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(400)
  s = await snap()
  const cardH0 = s.card.h
  check('1 初始：runbar 是可聚焦的 role=button（aria-haspopup=dialog、aria-expanded=false、无 aria-controls），title===aria 且带「点击查看指标说明」；无图例节点',
    s.barRole === 'button' && s.barTab === 0 && s.barHaspopup === 'dialog' && s.barExpanded === 'false' && s.barControls === null && s.barOpenAttr === null
      && s.barTitle === s.barLabel && s.barLabel.endsWith('点击查看指标说明') && s.barLabel.includes('当前在跑会话指标') && s.barLabel.includes('速度 268 tok/s')
      && s.legend === null && s.barId === 'R1' && s.barCursor === 'pointer',
    JSON.stringify({ role: s.barRole, tab: s.barTab, haspopup: s.barHaspopup, expanded: s.barExpanded, controls: s.barControls, labelTail: s.barLabel.slice(-40), legend: s.legend }))

  const bar = page.locator('[data-r253-runbar]')
  await bar.click()
  await page.waitForTimeout(250)
  s = await snap()
  check('2 点 runbar：图例出现（role=dialog、aria-label=在跑指标说明、data-r259-legend），runbar aria-expanded=true、aria-controls=图例 id',
    s.legend !== null && s.legend.role === 'dialog' && s.legend.label === '在跑指标说明' && s.legend.id === 'dsh-pitwall-legend'
      && s.barExpanded === 'true' && s.barControls === 'dsh-pitwall-legend' && s.barOpenAttr === '1',
    JSON.stringify({ legend: s.legend, expanded: s.barExpanded, controls: s.barControls }))

  check('3 图例列 4 项（子/速度/首字/总），带全称 + 当前值：子智能体 1（1 在跑）· 速度 268 tok/s · 平均首字 ≈8.4s · 总 token 134.7M',
    s.rows.map((r) => r.k).join(',') === 'sub,speed,first,total'
      && s.rows[0].text.includes('子智能体') && s.rows[0].text.includes('1（1 在跑）')
      && s.rows[1].text.includes('速度') && s.rows[1].text.includes('268 tok/s')
      && s.rows[2].text.includes('平均首字') && s.rows[2].text.includes('≈8.4s')
      && s.rows[3].text.includes('总 token') && s.rows[3].text.includes('134.7M'),
    JSON.stringify(s.rows.map((r) => r.text.slice(0, 60))))

  check('4 每项都有口径说明：速度=解码速度（累计均值、不含首字/缓存读）；首字=历史均值（带 ≈）；总 token=累计（含缓存读）；子=子智能体数（括号是在跑）',
    s.rows[0].desc.includes('子智能体') && s.rows[1].desc.includes('解码速度') && s.rows[1].desc.includes('缓存读') && s.rows[1].desc.includes('不含首字')
      && s.rows[2].desc.includes('历史') && s.rows[2].desc.includes('≈') && s.rows[3].desc.includes('累计') && s.rows[3].desc.includes('缓存读'),
    JSON.stringify(s.rows.map((r) => r.desc)))

  check('5 图例几何：水平在卡片内、底边在底栏上方（可浮到卡片顶上方，因为挂在 .node 上不受卡片 overflow:hidden 裁切）、视口内、命中测试落在图例内、无内部滚动裁切；底栏仍 24px、卡片高度不变（绝对定位不撑高）',
    s.legend.rect.l >= s.card.l - 0.5 && s.legend.rect.r <= s.card.r + 0.5 && s.legend.rect.t >= 0
      && s.legend.rect.b <= s.foot.t + 1 && s.legend.hit === true && s.legend.scrollH <= s.legend.clientH + 1
      && s.foot.h === 24 && Math.abs(s.card.h - cardH0) <= 0.6,
    JSON.stringify({ legend: s.legend.rect, card: s.card, foot: s.foot, hit: s.legend.hit, scrollH: s.legend.scrollH, clientH: s.legend.clientH }))

  // 再点一次 runbar：收起
  await bar.click()
  await page.waitForTimeout(250)
  s = await snap()
  check('6 再点一次 runbar：图例收起（无节点、aria-expanded=false、aria-controls 清掉、data-legend-open 去掉）',
    s.legend === null && s.barExpanded === 'false' && s.barControls === null && s.barOpenAttr === null, JSON.stringify({ legend: s.legend, expanded: s.barExpanded, controls: s.barControls }))

  // 键盘：Enter 打开，Esc 关闭并回焦
  await bar.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  s = await snap()
  const openedByEnter = s.legend !== null && s.barExpanded === 'true'
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  s = await snap()
  check('7 键盘：聚焦 runbar 按 Enter 打开图例；按 Esc 关闭并把焦点还给 runbar',
    openedByEnter && s.legend === null && s.barExpanded === 'false' && s.focus === 'runbar',
    JSON.stringify({ openedByEnter, legend: s.legend, focus: s.focus, expanded: s.barExpanded }))

  // 空格也能开/关
  await page.keyboard.press('Space')
  await page.waitForTimeout(250)
  s = await snap()
  const openedBySpace = s.legend !== null
  await page.keyboard.press('Space')
  await page.waitForTimeout(250)
  s = await snap()
  check('8 键盘：Space 同样可以打开/再按关闭图例', openedBySpace && s.legend === null, JSON.stringify({ openedBySpace, after: s.legend }))

  // 点外面关闭：点面板里的某一行（图例之外的区域；夹具里点 .node 之外会触发「点外收起」是另一套既有行为，不能用来测图例）
  await bar.click()
  await page.waitForTimeout(250)
  const opened2 = (await snap()).legend !== null
  // 图例盖住了列表行（有意为之），所以点图例之外但没被盖住的地方：底栏的「等1」计数按钮（点它还会正常跳会话）
  await page.locator('.dsh-pitwall-foot [data-r241-jump="wait"]').click({ timeout: 6000 })
  await page.waitForTimeout(250)
  s = await snap()
  check('9 打开后点外面（面板内图例之外的区域，如某一行）：图例关闭，面板仍在窄版、aria-expanded=false',
    opened2 && s.legend === null && s.barExpanded === 'false' && s.barTag === 'SPAN', JSON.stringify({ opened2, legend: s.legend, expanded: s.barExpanded, barTag: s.barTag }))

  // 「知道了」按钮关闭并把焦点还给 runbar
  await bar.click({ timeout: 6000 })
  await page.waitForTimeout(250)
  await page.locator('[data-r259-legend] button').click({ timeout: 6000 })
  await page.waitForTimeout(250)
  s = await snap()
  check('10 点图例里的「知道了」：关闭，并把焦点还给 runbar',
    s.legend === null && s.barExpanded === 'false' && s.focus === 'runbar', JSON.stringify({ legend: s.legend, focus: s.focus }))

  // 零值：切到没有子智能体的在跑会话 R2 → 图例只剩 3 项（不列子智能体）
  await page.evaluate((arg) => { window.__current = 'R2'; window.__set(arg.ids, arg.byId, new Map(arg.status)); document.dispatchEvent(new Event('visibilitychange')) }, { ids, byId, status })
  await page.waitForTimeout(900)
  const b2 = await snap()
  await bar.click()
  await page.waitForTimeout(250)
  const z = await snap()
  check('11 子智能体=0 的在跑会话（R2）：图例不列子项（3 项：速度/首字/总），不出现「子智能体」，值仍是 — / — / 0',
    b2.barId === 'R2' && z.legend !== null && z.rows.map((r) => r.k).join(',') === 'speed,first,total' && !z.legendText.includes('子智能体')
      && z.rows[0].text.includes('—') && z.rows[1].text.includes('—') && z.rows[2].text.includes('0'),
    JSON.stringify({ barId: b2.barId, rows: z.rows.map((r) => r.text.slice(0, 40)), legendText: z.legendText.slice(0, 80) }))
  // 关掉
  await bar.click()
  await page.waitForTimeout(200)

  // R301（drag-smooth B4）：用一块新挂载的面板测 ——
  // ① 从 runbar 上按住拖：role="button" 已被 startDrag 排除，卡片不动、也不起拖（无 data-dragging）、更不会误开图例；
  // ② 改从窄版顶部拖动条起拖：卡片真的挪到左侧，拖完不误开图例。
  const opened2nd = await openBoard({
    browser, port: PORT, settle: 1400, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.LS)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__opened = []
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { LS, ids, byId, status })
    },
  })
  ctx2 = opened2nd.ctx
  const p2 = opened2nd.page
  p2.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  p2.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await p2.waitForTimeout(1000)
  const d0 = await p2.evaluate(() => { const c = document.querySelector('.dsh-pitwall-card').getBoundingClientRect(); const b = document.querySelector('[data-r253-runbar]').getBoundingClientRect(); const h = document.querySelector('[data-drag-handle]').getBoundingClientRect(); return { l: Math.round(c.left), x: b.left + b.width / 2, y: b.top + b.height / 2, hx: h.left + h.width / 2, hy: h.top + h.height / 2 } })
  await p2.mouse.move(d0.x, d0.y)
  await p2.mouse.down()
  await p2.mouse.move(d0.x - 520, d0.y, { steps: 10 })
  await p2.mouse.up()
  await p2.waitForTimeout(400)
  const d1 = await p2.evaluate(() => { const c = document.querySelector('.dsh-pitwall-card').getBoundingClientRect(); return { l: Math.round(c.left), legend: document.querySelector('[data-r259-legend]') !== null, dragging: document.querySelector('.dsh-pitwall-node[data-dragging]') !== null } })
  check('12 从 runbar（role=button）上按住拖动：不再起拖（无 data-dragging、卡片左缘不动），也不误开图例',
    d1.legend === false && d1.dragging === false && Math.abs(d1.l - d0.l) < 2,
    JSON.stringify({ beforeLeft: d0.l, afterLeft: d1.l, legend: d1.legend, dragging: d1.dragging }))
  await p2.mouse.move(d0.hx, d0.hy)
  await p2.mouse.down()
  await p2.mouse.move(d0.hx - 520, d0.hy, { steps: 10 })
  await p2.mouse.up()
  await p2.waitForTimeout(500)
  const d2 = await p2.evaluate(() => { const c = document.querySelector('.dsh-pitwall-card').getBoundingClientRect(); return { l: Math.round(c.left), legend: document.querySelector('[data-r259-legend]') !== null } })
  check('12b 从窄版顶部拖动条按住拖动（新挂载面板）：卡片真的挪到左侧（左缘变了），拖完不误开图例',
    d2.legend === false && Math.abs(d2.l - d0.l) >= 100,
    JSON.stringify({ beforeLeft: d0.l, afterLeft: d2.l, legend: d2.legend }))
  const after = await snap()

  check('13 CSS 规则数 998（<1000；R301 拖动期暂停动画 +1，图例全部内联样式没加规则）、全程 0 pageerror / 0 console.error',
    after.rules === 998 && pageErrors.length === 0 && consoleErrors.length === 0,
    JSON.stringify({ rules: after.rules, pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))

  console.log('\nR260 指标图例合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) { try { await ctx.close() } catch (_) {} }
  if (ctx2) { try { await ctx2.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
