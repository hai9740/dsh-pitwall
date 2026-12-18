// R197 — 先生要的「基本的列表管理手段」：
// 全部分组可折叠、折叠后在跑数还在、组内加载更多、搜索框有清除按钮、窄条有可见的「展开」。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9067
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
const statusObj = {}
function add(id, title, phase) {
  sessions[id] = {
    total: 500, failed: false, plan: false, ctx: null, todos: null, events: null,
    title, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', phase,
  }
  byId[id] = { id, title, cwd: 'D:/x', updatedAt: now - 2 * 60e3, blank: false, origin: 'user' }
  if (phase === 'run') statusObj[id] = { running: true }
}
for (let i = 0; i < 5; i += 1) add('RUN' + i, '在跑的会话 ' + i, 'run')
for (let i = 0; i < 30; i += 1) add('DONE' + i, '完成的会话 ' + i, 'idle')

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1500, hour: 14,
  context: { viewport: { width: 760, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: Object.keys(byId), byId, status: statusObj })
  },
})

const snap = () => page.evaluate(() => ({
  groups: Array.from(document.querySelectorAll('.dsh-pitwall-group')).map((g) => ({
    phase: g.getAttribute('data-phase'),
    count: g.getAttribute('data-count'),
    fold: g.getAttribute('data-fold'),
    collapsed: g.getAttribute('data-collapsed'),
    aria: g.getAttribute('aria-expanded'),
    text: g.textContent,
  })),
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  gmore: Array.from(document.querySelectorAll('.dsh-pitwall-gmore')).map((b) => b.textContent.trim()),
  stored: localStorage.getItem('dsh-pitwall:group-fold'),
}))

const s0 = await snap()
const done0 = s0.groups.find((g) => g.phase === 'idle')
const run0 = s0.groups.find((g) => g.phase === 'run')
check('状态分组变成可折叠组头（不再只有置顶/周期）', !!done0 && done0.fold === '1' && done0.aria === 'true', JSON.stringify(done0))
check('组头计数用全组总数（不被 14 条上限截断）', !!done0 && done0.count === '30' && !!run0 && run0.count === '5', JSON.stringify(done0) + ' / ' + JSON.stringify(run0))
// R209：改成滚动条全量渲染后一次画出全部 35 行（5 跑 + 30 完），组尾不再有「展开 N 条」
check('R209：全量渲染 35 行（5 跑 + 30 完）', s0.rows === 35, String(s0.rows))
check('R209：组尾不再有「展开 N 条」的组内加载更多（滚动看全部）', s0.gmore.length === 0, JSON.stringify(s0.gmore))

// 「优化自动排序」：非在跑档按 updatedAt 最新在前（在跑档仍按 prevOrder 粘序）。
const rowTitles = () => page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')).map((e) => e.textContent.trim()))
const t0 = await rowTitles()
await page.evaluate(() => {
  const st = window.__stubState
  // R213：真宿主改字段是换新对象（{...summary, updatedAt}）；桩也照真来 —— 原地改字段后
  // 还传同一个对象，equal 会判「没变」（旧行为靠对象引用相同本来也检测不到，只是没测到）。
  const by = Object.assign({}, st.sessions.byId)
  by['DONE20'] = Object.assign({}, by['DONE20'], { updatedAt: Date.now() + 60000 })
  window.__set(st.sessions.ids, by, st.status)
})
await page.waitForTimeout(300)
const t1 = await rowTitles()
check('自动排序：非在跑档 updatedAt 最新在前', !t0[5].includes('20') && t1[5].includes('20'), JSON.stringify({ before: t0[5], after: t1[5] }))

await page.locator('.dsh-pitwall-group[data-phase="idle"]').click()
await page.waitForTimeout(400)
const s1 = await snap()
const done1 = s1.groups.find((g) => g.phase === 'idle')
check('点组头能折叠（30 条 idle 行真的不画，只剩 5 行在跑）', !!done1 && done1.collapsed === '1' && s1.rows === 5, JSON.stringify(done1) + ' rows=' + s1.rows)
check('折叠状态记进 localStorage(dsh-pitwall:group-fold)', /"idle":true/.test(s1.stored || ''), s1.stored)

await page.locator('.dsh-pitwall-group[data-phase="idle"]').click()
await page.waitForTimeout(400)
const s2 = await snap()
check('再点能展开（回到 35 行）并清掉记忆', s2.rows === 35 && !/"idle":true/.test(s2.stored || ''), JSON.stringify(s2.stored))

// 折叠「在跑」组必须仍报在跑数。
await page.locator('.dsh-pitwall-group[data-phase="run"]').click()
await page.waitForTimeout(400)
const s3 = await snap()
const run3 = s3.groups.find((g) => g.phase === 'run')
const grun = await page.evaluate(() => {
  const e = document.querySelector('.dsh-pitwall-grun')
  return e ? { text: e.textContent.trim(), count: e.getAttribute('data-run-count') } : null
})
check('折叠后的组头显示「N 在跑」', !!run3 && run3.collapsed === '1' && !!grun && grun.count === '5', JSON.stringify({ run3, grun }))
check('折叠组里的 5 行真的不画（只剩 30 条 idle）', s3.rows === 30, String(s3.rows))

// R209：没有「组内加载更多」了——再点展开「在跑」组回到 35 行，gmore 始终为空。
await page.locator('.dsh-pitwall-group[data-phase="run"]').click()
await page.waitForTimeout(400)
const s4 = await snap()
check('再点「在跑」组头展开 → 回到 35 行', s4.rows === 35, String(s4.rows))
check('R209：没有组内「展开 N 条」按钮', s4.gmore.length === 0, JSON.stringify(s4.gmore))

// 搜索清除按钮。
await page.locator('.dsh-pitwall-search input').fill('完成的会话')
await page.waitForTimeout(300)
const c0 = await page.evaluate(() => ({
  value: document.querySelector('.dsh-pitwall-search input').value,
  clear: !!document.querySelector('.dsh-pitwall-searchclear'),
  label: document.querySelector('.dsh-pitwall-searchclear') ? document.querySelector('.dsh-pitwall-searchclear').getAttribute('aria-label') : '',
}))
check('搜索输入文字后出现清除按钮', c0.value === '完成的会话' && c0.clear === true, JSON.stringify(c0))
await page.locator('.dsh-pitwall-searchclear').click()
await page.waitForTimeout(300)
const c1 = await page.evaluate(() => ({
  value: document.querySelector('.dsh-pitwall-search input').value,
  clear: !!document.querySelector('.dsh-pitwall-searchclear'),
  focused: document.activeElement === document.querySelector('.dsh-pitwall-search input'),
}))
check('点清除真的清空、按钮消失、焦点回到输入框', c1.value === '' && c1.clear === false && c1.focused === true, JSON.stringify(c1))

// 窄条（Esc 收起）要有看得见的「展开」按钮，点它能展开并回焦表头。
await page.evaluate(() => document.activeElement && document.activeElement.blur())
await page.keyboard.press('Escape')
await page.waitForTimeout(600)
const r0 = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-railexpand')
  return b ? { text: b.textContent.trim(), label: b.getAttribute('aria-label'), w: b.getBoundingClientRect().width } : null
})
check('窄条有可见的「展开」按钮（不是只有箭头）', !!r0 && r0.text.indexOf('展开') >= 0 && r0.w >= 24, JSON.stringify(r0))
await page.locator('.dsh-pitwall-railexpand').click()
await page.waitForTimeout(500)
const r1 = await page.evaluate(() => ({
  active: document.querySelector('.dsh-pitwall-node') ? document.querySelector('.dsh-pitwall-node').getAttribute('data-active') : null,
  saved: localStorage.getItem('dsh-pitwall:expanded'),
  h: !!document.querySelector('.dsh-pitwall-h'),
  focus: document.activeElement ? document.activeElement.className : '',
}))
check('点「展开」能把窄条展回卡片并回焦表头', r1.active === '0' && r1.saved === '1' && r1.h === true && /dsh-pitwall-h/.test(r1.focus), JSON.stringify(r1))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
