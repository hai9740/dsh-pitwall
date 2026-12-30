// R240 — 窄版彻底移除 .head 整条表头，范围切换与菜单/拖动/复位/键盘入口并入单行底栏（独占端口 9337）
// 先生原话：「不是，你把按钮删了，你留那么大一个脑袋在上面有什么用啊？你还不是占的空间」
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照。
import fs from 'node:fs'
import path from 'node:path'
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = Number(process.env.R240_PORT || 9337)
const SHOT_DIR = process.env.R240_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r240-shots')
const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}
// R239（基线 6bbf49a）同夹具实测卡片高度；R240 应少掉整条 .head ≈43px
const R239_BASE_H = Number(process.env.R240_BASE_H || 334.3)
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const NOW = Date.now()
const M = 60000
const H = 3600000
const ids = ['W_WAIT', 'A_FAIL', 'A_RUN', 'A_DONE', 'B_12', 'B_59', 'OLD_3H']
const byId = {}
for (const id of ids) {
  const age = id === 'W_WAIT' ? 140 * M
    : id === 'A_FAIL' ? 20 * M
      : id === 'A_RUN' ? 2 * M
        : id === 'A_DONE' ? 8 * M
          : id === 'B_12' ? 12 * M
            : id === 'B_59' ? 59 * M : 3 * H
  byId[id] = { id, title: 'R240 ' + id, cwd: 'D:/pitwall/' + id, updatedAt: NOW - age, blank: false, origin: 'user' }
}
const statusSeed = [
  ['W_WAIT', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r240-approval', displayReason: { zh: '允许读取测试目录' } } }],
  ['A_FAIL', { completionFailed: true }],
  ['A_RUN', { running: true }],
  ['A_DONE', { completionUnread: true }],
]
const stateSessions = {
  W_WAIT: { total: 45678, failed: 0, phase: 'wait', waitMs: 2 * H, cwd: byId.W_WAIT.cwd, title: byId.W_WAIT.title, model: { provider: 'anthropic', model: 'claude' }, todos: null, events: null, verify: null },
  A_FAIL: { total: 1200, failed: 1, phase: 'fail', waitMs: 5 * M, cwd: byId.A_FAIL.cwd, title: byId.A_FAIL.title, model: { provider: 'openai', model: 'gpt' }, todos: null, events: [{ kind: 'error', t: Date.now() - 2 * M, text: '工具超时未返回' }], verify: { lastEnd: 'error', lastToolError: 'TOOL_TIMEOUT', toolErrors: 1 } },
  A_RUN: { total: 23456, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A_RUN.cwd, title: byId.A_RUN.title, model: { provider: 'anthropic', model: 'claude' }, todos: { current: '整理测试清单', done: 1, total: 4 }, events: null, verify: null, tools: { count: 2, since: NOW - 4000 } },
  A_DONE: { total: 5000, failed: 0, phase: 'done', waitMs: 30000, cwd: byId.A_DONE.cwd, title: byId.A_DONE.title, model: { provider: 'anthropic', model: 'claude' }, todos: null, events: null, verify: { lastEnd: 'completed', toolErrors: 0 } },
  B_12: { total: 800, failed: 0, phase: 'idle', waitMs: 12 * M, cwd: byId.B_12.cwd, title: byId.B_12.title, model: { provider: 'openai', model: 'gpt' }, todos: null, events: null, verify: null },
  B_59: { total: 900, failed: 0, phase: 'idle', waitMs: 59 * M, cwd: byId.B_59.cwd, title: byId.B_59.title, model: null, ctx: null, todos: null, events: null, verify: null },
  OLD_3H: { total: 100, failed: 0, phase: 'idle', waitMs: 3 * H, cwd: byId.OLD_3H.cwd, title: byId.OLD_3H.title, model: null, ctx: null, todos: null, events: null, verify: null },
}
const HOST_SCRIPT = `
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    if (u.indexOf('/plugin/dsh-pitwall/archive') >= 0) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ids: ['ARC1'], items: [{ id: 'ARC1', title: '归档样本' }] }) });
    }
    if (u.indexOf('/plugin/dsh-pitwall/trash') >= 0) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, items: [{ id: 'TR1', title: '回收站样本', at: Date.now() }] }) });
    }
    return origFetch.apply(this, arguments);
  };
`

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: ['ARC1'] })
const browser = await launch()
const pageErrors = []
const hooksErrors = []
let ctx
let page
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1000, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.route('**/plugin**', async (route) => {
        const url = route.request().url()
        if (/archive/i.test(url)) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: stateSessions, totals: {}, archived: ['ARC1'] }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 'A_RUN'
        window.__answers = []
        const st = new Map()
        for (const [id, raw] of arg.status) {
          const s = Object.assign({}, raw)
          if (s.pendingInteraction) {
            s.pendingInteraction = Object.assign({}, s.pendingInteraction, {
              answer: (outcome) => { window.__answers.push([id, outcome]); return Promise.resolve() },
            })
          }
          st.set(id, s)
        }
        window.__set(arg.ids, arg.byId, st)
      }, { ls: BASE_LS, ids, byId, status: statusSeed })
      await p.evaluate((s) => { eval(s) }, HOST_SCRIPT)
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { const txt = msg.text(); if (msg.type() === 'error' && /hooks|Rendered fewer|Rendered more/i.test(txt)) hooksErrors.push(txt) })

  const snap = () => {
    const card = document.querySelector('.dsh-pitwall-card')
    const cap = document.querySelector('.dsh-pitwall-standby')
    const head = card ? card.querySelector('.dsh-pitwall-head') : null
    const foot = card ? card.querySelector('.dsh-pitwall-foot') : null
    const seg = (head || foot) ? (head || foot).querySelector('.dsh-pitwall-seg') : null
    const segBtns = seg ? Array.from(seg.querySelectorAll('button')) : []
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const infinite = [...document.querySelectorAll('.dsh-pitwall-card *')].filter((el) => {
      // R257：默认 lite 档保留在跑点主环（::before）+ 中心核（>i，dotcore 无限）——要的「还在动」信号；
      // 这里只数除在跑点之外的无限循环动画（装饰/呼吸类仍不许常驻）。
      if (el.closest && el.closest('.dsh-pitwall-dot[data-run="1"]') !== null) return false
      // R265：窄版补回未读循环层后，lite 档由 CSS display:none 关闭；隐藏节点不产生实际动画，不计入。
      if (el.getClientRects().length === 0) return false
      // R268/R271：提醒脉冲（≤3 行）与鲸鱼循环（≤3 条）是设计内的无限动画，由 meta.mjs 守上限；
      // 这里只放过这两类，其他装饰/呼吸类仍禁止常驻。
      if (el.closest && el.closest('.dsh-pitwall-rowalert, .bio-burst-loop') !== null) return false
      // R276：状态图标（.sico 及其内部层）的常驻动画是设计内动效；crisp 起按行 data-iloop 视口门控（视口内/临近视口的已渲染行，ICON_LOOP_LIMIT=999 为渲染桶上限），full 额外层只给视口内前 3 条 run 行（data-ilfull），由 meta.mjs 守住。
      if (el.closest && el.closest('.dsh-pitwall-sico') !== null) return false
      const a = getComputedStyle(el).animationName
      return a && a !== 'none' && /infinite/.test(getComputedStyle(el).animationIterationCount)
    }).map((el) => (typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '')))
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const rowOf = (id) => {
      const el = rows.find((r) => r.getAttribute('data-rowid') === id)
      if (!el) return null
      const sub = el.querySelector('.dsh-pitwall-sub')
      return {
        id,
        phase: el.getAttribute('data-phase'),
        compact: el.getAttribute('data-compact'),
        compactW: el.getAttribute('data-compact-w'),
        narrow: el.getAttribute('data-narrow'),
        hasSbar: !!el.querySelector('.dsh-pitwall-sbar'),
        hasDot: !!el.querySelector('.dsh-pitwall-dot'),
        hasUnread: !!el.querySelector('.bio-unread'),
        subText: sub ? sub.textContent : null,
        subDisplay: sub ? getComputedStyle(sub).display : null,
        timeText: (el.querySelector('.dsh-pitwall-time') || {}).textContent || '',
        ttlText: (el.querySelector('.dsh-pitwall-ttl') || {}).textContent || '',
        forbidden: ['.dsh-pitwall-tok', '.dsh-pitwall-spk', '.dsh-pitwall-ctx', '.dsh-pitwall-avatar',
          '.dsh-pitwall-kidbtn', '.dsh-pitwall-ptag', '.dsh-pitwall-ans', '.dsh-pitwall-stop',
          '.dsh-pitwall-wage', '.bio-waite',
        ].filter((sel) => !!el.querySelector(sel)),
        h: +el.getBoundingClientRect().height.toFixed(1),
      }
    }
    const cr = card ? card.getBoundingClientRect() : null
    const fr = foot ? foot.getBoundingClientRect() : null
    return {
      cap: cap ? cap.textContent.trim() : null,
      // R255：用量布局尺寸（offset*），不吃入场动画的 transform:scale（0.955 会把 104×32 量成 99×31）
      capW: cap ? cap.offsetWidth : null,
      capH: cap ? cap.offsetHeight : null,
      mode: card ? card.getAttribute('data-mode') : null,
      cardH: cr ? +cr.height.toFixed(1) : null,
      cardW: cr ? Math.round(cr.width) : null,
      hasHead: !!head,
      headText: head ? head.textContent.trim() : '',
      headSelectors: head ? ['.dsh-pitwall-h', '.dsh-pitwall-htxt', '.dsh-pitwall-grip', '.dsh-pitwall-whale', '.dsh-pitwall-pv', '.dsh-pitwall-rf', '.dsh-pitwall-dock', '.dsh-pitwall-w', '.dsh-pitwall-x']
        .filter((sel) => !!head.querySelector(sel)) : [],
      cardHasTitle: card ? card.textContent.includes('看板') : false,
      hasFoot: !!foot,
      footH: fr ? +fr.height.toFixed(1) : null,
      runbarH: card ? (() => { const b = card.querySelector('[data-r253-runbar]'); return b ? +b.getBoundingClientRect().height.toFixed(1) : 0 })() : 0,
      footWrap: foot ? getComputedStyle(foot).flexWrap : null,
      footOverflow: foot ? foot.scrollWidth - foot.clientWidth : null,
      footText: foot ? foot.textContent.replace(/\s+/g, ' ').trim() : '',
      footBadges: foot ? Array.from(foot.querySelectorAll('.dsh-pitwall-badge')).map((b) => b.textContent.trim()) : [],
      footJump: foot ? (() => { const b = foot.querySelector('.dsh-pitwall-jump'); return b ? { text: b.textContent.trim(), title: b.title } : null })() : null,
      statusParts: foot ? Array.from(foot.querySelectorAll('[data-r241-k]')).map((el) => {
        const dot = el.querySelector('i')
        return { k: el.getAttribute('data-r241-k'), text: el.textContent.trim(), title: el.title,
          dotBg: dot ? getComputedStyle(dot).backgroundColor : null }
      }) : [],
      toggleStyle: (() => {
        const b = segBtns.find((x) => x.getClientRects().length > 0)
        if (!b) return null
        const cs = getComputedStyle(b)
        return { w: +b.getBoundingClientRect().width.toFixed(1), borderStyle: cs.borderStyle,
          borderWidth: cs.borderWidth, backgroundImage: cs.backgroundImage, backgroundColor: cs.backgroundColor }
      })(),
      segVisible: segBtns.filter((b) => b.getClientRects().length > 0).map((b) => ({ text: b.textContent.trim(), w: +b.getBoundingClientRect().width.toFixed(1), h: +b.getBoundingClientRect().height.toFixed(1), on: b.getAttribute('data-on'), pressed: b.getAttribute('aria-pressed'), title: b.title, toggle: b.getAttribute('data-scope-toggle') })),
      segAll: segBtns.map((b) => ({ text: b.textContent.trim(), display: getComputedStyle(b).display, tabIndex: b.tabIndex, ariaHidden: b.getAttribute('aria-hidden'), toggle: b.getAttribute('data-scope-toggle') })),
      ids: rows.map((r) => r.getAttribute('data-rowid')),
      rows: rows.map((r) => rowOf(r.getAttribute('data-rowid'))),
      rules,
      infinite,
      showAllStored: localStorage.getItem('dsh-pitwall:showall'),
      dockStored: localStorage.getItem('dsh-pitwall:dock'),
    }
  }
  const setScenario = async (ls, scenarioIds, status) => {
    await page.evaluate((arg) => {
      localStorage.clear()
      for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
      window.__current = 'A_RUN'
      window.__answers = []
      const st = new Map()
      for (const [id, raw] of arg.status) {
        const s = Object.assign({}, raw)
        if (s.pendingInteraction) {
          s.pendingInteraction = Object.assign({}, s.pendingInteraction, {
            answer: (outcome) => { window.__answers.push([id, outcome]); return Promise.resolve() },
          })
        }
        st.set(id, s)
      }
      window.__set(arg.ids, arg.byId, st)
    }, { ls, ids: scenarioIds, byId, status })
    await page.waitForTimeout(500)
  }
  const menuRect = () => page.evaluate(() => {
    const m = document.querySelector('.dsh-pitwall-menu')
    if (!m) return null
    const r = m.getBoundingClientRect()
    const foot = document.querySelector('.dsh-pitwall-foot')
    const fr = foot ? foot.getBoundingClientRect() : null
    const btns = Array.from(m.querySelectorAll('[role="menuitem"],[role="menuitemradio"]'))
    return {
      top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1),
      vw: window.innerWidth, vh: window.innerHeight,
      footTop: fr ? +fr.top.toFixed(1) : null,
      corners: btns.filter((b) => b.hasAttribute('data-corner')).length,
      refresh: btns.filter((b) => b.getAttribute('data-r239-refresh') === '1').length,
      width: btns.filter((b) => b.getAttribute('data-r239-width') === '1').length,
      manage: Array.from(m.querySelectorAll('.dsh-pitwall-menu-label')).some((x) => x.textContent.trim() === '管理'),
      skin: m.querySelector('.dsh-pitwall-skin') !== null,
      archived: m.querySelector('.dsh-pitwall-archived') !== null,
      trash: m.querySelector('.dsh-pitwall-trash') !== null,
    }
  })

  fs.mkdirSync(SHOT_DIR, { recursive: true })
  // ── 1. 待机胶囊（R237）104×32、点击展开、有任务自动展开 ─────────────────────────
  await setScenario(BASE_LS, ['OLD_3H'], [])
  let s = await page.evaluate(snap)
  check('1 R237 待机胶囊 104×32 且在无 A/B 任务时出现',
    s.cap !== null && s.mode === null && s.capW === 104 && s.capH === 32,
    JSON.stringify({ cap: s.cap, w: s.capW, h: s.capH, mode: s.mode }))
  await page.locator('.dsh-pitwall-standby').click()
  await page.waitForTimeout(300)
  s = await page.evaluate(snap)
  check('2 点击待机胶囊展开为窄版卡片（无表头）',
    s.mode === 'compact' && s.cap === null && s.hasHead === false,
    JSON.stringify({ mode: s.mode, hasHead: s.hasHead }))
  await setScenario(BASE_LS, ids, statusSeed)
  s = await page.evaluate(snap)
  check('3 有任务后自动展开回窄卡（R237 胶囊消失、渲染 CompactRow）',
    s.cap === null && s.mode === 'compact' && s.rows.length > 0,
    JSON.stringify({ cap: s.cap, mode: s.mode, rows: s.rows.length }))

  // ── 2. 窄版整条表头彻底移除 + 高度实测 ──────────────────────────────────────────
  check('4 窄版彻底不渲染 .dsh-pitwall-head 及全部表头内部元素，标题「看板」不在表头位置',
    s.hasHead === false && s.headSelectors.length === 0 && !s.cardHasTitle,
    JSON.stringify({ hasHead: s.hasHead, selectors: s.headSelectors, cardHasTitle: s.cardHasTitle }))
  // R254：在跑指标并入底栏一行（不再占独立 20px 带），省高直接按卡片高度算，不再加回 runbar。
  const savedPx = R239_BASE_H > 0 ? +(R239_BASE_H - s.cardH).toFixed(1) : null
  check('5 窄版卡片高度比 R239 实测显著省高（R240 省 44px，R241 再省 8px，共约 52px）',
    R239_BASE_H === 0 ? true : (savedPx >= 36 && savedPx <= 56),
    `R239=${R239_BASE_H}px → card=${s.cardH}px，省下 ${savedPx}px`)

  // ── 3. 单行底栏 + 微型范围切换钮与持久化 ────────────────────────────────────────
  check('6 窄版底栏存在、单行不换行、≤34px、264px 内不溢出',
    s.hasFoot === true && s.footH > 0 && s.footH <= 34 && s.footWrap === 'nowrap' && s.footOverflow <= 1 && s.cardW === 264,
    JSON.stringify({ footH: s.footH, wrap: s.footWrap, overflow: s.footOverflow, cardW: s.cardW }))
  // R241：底栏压薄到 ≤24px 细状态带，紧凑状态短标（title 全称）、无「定位当前」、微标无框无底 ≤22px
  check('7 底栏 ≤24px 单行 + 紧凑状态短标（title 全称）+ 无「定位当前」+ 1 枚可见无框无底 ≤22px 微标',
    s.footH > 0 && s.footH <= 24 && s.footWrap === 'nowrap'
      && ['run', 'wait', 'fail'].every((k) => s.statusParts.some((p) => p.k === k && /\d/.test(p.text)
        && p.title && p.title.includes(k === 'run' ? '在跑' : k === 'wait' ? '待处理' : '失败')))
      && s.footJump === null && !s.footText.includes('定位当前')
      && s.segVisible.length === 1 && s.segVisible[0].w >= 16 && s.segVisible[0].w <= 22
      && s.segVisible[0].text === '全' && s.segVisible[0].on === '1' && s.segVisible[0].pressed === 'true'
      && s.segVisible[0].title.includes('当前：全部 · 点击切本工作区')
      && s.toggleStyle && (s.toggleStyle.borderStyle === 'none' || s.toggleStyle.borderWidth === '0px')
      && s.toggleStyle.backgroundImage === 'none'
      && (s.toggleStyle.backgroundColor === 'rgba(0, 0, 0, 0)' || s.toggleStyle.backgroundColor === 'transparent')
      && s.segAll.length === 3 && s.segAll.filter((b) => b.display === 'none' && b.ariaHidden === 'true' && b.tabIndex === -1).length === 2,
    JSON.stringify({ footH: s.footH, status: s.statusParts, jump: s.footJump, visible: s.segVisible, style: s.toggleStyle, all: s.segAll }))
  await page.screenshot({ path: path.join(SHOT_DIR, '01-no-head-ab.png') })
  await page.click('.dsh-pitwall-seg button[data-scope-toggle="1"]')
  await page.waitForTimeout(400)
  s = await page.evaluate(snap)
  check('8 点微型切换钮切「本工作区」→ 显示「本」、data-on/aria-pressed 跟随并持久化 showall=0',
    s.segVisible.length === 1 && s.segVisible[0].text === '本' && s.segVisible[0].on === null
      && s.segVisible[0].pressed === 'false' && s.showAllStored === '0',
    JSON.stringify({ visible: s.segVisible, stored: s.showAllStored }))
  await page.click('.dsh-pitwall-seg button[data-scope-toggle="1"]')
  await page.waitForTimeout(400)
  s = await page.evaluate(snap)
  check('9 再点切回「全部」→ 显示「全」、data-on/aria-pressed 跟随并持久化 showall=1',
    s.segVisible.length === 1 && s.segVisible[0].text === '全' && s.segVisible[0].on === '1'
      && s.segVisible[0].pressed === 'true' && s.showAllStored === '1',
    JSON.stringify({ visible: s.segVisible, stored: s.showAllStored }))

  // ── 4. 底栏右键菜单：四角/刷新/宽窄/管理入口 + 视口内 + 点击生效 ─────────────────
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.waitForTimeout(350)
  // R262：窄版菜单默认折叠低频项，先展开「更多…」再查完整菜单
  await expandMenuMore(page)
  const m = await menuRect()
  check('10 窄版底栏右键 → 菜单整体在视口内且从底栏向上弹',
    m !== null && m.top >= 7 && m.bottom <= m.vh - 7 && m.left >= 7 && m.right <= m.vw - 7
      && m.top < m.footTop,
    JSON.stringify(m))
  check('11 菜单含四角 / 刷新 / 宽窄 / 管理入口（◐ 换肤、已归档、回收站）',
    m !== null && m.corners === 4 && m.refresh === 1 && m.width === 1
      && m.manage === true && m.skin === true && m.archived === true && m.trash === true,
    JSON.stringify(m))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-foot-menu.png') })
  await page.locator('.dsh-pitwall-menu button[data-corner="tl"]').click({ timeout: 3000 }).catch(() => null)
  await page.waitForTimeout(450)
  const cornerStored = await page.evaluate(() => localStorage.getItem('dsh-pitwall:dock'))
  check('12 点菜单四角「左上」生效并落盘',
    cornerStored !== null && JSON.parse(cornerStored).corner === 'tl', String(cornerStored))
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
  await page.waitForTimeout(600)
  s = await page.evaluate(snap)
  check('13 窄版菜单「展开成全宽」生效（满宽 .head 与全部按钮回归）',
    s.mode === 'full' && s.hasHead === true && s.headSelectors.length === 9,
    JSON.stringify({ mode: s.mode, hasHead: s.hasHead, selectors: s.headSelectors }))
  await page.click('.dsh-pitwall-w')
  await page.waitForTimeout(600)
  s = await page.evaluate(snap)
  check('14 点满宽宽度按钮切回窄版，整条表头再度消失且底栏仍单行',
    s.mode === 'compact' && s.hasHead === false && s.footH <= 34,
    JSON.stringify({ mode: s.mode, hasHead: s.hasHead, footH: s.footH }))

  // ── 5. 底栏双击复位 + 底栏拖动不误触按钮 + 键盘可达 ─────────────────────────────
  s = await page.evaluate(snap)
  check('15 前置：dock 为 left / corner tl（非复位态）', JSON.parse(s.dockStored).side === 'left' && JSON.parse(s.dockStored).corner === 'tl', String(s.dockStored))
  await page.locator('.dsh-pitwall-foot').first().dblclick()
  await page.waitForTimeout(600)
  s = await page.evaluate(snap)
  check('16 窄版底栏双击 → dock 复位到 right / center / 0',
    JSON.parse(s.dockStored).side === 'right' && JSON.parse(s.dockStored).center === true && JSON.parse(s.dockStored).top === 0,
    String(s.dockStored))
  const beforeDrag = await page.evaluate(() => {
    const f = document.querySelector('.dsh-pitwall-foot').getBoundingClientRect()
    const n = document.querySelector('.dsh-pitwall-card').getBoundingClientRect()
    // 底栏右下角可能被「定位当前」按钮占据，取右上角内边距（纯 .foot 命中）起拖
    const x = f.right - 2
    const y = f.top + 2
    const hit = document.elementFromPoint(x, y)
    return { x, y, hit: hit ? hit.className : null, left: Math.round(n.left), top: Math.round(n.top), side: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}').side }
  })
  await page.mouse.move(beforeDrag.x, beforeDrag.y)
  await page.mouse.down()
  // 跨过视口中线（>300px）以改变 dock.side；不能只拖 40px 又被居中带弹回原位
  await page.mouse.move(beforeDrag.x - 560, beforeDrag.y - 60, { steps: 14 })
  await page.waitForTimeout(120)
  const midDrag = await page.evaluate(() => ({
    dragging: document.querySelector('.dsh-pitwall-node[data-dragging="1"]') !== null,
    snap: (document.querySelector('.dsh-pitwall-node[data-snap]') || {}).getAttribute ? document.querySelector('.dsh-pitwall-node[data-snap]').getAttribute('data-snap') : '',
    left: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().left),
  }))
  await page.mouse.up()
  await page.waitForTimeout(500)
  const afterDrag = await page.evaluate(() => ({
    left: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().left),
    top: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().top),
    side: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}').side,
    menu: !!document.querySelector('.dsh-pitwall-menu'),
    stored: localStorage.getItem('dsh-pitwall:showall'),
  }))
  check('17 窄版底栏拖动（位移 >40px）移动位置且不误触菜单/范围切换钮',
    (Math.abs(afterDrag.left - beforeDrag.left) > 40 || Math.abs(afterDrag.top - beforeDrag.top) > 40)
      && afterDrag.side === 'left' && afterDrag.menu === false && afterDrag.stored === '1',
    JSON.stringify({ before: beforeDrag, mid: midDrag, after: afterDrag }))
  await page.locator('.dsh-pitwall-foot').first().focus()
  await page.keyboard.press('Shift+F10')
  await page.waitForTimeout(300)
  // R262：四角/管理在「更多…」里；键盘打开菜单后同样先展开再查
  await expandMenuMore(page)
  const kbMenu = await menuRect()
  check('18 键盘 Shift+F10 在窄版底栏可打开表头菜单，Esc 关闭并回焦底栏',
    kbMenu !== null && kbMenu.corners === 4, JSON.stringify(kbMenu))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const focusBack = await page.evaluate(() => document.activeElement ? document.activeElement.className : '')
  check('19 Esc 关闭菜单后焦点回到窄版底栏', /dsh-pitwall-foot/.test(focusBack), focusBack)

  // ── 6. CompactRow A/B 层规格与满宽不受影响 ─────────────────────────────────────
  s = await page.evaluate(snap)
  const aIds = ['W_WAIT', 'A_FAIL', 'A_RUN', 'A_DONE']
  const bIds = ['B_12', 'B_59']
  const waitRow = s.rows.find((r) => r.id === 'W_WAIT')
  const failRow = s.rows.find((r) => r.id === 'A_FAIL')
  const runRow = s.rows.find((r) => r.id === 'A_RUN')
  const doneRow = s.rows.find((r) => r.id === 'A_DONE')
  const b12 = s.rows.find((r) => r.id === 'B_12')
  const b59 = s.rows.find((r) => r.id === 'B_59')
  check('20 CompactRow A/B 层排序与元素规格与 R239 一字不破',
    s.ids.join(',') === aIds.concat(bIds).join(',')
      && [waitRow, failRow, runRow, doneRow].every((r) => r && r.hasSbar && r.hasDot && r.ttlText !== '' && r.subDisplay !== 'none' && r.compact === null && r.forbidden.length === 0)
      && [b12, b59].every((r) => r && r.compact === '1' && r.hasDot && r.ttlText !== '' && r.timeText !== '' && r.subDisplay === 'none' && r.h < 24 && r.forbidden.length === 0)
      && waitRow.subText.includes('待批准') && failRow.subText.includes('TOOL_TIMEOUT')
      && runRow.subText.includes('整理测试清单') && doneRow.hasUnread,
    JSON.stringify({ ids: s.ids, a: [waitRow, failRow, runRow, doneRow].map((r) => r && r.subText), b: [b12, b59].map((r) => r && r.h) }))
  const hintCount = await page.locator('.dsh-pitwall-hint').count()
  check('21 窄版不凭空出现 .hint 提示条', hintCount === 0, 'hint=' + hintCount)
  check('22 CSS 规则数 <1000（R272 新口径）、0 pageerror、0 hooks 报错、无多余无限循环动画（在跑点主环/核心、提醒脉冲、鲸鱼循环除外）',
    s.rules > 0 && s.rules < 1000 && pageErrors.length === 0 && hooksErrors.length === 0 && s.infinite.length === 0,
    JSON.stringify({ rules: s.rules, pageErrors, hooksErrors, infinite: s.infinite }))
  console.log('\nR240 实测高度：R239=' + R239_BASE_H + 'px → R240=' + s.cardH + 'px（省 ' + savedPx + 'px）；CSS 规则数=' + s.rules)
  console.log('R240 结果：' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录=' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
