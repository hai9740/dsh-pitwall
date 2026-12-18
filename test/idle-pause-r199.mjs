// R199 — 静置休眠：60 秒无输入后暂停本插件全部 CSS 动画，任意输入立刻唤醒（不重渲染）
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9069
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const ids = ['i1', 'i2', 'i3']
const byId = {}
const sessions = {}
for (let i = 0; i < ids.length; i += 1) {
  const id = ids[i]
  byId[id] = { id, title: '静置测试 ' + i, cwd: 'D:/x', updatedAt: now - i * 60000, origin: 'user' }
  sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: i === 0 ? 'running' : 'idle' }
}
sessions.i1.running = true

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 300, hour: 14,
  context: { viewport: { width: 760, height: 520 } },
  beforeMount: async (p) => {
    await p.evaluate((arg) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', skin: 'biotech', fx: 'full', 'fx-manual': '1', filter: 'all', demo: 'off' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__PITWALL_IDLE_MS = 600
      window.__set(arg.ids, arg.byId, new Map())
    }, { ids, byId })
  },
})

const snap = () => page.evaluate(() => {
  const all = document.getAnimations()
  const nodes = [...document.querySelectorAll('.dsh-pitwall-node')]
  return {
    // R216：idle 类挂在本插件节点上（不再挂 <html>，避免静置/唤醒各触发一次整页重算样式）
    idle: nodes.length > 0 && nodes.every((n) => n.classList.contains('dsh-pitwall-idle')),
    htmlIdle: document.documentElement.classList.contains('dsh-pitwall-idle'),
    nodes: nodes.length,
    total: all.length,
    paused: all.filter((a) => a.playState === 'paused').length,
    running: all.filter((a) => a.playState === 'running').length,
  }
})

const early = await snap()
check('刚打开还没到静置时间：不挂 idle 类', early.idle === false, JSON.stringify(early))
await page.waitForTimeout(700)
const slept = await snap()
check('静置 600ms（测试值）后挂 dsh-pitwall-idle 类', slept.idle === true, JSON.stringify(slept))
check('R216：idle 类只在 .dsh-pitwall-node 上，<html> 不再带（不触发整页重算）', slept.htmlIdle === false && slept.nodes > 0, JSON.stringify({ nodes: slept.nodes, htmlIdle: slept.htmlIdle }))
check('静置后本插件动画全部 paused 且确实有动画', slept.total > 0 && slept.paused === slept.total && slept.running === 0, JSON.stringify(slept))

await page.mouse.move(5, 5)
await page.waitForTimeout(100)
const woke = await snap()
check('鼠标一动：立刻摘 idle 类，动画恢复 running', woke.idle === false && woke.running > 0, JSON.stringify(woke))

await page.waitForTimeout(700)
const slept2 = await snap()
check('再次静置：又进入 paused', slept2.idle === true && slept2.paused === slept2.total, JSON.stringify(slept2))

await page.keyboard.press('Shift')
await page.waitForTimeout(100)
const woke2 = await snap()
check('按一次键也唤醒', woke2.idle === false && woke2.running > 0, JSON.stringify(woke2))

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
