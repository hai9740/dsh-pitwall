import { startServer, launch, openBoard } from 'file:///D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/test/harness.mjs'
const PORT = 8890
const mk = (o) => Object.assign({ total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null, verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null, todos: null, model: null, ctx: null }, o || {})
const server = await startServer(PORT, { sessions: { P1: mk(), k1: mk(), k2: mk(), k3: mk() } })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 2400, hour: 14,
  context: { viewport: { width: 900, height: 700 }, deviceScaleFactor: 3 },
  beforeMount: async (p) => {
    await p.evaluate((n) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const byId = { P1: { id: 'P1', title: 'P1-三个孩子', cwd: 'D:/x', updatedAt: n - 10000, blank: false, origin: 'user' } }
      const st = new Map()
      for (let i = 1; i <= 3; i += 1) {
        byId['k' + i] = { id: 'k' + i, parentId: 'P1', title: 'k' + i, cwd: 'D:/x', updatedAt: n - (i + 1) * 60000, blank: false, origin: 'subagent' }
        st.set('k' + i, {})
      }
      window.__set(['P1', 'k1', 'k2', 'k3'], byId, st)
    }, Date.now())
  },
})
await page.waitForTimeout(2600)

// ① 焦点环：Tab 到第一个按钮
await page.keyboard.press('Tab')
await page.keyboard.press('Tab')
await page.waitForTimeout(400)
const focusInfo = await page.evaluate(() => {
  const el = document.activeElement
  if (el === null) return null
  const cs = getComputedStyle(el)
  return { tag: el.tagName, cls: String(el.className).slice(0, 40), outline: cs.outlineWidth + ' ' + cs.outlineStyle + ' ' + cs.outlineColor, offset: cs.outlineOffset }
})
console.log('焦点环: ' + JSON.stringify(focusInfo))
const card1 = await page.$('.dsh-pitwall-card')
if (card1) await card1.screenshot({ path: 'E:/工作DSH/_scratch/pitwall-iter/press-focus.png' })

// ② 按压态：hover + mousedown 一个按钮，截 opacity
const btn = await page.$('.dsh-pitwall-kidbtn')
let pressInfo = null
if (btn) {
  const box = await btn.boundingBox()
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(200)
    const hoverOp = await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-kidbtn'); return b ? getComputedStyle(b).opacity : null })
    await page.mouse.down()
    await page.waitForTimeout(120)
    const activeOp = await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-kidbtn'); return b ? getComputedStyle(b).opacity : null })
    pressInfo = { hover: hoverOp, active: activeOp }
    await page.mouse.up()
  }
}
console.log('按压态: ' + JSON.stringify(pressInfo))

// ③ 拿过渡时长
const trans = await page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-kidbtn')
  if (b === null) return null
  const cs = getComputedStyle(b)
  return { property: cs.transitionProperty, duration: cs.transitionDuration, timing: cs.transitionTimingFunction }
})
console.log('过渡: ' + JSON.stringify(trans))

const card2 = await page.$('.dsh-pitwall-card')
if (card2) await card2.screenshot({ path: 'E:/工作DSH/_scratch/pitwall-iter/press-panel.png' })
console.log('已截图')
await ctx.close(); await browser.close(); server.close()
