// 右键「复制标题」：剪贴板内容应等于该行标题（不是路径、不是 id）
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8990
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1000,
  context: { permissions: ['clipboard-read', 'clipboard-write'] },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:fx', 'full')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 10 }))
      const now = Date.now()
      window.__set(['c1', 'c2'], {
        c1: { id: 'c1', title: '检查车辆台账', cwd: 'Documents/车辆管理工作', updatedAt: now - 60000, blank: false, origin: 'user' },
        c2: { id: 'c2', title: '整理会议记录', cwd: 'Documents/安全监督', updatedAt: now - 120000, blank: false, origin: 'user' },
      }, new Map())
    })
  },
})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// 先清空剪贴板
await page.evaluate(() => navigator.clipboard.writeText('__EMPTY__').catch(function () {}))

await page.locator('.dsh-pitwall-row').first().click({ button: 'right' })
await page.waitForTimeout(300)
const menuItems = await page.evaluate(() => Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-menu button'), (b) => b.textContent.trim()))
const clicked = await page.evaluate(() => {
  const b = Array.prototype.find.call(document.querySelectorAll('.dsh-pitwall-menu button'), (x) => x.textContent.indexOf('复制') >= 0)
  if (!b) return null
  b.click()
  return b.textContent.trim()
})
await page.waitForTimeout(500)
const clip = await page.evaluate(() => navigator.clipboard.readText().catch(function () { return '(读不到)' }))

console.log('菜单项 →', JSON.stringify(menuItems))
console.log('点击 →', JSON.stringify(clicked))
console.log('剪贴板 →', JSON.stringify(clip))

check('菜单里有复制项', !!clicked, String(clicked))
check('剪贴板被写入（不是初始值）', clip !== '__EMPTY__', String(clip))
check('复制的是标题', clip === '检查车辆台账', String(clip))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n复制标题正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
