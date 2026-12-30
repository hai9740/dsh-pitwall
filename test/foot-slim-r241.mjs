// R241 — 窄版底栏极简紧凑化（独占端口 9347）
// 先生原话：「窄版的定位当前有什么用吗？且下边还是太宽了，不够紧凑，切换按钮不需要这么板正，太拉跨了」
// 三条拍板：① 窄版删「定位当前」（满宽不变）；② 底栏压薄到 ≤24px 细状态带；
//           ③ 范围切换去掉按钮感，改「全/本」轻量微标（1 枚可见 + 2 枚隐藏兼容钮）。
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = Number(process.env.R241_PORT || 9347)
const SHOT_DIR = process.env.R241_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r241-shots')
const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}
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
  byId[id] = { id, title: 'R241 ' + id, cwd: 'D:/pitwall/' + id, updatedAt: NOW - age, blank: false, origin: 'user' }
}
const statusSeed = [
  ['W_WAIT', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r241-approval', displayReason: { zh: '允许读取测试目录' } } }],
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
    const seg = foot ? foot.querySelector('.dsh-pitwall-seg') : (head ? head.querySelector('.dsh-pitwall-seg') : null)
    const segBtns = seg ? Array.from(seg.querySelectorAll('button')) : []
    const status = foot ? foot.querySelector('[data-r241-status="1"]') : null
    const statusParts = status ? Array.from(status.querySelectorAll('[data-r241-k]')).map((el) => {
      const cs = getComputedStyle(el)
      const dot = el.querySelector('i')
      const dcs = dot ? getComputedStyle(dot) : null
      const shortEl = el.querySelector('[data-r241-short]')
      const numEl = el.querySelector('b')
      return { k: el.getAttribute('data-r241-k'), text: el.textContent.trim(), title: el.title,
        dotBg: dcs ? dcs.backgroundColor : null, dotW: dcs ? dcs.width : null,
        shortText: shortEl ? shortEl.textContent.trim() : null, shortColor: shortEl ? getComputedStyle(shortEl).color : null,
        shortDisplay: shortEl ? getComputedStyle(shortEl).display : null,
        numText: numEl ? numEl.textContent.trim() : null, numColor: numEl ? getComputedStyle(numEl).color : null,
        fontSize: cs.fontSize }
    }) : []
    // 方案 D（纯数字着色）：可见文字＝各按钮 <b> 数字（单字 display:none 仍在 DOM，textContent 仍含单字，所以可见串单独取）。
    const statusVisible = status ? Array.from(status.querySelectorAll('[data-r241-k] b')).map((el) => el.textContent.trim()).join('|') : null
    const visibleToggle = segBtns.find((b) => b.getClientRects().length > 0) || null
    const tcs = visibleToggle ? getComputedStyle(visibleToggle) : null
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
    const fr = foot ? foot.getBoundingClientRect() : null
    const cr = card ? card.getBoundingClientRect() : null
    return {
      // R255：用布局尺寸（offset*）而不是 getBoundingClientRect —— 后者会把入场动画的 transform:scale(.955) 算进去（104×32 → 99.3×30.6）
      cap: cap ? { text: cap.textContent.trim(), h: cap.offsetHeight, w: cap.offsetWidth } : null,
      mode: card ? card.getAttribute('data-mode') : null,
      cardH: cr ? +cr.height.toFixed(1) : null,
      cardW: cr ? Math.round(cr.width) : null,
      hasHead: !!head,
      footH: fr ? +fr.height.toFixed(1) : null,
      footFont: foot ? getComputedStyle(foot).fontSize : null,
      footWrap: foot ? getComputedStyle(foot).flexWrap : null,
      footOverflow: foot ? foot.scrollWidth - foot.clientWidth : null,
      footText: foot ? foot.textContent.replace(/\s+/g, ' ').trim() : '',
      footJump: foot ? (() => { const b = foot.querySelector('.dsh-pitwall-jump'); return b ? { text: b.textContent.trim(), title: b.title } : null })() : null,
      statusText: status ? status.textContent.replace(/\s+/g, '').trim() : null,
      statusVisible,
      statusAria: status ? status.getAttribute('aria-label') : null,
      statusParts,
      segVisible: segBtns.filter((b) => b.getClientRects().length > 0).map((b) => ({ text: b.textContent.trim(), w: +b.getBoundingClientRect().width.toFixed(1), h: +b.getBoundingClientRect().height.toFixed(1), on: b.getAttribute('data-on'), pressed: b.getAttribute('aria-pressed'), title: b.title, toggle: b.getAttribute('data-scope-toggle') })),
      segAll: segBtns.map((b) => ({ text: b.textContent.trim(), display: getComputedStyle(b).display, tabIndex: b.tabIndex, ariaHidden: b.getAttribute('aria-hidden'), toggle: b.getAttribute('data-scope-toggle') })),
      toggleStyle: tcs ? {
        w: +visibleToggle.getBoundingClientRect().width.toFixed(1),
        h: +visibleToggle.getBoundingClientRect().height.toFixed(1),
        borderStyle: tcs.borderStyle, borderWidth: tcs.borderWidth, borderRadius: tcs.borderRadius,
        backgroundImage: tcs.backgroundImage, backgroundColor: tcs.backgroundColor,
        boxShadow: tcs.boxShadow, color: tcs.color, opacity: tcs.opacity, fontSize: tcs.fontSize,
      } : null,
      ids: rows.map((r) => r.getAttribute('data-rowid')),
      compactRows: rows.filter((r) => r.getAttribute('data-compact') === '1').length,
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

  // ── 1. R237 待机胶囊（先测，避免点击胶囊后 standbyDismissed 影响后续）────────────
  await setScenario(BASE_LS, ['OLD_3H'], [])
  let s = await page.evaluate(snap)
  check('1 R237 待机胶囊不受影响（无 A/B 任务时约 104×32，容入场缩放）',
    s.cap !== null && s.cap.w >= 100 && s.cap.w <= 106 && s.cap.h >= 30 && s.cap.h <= 34, JSON.stringify(s.cap))
  await page.locator('.dsh-pitwall-standby').click()
  await page.waitForTimeout(300)
  s = await page.evaluate(snap)
  check('2 点待机胶囊展开为窄版卡片（无表头、细底栏照常）',
    s.mode === 'compact' && s.hasHead === false && s.footH > 0 && s.footH <= 24,
    JSON.stringify({ mode: s.mode, hasHead: s.hasHead, footH: s.footH, cardH: s.cardH }))

  // ── 2. 有任务：A/B 层 + 无表头 + 细底栏几何 ──────────────────────────────────────
  await setScenario(BASE_LS, ids, statusSeed)
  s = await page.evaluate(snap)
  check('3 有任务时 CompactRow A/B 层与 R240 无表头全不受影响',
    s.cap === null && s.mode === 'compact' && s.hasHead === false
      && s.ids.length === 6 && s.compactRows > 0,
    JSON.stringify({ cap: s.cap, ids: s.ids, compactRows: s.compactRows }))
  check('4 窄版底栏高度 ≤24px、单行 nowrap、9px、264px 内不溢出',
    s.hasHead === false && s.footH > 0 && s.footH <= 24 && s.footWrap === 'nowrap'
      && s.footFont === '9px' && s.footOverflow <= 1 && s.cardW === 264,
    JSON.stringify({ footH: s.footH, wrap: s.footWrap, fontSize: s.footFont, overflow: s.footOverflow, cardW: s.cardW, cardH: s.cardH }))
  const compactGuard = await page.evaluate(() => {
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
    const footInfinite = [...document.querySelectorAll('.dsh-pitwall-foot *')].filter((el) => {
      if (el.getClientRects().length === 0) return false
      const a = getComputedStyle(el).animationName
      return a && a !== 'none' && /infinite/.test(getComputedStyle(el).animationIterationCount)
    }).length
    return { rules, infinite, footInfinite }
  })
  await page.screenshot({ path: path.join(SHOT_DIR, '01-compact-slim-foot.png') })

  // ── 3. 窄版删「定位当前」，满宽仍有且可用 ────────────────────────────────────────
  check('5 窄版无「定位当前」按钮文本与 jumpCurrent 入口',
    s.footJump === null && !s.footText.includes('定位当前')
      && pageErrors.length === 0,
    JSON.stringify({ footJump: s.footJump, footText: s.footText }))
  // 方案 D（先生拍板纯数字着色）：单字「跑/等/败」不再显示（display:none），只显示数字，数字本身按语义色着色；仍须三态齐全、三色互异、非全称。
  check('6 窄版底栏有紧凑状态计数（方案D 纯数字着色：可见数字 1|1|1、数字按语义色着色三色互异、单字隐藏，非全称）',
    s.statusParts.length === 3
      && s.statusParts.map((p) => p.k).join(',') === 'run,wait,fail'
      && s.statusVisible === '1|1|1'
      && s.statusParts.every((p) => p.numText && /\d/.test(p.text) && p.numColor && p.numColor !== 'rgba(0, 0, 0, 0)' && p.shortDisplay === 'none')
      && new Set(s.statusParts.map((p) => p.numColor)).size === 3
      && !s.footText.includes('待处理') && !s.footText.includes('失败'),
    JSON.stringify({ statusText: s.statusText, statusVisible: s.statusVisible, parts: s.statusParts, footText: s.footText }))
  check('7 紧凑状态计数读屏给全称 aria-label',
    s.statusAria !== null && s.statusAria.includes('在跑') && s.statusAria.includes('待处理') && s.statusAria.includes('失败'),
    JSON.stringify(s.statusAria))

  // ── 4. 「全/本」轻量微标：无按钮感 + 兼容钮 + 持久化 ──────────────────────────────
  const st = s.toggleStyle
  check('8 「全/本」微标 1 枚可见、宽 ≤22px、无边框/无实心背景/无按钮轮廓',
    s.segVisible.length === 1 && s.segVisible[0].text === '全' && s.segVisible[0].toggle === '1'
      && st && st.w <= 22 && st.w >= 16 && st.h <= 16
      && (st.borderStyle === 'none' || st.borderWidth === '0px')
      && st.borderRadius === '0px' && st.backgroundImage === 'none'
      && (st.backgroundColor === 'rgba(0, 0, 0, 0)' || st.backgroundColor === 'transparent')
      && st.boxShadow === 'none',
    JSON.stringify({ visible: s.segVisible, style: st }))
  check('9 「全/本」微标颜色走主题令牌、title 写完整切换方向提示',
    st && st.color && st.color !== 'rgb(255, 255, 255)'
      && s.segVisible[0].title === '当前：全部 · 点击切本工作区',
    JSON.stringify({ color: st && st.color, title: s.segVisible[0] && s.segVisible[0].title }))
  check('10 保留 2 枚隐藏兼容钮：原文案「本工作区」/「全部」、display:none、aria-hidden',
    s.segAll.length === 3
      && s.segAll[0].text === '本工作区' && s.segAll[0].display === 'none' && s.segAll[0].ariaHidden === 'true' && s.segAll[0].tabIndex === -1
      && s.segAll[1].text === '全部' && s.segAll[1].display === 'none' && s.segAll[1].ariaHidden === 'true' && s.segAll[1].tabIndex === -1,
    JSON.stringify(s.segAll))
  // 方案 D 后右侧纯数字更窄，「全」微标右移约 28px；上面点待机胶囊留下的鼠标可能正停在它上面（hover 已触发、opacity 已是 1）。
  // 先把鼠标移出面板再量未 hover 的基线，再 hover 断言轻亮（只修测量起点，不改断言口径）。
  await page.mouse.move(8, 8)
  await page.waitForTimeout(400)
  const hoverBefore = await page.locator('.dsh-pitwall-seg button[data-scope-toggle="1"]').evaluate((el) => getComputedStyle(el).opacity)
  await page.locator('.dsh-pitwall-seg button[data-scope-toggle="1"]').hover()
  await page.waitForTimeout(80)
  const hoverAfter = await page.locator('.dsh-pitwall-seg button[data-scope-toggle="1"]').evaluate((el) => getComputedStyle(el).opacity)
  check('11 微标仅 hover 时轻亮（opacity 提升）', Number(hoverAfter) > Number(hoverBefore),
    hoverBefore + ' → ' + hoverAfter)

  await page.click('.dsh-pitwall-seg button[data-scope-toggle="1"]')
  await page.waitForTimeout(400)
  s = await page.evaluate(snap)
  check('12 点微标切「本工作区」→ 显示「本」、data-on/aria-pressed 跟随并持久化 showall=0',
    s.segVisible.length === 1 && s.segVisible[0].text === '本' && s.segVisible[0].on === null
      && s.segVisible[0].pressed === 'false' && s.showAllStored === '0',
    JSON.stringify({ visible: s.segVisible, stored: s.showAllStored }))
  await page.click('.dsh-pitwall-seg button[data-scope-toggle="1"]')
  await page.waitForTimeout(400)
  s = await page.evaluate(snap)
  check('13 再点切回「全部」→ 显示「全」并持久化 showall=1',
    s.segVisible.length === 1 && s.segVisible[0].text === '全' && s.segVisible[0].on === '1'
      && s.showAllStored === '1',
    JSON.stringify({ visible: s.segVisible, stored: s.showAllStored }))
  await page.locator('.dsh-pitwall-seg button').nth(0).evaluate((el) => el.click())
  await page.waitForTimeout(400)
  s = await page.evaluate(snap)
  check('14 隐藏兼容钮 [0]（本工作区）按文案点击仍触发 scopeTo',
    s.segVisible[0].text === '本' && s.showAllStored === '0',
    JSON.stringify({ visible: s.segVisible[0], stored: s.showAllStored }))
  await page.locator('.dsh-pitwall-seg button').nth(1).evaluate((el) => el.click())
  await page.waitForTimeout(400)
  s = await page.evaluate(snap)
  check('15 隐藏兼容钮 [1]（全部）按文案点击仍触发 scopeTo',
    s.segVisible[0].text === '全' && s.showAllStored === '1',
    JSON.stringify({ visible: s.segVisible[0], stored: s.showAllStored }))

  // ── 5. 菜单 / 双击复位 / 拖动 / 满宽定位当前 ─────────────────────────────────────
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.waitForTimeout(350)
  // R262：窄版菜单默认折叠低频项，测「菜单仍完整」前先展开「更多…」
  await expandMenuMore(page)
  let m = await menuRect()
  check('16 窄版底栏右键菜单展开「更多…」后仍完整、向上弹且整体在视口内',
    m !== null && m.top >= 7 && m.bottom <= m.vh - 7 && m.left >= 7 && m.right <= m.vw - 7
      && m.top < m.footTop && m.corners === 4 && m.refresh === 1 && m.width === 1
      && m.manage && m.skin && m.archived && m.trash,
    JSON.stringify(m))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-foot-menu.png') })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  await page.locator('.dsh-pitwall-foot').first().dblclick()
  await page.waitForTimeout(600)
  s = await page.evaluate(snap)
  check('17 窄版底栏双击复位（dock 回 right / center / 0）',
    JSON.parse(s.dockStored).side === 'right' && JSON.parse(s.dockStored).center === true && JSON.parse(s.dockStored).top === 0,
    String(s.dockStored))
  const beforeDrag = await page.evaluate(() => {
    const f = document.querySelector('.dsh-pitwall-foot').getBoundingClientRect()
    const n = document.querySelector('.dsh-pitwall-card').getBoundingClientRect()
    // R261：计数按钮与范围微标都有了命中扩展层，原来写死的几个取样点现在落在按钮上。
    // 拖动必须从 footer 本体开始 —— 扫一遍底栏中线，找第一个 elementFromPoint 就是 footer 的 x（runbar 与范围微标之间的 auto 空白等）。
    // R301（drag-smooth B5）：窄版不再渲染 resizer，最左 6px padding 现在也是 footer，但离卡片左缘只有 1px；
    // 本测试一次 move 跨 560px / 14 步（每步 40px），从最左 padding 起拖第一步就离开节点，收不到 pointermove。
    // 因此从「距左缘 40px」开始扫，保证起拖点在底栏内部、不在最左/最右的贴边 padding。
    const footEl = document.querySelector('.dsh-pitwall-foot')
    let pick = null
    for (let x = Math.ceil(f.left + 40); x <= f.right - 40; x += 1) {
      const hit = document.elementFromPoint(x, f.top + f.height / 2)
      if (hit === footEl) { pick = { x, y: f.top + f.height / 2, hit: 'dsh-pitwall-foot' }; break }
    }
    if (pick === null) pick = { x: f.right - 2, y: f.top + f.height / 2, hit: null }
    return { x: pick.x, y: pick.y, hit: pick.hit, f: { left: f.left, right: f.right, top: f.top, bottom: f.bottom }, left: Math.round(n.left), top: Math.round(n.top), side: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}').side }
  })
  await page.mouse.move(beforeDrag.x, beforeDrag.y)
  await page.mouse.down()
  await page.mouse.move(beforeDrag.x - 560, beforeDrag.y - 60, { steps: 14 })
  await page.waitForTimeout(120)
  const midDrag = await page.evaluate(() => ({
    dragging: document.querySelector('.dsh-pitwall-node[data-dragging="1"]') !== null,
    snap: (document.querySelector('.dsh-pitwall-node[data-snap]') || {}).getAttribute ? document.querySelector('.dsh-pitwall-node[data-snap]').getAttribute('data-snap') : '',
    left: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().left),
  }))
  await page.mouse.up()
  await page.waitForTimeout(600)
  s = await page.evaluate(snap)
  const afterDrag = await page.evaluate(() => ({ left: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().left), side: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}').side }))
  check('18 按住底栏拖动改位置、不误触范围微标',
    JSON.parse(s.dockStored).side === 'left' && s.showAllStored === '1'
      && Math.abs(afterDrag.left - beforeDrag.left) > 40,
    JSON.stringify({ before: beforeDrag, mid: midDrag, after: afterDrag, dock: s.dockStored, showAll: s.showAllStored }))
  await page.locator('.dsh-pitwall-foot').first().dblclick()
  await page.waitForTimeout(500)
  await page.locator('.dsh-pitwall-seg button[data-scope-toggle="1"]').evaluate((el) => el.click())
  await page.waitForTimeout(400)
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.waitForTimeout(250)
  await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
  await page.waitForTimeout(600)
  s = await page.evaluate(snap)
  check('19 满宽「定位当前」一字不动且点击可用',
    s.mode === 'full' && s.hasHead === true && s.footJump !== null
      && s.footJump.text === '定位当前' && (s.footJump.title || '').includes('滚到当前会话'),
    JSON.stringify({ mode: s.mode, jump: s.footJump }))
  await page.click('.dsh-pitwall-jump')
  await page.waitForTimeout(150)
  const jumped = await page.evaluate(() => document.querySelector('.dsh-pitwall-row[data-jump="1"]') !== null)
  check('20 满宽「定位当前」点击真的高亮当前行', jumped, 'data-jump=' + String(jumped))

  // ── 6. 红线守卫 ──────────────────────────────────────────────────────────────────
  check('21 CSS 规则数 <1000（R272 新口径）、0 pageerror、0 hooks 报错、无额外无限循环动画（提醒脉冲/鲸鱼循环除外）',
    compactGuard.rules > 0 && compactGuard.rules < 1000
      && s.rules === compactGuard.rules
      && pageErrors.length === 0 && hooksErrors.length === 0
      && compactGuard.infinite.length === 0 && compactGuard.footInfinite === 0,
    JSON.stringify({ rules: compactGuard.rules, pageErrors, hooksErrors, compactInfinite: compactGuard.infinite, footInfinite: compactGuard.footInfinite }))
} catch (err) {
  failed += 1
  console.error('R241 异常：' + String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close().catch(() => {})
  await browser.close().catch(() => {})
  await new Promise((r) => server.close(r))
}
console.log('\nR241 底栏实测：passed=' + passed + ' failed=' + failed + '；截图目录=' + SHOT_DIR)
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
