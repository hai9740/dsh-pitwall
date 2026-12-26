/**
 * 对标评审实测探针（不属于 22 组回归，tools/test-all.mjs 不会跑它）。
 *
 * 做三件事，全部用 test/harness.mjs 的真浏览器夹具：
 *   1. 把「wait / done / run / idle(+fail)」五行挂起来，逐行量 DOM：标签、副标题、
 *      行内可交互元素数（暂停/停止/批准/日志是否存在，靠这个数说话）；
 *   2. 量全局面：右键菜单项、表头菜单项、快捷键表、筛选片、底栏、CSV 导出、网络方法；
 *   3. 用模块导出的 __test 量阈值（卡住判定 / 验证车道 / 等我类型 / 排序）与静置开销。
 *
 *   node test/bench-review.mjs            # 动效 full
 *   PITWALL_FX=off node test/bench-review.mjs
 * → test/bench-review.out.json
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.PITWALL_PROBE_PORT || 8831)
const FX = process.env.PITWALL_FX || 'full'
const HERE = // ⚠ fileURLToPath，不是 pathname（第 86 轮，工程八审）
fileURLToPath(new URL('.', import.meta.url))
const P = 'dsh-pitwall'
const NOW = Date.now()
const out = { at: new Date().toISOString(), fx: FX, rows: [], rowMenu: [], headMenu: [], keys: [], filters: [], foot: '', net: [], opened: [], csvHead: '', perf: {}, unit: {}, controlHits: {}, errors: [] }

const payload = {
  totals: {},
  sessions: {
    's-wait': {
      total: 41234,
      ctx: { window: 128000, pressure: 117000, surface: 7200 },
      todos: { done: 2, total: 6, current: '给 login.test.js 补 3 个用例' },
      goal: { objective: '把登录模块覆盖率提到 80%', phase: 'doing' },
      model: { provider: 'deepseek', model: 'deepseek-v4.1-flash' },
      verify: { lastEnd: 'completed', toolErrors: 1, toolTotal: 7, lastToolError: 'ENOENT' },
      git: { branch: 'feature/auth' },
      cwd: 'D:/work/app',
    },
    's-done': {
      total: 88210,
      last: { turn: 12, step: 3, buckets: { outputTokens: 900 } },
      ctx: { window: 128000, pressure: 40000, surface: 5000 },
      todos: { done: 3, total: 3 },
      verify: { lastEnd: 'completed', toolErrors: 0, toolTotal: 9 },
      git: { branch: 'chore/deps' },
      cwd: 'D:/work/app',
    },
    's-run': {
      total: 15600,
      ctx: { window: 128000, pressure: 61000, surface: 3000 },
      todos: { done: 1, total: 4, current: '改 auth 路由的 401 分支' },
      goal: { objective: '修复登录页 401 跳转', phase: 'doing' },
      git: { worktree: 'auth-fix', branch: 'fix/auth-401' },
      cwd: 'D:/work/app',
      tools: { count: 2, since: NOW - 130000 },
      turnOpen: true,
      step: { turn: 4, step: 2, startedAt: NOW - 140000, firstTokenAt: NOW - 120000 },
    },
    's-idle': {
      total: 3200,
      ctx: { window: 128000, pressure: 12000, surface: 800 },
      git: { branch: 'main' },
      cwd: 'D:/work/app',
    },
    's-fail': {
      total: 26000,
      ctx: { window: 128000, pressure: 88000, surface: 4000 },
      todos: { done: 1, total: 3, current: '跑 e2e 冒烟' },
      verify: { lastEnd: 'interrupted', toolErrors: 3, toolTotal: 6, lastToolError: 'ETIMEDOUT' },
      git: { branch: 'test/e2e' },
      cwd: 'D:/work/app',
      failed: true,
    },
  },
}
const byId = {
  's-wait': { id: 's-wait', title: '加单测', cwd: 'D:/work/app', updatedAt: NOW - 7200000, origin: 'user' },
  's-done': { id: 's-done', title: '查依赖', cwd: 'D:/work/app', updatedAt: NOW - 360000, origin: 'user' },
  's-run': { id: 's-run', title: '改登录页', cwd: 'D:/work/app', updatedAt: NOW - 30000, origin: 'user' },
  's-idle': { id: 's-idle', title: '写文档', cwd: 'D:/work/app', updatedAt: NOW - 10800000, origin: 'user' },
  's-fail': { id: 's-fail', title: '跑冒烟', cwd: 'D:/work/app', updatedAt: NOW - 1500000, origin: 'user' },
}
const status = {
  's-wait': { pendingInteraction: { kind: 'approval' } },
  's-done': { completionUnread: true },
  's-run': { running: true },
  's-idle': {},
  's-fail': {},
}

const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1500,
  beforeMount: async (p) => {
    p.on('request', (r) => {
      try { out.net.push(r.method() + ' ' + new URL(r.url()).pathname) } catch (_) { out.net.push(r.method() + ' ?') }
    })
    p.on('pageerror', (e) => out.errors.push(String(e && e.message ? e.message : e)))
    await p.evaluate((seed) => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:fx', seed.fx)
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 10 }))
      window.__current = 's-run'
      window.__set(seed.ids, seed.byId, new Map(Object.entries(seed.status)))
    }, { ids: Object.keys(byId), byId, status, fx: FX })
  },
})

// 1. 逐行 DOM
const dom = await page.evaluate((P) => {
  const q = (s, r) => Array.from((r || document).querySelectorAll(s))
  const txt = (el) => (el === null || el === undefined ? '' : (el.textContent || '').trim())
  const rows = q('.' + P + '-row').map((el) => ({
    phase: el.getAttribute('data-phase'),
    narrow: el.getAttribute('data-narrow'),
    compact: el.getAttribute('data-compact'),
    height: Math.round(el.getBoundingClientRect().height),
    title: txt(el.querySelector('.' + P + '-ttl')),
    sub: txt(el.querySelector('.' + P + '-sub')),
    aria: el.getAttribute('aria-label'),
    innerInteractive: q('button, a, input, [aria-haspopup]', el).length,
    innerRoleButton: q('[role="button"]', el).length,
    tokens: txt(el.querySelector('.' + P + '-tok')),
    ctxPill: txt(el.querySelector('.' + P + '-ctx')),
  }))
  const interactive = q('button, a, input, [role="button"]').map((el) => ({
    tag: el.tagName,
    text: txt(el).slice(0, 40),
    aria: el.getAttribute('aria-label'),
    inRow: el.closest('.' + P + '-row') !== null,
  }))
  const card = document.querySelector('.' + P + '-card') || document.body
  return {
    rows,
    interactive,
    cardText: (card.textContent || '').replace(/\s+/g, ' '),
    filters: q('.' + P + '-filters button').map((b) => txt(b)),
    foot: txt(document.querySelector('.' + P + '-foot')),
  }
}, P)
out.rows = dom.rows
out.filters = dom.filters
out.foot = dom.foot
out.rowsNestedControls = dom.rows.reduce((n, r) => n + r.innerInteractive, 0)
out.interactiveInRow = dom.interactive.filter((x) => x.inRow).length
out.interactiveTotal = dom.interactive.length
const CONTROL = ['暂停', '停止', '中断', '取消', '批准', '拒绝', '同意', '恢复', '重跑', '重试', '日志', '回放', 'trace', '详情']
for (const w of CONTROL) {
  const n = (dom.cardText + ' ' + dom.interactive.map((x) => x.text + x.aria).join(' ')).split(w).length - 1
  if (n > 0) out.controlHits[w] = n
}

// 2. 右键会话行 / 表头 / 快捷键
await page.click('.' + P + '-row[data-phase="wait"]', { button: 'right' })
await page.waitForTimeout(250)
out.rowMenu = await page.evaluate((P) => {
  const m = document.querySelector('.' + P + '-menu')
  return m === null ? null : Array.from(m.querySelectorAll('button')).map((b) => (b.textContent || '').trim())
}, P)
await page.keyboard.press('Escape')
await page.waitForTimeout(150)
await page.click('.' + P + '-head', { button: 'right' })
await page.waitForTimeout(250)
out.headMenu = await page.evaluate((P) => {
  const m = document.querySelector('.' + P + '-menu')
  return m === null ? null : Array.from(m.querySelectorAll('button')).map((b) => (b.textContent || '').trim())
}, P)
await page.keyboard.press('Escape')
await page.waitForTimeout(150)
await page.keyboard.press('?')
await page.waitForTimeout(250)
out.keys = await page.evaluate((P) => {
  const box = document.querySelector('.' + P + '-keys')
  return box === null ? null : Array.from(box.querySelectorAll('.' + P + '-keys-row')).map((r) => {
    const kb = r.querySelector('kbd')
    return (kb === null ? '' : kb.textContent) + ' = ' + (r.querySelector('span') || {}).textContent
  })
}, P)
await page.keyboard.press('Escape')
await page.waitForTimeout(150)

// 3. 点一行是否真的切会话
await page.click('.' + P + '-row[data-phase="run"]')
await page.waitForTimeout(200)
out.opened = await page.evaluate(() => window.__opened || [])

// 4. CSV 导出
try {
  await page.click('.' + P + '-head', { button: 'right' })
  await page.waitForTimeout(200)
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 4000 }),
    page.click('.' + P + '-menu button'),
  ])
  const p = await dl.path()
  out.csvHead = p ? (await import('node:fs')).readFileSync(p, 'utf8').split('\n').slice(0, 2).join('\n') : 'no-path'
} catch (e) {
  out.csvHead = 'no-download: ' + String(e && e.message ? e.message : e).slice(0, 100)
}
await page.keyboard.press('Escape')

// 5. 静置 10 秒主线程占用（headless 软件渲染 = 最坏情况）
try {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const grab = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    const m = {}
    for (const it of metrics) m[it.name] = it.value
    return m
  }
  const m0 = await grab()
  await page.waitForTimeout(10000)
  const m1 = await grab()
  out.perf = {
    taskMsPer10s: Math.round((m1.TaskDuration - m0.TaskDuration) * 1000),
    scriptMsPer10s: Math.round((m1.ScriptDuration - m0.ScriptDuration) * 1000),
    recalcStyle10s: Math.round(m1.RecalcStyleCount - m0.RecalcStyleCount),
    layout10s: Math.round(m1.LayoutCount - m0.LayoutCount),
    jsHeapMB: Math.round((m1.JSHeapUsedSize / 1048576) * 10) / 10,
  }
} catch (e) {
  out.perf = { error: String(e && e.message ? e.message : e) }
}

// 6. 纯计算：阈值 / 验证车道 / 等我类型 / 排序
out.unit = await page.evaluate(() => {
  const mod = window.__spec.factory((id) => {
    if (id === 'react') return React
    throw new Error('req:' + id)
  })
  const T = mod.__test
  const now = 1700000000000
  const act = (s) => {
    const r = T.activityOf(s, now)
    return r.kind + (r.ms > 0 ? '/' + Math.round(r.ms / 1000) + 's' : '')
  }
  const list = {
    ids: ['a', 'b', 'c', 'd'],
    byId: {
      a: { id: 'a', title: 'a', cwd: '/w', updatedAt: now - 1000, origin: 'user' },
      b: { id: 'b', title: 'b', cwd: '/w', updatedAt: now - 9000000, origin: 'user' },
      c: { id: 'c', title: 'c', cwd: '/w', updatedAt: now - 2000, origin: 'user' },
      d: { id: 'd', title: 'd', cwd: '/w', updatedAt: now - 3000, origin: 'user' },
    },
  }
  const sm = new Map([
    ['a', { running: true }],
    ['b', { pendingInteraction: { kind: 'approval' } }],
    ['c', { completionUnread: true }],
    ['d', {}],
  ])
  const rows = T.buildRows(list, sm, true, 'a', (k) => k, new Map(), 'all', 'off', '', new Set(), null, null)
  return {
    activity: {
      tools20min: act({ tools: { count: 2, since: now - 1200000 } }),
      noFirstToken100s: act({ step: { startedAt: now - 100000, firstTokenAt: 0 }, turnOpen: true }),
      noFirstToken300s: act({ step: { startedAt: now - 300000, firstTokenAt: 0 }, turnOpen: true }),
      streaming30s: act({ step: { startedAt: now - 60000, firstTokenAt: now - 30000 }, turnOpen: true }),
      noTurn: act(null),
    },
    verdict: {
      clean: T.verdictOf({ verify: { lastEnd: 'completed' } }).kind,
      toolErr: T.verdictOf({ verify: { lastEnd: 'completed', toolErrors: 2, lastToolError: 'ENOENT' } }).kind,
      interrupted: T.verdictOf({ verify: { lastEnd: 'interrupted' } }).kind,
      maxTokens: T.verdictOf({ verify: { lastEnd: 'max-tokens' } }).kind,
      unknown: T.verdictOf({}).kind,
    },
    waitLabel: {
      approval: T.waitLabel('approval', (k) => k),
      permission: T.waitLabel('permission', (k) => k),
      question: T.waitLabel('question', (k) => k),
      unknown: T.waitLabel('permission_request', (k) => k),
    },
    // R255：不再按耗时判卡住（DSH 0.4 的 openStep.firstTokenTime 正常步骤恒 null），故无阈值可报
    stallMs: null,
    order: rows.map((r) => r.id + ':' + r.phase),
  }
})

writeFileSync(HERE + 'bench-review.out.json', JSON.stringify(out, null, 2), 'utf8')
console.log(JSON.stringify({
  fx: FX,
  rows: out.rows.map((r) => `${r.phase}(${r.height}px${r.compact ? ',compact' : ''}) | ${r.title} | ${r.sub}`),
  interactiveInRow: out.interactiveInRow,
  interactiveTotal: out.interactiveTotal,
  controlHits: out.controlHits,
  rowMenu: out.rowMenu,
  headMenu: out.headMenu,
  filters: out.filters,
  foot: out.foot,
  net: Array.from(new Set(out.net)),
  opened: out.opened,
  csvHead: out.csvHead,
  perf: out.perf,
  unit: out.unit,
  errors: out.errors,
}, null, 2))

await ctx.close()
await browser.close()
server.close()
