// R301 — 图标风格自动轮换（分支 icon-rotate，基于 7f157ca）
// 口径：5 套全参与、每 60 秒换一套（不补跳/不累计）、整板统一换；开关 dsh-pitwall:icon-rotate 默认关；
// 窄版胶囊在「全」左边（compactScopeNode 之前），宽版在表头右键菜单风格五宫格下方；手动选风格把轮换关掉；
// 切换那一拍胶囊描边亮约 1.2 秒（title 给当前/下一套）；淡入淡出 WAAPI 只动 opacity（140+180ms），只对视口内行、
// fx=off（含 reduced-motion）不播、fx=lite 播、拖动那一拍跳过且不补跳；定时器仅在开+非 hidden+非 standby+卡片可见时启用。
// @browser-group
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = Number(process.env.ICON_ROTATE_PORT || 23357)
const NOW = Date.now()
const M = 60000
const STYLES = ['enamel', 'glass', 'clay', 'neon', 'halo']
const LABELS = { enamel: '鎏金珐琅', glass: '琉璃', clay: '果冻软胶', neon: '霓虹灯管', halo: '月晕细线' }
const BASE_LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

function fixture(defs) {
  const byId = {}
  const sessions = {}
  const status = new Map()
  defs.forEach((d, i) => {
    const id = d.id
    byId[id] = { id, title: 'R301 ' + id, cwd: 'D:/r301/' + id, updatedAt: NOW - (i + 1) * M, blank: false, origin: 'user' }
    const s = { total: 800, failed: 0, phase: 'idle', waitMs: 5 * M, cwd: byId[id].cwd, title: byId[id].title, model: null, ctx: null, todos: null, events: null, verify: null }
    if (d.phase === 'run') {
      s.phase = 'run'; s.turnOpen = true; s.waitMs = 10000
      s.step = { turn: 1, step: 1, startedAt: NOW - 3000, firstTokenAt: 0 }
      s.total = 134680179; s.decode = { tokens: 80000, ms: 298483 }; s.ttft = { ms: 84000, steps: 10 }
    }
    sessions[id] = s
    if (d.phase === 'wait') status.set(id, { pendingInteraction: { kind: 'approval', answerable: true, key: 'r301-' + id, displayReason: { zh: '等待确认' } } })
    else if (d.phase === 'fail') status.set(id, { completionFailed: true })
    else if (d.phase === 'run') status.set(id, { running: true })
  })
  return { ids: defs.map((d) => d.id), byId, sessions, status }
}

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const ctxs = []
const pages = []
const pageErrors = []
const consoleErrors = []

async function mount(opts) {
  const fx = opts.fx
  const ls = opts.ls
  const opened = await openBoard({
    browser, port: PORT, settle: opts.settle || 1200, hour: 14,
    context: Object.assign({ viewport: opts.viewport || { width: 1200, height: 760 }, deviceScaleFactor: 1 }, opts.reducedMotion ? { reducedMotion: opts.reducedMotion } : {}),
    beforeMount: async (p) => {
      await p.route('**/plugin**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: fx.sessions, totals: {}, archived: [] }) })
      })
      await p.evaluate((arg) => {
        window.__rot = { starts: 0, clears: 0, ms: [], tick: null, lastId: undefined }
        const origSet = window.setInterval
        const origClear = window.clearInterval
        window.setInterval = function (fn, ms, ...rest) {
          if (ms === 60000) {
            window.__rot.starts += 1
            window.__rot.ms.push(ms)
            const id = origSet.call(this, fn, ms, ...rest)
            window.__rot.tick = fn
            window.__rot.lastId = id
            return id
          }
          return origSet.call(this, fn, ms, ...rest)
        }
        window.clearInterval = function (id) {
          if (window.__rot.lastId !== undefined && id === window.__rot.lastId) { window.__rot.clears += 1; window.__rot.lastId = undefined }
          return origClear.call(this, id)
        }
        window.__wa = { calls: [] }
        const origAnimate = Element.prototype.animate
        Element.prototype.animate = function (kf, o) {
          let rowId = null
          let iloop = null
          try { const row = this.closest ? this.closest('.dsh-pitwall-row') : null; if (row !== null) { rowId = row.getAttribute('data-rowid'); iloop = row.getAttribute('data-iloop') } } catch (_) {}
          try { window.__wa.calls.push({ cls: String(this.className), rowId, iloop, dur: o && o.duration, iterations: o && o.iterations, kf: Array.isArray(kf) ? kf.map((f) => f.opacity) : null }) } catch (_) {}
          return origAnimate.call(this, kf, o)
        }
        window.__hidden = false
        try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden === true }) } catch (_) {}
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = arg.current
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { ls, ids: fx.ids, byId: fx.byId, status: Array.from(fx.status.entries()), current: opts.current || fx.ids[0] })
    },
  })
  ctxs.push(opened.ctx)
  pages.push(opened.page)
  const label = opts.label || 'page'
  opened.page.on('pageerror', (err) => pageErrors.push(label + ': ' + String(err && err.message ? err.message : err)))
  opened.page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(label + ': ' + msg.text().slice(0, 200)) })
  return opened.page
}

function makeSnap(page) {
  return () => page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const foot = document.querySelector('.dsh-pitwall-foot')
    const pill = foot !== null ? foot.querySelector('.dsh-pitwall-rotate') : null
    const seg = foot !== null ? foot.querySelector('.dsh-pitwall-seg') : null
    const sicos = Array.from(document.querySelectorAll('.dsh-pitwall-card .dsh-pitwall-sico'))
    const styles = sicos.map((s) => s.getAttribute('data-icon-style'))
    const pr = pill !== null ? pill.getBoundingClientRect() : null
    const gr = seg !== null ? seg.getBoundingClientRect() : null
    const ps = pill !== null ? getComputedStyle(pill) : null
    return {
      mode: card !== null ? card.getAttribute('data-mode') : null,
      cardVisible: document.querySelectorAll('.dsh-pitwall-card').length > 0,
      pill: pill === null ? null : {
        w: Math.round(pr.width * 10) / 10, h: Math.round(pr.height * 10) / 10, left: Math.round(pr.left * 10) / 10, right: Math.round(pr.right * 10) / 10,
        on: pill.getAttribute('data-icon-rotate'), pressed: pill.getAttribute('aria-pressed'), title: pill.title, aria: pill.getAttribute('aria-label'),
        text: pill.textContent, pulse: pill.getAttribute('data-pulse'), tight: pill.getAttribute('data-tight'),
        border: ps.borderTopColor, color: ps.color, bg: ps.backgroundColor,
      },
      seg: gr === null ? null : { left: Math.round(gr.left * 10) / 10, right: Math.round(gr.right * 10) / 10 },
      sicos: sicos.length, styles: Array.from(new Set(styles)),
      storedRotate: localStorage.getItem('dsh-pitwall:icon-rotate'),
      storedStyle: localStorage.getItem('dsh-pitwall:icon-style'),
      footOverflow: foot !== null ? foot.scrollWidth - foot.clientWidth : null,
      fit: foot !== null ? foot.getAttribute('data-fit') : null,
      intervalStarts: window.__rot.starts, intervalClears: window.__rot.clears, intervalMs: window.__rot.ms.slice(), ticked: typeof window.__rot.tick === 'function',
      wa: window.__wa.calls.slice(),
    }
  })
}

async function clickTick(page) {
  await page.evaluate(() => { if (typeof window.__rot.tick === 'function') window.__rot.tick() })
}

try {
  // ═══════════ A. 窄版：默认关 → 点胶囊开 → 轮换/淡入淡出/脉冲/顺序/视口/拖动/隐藏/待机/收起/手动选风格 ═══════════
  const small = fixture([{ id: 'W1', phase: 'wait' }, { id: 'A1', phase: 'run' }, { id: 'F1', phase: 'fail' }, { id: 'B1', phase: 'idle' }])
  const page = await mount({ fx: small, ls: BASE_LS, current: 'A1', label: 'compact-small' })
  const snap = makeSnap(page)
  await page.waitForTimeout(300)

  let s = await snap()
  const help = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? window.React : undefined)).__test
    const out = { list: T.ICON_STYLE_LIST.map((x) => x.key), defaultRead: T.readIconRotate(), ms: T.ICON_ROTATE_MS, key: T.ICON_ROTATE_KEY }
    localStorage.setItem('dsh-pitwall:icon-rotate', '1'); out.r1 = T.readIconRotate()
    localStorage.setItem('dsh-pitwall:icon-rotate', '0'); out.r0 = T.readIconRotate()
    localStorage.setItem('dsh-pitwall:icon-rotate', 'bogus'); out.rBad = T.readIconRotate()
    localStorage.setItem('dsh-pitwall:icon-rotate', ''); out.rEmpty = T.readIconRotate()
    T.writeIconRotate(true); out.w1 = localStorage.getItem('dsh-pitwall:icon-rotate')
    T.writeIconRotate(false); out.w0 = localStorage.getItem('dsh-pitwall:icon-rotate')
    out.nextHalo = T.nextIconStyle('halo'); out.nextEnum = T.nextIconStyle('enamel'); out.nextBad = T.nextIconStyle('nope')
    localStorage.removeItem('dsh-pitwall:icon-rotate')
    return out
  })
  check('1 5 套风格实际清单 = enamel/glass/clay/neon/halo，顺序即轮换顺序',
    JSON.stringify(help.list) === JSON.stringify(STYLES) && help.list.length === 5, JSON.stringify(help.list))
  check('2 读逻辑默认关且非法值容错：未写/空串/bogus 都读 false，只认字面量 1；写回 1/0 往返正确',
    help.defaultRead === false && help.r1 === true && help.r0 === false && help.rBad === false && help.rEmpty === false
      && help.w1 === '1' && help.w0 === '0' && help.ms === 60000 && help.key === 'dsh-pitwall:icon-rotate',
    JSON.stringify(help))
  check('3 下一套顺序循环：enamel→glass→clay→neon→halo→enamel；未知风格回落第一套',
    help.nextEnum === 'glass' && help.nextHalo === 'enamel' && help.nextBad === 'enamel', JSON.stringify(help))
  check('4 默认关（不写 key 时）：无 60000 定时器、胶囊为关闭态、aria-pressed=false、key 保持未写',
    s.storedRotate === null && s.intervalStarts === 0 && s.ticked === false && s.pill && s.pill.on === '0' && s.pill.pressed === 'false',
    JSON.stringify({ stored: s.storedRotate, starts: s.intervalStarts, pill: s.pill && { on: s.pill.on, pressed: s.pill.pressed } }))
  // 方案B（先生拍板）：放不下时先把轮换胶囊收成 18×18 的「⟳」（第 2 级），仍留在底栏「全」左边（compactScopeNode 之前）。
  // 方案 D（右侧三态纯数字着色，省约 28px）后：264 宽 4 行（跑1等1败1）夹具不再走到第 2 级，胶囊保持完整 42×18「⟳ 自动」（data-tight=null、fit 0/1）。
  // 18×18「⟳」的第 2 级仍由 foot-display-r255（264 普通值 fit=2）与 foot-aggregate（最坏值 fit=3）守。
  check('5 窄版胶囊（方案D 后 264 宽 4 行夹具不再需要收胶囊）：保持完整 42×18「⟳ 自动」（data-tight=null、fit 未到第 2 级），在底栏「全」左边（compactScopeNode 之前）；title 仍完整（关（60 秒）/当前→下一套/点击开启）、aria-pressed/aria 保持，关闭态偏灰/描边淡',
    s.pill && s.pill.text === '⟳自动' && s.pill.tight === null && s.pill.w === 42 && Math.abs(s.pill.h - 18) <= 0.5
      && (s.fit === '0' || s.fit === '1')
      && s.pill.right <= s.seg.left + 0.5
      && /自动轮换 · 关（60 秒）/.test(s.pill.title) && /当前：鎏金珐琅 → 下一套：琉璃/.test(s.pill.title) && /点击开启/.test(s.pill.title)
      && s.pill.aria.includes('当前：鎏金珐琅 → 下一套：琉璃') && s.pill.pressed === 'false'
      && s.pill.border !== 'rgb(20, 118, 255)' && s.pill.color !== 'rgb(20, 118, 255)',
    JSON.stringify({ pill: s.pill, seg: s.seg }))
  const order = await page.evaluate(() => {
    const foot = document.querySelector('.dsh-pitwall-foot')
    const pill = foot.querySelector('.dsh-pitwall-rotate')
    const seg = foot.querySelector('.dsh-pitwall-seg')
    return { pillBeforeSeg: !!(pill.compareDocumentPosition(seg) & 4), idxPill: Array.from(foot.children).indexOf(pill), idxSeg: Array.from(foot.children).indexOf(seg) }
  })
  check('6 底栏 DOM 顺序：胶囊紧挨在 seg（全）之前、同属底栏直系子节点', order.pillBeforeSeg === true && order.idxPill >= 0 && order.idxSeg === order.idxPill + 1, JSON.stringify(order))

  // 点胶囊开
  await page.locator('.dsh-pitwall-rotate').click()
  await page.waitForTimeout(200)
  s = await snap()
  check('7 点胶囊 → 写 dsh-pitwall:icon-rotate=1、aria-pressed=true、启动一个 60000ms 定时器',
    s.storedRotate === '1' && s.pill.on === '1' && s.pill.pressed === 'true' && s.intervalStarts === 1 && s.intervalMs.every((x) => x === 60000),
    JSON.stringify({ stored: s.storedRotate, starts: s.intervalStarts, ms: s.intervalMs }))

  // 初始整板 enamel
  check('8 初始整板统一为默认鎏金珐琅（所有 .sico data-icon-style 一致）',
    s.sicos >= 2 && s.styles.length === 1 && s.styles[0] === 'enamel', JSON.stringify({ sicos: s.sicos, styles: s.styles }))

  // 第 1 拍：enamel → glass，淡出 140 + 淡入 180
  await page.evaluate(() => { window.__wa.calls.length = 0 })
  await clickTick(page)
  const live = await page.evaluate(() => {
    const dots = Array.from(document.querySelectorAll('.dsh-pitwall-card .dsh-pitwall-dot'))
    const anims = dots.flatMap((d) => d.getAnimations().map((a) => ({ dur: a.effect.getTiming().duration, kf: a.effect.getKeyframes().map((k) => String(k.opacity)), target: d.className })))
    return { count: anims.length, anims: anims.slice(0, 3) }
  })
  await page.waitForTimeout(70)
  const midOpacity = await page.evaluate(() => {
    const dots = Array.from(document.querySelectorAll('.dsh-pitwall-card .dsh-pitwall-dot'))
    const vals = dots.map((d) => Number(getComputedStyle(d).opacity))
    return { n: vals.length, min: Math.min.apply(null, vals), max: Math.max.apply(null, vals), between: vals.filter((v) => v > 0.05 && v < 0.95).length }
  })
  await page.waitForTimeout(520)
  s = await snap()
  const outCalls = s.wa.filter((c) => c.dur === 140)
  const inCalls = s.wa.filter((c) => c.dur === 180)
  check('9 fx=lite 切换：先 140ms opacity 1→0（只在 .dot 上、每行 1 条、WAAPI 非无限），中间态确实半透明',
    outCalls.length >= 1 && outCalls.every((c) => c.cls.indexOf('dsh-pitwall-dot') >= 0 && JSON.stringify(c.kf) === JSON.stringify([1, 0]) && (c.iterations === undefined || c.iterations === 1))
      && live.count >= 1 && live.anims.every((a) => a.dur === 140 && a.kf.join(',') === '1,0')
      && midOpacity.between >= 1 && midOpacity.min > 0.01 && midOpacity.max < 0.99,
    JSON.stringify({ out: outCalls.length, live: live.count, mid: midOpacity }))
  check('10 换风格后 180ms opacity 0→1；整板统一变成 glass、写入 icon-style=glass',
    inCalls.length >= 1 && inCalls.every((c) => c.cls.indexOf('dsh-pitwall-dot') >= 0 && JSON.stringify(c.kf) === JSON.stringify([0, 1]) && (c.iterations === undefined || c.iterations === 1))
      && s.styles.length === 1 && s.styles[0] === 'glass' && s.storedStyle === 'glass',
    JSON.stringify({ in: inCalls.length, styles: s.styles, stored: s.storedStyle }))
  check('11 切换那一拍胶囊描边亮起（data-pulse=1 + 品牌色描边；方案D 后保持完整 42×18，不再收成 18×18），title 的「当前／下一套」跟着变（开（60 秒）+ 点击关闭）',
    s.pill.pulse === '1' && s.pill.border === 'rgb(20, 118, 255)' && /自动轮换 · 开（60 秒）/.test(s.pill.title)
      && /当前：琉璃 → 下一套：果冻软胶/.test(s.pill.title) && /点击关闭/.test(s.pill.title)
      && s.pill.tight === null && s.pill.w === 42 && Math.abs(s.pill.h - 18) <= 0.5,
    JSON.stringify({ pulse: s.pill.pulse, border: s.pill.border, title: s.pill.title, w: s.pill.w }))
  await page.waitForTimeout(1100)
  s = await snap()
  check('12 描边只亮约 1.2 秒：1.2s 后 data-pulse 消失（不做常驻倒计时/不 toast）',
    s.pill.pulse === null && (await page.evaluate(() => document.querySelectorAll('.dsh-pitwall-toast').length === 0)), JSON.stringify({ pulse: s.pill.pulse }))

  // 顺序 4 拍，末套回第一套
  let seqOk = true
  const seqSeen = []
  for (const expected of ['clay', 'neon', 'halo', 'enamel']) {
    await clickTick(page)
    await page.waitForTimeout(520)
    s = await snap()
    seqSeen.push(s.styles.length === 1 ? s.styles[0] : s.styles.join('+'))
    if (!(s.styles.length === 1 && s.styles[0] === expected && s.storedStyle === expected)) seqOk = false
  }
  check('13 只按顺序换下一套、末套回第一套（glass→clay→neon→halo→enamel），每一拍整板同一套',
    seqOk && JSON.stringify(seqSeen) === JSON.stringify(['clay', 'neon', 'halo', 'enamel']), JSON.stringify(seqSeen))

  // 拖动那一拍：跳过且不补跳
  await page.locator('.dsh-pitwall-foot').dispatchEvent('pointerdown', { pointerId: 7, button: 0, clientX: 500, clientY: 500, bubbles: true })
  await page.waitForTimeout(80)
  const dragging = await page.evaluate(() => { const n = document.querySelector('.dsh-pitwall-node[data-dragging="1"]'); return n ? '1' : null })
  await clickTick(page)
  await page.waitForTimeout(520)
  s = await snap()
  const afterDragSkip = { style: s.storedStyle, styles: s.styles }
  await page.locator('.dsh-pitwall-foot').dispatchEvent('pointerup', { pointerId: 7, button: 0, clientX: 500, clientY: 500, bubbles: true })
  await page.waitForTimeout(120)
  await clickTick(page)
  await page.waitForTimeout(520)
  s = await snap()
  check('14 拖动中那一拍跳过（不换风格、不播淡化）且不补跳：松手后下一次 tick 只前进一套',
    dragging === '1' && afterDragSkip.style === 'enamel' && s.storedStyle === 'glass' && s.styles.length === 1 && s.styles[0] === 'glass',
    JSON.stringify({ dragging, skipped: afterDragSkip, after: s.storedStyle }))

  // hidden：停表 + 不补跳
  const startsBeforeHidden = (await snap()).intervalStarts
  await page.evaluate(() => { window.__hidden = true; document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForTimeout(120)
  const hiddenState = await snap()
  await page.evaluate(() => { if (typeof window.__rot.tick === 'function') window.__rot.tick() })
  await page.waitForTimeout(520)
  s = await snap()
  const styleWhileHidden = s.storedStyle
  await page.evaluate(() => { window.__hidden = false; document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForTimeout(400)
  const visibleState = await snap()
  check('15 页面 hidden：定时器被清掉、旧 tick 不换风格（不补跳）；恢复可见后重新起一个完整周期、立刻不变风格',
    hiddenState.intervalClears >= 1 && hiddenState.intervalStarts === startsBeforeHidden && styleWhileHidden === 'glass'
      && visibleState.intervalStarts > hiddenState.intervalStarts && visibleState.storedStyle === 'glass',
    JSON.stringify({ hidden: { starts: hiddenState.intervalStarts, clears: hiddenState.intervalClears, style: styleWhileHidden }, visible: { starts: visibleState.intervalStarts, style: visibleState.storedStyle } }))

  // standby：没 A/B 层任务 → 待机胶囊 → 停表、不补跳
  const startsBeforeStandby = (await snap()).intervalStarts
  await page.evaluate(() => { window.__set([], {}, new Map()) })
  await page.waitForTimeout(500)
  const standbyInfo = await page.evaluate(() => ({ standby: document.querySelectorAll('.dsh-pitwall-standby').length, pill: document.querySelectorAll('.dsh-pitwall-rotate').length }))
  const standbyState = await snap()
  await page.evaluate(() => { if (typeof window.__rot.tick === 'function') window.__rot.tick() })
  await page.waitForTimeout(520)
  s = await snap()
  const styleStandby = s.storedStyle
  await page.evaluate((arg) => { window.__set(arg.ids, arg.byId, new Map(arg.status)) }, { ids: small.ids, byId: small.byId, status: Array.from(small.status.entries()) })
  await page.waitForTimeout(400)
  const restored = await snap()
  check('16 standby 待机态：胶囊随卡片消失、定时器清掉、旧 tick 不换风格；恢复列表后重新计时、不立刻补跳',
    standbyInfo.standby >= 1 && standbyInfo.pill === 0 && standbyState.intervalClears >= 1 && standbyState.intervalStarts === startsBeforeStandby
      && styleStandby === 'glass' && restored.intervalStarts > standbyState.intervalStarts && restored.storedStyle === 'glass' && restored.pill !== null,
    JSON.stringify({ standby: standbyInfo, st: { starts: standbyState.intervalStarts, clears: standbyState.intervalClears }, restored: { starts: restored.intervalStarts, style: restored.storedStyle } }))

  // 卡片不可见（收起成 rail）：停表、不补跳
  const startsBeforeCollapse = (await snap()).intervalStarts
  await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-railstat-main'); if (b) b.click() })
  await page.waitForTimeout(400)
  const collapsedInfo = await page.evaluate(() => ({ mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null, card: document.querySelectorAll('.dsh-pitwall-card').length, pill: document.querySelectorAll('.dsh-pitwall-rotate').length }))
  const collapsedState = await snap()
  await page.evaluate(() => { if (typeof window.__rot.tick === 'function') window.__rot.tick() })
  await page.waitForTimeout(520)
  s = await snap()
  const styleCollapsed = s.storedStyle
  await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-railstat-main'); if (b) b.click() })
  await page.waitForTimeout(400)
  const reopened = await snap()
  check('17 卡片不可见（收起成 rail）：定时器清掉、旧 tick 不换风格；重新展开后重新计时、不立刻补跳',
    collapsedInfo.mode === 'rail' && collapsedInfo.pill === 0 && collapsedState.intervalClears >= 1 && collapsedState.intervalStarts === startsBeforeCollapse
      && styleCollapsed === 'glass' && reopened.intervalStarts > collapsedState.intervalStarts && reopened.storedStyle === 'glass' && reopened.cardVisible === true,
    JSON.stringify({ collapsed: collapsedInfo, st: { starts: collapsedState.intervalStarts, clears: collapsedState.intervalClears }, reopened: { starts: reopened.intervalStarts, card: reopened.cardVisible } }))

  // 窄版手动选风格（菜单里的「图标风格 · 循环」）→ 把自动轮换写 '0'、胶囊变灰
  const clearsBeforeManual = (await snap()).intervalClears
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 5000 })
  await page.waitForTimeout(300)
  await expandMenuMore(page)
  await page.waitForTimeout(200)
  await page.locator('.dsh-pitwall-menu [data-icon-style-opt="cycle"]').click({ timeout: 5000 })
  await page.waitForTimeout(520)
  s = await snap()
  check('18 窄版手动选风格：风格前进一套，同时自动轮换被关掉（写 icon-rotate=0、胶囊关闭态）、定时器清掉',
    s.storedStyle === 'clay' && s.storedRotate === '0' && s.pill.on === '0' && s.pill.pressed === 'false'
      && s.intervalClears > clearsBeforeManual && s.styles.length === 1 && s.styles[0] === 'clay',
    JSON.stringify({ style: s.storedStyle, rotate: s.storedRotate, pill: s.pill && { on: s.pill.on, pressed: s.pill.pressed }, clears: s.intervalClears }))
  // 想恢复再点一下胶囊
  await page.locator('.dsh-pitwall-rotate').click()
  await page.waitForTimeout(200)
  s = await snap()
  check('19 关掉后再点胶囊可恢复：写回 1、aria-pressed=true、重新启动 60000 定时器',
    s.storedRotate === '1' && s.pill.on === '1' && s.pill.pressed === 'true' && s.ticked === true, JSON.stringify({ stored: s.storedRotate, starts: s.intervalStarts }))

  // ═══════════ B. fx=off：换风格但不播淡入淡出 ═══════════
  const pageOff = await mount({ fx: small, ls: Object.assign({}, BASE_LS, { fx: 'off', 'icon-rotate': '1' }), current: 'A1', label: 'fx-off' })
  const snapOff = makeSnap(pageOff)
  await pageOff.waitForTimeout(300)
  await pageOff.evaluate(() => { window.__wa.calls.length = 0 })
  await clickTick(pageOff)
  await pageOff.waitForTimeout(500)
  const offS = await snapOff()
  check('20 fx=off：仍按顺序换到下一套（enamel→glass），但 0 条 WAAPI 动画（不播淡入淡出）',
    offS.storedStyle === 'glass' && offS.styles.length === 1 && offS.styles[0] === 'glass' && offS.wa.length === 0,
    JSON.stringify({ style: offS.storedStyle, wa: offS.wa.length }))

  // ═══════════ C. reduced-motion（即使存的是 lite 也不播）═══
  const pageRM = await mount({ fx: small, ls: Object.assign({}, BASE_LS, { fx: 'lite', 'icon-rotate': '1' }), current: 'A1', reducedMotion: 'reduce', label: 'reduced-motion' })
  const snapRM = makeSnap(pageRM)
  await pageRM.waitForTimeout(300)
  const rmMatch = await pageRM.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  await pageRM.evaluate(() => { window.__wa.calls.length = 0 })
  await clickTick(pageRM)
  await pageRM.waitForTimeout(500)
  const rmS = await snapRM()
  check('21 prefers-reduced-motion：JS 判定为 off，照常换到 glass 但 0 条 WAAPI 动画',
    rmMatch === true && rmS.storedStyle === 'glass' && rmS.styles.length === 1 && rmS.styles[0] === 'glass' && rmS.wa.length === 0,
    JSON.stringify({ rm: rmMatch, style: rmS.storedStyle, wa: rmS.wa.length }))

  // ═══════════ D. 宽版：表头菜单五宫格下方有开关；表头本体没有；手动选风格关轮换 ═══════════
  const pageWide = await mount({ fx: small, ls: Object.assign({}, BASE_LS, { width: 'full', 'icon-rotate': '1' }), current: 'A1', label: 'wide' })
  await pageWide.waitForTimeout(400)
  const wideNoPill = await pageWide.evaluate(() => ({ pill: document.querySelectorAll('.dsh-pitwall-rotate').length, headHasSwitch: document.querySelectorAll('.dsh-pitwall-head [data-icon-rotate-opt]').length, mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute && document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') }))
  await contextMenu(pageWide.locator('.dsh-pitwall-head').first(), { timeout: 5000 })
  await pageWide.waitForTimeout(350)
  const wideMenu = await pageWide.evaluate(() => {
    const menu = document.querySelector('.dsh-pitwall-menu')
    if (menu === null) return { open: false }
    const toggle = menu.querySelector('[data-icon-rotate-opt]')
    const grids = Array.from(menu.querySelectorAll('.dsh-pitwall-skingrid'))
    const iconGrid = grids.length > 0 ? grids[grids.length - 1] : null
    const gridBtn = iconGrid !== null ? iconGrid.querySelector('[data-icon-style-opt="enamel"]') : null
    return {
      open: true, toggle: toggle !== null, text: toggle !== null ? toggle.textContent : null, role: toggle !== null ? toggle.getAttribute('role') : null,
      more: menu.querySelector('[data-menu-more]') !== null,
      afterGrid: toggle !== null && iconGrid !== null && !!(iconGrid.compareDocumentPosition(toggle) & 4),
      gridBeforeToggle: gridBtn !== null && toggle !== null && !!(gridBtn.compareDocumentPosition(toggle) & 4),
      inGrid: toggle !== null && iconGrid !== null ? iconGrid.contains(toggle) : true,
      toggleTitle: toggle !== null ? toggle.title : null,
    }
  })
  check('22 宽版：表头本体不放开关（只有胶囊在窄版）；宽版没有底栏胶囊',
    wideNoPill.mode === 'full' && wideNoPill.pill === 0 && wideNoPill.headHasSwitch === 0, JSON.stringify(wideNoPill))
  check('23 宽版表头右键菜单：风格五宫格下方有「自动轮换」开关（不在更多…里、不在五宫格内部），title 带当前/下一套',
    wideMenu.open === true && wideMenu.toggle === true && wideMenu.more === false && wideMenu.afterGrid === true && wideMenu.gridBeforeToggle === true && wideMenu.inGrid === false
      && /自动轮换/.test(wideMenu.text || '') && /开/.test(wideMenu.text || '') && /当前：鎏金珐琅 → 下一套：琉璃/.test(wideMenu.toggleTitle || ''),
    JSON.stringify(wideMenu))
  // 点菜单开关：关 → 再开
  await pageWide.locator('.dsh-pitwall-menu [data-icon-rotate-opt]').click({ timeout: 5000 })
  await pageWide.waitForTimeout(200)
  const wideOff = await pageWide.evaluate(() => ({ stored: localStorage.getItem('dsh-pitwall:icon-rotate'), menuOpen: document.querySelector('.dsh-pitwall-menu') !== null, text: (document.querySelector('.dsh-pitwall-menu [data-icon-rotate-opt]') || {}).textContent || '' }))
  await pageWide.locator('.dsh-pitwall-menu [data-icon-rotate-opt]').click({ timeout: 5000 })
  await pageWide.waitForTimeout(200)
  const wideOn = await pageWide.evaluate(() => ({ stored: localStorage.getItem('dsh-pitwall:icon-rotate'), text: (document.querySelector('.dsh-pitwall-menu [data-icon-rotate-opt]') || {}).textContent || '' }))
  check('24 宽版菜单开关可切换并记住：点击 1→0（菜单不关、文字变关），再点 0→1',
    wideOff.stored === '0' && wideOff.menuOpen === true && wideOff.text.includes('关')
      && wideOn.stored === '1' && wideOn.text.includes('开') && wideOn.text.includes('每 60 秒'),
    JSON.stringify({ off: wideOff, on: wideOn }))
  // 手动选风格（五宫格 glass）→ 关轮换
  await pageWide.locator('.dsh-pitwall-menu [data-icon-style-opt="glass"]').click({ timeout: 5000 })
  await pageWide.waitForTimeout(520)
  const widePick = await pageWide.evaluate(() => {
    const sicos = Array.from(document.querySelectorAll('.dsh-pitwall-card .dsh-pitwall-sico')).map((x) => x.getAttribute('data-icon-style'))
    return { rotate: localStorage.getItem('dsh-pitwall:icon-rotate'), style: localStorage.getItem('dsh-pitwall:icon-style'), set: Array.from(new Set(sicos)), menu: document.querySelector('.dsh-pitwall-menu') !== null }
  })
  check('25 宽版手动选风格（五宫格点琉璃）：整板换 glass，同时自动轮换被关掉（icon-rotate=0）',
    widePick.rotate === '0' && widePick.style === 'glass' && widePick.set.length === 1 && widePick.set[0] === 'glass' && widePick.menu === false, JSON.stringify(widePick))
  // 关掉后菜单里显示关、再打开可开
  await contextMenu(pageWide.locator('.dsh-pitwall-head').first(), { timeout: 5000 })
  await pageWide.waitForTimeout(300)
  const wideMenuOff = await pageWide.evaluate(() => ({ text: (document.querySelector('.dsh-pitwall-menu [data-icon-rotate-opt]') || {}).textContent || '', title: (document.querySelector('.dsh-pitwall-menu [data-icon-rotate-opt]') || {}).title || '' }))
  check('26 手动关掉后宽版菜单开关显示「关」且 title 仍是 当前：琉璃 → 下一套：果冻软胶',
    /关/.test(wideMenuOff.text) && /当前：琉璃 → 下一套：果冻软胶/.test(wideMenuOff.title), JSON.stringify(wideMenuOff))
  await pageWide.keyboard.press('Escape')

  // ═══════════ E. 视口内行才播淡入淡出（满宽 14 行、视口偏矮制造滚动）═══════════
  const many = fixture(Array.from({ length: 14 }, (_, i) => ({ id: 'W' + (i + 1), phase: 'wait' })))
  const pageMany = await mount({ fx: many, ls: Object.assign({}, BASE_LS, { width: 'full', 'icon-rotate': '1' }), current: 'W1', viewport: { width: 1200, height: 480 }, label: 'many-rows' })
  await pageMany.waitForTimeout(700)
  const before = await pageMany.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.dsh-pitwall-card .dsh-pitwall-row'))
    const dots = rows.filter((r) => r.querySelector('.dsh-pitwall-dot .dsh-pitwall-sico') !== null)
    return {
      rows: rows.length, withDot: dots.length,
      iloop: rows.filter((r) => r.getAttribute('data-iloop') === '1').length,
      visibleDotRows: dots.filter((r) => r.getAttribute('data-iloop') === '1').map((r) => r.getAttribute('data-rowid')),
      hiddenDotRows: dots.filter((r) => r.getAttribute('data-iloop') !== '1').map((r) => r.getAttribute('data-rowid')),
      bodyH: (document.querySelector('.dsh-pitwall-body') || {}).clientHeight,
    }
  })
  await pageMany.evaluate(() => { window.__wa.calls.length = 0 })
  await clickTick(pageMany)
  const animCalls = await pageMany.evaluate(() => window.__wa.calls.slice())
  await pageMany.waitForTimeout(520)
  const manyAfter = await pageMany.evaluate(() => {
    const sicos = Array.from(document.querySelectorAll('.dsh-pitwall-card .dsh-pitwall-sico')).map((x) => x.getAttribute('data-icon-style'))
    return { set: Array.from(new Set(sicos)), stored: localStorage.getItem('dsh-pitwall:icon-style') }
  })
  const animatedRows = Array.from(new Set(animCalls.map((c) => c.rowId)))
  const animatedBad = animCalls.filter((c) => c.iloop !== '1')
  check('27 视口门控：只为 data-iloop=1 的视口内行播淡入淡出（离屏行不播、0 条越界动画），且只动 .dot 的 opacity',
    before.hiddenDotRows.length > 0 && before.visibleDotRows.length > 0 && animCalls.length >= 2 && animatedBad.length === 0
      && animatedRows.length === before.visibleDotRows.length && before.hiddenDotRows.every((id) => animatedRows.indexOf(id) < 0)
      && animCalls.every((c) => c.cls.indexOf('dsh-pitwall-dot') >= 0 && (c.dur === 140 || c.dur === 180)),
    JSON.stringify({ before: { rows: before.rows, iloop: before.iloop, vis: before.visibleDotRows.length, hid: before.hiddenDotRows.length, bodyH: before.bodyH }, calls: animCalls.length, rows: animatedRows.length, bad: animatedBad.length }))
  check('28 满宽 14 行同样整板统一换（W* 全部变 glass）', manyAfter.set.length === 1 && manyAfter.set[0] === 'glass' && manyAfter.stored === 'glass', JSON.stringify(manyAfter))

  check('29 全程 0 pageerror、0 console.error、CSS 规则数 998（R301 拖动期暂停动画 +1）',
    pageErrors.length === 0 && consoleErrors.length === 0
      && (await pages[0].evaluate(() => { const sh = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall'); return sh ? sh.cssRules.length : -1 })) === 998,
    JSON.stringify({ pageErrors: pageErrors.slice(0, 3), consoleErrors: consoleErrors.slice(0, 3) }))

  console.log('\nR301 图标风格自动轮换合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  for (const c of ctxs) { try { await c.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
