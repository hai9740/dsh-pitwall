// R210 — 面板上下高度可调（先生：「现在面板上下高度不可以调」）
//
// 守：底部 8px 高度把手存在（role=separator / 键盘可聚焦）、拖动底边改高度并把顶边钉住
// （从垂直居中落成固定 top，不会一改高度整块上下跳）、高度写盘 dsh-pitwall:dragh、
// 键盘 ↑/↓ ±16px（Shift ±4）/ End 到最高 / Home 与双击回自动、最小 220 夹紧。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9150
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
const ids = []
for (let i = 0; i < 5; i += 1) {
  const id = 'H' + i
  ids.push(id)
  sessions[id] = { total: 1000 - i, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '高度测试会话 ' + i, model: { provider: 'x', model: 'y' }, cwd: 'D:/x', phase: 'idle' }
  byId[id] = { id, title: '高度测试会话 ' + i, cwd: 'D:/x', updatedAt: now - i * 60e3, blank: false, origin: 'user' }
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1300, hour: 14,
  context: { viewport: { width: 1000, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      window.__current = 'H0'
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})
await page.waitForTimeout(800)

const geom = () => page.evaluate(() => {
  const c = document.querySelector('.dsh-pitwall-card').getBoundingClientRect()
  const h = document.querySelector('.dsh-pitwall-hresizer')
  const hr = h ? h.getBoundingClientRect() : null
  return {
    h: Math.round(c.height), top: Math.round(c.top), bottom: Math.round(c.bottom), left: Math.round(c.left), right: Math.round(c.right),
    stored: localStorage.getItem('dsh-pitwall:dragh'),
    dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}'),
    hres: h ? { role: h.getAttribute('role'), ori: h.getAttribute('aria-orientation'), tab: h.getAttribute('tabindex'), label: h.getAttribute('aria-label'), now: h.getAttribute('aria-valuenow'), w: Math.round(hr.width), hgt: Math.round(hr.height), cx: Math.round(hr.left + hr.width / 2), cy: Math.round(hr.top + hr.height / 2), bottom: Math.round(hr.bottom) } : null,
  }
})

const g0 = await geom()
check('底部有高度把手（role=separator / aria-orientation=horizontal / tabindex=0 / 有 label）',
  g0.hres !== null && g0.hres.role === 'separator' && g0.hres.ori === 'horizontal' && g0.hres.tab === '0' && (g0.hres.label || '') !== '', JSON.stringify(g0.hres))
check('高度把手热区宽 ≥200px、高 ≥5px，且贴着卡片底边', g0.hres !== null && g0.hres.w >= 200 && g0.hres.hgt >= 5 && Math.abs(g0.hres.bottom - g0.bottom) <= 2, JSON.stringify(g0.hres && { w: g0.hres.w, hgt: g0.hres.hgt, bottom: g0.hres.bottom, cardBottom: g0.bottom }))
const hit = await page.evaluate((p) => {
  const el = document.elementFromPoint(p.cx, p.cy)
  return el ? (el.className || el.tagName) : null
}, g0.hres)
check('把手中心点命中把手自己（不被底栏按钮盖住）', typeof hit === 'string' && hit.includes('dsh-pitwall-hresizer'), String(hit))

// ① 鼠标拖底边向下 120px → 高度 +120、顶边不动
await page.mouse.move(g0.hres.cx, g0.hres.cy)
await page.mouse.down()
await page.mouse.move(g0.hres.cx, g0.hres.cy + 120, { steps: 8 })
await page.waitForTimeout(120)
const during = await geom()
await page.mouse.up()
await page.waitForTimeout(350)
const g1 = await geom()
check('拖动中卡片高度跟着长（+120 ±4）', Math.abs(g1.h - (g0.h + 120)) <= 4, `${g0.h} → ${g1.h}（拖动中 ${during.h}）`)
check('顶边钉住不动（居中落成固定 top，top 差 ≤2）', Math.abs(g1.top - g0.top) <= 2, `${g0.top} → ${g1.top}`)
check('松手后高度写盘 dsh-pitwall:dragh = ' + g1.h, g1.stored === String(g1.h), String(g1.stored))
check('拖动后不再是居中态（dock.center=false，top=' + g1.dock.top + '）', g1.dock.center === false && Math.abs(g1.dock.top - g0.top) <= 2, JSON.stringify(g1.dock))

// ② 键盘：聚焦把手，↓ 加 16、↑ 减 16
await page.evaluate(() => document.querySelector('.dsh-pitwall-hresizer').focus())
await page.keyboard.press('ArrowDown')
await page.waitForTimeout(300)
const g2 = await geom()
check('键盘 ↓ 加高 16px', g2.h === g1.h + 16, `${g1.h} → ${g2.h}`)
await page.keyboard.press('ArrowUp')
await page.waitForTimeout(300)
const g3 = await geom()
check('键盘 ↑ 收回 16px', g3.h === g1.h, `${g2.h} → ${g3.h}`)

// ③ Home 回自动高度：dragh 清空、高度回到内容决定的高度
await page.keyboard.press('Home')
// flash「高度已恢复自动」会在卡片里占 25px，等它 1.6s 消失后再量自动高度
await page.waitForTimeout(1900)
const g4 = await geom()
check('Home 恢复自动高度（dragh 清空、高度回到初始的 ' + g0.h + '）', g4.stored === null && Math.abs(g4.h - g0.h) <= 4, `stored=${g4.stored} h=${g4.h}`)

// ④ 双击把手也恢复自动高度
await page.evaluate(() => document.querySelector('.dsh-pitwall-hresizer').focus())
await page.keyboard.press('ArrowDown')
await page.waitForTimeout(250)
await page.evaluate(() => document.querySelector('.dsh-pitwall-hresizer').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })))
await page.waitForTimeout(1900)
const g5 = await geom()
check('双击高度把手 → 恢复自动高度', g5.stored === null && Math.abs(g5.h - g0.h) <= 4, `stored=${g5.stored} h=${g5.h}`)

// ⑤ 最小高度 220 夹紧：往上狠拖（把底边往上拉 = 变矮）
const g6 = await geom()
const pt = g6.hres
await page.mouse.move(pt.cx, pt.cy)
await page.mouse.down()
await page.mouse.move(pt.cx, 1, { steps: 10 })
await page.mouse.up()
await page.waitForTimeout(350)
const g7 = await geom()
check('向上拖到底：高度夹在最小 220（不会缩没）', g7.h === 220 && g7.stored === '220', `h=${g7.h} stored=${g7.stored}`)
check('夹到 220 后顶边仍不动', Math.abs(g7.top - g0.top) <= 2, `${g0.top} → ${g7.top}`)

// ⑥ End 到可用最高（vh - top - 8），并确认不越出窗口
await page.evaluate(() => document.querySelector('.dsh-pitwall-hresizer').focus())
await page.keyboard.press('End')
await page.waitForTimeout(350)
const g8 = await geom()
check('End 到可用最高且卡片不越出窗口（bottom ≤ vh-8）', g8.h > 400 && g8.bottom <= 760 - 7 && g8.stored === String(g8.h), `h=${g8.h} bottom=${g8.bottom} vh=760`)

await browser.close()
server.close()
console.log(failed === 0 ? '\nR210 高度可调 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
