// R204 — 普通视图不能再被 MAX_ROWS_MORE=40 封顶：120 条会话连点「另有 N · 展开」要能显示全部。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9126
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const now = Date.now()
const sessions = {}
const byId = {}
const ids = []
for (let i = 0; i < 120; i += 1) {
  const id = 'SA' + String(i).padStart(3, '0')
  ids.push(id)
  sessions[id] = { total: 500, failed: false, plan: false, ctx: null, todos: null, events: null, title: '全部会话 ' + i, model: { provider: 'p', model: 'm' }, cwd: 'D:/x', phase: 'idle' }
  byId[id] = { id, title: '全部会话 ' + i, cwd: 'D:/x', updatedAt: now - i * 60e3, blank: false, origin: 'user' }
}
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 760, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all' })) localStorage.setItem('dsh-pitwall:' + k, v)
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})
await page.waitForTimeout(800)

const snap = () => page.evaluate(() => ({
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  more: Array.from(document.querySelectorAll('.dsh-pitwall-more')).map((b) => b.textContent.trim()).join(' | '),
}))
const s0 = await snap()
check('默认只画一屏 14 行', s0.rows === 14, `rows=${s0.rows}`)
check('底栏显示「另有 106 · 展开」', /另有\s*106/.test(s0.more), s0.more)

const clickMore = async () => {
  const ok = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('.dsh-pitwall-more')).find((x) => x.textContent.includes('另有'))
    if (!b) return false
    b.click()
    return true
  })
  await page.waitForTimeout(120)
  return ok
}
await clickMore()
const s1 = await snap()
check('第一次「展开」多画一批（14→24）', s1.rows === 24, `rows=${s1.rows}`)
for (let i = 0; i < 2; i += 1) await clickMore()
const s3 = await snap()
check('连续展开越过旧 40 行封顶（>40）', s3.rows > 40, `rows=${s3.rows}`)

for (let i = 0; i < 20; i += 1) {
  const more = await clickMore()
  if (!more) break
}
const sf = await snap()
check('一直点「展开」最终显示全部 120 条会话', sf.rows === 120, `rows=${sf.rows}`)
check('显示全部后不再有「另有 N · 展开」死按钮', !/另有/.test(sf.more), sf.more)

await browser.close()
server.close()
console.log(failed === 0 ? '\n全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
