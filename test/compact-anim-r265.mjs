// R265 — 窄版 CompactRow 补回状态动效层（独占端口 9517；R266 起结算文字短时显示后淡出）
// 先生：「窄版也需要达成动画，以及其他状态的动画」
// 口径：与满宽 Row 共用同一套触发条件与 DOM——达成（clear/ultra/burst/结算）、
// 未读循环（bio-burst-loop）、在跑光束（bio-rowbeam）；wait/fail 的既有 CSS 状态动效保留。
// fx=off 仍全部不渲染/不播放；lite 档按既有规则保留一次性达成，隐藏循环与光束；行高/布局不变。
import fs from 'node:fs'
import path from 'node:path'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R265_PORT || 9517)
const SHOT_DIR = process.env.R265_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r265-shots')
fs.mkdirSync(SHOT_DIR, { recursive: true })
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const NOW = Date.now()
const M = 60000
const ids = ['W1', 'F1', 'R1', 'D_FRESH', 'D_OLD']
const byId = {}
for (const id of ids) {
  const age = id === 'D_FRESH' ? 5 * 1000
    : id === 'D_OLD' ? 5 * M
      : id === 'R1' ? 2 * M
        : id === 'F1' ? 3 * M : 4 * M
  byId[id] = { id, title: 'R265 ' + id, cwd: 'D:/r265/' + id, updatedAt: NOW - age, blank: false, origin: 'user' }
}
const statusSeed = [
  ['W1', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r265-approval', displayReason: { zh: '等待确认' } } }],
  ['F1', { completionFailed: true }],
  ['R1', { running: true }],
  ['D_FRESH', { completionUnread: true }],
  ['D_OLD', { completionUnread: true }],
]
const stateSessions = {
  W1: { total: 45678, failed: 0, phase: 'wait', waitMs: 4 * M, cwd: byId.W1.cwd, title: byId.W1.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: null },
  F1: { total: 1200, failed: 1, phase: 'fail', waitMs: 3 * M, cwd: byId.F1.cwd, title: byId.F1.title, model: { provider: 'openai', model: 'gpt' }, ctx: null, todos: null, events: [{ kind: 'error', t: NOW - 2 * M, text: '工具超时未返回' }], verify: { lastEnd: 'error', lastToolError: 'TOOL_TIMEOUT', toolErrors: 1 } },
  R1: { total: 23456, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.R1.cwd, title: byId.R1.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: { current: '整理测试清单', done: 1, total: 4 }, events: null, verify: null, tools: { count: 2, since: NOW - 4000 } },
  D_FRESH: { total: 20000, failed: 0, phase: 'done', waitMs: 5000, cwd: byId.D_FRESH.cwd, title: byId.D_FRESH.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: { lastEnd: 'completed', toolErrors: 0 }, last: { turn: 1, step: 1, buckets: { uncachedInputTokens: 3000, outputTokens: 1000, cacheReadTokens: 500, cacheWriteTokens: 0 } } },
  D_OLD: { total: 9000, failed: 0, phase: 'done', waitMs: 5 * M, cwd: byId.D_OLD.cwd, title: byId.D_OLD.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: { lastEnd: 'completed', toolErrors: 0 }, last: { turn: 1, step: 1, buckets: { outputTokens: 500 } } },
}
const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', filter: 'all', showall: '1', demo: 'off',
}

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
let current = null

async function mount(fx) {
  const pageErrors = []
  const consoleErrors = []
  const opened = await openBoard({
    browser, port: PORT, settle: 550, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      p.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
      p.on('console', (msg) => {
        const txt = msg.text()
        if (msg.type() === 'error' && !/Failed to load resource|favicon/i.test(txt)) consoleErrors.push(txt)
      })
      await p.route('**/plugin**', async (route) => {
        const url = route.request().url()
        if (/archive/i.test(url)) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: stateSessions, totals: {}, archived: [] }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:fx', arg.fx)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 'R1'
        const st = new Map()
        for (const [id, raw] of arg.status) {
          const s = Object.assign({}, raw)
          if (s.pendingInteraction) s.pendingInteraction = Object.assign({}, s.pendingInteraction, { answer: () => Promise.resolve() })
          st.set(id, s)
        }
        window.__set(arg.ids, arg.byId, st)
      }, { ls: BASE_LS, fx, ids, byId, status: statusSeed })
    },
  })
  const info = { ctx: opened.ctx, page: opened.page, pageErrors, consoleErrors }
  current = info
  return info
}

const snap = () => current.page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card')
  const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
  let rules = -1
  try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
  const layer = (el) => {
    if (el === null || el === undefined) return null
    const cs = getComputedStyle(el)
    const anims = el.getAnimations({ subtree: true })
    return {
      display: cs.display,
      anim: cs.animationName,
      count: anims.length,
      running: anims.filter((a) => a.playState === 'running').length,
      names: anims.map((a) => String(a.animationName || '')).filter((n) => n !== ''),
    }
  }
  const rows = [...document.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')].map((row) => {
    const q = (sel) => row.querySelector(sel)
    const sbar = q('.dsh-pitwall-sbar')
    const dot = q('.dsh-pitwall-dot')
    // R276：状态图标是内联 SVG —— 在跑主环=.sico-run-spin、拖尾=.sico-run-trail（不再有旧伪元素层）
    const spin = dot ? dot.querySelector('.dsh-pitwall-sico-run-spin') : null
    const trail = dot ? dot.querySelector('.dsh-pitwall-sico-run-trail') : null
    const ultra = q('.bio-ultra')
    const burst = q('.bio-burst:not(.bio-burst-loop)')
    const loop = q('.bio-burst-loop')
    return {
      id: row.getAttribute('data-rowid'),
      phase: row.getAttribute('data-phase'),
      fresh: row.getAttribute('data-fresh'),
      settleAttr: row.getAttribute('data-settle'),
      h: +row.getBoundingClientRect().height.toFixed(1),
      overflow: row.scrollWidth - row.clientWidth,
      unread: !!q('.bio-unread'),
      clear: layer(q('.bio-clear')),
      ultra: layer(ultra),
      burst: layer(burst),
      loop: layer(loop),
      beam: layer(q('.bio-rowbeam')),
      settleText: ultra && ultra.querySelector('.bio-settle') ? ultra.querySelector('.bio-settle').textContent.replace(/\s+/g, ' ').trim() : '',
      settleLite: layer(q('.bio-settle-lite')),
      settleLiteText: q('.bio-settle-lite') ? q('.bio-settle-lite').textContent.replace(/\s+/g, ' ').trim() : '',
      settleAnim: q('.bio-settle-lite') ? getComputedStyle(q('.bio-settle-lite')).animationName : '',
      settleOpacity: q('.bio-settle-lite') ? getComputedStyle(q('.bio-settle-lite')).opacity : '',
      sbarAfter: sbar ? getComputedStyle(sbar, '::after').animationName : null,
      rowAfter: getComputedStyle(row, '::after').animationName,
      dotPing: dot ? dot.getAttribute('data-ping') : null,
      dotRun: dot ? dot.getAttribute('data-run') : null,
      dotSpin: spin ? getComputedStyle(spin).animationName : null,
      dotTrail: trail ? getComputedStyle(trail).animationName : null,
    }
  })
  const all = document.getAnimations()
  return {
    mode: card ? card.getAttribute('data-mode') : null,
    fx: document.querySelector('.dsh-pitwall-node') ? document.querySelector('.dsh-pitwall-node').getAttribute('data-fx') : null,
    rules,
    cardOverflow: card ? card.scrollWidth - card.clientWidth : null,
    rows,
    running: all.filter((a) => a.playState === 'running').length,
    animNames: [...new Set(all.map((a) => String(a.animationName || '')))].filter((n) => n !== ''),
  }
})

const errorsOk = (info) => info.pageErrors.length === 0 && info.consoleErrors.length === 0
// 结算数据（state.last.buckets）来自 /state，弱机并发时可能比首屏行渲染晚到；
// 动画断言在首屏做，结算断言等数据落位再做，避免把「数据还没到」误判成功能缺失。
const waitForSettle = async (kind) => {
  await current.page.waitForFunction((k) => {
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="D_FRESH"]')
    if (row === null) return false
    return row.getAttribute('data-settle') === '1' && row.querySelector('.bio-settle-lite') !== null
  }, kind, { timeout: 6000 }).catch(() => {})
}

try {
  // ── 1. full：四类状态动画全部在窄版里出现并运行 ───────────────────────────────
  let info = await mount('full')
  let s = await snap()
  const fresh = s.rows.find((r) => r.id === 'D_FRESH')
  const old = s.rows.find((r) => r.id === 'D_OLD')
  const run = s.rows.find((r) => r.id === 'R1')
  const wait = s.rows.find((r) => r.id === 'W1')
  const fail = s.rows.find((r) => r.id === 'F1')
  check('1 full 档：窄版达成行 data-fresh=1，渲染 clear/ultra/burst（结算数据另等 /state 到达）；R271 起同时挂连续循环鲸鱼',
    s.mode === 'compact' && s.fx === 'full' && fresh && fresh.fresh === '1'
      && fresh.clear && fresh.clear.display !== 'none' && fresh.ultra && fresh.ultra.display !== 'none'
      && fresh.burst && fresh.burst.display !== 'none' && fresh.loop && fresh.loop.display !== 'none',
    JSON.stringify({ mode: s.mode, fx: s.fx, fresh, old, run, wait, fail }))
  check('2 full 档：达成特效真的在跑（clear/ultra/burst 各有 running，页面 running > 0）',
    fresh && fresh.clear.running > 0 && fresh.ultra.running > 0 && fresh.burst.running > 0 && s.running > 0,
    JSON.stringify({ running: s.running, clear: fresh && fresh.clear, ultra: fresh && fresh.ultra, burst: fresh && fresh.burst }))
  check('3 full 档：超过 90 秒的未读达成行不播一次性达成，改挂 bio-burst-loop 并可见运行',
    old && old.fresh === null && old.loop && old.loop.display !== 'none' && old.loop.running > 0 && old.clear === null && old.burst === null,
    JSON.stringify({ fresh: old && old.fresh, loop: old && old.loop, clear: old && old.clear }))
  check('4 full 档：在跑行挂 bio-rowbeam 并运行；wait 的 pixel-fill、fail 的 failflash 状态动画仍生效',
    run && run.beam && run.beam.display !== 'none' && run.beam.running > 0
      && wait && wait.dotPing === '1' && wait.sbarAfter === 'dsh-pitwall-pixel-fill'
      && fail && fail.rowAfter === 'dsh-pitwall-failflash',
    JSON.stringify({ run: run && run.beam, wait: wait && { ping: wait.dotPing, sbarAfter: wait.sbarAfter }, fail: fail && { rowAfter: fail.rowAfter } }))
  check('5 full 档：动效层不改行高/布局——两条 done 行等高且 <46px，行与卡片 0 横向溢出，CSS 规则 998<1000（R301 拖动期暂停动画 +1）',
    fresh && old && fresh.h === old.h && fresh.h < 46 && fresh.overflow <= 0 && old.overflow <= 0
    && s.cardOverflow <= 0 && s.rules === 998,
    JSON.stringify({ h: [fresh && fresh.h, old && old.h], overflow: [fresh && fresh.overflow, old && old.overflow], cardOverflow: s.cardOverflow, rules: s.rules }))
  await current.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '01-full-fresh.png') })
  await waitForSettle('full')
  s = await snap()
  const fs = s.rows.find((r) => r.id === 'D_FRESH')
  check('6 full 档：/state 到达后 data-settle=1，结算文字 +4.5k tok · 23% 用既有 bio-settle-in 短时演出',
    fs && fs.settleAttr === '1' && fs.settleLite && fs.settleLite.display !== 'none'
      && fs.settleLiteText.includes('+4.5k') && fs.settleLiteText.includes('tok') && fs.settleLiteText.includes('23%')
      && fs.settleAnim.includes('bio-settle-in'),
    JSON.stringify({ settleAttr: fs && fs.settleAttr, settleText: fs && fs.settleLiteText, anim: fs && fs.settleAnim }))
  await current.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '02-full-settle.png') })
  await current.page.waitForTimeout(2700)
  s = await snap()
  const ff = s.rows.find((r) => r.id === 'D_FRESH')
  check('7 full 档：2.4 秒动画结束后结算文字 opacity=0，不再遮挡标题；data-settle 仍在（数据未丢）',
    ff && ff.settleAttr === '1' && ff.settleLite && Number(ff.settleOpacity) === 0,
    JSON.stringify({ settleAttr: ff && ff.settleAttr, opacity: ff && ff.settleOpacity, settle: ff && ff.settleLite }))
  await current.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '02b-full-settle-faded.png') })
  check('8 full 档：全程 0 pageerror、0 console.error', errorsOk(info), JSON.stringify({ pageErrors: info.pageErrors, consoleErrors: info.consoleErrors }))
  await info.ctx.close()

  // ── 2. lite（默认档）：一次性达成仍演出，循环/光束按既有规则隐藏 ──────────────────
  info = await mount('lite')
  s = await snap()
  const lf = s.rows.find((r) => r.id === 'D_FRESH')
  const lo = s.rows.find((r) => r.id === 'D_OLD')
  const lr = s.rows.find((r) => r.id === 'R1')
  check('9 lite 档：达成行仍 data-fresh=1，clear/ultra/burst 在跑（结算行另等 /state 到达）',
    s.fx === 'lite' && lf && lf.fresh === '1' && lf.clear && lf.clear.running > 0
      && lf.ultra && lf.ultra.running > 0 && lf.burst && lf.burst.running > 0
      && s.running > 0,
    JSON.stringify({ fx: s.fx, running: s.running, fresh: lf }))
  check('10 lite 档：未读循环鲸鱼可见并在跑（R271）；在跑光束仍按既有性能口径 display:none；图标主环/拖尾在转',
    lo && lo.loop && lo.loop.display !== 'none' && lo.loop.running > 0 && lr && lr.beam && lr.beam.display === 'none'
      && lr.dotSpin === 'dsh-pitwall-ico-run-pulse' && lr.dotTrail === 'dsh-pitwall-ico-trail-sway',
    JSON.stringify({ loop: lo && lo.loop, beam: lr && lr.beam, dotSpin: lr && lr.dotSpin, dotTrail: lr && lr.dotTrail }))
  check('11 lite 档：行高/布局与 full 一致、0 横向溢出；CSS 规则 998<1000（R301 拖动期暂停动画 +1）',
    lf && lo && lf.h === lo.h && lf.h < 46 && lf.overflow <= 0 && lo.overflow <= 0 && s.cardOverflow <= 0 && s.rules === 998,
    JSON.stringify({ h: [lf && lf.h, lo && lo.h], overflow: [lf && lf.overflow, lo && lo.overflow], rules: s.rules }))
  await current.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '03-lite-fresh.png') })
  await waitForSettle('lite')
  s = await snap()
  const lfs = s.rows.find((r) => r.id === 'D_FRESH')
  check('12 lite 档：/state 到达后结算行也走 bio-settle-in 短时演出（+4.5k tok · 23%）',
    lfs && lfs.settleLite && lfs.settleLite.display !== 'none' && lfs.settleLiteText.includes('+4.5k')
      && lfs.settleLiteText.includes('tok') && lfs.settleLiteText.includes('23%') && lfs.settleAnim.includes('bio-settle-in'),
    JSON.stringify({ settleLite: lfs && lfs.settleLite, text: lfs && lfs.settleLiteText, anim: lfs && lfs.settleAnim }))
  await current.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '03b-lite-settle.png') })
  check('13 lite 档：全程 0 pageerror、0 console.error', errorsOk(info), JSON.stringify({ pageErrors: info.pageErrors, consoleErrors: info.consoleErrors }))
  await info.ctx.close()

  // ── 3. off：不渲染任何动效层，也不激发动画 ────────────────────────────────────
  info = await mount('off')
  s = await snap()
  const of = s.rows.find((r) => r.id === 'D_FRESH')
  const oo = s.rows.find((r) => r.id === 'D_OLD')
  const or = s.rows.find((r) => r.id === 'R1')
  check('14 off 档：达成/循环/光束动效层全部不渲染，data-fresh/data-settle 不置位，结算文字也不显示（不遮挡标题）',
    s.fx === 'off' && of && of.fresh === null
      && of.clear === null && of.ultra === null && of.burst === null && of.loop === null && of.beam === null
      && of.settleAttr === null && of.settleLite === null
      && oo && oo.loop === null && or && or.beam === null,
    JSON.stringify({ fx: s.fx, fresh: of && of.fresh, settleAttr: of && of.settleAttr, settleLite: of && of.settleLiteText, clear: of && of.clear, loop: oo && oo.loop, beam: or && or.beam }))
  check('15 off 档：无运行中动画；行高/布局不变；CSS 规则仍 998<1000（R301）',
    s.running === 0 && of && oo && of.h === oo.h && of.h < 46 && of.overflow <= 0 && s.cardOverflow <= 0 && s.rules === 998,
    JSON.stringify({ running: s.running, animNames: s.animNames, h: [of && of.h, oo && oo.h], rules: s.rules }))
  check('16 off 档：全程 0 pageerror、0 console.error', errorsOk(info), JSON.stringify({ pageErrors: info.pageErrors, consoleErrors: info.consoleErrors }))
  await current.page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, '04-off.png') })
  await info.ctx.close()

  console.log('\nR265 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (current) await current.ctx.close().catch(() => {})
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
