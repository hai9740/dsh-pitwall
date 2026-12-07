// 皮肤循环：连点菜单里的皮肤项，观察 data-skin 依次变化（带菜单项打印，便于定位）
import { startServer, launch, openBoard, chromium, contextMenu } from './harness.mjs'

const PORT = 8983
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1200,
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
      window.__set(['a1', 'a2'], {
        a1: { id: 'a1', title: '会话一', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
        a2: { id: 'a2', title: '会话二', cwd: 'Documents/车辆管理工作', updatedAt: now - 120000, blank: false, origin: 'user' },
      }, new Map())
    })
  },
})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const skinOf = () => page.evaluate(() => {
  const el = document.querySelector('[data-skin]')
  return el ? el.getAttribute('data-skin') : null
})

const dumpMenu = () => page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('button'), (b) => b.textContent.trim()).filter((t) => t.length > 0 && t.length < 24).slice(0, 14))

async function clickSkinItem() {
  const head = page.locator('.dsh-pitwall-head').first()
  await contextMenu(head, { timeout: 4000 })
  await page.waitForTimeout(300)
  const labels = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-menu button'), (b) => b.textContent.trim()))
  const clicked = await page.evaluate(() => {
    const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('皮肤') >= 0)
    if (!b) return null
    b.click()
    return b.textContent.trim()
  })
  await page.waitForTimeout(320)
  return { labels, clicked }
}

const start = await skinOf()
const seq = [start]
const logs = []
for (let i = 0; i < 4; i += 1) {
  const r = await clickSkinItem()
  logs.push(r.clicked)
  seq.push(await skinOf())
}
const saved = await page.evaluate(() => localStorage.getItem('dsh-pitwall:skin'))
const allBtns = await dumpMenu()

console.log('点击项 →', JSON.stringify(logs))
console.log('皮肤序列 →', JSON.stringify(seq), '落盘 =', saved)
if (seq.filter(Boolean).length <= 1) console.log('页面按钮 →', JSON.stringify(allBtns))

check('初始生物仪表', start === 'biotech', String(start))
check('点一次 → 深绿', seq[1] === 'jade', String(seq[1]))
check('点两次 → 赛博', seq[2] === 'cyber', String(seq[2]))
check('点三次 → 原版', seq[3] === 'none' || seq[3] === null, String(seq[3]))
check('点四次回生物仪表', seq[4] === 'biotech', String(seq[4]))
check('落盘正确', saved === 'biotech', String(saved))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n皮肤循环全部正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
