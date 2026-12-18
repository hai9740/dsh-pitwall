// R219 — 看板行补上「默认会话列表那种时间」（相对时间）
//
// 先生：没有默认会话列表的那种时间，请加上。
// DSH 默认会话列表每行的最右边有一个相对时间（时间戳）：刚刚 / N分钟 / N小时 / N天 …
// 看板行原来只有 aria-label 里有时间，屏幕上没有。
// 改：Row 在 token 后面加一个 .dsh-pitwall-time 的 span，文案用既有的 row.time
// （timeLabel：刚刚 / N 分钟前 / N 小时前 / N 天前）；悬停 title 给精确时间。
// 30 秒的时间滴答本来就在，相对时间会自己走。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9167
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

// ── ① 源码形状 ───────────────────────────────────────────────
check('R219 有 .dsh-pitwall-time 的样式', SRC.includes('.${PREFIX}-time{'))
check('R219 Row 渲染 .dsh-pitwall-time 的 span 且文案用 row.time', /PREFIX \+ '-time'[^\n]*row\.time\)/.test(SRC))
check('R219 时间 span 在标题行 -ttlrow 里（不占副标题的宽度）', SRC.includes("row.time !== '' ? h('span', { className: PREFIX + '-time'") && !SRC.includes(": null), row.time !== '' ? h('span'"))
check('R219 时间 span 带精确时间的 title（timeTip）', SRC.includes("t('timeTip')") && SRC.includes("timeTip: '最后更新'"))
check('R219 30 秒时间滴答还在（相对时间自己走）', SRC.includes('setTick((n) => n + 1), 30000)'))

// ── ② 运行时：四个时间档 ────────────────────────────────────
const now = Date.now()
const ids = ['t0', 't1', 't2', 't3']
const byId = {}
const sessions = {}
const ages = [30 * 1000, 5 * 60 * 1000, 2 * 3600 * 1000, 3 * 24 * 3600 * 1000]
for (let i = 0; i < ids.length; i += 1) {
  const id = ids[i]
  ids[i] = id
  byId[id] = { id, title: 'R219 时间测试 ' + i, cwd: 'D:/x', updatedAt: now - ages[i], origin: 'user' }
  sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
}
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 700, hour: 14,
  context: { viewport: { width: 760, height: 900 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', skin: 'none', fx: 'lite', filter: 'all' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})
await page.waitForTimeout(500)

const r = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  return rows.map((x) => {
    const el = x.querySelector('.dsh-pitwall-time')
    const prev = el ? el.previousElementSibling : null
    const tr = el ? el.closest('.dsh-pitwall-ttlrow') : null
    return { id: x.getAttribute('data-rowid'), text: el ? el.textContent : null, title: el ? el.getAttribute('title') : null,
      prevCls: prev ? String(prev.className) : null, inRow: !!tr, compact: x.getAttribute('data-compact'), w: el ? Math.round(el.getBoundingClientRect().width) : -1,
      h: Math.round(x.getBoundingClientRect().height * 10) / 10 }
  })
})
const byText = Object.fromEntries(r.map((x) => [x.id, x.text]))
check('R219 四档时间都对（刚刚 / 5 分钟前 / 2 小时前 / 3 天前）',
  byText.t0 === '刚刚' && byText.t1 === '5 分钟前' && byText.t2 === '2 小时前' && byText.t3 === '3 天前', JSON.stringify(byText))
check('R219 每行都有 .dsh-pitwall-time（4/4）', r.length === 4 && r.every((x) => x.text !== null), JSON.stringify(r.map((x) => x.text)))
check('R219 时间 span 在 -ttlrow 里，紧挨 -ttl / -ptag 之后', r.every((x) => x.inRow && x.prevCls !== null && /dsh-pitwall-(ttl|ptag)/.test(x.prevCls)), JSON.stringify(r.map((x) => x.prevCls)))
check('R219 时间 span 的 title 有精确时间字样（最后更新）', r.every((x) => x.title !== null && x.title.indexOf('最后更新') === 0), JSON.stringify(r.map((x) => x.title)))
check('R219 紧凑行也有时间（不是只有宽屏才有）', r.some((x) => x.compact === '1') && r.filter((x) => x.compact === '1').every((x) => x.text !== null), JSON.stringify(r.map((x) => x.compact + ':' + x.text)))
check('R219 时间 span 不撑高行（行高还是 44 / 紧凑行 19.6 左右）', r.every((x) => x.h <= 45), JSON.stringify(r.map((x) => x.h)))

// aria-label 里本来就有时间（不能因为加了可见 span 就丢）
const lab = await page.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-row')].map((x) => x.getAttribute('aria-label')))
check('R219 aria-label 仍带时间（不重复喊两遍）', lab.every((s) => /刚刚|分钟前|小时前|天前/.test(s)), JSON.stringify(lab.map((s) => s.slice(0, 60))))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
