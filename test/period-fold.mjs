// 周期任务单独成组、可折叠（第 170 轮）
//
// 先生的诉求：「周期性对话任务应该有单独的分组折叠」。
// 这里守四件事：
//   ① 默认（按状态）视图里，所有带周期标签的非置顶行集中在一个「周期任务」组；
//   ② 置顶的周期行留在置顶组，不许在周期组重复出现；
//   ③ 点组头能收起/展开，收起后行真的不画、组头计数仍是总条数、状态被记住；
//   ④ 切到「按周期」视图时，仍是六个周期段，不混进这个总组。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8989
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {
  P_WEEK: {
    total: 900, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '每周五周报', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'week', label: '', evidence: '每周五给我出一份周报' },
  },
  P_MONTH: {
    total: 800, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '车辆维修台账', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'month', label: '', evidence: '每月整理维修台账' },
  },
  P_PIN: {
    total: 700, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '置顶的月报', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'month', label: '', evidence: '每月月报' },
  },
  PLAIN: {
    total: 500, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '今天的普通会话', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', period: null,
  },
}
const byId = {
  P_WEEK: { id: 'P_WEEK', title: '每周五周报', cwd: 'D:/x', updatedAt: now - 20 * 60e3, blank: false, origin: 'user' },
  P_MONTH: { id: 'P_MONTH', title: '车辆维修台账', cwd: 'D:/x', updatedAt: now - 26 * 3600e3, blank: false, origin: 'user' },
  P_PIN: { id: 'P_PIN', title: '置顶的月报', cwd: 'D:/x', updatedAt: now - 27 * 3600e3, blank: false, origin: 'user' },
  PLAIN: { id: 'PLAIN', title: '今天的普通会话', cwd: 'D:/x', updatedAt: now - 5 * 60e3, blank: false, origin: 'user' },
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1500, hour: 14,
  context: { viewport: { width: 720, height: 980 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      localStorage.setItem('dsh-pitwall:pinned', JSON.stringify(['P_PIN']))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: Object.keys(byId), byId })
  },
})

await page.waitForTimeout(900)

const snapshot = () => page.evaluate(() => {
  const groups = Array.from(document.querySelectorAll('.dsh-pitwall-group')).map((g) => ({
    phase: g.getAttribute('data-phase'),
    period: g.getAttribute('data-period'),
    text: g.textContent,
    fold: g.getAttribute('data-fold'),
    collapsed: g.getAttribute('data-collapsed'),
    ariaExpanded: g.getAttribute('aria-expanded'),
    ariaLabel: g.getAttribute('aria-label'),
    top: g.getBoundingClientRect().top,
    h: g.getBoundingClientRect().height,
  }))
  const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row')).map((r) => {
    const t = r.querySelector('.dsh-pitwall-ttl')
    return { title: t ? t.textContent : '', top: r.getBoundingClientRect().top }
  })
  return {
    groups,
    rows,
    stored: localStorage.getItem('dsh-pitwall:period-group'),
  }
})

const first = await snapshot()
const pg = first.groups.find((g) => g.phase === 'periodic')
const pinnedGroup = first.groups.find((g) => g.phase === 'pinned')
const rowTitles = first.rows.map((r) => r.title)
const rowsInGroup = (phase) => {
  const i = first.groups.findIndex((x) => x.phase === phase)
  if (i < 0) return []
  const g = first.groups[i]
  const next = first.groups.slice(i + 1).find((x) => x.top > g.top)
  const bottom = next ? next.top : Number.MAX_SAFE_INTEGER
  return first.rows.filter((r) => r.top >= g.top + g.h - 0.5 && r.top < bottom).map((r) => r.title)
}
const periodicRows = rowsInGroup('periodic')

check('默认视图出现「周期任务」组', pg !== undefined && /周期任务/.test(pg.text), pg ? pg.text : 'NOGROUP')
check('周期组计数是 2（置顶那条不重复算）', pg !== undefined && /2/.test(pg.text), pg ? pg.text : 'NOGROUP')
check('周期组是可折叠控件', pg !== undefined && pg.fold === '1' && pg.ariaExpanded === 'true', pg ? `fold=${pg.fold} aria=${pg.ariaExpanded}` : 'NOGROUP')
check('组头读屏名带条数', pg !== undefined && /周期任务/.test(pg.ariaLabel || '') && /2/.test(pg.ariaLabel || ''), pg ? pg.ariaLabel : 'NOGROUP')
check('周期行都在这个组里', periodicRows.includes('每周五周报') && periodicRows.includes('车辆维修台账'), periodicRows.join(' / ') || 'EMPTY')
check('普通会话不在周期组里', !periodicRows.includes('今天的普通会话'), periodicRows.join(' / ') || 'EMPTY')
check('置顶的周期行只出现在置顶组', pinnedGroup !== undefined && rowsInGroup('pinned').includes('置顶的月报') && !periodicRows.includes('置顶的月报'), pinnedGroup ? rowsInGroup('pinned').join(' / ') : 'NOGROUP')
check('组头顺序：置顶在周期任务之前', pinnedGroup !== undefined && pg !== undefined && pinnedGroup.top < pg.top, pinnedGroup && pg ? `${Math.round(pinnedGroup.top)} < ${Math.round(pg.top)}` : 'NA')

// 点一下组头 → 收起
await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(260)
const folded = await snapshot()
const pg2 = folded.groups.find((g) => g.phase === 'periodic')
const foldedTitles = folded.rows.map((r) => r.title)
check('点击后收起：两条周期行不再画', pg2 !== undefined && !foldedTitles.includes('每周五周报') && !foldedTitles.includes('车辆维修台账'), foldedTitles.join(' / ') || 'EMPTY')
check('收起后组头还在、计数仍是 2', pg2 !== undefined && /周期任务/.test(pg2.text) && /2/.test(pg2.text), pg2 ? pg2.text : 'NOGROUP')
check('收起后 aria-expanded=false', pg2 !== undefined && pg2.ariaExpanded === 'false' && pg2.collapsed === '1', pg2 ? `aria=${pg2.ariaExpanded} data=${pg2.collapsed}` : 'NOGROUP')
check('收起状态写入 localStorage', folded.stored === '1', String(folded.stored))

// 再点一下 → 展开
await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(260)
const unfolded = await snapshot()
const pg3 = unfolded.groups.find((g) => g.phase === 'periodic')
const unfoldedTitles = unfolded.rows.map((r) => r.title)
check('再点展开：周期行回来', pg3 !== undefined && unfoldedTitles.includes('每周五周报') && unfoldedTitles.includes('车辆维修台账'), unfoldedTitles.join(' / ') || 'EMPTY')
check('展开状态写回 0', unfolded.stored === '0', String(unfolded.stored))

// 键盘：聚焦组头按 Enter 也能收
await page.locator('.dsh-pitwall-group[data-phase="periodic"]').focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(260)
const kb = await snapshot()
check('键盘 Enter 也能折叠', kb.groups.find((g) => g.phase === 'periodic') !== undefined && kb.groups.find((g) => g.phase === 'periodic').ariaExpanded === 'false', 'aria=' + (kb.groups.find((g) => g.phase === 'periodic') || {}).ariaExpanded)

// 切「按周期」视图：应回到六段周期分组，不出现总组
await page.locator('.dsh-pitwall-pv').click()
await page.waitForTimeout(500)
const pv = await snapshot()
const pvPeriods = pv.groups.filter((g) => g.period !== null).map((g) => g.period)
check('按周期视图没有「周期任务」总组', !pv.groups.some((g) => g.phase === 'periodic'), JSON.stringify(pv.groups.map((g) => g.phase || g.period)))
check('按周期视图仍是周期段', pvPeriods.length >= 2 && pvPeriods.includes('week') && pvPeriods.includes('month'), pvPeriods.join(',') || 'NONE')

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n周期任务分组折叠 17 条全过 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
