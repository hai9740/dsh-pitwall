// 第180轮（对抗性评审 P1）：周期组折叠时，「另有 N」不许把周期组算进去。
//
// 先生看到的 bug：收起「周期任务」组后，底栏仍写着「另有 6 · 展开」，
// 点一次只加 moreStep，hiddenCount 被周期组条数顶住，按钮永远消不掉。
// 这里用 30 条普通会话 + 6 条周期会话、限高 560：折叠后可见行 N、
// 底栏必须 = 总数 - 可见行 - 周期组条数；展开后 = 总数 - 可见行。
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
const { ctx, page } = await openBoard({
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
  const folds = [...document.querySelectorAll('.dsh-pitwall-more.dsh-pitwall-fold')]
  const more = folds.find((x) => x.querySelector('b') !== null) || null
  const b = more ? more.querySelector('b') : null
  return {
    visible: document.querySelectorAll('.dsh-pitwall-row').length,
    periodCount: g ? Number(g.getAttribute('data-count')) : -1,
    more: b ? Number(b.textContent) : -1,
    collapsed: g ? g.getAttribute('data-collapsed') : null,
  }
})

const a = await snap()
check('默认周期组是展开的、计数为 6', a.periodCount === 6 && (a.collapsed === null || a.collapsed === '0'), JSON.stringify(a))
check('展开时「另有 N」= 总数 - 可见行', a.more === total - a.visible, `more=${a.more} total=${total} visible=${a.visible}`)

await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(900)
const b2 = await snap()
check('点一下收起周期组', b2.collapsed === '1', JSON.stringify(b2))
check('收起时「另有 N」只算普通会话（腾出的位置补满，所以从 22 降到 16）', b2.more === 30 - b2.visible && b2.more < a.more, `collapsed=${b2.more} expanded=${a.more} normalVisible=${b2.visible}`)

await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(400)
const c2 = await snap()
check('再点一下展开周期组', c2.collapsed === null || c2.collapsed === '0', JSON.stringify(c2))
check('展开后「另有 N」= 总数 - 可见行', c2.more === total - c2.visible, `more=${c2.more} total=${total} visible=${c2.visible}`)

await browser.close()
server.close()
console.log(failed === 0 ? '\n周期折叠底栏计数正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
