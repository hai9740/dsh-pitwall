// R254 — 在跑指标数据准确性（独占端口 9477）
// 背景：R253 的指标带宽版只信两次轮询 total 差算速度，而 total 含 cacheRead（当前会话 1.3 亿），
// 速度会被带成 11701 tok/s 这种假数字；首字 firstTokenAt 在 DSH 0.4 实测恒为 0 → 永远显示 —。
// 修复：优先用宿主 sessionStats 的 decodeTokens/decodeMs（只算输出 token ÷ 解码毫秒）当速度；
// 首字 firstTokenAt 缺失时回退 ttftMs/ttftSteps 历史均值并标 ≈。
// 本组只做离线推导 + 真实渲染快照，不走网络。
// @browser-group
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'
import { __internals } from '../index.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const code = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

/* ── 离线装 client（同 test/run-speed.mjs） ─────────────────────── */
let captured = null
const windowStub = {
  __ModuleLoader__: { load: (spec) => { captured = spec } },
  innerWidth: 1728, innerHeight: 990,
  addEventListener() {}, removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {} },
}
const ReactStub = {
  Fragment: Symbol('Fragment'), createElement: () => ({}),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect() {}, useLayoutEffect() {}, useRef: (v) => ({ current: v }),
  useCallback: (f) => f, useMemo: (f) => f(),
}
const documentStub = {
  createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
  head: { appendChild() {} }, addEventListener() {}, removeEventListener() {},
  querySelector: () => null, elementFromPoint: () => null,
}
new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const T = captured.factory((n) => (n === 'react' ? ReactStub : undefined)).__test
const { readStatePayload } = T

/* ── A 宿主 entryOf：decode / ttft 聚合字段转发 ─────────────────── */
const H = __internals
const e1 = H.entryOf({
  tokenUsage: { totals: { uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 850 } },
  sessionStats: {
    openStep: { turn: 1, step: 2, startTime: 1794900000000, firstTokenTime: null },
    pendingCalls: {},
    decodeMs: 5000, decodeTokens: 2000,
    ttftMs: 8000, ttftSteps: 4,
  },
})
check('A1 宿主 entryOf 转发 decode（tokens/ms）', e1.decode && e1.decode.tokens === 2000 && e1.decode.ms === 5000, JSON.stringify(e1.decode))
check('A2 宿主 entryOf 转发 ttft 均值（ms/steps）', e1.ttft && e1.ttft.ms === 8000 && e1.ttft.steps === 4, JSON.stringify(e1.ttft))
const e2 = H.entryOf({
  tokenUsage: { totals: { uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 850 } },
  sessionStats: { openStep: { turn: 1, step: 2, startTime: 1, firstTokenTime: null }, pendingCalls: {} },
})
check('A3 无 decode/ttft 数据时不造字段（不写假 0）', e2.decode === undefined && e2.ttft === undefined, JSON.stringify({ decode: e2.decode, ttft: e2.ttft }))
const e3 = H.entryOf({
  sessionStats: { openStep: { turn: 1, step: 2, startTime: 1, firstTokenTime: null }, pendingCalls: {}, decodeMs: 0, decodeTokens: 2000, ttftMs: 8000, ttftSteps: 0 },
})
check('A4 decodeMs=0 / ttftSteps=0 不产字段（除零/脏值不炸）', e3.decode === undefined && e3.ttft === undefined, JSON.stringify({ decode: e3.decode, ttft: e3.ttft }))

/* ── B 客户端 readStatePayload：decode 速度优先于总量差 EMA ─────── */
const realNow = Date.now
let now = 1_000_000
Date.now = () => now

// 第一帧：带 decode 数据（真实解码速度 268 tok/s：decodeTokens=80000 decodeMs=298483）
const withDecode = (total, decodeTokens, decodeMs) => ({ sessions: { s: { total, decode: decodeTokens > 0 ? { tokens: decodeTokens, ms: decodeMs } : undefined, title: 'x' } } })
const m1 = readStatePayload(withDecode(134680179, 80000, 298483))
const s1 = m1.get('s')
check('B1 decode 速度 = decodeTokens ÷ (decodeMs/1000) 四舍五入（268 tok/s，不是含缓存的虚高值）',
  s1 && s1.decodeRate > 267 && s1.decodeRate < 269 && s1.spdRate === Math.round(s1.decodeRate),
  JSON.stringify({ decodeRate: s1 && s1.decodeRate, spdRate: s1 && s1.spdRate, spd: s1 && s1.spd }))
check('B2 有 decode 时 spdRate 跟着 decode 走（不显示总量差虚高值）',
  s1 && s1.spdRate > 200 && s1.spdRate < 300, 'spdRate=' + (s1 && s1.spdRate))

// 下一帧 total 暴涨（像缓存读），但 decode 不变 → 速度不应被总量差带飞
now += 8000
const m2 = readStatePayload(withDecode(134680179 + 900000, 80000, 298483))
const s2 = m2.get('s')
check('B3 total 暴涨 900k（含缓存读）但 decode 不变 → 速度仍 ~268，不被带飞到 1 万+',
  s2 && s2.spdRate === s1.spdRate, 'spdRate ' + (s1 && s1.spdRate) + ' → ' + (s2 && s2.spdRate))

// decodeTokens 增长 → 速度跟着变（真实增量）
now += 8000
const m3 = readStatePayload(withDecode(134680179 + 900000, 80000 + 4000, 298483 + 16000))
const s3 = m3.get('s')
check('B4 decode 自身增长（+4000 tok / +16s）→ 速度反映 250 tok/s 区间',
  s3 && s3.spdRate > 200 && s3.spdRate < 300, 'spdRate=' + (s3 && s3.spdRate))

// 没有 decode 数据的旧宿主 → 回退到总量差算法（不回归）
now += 8000
const mOld = readStatePayload({ sessions: { old: { total: 1000, title: 'x' } } })
now += 8000
const mOld2 = readStatePayload({ sessions: { old: { total: 1800, title: 'x' } } })
check('B5 无 decode（旧宿主）回退总量差：1000→1800 / 8s = 100 tok/s',
  mOld2.get('old') && mOld2.get('old').spdRate === 100 && mOld2.get('old').decodeRate === null,
  JSON.stringify({ spdRate: mOld2.get('old') && mOld2.get('old').spdRate, decodeRate: mOld2.get('old') && mOld2.get('old').decodeRate }))

// 指纹：decode 变了必须算变了（否则 React bail out 数字停旧值）
const fpA = readStatePayload(withDecode(5000, 100000, 400000), { noSpeed: true })
const fpB = readStatePayload(withDecode(5000, 110000, 420000), { noSpeed: true })
check('B6 只改 decode → sameStateMap 认得是变了', T.sameStateMap(fpA, fpB) === false, '')
check('B7 两帧完全一样的 decode → sameStateMap 认得是同一份', T.sameStateMap(fpA, readStatePayload(withDecode(5000, 100000, 400000), { noSpeed: true })) === true, '')

Date.now = realNow

/* ── C 浏览器渲染：真实指标读 decode 速度 + ttft 均值回退 ──────── */
const PORT = Number(process.env.R254_PORT || 9477)
const NOW = Date.now()
const ids = ['A1', 'B1']
const byId = {
  A1: { id: 'A1', title: 'R254 在跑主会话', cwd: 'D:/r254/a1', updatedAt: NOW - 2 * 60000, blank: false, origin: 'user' },
  B1: { id: 'B1', title: 'R254 空闲 B1', cwd: 'D:/r254/b1', updatedAt: NOW - 12 * 60000, blank: false, origin: 'user' },
}
const stateSessions = {
  A1: {
    total: 134680179, failed: false, spd: 4, spdRate: 268, turnOpen: true,
    decode: { tokens: 80000, ms: 298483 },
    ttft: { ms: 84000, steps: 10 },
    step: { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 },
    cwd: byId.A1.cwd, title: byId.A1.title, model: { provider: 'anthropic', model: 'claude' },
    ctx: null, todos: null, events: null, verify: null,
  },
  B1: { total: 800, failed: false, phase: 'idle', cwd: byId.B1.cwd, title: byId.B1.title, model: null, ctx: null, todos: null, events: null, verify: null },
}
const BASE_LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }
const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
let ctx, page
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
        window.__set(arg.ids, arg.byId, new Map([['A1', { running: true }]]))
      }, { ls: BASE_LS, ids, byId, status: [] })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  const snap = () => page.evaluate(() => {
    const foot = document.querySelector('.dsh-pitwall-foot')
    const bar = document.querySelector('[data-r253-runbar]')
    const metrics = bar ? Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()])) : null
    const firstEl = bar ? bar.querySelector('[data-r253-k="first"]') : null
    return {
      inFoot: !!(foot && bar && foot.contains(bar)),
      aria: bar ? bar.getAttribute('aria-label') || '' : '',
      firstTitle: firstEl ? firstEl.getAttribute('title') || '' : '',
      speed: bar ? bar.getAttribute('data-run-speed') : null,
      ttft: bar ? bar.getAttribute('data-run-ttft') : null,
      total: bar ? bar.getAttribute('data-run-total') : null,
      metrics,
      barText: bar ? bar.textContent.replace(/\s+/g, ' ').trim() : '',
    }
  })
  // 首轮 /state 未落地时指标带先处于「等待首字…」；等真实指标与回退首字渲染完成再断言，超时不抛、由原 check 报出。
  await page.waitForFunction(() => {
    const foot = document.querySelector('.dsh-pitwall-foot')
    const bar = document.querySelector('[data-r253-runbar]')
    if (!foot || !bar || !foot.contains(bar)) return false
    const m = Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()]))
    const firstEl = bar.querySelector('[data-r253-k="first"]')
    const firstTitle = firstEl ? firstEl.getAttribute('title') || '' : ''
    return bar.getAttribute('data-run-speed') === '268' && typeof m.speed === 'string' && m.speed.includes('268') && m.speed.includes('tok/s')
      && /^≈8\.4s$/.test(m.first || '') && (bar.getAttribute('aria-label') || '').includes('平均首字')
      && firstTitle.includes('平均首字') && firstTitle.includes('8.4s')
      && bar.getAttribute('data-run-total') === '134680979' && typeof m.total === 'string' && /M/.test(m.total)
  }, null, { timeout: 10000, polling: 100 }).catch(() => {})
  let s = await snap()
  check('C1 指标并入底栏一行（inFoot=true），速度用 decode ≈268 tok/s（不显示 total 差虚高）',
    s.inFoot === true && s.speed === '268' && s.metrics && s.metrics.speed.includes('268') && s.metrics.speed.includes('tok/s'),
    JSON.stringify({ inFoot: s.inFoot, speed: s.speed, metrics: s.metrics }))
  // R255：可见层去掉「首字」文字标签改计时器图标，全称与「平均」仍须由悬停 title 与读屏 aria 给出。
  check('C2 首字 firstTokenAt=0 → 回退历史均值：可见 ≈8.4s，title 与 aria 标「平均首字」',
    s.metrics && /^≈8\.4s$/.test(s.metrics.first) && s.aria.includes('平均首字') && s.firstTitle.includes('平均首字') && s.firstTitle.includes('8.4s'),
    JSON.stringify({ first: s.metrics && s.metrics.first, firstTitle: s.firstTitle, aria: s.aria.slice(0, 160) }))
  check('C3 默认汇总态总 token = 所有可见会话 total 之和（A1 134680179 + 空闲 B1 800 = 134680979），可见仍 134.7M',
    s.total === '134680979' && s.metrics && /M/.test(s.metrics.total), JSON.stringify({ total: s.total, metric: s.metrics && s.metrics.total }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  check('C4 点 Σ 进单条 A1：总 token 回到该会话自身累计 134680179（134.7M），速度/首字口径不变',
    s.total === '134680179' && s.metrics && /M/.test(s.metrics.total) && s.metrics.speed.includes('268') && /^≈8\.4s$/.test(s.metrics.first),
    JSON.stringify({ total: s.total, metrics: s.metrics }))
  check('C5 全程无 pageerror', pageErrors.length === 0, JSON.stringify(pageErrors))
  console.log('\nR254 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
