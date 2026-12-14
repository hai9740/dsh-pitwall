// 周期任务单独成组、可折叠（第 170 轮）
//
// 先生的诉求：「周期性对话任务应该有单独的分组折叠」。
// 这里守四件事：
//   ① 默认（按状态）视图里，所有带周期标签的非置顶行集中在一个「周期任务」组；
//   ② 置顶的周期行留在置顶组，不许在周期组重复出现；
//   ③ 点组头能收起/展开，收起后行真的不画、组头计数仍是总条数、状态被记住；
//   ④ 切到「周期优先」视图时，仍只有一个周期组，置顶组不能被吞掉。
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
  P_DAY: {
    total: 760, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '每天巡检提醒', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'day', label: '', evidence: '每天提醒我巡检' },
  },
  P_QUARTER: {
    total: 740, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '每季对账', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'quarter', label: '', evidence: '每季度对账' },
  },
  P_YEAR: {
    total: 720, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '每年归档', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'year', label: '', evidence: '每年归档一次' },
  },
  P_CUSTOM: {
    total: 710, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '双周例会', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x',
    period: { key: 'custom', label: '双周', evidence: '每两周开一次例会' },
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
  P_DAY: { id: 'P_DAY', title: '每天巡检提醒', cwd: 'D:/x', updatedAt: now - 30 * 60e3, blank: false, origin: 'user' },
  P_QUARTER: { id: 'P_QUARTER', title: '每季对账', cwd: 'D:/x', updatedAt: now - 28 * 3600e3, blank: false, origin: 'user' },
  P_YEAR: { id: 'P_YEAR', title: '每年归档', cwd: 'D:/x', updatedAt: now - 29 * 3600e3, blank: false, origin: 'user' },
  P_CUSTOM: { id: 'P_CUSTOM', title: '双周例会', cwd: 'D:/x', updatedAt: now - 31 * 3600e3, blank: false, origin: 'user' },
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
    count: g.getAttribute('data-count'),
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
    more: Array.from(document.querySelectorAll('.dsh-pitwall-more')).map((b) => b.textContent.trim()),
    stored: localStorage.getItem('dsh-pitwall:period-group'),
    storedPin: localStorage.getItem('dsh-pitwall:pin-group'),
    activeTitle: (() => {
      const a = document.activeElement
      const t = a && a.querySelector ? a.querySelector('.dsh-pitwall-ttl') : null
      return t ? t.textContent : ''
    })(),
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
check('周期组计数是 6（置顶那条不重复算）', pg !== undefined && pg.count === '6', pg ? `data-count=${pg.count} text=${pg.text}` : 'NOGROUP')
check('周期组是可折叠控件', pg !== undefined && pg.fold === '1' && pg.ariaExpanded === 'true', pg ? `fold=${pg.fold} aria=${pg.ariaExpanded}` : 'NOGROUP')
check('组头读屏名带条数', pg !== undefined && /周期任务 6 ·/.test(pg.ariaLabel || ''), pg ? pg.ariaLabel : 'NOGROUP')
check('周期行都在这个组里', ['每周五周报', '车辆维修台账', '每天巡检提醒', '每季对账', '每年归档', '双周例会'].every((x) => periodicRows.includes(x)), periodicRows.join(' / ') || 'EMPTY')
check('普通会话不在周期组里', !periodicRows.includes('今天的普通会话'), periodicRows.join(' / ') || 'EMPTY')
check('置顶的周期行只出现在置顶组', pinnedGroup !== undefined && rowsInGroup('pinned').includes('置顶的月报') && !periodicRows.includes('置顶的月报'), pinnedGroup ? rowsInGroup('pinned').join(' / ') : 'NOGROUP')
check('组头顺序：置顶在周期任务之前', pinnedGroup !== undefined && pg !== undefined && pinnedGroup.top < pg.top, pinnedGroup && pg ? `${Math.round(pinnedGroup.top)} < ${Math.round(pg.top)}` : 'NA')

// 置顶组也能折叠（第 195 轮）：和周期组各自记忆，不许互相带塌
check('置顶组是可折叠控件', pinnedGroup !== undefined && pinnedGroup.fold === '1' && pinnedGroup.ariaExpanded === 'true', pinnedGroup ? `fold=${pinnedGroup.fold} aria=${pinnedGroup.ariaExpanded}` : 'NOGROUP')
check('置顶组读屏名带条数和动作', pinnedGroup !== undefined && /置顶 1 · 收起置顶/.test(pinnedGroup.ariaLabel || ''), pinnedGroup ? pinnedGroup.ariaLabel : 'NOGROUP')
await page.locator('.dsh-pitwall-group[data-phase="pinned"]').click()
await page.waitForTimeout(260)
const pinFolded = await snapshot()
const pinG2 = pinFolded.groups.find((g) => g.phase === 'pinned')
const pgStill = pinFolded.groups.find((g) => g.phase === 'periodic')
check('收起置顶后行不画、计数仍 1', pinG2 !== undefined && pinG2.count === '1' && !pinFolded.rows.some((r) => r.title === '置顶的月报'), pinG2 ? `count=${pinG2.count} rows=${pinFolded.rows.map((r) => r.title).join('/')}` : 'NOGROUP')
check('收起置顶不影响周期组', pgStill !== undefined && pgStill.ariaExpanded === 'true' && pinFolded.rows.some((r) => r.title === '车辆维修台账'), pgStill ? `aria=${pgStill.ariaExpanded}` : 'NOGROUP')
check('置顶折叠状态独立写入 localStorage', pinFolded.storedPin === '1' && pinFolded.stored !== '1', `pin=${pinFolded.storedPin} period=${pinFolded.stored}`)
await page.locator('.dsh-pitwall-group[data-phase="pinned"]').click()
await page.waitForTimeout(260)
const pinUnfolded = await snapshot()
check('再点置顶组展开，行回来', pinUnfolded.rows.some((r) => r.title === '置顶的月报') && pinUnfolded.storedPin === '0', `pin=${pinUnfolded.storedPin}`)
await page.locator('.dsh-pitwall-group[data-phase="pinned"]').focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(260)
const pinKb = await snapshot()
check('键盘 Enter 也能折叠置顶组', pinKb.groups.find((g) => g.phase === 'pinned') !== undefined && pinKb.groups.find((g) => g.phase === 'pinned').ariaExpanded === 'false', 'aria=' + (pinKb.groups.find((g) => g.phase === 'pinned') || {}).ariaExpanded)
await page.keyboard.press('Enter')
await page.waitForTimeout(260)

// 点一下组头 → 收起
await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(260)
const folded = await snapshot()
const pg2 = folded.groups.find((g) => g.phase === 'periodic')
const foldedTitles = folded.rows.map((r) => r.title)
check('点击后收起：六条周期行不再画', pg2 !== undefined && !['每周五周报', '车辆维修台账', '每天巡检提醒', '每季对账', '每年归档', '双周例会'].some((x) => foldedTitles.includes(x)), foldedTitles.join(' / ') || 'EMPTY')
check('收起后组头还在、计数仍是 6', pg2 !== undefined && /周期任务/.test(pg2.text) && pg2.count === '6', pg2 ? `data-count=${pg2.count} text=${pg2.text}` : 'NOGROUP')
check('收起后 aria-expanded=false', pg2 !== undefined && pg2.ariaExpanded === 'false' && pg2.collapsed === '1', pg2 ? `aria=${pg2.ariaExpanded} data=${pg2.collapsed}` : 'NOGROUP')
check('收起状态写入 localStorage', folded.stored === '1', String(folded.stored))
check('收起周期组后底栏不再喊「另有 N」', !folded.more.some((x) => /另有\s*[1-9]/.test(x)), folded.more.join(' / ') || 'NONE')

// 再点一下 → 展开
await page.locator('.dsh-pitwall-group[data-phase="periodic"]').click()
await page.waitForTimeout(260)
const unfolded = await snapshot()
const pg3 = unfolded.groups.find((g) => g.phase === 'periodic')
const unfoldedTitles = unfolded.rows.map((r) => r.title)
check('再点展开：周期行回来', pg3 !== undefined && ['每周五周报', '车辆维修台账', '每天巡检提醒', '每季对账', '每年归档', '双周例会'].every((x) => unfoldedTitles.includes(x)), unfoldedTitles.join(' / ') || 'EMPTY')
check('展开状态写回 0', unfolded.stored === '0', String(unfolded.stored))

// 键盘：聚焦组头按 Enter 也能收
await page.locator('.dsh-pitwall-group[data-phase="periodic"]').focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(260)
const kb = await snapshot()
check('键盘 Enter 也能折叠', kb.groups.find((g) => g.phase === 'periodic') !== undefined && kb.groups.find((g) => g.phase === 'periodic').ariaExpanded === 'false', 'aria=' + (kb.groups.find((g) => g.phase === 'periodic') || {}).ariaExpanded)

// 搜索命中周期行：即使组是收起的，也必须临时展开，不许把搜索结果吞掉
await page.locator('.dsh-pitwall-search input').fill('车辆维修')
await page.waitForTimeout(450)
const searched = await snapshot()
const pgSearch = searched.groups.find((g) => g.phase === 'periodic')
// 第188轮 U5：搜索强制展开期间组头不再可点（role=presentation、无 aria-expanded），
// 但命中的行仍必须显示 —— 这是“临时展开”的新实现方式。
check('搜索命中被折叠组里的行时，组强制展开且组头不可点', pgSearch !== undefined && pgSearch.fold === null && pgSearch.ariaExpanded === null && searched.rows.some((r) => r.title === '车辆维修台账'), pgSearch ? `fold=${pgSearch.fold} aria=${pgSearch.ariaExpanded} rows=${searched.rows.map((r) => r.title).join('/')}` : 'NOGROUP')

// 清空搜索 → 回到用户手动收起的折叠状态
await page.locator('.dsh-pitwall-search input').fill('')
await page.waitForTimeout(450)
const afterSearch = await snapshot()
const pgAfter = afterSearch.groups.find((g) => g.phase === 'periodic')
check('清空搜索后回到手动折叠', pgAfter !== undefined && pgAfter.ariaExpanded === 'false' && !afterSearch.rows.some((r) => r.title === '车辆维修台账'), pgAfter ? `aria=${pgAfter.ariaExpanded}` : 'NOGROUP')

// 键盘 End：导航只能落在画出来的行上，不能穿进被折叠的周期行
await page.locator('.dsh-pitwall-row').first().focus()
await page.keyboard.press('End')
await page.waitForTimeout(220)
const kbEnd = await snapshot()
check('折叠后 End 落在最后一条可见行，不穿隐藏行', kbEnd.activeTitle === '今天的普通会话', `active=${kbEnd.activeTitle || 'NONE'}`)

// 切「周期优先」视图：仍然只有一个周期折叠组，置顶组不能被吞掉
await page.locator('.dsh-pitwall-pv').click()
await page.waitForTimeout(500)
const pv = await snapshot()
const pvPeriodic = pv.groups.find((g) => g.phase === 'periodic')
const pvPinned = pv.groups.find((g) => g.phase === 'pinned')
check('周期优先视图仍只有一个「周期任务」组', pvPeriodic !== undefined && pv.groups.filter((g) => g.phase === 'periodic').length === 1, JSON.stringify(pv.groups.map((g) => g.phase || g.period)))
check('周期优先视图没有六段周期分组', pv.groups.every((g) => g.period === null), JSON.stringify(pv.groups.map((g) => g.phase || g.period)))
check('周期优先视图置顶组还在，且置顶行不重复', pvPinned !== undefined && pv.rows.filter((r) => r.title === '置顶的月报').length === 1 && pvPinned.top < pvPeriodic.top, pvPinned && pvPeriodic ? `pinned=${Math.round(pvPinned.top)} periodic=${Math.round(pvPeriodic.top)}` : 'NOGROUP')

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n周期任务/置顶分组折叠 29 条全过 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
