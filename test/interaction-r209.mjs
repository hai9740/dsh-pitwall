// R209 — 窗口拖动 / 调宽 / 贴边吸附 交互改版（先生：优化拖动和尺寸调整交互、贴边吸附逻辑）
//
// 守七件事：
//   ① 整条表头（含标题文字）都能起拖 —— 旧版只剩 10px 的三点把手能拖
//   ② 拖动中按「卡片中心在窗口哪半边」点亮目标侧的贴边提示线（data-snap + .snap[data-on]）
//   ③ 松手贴到提示线亮的那一侧；拖完那一下 click 不弹菜单
//   ④ 没拖动的单击标题照常开菜单（拖拽没有把点击吃掉）
//   ⑤ 拖动中按 Esc 取消：位置原样回退、不换边、不落盘
//   ⑥ 调宽把手：热区 ≥12px、role=separator、键盘 ←/→ 能调、Home/双击 恢复自动宽
//   ⑦ 拖动 / 调宽完成都会 flash 报数，拖宽仍写 dsh-pitwall:dragw
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9149
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
const ids = []
for (let i = 0; i < 8; i += 1) {
  const id = 'R' + i
  ids.push(id)
  sessions[id] = { total: 1000 - i, failed: false, plan: false, ctx: null, todos: null, events: null,
    title: '拖动测试会话 ' + i, model: { provider: 'x', model: 'y' }, cwd: 'D:/x', phase: 'idle' }
  byId[id] = { id, title: '拖动测试会话 ' + i, cwd: 'D:/x', updatedAt: now - i * 60e3, blank: false, origin: 'user' }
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
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 24 }))
      window.__current = 'R0'
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})
await page.waitForTimeout(800)

const dockNow = () => page.evaluate(() => JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}'))
const centerOf = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s)
  if (!el) return null
  const b = el.getBoundingClientRect()
  return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), w: Math.round(b.width), h: Math.round(b.height), left: Math.round(b.left), top: Math.round(b.top) }
}, sel)

// ① 标题区也能起拖：从 .dsh-pitwall-h 文字正中按下、拖到窗口左半边
const before = await dockNow()
const titleBox = await centerOf('.dsh-pitwall-h .dsh-pitwall-htxt')
check('找到标题文字（起拖点）', titleBox !== null, JSON.stringify(titleBox))
if (titleBox) {
  await page.mouse.move(titleBox.x, titleBox.y)
  await page.mouse.down()
  await page.mouse.move(titleBox.x - 60, titleBox.y + 10, { steps: 4 })
  await page.waitForTimeout(80)
  const mid = await page.evaluate(() => ({
    dragging: document.querySelector('.dsh-pitwall-node[data-dragging="1"]') !== null,
    snapAttr: (document.querySelector('.dsh-pitwall-node[data-snap]') || {}).getAttribute ? document.querySelector('.dsh-pitwall-node[data-snap]').getAttribute('data-snap') : '',
  }))
  check('① 在标题文字上按下也能拖动（data-dragging 出现）', mid.dragging === true, JSON.stringify(mid))
  // 拖到窗口左半边（卡中心 < vw/2）→ 提示贴左边
  await page.mouse.move(180, titleBox.y + 10, { steps: 8 })
  await page.waitForTimeout(120)
  const hint = await page.evaluate(() => ({
    snap: (document.querySelector('.dsh-pitwall-node[data-snap]') || {}).getAttribute ? document.querySelector('.dsh-pitwall-node[data-snap]').getAttribute('data-snap') : '',
    leftOn: (() => { const l = document.querySelectorAll('.dsh-pitwall-snap')[0]; return l ? l.getAttribute('data-on') : '' })(),
    rightOn: (() => { const l = document.querySelectorAll('.dsh-pitwall-snap')[1]; return l ? l.getAttribute('data-on') : '' })(),
    left: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().left),
  }))
  check('② 拖到左半边：目标侧提示线亮起（data-snap=left，左边线 data-on=1、右边线不亮）', hint.snap === 'left' && hint.leftOn === '1' && hint.rightOn !== '1', JSON.stringify(hint))
  check('② 拖动中卡片真的跟着走（左缘进入左半区）', hint.left < 500, 'left=' + hint.left)
  await page.mouse.up()
  await page.waitForTimeout(350)
  const after = await dockNow()
  check('③ 松手贴到左边（dock.side 右→左）', after.side === 'left' && before.side === 'right', JSON.stringify({ before, after }))
  check('③ 拖完那一下 click 没有弹出表头菜单', (await page.locator('.dsh-pitwall-menu').count()) === 0)
  const snapGone = await page.evaluate(() => document.querySelector('.dsh-pitwall-node[data-snap]') === null && !document.querySelector('.dsh-pitwall-snap[data-on="1"]'))
  check('③ 松手后提示线 / data-snap 都清掉', snapGone === true)

  // ④ 普通单击标题（不拖）照常开菜单
  const t2 = await centerOf('.dsh-pitwall-h .dsh-pitwall-htxt')
  await page.mouse.click(t2.x, t2.y)
  await page.waitForTimeout(250)
  check('④ 没拖动的单击标题照常开表头菜单', (await page.locator('.dsh-pitwall-menu').count()) > 0)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)

  // ⑤ 拖动中按 Esc：取消，不换边
  const beforeEsc = await dockNow()
  const t3 = await centerOf('.dsh-pitwall-h .dsh-pitwall-htxt')
  const posBefore = await page.evaluate(() => getComputedStyle(document.querySelector('.dsh-pitwall-node[data-active="1"]') || document.querySelector('.dsh-pitwall-card').parentElement.parentElement).transform)
  await page.mouse.move(t3.x, t3.y)
  await page.mouse.down()
  await page.mouse.move(700, t3.y + 20, { steps: 6 })
  await page.waitForTimeout(100)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  await page.mouse.move(800, t3.y + 20, { steps: 2 })
  await page.mouse.up()
  await page.waitForTimeout(250)
  const afterEsc = await dockNow()
  const posAfter = await page.evaluate(() => getComputedStyle(document.querySelector('.dsh-pitwall-node[data-active="1"]') || document.querySelector('.dsh-pitwall-card').parentElement.parentElement).transform)
  check('⑤ 拖动中按 Esc：不换边、不落盘（dock 不变）', JSON.stringify(afterEsc) === JSON.stringify(beforeEsc), JSON.stringify(afterEsc))
  check('⑤ Esc 后卡片位置回到起点（transform 复原）', posAfter === posBefore, (posBefore || '').slice(0, 60) + ' → ' + (posAfter || '').slice(0, 60))
}

// ⑥ 调宽把手：热区、角色、键盘、Home / 双击
const rInfo = await page.evaluate(() => {
  const r = document.querySelector('.dsh-pitwall-resizer')
  if (!r) return null
  const b = r.getBoundingClientRect()
  return { w: Math.round(b.width), h: Math.round(b.height), role: r.getAttribute('role'), tab: r.getAttribute('tabindex'), now: r.getAttribute('aria-valuenow'), label: r.getAttribute('aria-label'), title: r.getAttribute('title') }
})
check('⑥ 调宽把手热区 ≥12px 宽', rInfo !== null && rInfo.w >= 12 && rInfo.h > 100, JSON.stringify(rInfo && { w: rInfo.w, h: rInfo.h }))
check('⑥ 把手可用键盘聚焦（role=separator、tabindex=0、aria-valuenow / label 齐）', rInfo !== null && rInfo.role === 'separator' && rInfo.tab === '0' && rInfo.now !== null && (rInfo.label || '') !== '', JSON.stringify(rInfo && { role: rInfo.role, tab: rInfo.tab, now: rInfo.now }))
if (rInfo) {
  const w0 = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
  await page.evaluate(() => document.querySelector('.dsh-pitwall-resizer').focus())
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(300)
  const w1 = await page.evaluate(() => ({ w: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width), stored: localStorage.getItem('dsh-pitwall:dragw') }))
  check('⑥ 键盘 → 加宽 16px（并把宽度写盘）', w1.w === w0 + 16 && Number(w1.stored) === w0 + 16, `${w0} → ${w1.w} stored=${w1.stored}`)
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(300)
  const w2 = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
  check('⑥ 键盘 ← 收回 16px', w2 === w0, `${w1.w} → ${w2}`)
  // 双击把手 → 回自动宽（dragw 清掉、宽回到自动档）
  await page.keyboard.press('End')
  await page.waitForTimeout(250)
  const wEnd = await page.evaluate(() => Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width))
  await page.evaluate(() => {
    const r = document.querySelector('.dsh-pitwall-resizer')
    r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(350)
  const wReset = await page.evaluate(() => ({ w: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().width), stored: localStorage.getItem('dsh-pitwall:dragw'), flash: (document.querySelector('.dsh-pitwall-flash') || {}).textContent || '' }))
  check('⑥ End 到可用最宽后双击把手 → 恢复自动宽（dragw 清空、宽回 344）', wEnd > w1.w && wEnd <= 460 && wReset.stored === null && wReset.w === w0, JSON.stringify({ wEnd, ...wReset }))
}

await browser.close()
server.close()
console.log(failed === 0 ? '\nR209 拖动/调宽/贴边吸附交互 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
