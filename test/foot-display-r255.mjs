// R255 — 窄版底栏重做：图标+数值（速度带 tok/s）、状态计数、范围微标（独占端口 9487）
// 先生原话（2026-12-26）：「底栏显示不全，再优化，以更好的形式展示，能看懂，精简文字信息，采用合适元素」。
// 背景：R254 把在跑指标并进 264px 窄卡 24px 底栏后，与范围微标、状态计数同挤一行，
// runbar 被压到 198px，末尾「总134.7M」在「总」字后被 overflow:hidden 裁掉。
// R255：四个文字标签换 8px 图标 + 9px 数值（速度带 7px tok/s 单位）；去掉「当前在跑」文字（留 5px 绿点）与「·」分隔符；
// 状态计数去掉独立圆点，语义色移到单字「跑/等/败」上；范围微标 marginLeft:auto 贴右。
// 方案 D（先生拍板纯数字着色）：状态计数只显示数字、数字本身按语义色着色（单字隐藏不占位），右侧约 50px→22px，
// 264 普通值（跑1等1败1）回到 fit=2、四枚指标小图标 4/4 可见；最坏单条 1/12 停在第 3 级（四枚数值全留、图标让位）。
// 本组守住：正常 / 三态 / 极端值（子12·1035 tok/s·≈12.3s·999.9M·12跑3等2败）/ 缺数据 / 无在跑，全部单行 24px、0 裁切；
// 全称仍由 title / aria-label 给出；范围微标与隐藏兼容钮、持久化、右键菜单、Shift+F10 不回归；CSS 规则数 <1000。
// @browser-group
import fs from 'node:fs'
import path from 'node:path'
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = Number(process.env.R255_PORT || 9487)
const NOW = Date.now()
const M = 60000
const H = 3600000
const baseIds = ['A1', 'A2', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R11', 'R12', 'W1', 'W2', 'W3', 'F1', 'F2', 'B1', 'B2']
const subIds = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12']
const allIds = baseIds.concat(subIds)
const byId = {}
for (const id of baseIds) {
  const isRun = /^R\d+$/.test(id)
  const isWait = /^W\d+$/.test(id)
  const isFail = /^F\d+$/.test(id)
  const cwd = id === 'A1' ? 'D:/r255/a1' : isRun ? 'D:/r255/run' : isWait ? 'D:/r255/wait' : isFail ? 'D:/r255/fail' : 'D:/r255/idle'
  const age = id === 'A1' ? 2 * M : isRun ? 5 * M : isWait ? 12 * M : isFail ? 20 * M : 40 * M
  byId[id] = { id, title: id === 'A1' ? 'R255 在跑主会话' : 'R255 ' + id, cwd, updatedAt: NOW - age, blank: false, origin: 'user' }
}
for (let i = 1; i <= 12; i += 1) {
  const id = 'S' + i
  byId[id] = { id, title: 'R255 子智能体 ' + id, cwd: 'D:/r255/a1', updatedAt: NOW - (M - i * 1000), blank: false, origin: 'subagent', parentId: 'A1' }
}
const stateSessions = {}
for (const id of allIds) {
  stateSessions[id] = { total: 800, failed: 0, phase: 'idle', waitMs: 5 * M, cwd: byId[id].cwd, title: byId[id].title, model: null, ctx: null, todos: null, events: null, verify: null }
}
const A1 = stateSessions.A1
A1.total = 134680179
A1.failed = 0
A1.phase = 'run'
A1.waitMs = 10000
A1.model = { provider: 'anthropic', model: 'claude' }
A1.turnOpen = true
A1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
const A2 = stateSessions.A2
A2.total = 0
A2.phase = 'run'
A2.waitMs = 10000
A2.turnOpen = true
A2.step = { turn: 1, step: 1, startedAt: NOW - 3000, firstTokenAt: 0 }
const setA1Metrics = (kind) => {
  if (kind === 'normal' || kind === 'three') {
    A1.total = 134680179
    A1.decode = { tokens: 80000, ms: 298483 }
    A1.ttft = { ms: 84000, steps: 10 }
    A1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
  } else if (kind === 'worst') {
    A1.total = 999900000
    A1.decode = { tokens: 103500, ms: 100000 }
    // 9990ms → firstTokenLabel 走 (ms/1000).toFixed(1) = 「10.0s」→ 可见「≈10.0s」，是首字标签最宽的一档（≈ + 5 字符）
    A1.ttft = { ms: 9990, steps: 1 }
    A1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
  } else {
    A1.total = 0
    delete A1.decode
    delete A1.ttft
    A1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
  }
}
setA1Metrics('normal')
const pending = (id) => ({ pendingInteraction: { kind: 'approval', answerable: true, key: 'r255-' + id, displayReason: { zh: '等待确认' } } })
const statusOf = (name) => {
  const st = new Map()
  if (name === 'normal') { st.set('A1', { running: true }); st.set('S1', { running: true }) }
  if (name === 'three') { st.set('A1', { running: true }); st.set('S1', { running: true }); st.set('W1', pending('W1')); st.set('F1', { completionFailed: true }) }
  if (name === 'worst') {
    st.set('A1', { running: true })
    for (let i = 2; i <= 12; i += 1) st.set('R' + i, { running: true })
    for (let i = 1; i <= 3; i += 1) st.set('W' + i, pending('W' + i))
    for (let i = 1; i <= 2; i += 1) st.set('F' + i, { completionFailed: true })
    st.set('S1', { running: true }); st.set('S2', { running: true })
  }
  if (name === 'missing') { st.set('A2', { running: true }) }
  if (name === 'none') { st.set('W1', pending('W1')); st.set('F1', { completionFailed: true }) }
  return Array.from(st.entries())
}
const BASE_LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
let ctx
let page
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.route('**/plugin**', async (route) => {
        const url = route.request().url()
        if (/archive/i.test(url)) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: stateSessions, totals: {}, archived: [] }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = 'A1'
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { ls: BASE_LS, ids: baseIds.concat(['S1', 'S2']), byId, status: statusOf('normal') })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text())) })
  await page.waitForTimeout(700)
  // 默认态已改为汇总（Σ）：先点 Σ 进单条，下面 1–15 条沿用单条口径；最坏态的分页/退化按新规则调整。
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(400)

  const snap = () => page.evaluate(() => {
    const r2 = (x) => +x.toFixed(2)
    const card = document.querySelector('.dsh-pitwall-card')
    const foot = document.querySelector('.dsh-pitwall-foot')
    const bar = document.querySelector('[data-r253-runbar]')
    const seg = document.querySelector('.dsh-pitwall-seg')
    const segBtns = seg ? Array.from(seg.querySelectorAll('button')) : []
    const status = foot ? foot.querySelector('[data-r241-status="1"]') : null
    const fr = foot ? foot.getBoundingClientRect() : null
    const fcs = foot ? getComputedStyle(foot) : null
    const contentLeft = fr ? fr.left + parseFloat(fcs.paddingLeft) : 0
    const contentRight = fr ? fr.right - parseFloat(fcs.paddingRight) : 0
    const gap = fcs ? (parseFloat(fcs.columnGap) || 0) : 0
    let barInfo = null
    if (bar) {
      const br = bar.getBoundingClientRect()
      const oldFlex = bar.style.flex
      bar.style.flex = 'none'
      const naturalW = bar.getBoundingClientRect().width
      bar.style.flex = oldFlex
      const metrics = {}
      for (const el of bar.querySelectorAll('[data-r253-k]')) {
        const k = el.getAttribute('data-r253-k')
        const er = el.getBoundingClientRect()
        metrics[k] = { text: el.textContent.trim(), title: el.getAttribute('title') || '', x: r2(er.left), right: r2(er.right), w: r2(er.width),
          vs: el.querySelector('b') ? getComputedStyle(el.querySelector('b')).fontSize : '', us: el.querySelector('em') ? getComputedStyle(el.querySelector('em')).fontSize : '',
          inside: er.left >= br.left - 0.5 && er.right <= br.right + 0.5 && er.right <= contentRight + 0.5 && er.left >= contentLeft - 0.5 }
      }
      const icons = Array.from(bar.querySelectorAll('svg')).map((s) => { const r = s.getBoundingClientRect(); return { w: r2(r.width), h: r2(r.height), hidden: s.getAttribute('aria-hidden'), inside: r.right <= br.right + 0.5 } })
      const icoVisible = Array.from(bar.querySelectorAll('[data-run-ico]')).filter((el) => el.getClientRects().length > 0).length
      barInfo = { id: bar.getAttribute('data-run-id'), wait: bar.getAttribute('data-run-wait'), sub: bar.getAttribute('data-run-sub'), speed: bar.getAttribute('data-run-speed'), ttft: bar.getAttribute('data-run-ttft'), total: bar.getAttribute('data-run-total'),
        aria: bar.getAttribute('aria-label') || '', title: bar.getAttribute('title') || '', text: bar.textContent.replace(/\s+/g, ' ').trim(),
        w: r2(br.width), naturalW: r2(naturalW), h: r2(br.height), right: r2(br.right), metrics, icons, icoVisible,
        inside: br.left >= contentLeft - 0.5 && br.right <= contentRight + 0.5, scrollOverflow: bar.scrollWidth - bar.clientWidth,
        flex: getComputedStyle(bar).flex, overflow: getComputedStyle(bar).overflow, whiteSpace: getComputedStyle(bar).whiteSpace }
    }
    const statusParts = status ? Array.from(status.querySelectorAll('[data-r241-k]')).map((el) => {
      const sr = el.getBoundingClientRect()
      const shortEl = el.querySelector('[data-r241-short]')
      const numEl = el.querySelector('b')
      // 方案 D（纯数字着色）：可见文字是 <b> 里的数字且数字本身按语义色着色；单字 data-r241-short 保留在 DOM 但 display:none + aria-hidden。
      return { k: el.getAttribute('data-r241-k'), text: el.textContent.trim(), title: el.title,
        num: numEl ? numEl.textContent.trim() : '', numColor: numEl ? getComputedStyle(numEl).color : '', numSize: numEl ? getComputedStyle(numEl).fontSize : '',
        short: shortEl ? shortEl.textContent.trim() : '', shortDisplay: shortEl ? getComputedStyle(shortEl).display : '', shortHidden: shortEl ? shortEl.getAttribute('aria-hidden') : null,
        right: r2(sr.right), inside: sr.right <= contentRight + 0.5 && sr.left >= contentLeft - 0.5 }
    }) : []
    const segVisible = segBtns.filter((b) => b.getClientRects().length > 0).map((b) => {
      const r = b.getBoundingClientRect(); const s = getComputedStyle(b)
      return { text: b.textContent.trim(), w: r2(r.width), h: r2(r.height), title: b.title, pressed: b.getAttribute('aria-pressed'), on: b.getAttribute('data-on'), toggle: b.getAttribute('data-scope-toggle'),
        borderStyle: s.borderStyle, borderWidth: s.borderWidth, borderRadius: s.borderRadius, bg: s.backgroundColor, bgImg: s.backgroundImage, shadow: s.boxShadow, right: r2(r.right), inside: r.right <= contentRight + 0.5 }
    })
    const segAll = segBtns.map((b) => ({ text: b.textContent.trim(), display: getComputedStyle(b).display, ariaHidden: b.getAttribute('aria-hidden'), tabIndex: b.tabIndex }))
    const segW = seg ? seg.getBoundingClientRect().width : 0
    const stW = status ? status.getBoundingClientRect().width : 0
    const contentW = fr ? fr.width - parseFloat(fcs.paddingLeft) - parseFloat(fcs.paddingRight) : 0
    const spare = fr ? r2(contentW - ((barInfo ? barInfo.naturalW + gap : 0) + (seg ? segW + gap : 0) + (status ? stW : 0))) : null
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const infinite = [...document.querySelectorAll('.dsh-pitwall-foot *')].filter((el) => {
      const a = getComputedStyle(el).animationName
      return a && a !== 'none' && /infinite/.test(getComputedStyle(el).animationIterationCount)
    }).length
    return {
      mode: card ? card.getAttribute('data-mode') : null,
      cardW: card ? r2(card.getBoundingClientRect().width) : 0,
      cardH: card ? r2(card.getBoundingClientRect().height) : 0,
      footH: fr ? r2(fr.height) : 0,
      footW: fr ? r2(fr.width) : 0,
      footWrap: fcs ? fcs.flexWrap : null,
      footFont: fcs ? fcs.fontSize : null,
      footOverflow: foot ? foot.scrollWidth - foot.clientWidth : null,
      footText: foot ? foot.textContent.replace(/\s+/g, ' ').trim() : '',
      contentW: r2(contentW), contentRight: r2(contentRight), gap,
      spare, bar: barInfo, statusParts,
      statusText: status ? status.textContent.replace(/\s+/g, '').trim() : null,
      statusAria: status ? status.getAttribute('aria-label') : null,
      statusRight: status ? r2(status.getBoundingClientRect().right) : null,
      statusW: status ? r2(status.getBoundingClientRect().width) : null,
      statusGap: status ? getComputedStyle(status).columnGap : null,
      segVisible, segAll, rules, infinite,
      fit: foot ? foot.getAttribute('data-fit') : null,
      pager: card ? card.querySelector('[data-run-pager]') !== null : false,
      spark: bar ? bar.querySelector('[data-run-spark]') !== null : false,
      pill: (() => { const p = foot ? foot.querySelector('.dsh-pitwall-rotate') : null; if (p === null) return null
        const pr = p.getBoundingClientRect()
        return { w: r2(pr.width), h: r2(pr.height), tight: p.getAttribute('data-tight'), text: p.textContent } })(),
      showAllStored: localStorage.getItem('dsh-pitwall:showall'),
      hasJump: !!(foot && foot.querySelector('.dsh-pitwall-jump')),
    }
  })

  const apply = async (name, ids, current) => {
    setA1Metrics(name === 'three' ? 'three' : name)
    const status = statusOf(name)
    await page.evaluate((arg) => {
      window.__current = arg.current
      window.__set(arg.ids, arg.byId, new Map(arg.status))
    }, { ids, byId, status, current: current || 'A1' })
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.waitForTimeout(1100)
  }
  const runIds = baseIds.concat(['S1', 'S2'])
  const logSnap = (s) => JSON.stringify({ spare: s.spare, runbar: s.bar && { w: s.bar.w, naturalW: s.bar.naturalW, overflow: s.bar.scrollOverflow, text: s.bar.text, metrics: s.bar.metrics }, status: s.statusText, footH: s.footH, footOverflow: s.footOverflow, pager: s.pager, spark: s.spark })

  // ── 1. 正常值：子 2 / 268 tok/s / ≈8.4s / 134.7M，单态 1 跑 ─────────────────────
  await apply('normal', runIds)
  let s = await snap()
  check('1 正常场景：窄卡 264px、底栏 24px 单行 nowrap、无横向溢出，预算有富余',
    s.mode === 'compact' && s.cardW === 264 && s.footH === 24 && s.footWrap === 'nowrap' && s.footOverflow === 0
      && s.spare !== null && s.spare >= 2 && s.bar && s.bar.inside && s.bar.h <= 24 && s.bar.scrollOverflow <= 0,
    logSnap(s))
  // 方案B（先生拍板）：264 宽正常场景（右侧只有「跑1」）统一退化链停在第 2 级——先把 42×18 胶囊收成 18×18「⟳」，
  // 指标小图标与四枚数值全部保住（第 3 级才藏图标）。
  check('2 正常场景（264 宽）：方案B统一链第 2 级——胶囊收成 18×18「⟳」（data-tight=1），四枚指标小图标仍在（svg 8×8 可见、aria-hidden），四枚指标数值全显示：子12（12 个子会话，1 在跑）/ 268 tok/s / ≈8.4s / 134.7M，10/8 字号，旧文字标签不占位',
    s.bar && s.bar.sub === '12' && s.bar.speed === '268' && s.bar.total === '134680179'
      && s.bar.metrics.sub.text === '12' && s.bar.metrics.speed.text === '268tok/s'
      && s.bar.metrics.first.text === '≈8.4s' && s.bar.metrics.total.text === '134.7M'
      && Object.values(s.bar.metrics).every((m) => m.inside)
      && s.fit === '2'
      && s.pill !== null && s.pill.w === 18 && s.pill.h === 18 && s.pill.tight === '1' && s.pill.text === '⟳'
      && s.bar.icons.length === 4 && s.bar.icons.every((i) => i.w === 8 && i.h === 8 && i.hidden === 'true' && i.inside)
      && s.bar.metrics.speed.vs === '10px' && s.bar.metrics.speed.us === '8px' && s.bar.metrics.total.vs === '10px'
      && !/当前在跑|速度|首字|子智能体|总 token/.test(s.bar.text),
    JSON.stringify({ fit: s.fit, pill: s.pill, text: s.bar && s.bar.text, metrics: s.bar && s.bar.metrics, icons: s.bar && s.bar.icons }))
  check('3 正常场景：全称与「平均」仍在 title / aria-label（当前在跑会话指标、子智能体 12（1 在跑）、速度 268 tok/s、平均首字、总 token 134.7M）',
    s.bar && s.bar.aria.includes('当前在跑会话指标') && s.bar.aria.includes('R255 在跑主会话')
      && s.bar.aria.includes('子智能体 12（1 在跑）') && s.bar.aria.includes('速度 268 tok/s')
      && s.bar.aria.includes('平均首字（历史步骤均值）') && s.bar.aria.includes('总 token 134.7M')
      && s.bar.title === s.bar.aria
      && s.bar.metrics.sub.title.includes('子智能体 12') && s.bar.metrics.sub.title.includes('1 在跑')
      && s.bar.metrics.speed.title.includes('速度 268 tok/s') && s.bar.metrics.first.title.includes('平均首字')
      && s.bar.metrics.first.title.includes('8.4s') && s.bar.metrics.total.title.includes('总 token 134.7M'),
    JSON.stringify({ aria: s.bar && s.bar.aria, titles: s.bar && Object.fromEntries(Object.entries(s.bar.metrics).map(([k, v]) => [k, v.title])) }))

  // ── 2. 三态计数（1 跑 / 1 等 / 1 败）下仍不裁 ─────────────────────────────────
  await apply('three', runIds)
  s = await snap()
  // 方案 D（先生拍板纯数字着色）：可见文字只剩数字（1|1|1），数字本身按 DOT.run/wait/fail 着色，顺序固定 跑→等→败，组内 gap 3px；
  // 单字「跑/等/败」节点保留在 DOM 但 display:none + aria-hidden（不再显示）。
  check('4 三态计数（方案D 纯数字着色）：只显示数字 1|1|1（单字隐藏）、顺序 run/wait/fail、数字各按语义色着色三色互异、9px、组内 gap 3px；title/aria 仍给全称 + 可点提示，不出现「待处理/失败」全称',
    s.bar && s.statusParts.length === 3
      && s.statusParts.map((p) => p.k).join(',') === 'run,wait,fail'
      && s.statusParts.map((p) => p.num).join('|') === '1|1|1'
      && s.statusParts.every((p) => /^\d+$/.test(p.num) && /\d/.test(p.text) && p.numSize === '9px' && p.numColor && p.numColor !== 'rgba(0, 0, 0, 0)' && p.inside
        && p.shortDisplay === 'none' && p.shortHidden === 'true')
      && new Set(s.statusParts.map((p) => p.numColor)).size === 3
      && s.statusGap === '3px'
      && s.statusParts[0].title === '1 在跑 · 点击跳到下一条' && s.statusParts[1].title === '1 待处理 · 点击跳到下一条' && s.statusParts[2].title === '1 失败 · 点击跳到下一条'
      && (s.statusAria || '').includes('1 在跑') && (s.statusAria || '').includes('1 待处理') && (s.statusAria || '').includes('1 失败')
      && !s.footText.includes('待处理') && !s.footText.includes('失败'),
    JSON.stringify({ status: s.statusText, parts: s.statusParts, aria: s.statusAria }))
  // 方案 D 的收益：右侧三态由原版约 50px 降到约 22px，264 宽普通值（1 在跑 + 1 待 + 1 败）从第 3 级回到第 2 级，4 枚指标小图标 4/4 可见。
  check('5 三态计数（方案D）：右侧纯数字宽 ≤26px → 264 普通值 fit=2（胶囊 18×18、四枚指标小图标 4/4 可见）、指标组没被压缩（自然宽=实占宽）、各指标与状态都完整落在底栏内容区，仍有富余',
    s.bar && Math.abs(s.bar.naturalW - s.bar.w) <= 0.6 && s.bar.scrollOverflow <= 0 && s.spare !== null && s.spare >= 2
      && s.fit === '2' && s.bar.icons.length === 4 && s.bar.icoVisible === 4
      && s.statusW !== null && s.statusW <= 26
      && Object.values(s.bar.metrics).every((m) => m.inside) && s.statusParts.every((p) => p.inside)
      && s.statusRight <= s.contentRight + 0.5,
    logSnap(s) + ' statusW=' + s.statusW + ' icoVisible=' + (s.bar && s.bar.icoVisible))

  // ── 3. 极端值：子 12 / 1035 tok/s / ≈10.0s / 999.9M / 12 跑 3 等 2 败 ──────────
  await apply('worst', allIds)
  s = await snap()
  // 方案 D：右侧纯数字省约 28px，最坏单条 1/12 从第 4 级回到第 3 级（先缩胶囊→藏图标），四枚数值全留（≈10.0s 不再被藏）。
  check('6 极端宽度（单条 1/12，264px）：子12 / 1035 tok/s / ≈10.0s / 999.9M 与状态纯数字 12|3|2——切换钮 1/12 永不藏、火花被藏；方案D 统一链停在第 3 级（胶囊 18×18→藏图标），四枚数值全留、指标 10/8、自然宽=实占宽、0 裁切、预算仍 ≥0',
    s.bar && s.bar.sub === '12' && s.bar.speed === '1035' && s.bar.total === '999900000'
      && Object.keys(s.bar.metrics).join(',') === 'sub,speed,first,total'
      && s.fit === '3'
      && s.bar.metrics.sub.text === '12' && s.bar.metrics.speed.text === '1035tok/s'
      && s.bar.metrics.first.text === '≈10.0s' && s.bar.metrics.total.text === '999.9M'
      && s.bar.text === '121035tok/s≈10.0s999.9M'
      && Math.abs(s.bar.naturalW - s.bar.w) <= 0.6 && s.bar.scrollOverflow <= 0 && s.bar.inside
      && Object.values(s.bar.metrics).every((m) => m.inside) && s.bar.icons.every((i) => i.inside)
      && s.bar.icons.length === 4 && s.bar.icoVisible === 0 && s.pill !== null && s.pill.w === 18 && s.pill.h === 18 && s.pill.tight === '1'
      && s.bar.metrics.total.vs === '10px' && s.bar.metrics.speed.us === '8px'
      && s.pager === true && s.spark === false
      && s.spare !== null && s.spare >= 0 && s.footOverflow === 0 && s.footH === 24,
    logSnap(s) + ' fit=' + s.fit + ' icoVisible=' + (s.bar && s.bar.icoVisible))
  check('7 极端值：状态纯数字 12|3|2 完整显示（单字隐藏、数字三色互异）且都在底栏内、右缘贴齐内容区；title 全称 + 可点提示含 12 在跑 / 3 待处理 / 2 失败',
    s.statusParts.length === 3
      && s.statusParts.map((p) => p.num).join('|') === '12|3|2'
      && s.statusParts.every((p) => p.inside && p.shortDisplay === 'none' && p.numColor && p.numColor !== 'rgba(0, 0, 0, 0)')
      && new Set(s.statusParts.map((p) => p.numColor)).size === 3
      && s.statusRight <= s.contentRight + 0.5 && s.contentRight - s.statusRight <= 1
      && s.statusParts[0].title === '12 在跑 · 点击跳到下一条' && s.statusParts[1].title === '3 待处理 · 点击跳到下一条' && s.statusParts[2].title === '2 失败 · 点击跳到下一条'
      && (s.statusAria || '').includes('12 在跑') && (s.statusAria || '').includes('3 待处理') && (s.statusAria || '').includes('2 失败'),
    JSON.stringify({ status: s.statusText, parts: s.statusParts, right: s.statusRight, contentRight: s.contentRight, aria: s.statusAria }))
  check('8 极端值：aria 仍给全称（子智能体 12（2 在跑）、速度 1035 tok/s、平均首字、总 token 999.9M）',
    s.bar && s.bar.aria.includes('子智能体 12（2 在跑）') && s.bar.aria.includes('速度 1035 tok/s')
      && s.bar.aria.includes('平均首字（历史步骤均值）') && s.bar.aria.includes('总 token 999.9M')
      && s.bar.metrics.speed.title.includes('速度 1035 tok/s') && s.bar.metrics.total.title.includes('总 token 999.9M'),
    JSON.stringify({ aria: s.bar && s.bar.aria }))

  // ── 4. 缺数据（R264）：在跑但尚无 token/首字 → 明确显示「等待首字…」 ─────────────
  await apply('missing', baseIds, 'A2')
  s = await snap()
  check('9 缺数据（R264）：在跑尚无 token/首字时显示「等待首字…」，不渲染三枚空指标图标、不出现 —/0 占位，仍单行不裁',
    s.bar && s.bar.id === 'A2' && s.bar.wait === '1' && Object.keys(s.bar.metrics).length === 0
      && s.bar.icons.length === 0 && s.bar.text === '等待首字…' && (s.bar.aria || '').includes('等待首字…')
      && !(s.bar.aria || '').includes('子智能体 0') && !s.bar.text.includes('0 tok/s')
      && Math.abs(s.bar.naturalW - s.bar.w) <= 0.6 && s.bar.scrollOverflow <= 0 && s.spare !== null && s.spare >= 20 && s.footOverflow === 0,
    logSnap(s))

  // ── 5. 无在跑：指标带不渲染，底栏回到范围微标 + 状态计数，仍 24px ──────────────
  await apply('none', baseIds)
  s = await snap()
  check('10 无在跑：不渲染指标带；底栏仍 24px，范围微标 + 状态纯数字 1|1（等、败）可见（单字隐藏）、无「定位当前」',
    s.bar === null && s.footH === 24 && s.footOverflow === 0 && s.hasJump === false && !s.footText.includes('定位当前')
      && s.statusParts.length === 2 && s.statusParts.map((p) => p.k).join(',') === 'wait,fail' && s.statusParts.map((p) => p.num).join('|') === '1|1'
      && s.statusParts.every((p) => p.inside && p.shortDisplay === 'none')
      && s.segVisible.length === 1 && s.segVisible[0].text === '全' && s.spare !== null && s.spare >= 20,
    JSON.stringify({ bar: s.bar, footH: s.footH, status: s.statusText, spare: s.spare, cardH: s.cardH }))

  // ── 6. 范围微标、隐藏兼容钮、持久化、右键与键盘 ────────────────────────────────
  // 范围切换用 three 夹具：切到「本工作区」后 W1（等我）/ F1（失败）是热行，不随工作区过滤，
  // 看板仍保留；normal 夹具里本工作区只剩当前会话 A1，按产品原有「没有别的会话要看就收起」规则整卡会卸载。
  await apply('three', runIds)
  s = await snap()
  const tv = s.segVisible[0]
  check('11 范围微标 1 枚可见：16–22px 宽、≤16 高、无边框/无实心背景/无圆角/无阴影；「全」+ title 完整方向；2 枚隐藏兼容钮仍在',
    s.segVisible.length === 1 && tv && tv.text === '全' && tv.toggle === '1' && tv.w >= 16 && tv.w <= 22 && tv.h <= 16
      && (tv.borderStyle === 'none' || tv.borderWidth === '0px') && tv.borderRadius === '0px'
      && tv.bgImg === 'none' && (tv.bg === 'rgba(0, 0, 0, 0)' || tv.bg === 'transparent') && tv.shadow === 'none'
      && tv.title === '当前：全部 · 点击切本工作区' && tv.pressed === 'true' && tv.on === '1' && tv.inside
      && s.segAll.length === 3 && s.segAll.filter((b) => b.display === 'none' && b.ariaHidden === 'true' && b.tabIndex === -1).length === 2
      && s.segAll.map((b) => b.text).join('|').includes('本工作区') && s.segAll.map((b) => b.text).join('|').includes('全部'),
    JSON.stringify({ visible: s.segVisible, all: s.segAll }))
  const tg = page.locator('.dsh-pitwall-seg button[data-scope-toggle="1"]')
  await tg.click({ timeout: 6000 })
  await page.waitForTimeout(450)
  const t1 = await snap()
  await tg.click({ timeout: 6000 })
  await page.waitForTimeout(450)
  const t2 = await snap()
  check('12 点微标切「本工作区」→ 显示「本」、aria-pressed=false、showall=0；再点回「全」、showall=1',
    t1.segVisible.length === 1 && t1.segVisible[0].text === '本' && t1.segVisible[0].pressed === 'false' && t1.segVisible[0].on === null && t1.showAllStored === '0'
      && t2.segVisible.length === 1 && t2.segVisible[0].text === '全' && t2.segVisible[0].pressed === 'true' && t2.showAllStored === '1',
    JSON.stringify({ t1: { seg: t1.segVisible, stored: t1.showAllStored }, t2: { seg: t2.segVisible, stored: t2.showAllStored } }))
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.waitForTimeout(250)
  const menu = await page.evaluate(() => {
    const m = document.querySelector('.dsh-pitwall-menu')
    if (!m) return null
    const foot = document.querySelector('.dsh-pitwall-foot').getBoundingClientRect()
    const r = m.getBoundingClientRect()
    // 与 R241 一致：菜单从底栏上方弹出（顶边在底栏顶边之上），整块在视口内
    return { buttons: m.querySelectorAll('button').length, above: r.top < foot.top, inViewport: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight }
  })
  check('13 新底栏右键仍弹出菜单（有菜单项、向上弹、整体在视口内）', menu !== null && menu.buttons >= 6 && menu.above === true && menu.inViewport === true, JSON.stringify(menu))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  await page.locator('.dsh-pitwall-foot').first().focus()
  await page.keyboard.press('Shift+F10')
  await page.waitForTimeout(300)
  const kbMenu = await page.evaluate(() => { const m = document.querySelector('.dsh-pitwall-menu'); return m ? m.querySelectorAll('button').length : 0 })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const focusBack = await page.evaluate(() => document.activeElement ? document.activeElement.className : '')
  check('14 键盘 Shift+F10 在底栏打开菜单，Esc 关闭并回焦底栏', kbMenu >= 6 && /dsh-pitwall-foot/.test(focusBack), JSON.stringify({ kbMenu, focusBack }))

  // ── 7. 预算与稳定性 ────────────────────────────────────────────────────────────
  s = await snap()
  check('15 CSS 规则数 <1000（R272 新口径；R268–R271 后实测 997；R301 拖动期暂停动画后 998）、底栏内无无限循环动画、0 pageerror、0 console.error',
    s.rules > 0 && s.rules < 1000 && s.infinite === 0 && pageErrors.length === 0 && consoleErrors.length === 0,
    JSON.stringify({ rules: s.rules, infinite: s.infinite, pageErrors, consoleErrors }))
  console.log('\nR255 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
