// R198 — 对标其它 harness 的会话列表：多词 AND 搜索 + 命中多词高亮 + PageUp/PageDown 整屏翻页
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9068
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
const ids = []
for (let i = 0; i < 30; i += 1) {
  const id = 'R198' + i
  ids.push(id)
  const title = i === 0 ? '周报 车辆 调度报告' : (i === 1 ? '周报 财务' : (i === 2 ? '车辆 维修' : '普通会话 ' + i))
  sessions[id] = { total: 500, failed: false, plan: false, ctx: null, todos: null, events: null,
    title, model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', phase: 'idle' }
  byId[id] = { id, title, cwd: 'D:/x', updatedAt: now - (i + 1) * 60e3, blank: false, origin: 'user' }
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1500, hour: 14,
  context: { viewport: { width: 760, height: 520 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})

const rowTitles = () => page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')).map((e) => e.textContent.trim()))

// ① 多词 AND：单个词「周报」命中 2 条，「车辆」命中 2 条；两个词一起只命中 1 条。
await page.locator('.dsh-pitwall-search input').fill('周报')
await page.waitForTimeout(300)
const one = await rowTitles()
check('单词搜索：周报命中 2 条', one.length === 2 && one.some((x) => x.indexOf('周报 车辆 调度报告') >= 0), JSON.stringify(one))
await page.locator('.dsh-pitwall-search input').fill('周报 车辆')
await page.waitForTimeout(300)
const both = await rowTitles()
check('多词 AND：周报 车辆只命中同一条都有的行', both.length === 1 && both[0].indexOf('周报 车辆 调度报告') >= 0, JSON.stringify(both))
const marks = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-hit')).map((e) => e.textContent))
check('多词都被高亮（两个词各一个 mark）', marks.includes('周报') && marks.includes('车辆'), JSON.stringify(marks))

// ② PageUp/PageDown：整屏翻页，焦点落到移动后的行；PageUp 回第一行。
await page.locator('.dsh-pitwall-search input').fill('')
await page.waitForTimeout(300)
await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur() })
let reachedRow = false
for (let i = 0; i < 20; i += 1) {
  await page.keyboard.press('Tab')
  const onRow = await page.evaluate(() => !!(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('dsh-pitwall-row')))
  if (onRow) { reachedRow = true; break }
}
check('Tab 进入列表首行', reachedRow)
const before = await page.evaluate(() => {
  const row = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.dsh-pitwall-row') : null
  const all = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  return { index: all.indexOf(row), top: document.querySelector('.dsh-pitwall-body') ? document.querySelector('.dsh-pitwall-body').scrollTop : -1 }
})
await page.keyboard.press('PageDown')
await page.waitForTimeout(200)
const after = await page.evaluate(() => {
  const row = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.dsh-pitwall-row') : null
  const all = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
  return { index: all.indexOf(row), top: document.querySelector('.dsh-pitwall-body') ? document.querySelector('.dsh-pitwall-body').scrollTop : -1, text: document.activeElement ? document.activeElement.textContent.slice(0, 30) : '' }
})
check('PageDown 整屏翻页到后面的行（不是只走 1 行）', after.index > before.index + 1, JSON.stringify({ before, after }))
check('PageDown 滚了列表容器', after.top > before.top, JSON.stringify({ before: before.top, after: after.top }))
await page.keyboard.press('PageUp')
await page.waitForTimeout(200)
const back = await page.evaluate(() => {
  const row = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.dsh-pitwall-row') : null
  return Array.from(document.querySelectorAll('.dsh-pitwall-row')).indexOf(row)
})
check('PageUp 回到第一行', back === 0, String(back))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
