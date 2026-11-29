/**
 * 证据截图：把用户那 4 行（wait / done / run / idle）挂起来拍一张静态图。
 * headless 是软件渲染，入场淡入会停在 opacity≈0.22，所以要先把动画停掉再拍。
 *
 *   node test/bench-shot.mjs
 *   → test/bench-shot.png
 */
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8821
const NOW = Date.now()
const payload = {
  sessions: {
    's-wait': {
      total: 41234,
      ctx: { window: 128000, pressure: 117000, surface: 7200 },
      todos: { done: 2, total: 6, current: '给 login.test.js 补 3 个用例' },
      model: { provider: 'deepseek', model: 'deepseek-v4.1-flash' },
      verify: { lastEnd: 'completed', toolErrors: 1, toolTotal: 7, lastToolError: 'ENOENT' },
      git: { branch: 'feature/auth' },
      cwd: 'D:/work/app',
    },
    's-done': {
      total: 88210,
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
  },
  totals: {},
}
const byId = {
  's-wait': { id: 's-wait', title: '加单测', cwd: 'D:/work/app', updatedAt: NOW - 7200000, origin: 'user' },
  's-done': { id: 's-done', title: '查依赖', cwd: 'D:/work/app', updatedAt: NOW - 360000, origin: 'user' },
  's-run': { id: 's-run', title: '改登录页', cwd: 'D:/work/app', updatedAt: NOW - 30000, origin: 'user' },
  's-idle': { id: 's-idle', title: '写文档', cwd: 'D:/work/app', updatedAt: NOW - 10800000, origin: 'user' },
}
const status = {
  's-wait': { pendingInteraction: { kind: 'approval' } },
  's-done': { completionUnread: true },
  's-run': { running: true },
  's-idle': {},
}

const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser,
  port: PORT,
  settle: 1500,
  beforeMount: async (p) => {
    await p.evaluate((seed) => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:fx', 'off')
      localStorage.setItem('dsh-pitwall:fx-manual', '1')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 10 }))
      window.__current = 's-run'
      window.__set(Object.keys(seed.byId), seed.byId, new Map(Object.entries(seed.status)))
    }, { byId, status })
  },
})

await page.addStyleTag({
  content: '*,*::before,*::after{animation:none!important;transition:none!important}'
    + '.dsh-pitwall-node[inert]{display:none!important}'
    + '.dsh-pitwall-node,.dsh-pitwall-shell,.dsh-pitwall-card{opacity:1!important;transform:none!important;visibility:visible!important}',
})

const shape = await page.evaluate(() => ({
  mode: document.querySelector('.dsh-pitwall-card').getAttribute('data-mode'),
  rows: Array.from(document.querySelectorAll('.dsh-pitwall-row')).map((el) => ({
    phase: el.getAttribute('data-phase'),
    narrow: el.getAttribute('data-narrow'),
    compact: el.getAttribute('data-compact'),
    h: Math.round(el.getBoundingClientRect().height),
    sub: (el.querySelector('.dsh-pitwall-sub') || {}).textContent || '',
  })),
}))
console.log(JSON.stringify(shape, null, 2))
await page.waitForTimeout(200)
await page.screenshot({ path: 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/test/bench-shot.png' })
console.log('shot ok')
await ctx.close()
await browser.close()
server.close()
