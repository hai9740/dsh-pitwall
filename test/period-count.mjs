// 第180轮立的「周期组折叠时，另有 N 不许把周期组算进去」在 R209（滚动列表）后换了口径：
// 已经没有「另有 N · 展开」按钮了 —— 36 条会话（30 普通 + 6 周期）一次全铺出、靠滚动条看。
// 这里守：默认 36 行全在；点周期组头收起 → 那 6 条不再画（可见 30 行）、组头计数仍是 6；
// 再点展开 → 回到 36 行；两种状态下底栏都没有「另有 / 展开」按钮冒出来。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8903
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
for (let i = 0; i < 30; i += 1) {
  const id = 'N' + i
  sessions[id] = {
    total: 1000 - i, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '普通会话 ' + i, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', period: null,
  }
  byId[id] = { id, title: '普通会话 ' + i, cwd: 'D:/x', updatedAt: now - (i + 1) * 60e3, blank: false, origin: 'user' }
}
const PERIODS = [
  ['P_WEEK', '每周五周报', 'week'], ['P_MONTH', '车辆维修台账', 'month'], ['P_DAY', '每天巡检提醒', 'day'],
  ['P_QUARTER', '每季对账', 'quarter'], ['P_YEAR', '每年归档', 'year'], ['P_CUSTOM', '双周例会', 'custom'],
]
for (const [id, title, key] of PERIODS) {
  sessions[id] = {
    total: 900, failed: false, plan: false, ctx: null, todos: null, events: null,
    title, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key, label: key === 'custom' ? '双周' : '', evidence: '周期任务' },
  }
  byId[id] = { id, title, cwd: 'D:/x', updatedAt: now - 20 * 3600e3, blank: false, origin: 'user' }
}
const total = Object.keys(sessions).length

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1400, hour: 14,
  context: { viewport: { width: 720, height: 560 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', demo: 'off' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: Object.keys(byId), byId })
  },
})
await page.waitForTimeout(700)

const snap = () => page.evaluate(() => {
  const g = document.querySelector('.dsh-pitwall-group[data-phase="periodic"]')
  const foot = document.querySelector('.dsh-pitwall-foot')
  const more = foot ? [...foot.querySelectorAll('.dsh-pitwall-more')].map((b) => b.textContent.trim()).join('|') : ''
  return {
    visible: document.querySelectorAll('.dsh-pitwall-row').length,
    periodCount: g ? Number(g.getAttribute('data-count')) : -1,
    collapsed: g ? g.getAttribute('data-collapsed') : null,
    more,
  }
})

const a = await snap()
check('默认周期组是展开的、计数为 6', a.periodCount === 6 && (a.collapsed === null || a.collapsed === '0'), JSON.stringify(a))
check('默认 36 行全在（不再只画一屏 14 行）', a.visible === total, `visible=${a.visible} total=${total}`)
check('默认底栏没有「另有 N · 展开」按钮', !/另有|展开/.test(a.more), a.more)

await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(500)
const b2 = await snap()
check('点一下收起周期组', b2.collapsed === '1', JSON.stringify(b2))
check('收起后只画 30 条普通会话（6 条周期行不再渲染）', b2.visible === 30, `visible=${b2.visible}`)
check('收起后组头计数仍是 6', b2.periodCount === 6, `count=${b2.periodCount}`)
check('收起后底栏也不冒「另有 N · 展开」', !/另有|展开/.test(b2.more), b2.more)

await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(400)
const c2 = await snap()
check('再点一下展开周期组', c2.collapsed === null || c2.collapsed === '0', JSON.stringify(c2))
check('展开后回到 36 行全在', c2.visible === total, `visible=${c2.visible}`)

await browser.close()
server.close()
console.log(failed === 0 ? '\n周期折叠与全量渲染正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
