// 右键「复制标题」：剪贴板内容应等于该行标题（不是路径、不是 id）
import { startServer, launch, openBoard, chromium, contextMenu } from './harness.mjs'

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

await contextMenu(page.locator('.dsh-pitwall-row').first())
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

/* ── 兜底这条路本身也要有判据（第 158 轮发版红过之后补的） ──────────────
   真实指针在机器忙的时候会卡在「等元素稳定」上 30 秒（单跑三次全绿、全量里红）。
   harness 的 contextMenu 于是加了一条底：指针超时 → 自己命中测试 + 派发真事件。
   但兜底必须**仍然会红**，否则就等于把「点不到」这件事悄悄放过去了。
   所以两条一起钉：①指针必然超时时，兜底真的能把菜单打开；②元素被盖住时，兜底不许过。

   注意这里**不用 Escape** 收菜单：Escape 在插件里有别的含义（实测按一下面板整体上移
   46px，行中心跟着变），拿它当「关菜单」会把后面的命中测试带上一次布局位移。 */
const dismissMenu = () => page.evaluate(() => {
  document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
})
await dismissMenu()
await page.waitForTimeout(400)
// timeout:1 —— 指针那条路必然超时（不靠运气，靠判据），只能走兜底
const viaDispatch = await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 1 })
const menuAfterDispatch = await page.evaluate(() => document.querySelectorAll('.dsh-pitwall-menu button').length)
check('指针超时时走兜底，菜单照样能被打开（dispatch 这条路是通的）',
  viaDispatch === 'dispatch' && menuAfterDispatch > 0, viaDispatch + ' / 菜单 ' + menuAfterDispatch + ' 项')
await dismissMenu()
await page.waitForTimeout(400)

// 盖一层在行中心上：命中测试不落在行里 → 必须抛错，不许「反正派发得出去」就过
await page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row')
  const b = row.getBoundingClientRect()
  const cover = document.createElement('div')
  cover.id = '__cover'
  cover.style.cssText = 'position:fixed;left:' + b.left + 'px;top:' + b.top + 'px;width:' + b.width + 'px;height:' + b.height + 'px;z-index:99999;background:rgba(0,0,0,.01)'
  document.body.appendChild(cover)
})
let coveredVerdict = 'no-throw'
try {
  await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 1 })
} catch (e) {
  coveredVerdict = /盖住/.test(String(e)) ? 'caught' : 'other: ' + String(e).slice(0, 40)
}
await page.evaluate(() => { const c = document.getElementById('__cover'); if (c !== null) c.remove() })
check('元素被盖住时兜底会判红（兜底不是「放行」）', coveredVerdict === 'caught', coveredVerdict)

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n复制标题正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
