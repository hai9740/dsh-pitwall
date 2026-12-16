// R207 — 截图里「在跑 2」的 chip 在、「正在跑」组没有；7 条周期标签只剩 5 条（第 207 轮，先生）
//
// 真因两条：
//   1) 两条在跑（月度会议 / 整理ETC发票台账(1)）都带周期标签 → 被 periodAll 从
//      normalRowsAllNonPeriod 里整条摘走 → groupRows 的 restRows 里没有 run → 没有「正在跑」组；
//   2) 本工作区筛选按 current.cwd 过滤 → default-workspace 的「Magpie」「对话看板」在跑看不见，
//      季度（12月交通安全学习会议议程）、群报数小程序的周期标签也一起被 cwd 过滤掉。
//
// 修后：活跃（等我/失败/在跑）的周期行归状态组；别区的活跃行 / 带周期标签的行在本工作区也保留。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9147
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
const status = {}
const add = (id, title, cwd, phase, tag) => {
  sessions[id] = { total: 100, failed: false, plan: false, ctx: null, todos: null, events: null,
    title, model: { provider: 'x', model: 'y' }, cwd, phase }
  byId[id] = { id, title, cwd, updatedAt: now - 120e3, blank: false, origin: 'user' }
  if (phase === 'run') status[id] = { running: true }
  if (tag) tags[id] = { key: tag, label: '', source: 'manual', at: now }
}
const tags = {}

// 本工作区（截图里的 车辆管理工作）：2 条在跑都带周期标签 = 截图上的「在跑 2」
add('CUR-MEET', '月度会议', 'D:/cur', 'run', 'month')
add('CUR-ETC', '整理ETC发票台账 (1)', 'D:/cur', 'run', 'month')
add('CUR-P1', '车辆维修', 'D:/cur', 'idle', 'week')
add('CUR-P2', '车辆月度报表', 'D:/cur', 'idle', 'month')
add('CUR-P3', '油量管理', 'D:/cur', 'idle', 'month')
add('CUR-IDLE1', '普通空闲甲', 'D:/cur', 'idle')
add('CUR-IDLE2', '普通空闲乙', 'D:/cur', 'idle')

// default-workspace（本工作区筛选之外）：2 条在跑 + 2 条周期标签 = 「明明在跑却看不见」与季度
add('DW-MAG', 'Magpie Monitor 插件界面重构', 'D:/other', 'run')
add('DW-BOARD', '对话看板插件性能优化与修复', 'D:/other', 'run')
add('DW-Q', '12月交通安全学习会议议程', 'D:/other', 'idle', 'quarter')
add('DW-W', '群报数小程序', 'D:/other', 'idle', 'week')
add('DW-IDLE1', '其他区普通甲', 'D:/other', 'idle')
add('DW-IDLE2', '其他区普通乙', 'D:/other', 'idle')
add('DW-IDLE3', '其他区普通丙', 'D:/other', 'idle')

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 760, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '0' })) localStorage.setItem('dsh-pitwall:' + k, v)
      window.__current = 'CUR-MEET'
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
  const btn = [...document.querySelectorAll('.dsh-pitwall-more')].find((x) => x.textContent.includes('其他工作区'))
  return {
    groups,
    rows: [...document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')].map((x) => x.textContent.trim()),
    filterRun: [...document.querySelectorAll('.dsh-pitwall-filters button')].map((b) => b.textContent.trim()).filter((x) => x.includes('在跑'))[0] || '',
    other: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '',
  }
})

const a = await snap()
const run = a.groups.find((g) => g.phase === 'run') || null
const per = a.groups.find((g) => g.phase === 'periodic') || null
check('「在跑」组真的出现了（截图里只有 chip 没有组）', !!run && run.rows.length === 4, JSON.stringify(run && run.rows))
check('「在跑」组包含 2 条本区周期在跑（月度会议、整理ETC发票台账）', !!run && ['月度会议', '整理ETC发票台账 (1)'].every((x) => run.rows.includes(x)), JSON.stringify(run && run.rows))
check('「在跑」组包含别区的 Magpie 与对话看板（本工作区筛选不再藏活跃）', !!run && ['Magpie Monitor 插件界面重构', '对话看板插件性能优化与修复'].every((x) => run.rows.includes(x)), JSON.stringify(run && run.rows))
check('顶部「在跑」筛选片 4：2 本区 + 2 别区活跃', a.filterRun.includes('4'), a.filterRun)
check('「周期任务」组计数 5 = 3 本区 + 2 别区周期标签（季度/周回来了）', !!per && per.count === '5' && per.rows.length === 5, JSON.stringify(per && { count: per.count, rows: per.rows }))
check('季度那个任务回到周期组（别区周期标签不再被 cwd 过滤）', !!per && per.rows.includes('12月交通安全学习会议议程') && per.rows.includes('群报数小程序'), JSON.stringify(per && per.rows))
check('活跃的周期行不重复出现在周期组', !!per && !per.rows.includes('月度会议') && !per.rows.includes('整理ETC发票台账 (1)'), JSON.stringify(per && per.rows))
check('「其他工作区」只剩 3 条普通空闲（活跃/周期已在本区显示，要扣掉）', a.other === '其他工作区 3', a.other)
check('「其他工作区 3」= 点全部后会多出的 3 条普通空闲', a.rows.length === 11, 'rows=' + a.rows.length)

await browser.close()
server.close()
console.log(failed === 0 ? '\n全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
