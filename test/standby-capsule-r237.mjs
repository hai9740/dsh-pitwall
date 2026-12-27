// R237 — 窄版空闲待机胶囊（独占端口 9307）
// 先生原话「当前没有进行中或待处理的对话时……设计一个待机精美的待机态」，形态选 A 胶囊徽章。
// 覆盖：待机判定与尺寸、语义与轻提示、四角几何与右栏避让、点击展开/Esc 回待机、
//       A/B 任务生命周期、readingReady 同步态、右键四角菜单、满宽不变、CSS 规则预算与动效克制。
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照（关键断言应变红）。
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = Number(process.env.R237_PORT || 9307)
const EDGE = 10
const VW = 1200
const VH = 760
const SIDEBAR = 240
const RIGHT_PANEL_LEFT = 660
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const now = Date.now()
const OLD_IDS = ['o1', 'o2', 'o3']
const OLD_BY_ID = {}
for (const id of OLD_IDS) {
  OLD_BY_ID[id] = { id, title: 'R237 旧空闲 ' + id, cwd: 'D:/x', updatedAt: now - 3 * 86400e3, blank: false, origin: 'user' }
}
const recentById = (id, ageMs) => ({ id, title: 'R237 近期 ' + id, cwd: 'D:/x', updatedAt: now - ageMs, blank: false, origin: 'user' })

const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}

const snap = () => {
  const cap = document.querySelector('.dsh-pitwall-standby')
  const card = document.querySelector('.dsh-pitwall-card')
  const quiet = card ? card.querySelector('.dsh-pitwall-quiet') : null
  const dot = cap ? cap.querySelector('.dsh-pitwall-standby-dot') : null
  const txt = cap ? cap.querySelector('.dsh-pitwall-standby-txt') : null
  const rect = (el) => {
    if (el === null || el === undefined) return null
    const r = el.getBoundingClientRect()
    return { left: +r.left.toFixed(1), top: +r.top.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }
  }
  const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
  let rules = -1
  try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
  const infinite = []
  for (const el of [cap, dot, txt].filter((x) => x !== null && x !== undefined)) {
    const cs = getComputedStyle(el)
    if (String(cs.animationIterationCount).includes('infinite')) infinite.push(el.className)
  }
  return {
    cap: rect(cap),
    capText: cap ? cap.textContent.trim() : null,
    capTitle: cap ? cap.title : null,
    capAria: cap ? cap.getAttribute('aria-label') : null,
    dot: dot ? { w: +dot.getBoundingClientRect().width.toFixed(1), h: +dot.getBoundingClientRect().height.toFixed(1), bg: getComputedStyle(dot).backgroundColor } : null,
    card: rect(card),
    mode: card ? card.getAttribute('data-mode') : null,
    quietText: quiet ? quiet.textContent.trim() : null,
    syncing: quiet ? quiet.getAttribute('data-syncing') : null,
    rows: card ? Array.from(card.querySelectorAll('.dsh-pitwall-row')).map((el) => el.getAttribute('data-rowid')) : [],
    rules,
    infinite,
    quietInDom: document.body.textContent.includes('当前没有进行中或待处理的对话'),
    dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || 'null'),
    transform: card && card.closest !== null ? card.closest('.dsh-pitwall-node').style.transform : null,
  }
}

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
let ctx
let page
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1000, hour: 14,
    context: { viewport: { width: VW, height: VH }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        const state = { ready: true, subs: new Set() }
        const svc = {
          mark: () => Promise.resolve(),
          readingReady: {
            getSnapshot: () => state.ready,
            subscribe: (fn) => { state.subs.add(fn); return () => { state.subs.delete(fn) } },
          },
        }
        window.sessionStatusStub.mark = svc.mark
        window.sessionStatusStub.readingReady = svc.readingReady
        window.__rr = { setReady: (v) => { state.ready = v; Array.from(state.subs).forEach((f) => { try { f() } catch (_) {} }) } }
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 'o1'
        window.__pitwallRightbarLeft = arg.rightbar
        const bar = document.createElement('div')
        bar.className = 'sidebarCol'
        bar.setAttribute('data-test-sb', '1')
        bar.style.cssText = 'position:fixed;left:0;top:0;width:' + arg.sidebar + 'px;height:100vh;z-index:1;pointer-events:none;background:#15171a'
        document.body.appendChild(bar)
      }, { ls: BASE_LS, sidebar: SIDEBAR, rightbar: RIGHT_PANEL_LEFT })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: OLD_IDS, byId: OLD_BY_ID })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  await page.waitForTimeout(500)

  // ── 1. 无任务 + readingReady=true → 胶囊待机 ────────────────────────────────────
  let s = await page.evaluate(snap)
  check('1a 无任务且 readingReady=true：胶囊可见（96~112 × 30~34）、完整 .card 不渲染、安静空态文案不在 DOM',
    s.cap !== null && s.cap.w >= 96 && s.cap.w <= 112 && s.cap.h >= 30 && s.cap.h <= 34
      && s.card === null && s.quietInDom === false,
    JSON.stringify({ cap: s.cap, card: s.card, quietInDom: s.quietInDom }))
  check('1b 胶囊含 6px 静态柔光点与「空闲」文案，title/aria-label 带轻提示与展开说明',
    s.dot !== null && s.dot.w === 6 && s.dot.h === 6 && s.capText === '空闲'
      && (s.capTitle || '').includes('当前没有进行中或待处理的对话')
      && (s.capAria || '').includes('会话看板待机态') && (s.capAria || '').includes('点击展开'),
    JSON.stringify({ dot: s.dot, text: s.capText, title: s.capTitle, aria: s.capAria }))
  check('1c 右下角贴右栏左边界与视口底边（R236 避让仍生效）',
    s.cap !== null && Math.abs(s.cap.right - (RIGHT_PANEL_LEFT - EDGE)) <= 2 && Math.abs(s.cap.bottom - (VH - EDGE)) <= 2,
    JSON.stringify({ cap: s.cap, wantRight: RIGHT_PANEL_LEFT - EDGE, wantBottom: VH - EDGE }))
  check('1d CSS 规则数 <1000（R272 新口径）、0 pageerror、0 hooks 报错、胶囊无无限循环动画',
    s.rules > 0 && s.rules < 1000 && pageErrors.length === 0 && s.infinite.length === 0,
    JSON.stringify({ rules: s.rules, pageErrors, infinite: s.infinite }))

  // ── 2. 右键胶囊 → 表头菜单可用、四角选项在视口内、点选即时跟随 ───────────────────
  await contextMenu(page.locator('.dsh-pitwall-standby'), { timeout: 6000 })
  await expandMenuMore(page)
  await page.waitForTimeout(250)
  const menuFit = await page.evaluate(() => {
    const m = document.querySelector('.dsh-pitwall-menu')
    if (m === null) return null
    const r = m.getBoundingClientRect()
    const corners = Array.from(m.querySelectorAll('[data-corner]')).map((b) => b.getAttribute('data-corner'))
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, corners, vw: window.innerWidth, vh: window.innerHeight }
  })
  check('2a 右键胶囊打开表头菜单，四角选项齐全且菜单完整落在视口内',
    menuFit !== null && menuFit.corners.join(',') === 'tl,tr,bl,br'
      && menuFit.left >= 0 && menuFit.top >= 0 && menuFit.right <= menuFit.vw && menuFit.bottom <= menuFit.vh,
    JSON.stringify(menuFit))

  const expectCorner = async (corner, rightbar) => {
    await page.evaluate((v) => { window.__pitwallRightbarLeft = v
      if (typeof window.__pitwallSyncRightbar === 'function') window.__pitwallSyncRightbar()
      window.dispatchEvent(new Event('resize'))
    }, rightbar)
    await page.waitForTimeout(220)
  await contextMenu(page.locator('.dsh-pitwall-standby'), { timeout: 6000 })
  await expandMenuMore(page)
    await page.waitForTimeout(180)
    await page.locator('.dsh-pitwall-menu [data-corner="' + corner + '"]').click()
    await page.waitForTimeout(420)
    return page.evaluate(snap)
  }

  s = await expectCorner('tl', RIGHT_PANEL_LEFT)
  check('3a 四角 tl：胶囊贴左停靠线 sidebar+EDGE、顶边 EDGE',
    s.cap !== null && Math.abs(s.cap.left - (SIDEBAR + EDGE)) <= 2 && Math.abs(s.cap.top - EDGE) <= 2 && s.dock !== null && s.dock.corner === 'tl',
    JSON.stringify({ cap: s.cap, dock: s.dock }))
  s = await expectCorner('tr', RIGHT_PANEL_LEFT)
  check('3b 四角 tr：胶囊贴右栏左边界、顶边 EDGE，不出视口',
    s.cap !== null && Math.abs(s.cap.right - (RIGHT_PANEL_LEFT - EDGE)) <= 2 && Math.abs(s.cap.top - EDGE) <= 2 && s.cap.right <= VW,
    JSON.stringify({ cap: s.cap }))
  s = await expectCorner('bl', RIGHT_PANEL_LEFT)
  check('3c 四角 bl：胶囊贴左停靠线、底边锚定 vh-EDGE（与左上角同 x）',
    s.cap !== null && Math.abs(s.cap.left - (SIDEBAR + EDGE)) <= 2 && Math.abs(s.cap.bottom - (VH - EDGE)) <= 2,
    JSON.stringify({ cap: s.cap }))
  s = await expectCorner('br', null)
  check('3d 四角 br：右栏收起后胶囊右线回到 vw-EDGE、底边仍钉 vh-EDGE',
    s.cap !== null && Math.abs(s.cap.right - (VW - EDGE)) <= 2 && Math.abs(s.cap.bottom - (VH - EDGE)) <= 2,
    JSON.stringify({ cap: s.cap }))
  s = await expectCorner('tr', RIGHT_PANEL_LEFT)
  check('3e 右栏展开/收起时胶囊即时跟随避让，且底/顶边不漂移',
    s.cap !== null && Math.abs(s.cap.right - (RIGHT_PANEL_LEFT - EDGE)) <= 2 && Math.abs(s.cap.top - EDGE) <= 2,
    JSON.stringify({ cap: s.cap }))

  // ── 3. 点击胶囊 → 完整窄版卡片；Esc 收起再展开 → 回到胶囊 ────────────────────────
  await page.locator('.dsh-pitwall-standby').click()
  await page.waitForTimeout(420)
  s = await page.evaluate(snap)
  // R240/R241：窄版整条表头移除省 44px，R241 底栏再薄 8px，空态由 117px 降到 59px；仍守住「紧凑小卡片 + 安静文案」
  check('4a 点击胶囊：恢复完整窄版卡片、.quiet 文案出现、底栏瘦身后空态约 59px（50–175px 紧凑）、胶囊消失',
    s.cap === null && s.card !== null && s.mode === 'compact'
      && s.quietText === '当前没有进行中或待处理的对话' && s.card.h >= 50 && s.card.h <= 175,
    JSON.stringify({ cap: s.cap, card: s.card, quiet: s.quietText }))

  await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur() })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(350)
  const collapsed = await page.evaluate(() => ({ expanded: localStorage.getItem('dsh-pitwall:expanded'), rail: !!document.querySelector('.dsh-pitwall-rail') }))
  await page.locator('.dsh-pitwall-railexpand').click()
  await page.waitForTimeout(500)
  s = await page.evaluate(snap)
  check('4b Esc 收起再展开：仍无任务时直接回到待机胶囊',
    collapsed.expanded === '0' && collapsed.rail === true && s.cap !== null && s.card === null,
    JSON.stringify({ collapsed, cap: s.cap, card: s.card }))

  // ── 4. A/B 任务生命周期 ─────────────────────────────────────────────────────────
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['o1', { running: true }]])), { ids: OLD_IDS, byId: OLD_BY_ID })
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('5a 出现 A 类在跑行：自动展开完整窄版卡片、胶囊消失',
    s.cap === null && s.card !== null && s.rows.includes('o1'), JSON.stringify({ rows: s.rows, card: s.card }))
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: OLD_IDS, byId: OLD_BY_ID })
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('5b 在跑清空后自动回到待机胶囊（standbyDismissed 已复位）', s.cap !== null && s.card === null, JSON.stringify({ cap: s.cap }))

  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['o2', { completionUnread: true }]])), { ids: OLD_IDS, byId: OLD_BY_ID })
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('5c 出现 A 类原版未读完成行：自动展开完整窄版卡片', s.cap === null && s.rows.includes('o2'), JSON.stringify(s.rows))
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: OLD_IDS, byId: OLD_BY_ID })
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('5d 未读清空后再次回到待机胶囊', s.cap !== null && s.card === null, JSON.stringify({ cap: s.cap }))

  await page.evaluate((arg) => {
    const byId = Object.assign({}, arg.byId, { b1: arg.b1 })
    window.__set(['b1'].concat(arg.ids), byId, new Map())
  }, { ids: OLD_IDS, byId: OLD_BY_ID, b1: recentById('b1', 10 * 60000) })
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('5e 出现 B 类 1 小时内 idle：自动展开完整窄版卡片，胶囊消失',
    s.cap === null && s.rows.includes('b1'), JSON.stringify(s.rows))
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: OLD_IDS, byId: OLD_BY_ID })
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('5f B 类过期清空后回到待机胶囊', s.cap !== null && s.card === null, JSON.stringify({ cap: s.cap }))

  // ── 5. readingReady=false 保持同步提示，不进待机 ─────────────────────────────────
  await page.evaluate(() => window.__rr.setReady(false))
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('6a readingReady=false：保持同步提示态、不进待机（无胶囊）',
    s.cap === null && s.card !== null && s.syncing === '1' && s.quietText === '正在同步阅读状态…',
    JSON.stringify({ cap: s.cap, quiet: s.quietText, syncing: s.syncing }))
  await page.evaluate(() => window.__rr.setReady(true))
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('6b readingReady 恢复 true：回到待机胶囊', s.cap !== null && s.card === null, JSON.stringify({ cap: s.cap }))

  // ── 6. 满宽模式不进待机 ─────────────────────────────────────────────────────────
  await page.locator('.dsh-pitwall-standby').click()
  await page.waitForTimeout(250)
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('7 满宽模式不进待机：仍是完整卡片、胶囊不渲染',
    s.cap === null && s.card !== null && s.mode === 'full', JSON.stringify({ mode: s.mode, card: s.card }))

  check('8 全程 0 pageerror、0 hooks 报错、CSS 规则数 <1000、胶囊无无限动画',
    pageErrors.length === 0 && s.rules > 0 && s.rules < 1000 && s.infinite.length === 0,
    JSON.stringify({ pageErrors, rules: s.rules, infinite: s.infinite }))
  console.log('\n结果：' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
