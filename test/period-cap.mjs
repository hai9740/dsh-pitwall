/**
 * 第 177 轮（对抗性评审）：周期行也必须吃 limit 预算。
 * 以前 periodRows 从 allRows 全量取、全量画，1000+ 会话时绕过行数上限；
 * 这里用 40 条周期会话守「默认只画一屏、组头仍报总数、展开能继续加」。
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
  const foot = document.querySelector('.dsh-pitwall-more')
  return {
    count: g ? g.getAttribute('data-count') : '',
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    foot: foot ? foot.textContent : '',
    firstGroup: (document.querySelector('.dsh-pitwall-group') || {}).getAttribute ? document.querySelector('.dsh-pitwall-group').getAttribute('data-phase') : '',
    firstRow: (() => { const r = document.querySelector('.dsh-pitwall-row .dsh-pitwall-ttl'); return r ? r.textContent : '' })(),
  }
})
const a = await snap()
check('40 条周期会话的组头计数是 40', a.count === '40', `data-count=${a.count}`)
check('默认只画一屏（不是 40 条全画）', a.rows > 0 && a.rows < 40, `rows=${a.rows}`)
check('底栏有「另有 N · 展开」入口', /另有\s*\d+/.test(a.foot), a.foot)

const before = a.rows
await page.locator('.dsh-pitwall-more').first().click()
await page.waitForTimeout(350)
const b = await snap()
check('点「展开」后多画一批，仍不超过总数', b.rows > before && b.rows <= 40, `${before} → ${b.rows}`)

// 多窗口 storage 同步：另一个窗口置顶 P00，本窗口应立刻把它顶到最前
await page.evaluate(() => {
  localStorage.setItem('dsh-pitwall:pinned', JSON.stringify(['P00']))
  window.dispatchEvent(new StorageEvent('storage', { key: 'dsh-pitwall:pinned' }))
})
await page.waitForTimeout(350)
const c = await snap()
check('另一个窗口置顶后，本窗口立刻出现置顶组且 P00 在首行', c.firstGroup === 'pinned' && c.firstRow === '周期会话 0', 'group=' + c.firstGroup + ' first=' + c.firstRow)
console.log(failed === 0 ? '\n周期行 limit 预算 4 条全过 ✅' : '\n有 ' + failed + ' 条没过')
await browser.close()
await server.close()
process.exit(failed === 0 ? 0 : 1)

