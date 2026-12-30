// R301（drag-smooth）— 窄版拖动三件事：拖不动 / 会卡一下 / 不流畅
//
// A（拖不动）：窄版卡片顶部 6px 拖动条（绝对定位在 .body 既有 6px 顶部内边距上，不撑高、不压第一行）；
//            待机胶囊整颗可拖（外层 shell force 起拖），未移动的点击仍展开；
//            整卡/行/空白仍不是拖动面（行点击、右键菜单、文本选择不受影响）。
// B（卡一下）：startDrag 排除 [role="button"] / [data-hit] —— runbar（span role=button）与三态计数 / pager / scope
//            按下不再起拖（runbar 纯点击开图例）；窄版不渲染 -resizer（满宽仍有）；命中扩展层只保留上下扩展。
// C（不流畅）：data-dragging 期间本面板所有动画 animation-play-state:paused；resnap / place 的 .sico 重吸限定本面板，
//            不再 document 全量扫。
//
// 反假对照（手工）：去掉拖动条 → 1 红；把 [role="button"] 从排除表拿掉 → 4 红；恢复窄版 resizer → 2 红；
//                  把命中层 left/right 改回 -3/-2 → 6 红；删 animation-play-state 规则 → 8 红；resnap 改回 document → 9 红。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.DS_PORT || 23055)
const NOW = Date.now()
const M = 60000
const H = 3600000

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const ids = ['W1', 'F1', 'R1', 'R2', 'D1', 'B12', 'B59', 'OLD']
const titles = {
  W1: 'R301 等我', F1: 'R301 失败', R1: 'R301 在跑甲', R2: 'R301 在跑乙',
  D1: 'R301 已完成', B12: 'R301 刚空闲', B59: 'R301 较旧空闲', OLD: 'R301 3 小时空闲',
}
const byId = {}
for (const id of ids) {
  const age = id === 'W1' ? 140 * M : id === 'F1' ? 20 * M : id === 'R1' ? 2 * M : id === 'R2' ? 4 * M
    : id === 'D1' ? 8 * M : id === 'B12' ? 12 * M : id === 'B59' ? 59 * M : 3 * H
  byId[id] = { id, title: titles[id], cwd: 'D:/r301/' + id, updatedAt: NOW - age, blank: false, origin: 'user' }
}
const statusSeed = [
  ['W1', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r301-approval', displayReason: { zh: '允许读取测试目录' } } }],
  ['F1', { completionFailed: true }],
  ['R1', { running: true }],
  ['R2', { running: true }],
  ['D1', { completionUnread: true }],
]
const states = {}
for (const id of ids) {
  states[id] = { total: 1000, failed: 0, phase: 'idle', waitMs: 0, cwd: byId[id].cwd, title: titles[id], model: null, ctx: null, todos: null, events: null, verify: null }
}
states.W1.total = 45678
states.W1.phase = 'wait'
states.W1.waitMs = 2 * H
states.W1.model = { provider: 'anthropic', model: 'claude' }
states.F1.total = 1200
states.F1.failed = 1
states.F1.phase = 'fail'
states.F1.waitMs = 5 * M
states.F1.verify = { lastEnd: 'error', lastToolError: 'TOOL_TIMEOUT', toolErrors: 1 }
states.F1.events = [{ kind: 'error', t: NOW - 2 * M, text: '工具超时未返回' }]
states.R1.total = 134680179
states.R1.phase = 'run'
states.R1.waitMs = 10000
states.R1.turnOpen = true
states.R1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
states.R1.decode = { tokens: 80000, ms: 298483 }
states.R1.ttft = { ms: 84000, steps: 10 }
states.R1.tools = { count: 2, since: NOW - 4000 }
states.R1.model = { provider: 'anthropic', model: 'claude' }
states.R2.total = 50000
states.R2.phase = 'run'
states.R2.turnOpen = true
states.R2.step = { turn: 1, step: 1, startedAt: NOW - 2000, firstTokenAt: 0 }
states.R2.decode = { tokens: 2000, ms: 8000 }
states.R2.ttft = { ms: 12000, steps: 3 }
states.R2.model = { provider: 'openai', model: 'gpt' }
states.D1.phase = 'done'
states.D1.waitMs = 30000
states.D1.verify = { lastEnd: 'completed', toolErrors: 0 }
states.B12.phase = 'idle'
states.B12.waitMs = 12 * M
states.B59.phase = 'idle'
states.B59.waitMs = 59 * M

const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off', 'icon-style': 'halo',
}

const server = await startServer(PORT, { sessions: states, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
let ctxMain
let ctxFull
let ctxStandby

const seed = async (p, ls, rowIds, status) => {
  await p.evaluate((arg) => {
    localStorage.clear()
    for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 80 }))
    window.__current = 'R1'
    window.__opened = []
    const st = new Map()
    for (const [id, raw] of arg.status) {
      const s = Object.assign({}, raw)
      if (s.pendingInteraction) {
        s.pendingInteraction = Object.assign({}, s.pendingInteraction, { answer: () => Promise.resolve() })
      }
      st.set(id, s)
    }
    window.__set(arg.ids, arg.byId, st)
  }, { ls, ids: rowIds, byId, status })
}

try {
  // ═══════════════════════════════════════════════════════════════════════════
  // 1. 窄版：拖动条 / 无 resizer / 命中层 / 动画暂停 / 拖动阈值 / 吸附 / 范围 spy
  // ═══════════════════════════════════════════════════════════════════════════
  const opened = await openBoard({
    browser, port: PORT, settle: 1500, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => { await seed(p, BASE_LS, ids, statusSeed) },
  })
  ctxMain = opened.ctx
  const page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await page.waitForTimeout(1300)
  await page.waitForTimeout(500)

  const cardInfo = () => page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    if (!card) return null
    const node = card.closest('.dsh-pitwall-node')
    const r = card.getBoundingClientRect()
    const handle = card.querySelector('[data-drag-handle="compact"]')
    const hr = handle ? handle.getBoundingClientRect() : null
    const cs = handle ? getComputedStyle(handle) : null
    const body = card.querySelector('.dsh-pitwall-body')
    const firstRow = body ? body.querySelector('.dsh-pitwall-row') : null
    const fr = firstRow ? firstRow.getBoundingClientRect() : null
    return {
      mode: card.getAttribute('data-mode'),
      card: { w: +r.width.toFixed(1), h: +r.height.toFixed(1), left: Math.round(r.left), top: Math.round(r.top) },
      handle: handle ? { h: +hr.height.toFixed(1), top: +hr.top.toFixed(1), bottom: +hr.bottom.toFixed(1), left: +hr.left.toFixed(1), w: +hr.width.toFixed(1), cursor: cs.cursor, position: cs.position, ariaHidden: handle.getAttribute('aria-hidden') } : null,
      firstRowTop: fr ? +fr.top.toFixed(1) : null,
      resizers: card.querySelectorAll('.dsh-pitwall-resizer').length,
      hresizers: card.querySelectorAll('.dsh-pitwall-hresizer').length,
      nodeDragging: node ? node.getAttribute('data-dragging') : null,
      nodeSnap: node ? node.getAttribute('data-snap') : null,
      dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || 'null'),
      foot: (() => { const f = card.querySelector('.dsh-pitwall-foot'); return f ? { h: +f.getBoundingClientRect().height.toFixed(1), overflow: f.scrollWidth - f.clientWidth } : null })(),
    }
  })

  let s = await cardInfo()
  check('1 前置：窄版卡片就位、无表头', s !== null && s.mode === 'compact', JSON.stringify(s && s.card))
  check('2 窄版卡片顶部有明确的拖动把手（[data-drag-handle=compact]，6px 高、grab、aria-hidden，绝对定位在既有顶部 padding 上）',
    s !== null && s.handle !== null && s.handle.h >= 6 && s.handle.h <= 10 && s.handle.cursor === 'grab'
      && s.handle.position === 'absolute' && s.handle.ariaHidden === 'true'
      && s.handle.top >= s.card.top - 0.5 && s.handle.top <= s.card.top + 2,
    JSON.stringify(s && s.handle))
  check('3 把手不撑高卡片、不压第一行：把手底 ≤ 第一行顶，隐藏把手前后卡片高度不变',
    s !== null && s.handle !== null && s.firstRowTop !== null && s.handle.bottom <= s.firstRowTop + 0.5,
    JSON.stringify({ handleBottom: s && s.handle && s.handle.bottom, firstRowTop: s && s.firstRowTop }))
  const heightDelta = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const h0 = card.getBoundingClientRect().height
    const hd = card.querySelector('[data-drag-handle="compact"]')
    hd.style.display = 'none'
    const h1 = card.getBoundingClientRect().height
    hd.style.display = ''
    return +(h1 - h0).toFixed(2)
  })
  check('3b 把手 display:none 前后卡片高度差 = 0（绝对定位不占布局）', Math.abs(heightDelta) <= 0.5, 'delta=' + heightDelta)
  check('4 窄版不渲染右缘/左缘宽度把手（-resizer 0 个）与高度把手；满宽另行断言',
    s !== null && s.resizers === 0 && s.hresizers === 0, JSON.stringify({ resizers: s && s.resizers, hresizers: s && s.hresizers }))
  check('5 窄版底栏仍是 24px 单行 0 横向溢出', s !== null && s.foot !== null && s.foot.h === 24 && s.foot.overflow <= 0, JSON.stringify(s && s.foot))

  // ── 命中测试辅助：按下 → 移动 → 松手，全程不得出现 data-dragging / 卡片不得动 ────────
  const noDragAt = async (label, sel) => {
    const info = await page.evaluate((sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const hit = document.elementFromPoint(cx, cy)
      return { cx, cy, hitTag: hit ? hit.tagName : '', hitCls: hit ? (typeof hit.className === 'string' ? hit.className : '') : '', hitData: hit ? (hit.getAttribute('data-hit') || '') : '', hitRole: hit ? (hit.getAttribute('role') || '') : '', inside: hit !== null && (hit === el || el.contains(hit)) }
    }, sel)
    if (!info) { check(label, false, '找不到目标 ' + sel); return
    }
    await page.mouse.move(info.cx, info.cy)
    await page.mouse.down()
    await page.waitForTimeout(40)
    const d1 = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      const n = c.closest('.dsh-pitwall-node')
      return { drag: n.getAttribute('data-dragging') === '1', left: Math.round(c.getBoundingClientRect().left), legend: document.querySelector('[data-r259-legend]') !== null }
    })
    await page.mouse.move(info.cx - 80, info.cy)
    await page.waitForTimeout(40)
    const d2 = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      const n = c.closest('.dsh-pitwall-node')
      return { drag: n.getAttribute('data-dragging') === '1', left: Math.round(c.getBoundingClientRect().left) }
    })
    await page.mouse.up()
    await page.waitForTimeout(80)
    const d3 = await page.evaluate(() => {
      const c = document.querySelector('.dsh-pitwall-card')
      return { left: Math.round(c.getBoundingClientRect().left), legend: document.querySelector('[data-r259-legend]') !== null }
    })
    check(label, info.inside && d1.drag === false && d2.drag === false && d2.left === d1.left && d3.left === d1.left,
      JSON.stringify({ target: info.hitTag + '.' + info.hitCls + (info.hitData !== '' ? ' data-hit=' + info.hitData : '') + (info.hitRole !== '' ? ' role=' + info.hitRole : ''), inside: info.inside, d1, d2, d3 }))
  }
  await noDragAt('6 pointerdown 落在 runbar（span role=button）上：不启动拖动（无 data-dragging、卡片不动、图例不误开）', '[data-r253-runbar]')
  await noDragAt('7 pointerdown 落在三态计数按钮上：不启动拖动', '.dsh-pitwall-foot [data-r241-jump="run"]')
  await noDragAt('8 pointerdown 落在三态计数的命中扩展层 [data-hit] 上：不启动拖动', '.dsh-pitwall-foot [data-r241-jump="run"] [data-hit]')
  await noDragAt('9 pointerdown 落在 pager（1/N）上：不启动拖动', '.dsh-pitwall-foot [data-run-pager]')
  await noDragAt('10 pointerdown 落在 scope（全/本）上：不启动拖动', '.dsh-pitwall-foot [data-scope-toggle="1"]')
  await noDragAt('10b pointerdown 落在行上：整卡/行仍不是拖动面（行点击/右键/文本选择不被抢）', '.dsh-pitwall-row')
  const blankPt = await page.evaluate(() => {
    const body = document.querySelector('.dsh-pitwall-body')
    const b = body.getBoundingClientRect()
    const x = b.left + b.width / 2
    const y = b.bottom - 2
    const hit = document.elementFromPoint(x, y)
    return { x, y, tag: hit ? hit.tagName : '', cls: hit ? (typeof hit.className === 'string' ? hit.className : '') : '', isBody: hit === body }
  })
  await page.mouse.move(blankPt.x, blankPt.y)
  await page.mouse.down()
  await page.waitForTimeout(40)
  const blankDown = await page.evaluate(() => { const c = document.querySelector('.dsh-pitwall-card'); return { drag: c.closest('.dsh-pitwall-node').getAttribute('data-dragging') === '1', left: Math.round(c.getBoundingClientRect().left) } })
  await page.mouse.move(blankPt.x - 80, blankPt.y)
  await page.mouse.up()
  await page.waitForTimeout(80)
  const blankUp = await page.evaluate(() => { const c = document.querySelector('.dsh-pitwall-card'); return { left: Math.round(c.getBoundingClientRect().left) } })
  check('10c 卡片主体空白（body 底部 padding）按下不启动拖动（整卡主体仍不是拖动面）',
    blankPt.isBody === true && blankDown.drag === false && blankUp.left === blankDown.left,
    JSON.stringify({ pt: blankPt, down: blankDown, up: blankUp }))

  // ── 命中层几何：只上下扩，不横向溢出；底栏空隙可按下起拖 ────────────────────────
  const geo = await page.evaluate(() => {
    const foot = document.querySelector('.dsh-pitwall-foot')
    const fr = foot.getBoundingClientRect()
    const items = []
    for (const b of document.querySelectorAll('.dsh-pitwall-foot [data-r241-jump], .dsh-pitwall-foot [data-run-pager], .dsh-pitwall-foot [data-scope-toggle="1"]')) {
      const r = b.getBoundingClientRect()
      const hit = b.querySelector('i[aria-hidden="true"]')
      const hr = hit ? hit.getBoundingClientRect() : null
      items.push({ k: b.getAttribute('data-r241-jump') || b.getAttribute('data-run-pager') || 'scope',
        boxW: +r.width.toFixed(1), boxLeft: +r.left.toFixed(1), boxRight: +r.right.toFixed(1),
        hitW: hr ? +hr.width.toFixed(1) : null, hitLeft: hr ? +hr.left.toFixed(1) : null, hitRight: hr ? +hr.right.toFixed(1) : null,
        hitH: hr ? +hr.height.toFixed(1) : null, boxH: +r.height.toFixed(1) })
    }
    // 三态计数之间只隔 2px、亚像素命中不稳；取「在跑指标/1/N」与「范围微标」之间的 auto 空隙（marginLeft:auto 撑出来的实打实空白）
    const scopeWrap = document.querySelector('.dsh-pitwall-foot [data-scope-toggle="1"]').closest('.dsh-pitwall-seg')
    const prevEl = scopeWrap ? scopeWrap.previousElementSibling : null
    const gapX = scopeWrap && prevEl ? (prevEl.getBoundingClientRect().right + scopeWrap.getBoundingClientRect().left) / 2 : null
    const gapY = fr.top + fr.height / 2
    const gapHit = gapX !== null ? document.elementFromPoint(gapX, gapY) : null
    return {
      count: items.length, items,
      gap: gapX === null ? null : { x: gapX, y: gapY, inControl: !!(gapHit && gapHit.closest('button,[role="button"],[data-hit]')), cursor: gapHit ? getComputedStyle(gapHit).cursor : null, tag: gapHit ? gapHit.tagName : null, cls: gapHit ? (typeof gapHit.className === 'string' ? gapHit.className : '') : '' },
      footMid: (() => { const h = document.elementFromPoint(fr.left + 1, fr.top + fr.height / 2); return h ? { tag: h.tagName, cls: typeof h.className === 'string' ? h.className : '', cursor: getComputedStyle(h).cursor } : null })(),
    }
  })
  check('11 命中扩展层不再横向溢出：三态计数 / pager / scope 的 <i> 宽 ≤ 按钮宽（+0.5），且仍有上下扩展（高 ≥ 18px）',
    geo.count >= 5 && geo.items.every((p) => p.hitW !== null && p.hitW <= p.boxW + 0.5 && p.hitH !== null && p.hitH >= 18 && p.hitLeft >= p.boxLeft - 0.5 && p.hitRight <= p.boxRight + 0.5),
    JSON.stringify(geo.items))
  check('12 底栏 auto 空隙没被命中层吃掉：在跑指标/1/N 与范围微标之间的空白命中到非控件（foot 本体，cursor=grab）',
    geo.gap !== null && geo.gap.inControl === false && geo.gap.cursor === 'grab' && /dsh-pitwall-foot/.test(geo.gap.cls),
    JSON.stringify(geo.gap))
  check('13 窄版底栏左侧 padding（去掉 resizer 后）也是 foot 本体（cursor=grab），不再被宽度把手抢走',
    geo.footMid !== null && geo.footMid.cursor === 'grab', JSON.stringify(geo.footMid))
  // 从缝隙按下应能起拖（用几何里算出来的缝隙点）
  const gapXY = geo.gap === null ? null : { x: geo.gap.x, y: geo.gap.y }
  if (gapXY !== null) {
    const beforeAnim = await page.evaluate(() => {
      const card = document.querySelector('.dsh-pitwall-card')
      const halo = card.querySelector('.dsh-pitwall-row[data-phase="run"] .dsh-pitwall-sico-halo')
      const all = [...card.querySelectorAll('*')].filter((el) => { const cs = getComputedStyle(el); return cs.animationName !== 'none' && String(cs.animationIterationCount).includes('infinite') && el.getClientRects().length > 0 })
      return { n: all.length, halo: halo ? { name: getComputedStyle(halo).animationName, state: getComputedStyle(halo).animationPlayState } : null }
    })
    await page.mouse.move(gapXY.x, gapXY.y)
    await page.mouse.down()
    await page.waitForTimeout(60)
    const gapMid = await page.evaluate(() => {
      const card = document.querySelector('.dsh-pitwall-card')
      const node = card.closest('.dsh-pitwall-node')
      const halo = card.querySelector('.dsh-pitwall-row[data-phase="run"] .dsh-pitwall-sico-halo')
      const all = [...card.querySelectorAll('*')].filter((el) => { const cs = getComputedStyle(el); return cs.animationName !== 'none' && String(cs.animationIterationCount).includes('infinite') && el.getClientRects().length > 0 })
      return {
        dragging: node.getAttribute('data-dragging') === '1',
        n: all.length, allPaused: all.every((el) => getComputedStyle(el).animationPlayState === 'paused'),
        haloName: halo ? getComputedStyle(halo).animationName : '', haloState: halo ? getComputedStyle(halo).animationPlayState : '',
      }
    })
    check('14 底栏缝隙能按下起拖（data-dragging 出现）', gapMid.dragging === true, JSON.stringify({ gap: gapXY, dragging: gapMid.dragging }))
    check('15 data-dragging 期间本面板无限动画全部 paused（含 halo 五态呼吸 4s 循环）；拖动前它们是 running',
      beforeAnim.n > 0 && beforeAnim.halo !== null && String(beforeAnim.halo.name).includes('ico-ha-breath') && beforeAnim.halo.state === 'running'
        && gapMid.n > 0 && gapMid.allPaused === true && gapMid.haloState === 'paused',
      JSON.stringify({ before: beforeAnim, mid: { n: gapMid.n, allPaused: gapMid.allPaused, haloName: gapMid.haloName, haloState: gapMid.haloState } }))
    await page.mouse.up()
    await page.waitForTimeout(120)
    const resume = await page.evaluate(() => {
      const card = document.querySelector('.dsh-pitwall-card')
      const node = card.closest('.dsh-pitwall-node')
      const halo = card.querySelector('.dsh-pitwall-row[data-phase="run"] .dsh-pitwall-sico-halo')
      return { dragging: node.getAttribute('data-dragging') === '1', haloState: halo ? getComputedStyle(halo).animationPlayState : '' }
    })
    check('15b 松手（未位移）后 data-dragging 摘掉、动画恢复 running', resume.dragging === false && resume.haloState === 'running', JSON.stringify(resume))
  } else {
    check('14 找到底栏缝隙取样点', false, 'gap=null')
    check('15 data-dragging 期间暂停无限动画', false, 'skip: no gap')
    check('15b 松手恢复动画', false, 'skip: no gap')
  }

  // ── 拖动阈值：按把手只晃 2px 不算拖 ─────────────────────────────────────────────
  const handleCenter = await page.evaluate(() => { const h = document.querySelector('[data-drag-handle="compact"]').getBoundingClientRect(); return { x: h.left + h.width / 2, y: h.top + h.height / 2 } })
  const dockBefore = await page.evaluate(() => localStorage.getItem('dsh-pitwall:dock'))
  await page.mouse.move(handleCenter.x, handleCenter.y)
  await page.mouse.down()
  const downState = await page.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { drag: n.getAttribute('data-dragging') === '1', left: Math.round(c.getBoundingClientRect().left), transform: n.style.transform }
  })
  await page.mouse.move(handleCenter.x - 2, handleCenter.y)
  await page.waitForTimeout(40)
  const smallMove = await page.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { snap: n.getAttribute('data-snap'), left: Math.round(c.getBoundingClientRect().left), transform: n.style.transform }
  })
  await page.mouse.up()
  await page.waitForTimeout(350)
  const afterSmall = await page.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { dragging: n.getAttribute('data-dragging') === '1', left: Math.round(c.getBoundingClientRect().left), dock: localStorage.getItem('dsh-pitwall:dock') }
  })
  check('16 拖动阈值不回归：把手只挪 2px（<4px）→ 无 data-snap、卡片不动、dock 不写盘、松手摘 data-dragging',
    downState.drag === true && smallMove.snap === null && smallMove.left === downState.left && afterSmall.left === downState.left && afterSmall.dragging === false && afterSmall.dock === dockBefore,
    JSON.stringify({ down: downState, small: smallMove, after: afterSmall, dockBefore }))

  // ── 真实拖动（把手）+ 贴边吸附 + spy：resnap/place 不扫 document ──────────────────
  await page.evaluate(() => {
    window.__spy = { docSico: 0, elSico: 0, docOther: 0 }
    const dq = Document.prototype.querySelectorAll
    const eq = Element.prototype.querySelectorAll
    Document.prototype.querySelectorAll = function (sel) {
      if (typeof sel === 'string' && sel.includes('sico')) window.__spy.docSico += 1
      return dq.apply(this, arguments)
    }
    Element.prototype.querySelectorAll = function (sel) {
      if (typeof sel === 'string' && sel.includes('sico')) window.__spy.elSico += 1
      return eq.apply(this, arguments)
    }
  })
  const d0 = await page.evaluate(() => { const c = document.querySelector('.dsh-pitwall-card'); return { left: Math.round(c.getBoundingClientRect().left), dock: localStorage.getItem('dsh-pitwall:dock') } })
  await page.mouse.move(handleCenter.x, handleCenter.y)
  await page.mouse.down()
  await page.mouse.move(handleCenter.x - 560, handleCenter.y - 20, { steps: 14 })
  await page.waitForTimeout(120)
  const midDrag = await page.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { dragging: n.getAttribute('data-dragging') === '1', snap: n.getAttribute('data-snap'), left: Math.round(c.getBoundingClientRect().left) }
  })
  await page.mouse.up()
  await page.waitForTimeout(700)
  const afterDrag = await page.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { left: Math.round(c.getBoundingClientRect().left), dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}'), snapAttr: n.getAttribute('data-snap'), dragAttr: n.getAttribute('data-dragging'), menu: !!document.querySelector('.dsh-pitwall-menu'), spy: { docSico: window.__spy.docSico, elSico: window.__spy.elSico } }
  })
  check('17 从顶部拖动条按住拖：拖动中 data-dragging + 贴边提示 data-snap=left，卡片跟着走；松手贴左（dock.side=left）且不误触菜单',
    midDrag.dragging === true && midDrag.snap === 'left' && midDrag.left < d0.left - 100
      && afterDrag.left < d0.left - 100 && afterDrag.dock.side === 'left' && afterDrag.snapAttr === null && afterDrag.dragAttr === null && afterDrag.menu === false,
    JSON.stringify({ before: d0.left, mid: midDrag, after: afterDrag }))
  check('18 拖动全过程 + 松手归位：resnap/place 都没扫 document（document.querySelectorAll("...sico") 0 次），只在面板内扫',
    afterDrag.spy.docSico === 0 && afterDrag.spy.elSico > 0, JSON.stringify(afterDrag.spy))

  // resnap 作用域：节点 / 行 → 面板内；面板外事件（body）→ 不扫
  const scopeProbe = await page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const node = card.closest('.dsh-pitwall-node')
    const row = card.querySelector('.dsh-pitwall-row')
    const reset = () => { window.__spy.docSico = 0; window.__spy.elSico = 0 }
    reset(); node.dispatchEvent(new Event('transitionend', { bubbles: true })); const onNode = { doc: window.__spy.docSico, el: window.__spy.elSico }
    reset(); row.dispatchEvent(new Event('transitionend', { bubbles: true })); const onRow = { doc: window.__spy.docSico, el: window.__spy.elSico }
    reset(); document.body.dispatchEvent(new Event('transitionend', { bubbles: true })); const onBody = { doc: window.__spy.docSico, el: window.__spy.elSico }
    return { onNode, onRow, onBody }
  })
  check('19 resnap 限定在本面板：节点/行上的 transitionend 只在面板内扫 .sico（document 0 次）；面板外 body 的事件不触发任何 .sico 扫描',
    scopeProbe.onNode.doc === 0 && scopeProbe.onNode.el > 0 && scopeProbe.onRow.doc === 0 && scopeProbe.onRow.el > 0 && scopeProbe.onBody.doc === 0 && scopeProbe.onBody.el === 0,
    JSON.stringify(scopeProbe))

  // place()：双击底栏复位（dock 变 → useLayoutEffect 重排），spy 应只在卡片内扫 .sico
  await page.evaluate(() => { window.__spy.docSico = 0; window.__spy.elSico = 0 })
  const footPad = await page.evaluate(() => { const f = document.querySelector('.dsh-pitwall-foot').getBoundingClientRect(); return { x: f.left + 2, y: f.top + f.height / 2 } })
  await page.mouse.dblclick(footPad.x, footPad.y)
  await page.waitForTimeout(900)
  const placeProbe = await page.evaluate(() => ({ doc: window.__spy.docSico, el: window.__spy.elSico, dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}') }))
  check('20 place() 重排（底栏双击复位）只在面板内扫 .sico，document 0 次；dock 复位成功',
    placeProbe.doc === 0 && placeProbe.el > 0 && placeProbe.dock.side === 'right' && placeProbe.dock.center === true,
    JSON.stringify(placeProbe))

  // 顶部把手贴着卡片最上缘：按下后第一帧直接往上甩 40px（指针瞬间离开节点）也必须能拖 —— 按下即 setPointerCapture
  const hc2 = await page.evaluate(() => { const h = document.querySelector('[data-drag-handle="compact"]').getBoundingClientRect(); const c = document.querySelector('.dsh-pitwall-card').getBoundingClientRect(); return { x: h.left + h.width / 2, y: h.top + h.height / 2, top: Math.round(c.top), dock: localStorage.getItem('dsh-pitwall:dock') } })
  await page.mouse.move(hc2.x, hc2.y)
  await page.mouse.down()
  await page.waitForTimeout(30)
  await page.mouse.move(hc2.x, hc2.y - 40)
  await page.waitForTimeout(100)
  const upMid = await page.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { dragging: n.getAttribute('data-dragging') === '1', top: Math.round(c.getBoundingClientRect().top) }
  })
  await page.mouse.move(hc2.x, hc2.y, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const upAfter = await page.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { top: Math.round(c.getBoundingClientRect().top), dock: localStorage.getItem('dsh-pitwall:dock'), dragging: n.getAttribute('data-dragging') }
  })
  check('20b 顶部拖动条按下后第一帧直接往上甩 40px（指针离开卡片）仍起拖（按下即捕获指针）；拖回原点松手 dock 不变、不残留 data-dragging',
    upMid.dragging === true && upMid.top < hc2.top - 20 && Math.abs(upAfter.top - hc2.top) <= 2 && upAfter.dock === hc2.dock && upAfter.dragging === null,
    JSON.stringify({ before: hc2, mid: upMid, after: upAfter }))

  // 拖动完在恢复 dock/center 后，卡片仍无 data-dragging；resizer 仍未渲染
  s = await cardInfo()
  check('21 拖动/复位后窄版仍无 resizer、无 data-dragging、把手仍在', s !== null && s.resizers === 0 && s.nodeDragging === null && s.handle !== null, JSON.stringify({ resizers: s && s.resizers, dragging: s && s.nodeDragging, handle: s && s.handle }))
  const ruleInfo = await page.evaluate(() => {
    const sheet = [...document.styleSheets].find((ss) => ss.ownerNode && ss.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    return { rules }
  })
  check('22 CSS 规则数 998（R301 只新增 1 条 data-dragging 暂停动画规则；<1000）', ruleInfo.rules === 998, JSON.stringify(ruleInfo))

  await ctxMain.close()
  ctxMain = null

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. 满宽：-resizer / -hresizer 仍在；无顶部短把手；表头标题拖动面不回归
  // ═══════════════════════════════════════════════════════════════════════════
  const openedFull = await openBoard({
    browser, port: PORT, settle: 1400, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => { await seed(p, Object.assign({}, BASE_LS, { width: 'full' }), ids, statusSeed) },
  })
  ctxFull = openedFull.ctx
  const fullPage = openedFull.page
  fullPage.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  fullPage.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await fullPage.waitForTimeout(1000)
  const fullInfo = await fullPage.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    if (!card) return null
    const r = card.querySelector('.dsh-pitwall-resizer')
    const h = card.querySelector('.dsh-pitwall-hresizer')
    return {
      mode: card.getAttribute('data-mode'),
      resizer: r ? { w: +r.getBoundingClientRect().width.toFixed(1), role: r.getAttribute('role'), tab: r.getAttribute('tabindex') } : null,
      hresizer: !!h,
      handle: !!card.querySelector('[data-drag-handle]'),
      head: !!card.querySelector('.dsh-pitwall-head'),
    }
  })
  check('23 满宽仍渲染 -resizer（宽 12、role=separator、tabindex=0）与 -hresizer；不渲染窄版顶部把手',
    fullInfo !== null && fullInfo.mode === 'full' && fullInfo.resizer !== null && fullInfo.resizer.w >= 12 && fullInfo.resizer.role === 'separator' && fullInfo.resizer.tab === '0' && fullInfo.hresizer === true && fullInfo.handle === false && fullInfo.head === true,
    JSON.stringify(fullInfo))
  const titlePt = await fullPage.evaluate(() => { const b = document.querySelector('.dsh-pitwall-h .dsh-pitwall-htxt').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), left: Math.round(document.querySelector('.dsh-pitwall-card').getBoundingClientRect().left) } })
  await fullPage.mouse.move(titlePt.x, titlePt.y)
  await fullPage.mouse.down()
  await fullPage.mouse.move(titlePt.x - 80, titlePt.y, { steps: 6 })
  await fullPage.waitForTimeout(80)
  const titleDrag = await fullPage.evaluate(() => {
    const c = document.querySelector('.dsh-pitwall-card')
    const n = c.closest('.dsh-pitwall-node')
    return { dragging: n.getAttribute('data-dragging') === '1', left: Math.round(c.getBoundingClientRect().left) }
  })
  await fullPage.mouse.up()
  await fullPage.waitForTimeout(300)
  check('24 满宽表头标题（.pwp-h）拖动面保留（既有 R209/R231/R213 断言不回归）',
    titleDrag.dragging === true && titleDrag.left < titlePt.left - 20, JSON.stringify({ before: titlePt.left, during: titleDrag }))
  await ctxFull.close()
  ctxFull = null

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. 待机胶囊：整颗可拖；未移动的点击仍展开
  // ═══════════════════════════════════════════════════════════════════════════
  const openedStandby = await openBoard({
    browser, port: PORT, settle: 1400, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => { await seed(p, BASE_LS, ['OLD'], []) },
  })
  ctxStandby = openedStandby.ctx
  const stPage = openedStandby.page
  stPage.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  stPage.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await stPage.waitForTimeout(1000)
  const cap0 = await stPage.evaluate(() => {
    const cap = document.querySelector('.dsh-pitwall-standby')
    if (!cap) return null
    const r = cap.getBoundingClientRect()
    const node = cap.closest('.dsh-pitwall-node')
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: Math.round(node.getBoundingClientRect().left), top: Math.round(node.getBoundingClientRect().top), w: r.width, h: r.height, card: !!document.querySelector('.dsh-pitwall-card') }
  })
  check('25 前置：无任务时渲染待机胶囊（104×32，无卡）', cap0 !== null && cap0.card === false && cap0.w === 104 && cap0.h === 32, JSON.stringify(cap0))
  await stPage.mouse.move(cap0.x, cap0.y)
  await stPage.mouse.down()
  await stPage.waitForTimeout(30)
  // 一步往上甩 60px：指针立刻离开 104×32 的胶囊（无捕获就收不到后续 move，拖不动）
  await stPage.mouse.move(cap0.x, cap0.y - 60)
  await stPage.waitForTimeout(60)
  const capUp = await stPage.evaluate(() => {
    const cap = document.querySelector('.dsh-pitwall-standby')
    const node = cap.closest('.dsh-pitwall-node')
    return { dragging: node.getAttribute('data-dragging') === '1', top: Math.round(node.getBoundingClientRect().top) }
  })
  await stPage.mouse.move(cap0.x - 700, cap0.y - 20, { steps: 40 })
  await stPage.waitForTimeout(100)
  const capMid = await stPage.evaluate(() => {
    const cap = document.querySelector('.dsh-pitwall-standby')
    const node = cap.closest('.dsh-pitwall-node')
    return { dragging: node.getAttribute('data-dragging') === '1', snap: node.getAttribute('data-snap'), left: Math.round(node.getBoundingClientRect().left), expanded: !!document.querySelector('.dsh-pitwall-card') }
  })
  await stPage.mouse.up()
  await stPage.waitForTimeout(500)
  const capAfter = await stPage.evaluate(() => {
    const cap = document.querySelector('.dsh-pitwall-standby')
    const node = cap ? cap.closest('.dsh-pitwall-node') : null
    return { stillThere: cap !== null, expanded: !!document.querySelector('.dsh-pitwall-card'), dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || '{}'), left: node ? Math.round(node.getBoundingClientRect().left) : null, dragging: node ? node.getAttribute('data-dragging') : null }
  })
  check('26 待机胶囊按住拖动：按下后第一帧往上甩 60px 也起拖（按下即捕获指针）、data-dragging 出现、胶囊跟着走、松手 dock.side=left、不误触展开（suppressClick 生效，仍是胶囊）',
    capUp.dragging === true && capUp.top < cap0.top - 20 && capMid.dragging === true && capMid.left < cap0.left - 100 && capMid.expanded === false
      && capAfter.stillThere === true && capAfter.expanded === false && capAfter.dock.side === 'left' && capAfter.dragging === null,
    JSON.stringify({ cap0: { left: cap0.left, top: cap0.top }, up: capUp, mid: capMid, after: capAfter }))
  await stPage.locator('.dsh-pitwall-standby').click()
  await stPage.waitForTimeout(500)
  const capClick = await stPage.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    return { cap: !!document.querySelector('.dsh-pitwall-standby'), card: card !== null, mode: card ? card.getAttribute('data-mode') : null }
  })
  check('27 待机胶囊没移动的单击仍正常展开成窄版卡片（拖动没吃掉展开）', capClick.cap === false && capClick.card === true && capClick.mode === 'compact', JSON.stringify(capClick))
  await ctxStandby.close()
  ctxStandby = null

  check('28 全程 0 pageerror、0 console.error', pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify({ pageErrors: pageErrors.slice(0, 3), consoleErrors: consoleErrors.slice(0, 3) }))
  console.log('\nR301 drag-smooth 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  for (const c of [ctxMain, ctxFull, ctxStandby]) { if (c) { try { await c.close() } catch (_) {} } }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
