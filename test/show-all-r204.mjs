// R204 → R209 — 显示全部会话：不再分批「另有 N · 展开」，120 条一次铺出来用滚动条看。
// （R204 当时是取消 40 行封顶；R209 起满宽列表直接全量渲染，滚动条代替「展开」。）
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
  byId[id] = { id, title: '全部会话 ' + i, cwd: 'D:/x', updatedAt: now - i * 200, blank: false, origin: 'user' }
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

const snap = () => page.evaluate(() => {
  const box = document.querySelector('.dsh-pitwall-body')
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  return {
    rows: rows.length,
    more: Array.from(document.querySelectorAll('.dsh-pitwall-more')).map((b) => b.textContent.trim()).join(' | '),
    scrollH: box ? box.scrollHeight : 0,
    clientH: box ? box.clientHeight : 0,
    scrollTop: box ? box.scrollTop : 0,
    last: rows.length > 0 ? rows[rows.length - 1].querySelector('.dsh-pitwall-ttl').textContent.trim() : '',
  }
})
const s0 = await snap()
check('满宽列表一次铺出全部 120 条（不再只画 14 行 / 不用点展开）', s0.rows === 120, `rows=${s0.rows}`)
check('底栏不再有「另有 N · 展开 / 收起」按钮', !/另有/.test(s0.more) && !s0.more.includes('展开'), s0.more)
check('列表区真的可滚：scrollHeight 远大于 clientHeight', s0.scrollH > s0.clientH * 2, `${s0.scrollH} > ${s0.clientH}`)

// 滚到底 → 最后一行进入视口（滚动条真的能看全）
await page.evaluate(() => {
  const box = document.querySelector('.dsh-pitwall-body')
  box.scrollTop = box.scrollHeight
})
// 第一次滚到底会让底栏多出「↑ 回顶」按钮（底栏换行高 16px、body 矮 16px）。
// R276：并发全量下固定 250ms 不够，改为等按钮真的出现，再补滚一次到底。
await page.waitForSelector('.dsh-pitwall-top', { state: 'visible', timeout: 5000 }).catch(() => {})
await page.waitForTimeout(120)
await page.evaluate(() => {
  const box = document.querySelector('.dsh-pitwall-body')
  box.scrollTop = box.scrollHeight
})
// 等布局稳定（回顶按钮换行后 body 变矮）再取样，避免读到滚动过程中的中间态
await page.waitForFunction(() => {
  const box = document.querySelector('.dsh-pitwall-body')
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  if (!box || rows.length === 0) return false
  const last = rows[rows.length - 1]
  const b = box.getBoundingClientRect()
  const r = last.getBoundingClientRect()
  return Math.abs(box.scrollTop + box.clientHeight - box.scrollHeight) <= 2
    && r.bottom <= b.bottom + 2 && r.top >= b.top - 2
}, null, { timeout: 4000 }).catch(() => {})
const s1 = await page.evaluate(() => {
  const box = document.querySelector('.dsh-pitwall-body')
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  const last = rows[rows.length - 1]
  const b = box.getBoundingClientRect()
  const r = last.getBoundingClientRect()
  return { atBottom: Math.abs(box.scrollTop + box.clientHeight - box.scrollHeight) <= 2, lastVisible: r.bottom <= b.bottom + 2 && r.top >= b.top - 2, title: last.querySelector('.dsh-pitwall-ttl').textContent.trim() }
})
check('滚到底：滚到了底、最后一条「全部会话 119」在视口里', s1.atBottom && s1.lastVisible && s1.title === '全部会话 119', JSON.stringify(s1))

await browser.close()
server.close()
console.log(failed === 0 ? '\n全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
