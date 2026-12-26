// R262（P2-8）— 窄版右键菜单瘦身：高频项留在首页，低频项收进「更多…」
//
// 先生选做 P2-8：窄版右键菜单 30 项一长条。现在窄版默认只显示常用项（导出/刷新/切宽/收起/贴边/居中/复位），
// 四角停靠、紧凑密度、动效档、皮肤、管理（归档/回收站/隐藏/撤销）、演示三项全部收进「更多…」；
// 点「更多…」展开（aria-expanded 同步），再点「收起更多」折叠；关掉菜单后下次再开恢复折叠（不记忆展开态）。
// 满宽模式不受影响：没有「更多…」，所有项照旧直接可见。
//
// 反假对照（手工）：把菜单的「更多…」折叠包回去（全部直接可见）→ 第 2/4 条红。
// @browser-group
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = 9505
const NOW = Date.now()
const M = 60000
const ids = ['A1', 'W1', 'F1', 'I1']
const byId = {}
const titles = { A1: 'R262 在跑', W1: 'R262 等我', F1: 'R262 失败', I1: 'R262 空闲' }
for (const id of ids) byId[id] = { id, title: titles[id], cwd: 'D:/r262', updatedAt: NOW - (ids.indexOf(id) + 2) * M, blank: false, origin: 'user' }
const states = {}
for (const id of ids) states[id] = { total: 800, failed: 0, phase: 'idle', waitMs: 0, cwd: 'D:/r262', title: titles[id], model: null, ctx: null, todos: null, events: null, verify: null }
states.A1.phase = 'run'
states.A1.turnOpen = true
states.A1.step = { turn: 1, step: 1, startedAt: NOW - 3000, firstTokenAt: 0 }
states.A1.decode = { tokens: 80000, ms: 298483 }
const pending = { pendingInteraction: { kind: 'approval', answerable: true, key: 'r262-w1', displayReason: { zh: '等待确认' } } }
const status = [['A1', { running: true }], ['W1', pending], ['F1', { completionFailed: true }]]
const LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'dark', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions: states, totals: {}, archived: [] })
const browser = await launch()
const ctxs = []
const pageErrors = []
const consoleErrors = []
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1400, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.LS)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { LS, ids, byId, status })
    },
  })
  ctxs.push(opened.ctx)
  const page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await page.waitForTimeout(900)

  const snap = () => page.evaluate(() => {
    const menu = document.querySelector('.dsh-pitwall-menu')
    if (menu === null) return { open: false }
    const btns = [...menu.querySelectorAll('[role="menuitem"],[role="menuitemradio"]')]
    const more = menu.querySelector('[data-menu-more]')
    const labels = [...menu.querySelectorAll('.dsh-pitwall-menu-label')].map((x) => x.textContent.trim())
    const byText = (re) => btns.filter((b) => re.test(b.textContent.trim())).length
    return {
      open: true, total: btns.length,
      moreText: more ? more.textContent.trim() : null, moreExpanded: more ? more.getAttribute('aria-expanded') : null,
      corners: btns.filter((b) => b.hasAttribute('data-corner')).length,
      skinGrid: menu.querySelector('.dsh-pitwall-skingrid') !== null,
      skinBtn: menu.querySelector('.dsh-pitwall-skin') !== null,
      density: byText(/紧凑密度|密度/), fx: byText(/动效/), demo: byText(/演示/),
      labels,
      hasMoreSection: labels.includes('四角停靠') || labels.includes('管理') || labels.includes('皮肤'),
      dock: byText(/贴左|贴右|垂直居中|复位位置/), width: btns.filter((b) => b.getAttribute('data-r239-width') === '1').length,
      exportBtns: byText(/导出/),
    }
  })

  // ① 打开窄版底栏右键菜单：默认折叠
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.waitForTimeout(400)
  let s = await snap()
  check('1 窄版菜单默认折叠：有「更多…」按钮（aria-expanded=false），四角/皮肤/管理/演示都不出现；常用项（导出/切宽/贴边/复位）还在',
    s.open === true && s.moreText === '更多…' && s.moreExpanded === 'false' && s.corners === 0 && s.skinGrid === false && s.skinBtn === false
      && s.demo === 0 && s.hasMoreSection === false && s.exportBtns >= 1 && s.dock === 4 && s.width === 1 && s.total > 0,
    JSON.stringify({ total: s.total, more: s.moreText, expanded: s.moreExpanded, corners: s.corners, skinGrid: s.skinGrid, skinBtn: s.skinBtn, demo: s.demo, labels: s.labels, exportBtns: s.exportBtns, dock: s.dock, width: s.width }))

  // ② 展开「更多…」
  await page.locator('.dsh-pitwall-menu [data-menu-more]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  check('2 点「更多…」展开：四角停靠 4 项、皮肤网格、管理分组（管理/四角停靠/皮肤 标签）、演示 3 项出现；按钮变「收起更多」、aria-expanded=true；菜单没关',
    s.open === true && s.moreText === '收起更多' && s.moreExpanded === 'true' && s.corners === 4 && s.skinGrid === true && s.demo >= 3
      && s.hasMoreSection === true && s.labels.includes('管理') && s.total > 8,
    JSON.stringify({ total: s.total, more: s.moreText, expanded: s.moreExpanded, corners: s.corners, skinGrid: s.skinGrid, demo: s.demo, labels: s.labels }))

  // ③ 再点收起
  await page.locator('.dsh-pitwall-menu [data-menu-more]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  check('3 再点「收起更多」：回到折叠态（四角/皮肤/演示重新藏起来，按钮文案回「更多…」）',
    s.open === true && s.moreText === '更多…' && s.moreExpanded === 'false' && s.corners === 0 && s.skinGrid === false && s.demo === 0,
    JSON.stringify({ more: s.moreText, expanded: s.moreExpanded, corners: s.corners, skinGrid: s.skinGrid, demo: s.demo }))

  // ④ 关掉菜单再开：恢复折叠（不记忆）
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.waitForTimeout(400)
  s = await snap()
  check('4 关掉菜单再打开：仍从折叠态开始（展开态不记忆）', s.open === true && s.moreText === '更多…' && s.corners === 0, JSON.stringify({ more: s.moreText, corners: s.corners }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)

  // ⑤ 满宽模式：没有「更多…」、所有项直接可见（不回退满宽行为）
  const opened2 = await openBoard({
    browser, port: PORT, settle: 1400, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(Object.assign({}, arg.LS, { width: 'full' }))) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { LS, ids, byId, status })
    },
  })
  ctxs.push(opened2.ctx)
  const p2 = opened2.page
  p2.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  p2.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await p2.waitForTimeout(900)
  await contextMenu(p2.locator('.dsh-pitwall-head').first(), { timeout: 4000 })
  await p2.waitForTimeout(400)
  const f = await p2.evaluate(() => {
    const menu = document.querySelector('.dsh-pitwall-menu')
    if (menu === null) return { open: false }
    const btns = [...menu.querySelectorAll('[role="menuitem"],[role="menuitemradio"]')]
    return { open: true, more: menu.querySelector('[data-menu-more]') !== null, corners: btns.filter((b) => b.hasAttribute('data-corner')).length, skinGrid: menu.querySelector('.dsh-pitwall-skingrid') !== null, total: btns.length }
  })
  check('5 满宽模式不受影响：没有「更多…」按钮，四角/皮肤直接可见、项数与原来一样多',
    f.open === true && f.more === false && f.corners === 4 && f.skinGrid === true && f.total >= 20,
    JSON.stringify(f))

  check('6 全程 0 pageerror、0 console.error', pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify({ pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))
  console.log('\nR262 菜单瘦身合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  for (const c of ctxs) { try { await c.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
