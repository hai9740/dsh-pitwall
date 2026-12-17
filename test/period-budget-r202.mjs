// R202 — 周期组不能把普通会话挤没（先生）
//
// 复现：20 条普通空闲 + 3 条普通在跑 + 30 条周期空闲。
// R201 的 periodBudget = limit - urgentNormalCount（14-3=11）把 11 条预算全给了周期组，
// restRows 只剩 slice(0, 3) 的 3 条普通在跑 —— 20 条普通空闲一条不显示，底栏只喊「另有».
// 修后：周期组最多占 1/4 预算（limit=14 → 3 条），普通会话按剩余预算正常排队。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9120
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
for (let i = 0; i < 30; i += 1) add('IDLE-P' + i, '周期空闲' + i, 'idle')
const tags = {}
for (let i = 0; i < 30; i += 1) tags['IDLE-P' + i] = { key: 'week', label: '每周', source: 'manual', at: Date.now() }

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
    texts: [...document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')].map((x) => x.textContent.trim()),
  }
})

const a = await snap()
const run = a.groups.find((g) => g.phase === 'run') || null
const per = a.groups.find((g) => g.phase === 'periodic') || null
// R209：改成滚动条全量渲染后不再有 limit 预算分配 —— 53 行全在
check('R209：全量 53 行一次铺出（20 空闲 + 3 在跑 + 30 周期）', a.nrows === 53, 'nrows=' + a.nrows)
check('普通在跑 3 条全在（活跃行不被挤掉）', !!run && run.rows.length === 3 && ['普通在跑0', '普通在跑1', '普通在跑2'].every((x) => run.rows.includes(x)), JSON.stringify(run && run.rows))
check('普通空闲 20 条全在（不再被周期组挤没）', ['普通空闲0', '普通空闲7', '普通空闲12', '普通空闲19'].every((x) => a.texts.includes(x)), a.texts.slice(0, 16).join(' / '))
check('周期组 30 条全在（不再只放 3 条）', !!per && per.rows.length === 30, JSON.stringify(per && per.rows.length))
check('周期组计数仍是全量 30', !!per && per.count === '30', JSON.stringify(per && per.count))
check('两组同屏：在跑组与周期组都有行', !!run && !!per && run.rows.length > 0 && per.rows.length > 0, JSON.stringify(a.groups.map((g) => g.phase + ':' + g.rows.length)))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
