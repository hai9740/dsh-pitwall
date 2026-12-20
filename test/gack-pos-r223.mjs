// R223 — 「一键已完成」按钮归位：和「✦ 已达成」组头同一行、靠右
// 先生：按钮位置不对 → 原来它是组头下方单独一行（多 17px、像另一条按钮）；
// 现在用负 margin 把同一颗 button 提回组头那一行、右对齐（不包 wrapper、不改 DOM 结构、不加节点）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9175
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('R223 gack 负 margin 拉回组头同行 + 右对齐', SRC.includes('.${PREFIX}-gack{all:unset;box-sizing:border-box;display:block;width:max-content;margin:-19px 8px 1px auto;'))

const now = Date.now()
const ids = ['d1', 'd2', 'd3', 'i1']
const byId = {}
const sessions = {}
for (let i = 0; i < ids.length; i += 1) {
  const id = ids[i]
  byId[id] = { id, title: 'R223 位置测试 ' + i, cwd: 'D:/x', updatedAt: now - (i + 5) * 60000, origin: 'user' }
  sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
}
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 500, hour: 14,
  context: { viewport: { width: 760, height: 700 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', skin: 'biotech', fx: 'full', 'fx-manual': '1', filter: 'all', showall: '1', hinted: '1', width: 'full' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['d1', { completionUnread: true }], ['d2', { completionUnread: true }], ['d3', { completionUnread: true }]])), { ids, byId })
  },
})
await page.waitForTimeout(500)

const m = await page.evaluate(() => {
  const g = document.querySelector('.dsh-pitwall-group[data-phase="done"]')
  const a = document.querySelector('.dsh-pitwall-gack')
  const gl = g.querySelector('.dsh-pitwall-glabel')
  const rb = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height } }
  const nextRow = document.querySelector('.dsh-pitwall-row')
  return { g: rb(g), a: rb(a), gl: rb(gl), nextTop: nextRow ? rb(nextRow).top : null }
})
check('R223 按钮与组头同一行（垂直中心落在组头 19px 带内）', m.a.top >= m.g.top - 1 && m.a.bottom <= m.g.bottom + 1, JSON.stringify(m))
check('R223 按钮靠右（右缘对齐组头右 padding 内）', m.a.right >= m.g.right - 10 && m.a.left > m.g.left + m.g.w / 2, JSON.stringify({ a: m.a, g: m.g }))
check('R223 不压「已达成」文字（gack.left ≥ glabel.right + 2）', m.a.left >= m.gl.right + 2, JSON.stringify({ al: m.a.left, gr: m.gl.right }))
check('R223 组头行没有变高（仍 ≤20px）', m.g.h <= 20, 'h=' + m.g.h)
check('R223 下一行照常从组头后面开始（没有多出一行空白）', m.nextTop !== null && m.nextTop <= m.g.bottom + 8 && m.nextTop >= m.g.bottom - 3, JSON.stringify({ next: m.nextTop, gb: m.g.bottom }))

// 原位还能点（移动没有破坏事件）
await page.evaluate(() => document.querySelector('.dsh-pitwall-gack').click())
await page.waitForTimeout(250)
const after = await page.evaluate(() => ({ doneGroup: !!document.querySelector('.dsh-pitwall-group[data-phase="done"]'), gack: document.querySelectorAll('.dsh-pitwall-gack').length }))
check('R223 移位后点一下仍能清空已达成组', after.doneGroup === false && after.gack === 0, JSON.stringify(after))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
