// R264 — 在跑但尚无 token/首字时显示「等待首字…」（独占端口 9507）
// 先生截图：新起的在跑会话 projection 还是 total=0/decode=0/ttft=0，底栏显示 — — 0 像坏了。
// 修法：只有 total=0 且 speed/ttft 均无数据时才显示等待文案；有子智能体仍显示子数；
// 数据一出现立即恢复速度/首字/总 token；有 total 但速度未测出时仍显示真实指标（不误判等待）。
import fs from 'node:fs'
import path from 'node:path'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R264_PORT || 9507)
const SHOT_DIR = process.env.R264_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r264-shots')
const NOW = Date.now()
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const ids = ['A1', 'C1', 'B1']
const byId = {
  A1: { id: 'A1', title: 'R264 刚起步在跑', cwd: 'D:/r264/a1', updatedAt: NOW - 2 * 60000, blank: false, origin: 'user' },
  C1: { id: 'C1', title: 'R264 子智能体', cwd: 'D:/r264/a1', updatedAt: NOW - 1 * 60000, blank: false, origin: 'subagent', parentId: 'A1' },
  B1: { id: 'B1', title: 'R264 动态', cwd: 'D:/r264/b1', updatedAt: NOW - 20 * 60000, blank: false, origin: 'user' },
}
const statusSeed = [['A1', { running: true }], ['C1', { running: true }]]
const stateSessions = {
  A1: { total: 0, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A1.cwd, title: byId.A1.title, model: null, ctx: null, todos: null, events: null, verify: null, spd: 0, spdRate: 0, turnOpen: true, step: { turn: 1, step: 1, startedAt: NOW - 2000, firstTokenAt: 0 } },
  C1: { total: 0, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.C1.cwd, title: byId.C1.title, model: null, ctx: null, todos: null, events: null, verify: null },
  B1: { total: 800, failed: 0, phase: 'idle', waitMs: 20 * 60000, cwd: byId.B1.cwd, title: byId.B1.title, model: null, ctx: null, todos: null, events: null, verify: null },
}
const LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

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
      }, { ls: LS, ids, byId, status: statusSeed })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text())) })
  await page.waitForTimeout(700)

  const snap = () => page.evaluate(() => {
    const foot = document.querySelector('.dsh-pitwall-foot')
    const bar = document.querySelector('[data-r253-runbar]')
    const metrics = bar ? Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()])) : null
    return {
      footH: foot ? +foot.getBoundingClientRect().height.toFixed(1) : null,
      footText: foot ? foot.textContent.replace(/\s+/g, ' ').trim() : '',
      bar: bar ? {
        id: bar.getAttribute('data-run-id'), wait: bar.getAttribute('data-run-wait'), sub: bar.getAttribute('data-run-sub'),
        speed: bar.getAttribute('data-run-speed'), ttft: bar.getAttribute('data-run-ttft'), total: bar.getAttribute('data-run-total'),
        text: bar.textContent.replace(/\s+/g, ' ').trim(), aria: bar.getAttribute('aria-label') || '', metrics,
        icons: bar.querySelectorAll('svg').length, overflow: bar.scrollWidth - bar.clientWidth,
      } : null,
    }
  })

  // 默认汇总态：A1 自身在跑但完全没数据 → 首字位沿用「等待首字…」，子 1（C1 在跑）进合计，速度 —，总 token 含可见空闲 B1 800。
  await page.waitForFunction(() => {
    const bar = document.querySelector('[data-r253-runbar]')
    const pager = document.querySelector('[data-run-pager]')
    if (!bar || !pager || bar.getAttribute('data-run-view') !== 'sum') return false
    const m = Object.fromEntries(Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => [el.getAttribute('data-r253-k'), el.textContent.trim()]))
    return m.sub === '1' && m.speed === '—' && m.first === '等待首字…' && m.total === '800'
  }, null, { timeout: 10000, polling: 100 }).catch(() => {})
  let s = await snap()
  check('0 默认汇总态：子 1 / 速度 — / 平均首字「等待首字…」/ 总 token 800（含空闲 B1）；页码 Σ，不落单条 waiting 形态',
    s.bar && s.bar.wait === '1' && s.bar.text.includes('等待首字…')
      && Object.keys(s.bar.metrics).join(',') === 'sub,speed,first,total'
      && s.bar.metrics.sub === '1' && s.bar.metrics.speed === '—'
      && s.bar.metrics.first === '等待首字…' && s.bar.metrics.total === '800'
      && s.bar.aria.includes('在跑指标汇总') && s.bar.aria.includes('等待首字…')
      && s.footH === 24,
    JSON.stringify({ bar: s.bar, footH: s.footH }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(400)
  s = await snap()
  check('1 在跑但 total=0、无 decode/ttft：不显示 — — 0，显示「等待首字…」；子智能体 1 仍显示',
    s.bar && s.bar.wait === '1' && s.bar.id === 'A1' && s.bar.text.includes('等待首字…')
      && Object.keys(s.bar.metrics).join(',') === 'sub' && s.bar.metrics.sub.includes('1')
      && !s.bar.text.includes('0 tok/s') && !s.bar.text.includes('—') && s.bar.overflow <= 0 && s.footH === 24,
    JSON.stringify({ bar: s.bar, footH: s.footH }))
  check('2 等待态 aria 明确说明：当前在跑会话 + 子智能体 1（1 在跑）+ 等待首字…，不再念速度 —/总 token 0',
    s.bar && s.bar.aria.includes('R264 刚起步在跑') && s.bar.aria.includes('子智能体 1（1 在跑）')
      && s.bar.aria.includes('等待首字…') && !s.bar.aria.includes('速度 —') && !s.bar.aria.includes('总 token 0'),
    JSON.stringify(s.bar && s.bar.aria))
  await page.screenshot({ path: path.join(SHOT_DIR, '01-waiting.png') })

  // 数据到达：total 5000、decode 1000/4s=250 tok/s、历史首字 8000ms/2=4.0s
  stateSessions.A1.total = 5000
  stateSessions.A1.decode = { tokens: 1000, ms: 4000 }
  stateSessions.A1.ttft = { ms: 8000, steps: 2 }
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(1000)
  s = await snap()
  check('3 数据到达后恢复四枚指标：子1 / 250 tok/s / ≈4.0s / 5k，等待态消失',
    s.bar && s.bar.wait === null && s.bar.id === 'A1' && s.bar.text.includes('等待首字…') === false
      && s.bar.speed === '250' && s.bar.total === '5000' && Object.keys(s.bar.metrics).join(',') === 'sub,speed,first,total'
      && s.bar.metrics.speed.includes('250tok/s') && s.bar.metrics.first.includes('≈4.0s')
      && s.bar.metrics.total.includes('5k') && s.bar.aria.includes('速度 250 tok/s')
      && s.bar.aria.includes('≈4.0s') && s.bar.aria.includes('总 token 5k'),
    JSON.stringify({ bar: s.bar }))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-data.png') })

  // 只有 total、还没有 decode/ttft：不能误判成等待；应显示真实总 token + 速度/首字占位
  stateSessions.A1.decode = undefined
  stateSessions.A1.ttft = undefined
  stateSessions.A1.total = 6000
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(1000)
  s = await snap()
  check('4 只有 total=6000、无 decode/ttft：不误判等待，仍显示指标（总 6k、首字 —，速度可走总量差回退）',
    s.bar && s.bar.wait === null && s.bar.total === '6000' && Object.keys(s.bar.metrics).join(',') === 'sub,speed,first,total'
      && s.bar.metrics.total.includes('6k') && s.bar.metrics.first.includes('—'),
    JSON.stringify({ bar: s.bar }))

  const realErrors = consoleErrors.filter((s) => s.indexOf('unique "key" prop') < 0)
  check('5 全程 0 pageerror、0 未捕获 console.error',
    pageErrors.length === 0 && realErrors.length === 0,
    JSON.stringify({ pageErrors, consoleErrors: realErrors }))
  console.log('\nR264 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
