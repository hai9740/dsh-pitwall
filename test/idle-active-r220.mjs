// R220 — 有活跃会话（在跑 / 等我 / 失败）时不做静置休眠
//
// 先生「有时候会所有的动画静止的 bug」→ 实测是 R199 的静置休眠：
//   连着 60 秒没有任何 pointermove/pointerdown/keydown/wheel/input，就给 .dsh-pitwall-node
//   挂 dsh-pitwall-idle → 本插件全部 CSS 动画 animation-play-state:paused；任一输入立刻恢复。
// 但「在跑」的会话 60 秒没人动也会睡：那会儿动画就是「它还在动」的信儿，看起来就像卡死。
// R220：activeNow = chipCounts.run + wait + fail > 0 时 → 到点不睡，再等一个 idleMs；
//       activeNow 变化会重跑 idle effect（依赖数组）→ 一有活跃会话立刻醒来、重新计时。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9169
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

// ── ① 源码形状 ───────────────────────────────────────────────
check('R220 activeNow 由 chipCounts 的 run/wait/fail 算', SRC.includes('const activeNow = (chipCounts.run || 0) + (chipCounts.wait || 0) + (chipCounts.fail || 0) > 0'))
check('R220 idle effect 依赖 activeNow（活跃度一变就重跑；R242 追加 standby 跳过待机空转）', SRC.includes('}, [activeNow, standby])'))
check('R220 到点先看 activeNow：真就不睡，再等一个周期', SRC.includes('const sleep = () => { if (activeNow) { timer = window.setTimeout(sleep, idleMs)'))

// ── ② 运行时 ─────────────────────────────────────────────────
const now = Date.now()
const ids = ['a0', 'a1', 'a2']
const byId = {}
const sessions = {}
for (let i = 0; i < ids.length; i += 1) {
  const id = ids[i]
  byId[id] = { id, title: 'R220 活跃休眠 ' + i, cwd: 'D:/x', updatedAt: now - i * 60000, origin: 'user' }
  sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
}
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 300, hour: 14,
  context: { viewport: { width: 760, height: 520 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', skin: 'biotech', fx: 'full', 'fx-manual': '1', filter: 'all', demo: 'off' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__PITWALL_IDLE_MS = 600
    })
    // 一开始：a0 在跑 → 有活跃会话
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['a0', { running: true }]])), { ids, byId })
  },
})
await page.waitForTimeout(300)

const snap = () => page.evaluate(() => {
  const nodes = [...document.querySelectorAll('.dsh-pitwall-node')]
  const all = document.getAnimations()
  // R255：休眠（dsh-pitwall-idle 的 animation-play-state:paused）只作用于 CSS 动画。
  // document.getAnimations() 还会把行重排时 R184 用 el.animate 创建的 FLIP Web Animation 算进来：
  // 它不受 animation-play-state 控制，而且偶发停在 pending（startTime=null/currentTime=0，playState 仍是 running），
  // 于是「休眠时全部 paused」会假红（R254 备份 client 实测 2/8 同样复现，非 R255 引入）。
  // 这里只统计 CSSAnimation / CSSTransition —— 正是休眠语义覆盖的那一类。
  const cssAll = all.filter((a) => a.constructor && /^CSS/.test(a.constructor.name))
  return {
    phases: [...document.querySelectorAll('.dsh-pitwall-row')].map((x) => x.getAttribute('data-phase')),
    idleNodes: nodes.filter((n) => n.classList.contains('dsh-pitwall-idle')).length,
    total: cssAll.length, running: cssAll.filter((a) => a.playState === 'running').length, paused: cssAll.filter((a) => a.playState === 'paused').length,
    // 诊断：非 CSS 的 WAAPI 动画（行 FLIP）单独记，别混进休眠断言
    waapi: all.length - cssAll.length,
  }
})

const s1 = await snap()
check('R220 夹具：a0 在跑（data-phase=run）', s1.phases.filter((p) => p === 'run').length === 1, JSON.stringify(s1.phases))
await page.waitForTimeout(800)
const s2 = await snap()
check('R220 有在跑：过 600ms 也不进休眠（idleNodes=0）', s2.idleNodes === 0, JSON.stringify(s2))
check('R220 有在跑：动画还在跑（running>0）', s2.running > 0, JSON.stringify({ running: s2.running, total: s2.total }))

// 活跃结束 → 全部 idle
await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
await page.waitForTimeout(800)
const s3 = await snap()
check('R220 活跃没了 → 过 600ms 正常进休眠（idleNodes>0）', s3.idleNodes > 0, JSON.stringify(s3))
check('R220 休眠时本插件动画全部 paused', s3.total > 0 && s3.paused === s3.total, JSON.stringify({ total: s3.total, paused: s3.paused, running: s3.running }))

// 休眠中又有新活跃 → 立刻醒（别等下一个输入）
await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['a0', { running: true }]])), { ids, byId })
await page.waitForTimeout(200)
const s4 = await snap()
check('R220 休眠中来了在跑会话 → 立刻醒（idleNodes=0，动画 running）', s4.idleNodes === 0 && s4.running > 0, JSON.stringify(s4))

// 活跃再次结束 → 再进休眠
await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
await page.waitForTimeout(800)
const s5 = await snap()
check('R220 活跃再结束 → 再进休眠', s5.idleNodes > 0 && s5.paused === s5.total, JSON.stringify(s5))

// 普通无活跃（没有 run）时原有休眠行为还在
await page.mouse.move(5, 5)
await page.waitForTimeout(150)
const s6 = await snap()
check('R220 鼠标一动仍立刻唤醒', s6.idleNodes === 0 && s6.running > 0, JSON.stringify(s6))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
