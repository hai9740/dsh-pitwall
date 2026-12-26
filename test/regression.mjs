// 全功能回归自检：把几十轮新增的功能逐条跑一遍，输出 PASS/FAIL 表
import fs from 'node:fs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
// R255：优先吃环境变量（与 test/harness.mjs 一致），旧机器没有这两个变量时退回原硬编码路径。
const PW_PATH = process.env.PITWALL_PLAYWRIGHT ||
  'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js'
const PW = (await import(PW_PATH)).default
const CHROME_PATH = process.env.PITWALL_CHROME ||
  'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'
const pw = PW.default || PW
const chromium = pw.chromium || pw.chromium
// 右键统一走 harness 里的 contextMenu（指针不稳定时自己命中测试 + 派发，不让整组卡 30 秒）
const { contextMenu } = await import('./harness.mjs')

const DIR = fileURLToPath(new URL('./fixtures/', import.meta.url))
const CLIENT = fileURLToPath(new URL('../client.js', import.meta.url))
const PORT = 8951
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  ← ' + detail : ''))
}

const HTML = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#0b0f0d;overflow:hidden}#overlay{position:fixed;inset:0}</style></head><body><div id="overlay"></div></body></html>'
const server = http.createServer((req, res) => {
  if (req.url && req.url.indexOf('/plugin/') >= 0) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ at: Date.now(), source: 'mock', totals: {}, sessions: {} }))
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(HTML)
})
await new Promise((r) => server.listen(PORT, '127.0.0.1', r))
const BOOT = fs.readFileSync(DIR + '/boot-flip.js', 'utf8')
if (chromium === undefined || chromium === null) {
  console.log('跳过：本机没有 playwright-core')
  process.exit(1)
}
const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true })

async function mount(seedOpts) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 720 }, deviceScaleFactor: 2, acceptDownloads: true })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGEERR', String(e).slice(0, 140)))
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addStyleTag({ content: '.dsh-pitwall-body{max-height:240px}' })
  await page.addScriptTag({ path: DIR + '/react.development.js' })
  await page.addScriptTag({ path: DIR + '/react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: DIR + '/boot-flip.js' })
  await page.evaluate((opt) => {
    localStorage.clear()
    localStorage.setItem('dsh-pitwall:expanded', opt.expanded ? '1' : '0')
    localStorage.setItem('dsh-pitwall:skin', 'biotech')
    localStorage.setItem('dsh-pitwall:demo', 'off')
    localStorage.setItem('dsh-pitwall:fx', 'full')
    localStorage.setItem('dsh-pitwall:fx-manual', '1')
    localStorage.setItem('dsh-pitwall:filter', 'all')
    localStorage.setItem('dsh-pitwall:width', opt.width || 'full')
    localStorage.setItem('dsh-pitwall:period', 'today')
    if (opt.state) localStorage.setItem('dsh-pitwall:state', JSON.stringify(opt.state))
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
    window.__current = opt.current || ''
    const now = Date.now()
    const ids = []
    const byId = {}
    const status = new Map()
    for (let i = 0; i < (opt.wait || 0); i += 1) {
      const id = 'w' + i
      ids.push(id)
      byId[id] = { id, title: '待办 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - (i + 1) * 600000, blank: false, origin: 'user' }
      status.set(id, { pendingInteraction: { kind: i === 0 ? 'approval' : 'question' } })
    }
    for (let i = 0; i < (opt.run || 0); i += 1) {
      const id = 'r' + i
      ids.push(id)
      byId[id] = { id, title: '在跑 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - 3000, blank: false, origin: 'user' }
      status.set(id, { running: true })
    }
    for (let i = 0; i < (opt.done || 0); i += 1) {
      const id = 'd' + i
      ids.push(id)
      byId[id] = { id, title: '完成 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
      status.set(id, { completionUnread: true })
    }
    window.__set(ids, byId, status)
  }, seedOpts)
  await page.addScriptTag({ path: CLIENT })
  const mounted = await page.evaluate(() => window.__mount())
  await page.waitForTimeout(1200)
  return { ctx, page, mounted }
}

// ── 1) 筛选 chip 计数 ─────────────────────────────────
{
  const { ctx, page } = await mount({ expanded: true, wait: 2, run: 2, done: 1 })
  const chips = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-filters button'), (b) => b.textContent.trim()))
  check('筛选 chip 带真实计数', chips.some((c) => c.indexOf('等我 2') >= 0) && chips.some((c) => c.indexOf('在跑 2') >= 0), JSON.stringify(chips))
  // 2) 周期切换 ▾
  const before = await page.evaluate(() => localStorage.getItem('dsh-pitwall:period'))
  await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-periodbtn'); if (b) b.click() })
  await page.waitForTimeout(200)
  const after = await page.evaluate(() => localStorage.getItem('dsh-pitwall:period'))
  const footText = await page.evaluate(() => (document.querySelector('.dsh-pitwall-foot') || {}).textContent || '')
  check('周期 ▾ 切换并落盘', before === 'today' && after === 'week' && footText.indexOf('本周') >= 0, before + '→' + after)
  await ctx.close()
}

// ── 3) 置顶 / 4) 隐藏+撤销 ────────────────────────────
{
  const { ctx, page } = await mount({ expanded: true, run: 1, done: 2 })
  // 置顶最后一条
  await contextMenu(page.locator('.dsh-pitwall-row').last())
  await page.waitForTimeout(200)
  await page.evaluate(() => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('置顶这条') >= 0)
    if (b) b.click()
  })
  await page.waitForTimeout(300)
  const pinned = await page.evaluate(() => ({
    groups: Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-group'), (g) => g.textContent.trim()),
    pinned: localStorage.getItem('dsh-pitwall:pinned'),
  }))
  check('置顶：出现 ★ 置顶 组并落盘', (pinned.groups[0] || '').indexOf('置顶') >= 0 && pinned.pinned !== null, JSON.stringify(pinned))

  // 隐藏 + 撤销
  await contextMenu(page.locator('.dsh-pitwall-row').first())
  await page.waitForTimeout(200)
  await page.evaluate(() => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.trim() === '隐藏这条')
    if (b) b.click()
  })
  await page.waitForTimeout(300)
  const hiddenState = await page.evaluate(() => ({
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    undo: (document.querySelector('.dsh-pitwall-undo') || {}).textContent || null,
  }))
  await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-undo'); if (b) b.click() })
  await page.waitForTimeout(300)
  const undoState = await page.evaluate(() => ({
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    undo: (document.querySelector('.dsh-pitwall-undo') || {}).textContent || null,
  }))
  check('隐藏后出现撤销、可还原', hiddenState.undo !== null && undoState.rows > hiddenState.rows && undoState.undo === null, JSON.stringify({ hiddenState, undoState }))
  await ctx.close()
}

// ── 5) 危险确认 / 6) 定位当前 / 7) 滚动指示 ───────────
{
  const { ctx, page } = await mount({ expanded: true, run: 1, done: 3, wait: 3, current: 'r0' })
  await contextMenu(page.locator('.dsh-pitwall-row').first())
  await page.waitForTimeout(200)
  const menuGroups = await page.evaluate(() => ({
    seps: document.querySelectorAll('.dsh-pitwall-menu-sep').length,
    labels: Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-menu-label'), (x) => x.textContent.trim()),
  }))
  check('菜单分组：分隔线 + 段标题', menuGroups.seps >= 2 && menuGroups.labels.length >= 2, JSON.stringify(menuGroups))

  await page.evaluate(() => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('隐藏其它') >= 0)
    if (b) b.click()
  })
  await page.waitForTimeout(200)
  const confirmState = await page.evaluate(() => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('确认') >= 0)
    return { text: b ? b.textContent : null, danger: b ? b.getAttribute('data-danger') : null, rows: document.querySelectorAll('.dsh-pitwall-row').length }
  })
  check('危险确认：一次点击只进确认态', confirmState.danger === '1' && confirmState.rows === 7, JSON.stringify(confirmState))
  await page.keyboard.press('Escape')
  await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-x'); if (b) b.click() })
  await page.waitForTimeout(150)

  const jumpOk = await page.evaluate(() => {
    const b = document.querySelector('.dsh-pitwall-jump')
    if (!b) return 'no-button'
    b.click()
    return 'clicked'
  })
  await page.waitForTimeout(700)
  const jumpState = await page.evaluate(() => {
    const cur = document.querySelector('[data-cur="1"]')
    const body = document.querySelector('.dsh-pitwall-body')
    return { jump: cur ? cur.getAttribute('data-jump') : null, scrollTop: body ? body.scrollTop : null }
  })
  check('定位当前：按钮可用并高亮', jumpOk === 'clicked' && jumpState.jump === '1', JSON.stringify(jumpState))

  await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-body'); b.scrollTop = 150; b.dispatchEvent(new Event('scroll')) })
  await page.waitForTimeout(300)
  const atGroup = await page.evaluate(() => (document.querySelector('.dsh-pitwall-atgroup') || {}).textContent || null)
  check('滚动指示：底栏显示当前分组', atGroup !== null, JSON.stringify(atGroup))
  await ctx.close()
}

// ── 8) 导出两档 / 9) 收起态 ───────────────────────────
{
  const { ctx, page } = await mount({ expanded: true, run: 1, wait: 2, state: { at: Date.now(), source: 'seed', totals: {}, sessions: { w0: { total: 12e6 } } } })
  await contextMenu(page.locator('.dsh-pitwall-head').first())
  await page.waitForTimeout(200)
  const exportMenu = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-menu button'), (b) => b.textContent.trim()).filter((x) => x.indexOf('导出') >= 0))
check('导出四档都在（当前视图 / 全部 / 本周 / 本月）', exportMenu.length === 4 && exportMenu[1].indexOf('全部') >= 0 && exportMenu[2].indexOf('本周') >= 0 && exportMenu[3].indexOf('本月') >= 0, JSON.stringify(exportMenu))
  await page.keyboard.press('Escape')
  await ctx.close()
}
{
  const { ctx, page } = await mount({ expanded: false, run: 1, wait: 1 })
  const rail = await page.evaluate(() => ({
    rail: !!document.querySelector('.dsh-pitwall-rail'),
    mode: (document.querySelector('.dsh-pitwall-railmode') || {}).textContent || null,
    cardVisible: !!document.querySelector('.dsh-pitwall-card'),
  }))
  check('收起态：窄条 + 筛选标记', rail.rail === true && rail.mode !== null, JSON.stringify(rail))
  await ctx.close()
}

console.log('')
const failed = results.filter((r) => !r.ok)
console.log('功能自检 ' + (results.length - failed.length) + '/' + results.length + (failed.length === 0 ? ' 全通过 ✅' : ' 有失败 ❌'))
fs.writeFileSync(new URL('./regression-report.json', import.meta.url), JSON.stringify(results, null, 2), 'utf8')
await browser.close()
server.close()
process.exit(failed.length === 0 ? 0 : 1)
