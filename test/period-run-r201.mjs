// R201 — 周期任务组和「在跑」组不能互相挤没（先生）
//
// 复现：20 条普通空闲 + 3 条普通在跑 + 2 条周期在跑 + 1 条周期空闲。
// R192 的 periodBudget = limit - normalRowsAllNonPeriod.length 把 14 条预算全给了普通行，
// 周期组只剩一个光组头（data-count=3 但没有一行），周期任务一条都看不见。
// 修后：普通活跃（等我/失败/在跑）保底，剩余空位优先给周期组；两组同屏都有行。
// R207 改口径：周期在跑 / 等我 / 失败的行归状态组，不再归「周期任务」组——
// 本夹具的「在跑」组应为 5 条（3 普通 + 2 周期在跑），「周期任务」组只剩 1 条周期空闲。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9107
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
const status = {}
const add = (id, title, phase) => {
  sessions[id] = { total: 100, failed: false, plan: false, ctx: null, todos: null, events: null,
    title, model: { provider: 'x', model: 'y' }, cwd: 'D:/x', phase }
  byId[id] = { id, title, cwd: 'D:/x', updatedAt: now - 120e3, blank: false, origin: 'user' }
  if (phase === 'run') status[id] = { running: true }
}
for (let i = 0; i < 20; i += 1) add('IDLE-N' + i, '普通空闲' + i, 'idle')
for (let i = 0; i < 3; i += 1) add('RUN-N' + i, '普通在跑' + i, 'run')
add('RUN-P1', '周期在跑1', 'run')
add('RUN-P2', '周期在跑2', 'run')
add('IDLE-P1', '周期空闲1', 'idle')
const tags = {}
for (const id of ['RUN-P1', 'RUN-P2', 'IDLE-P1']) tags[id] = { key: 'week', label: '每周', source: 'manual', at: Date.now() }

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 760, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
    })
    await p.evaluate((arg) => {
      localStorage.setItem('dsh-pitwall:period-tags', JSON.stringify(arg.tags))
      window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status)))
    }, { ids: Object.keys(byId), byId, status, tags })
  },
})
await page.waitForTimeout(1000)

const snap = () => page.evaluate(() => {
  const groups = [...document.querySelectorAll('.dsh-pitwall-group')].map((g) => {
    let el = g.nextElementSibling
    const rows = []
    while (el && !el.classList.contains('dsh-pitwall-group')) {
      if (el.classList.contains('dsh-pitwall-row')) {
        const t = el.querySelector('.dsh-pitwall-ttl')
        rows.push(t ? t.textContent.trim() : '')
      }
      el = el.nextElementSibling
    }
    return { phase: g.getAttribute('data-phase'), count: g.getAttribute('data-count'), rows }
  })
  return {
    groups,
    nrows: document.querySelectorAll('.dsh-pitwall-row').length,
    filterRun: [...document.querySelectorAll('.dsh-pitwall-filters button')].map((b) => b.textContent.trim()).filter((x) => x.includes('在跑'))[0] || '',
    texts: [...document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')].map((x) => x.textContent.trim()),
  }
})

const a = await snap()
const run = a.groups.find((g) => g.phase === 'run') || null
const per = a.groups.find((g) => g.phase === 'periodic') || null
// R209：满宽列表改滚动条全量渲染 —— 20 普通空闲 + 3 普通在跑 + 2 周期在跑 + 1 周期空闲 = 26 行全在
check('R209：全量 26 行一次铺出（不再只画 14 行）', a.nrows === 26, 'nrows=' + a.nrows)
check('「在跑」组 5 条（3 普通 + 2 周期在跑）都可见', !!run && run.rows.length === 5 && ['普通在跑0', '普通在跑1', '普通在跑2', '周期在跑1', '周期在跑2'].every((x) => run.rows.includes(x)), JSON.stringify(run && run.rows))
check('「周期任务」组只剩 1 条周期空闲（活跃周期行归在跑组）', !!per && per.count === '1' && per.rows.length === 1 && per.rows.includes('周期空闲1'), JSON.stringify(per))
check('周期在跑不再被周期组重复画', !!per && !per.rows.includes('周期在跑1') && !per.rows.includes('周期在跑2'), JSON.stringify(per && per.rows))
check('两组同屏：在跑组与周期组都有行（不再只有光组头）', !!run && !!per && run.rows.length > 0 && per.rows.length > 0, JSON.stringify(a.groups.map((g) => g.phase + ':' + g.rows.length)))
check('顶部「在跑」筛选片仍是 5（别把总数改错）', a.filterRun.indexOf('5') >= 0, a.filterRun)
check('原先可见的普通在跑没被挤掉', a.texts.includes('普通在跑0') && a.texts.includes('普通在跑1') && a.texts.includes('普通在跑2'), a.texts.slice(0, 6).join(' / '))

await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(350)
const b = await snap()
check('收起周期组：周期行正常消失（折叠仍生效）', b.groups.find((g) => g.phase === 'periodic').rows.length === 0, JSON.stringify(b.groups.find((g) => g.phase === 'periodic')))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
