// 小窗截图：收起态方点 + 悬停预览（用 mouse.move 绕开隐藏卡片的指针拦截）
import { startServer, launch, openBoard, chromium } from '../test/harness.mjs'

const PORT = 8997
const OUT = 'E:/工作DSH/_scratch/pitwall-jitter-20261120/rail'
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(0) }

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 900,
  context: { deviceScaleFactor: 3 },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 40 }))
      const now = Date.now()
      window.__set(['w1', 'd1', 'd2', 'r1', 'x1'], {
        w1: { id: 'w1', title: '等我批的台账', cwd: 'Documents/车辆', updatedAt: now - 60000, blank: false, origin: 'user' },
        d1: { id: 'd1', title: '完成未读-检查报告', cwd: 'Documents/安全', updatedAt: now - 600000, blank: false, origin: 'user' },
        d2: { id: 'd2', title: '完成未读-数据核对', cwd: 'Documents/安全', updatedAt: now - 700000, blank: false, origin: 'user' },
        r1: { id: 'r1', title: '在跑的一条', cwd: 'Documents/车辆', updatedAt: now - 5000, blank: false, origin: 'user' },
        x1: { id: 'x1', title: '更早的一条', cwd: 'Documents/车辆', updatedAt: now - 900000, blank: false, origin: 'user' },
      }, new Map([
        ['w1', { pendingInteraction: { kind: 'approval' } }],
        ['d1', { completionUnread: true }],
        ['d2', { completionUnread: true }],
        ['r1', { running: true }],
      ]))
    })
  },
})

// 收起态卡片 opacity:0 仍会盖住截图，先把它移出渲染
await page.evaluate(() => { const c = document.querySelector('.dsh-pitwall-card'); if (c) c.style.display = 'none' })
const rail = await page.$('.dsh-pitwall-rail')
if (rail) {
  const rb = await rail.boundingBox()
  if (rb) await page.screenshot({ path: OUT + '-collapsed.png', clip: { x: rb.x - 4, y: rb.y - 4, width: rb.width + 8, height: rb.height + 8 } })
  const bb = await rail.boundingBox()
  if (bb) {
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
    await page.waitForTimeout(700)
    await page.screenshot({ path: OUT + '-hover.png', clip: { x: Math.max(0, bb.x - 6), y: Math.max(0, bb.y - 10), width: 430, height: Math.min(760, bb.height + 20) } })
  }
}
const dots = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-raildot'), (b) => b.getAttribute('data-phase') + ':' + b.getAttribute('title')))
console.log('方点 →', JSON.stringify(dots))

await ctx.close()
await browser.close()
server.close()
console.log('截图 → ' + OUT + '-collapsed.png / -hover.png')
