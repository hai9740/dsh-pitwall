// R242 — 窄版待机态性能优化（独占端口 9357）
// 先生「优化窄版待机时的性能」：信创弱机常驻胶囊把 GPU/CPU 常驻开销降到最低，
// 不损失「有事自动展开 / 点击展开 / 右键四角菜单 / readingReady 防闪烁」任何功能。
//
// 实测口径：page.addInitScript 注入真实计数器（hook window.setInterval / window.setTimeout /
// window.fetch / Document.prototype.querySelectorAll），待机静置 31 秒原样计数，不写死假数字。
// 反假对照：把基线 client.js（176e01a）副本放 %TEMP%，
//   PITWALL_CLIENT=<基线副本> R242_MEASURE=1 node test/standby-perf-r242.mjs
// 与本组优化版同一脚本、同一窗口对照，基线四项开销应全部变正。
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PORT = Number(process.env.R242_PORT || 9357)
const MEASURE = process.env.R242_MEASURE === '1'
const EDGE = 10
const VW = 1200
const VH = 760
const SIDEBAR = 240
const RIGHT_PANEL_LEFT = 660
const WAIT_MS = 31000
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
  OLD_BY_ID[id] = { id, title: 'R242 旧空闲 ' + id, cwd: 'D:/x', updatedAt: now - 3 * 86400e3, blank: false, origin: 'user' }
}
const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
let ctx
let page
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 800, hour: 14,
    context: { viewport: { width: VW, height: VH }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      // 真实计数器：在 client.js 注入之前挂上，覆盖 mount 起的第一拍。
      // openBoard 的 beforeMount 在 page.goto 之后、client.js 之前，因此用 evaluate 即时注入。
      await p.evaluate(() => {
        window.__r242 = {
          tickCalls: 0, intervalStarts: 0, intervalClears: 0,
          poll8Starts: 0, stateGets: 0, nodeQsa: 0, idleWrites: 0,
        }
        const origSetInterval = window.setInterval
        window.setInterval = function (fn, ms, ...rest) {
          if (ms === 30000 && typeof fn === 'function') {
            window.__r242.intervalStarts += 1
            return origSetInterval.call(this, function (...a) {
              window.__r242.tickCalls += 1
              return fn.apply(this, a)
            }, ms, ...rest)
          }
          return origSetInterval.call(this, fn, ms, ...rest)
        }
        const origClearInterval = window.clearInterval
        window.clearInterval = function (id) {
          if (id !== undefined && id !== null) window.__r242.intervalClears += 1
          return origClearInterval.call(this, id)
        }
        const origSetTimeout = window.setTimeout
        window.setTimeout = function (fn, ms, ...rest) {
          if (ms === 8000 && typeof fn === 'function') window.__r242.poll8Starts += 1
          return origSetTimeout.call(this, fn, ms, ...rest)
        }
        const origFetch = window.fetch
        window.fetch = function (url, ...rest) {
          const u = typeof url === 'string' ? url : (url && url.url) || ''
          if (u.indexOf('plugin/dsh-pitwall/state') >= 0) window.__r242.stateGets += 1
          return origFetch.call(this, url, ...rest)
        }
        const origQsa = Document.prototype.querySelectorAll
        Document.prototype.querySelectorAll = function (sel) {
          if (sel === '.dsh-pitwall-node') window.__r242.nodeQsa += 1
          return origQsa.apply(this, arguments)
        }
        const origAdd = DOMTokenList.prototype.add
        DOMTokenList.prototype.add = function (...t) {
          if (t.indexOf('dsh-pitwall-idle') >= 0) window.__r242.idleWrites += 1
          return origAdd.apply(this, t)
        }
        const origRemove = DOMTokenList.prototype.remove
        DOMTokenList.prototype.remove = function (...t) {
          if (t.indexOf('dsh-pitwall-idle') >= 0) window.__r242.idleWrites += 1
          return origRemove.apply(this, t)
        }
      })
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
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text())) })
  await page.waitForTimeout(400)

  const capStyle = () => page.evaluate(() => {
    const cap = document.querySelector('.dsh-pitwall-standby')
    const dot = cap ? cap.querySelector('.dsh-pitwall-standby-dot') : null
    const cs = cap ? getComputedStyle(cap) : null
    const ds = dot ? getComputedStyle(dot) : null
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    // Chromium computed box-shadow: [offsetX, offsetY, blur, spread] px；
    // 去 GPU 模糊 = blur 半径必须为 0（静态环的 spread 允许非 0）。
    const noBlur = (s) => {
      if (!s || s === 'none') return true
      const nums = (s.match(/(-?[\d.]+)px/g) || []).map((x) => parseFloat(x))
      return nums.length >= 4 ? nums[2] === 0 : true
    }
    const infinite = []
    for (const el of [cap, dot].filter((x) => x !== null && x !== undefined)) {
      if (String(getComputedStyle(el).animationIterationCount).includes('infinite')) infinite.push(el.className)
    }
    return {
      cap: !!cap,
      backdropFilter: cs ? cs.backdropFilter : null,
      webkitBackdropFilter: cs ? cs.getPropertyValue('-webkit-backdrop-filter') : null,
      capShadow: cs ? cs.boxShadow : null,
      capBg: cs ? cs.backgroundColor : null,
      capBorder: cs ? cs.borderTopColor : null,
      dotShadow: ds ? ds.boxShadow : null,
      capNoBlur: noBlur(cs ? cs.boxShadow : ''),
      dotNoBlur: noBlur(ds ? ds.boxShadow : ''),
      dotBg: ds ? ds.backgroundColor : null,
      rules,
      infinite,
      counters: Object.assign({}, window.__r242),
    }
  })

  const before = await capStyle()
  // ── 静置 31 秒：真实测量 tick /state 轮询 / idle DOM 遍历 ──────────────────────
  await page.waitForTimeout(WAIT_MS)
  const after = await capStyle()
  const m = after.counters
  const metrics = {
    waitMs: WAIT_MS,
    backdropFilter: before.backdropFilter,
    webkitBackdropFilter: before.webkitBackdropFilter,
    capShadow: before.capShadow,
    dotShadow: before.dotShadow,
    tickCalls: m.tickCalls,
    intervalStarts: m.intervalStarts,
    stateGets: m.stateGets,
    nodeQsa: m.nodeQsa,
    idleWrites: m.idleWrites,
    rules: after.rules,
    pageErrors: pageErrors.length,
    consoleErrors: consoleErrors.length,
  }
  console.log('R242_METRICS ' + JSON.stringify(metrics))
  if (MEASURE) {
    // 只出实测数字（供基线对照），不跑功能断言
  } else {
    check('1 待机胶囊 computed backdropFilter === "none"（-webkit-backdrop-filter 亦不生效）',
      before.cap && before.backdropFilter === 'none' && (!before.webkitBackdropFilter || before.webkitBackdropFilter === 'none'),
      JSON.stringify({ bf: before.backdropFilter, wbf: before.webkitBackdropFilter }))
    check('2 待机胶囊与柔光点无模糊阴影（0 新增 CSS 规则、细描边+低透明底色保住质感）',
      before.capNoBlur && before.dotNoBlur && !!before.capBg && !!before.capBorder && !!before.dotBg,
      JSON.stringify({ capNoBlur: before.capNoBlur, dotNoBlur: before.dotNoBlur, capShadow: before.capShadow, dotShadow: before.dotShadow, bg: before.capBg, border: before.capBorder }))
    check('3 待机 31s 内 setTick 触发次数 = 0（基线 ≥1）', m.tickCalls === 0 && m.intervalStarts === 0,
      JSON.stringify({ tickCalls: m.tickCalls, intervalStarts: m.intervalStarts, waitMs: WAIT_MS }))
    check('4 待机 31s 内 /state 请求次数 ≤1（基线 20s 轮询 ≥2）', m.stateGets <= 1, 'stateGets=' + m.stateGets)
    check('5 待机 31s 内 idle-pause 触发 document.querySelectorAll(".dsh-pitwall-node") 次数 = 0（基线 ≥1）',
      m.nodeQsa === 0 && m.idleWrites === 0, JSON.stringify({ nodeQsa: m.nodeQsa, idleWrites: m.idleWrites }))

    // ── 快速唤醒：注入 running=true，测毫秒数与轮询/tick 恢复 ────────────────────
    const wake = await page.evaluate(async (arg) => {
      const t0 = performance.now()
      const snap0 = Object.assign({}, window.__r242)
      window.__set(arg.ids, arg.byId, new Map([['wake1', { running: true }]]))
      const waitCard = () => new Promise((resolve) => {
        const done = () => {
          if (document.querySelector('.dsh-pitwall-standby') === null
            && document.querySelector('.dsh-pitwall-row[data-rowid="wake1"]') !== null) {
            resolve(performance.now() - t0)
            return true
          }
          return false
        }
        if (done()) return
        const mo = new MutationObserver(() => { if (done()) mo.disconnect() })
        mo.observe(document.body, { childList: true, subtree: true, attributes: true })
        setTimeout(() => { mo.disconnect(); resolve(-1) }, 2000)
      })
      const ms = await waitCard()
      await new Promise((r) => setTimeout(r, 120))
      const snap1 = Object.assign({}, window.__r242)
      return {
        ms: Math.round(ms),
        capGone: document.querySelector('.dsh-pitwall-standby') === null,
        row: !!document.querySelector('.dsh-pitwall-row[data-rowid="wake1"]'),
        stateGetsDelta: snap1.stateGets - snap0.stateGets,
        poll8Delta: snap1.poll8Starts - snap0.poll8Starts,
        intervalStartsDelta: snap1.intervalStarts - snap0.intervalStarts,
      }
    }, { ids: OLD_IDS.concat(['wake1']), byId: Object.assign({}, OLD_BY_ID, { wake1: { id: 'wake1', title: 'R242 唤醒测试', cwd: 'D:/x', updatedAt: now, blank: false, origin: 'user' } }) })
    console.log('R242_WAKE ' + JSON.stringify(wake))
    check('6 快速唤醒 ≤1500ms：注入 running=true 后自动展开完整卡片、胶囊消失（实测 ' + wake.ms + 'ms）',
      wake.ms >= 0 && wake.ms <= 1500 && wake.capGone && wake.row, JSON.stringify(wake))
    check('7 快速唤醒立即 load()：状态请求 +≥1', wake.stateGetsDelta >= 1, 'stateGetsDelta=' + wake.stateGetsDelta)
    check('8 快速唤醒轮询切回 8s 高频：setTimeout(8000) 重新起拍', wake.poll8Delta >= 1, 'poll8Delta=' + wake.poll8Delta)
    check('9 快速唤醒 30s tick 定时器同步恢复', wake.intervalStartsDelta >= 1, 'intervalStartsDelta=' + wake.intervalStartsDelta)

    // ── 清回待机，验证点击 / Esc / 右键四角 / readingReady / 满宽 ────────────────
    await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids: OLD_IDS, byId: OLD_BY_ID })
    await page.waitForTimeout(350)
    check('10 活跃清空后自动回到待机胶囊', await page.locator('.dsh-pitwall-standby').count() === 1)

    await page.locator('.dsh-pitwall-standby').click()
    await page.waitForTimeout(350)
    const clicked = await page.evaluate(() => ({
      cap: !!document.querySelector('.dsh-pitwall-standby'),
      card: !!document.querySelector('.dsh-pitwall-card'),
      mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute && document.querySelector('.dsh-pitwall-card').getAttribute('data-mode'),
      quiet: document.body.textContent.includes('当前没有进行中或待处理的对话'),
    }))
    check('11 点击胶囊展开完整窄版卡片、胶囊消失、安静空态文案出现',
      !clicked.cap && clicked.card && clicked.mode === 'compact' && clicked.quiet, JSON.stringify(clicked))

    await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur() })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
    await page.locator('.dsh-pitwall-railexpand').click()
    await page.waitForTimeout(400)
    check('12 Esc 收起再展开：仍回到待机胶囊（不丢待机态）', await page.locator('.dsh-pitwall-standby').count() === 1)

  await contextMenu(page.locator('.dsh-pitwall-standby'), { timeout: 6000 })
  await expandMenuMore(page)
    await page.waitForTimeout(200)
    const menu = await page.evaluate(() => {
      const el = document.querySelector('.dsh-pitwall-menu')
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { corners: Array.from(el.querySelectorAll('[data-corner]')).map((b) => b.getAttribute('data-corner')).join(','),
        fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }
    })
    check('13 右键待机胶囊打开管理菜单，四角齐全且不出视口', menu && menu.corners === 'tl,tr,bl,br' && menu.fits, JSON.stringify(menu))
    await page.locator('.dsh-pitwall-menu [data-corner="tl"]').click()
    await page.waitForTimeout(350)
    const docked = await page.evaluate(() => {
      const cap = document.querySelector('.dsh-pitwall-standby')
      const r = cap ? cap.getBoundingClientRect() : null
      return { dock: JSON.parse(localStorage.getItem('dsh-pitwall:dock') || 'null'),
        left: r ? +r.left.toFixed(1) : null, top: r ? +r.top.toFixed(1) : null }
    })
    check('14 右键菜单四角停靠即时生效（tl 贴 sidebar+EDGE、顶边 EDGE）',
      docked.dock && docked.dock.corner === 'tl' && Math.abs(docked.left - (SIDEBAR + EDGE)) <= 2 && Math.abs(docked.top - EDGE) <= 2,
      JSON.stringify(docked))

    await page.evaluate(() => window.__rr.setReady(false))
    await page.waitForTimeout(350)
    const syncing = await page.evaluate(() => ({
      cap: !!document.querySelector('.dsh-pitwall-standby'),
      syncing: (document.querySelector('.dsh-pitwall-quiet') || {}).getAttribute ? document.querySelector('.dsh-pitwall-quiet').getAttribute('data-syncing') : null,
      text: document.body.textContent.includes('正在同步阅读状态…'),
    }))
    check('15 readingReady=false 保持同步提示、不误进待机（R233 防闪烁不受影响）',
      !syncing.cap && syncing.syncing === '1' && syncing.text, JSON.stringify(syncing))
    await page.evaluate(() => window.__rr.setReady(true))
    await page.waitForTimeout(350)
    check('16 readingReady 恢复 true：回到待机胶囊', await page.locator('.dsh-pitwall-standby').count() === 1)

    // 非待机窄版完整行 + 满宽不动
    await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['o1', { completionUnread: true }]])), { ids: OLD_IDS, byId: OLD_BY_ID })
    await page.waitForTimeout(350)
    const active = await page.evaluate(() => ({
      cap: !!document.querySelector('.dsh-pitwall-standby'),
      rows: document.querySelectorAll('.dsh-pitwall-row').length,
      mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null,
    }))
    check('17 非待机窄版（原版未读完成行）完整显示、胶囊消失', !active.cap && active.rows >= 1 && active.mode === 'compact', JSON.stringify(active))
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await expandMenuMore(page)
    await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
    await page.waitForTimeout(350)
    const full = await page.evaluate(() => ({
      head: !!document.querySelector('.dsh-pitwall-head'),
      mode: (document.querySelector('.dsh-pitwall-card') || {}).getAttribute ? document.querySelector('.dsh-pitwall-card').getAttribute('data-mode') : null,
      cap: !!document.querySelector('.dsh-pitwall-standby'),
    }))
    check('18 满宽模式表头/行/底栏不受影响、不进待机', full.head && full.mode === 'full' && !full.cap, JSON.stringify(full))

    check('19 CSS 规则数 <1000（R272 新口径）、0 pageerror、0 hooks 报错、无无限循环动画',
      after.rules > 0 && after.rules < 1000 && pageErrors.length === 0
        && consoleErrors.filter((s) => /Rendered fewer hooks than expected/i.test(s)).length === 0
        && after.infinite.length === 0,
      JSON.stringify({ rules: after.rules, pageErrors, consoleErrors, infinite: after.infinite }))
    check('20 待机且失焦维持 60s 长间隔（blurredRef 优先于 standby/active 间隔）',
      (() => {
        const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js'), 'utf8')
        return src.includes('const TOKEN_REFRESH_STANDBY_MS = 40000')
          && src.includes('const TOKEN_REFRESH_BLURRED_MS = 60000')
          && /blurredRef\.current\s*\?\s*TOKEN_REFRESH_BLURRED_MS\s*:\s*standbyRef\.current\s*\?\s*TOKEN_REFRESH_STANDBY_MS\s*:\s*pollMsRef\.current/.test(src)
      })(),
      '待机 40000ms / 失焦 60000ms 优先')
    console.log('\n结果：' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
  }
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
