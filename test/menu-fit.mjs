// 第173轮：右键菜单不能超出屏幕（先生 12-11 截图：菜单从行中间弹出，底部管理/归档看不到）
// 判据不是「有没有 max-height 声明」，而是真开一次菜单，量它的外接矩形：
//   ① 上下左右都在视口内（留 8px 边）
//   ② 内容比视口高时菜单自己能滚，滚到底最后一项真的露出
//   ③ 表头菜单同样受约束（两处都挂同一个 ref）
import { startServer, launch, openBoard, chromium, contextMenu } from './harness.mjs'

const PORT = 8991
if (chromium === undefined || chromium === null) { console.log('无 playwright'); process.exit(1) }

const N = 14
const ids = []
const byId = {}
const now = Date.now()
for (let i = 0; i < N; i += 1) {
  const id = 'm' + i
  ids.push(id)
  byId[id] = {
    id, title: '菜单测试会话 ' + (i + 1), cwd: 'D:/Documents/车辆管理工作',
    updatedAt: now - i * 60000, blank: false, origin: 'user',
  }
}

const server = await startServer(PORT)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1300,
  context: { viewport: { width: 760, height: 420 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((a) => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'full')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__set(a.ids, a.byId, new Map())
    }, { ids, byId })
  },
})

let bad = 0
const check = (name, ok, detail) => {
  if (!ok) bad += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

const rectOf = () => page.evaluate(() => {
  const m = document.querySelector('.dsh-pitwall-menu')
  const vh = window.innerHeight
  const vw = window.innerWidth
  if (!m) return null
  const r = m.getBoundingClientRect()
  const items = Array.from(m.querySelectorAll('button'))
  return {
    top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
    h: Math.round(r.height), w: Math.round(r.width), vh, vw,
    sh: m.scrollHeight, ch: m.clientHeight, scrollTop: m.scrollTop,
    n: items.length,
    firstText: items[0] ? items[0].textContent.trim() : '',
    lastText: items.length ? items[items.length - 1].textContent.trim() : '',
  }
})

// ── A 行菜单：从靠下的行弹出 ──
await contextMenu(page.locator('.dsh-pitwall-row').nth(3), { timeout: 4000 })
await page.waitForTimeout(350)
let m = await rectOf()
check('A1 行菜单打开了', m !== null && m.n >= 15, m ? `items=${m.n}` : 'no menu')
if (m) {
  check('A2 菜单整体在视口内（上≥8、下≤vh−8）', m.top >= 7 && m.bottom <= m.vh - 7, `top=${m.top} bottom=${m.bottom} vh=${m.vh}`)
  check('A3 菜单高度不超过视口−16', m.h <= m.vh - 16 + 1, `h=${m.h} vh=${m.vh}`)
  check('A4 内容高于可用高度时菜单可滚动', m.sh > m.ch || m.h >= m.vh - 17, `scroll=${m.sh}/${m.ch}`)
  check('A5 左右也在视口内', m.left >= 7 && m.right <= m.vw - 7, `left=${m.left} right=${m.right} vw=${m.vw}`)
}

// 滚到底：最后一项必须真的露出来，不是永远藏在裁切区
if (m) {
  const tail = await page.evaluate(() => {
    const el = document.querySelector('.dsh-pitwall-menu')
    el.scrollTop = el.scrollHeight
    const buttons = Array.from(el.querySelectorAll('button'))
    const last = buttons[buttons.length - 1]
    const r = el.getBoundingClientRect()
    const lr = last.getBoundingClientRect()
    return { top: Math.round(lr.top), bottom: Math.round(lr.bottom), boxTop: Math.round(r.top), boxBottom: Math.round(r.bottom), text: last.textContent.trim(), scrollTop: Math.round(el.scrollTop) }
  })
  check('A6 滚到底后最后一项完整落在菜单框内', tail.top >= tail.boxTop - 1 && tail.bottom <= tail.boxBottom + 1, `${tail.text} ${tail.top}..${tail.bottom} in ${tail.boxTop}..${tail.boxBottom}`)
  check('A7 滚到底不是空转（scrollTop 真的变了）', tail.scrollTop > 0, `scrollTop=${tail.scrollTop}`)
}

// 关闭再开表头菜单（另一个渲染分支）
await page.keyboard.press('Escape')
await page.waitForTimeout(250)
await contextMenu(page.locator('.dsh-pitwall-head').first(), { timeout: 4000 })
await page.waitForTimeout(350)
m = await rectOf()
check('B1 表头菜单也受同一套约束（在视口内）', m !== null && m.top >= 7 && m.bottom <= m.vh - 7 && m.left >= 7 && m.right <= m.vw - 7, m ? `top=${m.top} bottom=${m.bottom} h=${m.h}` : 'no menu')
check('B2 表头菜单有内容', m !== null && m.n >= 5, m ? `items=${m.n}` : 'no menu')

// C 收起态：右键窄条也要能打开表头菜单（皮肤九宫格在收起时不可达 = 第184轮视觉 11-6）
await page.keyboard.press('Escape')
await page.waitForTimeout(220)
await page.locator('.dsh-pitwall-x').first().click({ timeout: 4000 })
await page.waitForTimeout(500)
const railBox = await page.locator('.dsh-pitwall-rail').boundingBox()
await contextMenu(page.locator('.dsh-pitwall-rail'), { timeout: 4000 })
await page.waitForTimeout(350)
const railMenu = await page.evaluate(() => {
  const el = document.querySelector('.dsh-pitwall-menu')
  if (!el) return null
  const r = el.getBoundingClientRect()
  const grid = el.querySelector('.dsh-pitwall-skingrid')
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, skins: grid ? grid.querySelectorAll('button').length : 0 }
})
check('C1 窄条右键能打开菜单', railMenu !== null, railMenu ? `top=${railMenu.top}` : 'no menu')
check('C2 窄条菜单里皮肤九宫格完整（8 套）', railMenu !== null && railMenu.skins === 8, railMenu ? `skins=${railMenu.skins}` : 'no menu')
check('C3 窄条菜单仍在视口内', railMenu !== null && railMenu.top >= 7 && railMenu.bottom <= railMenu.vh - 7, railMenu ? `${railMenu.top}..${railMenu.bottom}/${railMenu.vh}` : 'no menu')
console.log('rail', JSON.stringify(railBox), JSON.stringify(railMenu))

await ctx.close()
await browser.close()
server.close()
console.log(bad === 0 ? '\n右键菜单完整显示全部正确 ✅' : `\n有 ${bad} 项不正确`)
process.exit(bad === 0 ? 0 : 1)
