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
// R191：40 条周期会话把 limit 吃满时，普通活跃会话不能被整体藏掉。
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
const activeTitles = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')).map((x) => x.textContent))
check('周期占满时仍先保 3 条普通活跃会话', ['活跃-在跑', '活跃-等我', '活跃-失败'].every((x) => activeTitles.indexOf(x) >= 0), activeTitles.slice(0, 6).join(' / '))

const before = a.rows
await page.locator('.dsh-pitwall-more').first().click()
await page.waitForTimeout(350)
const b = await snap()
check('点「展开」后多画一批，仍不超过总数', b.rows > before && b.rows <= 40, `${before} → ${b.rows}`)

// R204：取消 40 封顶后一路展开到全部 43 行，再点「收起」必须真的回到一屏（R186：以前 periodView 分支对收起免疫）
for (let i = 0; i < 8; i += 1) {
  const cur = await snap()
  if (cur.rows >= 40) break
  // 展开后底栏同时有「收起」和「另有 N · 展开」，两个都带 -more；
  // 必须按文案挑「展开」，否则第二次点的是收起，永远停在 24 条。
  const more = page.locator('.dsh-pitwall-more', { hasText: '展开' }).first()
  if (await more.count() === 0) break
  await more.click()
  await page.waitForTimeout(300)
}
const full = await snap()
check('连续展开能到全部 43 行', full.rows === 43, `rows=${full.rows}`)
await page.locator('.dsh-pitwall-more', { hasText: '收起' }).first().click()
await page.waitForTimeout(350)
const folded = await snap()
check('点「收起」回到一屏，不是按不动的按钮', folded.rows > 0 && folded.rows < 40, `40 → ${folded.rows}`)

// R186：按周期分组视图也必须吃同一份 limit，且「另有 N」能继续展开
await page.locator('.dsh-pitwall-pv').first().click()
await page.waitForTimeout(400)
const pv = await snap()
check('周期视图默认也只画一屏', pv.rows > 0 && pv.rows < 40, `rows=${pv.rows}`)
check('周期视图底栏也有「另有 N · 展开」', /另有\s*\d+/.test(pv.foot), pv.foot)
await page.locator('.dsh-pitwall-more').first().click()
await page.waitForTimeout(350)
const pvMore = await snap()
check('周期视图点「展开」能多画一批', pvMore.rows > pv.rows && pvMore.rows <= 40, `${pv.rows} → ${pvMore.rows}`)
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
console.log(failed === 0 ? '\n周期行 limit 预算与周期视图 11 条全过 ✅' : '\n有 ' + failed + ' 条没过')
await browser.close()
await server.close()
process.exit(failed === 0 ? 0 : 1)
