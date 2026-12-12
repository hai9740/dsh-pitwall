/** 第177轮产品评审：首次安装零会话不能直接 return null，要有一张空态卡。 */
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9005
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const server = await startServer(PORT, { sessions: {} })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 720, height: 900 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate(() => window.__set([], {}, new Map()))
  },
})
await page.waitForTimeout(800)
const r = await page.evaluate(() => {
  const empty = document.querySelector('.dsh-pitwall-empty')
  const card = document.querySelector('.dsh-pitwall-card')
  const rail = document.querySelector('.dsh-pitwall-rail')
  return { hasCard: card !== null, cardW: card ? card.getBoundingClientRect().width : 0, railW: rail ? rail.getBoundingClientRect().width : 0, text: empty ? empty.textContent : '' }
})
check('零会话时看板卡片仍然渲染（不再 return null）', r.hasCard, '')
check('零会话显示「这里还很安静」空态', /这里还很安静/.test(r.text), r.text)
check('首次安装没按过展开，也直接看得到空态卡（卡宽 > 200px）', r.hasCard && r.cardW > 200, 'cardW=' + r.cardW + ' railW=' + r.railW)
console.log(failed === 0 ? '\n零会话空态 2 条全过 ✅' : '\n有 ' + failed + ' 条没过')
await browser.close(); await server.close(); process.exit(failed === 0 ? 0 : 1)

