// R231 — 四角停靠（先生：「添加新功能：调整插件窗口位置，左下和右下，左上和右上。」）
//
// 守：① 表头右键菜单有「停靠位置」四角项（左上/右上/左下/右下），有选中态、键盘可达、菜单与四项不出视口；
//     ② 左上/左下贴左停靠线（让开会话栏、不压列表），右上/右下贴右线（vw−w−EDGE）；
//        上两角顶边钉 EDGE 向下长，下两角底边钉 vh−EDGE（卡片增高/收缩时底边不动、向上伸缩）；
//     ③ 窄版（compact 264）同样四角可达、下两角增删行改高度底边不动；高度把手拖高也不掉角且底边不动；
//     ④ 手动拖表头位移 > 阈值干净退出四角并按自由落点停住（不被拉回角上）；单击表头不动四角；
//     ⑤ 双击表头复位回 { side:'right', center:true, top:0 } 三键；刷新后四角从 localStorage 恢复；
//     ⑥ 旧 localStorage（无 corner）与非法 corner 向后兼容；非四角 writeDock 只写三键；
//     ⑦ 纯计算 cornerPosOf 边界（窄视口/矮视口防出屏夹紧）与菜单键盘导航兼容。
import { startServer, launch, openBoard, contextMenu, expandMenuMore, FIXTURES, CLIENT } from './harness.mjs'

const PORT = 9247
const EDGE = 10
let failed = 0
let passed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) } else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const now = Date.now()
const TOTAL_N = 22
const allIds = []
for (let i = 0; i < TOTAL_N; i += 1) allIds.push('C' + i)
const mkById = () => {
  const byId = {}
  for (let i = 0; i < TOTAL_N; i += 1) {
    byId['C' + i] = { id: 'C' + i, title: '停靠测试会话 ' + i, cwd: 'D:/proj/' + (i % 3), updatedAt: now - (i < 12 ? (i + 1) * 60e3 : (i + 2) * 86400e3), blank: false, origin: 'user' }
  }
  return byId
}
const byId = mkById()
const serverSessions = {}
for (let i = 0; i < TOTAL_N; i += 1) {
  serverSessions['C' + i] = { total: 1000 + i, failed: false, plan: false, ctx: null, todos: null, events: null, title: '停靠测试会话 ' + i, model: { provider: 'x', model: 'y' }, cwd: 'D:/proj', phase: i < 12 ? 'run' : 'idle' }
}
const dataFor = (nRun) => {
  const count = Math.max(1, Math.min(TOTAL_N, nRun))
  const status = {}
  for (let i = 0; i < TOTAL_N; i += 1) status['C' + i] = i < count ? { running: true } : {}
  return { ids: allIds.slice(0, count), byId, status }
}
const pushRows = (page, nRun) => {
  const d = dataFor(nRun)
  return page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), d)
}

const baseLs = { expanded: '1', hinted: '1', width: 'full', skin: 'neutral', fx: 'off', filter: 'all', showall: '1', dragh: '' }
const mkBeforeMount = (extraLs, dockVal) => async (p) => {
  await p.evaluate((arg) => {
    localStorage.clear()
    for (const [k, v] of Object.entries(arg.ls)) { if (v !== null && v !== undefined && v !== '') localStorage.setItem('dsh-pitwall:' + k, v) }
    if (arg.dockVal !== undefined) localStorage.setItem('dsh-pitwall:dock', typeof arg.dockVal === 'string' ? arg.dockVal : JSON.stringify(arg.dockVal))
    const bar = document.createElement('div')
    bar.className = 'sidebarCol'
    bar.setAttribute('data-test-sb', '1')
    bar.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:100vh;z-index:1;pointer-events:none;background:#15171a'
    document.body.appendChild(bar)
    window.__current = 'C0'
  }, { ls: Object.assign({}, baseLs, extraLs || {}), dockVal })
  await pushRows(p, 3)
}

const geom = (page) => page.evaluate(() => {
  const el = document.querySelector('.dsh-pitwall-card')
  if (!el) return null
  const r = el.getBoundingClientRect()
  const c = document.querySelector('.dsh-pitwall-card').closest('.dsh-pitwall-node')
  return {
    left: +r.left.toFixed(1), top: +r.top.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1),
    w: +r.width.toFixed(1), h: +r.height.toFixed(1),
    nodeH: c ? +c.getBoundingClientRect().height.toFixed(1) : 0,
    mode: el.getAttribute('data-mode'), side: el.getAttribute('data-dock'),
    dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || 'null'),
    vw: window.innerWidth, vh: window.innerHeight,
  }
})
const rowCount = (page) => page.evaluate(() => document.querySelectorAll('.dsh-pitwall-row').length)

const menuInfo = (page) => page.evaluate(() => {
  const m = document.querySelector('.dsh-pitwall-menu')
  if (!m) return null
  const r = m.getBoundingClientRect()
  const btns = Array.from(m.querySelectorAll('button'))
  const corners = btns.filter((b) => b.hasAttribute('data-corner')).map((b) => {
    const br = b.getBoundingClientRect()
    return { k: b.getAttribute('data-corner'), text: (b.textContent || '').trim(), role: b.getAttribute('role'), tabIndex: b.tabIndex, on: b.getAttribute('data-on'), top: +br.top.toFixed(1), bottom: +br.bottom.toFixed(1), h: +br.height.toFixed(1), visible: br.height > 0 && br.width > 0 && br.bottom <= r.bottom + 1 && br.top >= r.top - 1 }
  })
  return { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1), h: +r.height.toFixed(1), vw: window.innerWidth, vh: window.innerHeight, corners, roles: corners.map((c) => c.role), totalBtns: btns.length }
})

async function openMenu(page) {
  // R240：窄版已无表头，菜单入口移到底栏；满宽仍走 .dsh-pitwall-h
  const mode = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    return card ? card.getAttribute('data-mode') : null
  })
  await contextMenu(page.locator(mode === 'compact' ? '.dsh-pitwall-foot' : '.dsh-pitwall-h').first(), { timeout: 4000 })
  await page.waitForTimeout(350)
  // R262：窄版菜单的四角停靠在「更多…」里，先展开再取四角
  await expandMenuMore(page)
}
async function pickCorner(page, key) {
  const loc = page.locator('.dsh-pitwall-menu button[data-corner="' + key + '"]')
  try { await loc.click({ timeout: 3000 }) } catch (_) { await loc.evaluate((el) => el.click()) }
  await page.waitForTimeout(650)
}

const server = await startServer(PORT, { sessions: serverSessions, totals: {}, archived: [] })
const browser = await launch()
try {
  // ── A. 满宽（1000×760）菜单入口、四角切换、底边锚定、拖动/复位、刷新 ──────────
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: mkBeforeMount(),
  })
  await page.waitForTimeout(600)

  // 纯计算边界（不依赖视口）：__spec.__test.cornerPosOf
  const pure = await page.evaluate(() => {
    const t = window.__spec.factory((id) => window.React).__test
    return {
      tl: t.cornerPosOf('tl', 1000, 760, 344, 300, 240),
      tr: t.cornerPosOf('tr', 1000, 760, 344, 300, 240),
      bl: t.cornerPosOf('bl', 1000, 760, 344, 300, 240),
      br: t.cornerPosOf('br', 1000, 760, 344, 300, 240),
      narrowLeft: t.cornerPosOf('bl', 300, 760, 344, 200, 280),
      narrowRight: t.cornerPosOf('br', 300, 760, 344, 200, 0),
      shortBottom: t.cornerPosOf('bl', 1000, 200, 344, 380, 52),
      shortTop: t.cornerPosOf('tl', 1000, 200, 344, 380, 52),
      normBad: t.normCorner('middle'),
      normGood: t.normCorner('br'),
      isCornerBad: t.isCornerKey(''),
    }
  })
  check('纯计算四角：tl/bl 同左线 250（侧栏 240+10），tr/br 同右线 646（1000−344−10）',
    pure.tl.x === 250 && pure.bl.x === 250 && pure.tr.x === 646 && pure.br.x === 646, JSON.stringify(pure))
  check('纯计算上下锚定：tl/tr y=10，bl/br y=vh−10−h=450；非法角归一、isCornerKey("")=false',
    pure.tl.y === 10 && pure.tr.y === 10 && pure.bl.y === 450 && pure.br.y === 450 && pure.normBad === '' && pure.normGood === 'br' && pure.isCornerBad === false)
  check('纯计算边界：窄视口 300/侧栏 280 夹紧到 EDGE=10 不溢出；矮视口 200/卡高 380 下两角顶边夹紧 ≥EDGE、上角顶边=EDGE',
    pure.narrowLeft.x === 10 && pure.narrowRight.x === 10 && pure.shortBottom.y === 10 && pure.shortTop.y === 10,
    JSON.stringify({ nl: pure.narrowLeft, nr: pure.narrowRight, sb: pure.shortBottom }))

  // A1. 菜单入口
  await openMenu(page)
  let m = await menuInfo(page)
  check('右键表头打开菜单：4 个四角项齐全、文案为左上/右上/左下/右下、role=menuitem',
    m !== null && m.corners.length === 4 && JSON.stringify(m.corners.map((c) => c.k)) === '["tl","tr","bl","br"]'
      && JSON.stringify(m.corners.map((c) => c.text)) === '["左上","右上","左下","右下"]' && m.corners.every((c) => c.role === 'menuitem' && c.tabIndex === 0),
    m ? JSON.stringify(m.corners.map((c) => c.text)) : 'no menu')
  check('菜单整体与 4 个四角项都在视口内且未被滚动裁切（bottom ≤ vh）',
    m !== null && m.top >= 0 && m.bottom <= m.vh && m.corners.every((c) => c.visible && c.bottom <= m.vh),
    m ? `menu ${m.top}..${m.bottom}/${m.vh} items=${JSON.stringify(m.corners.map((c) => c.bottom))}` : 'no menu')

  // A2. 点「左上」
  await pickCorner(page, 'tl')
  let g = await geom(page)
  m = await menuInfo(page)
  check('点「左上」：卡片贴左停靠线（left≈250 ≥ 侧栏 240 不压列表）且顶边≈EDGE=10，菜单已关闭',
    g.left >= 240 && Math.abs(g.left - 250) <= 2 && Math.abs(g.top - EDGE) <= 2 && m === null,
    JSON.stringify({ left: g.left, top: g.top }))
  check('点「左上」后存盘含 corner:"tl" 且 side 同步为 left、center=false',
    g.dock !== null && g.dock.corner === 'tl' && g.dock.side === 'left' && g.dock.center === false, JSON.stringify(g.dock))

  await openMenu(page)
  m = await menuInfo(page)
  check('处于左上角时仅「左上」菜单项 data-on="1" 选中态',
    m !== null && m.corners.filter((c) => c.on === '1').length === 1 && m.corners[0].on === '1', m ? JSON.stringify(m.corners.map((c) => c.on)) : 'no menu')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)

  // A3. 四角循环切换（tl → tr → bl → br 记录坐标）
  const cornersPos = { tl: g }
  await openMenu(page); await pickCorner(page, 'tr'); cornersPos.tr = await geom(page)
  await openMenu(page); await pickCorner(page, 'bl'); cornersPos.bl = await geom(page)
  await openMenu(page); await pickCorner(page, 'br'); cornersPos.br = await geom(page)
  const cp = cornersPos
  check('四角切换：tl/bl 同 x（左线≈250）、tr/br 同 x（右线≈vw−w−10），且不压左侧会话栏',
    Math.abs(cp.tl.left - cp.bl.left) <= 1 && Math.abs(cp.tr.left - cp.br.left) <= 1 && cp.bl.left >= 240
      && Math.abs(cp.br.left - (cp.br.vw - cp.br.w - EDGE)) <= 2 && cp.br.left > cp.bl.left + 200,
    JSON.stringify({ tlX: cp.tl.left, blX: cp.bl.left, trX: cp.tr.left, brX: cp.br.left, w: cp.br.w }))
  check('四角切换：tl/tr top≈EDGE(10)、bl/br bottom≈vh−EDGE(750)、四张卡完整在视口内',
    Math.abs(cp.tl.top - EDGE) <= 2 && Math.abs(cp.tr.top - EDGE) <= 2
      && Math.abs(cp.bl.bottom - (cp.bl.vh - EDGE)) <= 2 && Math.abs(cp.br.bottom - (cp.br.vh - EDGE)) <= 2
      && [cp.tl, cp.tr, cp.bl, cp.br].every((x) => x.top >= EDGE - 2 && x.bottom <= x.vh - EDGE + 2 && x.left >= 0 && x.right <= x.vw),
    JSON.stringify({ tlTop: cp.tl.top, trTop: cp.tr.top, blBottom: cp.bl.bottom, brBottom: cp.br.bottom }))
  check('四角切换 side 同步：tl/bl→left、tr/br→right（卡片 data-dock 与 dock.side 一致）',
    cp.tl.side === 'left' && cp.bl.side === 'left' && cp.tr.side === 'right' && cp.br.side === 'right'
      && cp.bl.dock.side === 'left' && cp.br.dock.side === 'right')

  // A4. 底边锚定联动（满宽 br 增删行改变高度 ≥40px）
  await pushRows(page, 2)
  await page.waitForTimeout(700)
  const beforeGrow = await geom(page)
  await pushRows(page, 11)
  await page.waitForTimeout(900)
  const afterGrow = await geom(page)
  check('满宽右下底边锚定：增行使卡片高度变化 ≥40px，底边仍钉在 vh−EDGE（±3px）、顶边向上移动',
    Math.abs(afterGrow.h - beforeGrow.h) >= 40 && Math.abs(afterGrow.bottom - (afterGrow.vh - EDGE)) <= 3
      && afterGrow.top < beforeGrow.top - 30 && Math.abs(beforeGrow.bottom - (beforeGrow.vh - EDGE)) <= 3,
    JSON.stringify({ h: [beforeGrow.h, afterGrow.h], bottom: [beforeGrow.bottom, afterGrow.bottom], target: beforeGrow.vh - EDGE, tops: [beforeGrow.top, afterGrow.top], rows: [2, 11] }))
  await pushRows(page, 2)
  await page.waitForTimeout(700)
  const afterShrink = await geom(page)
  check('满宽右下删回原行：卡片收回高度且底边仍钉在 vh−EDGE（±3px）',
    afterShrink.h < afterGrow.h - 40 && Math.abs(afterShrink.bottom - (afterShrink.vh - EDGE)) <= 3,
    JSON.stringify({ h: [afterGrow.h, afterShrink.h], bottom: afterShrink.bottom }))

  // 左上角高度变化时顶边不动
  await openMenu(page); await pickCorner(page, 'tl')
  await pushRows(page, 10)
  await page.waitForTimeout(800)
  const tlGrow = await geom(page)
  check('左上角顶边锚定：增行撑高卡片后 top 仍≈EDGE（±2px）', Math.abs(tlGrow.top - EDGE) <= 2 && tlGrow.h > beforeGrow.h, `top=${tlGrow.top} h=${tlGrow.h}`)

  // 满宽高度把手拖动不清掉 corner、底边不动（测完按 Home 恢复自动高，不污染后续 dragH）
  await pushRows(page, 3)
  await page.waitForTimeout(700)
  await openMenu(page); await pickCorner(page, 'br')
  const hrBox = await page.locator('.dsh-pitwall-hresizer').boundingBox()
  const beforeHRes = await geom(page)
  await page.mouse.move(hrBox.x + hrBox.width / 2, hrBox.y + hrBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(hrBox.x + hrBox.width / 2, hrBox.y - 60, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(700)
  const afterHRes = await geom(page)
  check('右下拖高度把手收矮卡片：corner 仍为 br、底边仍钉在 vh−EDGE（±3px）且高度变化 ≥30px',
    afterHRes.dock !== null && afterHRes.dock.corner === 'br' && Math.abs(afterHRes.bottom - (afterHRes.vh - EDGE)) <= 3 && beforeHRes.h - afterHRes.h >= 30,
    JSON.stringify({ corner: afterHRes.dock && afterHRes.dock.corner, h: [beforeHRes.h, afterHRes.h], bottom: afterHRes.bottom }))
  const widthBefore = afterHRes.w
  const wrBox = await page.locator('.dsh-pitwall-resizer').first().boundingBox()
  await page.mouse.move(wrBox.x + wrBox.width / 2, wrBox.y + wrBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(wrBox.x + wrBox.width / 2 - 60, wrBox.y + wrBox.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(700)
  const afterWKey = await geom(page)
  check('右下拖宽度把手调宽：corner 仍为 br、底边仍钉在 vh−EDGE（±3px）、实际宽度发生变化（≥20px）',
    afterWKey.dock !== null && afterWKey.dock.corner === 'br' && Math.abs(afterWKey.bottom - (afterWKey.vh - EDGE)) <= 3 && Math.abs(afterWKey.w - widthBefore) >= 20,
    JSON.stringify({ w: [widthBefore, afterWKey.w], bottom: afterWKey.bottom, corner: afterWKey.dock && afterWKey.dock.corner }))
  await page.evaluate(() => document.querySelector('.dsh-pitwall-hresizer').focus())
  await page.keyboard.press('Home')
  await page.waitForTimeout(1900)

  // A5. 单击表头不退出四角；拖动 >40px 退出四角并停在落点
  await page.locator('.dsh-pitwall-htxt').first().click({ timeout: 4000 })
  await page.waitForTimeout(350)
  const afterClick = await geom(page)
  check('单纯单击表头（位移 0）不丢失四角状态（仍 br，localStorage 仍含 corner）',
    afterClick.dock !== null && afterClick.dock.corner === 'br' && Math.abs(afterClick.bottom - (afterClick.vh - EDGE)) <= 2,
    JSON.stringify(afterClick.dock))
  if (await page.locator('.dsh-pitwall-menu').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(200) }

  const gDrag0 = await geom(page)
  const txtBox = await page.locator('.dsh-pitwall-htxt').first().boundingBox()
  const sx = txtBox.x + txtBox.width / 2
  const sy = txtBox.y + txtBox.height / 2
  const dropTop = Math.max(20, Math.min(gDrag0.vh - gDrag0.h - 20, Math.round(gDrag0.vh / 2 - gDrag0.h / 2 - 110)))
  const offsetX = sx - gDrag0.left
  const ex = Math.round(270 + offsetX) // 让松手时卡片中心在窗口左半边 → 按现有规则吸附到左侧线
  const ey = dropTop + (sy - gDrag0.top)
  const dx = ex - sx
  const dy = ey - sy
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move(sx + dx, sy + dy, { steps: 12 })
  await page.mouse.up()
  await page.waitForTimeout(700)
  const afterDrag = await geom(page)
  check('拖动表头位移 >40px 松手退出四角：存盘无 corner 键、卡片不被拉回右下角（top 离原右下顶边 >40px）',
    (afterDrag.dock === null || afterDrag.dock.corner === undefined || afterDrag.dock.corner === '')
      && !JSON.stringify(afterDrag.dock).includes('"corner"') && Math.abs(afterDrag.top - gDrag0.top) > 40,
    JSON.stringify({ dock: afterDrag.dock, top: afterDrag.top, wasTop: gDrag0.top, dropTop }))
  check('拖动松手后按现有自由吸附规则停住（top≈落点 ±4px、水平按中点规则吸到左侧线、不回原右下底角）',
    Math.abs(afterDrag.top - dropTop) <= 4 && afterDrag.dock.side === 'left' && Math.abs(afterDrag.left - 250) <= 2
      && Math.abs(afterDrag.bottom - (afterDrag.vh - EDGE)) > 20,
    JSON.stringify({ top: afterDrag.top, wantTop: dropTop, left: afterDrag.left, dock: afterDrag.dock }))

  // A6. 双击表头 resetDock 恢复三键与右侧居中
  await openMenu(page); await pickCorner(page, 'bl')
  await page.evaluate(() => {
    const grip = document.querySelector('.dsh-pitwall-grip')
    grip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
  })
  await page.waitForTimeout(700)
  const afterReset = await geom(page)
  check('双击表头复位：存盘精确回到 { side:"right", center:true, top:0 } 三键、无 corner',
    afterReset.dock !== null && Object.keys(afterReset.dock).sort().join(',') === 'center,side,top'
      && afterReset.dock.side === 'right' && afterReset.dock.center === true && afterReset.dock.top === 0,
    JSON.stringify(afterReset.dock))
  check('复位后卡片位置回右侧居中：right≈vw−10 且顶边接近 (vh−h)/2（容差 ±12px）',
    Math.abs(afterReset.right - (afterReset.vw - EDGE)) <= 2 && Math.abs(afterReset.top - Math.round((afterReset.vh - afterReset.h) / 2)) <= 12,
    JSON.stringify({ right: afterReset.right, top: afterReset.top, h: afterReset.h, vh: afterReset.vh }))

  // A7. 刷新页面后从 localStorage 恢复四角
  await openMenu(page); await pickCorner(page, 'tr')
  const beforeReload = await geom(page)
  await page.reload()
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await page.evaluate(() => {
    const bar = document.createElement('div')
    bar.className = 'sidebarCol'
    bar.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:100vh;z-index:1;pointer-events:none;background:#15171a'
    document.body.appendChild(bar)
  })
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate((arg) => { window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))); window.__mount() }, dataFor(3))
  await page.waitForTimeout(1600)
  const afterReload = await geom(page)
  check('刷新页面重新挂载后：右上角从 localStorage 恢复（top≈EDGE、right≈vw−EDGE、localStorage corner=tr）',
    afterReload.dock !== null && afterReload.dock.corner === 'tr' && Math.abs(afterReload.top - EDGE) <= 2
      && Math.abs(afterReload.right - (afterReload.vw - EDGE)) <= 2 && Math.abs(afterReload.left - beforeReload.left) <= 2,
    JSON.stringify({ beforeL: beforeReload.left, after: { left: afterReload.left, top: afterReload.top, right: afterReload.right, dock: afterReload.dock } }))

  // A8. 菜单键盘导航兼容（新菜单项 role=menuitem 在导航集合里、ArrowDown 能走到四角项并 Enter 生效）
  await openMenu(page)
  await page.keyboard.press('Home')
  await page.waitForTimeout(80)
  let reached = false
  for (let i = 0; i < 30; i += 1) {
    const k = await page.evaluate(() => { const a = document.activeElement; return a && a.hasAttribute('data-corner') ? a.getAttribute('data-corner') : '' })
    if (k === 'br') { reached = true; break }
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(50)
  }
  await page.keyboard.press('Enter')
  await page.waitForTimeout(650)
  const afterKey = await geom(page)
  check('键盘 Home + ArrowDown 能聚焦到「右下」菜单项并按 Enter 生效（br、菜单关闭）',
    reached && afterKey.dock !== null && afterKey.dock.corner === 'br' && (await page.locator('.dsh-pitwall-menu').count()) === 0,
    JSON.stringify({ reached, dock: afterKey.dock }))

  // A9. 旧 localStorage 无 corner 字段 + 非法 corner 归一（用 readDock/writeDock 直接测 + 页面加载测）
  await page.evaluate(() => {
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 40 }))
  })
  const legacyRead = await page.evaluate(() => {
    const t = window.__spec.factory((id) => window.React).__test
    const legacy = t.readDock()
    t.writeDock({ side: 'left', center: false, top: 40, corner: '' })
    const rewrittenLegacy = JSON.parse(localStorage.getItem('dsh-pitwall:dock'))
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: true, top: 99, corner: 'bogus' }))
    const badCorner = t.readDock()
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: true, top: 0, corner: 'bl' }))
    const syncSide = t.readDock()
    return { legacy, rewrittenLegacy, badCorner, syncSide }
  })
  check('readDock/writeDock 兼容：旧 {side:"left",center:false,top:40} 读出 corner="" 且 top=40；writeDock 非四角只写三键',
    legacyRead.legacy.corner === '' && legacyRead.legacy.side === 'left' && legacyRead.legacy.top === 40 && legacyRead.legacy.center === false
      && JSON.stringify(legacyRead.rewrittenLegacy) === '{"side":"left","center":false,"top":40}', JSON.stringify(legacyRead.rewrittenLegacy))
  check('readDock 对非法 corner 归一为 ""、对合法 bl 顺带把 side 规范为 left 且 center=false',
    legacyRead.badCorner.corner === '' && legacyRead.badCorner.side === 'right' && legacyRead.syncSide.corner === 'bl' && legacyRead.syncSide.side === 'left' && legacyRead.syncSide.center === false,
    JSON.stringify({ bad: legacyRead.badCorner, sync: legacyRead.syncSide }))

  // 用旧格式重新挂载真实卡片验证 top≈40 不强制进角
  await page.evaluate(() => localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 40 })))
  await page.reload()
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate((arg) => { window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))); window.__mount() }, dataFor(3))
  await page.waitForTimeout(1600)
  const legacyGeom = await geom(page)
  check('页面预置旧 localStorage {side:left,center:false,top:40}：实际卡片 top≈40（±2）、side=left 不强制进角',
    Math.abs(legacyGeom.top - 40) <= 2 && legacyGeom.side === 'left', JSON.stringify({ top: legacyGeom.top, side: legacyGeom.side }))

  // A10. 窄视口/矮视口菜单不出视口（480×380 视口下右键表头，菜单与 4 个四角项仍在视口内）
  await page.setViewportSize({ width: 480, height: 380 })
  await page.waitForTimeout(500)
  await openMenu(page)
  m = await menuInfo(page)
  check('矮视口（480×380）右键表头：菜单外框与 4 个四角项 bottom 均 ≤ vh（不超出视口）',
    m !== null && m.top >= 0 && m.bottom <= m.vh && m.corners.length === 4 && m.corners.every((c) => c.visible && c.bottom <= m.vh),
    m ? JSON.stringify({ menu: [m.top, m.bottom], vh: m.vh, itemsBottom: m.corners.map((c) => c.bottom) }) : 'no menu')
  await ctx.close()

  // ── B. 窄版（compact 264）四角、底边锚定与右键选角 ──────────────────────────
  const b = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 1000, height: 860 }, deviceScaleFactor: 1 },
    beforeMount: mkBeforeMount({ width: 'compact' }, { side: 'right', center: true, top: 0 }),
  })
  await b.page.waitForTimeout(500)
  await openMenu(b.page)
  await pickCorner(b.page, 'bl')
  const bg1 = await geom2(b.page)
  await pushRows(b.page, 12)
  await b.page.waitForTimeout(900)
  const bg2 = await geom2(b.page)
  await pushRows(b.page, 3)
  await b.page.waitForTimeout(900)
  const bg3 = await geom2(b.page)
  check('窄版右键表头选「左下」生效：宽 264、left 贴左线≈250 不压侧栏、底边≈vh−10',
    bg1.mode === 'compact' && Math.abs(bg1.w - 264) <= 2 && bg1.left >= 240 && Math.abs(bg1.left - 250) <= 2
      && Math.abs(bg1.bottom - (bg1.vh - EDGE)) <= 2,
    JSON.stringify({ mode: bg1.mode, w: bg1.w, left: bg1.left, bottom: bg1.bottom, vh: bg1.vh }))
  check('窄版左下内容增减高度变化 ≥40px：底边始终钉在 vh−EDGE（±3px），顶边向下收/向上长',
    Math.abs(bg2.h - bg1.h) >= 40 && Math.abs(bg2.bottom - (bg2.vh - EDGE)) <= 3
      && Math.abs(bg3.bottom - (bg3.vh - EDGE)) <= 3 && bg2.top < bg1.top - 30 && Math.abs(bg3.h - bg1.h) <= 4,
    JSON.stringify({ h: [bg1.h, bg2.h, bg3.h], bottom: [bg1.bottom, bg2.bottom, bg3.bottom], wantBottom: bg1.vh - EDGE, rows: [await rowCount(b.page)] }))

  await openMenu(b.page)
  await pickCorner(b.page, 'br')
  const bgR = await geom2(b.page)
  await pushRows(b.page, 10)
  await b.page.waitForTimeout(900)
  const bgR2 = await geom2(b.page)
  check('窄版右键切换「右下」：右线≈vw−w−10（宽仍 264），增行高度变大底边仍钉在 vh−EDGE',
    bgR.mode === 'compact' && Math.abs(bgR.w - 264) <= 2 && Math.abs(bgR.right - (bgR.vw - EDGE)) <= 2
      && bgR2.h > bgR.h + 30 && Math.abs(bgR2.bottom - (bgR2.vh - EDGE)) <= 3,
    JSON.stringify({ w: bgR.w, right: bgR.right, h: [bgR.h, bgR2.h], bottom: bgR2.bottom }))

  await b.ctx.close()
} finally {
  await browser.close()
  server.close()
}

async function geom2(page) { return geom(page) }

console.log(failed === 0 ? `\nR231 四角停靠 ${passed} 条断言全部通过 ✅` : `\nR231 有 ${failed} 条失败（已过 ${passed} 条）`)
process.exit(failed === 0 ? 0 : 1)
