// R215 — 窄版宽度不继承满宽拖出来的 dragW（先生：正常版拖动调整宽度，切换到窄版会继承这个宽度，
// 窄版这么宽不合理，窄版应该按照窄版的优先级去调整尺寸）
//
// 旧 cardWOf: `if (dragW > 0) return room` —— 满宽拖到 420 再拖窄跨过 344 → mode=compact 但宽度=300多。
// 现在 mode==='compact' 一律按窄版口径 min(COMPACT_W=264, room)；满宽才吃 dragW。
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = 9160
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const ids = []; const byId = {}; const sessions = {}; const status = new Map()
for (let i = 0; i < 14; i += 1) {
  const id = 'B' + i; ids.push(id)
  byId[id] = { id, title: '会话标题 ' + i, cwd: 'D:/x', updatedAt: now - i * 60e3, blank: false, origin: 'user' }
  sessions[id] = { total: 1e6 + i * 123456, failed: false, ctx: null, todos: null, events: null, title: '会话标题 ' + i, cwd: 'D:/x', phase: 'idle' }
  status.set(id, {})
}
status.set('B0', { running: true })

const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1400, hour: 14,
  context: { viewport: { width: 760, height: 900 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((arg) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', filter: 'all', skin: 'deepseek', fx: 'lite' })) localStorage.setItem('dsh-pitwall:' + k, v)
      window.__current = 'B0'
      window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status)))
    }, { ids, byId, status: Object.fromEntries(status) })
  },
})
await page.waitForTimeout(900)

// R255：并行跑全量时无头 Chrome 偶尔拖帧，入场动画还没落地就去算 resizer 坐标，
// 拖拽会落在别的控件上（实测整组停在 rail 44px）。等卡片连续两次量到同一宽高再开始。
const waitStableNode = async () => {
  let last = ''
  for (let i = 0; i < 15; i += 1) {
    const cur = await page.evaluate(() => {
      const n = document.querySelector('.dsh-pitwall-node[data-active="1"]')
      if (n === null) return ''
      const r = n.getBoundingClientRect()
      return r.width.toFixed(1) + 'x' + r.height.toFixed(1) + '@' + r.left.toFixed(1)
    })
    if (cur !== '' && cur === last) return cur
    last = cur
    await page.waitForTimeout(120)
  }
  return last
}
await waitStableNode()

const snap = (tag) => page.evaluate((tag) => {
  const node = document.querySelector('.dsh-pitwall-node[data-active="1"]')
  const card = document.querySelector('.dsh-pitwall-card')
  const r = node.getBoundingClientRect()
  return { tag, mode: card.getAttribute('data-mode'), w: Math.round(r.width), left: Math.round(r.left), vw: window.innerWidth,
    width: localStorage.getItem('dsh-pitwall:width'), dragw: localStorage.getItem('dsh-pitwall:dragw') }
}, tag)
const resizerPoint = () => page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-resizer').getBoundingClientRect()
  return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }
})

const s0 = await snap('start')
check('起点：全宽 / 344', s0.mode === 'full' && s0.w === 344, JSON.stringify(s0))

// ① 正常版拖动调宽 → 420（自定义宽仍有效）
let p = await resizerPoint()
await page.mouse.move(p.x, p.y); await page.mouse.down()
await page.mouse.move(p.x - 76, p.y, { steps: 6 })
await page.waitForTimeout(120); await page.mouse.up(); await page.waitForTimeout(400)
const s1 = await snap('drag wider')
check('① 全宽拖动调宽到 420 → 还是 full、宽 420（满宽自定义宽不受影响）', s1.mode === 'full' && s1.w === 420 && String(s1.dragw) === '420', JSON.stringify(s1))

// ② 继续拖窄跨过 344 → mode 变 compact：宽度必须是窄版口径 264，不是拖出来的 300
p = await resizerPoint()
await page.mouse.move(p.x, p.y); await page.mouse.down()
await page.mouse.move(p.x + 120, p.y, { steps: 8 })
await page.waitForTimeout(120); await page.mouse.up(); await page.waitForTimeout(400)
const s2 = await snap('drag narrower -> compact')
check('② 拖窄跨过 344 → 进窄版后宽度按 264（不继承拖出来的 300）', s2.mode === 'compact' && s2.w === 264, JSON.stringify(s2))
check('② dragw 仍是拖到的 300（记录还在，窄版时不再吃它）', String(s2.dragw) === '300', JSON.stringify(s2))

// ③ 窄版 + 窗口变窄 → 仍按窄版口径 min(264, room) 夹紧（460 → 250）
await page.setViewportSize({ width: 460, height: 900 })
await page.waitForTimeout(400)
const s3 = await snap('vw=460 compact')
check('③ 窄版 + 窗口 460 → 宽 250（min(264, room) 夹紧）', s3.mode === 'compact' && s3.w === 250, JSON.stringify(s3))
await page.setViewportSize({ width: 760, height: 900 })
await page.waitForTimeout(400)
const s4 = await snap('vw=760 back')
check('③ 窗口回 760 → 宽回 264', s4.mode === 'compact' && s4.w === 264, JSON.stringify(s4))

// ④ R240 窄版已无表头，改走底栏右键菜单「展开成全宽」（窄版 → 满宽）：dragW 清零 → 344
await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
await page.waitForTimeout(400)
const s5 = await snap('click width button')
check('④ 点宽度按钮回满宽 → 344、dragw 清零', s5.mode === 'full' && s5.w === 344 && s5.dragw === null, JSON.stringify(s5))

// ⑤ 窄版 ← 按钮直接切（满宽 → 窄版）：264，不继承之前的拖宽
p = await resizerPoint()
await page.mouse.move(p.x, p.y); await page.mouse.down()
await page.mouse.move(p.x - 76, p.y, { steps: 6 })
await page.waitForTimeout(100); await page.mouse.up(); await page.waitForTimeout(400)
await page.evaluate(() => { document.querySelector('.dsh-pitwall-w').click() })
await page.waitForTimeout(400)
const s6 = await snap('after wide drag + click to compact')
check('⑤ 全宽拖到 420 再点按钮切窄版 → 264（不继承 420）', s6.mode === 'compact' && s6.w === 264 && s6.dragw === null, JSON.stringify(s6))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\nR215 窄版宽度口径 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
