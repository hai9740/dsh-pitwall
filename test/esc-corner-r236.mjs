// R236 — Esc 优先级与四角浮窗避让 0.4 右栏（端口独占 9299）
// 覆盖：① 菜单/快捷键浮层 Esc 只关自身不收起看板、不冒泡宿主、焦点归还；
//       ② 组字/文本框编辑不抢 Esc；③ 无浮层 Esc 照常收起且拦下事件；
//       ④ 右上/右下避让右栏（usePanelInfo 快照 + [data-rightbar-col] 缓存），
//          无右栏读数回退 R231 原坐标，左角不动，展开/收起切换跟随且不重复写 transform。
import { startServer, launch, openBoard, contextMenu, FIXTURES, CLIENT } from './harness.mjs'

const PORT = Number(process.env.R236_PORT || 9299)
const EDGE = 10
const VW = 1200
const VH = 760
const SIDEBAR = 240
const RIGHTBAR_RATIO = 0.45
const RIGHT_PANEL_LEFT = Math.round(VW * (1 - RIGHTBAR_RATIO)) // 660
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const now = Date.now()
const IDS = ['r1', 'r2', 'r3', 'r4']
const BY_ID = {}
const STATUS = new Map()
IDS.forEach((id, i) => {
  BY_ID[id] = { id, title: 'R236 会话 ' + (i + 1), cwd: 'D:/proj/' + i, updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
  STATUS.set(id, { running: true })
})
const seed = () => ({ ids: IDS, byId: BY_ID, status: STATUS })

const BASE_LS = {
  expanded: '1', hinted: '1', width: 'full', skin: 'neutral', fx: 'off',
  filter: 'all', showall: '1', demo: 'off',
}
const setRightbar = async (page, left) => {
  await page.evaluate((v) => {
    const old = document.querySelector('[data-test-rightbar]')
    if (old !== null) old.remove()
    if (typeof v === 'number' && v > 0) {
      const col = document.createElement('div')
      col.setAttribute('data-rightbar-col', '')
      col.setAttribute('data-test-rightbar', '1')
      col.style.cssText = 'position:fixed;top:0;bottom:0;left:' + v + 'px;width:' + (window.innerWidth - v) + 'px;z-index:1;pointer-events:none;background:#1b1d22'
      document.body.appendChild(col)
      window.__panelInfo = { activePanel: 's1', rightbarLeft: v }
    } else {
      window.__panelInfo = { activePanel: 's1' }
    }
    if (typeof window.__pitwallSyncRightbar === 'function') window.__pitwallSyncRightbar()
    window.dispatchEvent(new Event('resize'))
  }, left)
  await page.waitForTimeout(250)
}
const remount = async (page, dockVal) => {
  await page.evaluate((d) => {
    for (const [k, v] of Object.entries(window.__r236BaseLs)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', typeof d === 'string' ? d : JSON.stringify(d))
    window.__hostEsc = 0
    window.__panelInfo = { activePanel: 's1' }
    const old = document.querySelector('[data-test-rightbar]')
    if (old !== null) old.remove()
  }, dockVal)
  await page.reload()
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await page.evaluate((arg) => {
    window.__r236BaseLs = arg.ls
    window.__r236Sidebar = arg.sidebar
    window.__usePanelInfo = function (select) { var info = window.__panelInfo; return typeof select === 'function' ? select(info) : info }
    window.__panelInfo = { activePanel: 's1' }
    window.__hostEsc = 0
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__hostEsc = (window.__hostEsc || 0) + 1 })
    const bar = document.createElement('div')
    bar.className = 'sidebarCol'
    bar.setAttribute('data-test-sb', '1')
    bar.style.cssText = 'position:fixed;left:0;top:0;width:' + arg.sidebar + 'px;height:100vh;z-index:1;pointer-events:none;background:#15171a'
    document.body.appendChild(bar)
  }, { ls: BASE_LS, sidebar: SIDEBAR })
  await page.addScriptTag({ path: CLIENT })
  const s = seed()
  await page.evaluate((arg) => { window.__set(arg.ids, arg.byId, arg.status); window.__mount() }, s)
  await page.waitForTimeout(900)
}
const snap = (page) => page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const r = card !== null ? card.getBoundingClientRect() : null
  const node = document.querySelector('.dsh-pitwall-node')
  return {
    card: r !== null ? { left: +r.left.toFixed(1), top: +r.top.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) } : null,
    active: card !== null && card.closest !== null ? card.closest('.dsh-pitwall-node').getAttribute('data-active') : null,
    expanded: localStorage.getItem('dsh-pitwall:expanded'),
    dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || 'null'),
    menu: !!document.querySelector('.dsh-pitwall-menu'),
    keys: !!document.querySelector('.dsh-pitwall-keys'),
    rail: !!document.querySelector('.dsh-pitwall-rail'),
    rows: document.querySelectorAll('.dsh-pitwall-row').length,
    hostEsc: window.__hostEsc || 0,
    focus: document.activeElement ? {
      tag: document.activeElement.tagName,
      cls: typeof document.activeElement.className === 'string' ? document.activeElement.className : '',
      inMenu: !!document.activeElement.closest && !!document.activeElement.closest('.dsh-pitwall-menu'),
      inRow: !!document.activeElement.closest && !!document.activeElement.closest('.dsh-pitwall-row'),
    } : null,
    vw: window.innerWidth, vh: window.innerHeight,
    transform: card !== null ? card.style.transform : '',
  }
})

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
try {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1000, hour: 14,
    context: { viewport: { width: VW, height: VH }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        window.__r236BaseLs = arg.ls
        window.__r236Sidebar = arg.sidebar
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__panelInfo = { activePanel: 's1' }
        window.__usePanelInfo = function (select) { var info = window.__panelInfo; return typeof select === 'function' ? select(info) : info }
        window.__hostEsc = 0
        window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__hostEsc = (window.__hostEsc || 0) + 1 })
        const bar = document.createElement('div')
        bar.className = 'sidebarCol'
        bar.setAttribute('data-test-sb', '1')
        bar.style.cssText = 'position:fixed;left:0;top:0;width:' + arg.sidebar + 'px;height:100vh;z-index:1;pointer-events:none;background:#15171a'
        document.body.appendChild(bar)
      }, { ls: BASE_LS, sidebar: SIDEBAR })
      const s = seed()
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, arg.status), s)
    },
  })

  // ── 1. 菜单打开按 Esc：只关菜单、不收起看板、不冒泡宿主、焦点归还触发者 ──────────
  await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 5000 })
  await page.waitForTimeout(250)
  let s = await snap(page)
  check('1a 右键行打开菜单且焦点在菜单内', s.menu && s.focus.inMenu, JSON.stringify({ menu: s.menu, focus: s.focus }))
  await page.evaluate(() => { window.__hostEsc = 0 })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  s = await snap(page)
  check('1b 菜单 Esc：菜单关闭、expanded 不变（看板没收起）', !s.menu && s.expanded === '1' && s.active === '1' && s.rows > 0, JSON.stringify({ menu: s.menu, expanded: s.expanded, active: s.active, rows: s.rows }))
  check('1c 菜单 Esc：事件未冒泡到宿主，焦点归还菜单触发者', s.hostEsc === 0 && s.focus.inRow, JSON.stringify({ hostEsc: s.hostEsc, focus: s.focus }))

  // 菜单开着但焦点在菜单外（例如表头）：全局 Esc 分支也必须只关菜单、不收看板、不冒泡
  await contextMenu(page.locator('.dsh-pitwall-row').first(), { timeout: 5000 })
  await page.waitForTimeout(200)
  await page.evaluate(() => { const h = document.querySelector('.dsh-pitwall-resizer'); if (h) h.focus(); window.__hostEsc = 0 })
  const outFocus = await page.evaluate(() => document.activeElement && (document.activeElement.classList ? document.activeElement.classList.contains('dsh-pitwall-resizer') : false))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  s = await snap(page)
  check('1d 菜单开且焦点在菜单外按 Esc：仅关菜单、看板不收起、事件不冒泡', outFocus && !s.menu && s.expanded === '1' && s.hostEsc === 0, JSON.stringify({ outFocus, menu: s.menu, expanded: s.expanded, hostEsc: s.hostEsc }))

  // ── 2. keysOpen 浮层 Esc：只关浮层、看板仍展开、不冒泡 ─────────────────────────
  await page.keyboard.press('Shift+Slash')
  await page.waitForTimeout(250)
  const keysAppeared = await snap(page)
  await page.evaluate(() => { window.__hostEsc = 0 })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  s = await snap(page)
  check('2a ? 打开快捷键浮层后按 Esc：只关浮层、看板仍展开', keysAppeared.keys && !s.keys && s.expanded === '1' && s.active === '1' && s.rows > 0, JSON.stringify({ keysOpen: keysAppeared.keys, keys: s.keys, expanded: s.expanded, rows: s.rows }))
  check('2b 快捷键浮层 Esc：事件未冒泡到宿主', s.hostEsc === 0, 'hostEsc=' + s.hostEsc)

  // ── 3. 无菜单/无浮层、非组字按 Esc：照常收起看板且拦下事件 ──────────────────────
  await page.evaluate(() => { window.__hostEsc = 0; if (document.activeElement && document.activeElement.blur) document.activeElement.blur() })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  s = await snap(page)
  check('3a 无浮层 Esc：看板照常收起（expanded 落盘 0、窄条在）', s.expanded === '0' && s.rail === true && s.active === '0', JSON.stringify({ expanded: s.expanded, rail: s.rail, active: s.active }))
  check('3b 看板收起 Esc：事件已 stopPropagation 不再冒泡宿主', s.hostEsc === 0, 'hostEsc=' + s.hostEsc)

  // ── 4. 模拟输入法组字 isComposing / keyCode 229：看板不收起、不拦事件 ────────────
  await remount(page, { side: 'right', center: false, top: 10, corner: 'br' })
  const comp1 = await page.evaluate(() => {
    window.__hostEsc = 0
    const e = new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229, isComposing: true, bubbles: true, cancelable: true })
    document.body.dispatchEvent(e)
    return { prevented: e.defaultPrevented, hostEsc: window.__hostEsc, expanded: localStorage.getItem('dsh-pitwall:expanded') }
  })
  await page.waitForTimeout(200)
  s = await snap(page)
  check('4a isComposing Esc：看板不收起、不拦事件', comp1.prevented === false && comp1.hostEsc === 1 && s.expanded === '1', JSON.stringify(comp1))
  const comp2 = await page.evaluate(() => {
    window.__hostEsc = 0
    const e = new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229, bubbles: true, cancelable: true })
    document.body.dispatchEvent(e)
    return { prevented: e.defaultPrevented, hostEsc: window.__hostEsc, expanded: localStorage.getItem('dsh-pitwall:expanded') }
  })
  await page.waitForTimeout(200)
  s = await snap(page)
  check('4b keyCode=229 Esc：看板不收起、事件照常冒泡', comp2.prevented === false && comp2.hostEsc === 1 && s.expanded === '1', JSON.stringify(comp2))
  // 焦点在搜索框输入时也交给输入框/宿主，不收起看板
  await page.evaluate(() => { const inp = document.querySelector('.dsh-pitwall-search input, input.dsh-pitwall-search'); if (inp) inp.focus(); window.__hostEsc = 0 })
  const focusedInput = await page.evaluate(() => document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'))
  if (focusedInput) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    s = await snap(page)
    check('4c 焦点在输入框按 Esc：由输入框自己处理、看板不收起', s.expanded === '1' && s.hostEsc === 0, JSON.stringify({ expanded: s.expanded, hostEsc: s.hostEsc }))
  } else {
    check('4c 焦点在输入框按 Esc：输入框可聚焦', false, '未找到搜索输入框')
  }

  // ── 5. 右上/右下 + 右栏占据右侧 45%：右停靠线左移到 rightPanelLeft，顶/底边仍锚定 ──
  await remount(page, { side: 'right', center: false, top: 10, corner: 'br' })
  await setRightbar(page, RIGHT_PANEL_LEFT)
  s = await snap(page)
  check('5a 右下 + 右栏 45%：卡片 right ≤ rightPanelLeft−EDGE 且不越过左侧会话栏',
    s.card !== null && s.card.right <= RIGHT_PANEL_LEFT - EDGE + 1 && s.card.left >= SIDEBAR + EDGE - 1,
    JSON.stringify({ card: s.card, rightPanelLeft: RIGHT_PANEL_LEFT }))
  check('5b 右下 + 右栏 45%：底边仍钉 vh−EDGE', s.card !== null && Math.abs(s.card.bottom - (VH - EDGE)) <= 2, JSON.stringify({ bottom: s.card && s.card.bottom, want: VH - EDGE }))
  await remount(page, { side: 'right', center: false, top: 10, corner: 'tr' })
  await setRightbar(page, RIGHT_PANEL_LEFT)
  s = await snap(page)
  check('5c 右上 + 右栏 45%：卡片 right ≤ rightPanelLeft−EDGE、顶边仍钉 EDGE',
    s.card !== null && s.card.right <= RIGHT_PANEL_LEFT - EDGE + 1 && Math.abs(s.card.top - EDGE) <= 2,
    JSON.stringify({ card: s.card, rightPanelLeft: RIGHT_PANEL_LEFT }))

  // ── 6. 右上/右下 + 无右栏信息：坐标与 R231 完全一致（回退不破） ──────────────────
  await setRightbar(page, null)
  s = await snap(page)
  check('6a 右上无右栏读数：右线回退 vw−EDGE、顶边 EDGE',
    s.card !== null && Math.abs(s.card.right - (VW - EDGE)) <= 2 && Math.abs(s.card.top - EDGE) <= 2,
    JSON.stringify({ card: s.card, wantRight: VW - EDGE }))
  await remount(page, { side: 'right', center: false, top: 10, corner: 'br' })
  await setRightbar(page, null)
  s = await snap(page)
  check('6b 右下无右栏读数：右线回退 vw−EDGE、底边 vh−EDGE',
    s.card !== null && Math.abs(s.card.right - (VW - EDGE)) <= 2 && Math.abs(s.card.bottom - (VH - EDGE)) <= 2,
    JSON.stringify({ card: s.card, wantRight: VW - EDGE, wantBottom: VH - EDGE }))

  // ── 7. 左上/左下 + 右栏展开：坐标不受影响 ──────────────────────────────────────
  await setRightbar(page, RIGHT_PANEL_LEFT)
  const brWithBar = await snap(page)
  await remount(page, { side: 'left', center: false, top: 10, corner: 'tl' })
  await setRightbar(page, RIGHT_PANEL_LEFT)
  const tlWithBar = await snap(page)
  check('7a 左上 + 右栏展开：贴左停靠线 sidebar+EDGE、顶边 EDGE',
    tlWithBar.card !== null && Math.abs(tlWithBar.card.left - (SIDEBAR + EDGE)) <= 2 && Math.abs(tlWithBar.card.top - EDGE) <= 2,
    JSON.stringify({ card: tlWithBar.card }))
  await remount(page, { side: 'left', center: false, top: 10, corner: 'bl' })
  await setRightbar(page, RIGHT_PANEL_LEFT)
  const blWithBar = await snap(page)
  check('7b 左下 + 右栏展开：贴左停靠线、底边 vh−EDGE，与左上同 x',
    blWithBar.card !== null && Math.abs(blWithBar.card.left - tlWithBar.card.left) <= 1 && Math.abs(blWithBar.card.bottom - (VH - EDGE)) <= 2,
    JSON.stringify({ card: blWithBar.card }))

  // ── 8. 右栏展开/收起切换跟随更新 + 同状态不重复写 transform ────────────────────
  await remount(page, { side: 'right', center: false, top: 10, corner: 'br' })
  await setRightbar(page, RIGHT_PANEL_LEFT)
  const p1 = await snap(page)
  await setRightbar(page, null)
  const p2 = await snap(page)
  await setRightbar(page, RIGHT_PANEL_LEFT)
  const p3 = await snap(page)
  check('8a 右栏展开→收起→再展开：右下卡片右边界跟随移动且可复位',
    p1.card.right <= RIGHT_PANEL_LEFT - EDGE + 1 && Math.abs(p2.card.right - (VW - EDGE)) <= 2
      && Math.abs(p3.card.right - p1.card.right) <= 1 && p2.card.right - p1.card.right > 300,
    JSON.stringify({ open: p1.card.right, closed: p2.card.right, reopen: p3.card.right }))
  const writes = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    let n = 0
    const mo = new MutationObserver(() => { n += 1 })
    mo.observe(card, { attributes: true, attributeFilter: ['style'] })
    for (let i = 0; i < 3; i += 1) {
      if (typeof window.__pitwallSyncRightbar === 'function') window.__pitwallSyncRightbar()
      window.dispatchEvent(new Event('resize'))
    }
    return new Promise((resolve) => setTimeout(() => { mo.disconnect(); resolve(n) }, 250))
  })
  const p4 = await snap(page)
  check('8b 相同右栏状态重复同步：不重复写 transform/样式、坐标不抖动', writes === 0 && Math.abs(p4.card.right - p3.card.right) <= 1,
    JSON.stringify({ writes, before: p3.card.right, after: p4.card.right }))
  check('8c 右栏切换过程四角存盘格式未变（corner 键保留）', p4.dock !== null && p4.dock.corner === 'br' && p4.dock.side === 'right' && p4.dock.center === false,
    JSON.stringify(p4.dock))

  console.log(`\n结果：${passed} / ${passed + failed} 条通过，失败 ${failed} 条`)
  await ctx.close()
} finally {
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
