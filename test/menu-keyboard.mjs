// 右键菜单的键盘路径（第177轮）
// 判据：Shift+F10 打开后焦点真的进菜单；方向键/Home/End 在菜单项间移动；
// Esc/Tab 关闭并把焦点还给原来那一行；菜单有可读名称。
import { startServer, launch, openBoard, chromium } from './harness.mjs'

const PORT = 9006
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1000,
  beforeMount: async (p) => p.evaluate(() => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ expanded: '1', skin: 'deepseek', demo: 'off', fx: 'lite', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 10 }))
    const now = Date.now()
    const ids = ['mk1', 'mk2', 'mk3']
    const byId = {}
    ids.forEach((id, i) => { byId[id] = { id, title: '菜单会话 ' + (i + 1), cwd: 'D:/x', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' } })
    window.__set(ids, byId, new Map())
  }),
})

let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const menuState = () => page.evaluate(() => {
  const menu = document.querySelector('.dsh-pitwall-menu[role="menu"]')
  const act = document.activeElement
  return {
    open: !!menu,
    label: menu ? menu.getAttribute('aria-label') : '',
    activeText: act ? (act.textContent || '').trim().slice(0, 20) : '',
    activeInMenu: !!(menu && act && menu.contains(act)),
    activeRow: act && act.classList ? act.classList.contains('dsh-pitwall-row') : false,
  }
})

const row = page.locator('.dsh-pitwall-row').first()
await row.focus()
await page.keyboard.press('Shift+F10')
await page.waitForTimeout(350)
let s = await menuState()
check('Shift+F10 打开菜单', s.open, JSON.stringify(s))
check('菜单有可读名称', s.label === '操作菜单', s.label)
check('打开后焦点进入第一个菜单项', s.activeInMenu && s.activeText.indexOf('打开会话') >= 0, JSON.stringify(s))

await page.keyboard.press('ArrowDown')
await page.waitForTimeout(150)
const s2 = await menuState()
check('↓ 在菜单项间移动', s2.activeInMenu && s2.activeText !== s.activeText, `${s.activeText} → ${s2.activeText}`)

await page.keyboard.press('End')
await page.waitForTimeout(150)
const s3 = await menuState()
await page.keyboard.press('Home')
await page.waitForTimeout(150)
const s4 = await menuState()
check('End / Home 到头尾', s3.activeInMenu && s4.activeInMenu && s3.activeText !== s4.activeText, `End=${s3.activeText} Home=${s4.activeText}`)

await page.keyboard.press('Escape')
await page.waitForTimeout(250)
const s5 = await menuState()
check('Esc 关闭菜单', !s5.open, JSON.stringify(s5))
check('Esc 把焦点还给原行', s5.activeRow === true, JSON.stringify(s5))

await row.focus()
await page.keyboard.press('Shift+F10')
await page.waitForTimeout(300)
await page.keyboard.press('Tab')
await page.waitForTimeout(250)
const s6 = await menuState()
check('Tab 关闭菜单', !s6.open, JSON.stringify(s6))
check('Tab 把焦点还给原行', s6.activeRow === true, JSON.stringify(s6))

await ctx.close(); await browser.close(); server.close()
console.log(failed ? `\n${failed} 条失败` : '\n菜单键盘路径全部通过 ✅')
process.exit(failed ? 1 : 0)

