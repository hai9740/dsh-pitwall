// R253 — 窄版在跑指标带（独占端口 9467）
// 先生原话：「窄版下方还是有空间，可以放当前在跑的对话的子智能体数，放token速度和首字速度，还有总token数，合理优化各控件布局和元素形式」
// 只在 compact 且有在跑行时渲染；当前会话在跑优先，否则第一枚在跑行；底栏 24px 不动。
import fs from 'node:fs'
import path from 'node:path'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R253_PORT || 9467)
const SHOT_DIR = process.env.R253_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r253-shots')
const NOW = Date.now()
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const ids = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const byId = {
  A1: { id: 'A1', title: 'R253 在跑主会话', cwd: 'D:/r253/a1', updatedAt: NOW - 2 * 60000, blank: false, origin: 'user' },
  A2: { id: 'A2', title: 'R253 另一个在跑', cwd: 'D:/r253/a2', updatedAt: NOW - 4 * 60000, blank: false, origin: 'user' },
  B1: { id: 'B1', title: 'R253 当前空闲 B1', cwd: 'D:/r253/b1', updatedAt: NOW - 12 * 60000, blank: false, origin: 'user' },
  B2: { id: 'B2', title: 'R253 动态 B2', cwd: 'D:/r253/b2', updatedAt: NOW - 30 * 60000, blank: false, origin: 'user' },
  C1: { id: 'C1', title: 'R253 子智能体 C1', cwd: 'D:/r253/a1', updatedAt: NOW - 1 * 60000, blank: false, origin: 'subagent', parentId: 'A1' },
  C2: { id: 'C2', title: 'R253 子智能体 C2', cwd: 'D:/r253/a1', updatedAt: NOW - 3 * 60000, blank: false, origin: 'subagent', parentId: 'A1' },
}
const statusSeed = new Map([
  ['A1', { running: true }],
  ['A2', { running: true }],
  ['C1', { running: true }],
])
const stateSessions = {
  A1: { total: 23400, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A1.cwd, title: byId.A1.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: null, spdRate: 43.6, spd: 4, turnOpen: true, step: { turn: 1, step: 1, startedAt: NOW - 5000, firstTokenAt: NOW - 4200 } },
  A2: { total: 0, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A2.cwd, title: byId.A2.title, model: null, ctx: null, todos: null, events: null, verify: null, spdRate: 0, spd: 0, turnOpen: true, step: { turn: 1, step: 1, startedAt: NOW - 3000, firstTokenAt: 0 } },
  B1: { total: 800, failed: 0, phase: 'idle', waitMs: 12 * 60000, cwd: byId.B1.cwd, title: byId.B1.title, model: null, ctx: null, todos: null, events: null, verify: null },
  B2: { total: 900, failed: 0, phase: 'idle', waitMs: 30 * 60000, cwd: byId.B2.cwd, title: byId.B2.title, model: null, ctx: null, todos: null, events: null, verify: null },
  C1: { total: 1200, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.C1.cwd, title: byId.C1.title, model: null, ctx: null, todos: null, events: null, verify: null },
  C2: { total: 600, failed: 0, phase: 'idle', waitMs: 180000, cwd: byId.C2.cwd, title: byId.C2.title, model: null, ctx: null, todos: null, events: null, verify: null },
}
const BASE_LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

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
      }, { ls: BASE_LS, ids, byId, status: Array.from(statusSeed.entries()) })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text())) })
  const snap = () => page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const foot = document.querySelector('.dsh-pitwall-foot')
    const bar = document.querySelector('[data-r253-runbar]')
    const footRect = foot ? foot.getBoundingClientRect() : null
    const barRect = bar ? bar.getBoundingClientRect() : null
    const inFoot = !!(foot && bar && foot.contains(bar))
    const metrics = bar ? Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()])) : null
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const rect = barRect
    return {
      mode: card ? card.getAttribute('data-mode') : null,
      pager: (() => { const p = document.querySelector('[data-run-pager]'); return p ? p.textContent.trim() : null })(),
      cardH: card ? +card.getBoundingClientRect().height.toFixed(1) : null,
      cardW: card ? +card.getBoundingClientRect().width.toFixed(1) : null,
      footH: footRect ? +footRect.height.toFixed(1) : null,
      footText: foot ? foot.textContent.replace(/\s+/g, ' ').trim() : '',
      bar: bar ? {
        id: bar.getAttribute('data-run-id'), wait: bar.getAttribute('data-run-wait'), sub: bar.getAttribute('data-run-sub'), speed: bar.getAttribute('data-run-speed'),
        ttft: bar.getAttribute('data-run-ttft'), total: bar.getAttribute('data-run-total'),
        aria: bar.getAttribute('aria-label') || '', title: bar.getAttribute('title') || '',
        text: bar.textContent.replace(/\s+/g, ' ').trim(), metrics,
        inFoot,
        sameLine: !!(footRect && barRect && Math.abs((barRect.top + barRect.bottom) / 2 - (footRect.top + footRect.bottom) / 2) <= 2),
        h: rect ? +rect.height.toFixed(1) : -1, w: rect ? +rect.width.toFixed(1) : -1,
        overflow: bar.scrollWidth - bar.clientWidth,
        nextCls: bar.nextElementSibling ? String(bar.nextElementSibling.className) : '',
      } : null,
      rows: rows.map((r) => ({ id: r.getAttribute('data-rowid'), h: +r.getBoundingClientRect().height.toFixed(1), compact: r.getAttribute('data-compact') })),
    }
  })

  // 轮询等待真实 DOM/布局条件；超时不抛出，保留快照让下面的严格 check 原样报红。
  const waitBar = (pred, timeout = 10000) => page.waitForFunction(pred, null, { timeout, polling: 100 }).catch(() => {})
  const setStatus = async (changes) => {
    await page.evaluate((arg) => {
      const next = new Map(window.__stubState.status)
      for (const [id, st] of Object.entries(arg.changes)) next.set(id, st)
      window.__set(arg.ids, arg.byId, next)
    }, { ids, byId, changes })
    await page.waitForTimeout(150)
  }
  let tick = 0
  const switchCurrent = async (id) => {
    tick += 1
    await page.evaluate((arg) => {
      window.__current = arg.id
      const next = new Map(window.__stubState.status)
      next.set('__r253_tick_' + arg.tick, { completionUnread: false })
      window.__set(arg.ids, arg.byId, next)
    }, { id, ids, byId, tick })
    await page.waitForTimeout(150)
  }

  // 默认态已改为汇总（Σ）：先核对汇总，再点 Σ 进单条，下面 1–8 条原有单条断言照旧验证。
  await waitBar(() => {
    const bar = document.querySelector('[data-r253-runbar]')
    const pager = document.querySelector('[data-run-pager]')
    if (!bar || !pager) return false
    const m = Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()]))
    return bar.getAttribute('data-run-view') === 'sum' && pager.textContent.trim() === 'Σ'
      && bar.getAttribute('data-run-sub') === '1' && bar.getAttribute('data-run-total') === '25100'
      && m.sub === '1' && m.speed === '—' && m.first === '800ms' && m.total === '25.1k'
  })
  let agg = await snap()
  check('0 默认汇总态：Σ 在跑子智能体 1、速度 —（样本 0）、平均首字 800ms（当前步样本）、总 token 25.1k（A1 23400 + A2 0 + 空闲 B1 800 + B2 900）；页码 Σ',
    agg.bar && agg.bar.speed === '' && agg.bar.ttft === '800' && agg.bar.total === '25100'
      && agg.bar.metrics.sub === '1' && agg.bar.metrics.speed === '—' && agg.bar.metrics.first === '800ms' && agg.bar.metrics.total === '25.1k'
      && agg.bar.aria.includes('在跑指标汇总') && agg.pager === 'Σ',
    JSON.stringify({ pager: agg.pager, bar: agg.bar && { sub: agg.bar.sub, speed: agg.bar.speed, ttft: agg.bar.ttft, total: agg.bar.total, metrics: agg.bar.metrics } }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(400)

  // 首轮 /state（A1 有 total=23400 与 800ms 首字）与卡片落位动画都完成后，再取检查 1–4 的快照。
  await waitBar(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const foot = document.querySelector('.dsh-pitwall-foot')
    const bar = document.querySelector('[data-r253-runbar]')
    if (!card || !foot || !bar) return false
    const rect = (el) => el.getBoundingClientRect()
    const sameLine = Math.abs((rect(bar).top + rect(bar).bottom) / 2 - (rect(foot).top + rect(foot).bottom) / 2) <= 2
    const m = Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()]))
    const aria = bar.getAttribute('aria-label') || ''
    const rowH = (id) => { const r = card.querySelector('.dsh-pitwall-row[data-rowid="' + id + '"]'); return r ? +rect(r).height.toFixed(1) : -1 }
    return card.getAttribute('data-mode') === 'compact' && bar.getAttribute('data-run-id') === 'A1' && foot.contains(bar) && sameLine
      && bar.getAttribute('data-run-sub') === '2' && bar.getAttribute('data-run-speed') === '' && bar.getAttribute('data-run-ttft') === '800'
      && bar.getAttribute('data-run-total') === '23400' && (m.sub || '').includes('2') && (m.speed || '').includes('—')
      && (m.first || '').includes('800ms') && (m.total || '').includes('23.4k')
      && aria.includes('R253 在跑主会话') && aria.includes('子智能体 2（1 在跑）') && aria.includes('速度 —') && aria.includes('首字耗时 800ms') && aria.includes('总 token 23.4k')
      && rect(bar).height <= 24 && rect(bar).width <= 264 && bar.scrollWidth - bar.clientWidth <= 1 && +rect(foot).height.toFixed(1) === 24
      && +rect(card).width.toFixed(1) === 264 && rowH('A1') === 44 && rowH('B1') === 19.6
  })
  let s = await snap()
  check('1 当前在跑 A1 时出现指标：data-run-id=A1，与底栏同一行（指标在 .dsh-pitwall-foot 内）',
    s.mode === 'compact' && !!s.bar && s.bar.id === 'A1' && s.bar.inFoot === true && s.bar.sameLine === true,
    JSON.stringify({ mode: s.mode, bar: s.bar && { id: s.bar.id, inFoot: s.bar.inFoot, sameLine: s.bar.sameLine }, footH: s.footH }))
  check('2 首轮指标带：子 2 / 首字 800ms / 总 23.4k；速度未测出时显示 —（不写假 0）',
    s.bar && s.bar.sub === '2' && s.bar.speed === '' && s.bar.ttft === '800' && s.bar.total === '23400'
      && s.bar.metrics.sub.includes('2') && s.bar.metrics.speed.includes('—')
      && s.bar.metrics.first.includes('800ms') && s.bar.metrics.total.includes('23.4k'),
    JSON.stringify(s.bar && { sub: s.bar.sub, speed: s.bar.speed, ttft: s.bar.ttft, total: s.bar.total, metrics: s.bar.metrics }))
  check('3 aria/title 完整说明：当前在跑主会话、子智能体 2（1 在跑）、首字/总 token',
    s.bar && s.bar.aria.includes('R253 在跑主会话') && s.bar.aria.includes('子智能体 2（1 在跑）')
      && s.bar.aria.includes('速度 —') && s.bar.aria.includes('首字耗时 800ms') && s.bar.aria.includes('总 token 23.4k'),
    JSON.stringify(s.bar && { aria: s.bar.aria }))
  check('4 布局：指标与底栏同一行（24px 内、垂直居中）、卡片 264px 内不溢出；A/B 行高不变',
    s.bar && s.bar.h <= 24 && s.bar.inFoot === true && s.bar.sameLine === true && s.bar.w <= 264 && s.bar.overflow <= 1 && s.footH === 24 && s.cardW === 264
      && s.rows.find((r) => r.id === 'A1').h === 44 && s.rows.find((r) => r.id === 'B1').h === 19.6,
    JSON.stringify({ barH: s.bar && s.bar.h, barW: s.bar && s.bar.w, overflow: s.bar && s.bar.overflow, footH: s.footH, cardW: s.cardW, rows: s.rows }))

  await page.screenshot({ path: path.join(SHOT_DIR, '01-runbar.png') })

  // ── 第二次 /state：total 增加 2000 → 客户端用两次 total 差算出 token 速度 ──────
  stateSessions.A1.total += 2000
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await waitBar(() => {
    const bar = document.querySelector('[data-r253-runbar]')
    if (!bar) return false
    const m = Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()]))
    const speed = Number(bar.getAttribute('data-run-speed'))
    const aria = bar.getAttribute('aria-label') || ''
    return speed > 0 && (m.speed || '').includes('tok/s') && bar.getAttribute('data-run-total') === '25400'
      && (m.total || '').includes('25.4k') && bar.getAttribute('data-run-ttft') === '800' && bar.getAttribute('data-run-sub') === '2'
      && aria.includes('速度 ' + bar.getAttribute('data-run-speed') + ' tok/s') && aria.includes('总 token 25.4k')
  })
  s = await snap()
  const speedNum = s.bar ? Number(s.bar.speed) : 0
  check('4b 状态刷新后出现 token 速度：>0 tok/s、总量 23.4k→25.4k，首字/子数保持',
    !!s.bar && speedNum > 0 && s.bar.metrics.speed.includes('tok/s') && s.bar.total === '25400'
      && s.bar.metrics.total.includes('25.4k') && s.bar.ttft === '800' && s.bar.sub === '2'
      && s.bar.aria.includes('速度 ' + s.bar.speed + ' tok/s') && s.bar.aria.includes('总 token 25.4k'),
    JSON.stringify({ speed: s.bar && s.bar.speed, total: s.bar && s.bar.total, ttft: s.bar && s.bar.ttft, metrics: s.bar && s.bar.metrics }))
  await page.screenshot({ path: path.join(SHOT_DIR, '01b-runbar-speed.png') })

  // ── 当前不在跑、另一行在跑：回退到第一枚在跑行（A2），缺数据用占位 ─────────────
  await switchCurrent('B1')
  await setStatus({ A1: { running: false }, A2: { running: true }, C1: { running: false } })
  await waitBar(() => {
    const bar = document.querySelector('[data-r253-runbar]')
    if (!bar) return false
    const m = Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()]))
    const text = bar.textContent.replace(/\s+/g, ' ').trim()
    const aria = bar.getAttribute('aria-label') || ''
    return bar.getAttribute('data-run-id') === 'A2' && bar.getAttribute('data-run-sub') === '0' && bar.getAttribute('data-run-speed') === ''
      && bar.getAttribute('data-run-ttft') === '' && bar.getAttribute('data-run-total') === '0'
      && bar.getAttribute('data-run-wait') === '1' && Object.keys(m).length === 0 && text === '等待首字…'
      && aria.includes('等待首字…') && !text.includes('0 tok/s')
  })
  s = await snap()
  check('5 当前 B1 不在跑：回退到第一枚在跑行 A2，不误用当前空闲行',
    s.bar && s.bar.id === 'A2' && s.bar.sub === '0' && s.bar.speed === '' && s.bar.ttft === '' && s.bar.total === '0',
    JSON.stringify({ bar: s.bar && { id: s.bar.id, sub: s.bar.sub, speed: s.bar.speed, ttft: s.bar.ttft, total: s.bar.total }, foot: s.footText }))
  check('6 缺数据（R264）：在跑尚无 token/首字时显示「等待首字…」，不渲染空指标、不写假 0 tok/s',
    s.bar && s.bar.wait === '1' && Object.keys(s.bar.metrics).length === 0 && s.bar.text === '等待首字…'
      && s.bar.aria.includes('等待首字…') && !s.bar.text.includes('0 tok/s'),
    JSON.stringify(s.bar && s.bar.metrics))

  // ── 当前 A2 也在跑：当前优先于第一枚在跑行 A1 ───────────────────────────────
  await setStatus({ A1: { running: true }, A2: { running: true } })
  await switchCurrent('A2')
  await waitBar(() => {
    const bar = document.querySelector('[data-r253-runbar]')
    return !!bar && bar.getAttribute('data-run-id') === 'A2' && (bar.getAttribute('aria-label') || '').includes('R253 另一个在跑')
  })
  s = await snap()
  check('7 A1/A2 都在跑且当前是 A2：指标带跟随当前 A2（不是第一枚 A1）',
    s.bar && s.bar.id === 'A2' && s.bar.aria.includes('R253 另一个在跑'),
    JSON.stringify(s.bar && { id: s.bar.id, aria: s.bar.aria }))

  // ── 无在跑：指标带消失，卡片高度回缩，底栏仍 24px ───────────────────────────
  const withBarH = s.cardH
  await switchCurrent('B1')
  await setStatus({ A1: { running: false }, A2: { running: false }, C1: { running: false } })
  await page.waitForFunction((prevH) => {
    const card = document.querySelector('.dsh-pitwall-card')
    const foot = document.querySelector('.dsh-pitwall-foot')
    if (!card || !foot || document.querySelector('[data-r253-runbar]') !== null) return false
    return +foot.getBoundingClientRect().height.toFixed(1) === 24 && foot.textContent.includes('全') && card.getBoundingClientRect().height < prevH
  }, withBarH, { timeout: 10000, polling: 100 }).catch(() => {})
  s = await snap()
  check('8 无在跑行：指标不渲染、底栏仍 24px 且回到范围钮；卡片高度回缩（有指标时多 20px 已由检查 4 验证）',
    s.bar === null && s.footH === 24 && s.footText.includes('全') && s.cardH < withBarH,
    JSON.stringify({ bar: s.bar, footH: s.footH, footText: s.footText, withBarH, withoutH: s.cardH }))

  const unit = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const f = typeof T.firstTokenLabel === 'function' ? T.firstTokenLabel : null
    return f ? { a: f(850), b: f(1200), c: f(12000), d: f(0), e: f(999) } : null
  })
  check('9 首字耗时格式：850→850ms、1200→1.2s、12000→12s、999→999ms、0→空',
    unit && unit.a === '850ms' && unit.b === '1.2s' && unit.c === '12s' && unit.d === '' && unit.e === '999ms',
    JSON.stringify(unit))

  const realErrors = consoleErrors.filter((s) => s.indexOf('unique "key" prop') < 0)
  check('10 全程 0 pageerror、0 未捕获 console.error',
    pageErrors.length === 0 && realErrors.length === 0,
    JSON.stringify({ pageErrors, consoleErrors: realErrors }))
  console.log('\nR253 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
