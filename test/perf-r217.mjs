// R217 — 满宽列表里大量「紧凑行」不再参与每次整页样式重算（content-visibility:auto）
//
// 实测（61715 活宿主，R216 之后）：整页样式重算（html 类切换强制）224.5ms → 注入
// `.dsh-pitwall-row{content-visibility:auto;contain-intrinsic-size:auto 14px}` 后 129.7ms（−42%）。
// 真实页面是 deepseek 皮肤 + 紧凑行：无子会话按钮 19.6px、有 kidbtn 22px（254 行里 207 / 33 / 14 个 44）。
// R217：只给 `[data-compact="1"]` 的紧凑行开 content-visibility:auto；fallback 是**内容盒**尺寸
// （行 border-box 19.6/22 − 上下 padding 2 − border 2 = 15.6 / 18；Chrome 的 contain-intrinsic-size 指 content box），
// 非紧凑行（在跑/等我/今日行，44px）不动。行元素仍在 DOM 里（全量列表口径不变），只是离屏内容跳过样式/布局。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9164
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

// ── ① 源码形状 ───────────────────────────────────────────────
check('R217 紧凑行开了 content-visibility:auto + contain-intrinsic-size:auto 15.6px',
  SRC.includes('.${PREFIX}-row[data-compact="1"]{content-visibility:auto;contain-intrinsic-size:auto 15.6px}'))
check('R217 有 kidbtn 的紧凑行用 18px 的 fallback（不再靠 :has()，用 data-kids 属性）',
  SRC.includes('.${PREFIX}-row[data-compact="1"][data-kids="1"]{contain-intrinsic-size:auto 18px}'))
check('R217 行元素带 data-kids 属性（onToggleKids 可用且 subCounts.total>0）', SRC.includes("'data-kids': (onToggleKids !== null"))
check('R217 没有给非紧凑行（在跑/等我/今日）开 content-visibility', !SRC.includes('.${PREFIX}-row{content-visibility'))

// ── ② 运行时：80 条「非今日」的旧会话 → 全是紧凑行 ─────────────
const now = Date.now()
const ids = []; const byId = {}; const sessions = {}
for (let i = 0; i < 80; i += 1) {
  const id = 'c' + i
  ids.push(id)
  byId[id] = { id, title: 'R217 旧会话 ' + i + ' 一个比较长的标题用来测试紧凑行', cwd: 'D:/x', updatedAt: now - (i + 5) * 86400000, origin: 'user' }
  sessions[id] = { total: 1000 + i, ctx: null, todos: null, events: null, phase: 'idle' }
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
await page.waitForTimeout(700)

const on = await page.evaluate(() => {
  const body = document.querySelector('.dsh-pitwall-body')
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  const cs = getComputedStyle(rows[0])
  return { rows: rows.length, compact: rows[0].getAttribute('data-compact'), cv: cs.contentVisibility, ci: cs.containIntrinsicSize,
    h0: +rows[0].getBoundingClientRect().height.toFixed(2), sh: body.scrollHeight, kids: document.querySelectorAll('.dsh-pitwall-row[data-kids="1"]').length }
})
check('R217 夹具：80 条旧会话全都画出来，且是紧凑行', on.rows === 80 && on.compact === '1', JSON.stringify({ rows: on.rows, compact: on.compact }))
check('R217 运行时：紧凑行 content-visibility=auto、contain-intrinsic-size: auto 19.6px', on.cv === 'auto' && on.ci.includes('15.6px'), JSON.stringify({ cv: on.cv, ci: on.ci }))
check('R217 紧凑行高度在正常范围（18~21px）', on.h0 >= 18 && on.h0 <= 21, 'h0=' + on.h0)

await page.evaluate(() => { const st = document.createElement('style'); st.id = 'cvoff'; st.textContent = '.dsh-pitwall-row{content-visibility:visible!important;contain-intrinsic-size:none!important}'; document.head.appendChild(st) })
await page.waitForTimeout(400)
const off = await page.evaluate(() => ({ sh: document.querySelector('.dsh-pitwall-body').scrollHeight, rows: document.querySelectorAll('.dsh-pitwall-row').length, h0: +document.querySelector('.dsh-pitwall-row').getBoundingClientRect().height.toFixed(2) }))
check('R217 开/关 CV 的 scrollHeight 一样（fallback 尺寸精确，不把滚动条搞乱）', off.sh === on.sh, JSON.stringify({ on: on.sh, off: off.sh }))
check('R217 全量列表口径没变：DOM 里仍是 80 行', off.rows === 80, 'rows=' + off.rows)

await page.evaluate(() => { const st = document.getElementById('cvoff'); if (st) st.remove() })
await page.waitForTimeout(300)
const back = await page.evaluate(() => ({ cv: getComputedStyle(document.querySelector('.dsh-pitwall-row')).contentVisibility }))
check('R217 去掉覆盖样式后回到 content-visibility:auto', back.cv === 'auto', JSON.stringify(back))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
