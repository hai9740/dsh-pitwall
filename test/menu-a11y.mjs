// 第180轮：交互 + 无障碍联合回归
// 覆盖 2026-12-12 评审实测过的五类硬坑：
//   ① 菜单项执行后焦点必须回打开者；② 列表滚动/窗口变化菜单必须关；③ 点菜单外不能穿透到行；
//   ④ 行内子按钮按 Enter 不能打开父会话；⑤ 窄条主数字 Enter 可展开、收起后焦点回窄条。
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = 8992
const mk = (o) => Object.assign({ total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null, verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null, todos: null, model: null, ctx: null }, o || {})
const parent = 'P'; const kids = [{ id: 'K1' }, { id: 'K2' }]
const sessions = {}; const byId = {}; const ids = []
const now = Date.now()
sessions[parent] = mk({ total: 900 })
byId[parent] = { id: parent, title: '有子会话的父行', cwd: 'D:/x', updatedAt: now - 60000, blank: false, origin: 'user' }
ids.push(parent)
kids.forEach((k, i) => {
  sessions[k.id] = mk({ total: 100 })
  byId[k.id] = { id: k.id, parentId: parent, title: '子会话 ' + k.id, cwd: 'D:/x', updatedAt: now - (i + 2) * 60000, blank: false, origin: 'subagent' }
  ids.push(k.id)
})
sessions.S2 = mk({ total: 500 })
byId.S2 = { id: 'S2', title: '第二行', cwd: 'D:/x', updatedAt: now - 3 * 60000, blank: false, origin: 'user' }
ids.push('S2')

let bad = 0
const check = (name, ok, detail) => { if (!ok) bad += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : '')) }

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1800,
  context: { viewport: { width: 920, height: 720 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => p.evaluate((arg) => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    window.__set(arg.ids, arg.byId, new Map())
  }, { ids, byId }),
})
await page.waitForTimeout(1400)

// ① 菜单项执行后焦点回行
await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 4000 })
await page.waitForTimeout(300)
const pin = page.getByText('置顶这条', { exact: true })
check('菜单项「置顶这条」存在', await pin.count() > 0)
if (await pin.count() > 0) {
  await pin.first().click()
  await page.waitForTimeout(400)
  const r = await page.evaluate(() => {
    const a = document.activeElement
    return { cls: a ? a.className : '', role: a ? a.getAttribute('role') : '', menu: !!document.querySelector('.dsh-pitwall-menu') }
  })
  check('菜单项动作后菜单关闭', !r.menu)
  check('菜单项动作后焦点回到行', String(r.cls).indexOf('dsh-pitwall-row') >= 0 && (r.role === 'listitem' || r.role === 'group'), `active=${r.cls}`)
}

// ② 列表一滚菜单关闭
await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 4000 })
await page.waitForTimeout(300)
check('滚动前菜单是开的', await page.evaluate(() => !!document.querySelector('.dsh-pitwall-menu')))
await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-body'); b.scrollTop = 40; b.dispatchEvent(new Event('scroll', { bubbles: true })) })
await page.waitForTimeout(250)
check('列表滚动后菜单关闭', await page.evaluate(() => !document.querySelector('.dsh-pitwall-menu')))

// ③ 点菜单外不穿透到下一行
await page.evaluate(() => { window.__opened = [] })
await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 4000 })
await page.waitForTimeout(300)
const second = page.locator('.dsh-pitwall-row').nth(1)
const box = await second.boundingBox()
if (box) {
  await page.mouse.click(box.x + 8, box.y + box.height / 2)
  await page.waitForTimeout(350)
  const opened = await page.evaluate(() => window.__opened || [])
  check('点菜单外只关菜单、不打开下面的行', opened.length === 0, `opened=${JSON.stringify(opened)}`)
} else {
  check('找到第二行', false)
}

// ④ 子按钮 Enter 不劫持父行
const kidBtn = page.locator('.dsh-pitwall-kidbtn').first()
check('子会话展开按钮存在', await kidBtn.count() > 0)
if (await kidBtn.count() > 0) {
  await page.evaluate(() => { window.__opened = [] })
  await kidBtn.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  const r = await page.evaluate(() => ({ opened: window.__opened || [], kidRows: document.querySelectorAll('.dsh-pitwall-kid').length }))
  check('子按钮 Enter 不打开父会话', r.opened.length === 0, `opened=${JSON.stringify(r.opened)}`)
  check('子按钮 Enter 真的展开了子会话', r.kidRows > 0, `kids=${r.kidRows}`)
}

// ⑤ 窄条主数字 Enter 展开 / 收起后焦点回窄条
const x1 = page.locator('.dsh-pitwall-x')
check('展开态有收起按钮', await x1.count() > 0)
if (await x1.count() > 0) {
  await x1.first().click()
  await page.waitForTimeout(600)
  const railstat = page.locator('.dsh-pitwall-railstat')
  check('窄条主数字存在', await railstat.count() > 0)
  if (await railstat.count() > 0) {
    await railstat.first().focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(600)
    const exp = await page.evaluate(() => localStorage.getItem('dsh-pitwall:expanded'))
    check('主数字 Enter 能展开面板', exp === '1', `expanded=${exp}`)
    await page.locator('.dsh-pitwall-x').first().click()
    await page.waitForTimeout(500)
    const r = await page.evaluate(() => ({ cls: document.activeElement ? document.activeElement.className : '', exp: localStorage.getItem('dsh-pitwall:expanded') }))
    check('收起后焦点回到窄条主数字', String(r.cls).indexOf('dsh-pitwall-railstat') >= 0, `active=${r.cls}`)
    check('收起后 expanded=0', r.exp === '0')
    await page.locator('.dsh-pitwall-railstat').first().focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(700)
  }
}

// ⑥ 周期菜单项是 menuitemradio 且 aria-checked 不是 null
await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 4000 })
await page.waitForTimeout(300)
const p = await page.evaluate(() => {
  const items = Array.from(document.querySelectorAll('.dsh-pitwall-pbtn')).filter((b) => b.getAttribute('data-k'))
  return { n: items.length, roles: items.map((b) => b.getAttribute('role')), checked: items.map((b) => b.getAttribute('aria-checked')) }
})
check('六个周期项 role=menuitemradio', p.n === 6 && p.roles.every((r) => r === 'menuitemradio'), `n=${p.n} roles=${JSON.stringify(p.roles)}`)
check('六个周期项 aria-checked 都有值', p.checked.every((v) => v === 'true' || v === 'false'), JSON.stringify(p.checked))

await ctx.close(); await browser.close(); server.close()
console.log(bad === 0 ? '\n交互与无障碍联合回归全部通过 ✅' : `\n有 ${bad} 条失败`)
process.exit(bad === 0 ? 0 : 1)

