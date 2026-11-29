// 本轮对标评审的独立探针：只量「屏幕上真的看得见什么」，不判定。
import { startServer, launch, openBoard } from '../test/harness.mjs'

const PORT = Number(process.env.PROBE_PORT || 8861)
const P = 'dsh-pitwall'
const now = Date.now()

const payload = {
  totals: {},
  sessions: {
    'w-approve': {
      total: 41234, ctx: { window: 128000, pressure: 117000 },
      todos: { done: 2, total: 6, current: '给 login.test.js 补 3 个用例' },
      verify: { lastEnd: 'completed', toolErrors: 1, toolTotal: 7, lastToolError: 'ENOENT' },
      events: [{ t: now - 600000, kind: 'tool', text: '跑 pwsh' }, { t: now - 500000, kind: 'error', text: '工具报错 ENOENT' }],
      cwd: 'D:/work/app', git: { branch: 'feature/auth' },
    },
    'w-question': {
      total: 8000, ctx: { window: 128000, pressure: 30000 },
      todos: { done: 1, total: 3, current: '合并周报' },
      verify: { lastEnd: 'completed', toolErrors: 0, toolTotal: 2 },
      cwd: 'D:/work/app', git: null,
    },
    'w-reason': {
      total: 6000, ctx: null,
      verify: { lastEnd: 'completed', toolErrors: 0, toolTotal: 1 },
      cwd: 'D:/work/app', git: null,
    },
    'r-run': {
      total: 15600, ctx: { window: 128000, pressure: 61000 },
      todos: { done: 1, total: 4, current: '改 auth 路由的 401 分支' },
      git: { worktree: 'auth-fix', branch: 'fix/auth-401' }, cwd: 'D:/work/app',
      tools: { count: 2, since: now - 130000 }, turnOpen: true,
      step: { turn: 4, step: 2, startedAt: now - 140000, firstTokenAt: now - 120000 },
    },
    'd-done': { total: 88210, ctx: { window: 128000, pressure: 40000 }, cwd: 'D:/work/app', git: { branch: 'chore/deps' } },
  },
}

const byId = {
  'w-approve': { id: 'w-approve', title: '加单测', cwd: 'D:/work/app', updatedAt: now - 7200000, origin: 'user' },
  'w-question': { id: 'w-question', title: '合并周报', cwd: 'D:/work/app', updatedAt: now - 1200000, origin: 'user' },
  'w-reason': { id: 'w-reason', title: '删包', cwd: 'D:/work/app', updatedAt: now - 900000, origin: 'user' },
  'r-run': { id: 'r-run', title: '改登录页', cwd: 'D:/work/app', updatedAt: now - 30000, origin: 'user' },
  'd-done': { id: 'd-done', title: '查依赖', cwd: 'D:/work/app', updatedAt: now - 360000, origin: 'user' },
  c1: { id: 'c1', title: '子一', cwd: 'D:/work/app', updatedAt: now - 60000, origin: 'subagent', parentId: 'r-run' },
  c2: { id: 'c2', title: '子二', cwd: 'D:/work/app', updatedAt: now - 61000, origin: 'subagent', parentId: 'r-run' },
  c3: { id: 'c3', title: '子三', cwd: 'D:/work/app', updatedAt: now - 62000, origin: 'subagent', parentId: 'r-run', failed: true },
}

const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1600, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((seed) => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'full')
      localStorage.setItem('dsh-pitwall:skin', 'none')
      localStorage.setItem('dsh-pitwall:fx', 'off')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__current = 'r-run'
      const mkPI = (obj) => Object.assign({
        get answerable() { return true },
        answer() { return Promise.resolve() },
      }, obj)
      const status = new Map([
        ['w-approve', { pendingInteraction: mkPI({
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
        }) }],
        ['w-question', { pendingInteraction: mkPI({
          kind: 'question', key: 'k2',
          questions: [{ question: '把 24 个目录里的周报合并成一页，并且按七个巡维中心分开统计，再发给我看一下可以吗' }],
        }) }],
        ['w-reason', { pendingInteraction: mkPI({
          kind: 'approval', key: 'k3', toolName: 'Write',
          reason: '这个文件覆盖的是线上正在被读取的会话日志，确认要现在改写它吗',
        }) }],
        ['r-run', { running: true }],
        ['d-done', { completionUnread: true }],
        ['c1', { running: true }],
        ['c2', { running: true }],
        ['c3', { failed: true }],
      ])
      window.__set(seed.ids, seed.byId, status)
    }, { ids: Object.keys(byId), byId })
  },
})

const out = await page.evaluate((P) => {
  const q = (s, r) => Array.from((r || document).querySelectorAll(s))
  const rows = q('.' + P + '-row').map((el) => {
    const sub = el.querySelector('.' + P + '-sub')
    const ttl = el.querySelector('.' + P + '-ttl')
    const clientW = sub ? Math.round(sub.clientWidth) : 0
    const scrollW = sub ? Math.round(sub.scrollWidth) : 0
    return {
      phase: el.getAttribute('data-phase'),
      h: Math.round(el.getBoundingClientRect().height),
      title: ttl ? ttl.textContent : '',
      subClient: clientW,
      subScroll: scrollW,
      clipped: scrollW > clientW + 1,
      lost: Math.max(0, scrollW - clientW),
      segs: sub ? sub.children.length : 0,
      subText: sub ? sub.textContent : '',
      subTitleAttr: sub ? (sub.getAttribute('title') || '') : '',
      aria: el.getAttribute('aria-label') || '',
      buttons: q('button', el).map((b) => (b.textContent || '').trim() + '|' + (b.getAttribute('title') || '')),
      toneParts: sub ? Array.from(sub.querySelectorAll('b[data-tone]')).map((b) => b.getAttribute('data-tone') + ':' + b.textContent) : [],
    }
  })
  const card = document.querySelector('.' + P + '-card')
  return { rows, cardW: card ? Math.round(card.getBoundingClientRect().width) : 0 }
}, P)

console.log('cardW', out.cardW)
for (const r of out.rows) {
  console.log('---', r.phase, r.h + 'px', 'sub', r.subClient + '/' + r.subScroll, r.clipped ? '⚠ 裁 ' + r.lost + 'px' : '✓ 完整')
  console.log('   sub :', r.subText)
  console.log('   segs:', r.segs, '| tone:', r.toneParts.join(' ; '))
  console.log('   btn :', r.buttons.join(' | ') || '(无)')
  console.log('   titleAttr:', r.subTitleAttr.slice(0, 80))
  console.log('   aria:', r.aria.slice(0, 140))
}
console.log('\n被裁行数:', out.rows.filter((r) => r.clipped).length, '/', out.rows.length)

await ctx.close()
await browser.close()
server.close()
