// 拍「达成」鲸鱼演出：把动画放慢 12 倍，逐相位拍 4 张（真实动画，只是慢放）
import fs from 'node:fs'
import { startServer, launch, openBoard, chromium } from '../test/harness.mjs'

const PORT = 8992  // 鲸鱼演出截图（慢放 12 倍逐相位拍）
const OUT = 'E:/工作DSH/_scratch/pitwall-jitter-20261120/whale'
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(0) }
fs.mkdirSync(OUT, { recursive: true })

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 120,
  context: { deviceScaleFactor: 3 },
  beforeMount: async (p) => {
    await p.addStyleTag({ content: '.dsh-pitwall-body{max-height:none}' })
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'full')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const now = Date.now()
      window.__set(['w1', 'w2', 'w3'], {
        w1: { id: 'w1', title: '台账核对好了', cwd: 'Documents/车辆管理工作', updatedAt: now - 2000, blank: false, origin: 'user' },
        w2: { id: 'w2', title: '检查报告已生成', cwd: 'Documents/安全监督', updatedAt: now - 60000, blank: false, origin: 'user' },
        w3: { id: 'w3', title: '另一条在跑', cwd: 'Documents/车辆管理工作', updatedAt: now - 120000, blank: false, origin: 'user' },
      }, new Map([['w1', { completionUnread: true }], ['w3', { running: true }]]))
    })
  },
})

// 慢放：抓到每个相位
const slowed = await page.evaluate(() => {
  let n = 0
  document.querySelectorAll('.bio-burst i').forEach((el) => {
    if (!el.getAnimations) return
    el.getAnimations().forEach((a) => { a.playbackRate = 0.08; n += 1 })
  })
  return n
})
console.log('慢放动画数 →', slowed)

const row = await page.$('.bio-burst')
for (let i = 1; i <= 4; i += 1) {
  await page.waitForTimeout(i === 1 ? 900 : 1400)
  const box = await page.evaluate(() => {
    const r = document.querySelector('.bio-burst')
    const rowEl = r ? r.closest('.dsh-pitwall-row') : null
    const b = rowEl ? rowEl.getBoundingClientRect() : null
    return b ? { x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4 } : null
  })
  if (box) await page.screenshot({ path: OUT + '/p' + i + '.png', clip: box })
  if (i === 2) await page.screenshot({ path: OUT + '/card.png' })
  const st = await page.evaluate(() => {
    const w = document.querySelector('.b-whale')
    if (!w) return null
    const cs = getComputedStyle(w)
    return { tf: cs.transform, op: cs.opacity }
  })
  console.log('p' + i, JSON.stringify(st))
}
await ctx.close()
await browser.close()
server.close()
console.log('截图 →', OUT)
