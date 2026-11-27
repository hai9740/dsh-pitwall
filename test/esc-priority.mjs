// Esc 优先级：浮层开着时先关浮层且不收起；浮层关了再按才收起成窄条
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8986
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(0) }

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1000,
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'full')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 10 }))
      const now = Date.now()
      window.__set(['e1', 'e2'], {
        e1: { id: 'e1', title: '会话一', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
        e2: { id: 'e2', title: '会话二', cwd: 'Documents/车辆管理工作', updatedAt: now - 120000, blank: false, origin: 'user' },
      }, new Map())
    })
  },
})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const state = () => page.evaluate(() => ({
  keys: document.querySelectorAll('.dsh-pitwall-keys-row').length,
  rail: !!document.querySelector('.dsh-pitwall-rail'),
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  expanded: localStorage.getItem('dsh-pitwall:expanded'),
}))

const s0 = await state()
await page.keyboard.press('Shift+Slash')
await page.waitForTimeout(350)
const s1 = await state()
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
const s2 = await state()
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
const s3 = await state()

console.log('初始 →', JSON.stringify(s0))
console.log('按 ? →', JSON.stringify(s1))
console.log('Esc① →', JSON.stringify(s2))
console.log('Esc② →', JSON.stringify(s3))

check('初始：浮层关、卡片展开', s0.keys === 0 && s0.expanded === '1', JSON.stringify(s0))
check('按 ? 浮层出现（8 行）', s1.keys === 8, String(s1.keys))
check('Esc① 只关浮层', s2.keys === 0 && s2.expanded === '1', JSON.stringify(s2))
check('Esc① 后还在展开态（有行）', s2.rows > 0, String(s2.rows))
check('Esc② 收起（expanded 落盘为 0）', s3.expanded === '0', JSON.stringify(s3))
check('收起后窄条还在', s3.rail === true, JSON.stringify(s3))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\nEsc 优先级正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
