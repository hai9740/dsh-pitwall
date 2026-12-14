// 键盘导航：↑↓ / Home / End 在列表里移动焦点（focusId + 真实 DOM focus）
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 8985
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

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
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 10 }))
      const now = Date.now()
      const ids = ['k1', 'k2', 'k3', 'k4']
      const byId = {}
      ids.forEach((id, i) => {
        byId[id] = { id, title: '会话 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
      })
      window.__set(ids, byId, new Map())
    })
  },
})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const activeTitle = () => page.evaluate(() => {
  const el = document.activeElement
  if (!el) return null
  const row = el.closest ? el.closest('.dsh-pitwall-row') : null
  if (row) return { row: row.textContent.slice(0, 12) }
  return { tag: el.tagName, cls: el.className }
})

const rows = await page.$$('.dsh-pitwall-row')
check('四行都在', rows.length === 4, String(rows.length))

  // 用真实 Tab 导航进入列表 —— 原来这里是手动 setAttribute('tabindex','0') 再 focus()，
  // 等于绕过了「用户能不能进去」这个真问题：列表字面上一个 Tab 停点都没有，
  // 但测试照样全绿（审查员指出，这是 340 条断言全绿却测不出键盘进不去的原因）。
  await page.evaluate(() => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur()
  });
  let reachedRow = false
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab')
    const onRow = await page.evaluate(() => {
      const el = document.activeElement
      return !!(el && el.classList && el.classList.contains('dsh-pitwall-row'))
    })
    if (onRow) { reachedRow = true; break }
  }
  check('纯键盘能用 Tab 进入会话列表', reachedRow)
const a0 = await activeTitle()
await page.keyboard.press('ArrowDown')
const a1 = await activeTitle()
await page.keyboard.press('ArrowDown')
const a2 = await activeTitle()
await page.keyboard.press('ArrowDown')
const a25 = await activeTitle()
await page.keyboard.press('Home')
const a3 = await activeTitle()
await page.keyboard.press('End')
const a4 = await activeTitle()

console.log('初始 →', JSON.stringify(a0))
console.log('↓ →', JSON.stringify(a1), '↓ →', JSON.stringify(a2))
console.log('Home →', JSON.stringify(a3), 'End →', JSON.stringify(a4))

check('初始焦点在第一行', !!a0 && a0.row && a0.row.indexOf('会话 1') >= 0, JSON.stringify(a0))
// R194：Tab 进入首行时 onFocus 已同步 focusId，所以第一次 ↓ 应该真的落到第二行；
// 旧断言写的是「第一次↓落第一行」，正好把这个 bug 当成正确行为，已按真实预期改正。
check('第一次 ↓ 从首行移到第二行', !!a1 && a1.row && a1.row.indexOf('会话 2') >= 0, JSON.stringify(a1))
check('第二次 ↓ 移到第三行', !!a2 && a2.row && a2.row.indexOf('会话 3') >= 0, JSON.stringify(a2))
check('第三次 ↓ 移到第四行', !!a25 && a25.row && a25.row.indexOf('会话 4') >= 0, JSON.stringify(a25))
check('Home 回到第一行', !!a3 && a3.row && a3.row.indexOf('会话 1') >= 0, JSON.stringify(a3))
check('End 到最后一行', !!a4 && a4.row && a4.row.indexOf('会话 4') >= 0, JSON.stringify(a4))

// Enter 打开当前焦点那一行。
// 这条以前测不了：产品用的是 ctx.get('uiWorkspace').openSession，而夹具的 ctx.get 一直返回 undefined，
// 于是 openSession 永远返回 false、props 上的 stub 从不被调用 —— 看着「没反应」其实是测试桩缺件。
await page.evaluate(() => { window.__opened = [] })
await page.keyboard.press('Enter')
await page.waitForTimeout(250)
const openedIds = await page.evaluate(() => window.__opened || [])
check('Enter 打开焦点会话', Array.isArray(openedIds) && openedIds.length === 1, JSON.stringify(openedIds))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n键盘导航全部正确 ✅' : `\n有 ${failed} 项不正确`)
process.exit(failed === 0 ? 0 : 1)
