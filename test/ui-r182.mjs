// R182 UI 评审四条里的两条：表头菜单键盘可达、快捷键浮层是真正的 modal。
// 另外两条（停止两段确认 / 周期组折叠不算「另有」）分别在 actions.mjs、period-fold.mjs 里守。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9035
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {
  run1: {
    total: 500, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '正在跑的会话', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', phase: 'run',
  },
  idle1: {
    total: 400, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '闲置的会话', model: { provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash' }, cwd: 'D:/x', phase: 'idle',
  },
}
const byId = {
  run1: { id: 'run1', title: '正在跑的会话', cwd: 'D:/x', updatedAt: now - 2 * 60e3, blank: false, origin: 'user' },
  idle1: { id: 'idle1', title: '闲置的会话', cwd: 'D:/x', updatedAt: now - 30 * 60e3, blank: false, origin: 'user' },
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1200,
  context: { viewport: { width: 760, height: 700 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) {
        localStorage.setItem('dsh-pitwall:' + k, v)
      }
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: Object.keys(byId), byId })
  },
})

const headInfo = await page.evaluate(() => {
  const h = document.querySelector('.dsh-pitwall-h')
  return h ? { role: h.getAttribute('role'), tab: h.getAttribute('tabindex'), pop: h.getAttribute('aria-haspopup') } : null
})
check('表头是可聚焦的 menu 触发器', headInfo !== null && headInfo.role === 'button' && headInfo.tab === '0' && headInfo.pop === 'menu', JSON.stringify(headInfo))

await page.locator('.dsh-pitwall-h').focus()
await page.keyboard.press('Shift+F10')
await page.waitForTimeout(300)
const opened = await page.evaluate(() => ({
  menu: !!document.querySelector('.dsh-pitwall-menu'),
  active: document.activeElement ? document.activeElement.className : '',
}))
check('Shift+F10 打开表头菜单', opened.menu === true, JSON.stringify(opened))

await page.keyboard.press('Escape')
await page.waitForTimeout(300)
const closed = await page.evaluate(() => ({
  menu: !!document.querySelector('.dsh-pitwall-menu'),
  active: document.activeElement ? document.activeElement.className : '',
}))
check('Esc 关菜单并把焦点还给表头', closed.menu === false && closed.active.split(' ').includes('dsh-pitwall-h'), JSON.stringify(closed))

// 打开菜单后点「贴左」（菜单项执行动作）也要把焦点还给表头
await page.locator('.dsh-pitwall-h').focus()
await page.keyboard.press('Shift+F10')
await page.waitForTimeout(250)
const clicked = await page.evaluate(() => {
  const items = Array.from(document.querySelectorAll('.dsh-pitwall-menu [role="menuitem"],[role="menuitemradio"]'))
  const it = items.find((x) => /贴左/.test(x.textContent))
  if (!it) return false
  it.click()
  return true
})
await page.waitForTimeout(350)
const afterItem = await page.evaluate(() => ({
  menu: !!document.querySelector('.dsh-pitwall-menu'),
  active: document.activeElement ? document.activeElement.className : '',
}))
check('菜单项执行后焦点回到表头', clicked === true && afterItem.menu === false && afterItem.active.split(' ').includes('dsh-pitwall-h'), JSON.stringify(afterItem))

// 快捷键浮层：打开后焦点进关闭按钮，Tab 不跑出去，Esc 关闭并还焦点
await page.locator('.dsh-pitwall-body .dsh-pitwall-row').first().focus()
const rowClass = await page.evaluate(() => document.activeElement ? document.activeElement.className : '')
await page.keyboard.press('Shift+Slash')
await page.waitForTimeout(350)
const keys = await page.evaluate(() => {
  const d = document.querySelector('.dsh-pitwall-keys')
  return d ? {
    modal: d.getAttribute('aria-modal'),
    tab: d.getAttribute('tabindex'),
    inside: d.contains(document.activeElement),
    active: document.activeElement ? document.activeElement.className : '',
  } : null
})
check('? 打开浮层且是 aria-modal', keys !== null && keys.modal === 'true' && keys.tab === '-1', JSON.stringify(keys))
check('打开后焦点在浮层关闭按钮上', keys !== null && keys.inside === true && /dsh-pitwall-keys-x/.test(keys.active), JSON.stringify(keys))

let stayed = true
for (let i = 0; i < 6; i += 1) {
  await page.keyboard.press('Tab')
  await page.waitForTimeout(80)
  const inside = await page.evaluate(() => {
    const d = document.querySelector('.dsh-pitwall-keys')
    return d ? d.contains(document.activeElement) : false
  })
  if (!inside) stayed = false
}
check('Tab 六次焦点都没有跑出浮层', stayed === true, String(stayed))

await page.keyboard.press('Escape')
await page.waitForTimeout(350)
const keysClosed = await page.evaluate(() => ({
  dialog: !!document.querySelector('.dsh-pitwall-keys'),
  active: document.activeElement ? document.activeElement.className : '',
}))
check('Esc 关浮层并回到打开前的行', keysClosed.dialog === false && keysClosed.active === rowClass, JSON.stringify({ before: rowClass, after: keysClosed.active }))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\n表头键盘与快捷键浮层 8 条全过 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
