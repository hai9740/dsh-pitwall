// R203 — 全场景性能：无存储时默认 lite 档 + lite 档停掉最贵的 dot 循环动画
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9125
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {
  'S-RUN': { total: 100, title: '在跑', phase: 'run', cwd: 'D:/x' },
  'S-IDLE': { total: 100, title: '空闲', phase: 'idle', cwd: 'D:/x' },
}
const byId = {
  'S-RUN': { id: 'S-RUN', title: '在跑', cwd: 'D:/x', updatedAt: now - 60e3, origin: 'user' },
  'S-IDLE': { id: 'S-IDLE', title: '空闲', cwd: 'D:/x', updatedAt: now - 120e3, origin: 'user' },
}
const status = { 'S-RUN': { running: true }, 'S-IDLE': {} }

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1200,
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'deepseek')
      localStorage.setItem('dsh-pitwall:filter', 'all')
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))),
      { ids: Object.keys(byId), byId, status })
  },
})
await page.waitForTimeout(800)

const got = await page.evaluate(() => ({
  fx: document.querySelector('.dsh-pitwall-node').getAttribute('data-fx'),
  names: [...new Set(document.getAnimations().map((a) => a.animationName).filter(Boolean))],
  n: document.getAnimations().length,
}))
check('无存储时默认档是 lite', got.fx === 'lite', got.fx)
check('lite 档不再挂 dot 最贵循环（dotcore / bio-blink-soft）',
  !got.names.includes('dsh-pitwall-dotcore') && !got.names.includes('bio-blink-soft'), JSON.stringify(got.names.slice(0, 20)))
check('lite 档仍有基础动效（不是全静）', got.names.length > 0 && got.names.includes('dsh-pitwall-breathe'), JSON.stringify(got.names.slice(0, 20)))
check('lite 档动画数 ≤ 14', got.n <= 14, 'n=' + got.n)

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
