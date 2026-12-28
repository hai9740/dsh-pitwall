/**
 * 第 177 轮立的「周期行也要吃行数预算」在 R209 换成了滚动列表：
 * 满宽视图一次铺出全部 40 条周期行 + 3 条普通活跃行（43 行），不再分批「另有 N · 展开」。
 * 这里守：全量渲染、组头计数、普通活跃不被周期行挤掉、周期视图也全量、切回后置顶同步仍生效、滚动条能滚到底。
 */
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9004
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const now = Date.now()
const sessions = {}
const byId = {}
const ids = []
for (let i = 0; i < 40; i += 1) {
  const id = 'P' + String(i).padStart(2, '0')
  ids.push(id)
  sessions[id] = {
    total: 10000 - i, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '周期会话 ' + i, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: i % 2 === 0 ? 'week' : 'month', label: '', evidence: '每周或每月重复' },
  }
  byId[id] = { id, title: '周期会话 ' + i, cwd: 'D:/x', updatedAt: now - (i + 1) * 3600e3, blank: false, origin: 'user' }
}
// R191：40 条周期会话不能把普通活跃会话挤没。
for (const [id, title, phase] of [['AR', '活跃-在跑', 'run'], ['AW', '活跃-等我', 'wait'], ['AF', '活跃-失败', 'fail']]) {
  sessions[id] = {
    total: 9000, failed: phase === 'fail', plan: false, ctx: null, todos: null, events: null,
    title, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', phase,
  }
  byId[id] = { id, title, cwd: 'D:/x', updatedAt: now - 60e3, blank: false, origin: 'user' }
  ids.push(id)
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1500, hour: 14,
  context: { viewport: { width: 720, height: 980 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})
await page.waitForTimeout(1000)

const snap = () => page.evaluate(() => {
  const g = document.querySelector('.dsh-pitwall-group[data-phase="periodic"]')
  const box = document.querySelector('.dsh-pitwall-body')
  return {
    count: g ? g.getAttribute('data-count') : '',
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    foot: Array.from(document.querySelectorAll('.dsh-pitwall-more')).map((b) => b.textContent.trim()).join('|'),
    firstGroup: (document.querySelector('.dsh-pitwall-group') || {}).getAttribute ? document.querySelector('.dsh-pitwall-group').getAttribute('data-phase') : '',
    firstRow: (() => { const r = document.querySelector('.dsh-pitwall-row .dsh-pitwall-ttl'); return r ? r.textContent : '' })(),
    scrollH: box ? box.scrollHeight : 0,
    clientH: box ? box.clientHeight : 0,
  }
})
const a = await snap()
check('40 条周期会话的组头计数是 40', a.count === '40', `data-count=${a.count}`)
check('满宽视图一次铺出全部 43 行（40 周期 + 3 普通活跃）', a.rows === 43, `rows=${a.rows}`)
check('底栏不再有「另有 N · 展开」入口（改成滚动）', !/另有/.test(a.foot) && !a.foot.includes('展开'), a.foot)
const activeTitles = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')).map((x) => x.textContent))
check('周期行再多，3 条普通活跃会话也都在（不被挤掉）', ['活跃-在跑', '活跃-等我', '活跃-失败'].every((x) => activeTitles.indexOf(x) >= 0), activeTitles.slice(0, 6).join(' / '))
check('43 行超一屏 → 列表区可滚动（scrollHeight > clientHeight）', a.scrollH > a.clientH, `${a.scrollH} > ${a.clientH}`)

// 滚到底能看到最后一个周期会话（列表没有偷偷截断）
await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-body'); b.scrollTop = b.scrollHeight })
// R276：滚到底后底栏多出「↑ 回顶」按钮 → 底栏换行高 16px → 再补滚一次到底。
// 并发全量下固定 250ms 不够，改为等按钮真的出现、补滚后再等末行进入视口（与 show-all-r204 同法）。
await page.waitForSelector('.dsh-pitwall-top', { state: 'visible', timeout: 5000 }).catch(() => {})
await page.waitForTimeout(120)
await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-body'); b.scrollTop = b.scrollHeight })
await page.waitForFunction(() => {
  const box = document.querySelector('.dsh-pitwall-body')
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  if (!box || rows.length === 0) return false
  const b = box.getBoundingClientRect()
  const r = rows[rows.length - 1].getBoundingClientRect()
  return r.bottom <= b.bottom + 2 && r.top >= b.top - 2
}, null, { timeout: 4000 }).catch(() => {})
const bottomSeen = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body').getBoundingClientRect()
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  const r = rows[rows.length - 1].getBoundingClientRect()
  return r.bottom <= b.bottom + 2 && r.top >= b.top - 2
})
check('滚到底后最后一行在视口内', bottomSeen === true)

// 按周期分组视图：同样全量 43 行、没有「另有 N」
await page.locator('.dsh-pitwall-pv').first().click()
await page.waitForTimeout(400)
const pv = await snap()
check('周期视图也一次铺出全部 43 行', pv.rows === 43, `rows=${pv.rows}`)
check('周期视图底栏没有「另有 N · 展开」', !/另有/.test(pv.foot) && !pv.foot.includes('展开'), pv.foot)
// 关掉周期视图，下面的置顶断言仍按状态分组验证
await page.locator('.dsh-pitwall-pv').first().click()
await page.waitForTimeout(300)

// 多窗口 storage 同步：另一个窗口置顶 P00，本窗口应立刻把它顶到最前
await page.evaluate(() => {
  localStorage.setItem('dsh-pitwall:pinned', JSON.stringify(['P00']))
  window.dispatchEvent(new StorageEvent('storage', { key: 'dsh-pitwall:pinned' }))
})
await page.waitForTimeout(350)
const c = await snap()
check('另一个窗口置顶后，本窗口立刻出现置顶组且 P00 在首行', c.firstGroup === 'pinned' && c.firstRow === '周期会话 0', 'group=' + c.firstGroup + ' first=' + c.firstRow)
console.log(failed === 0 ? '\n周期行全量渲染与周期视图 9 条全过 ✅' : '\n有 ' + failed + ' 条没过')
await browser.close()
await server.close()
process.exit(failed === 0 ? 0 : 1)
