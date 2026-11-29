// 「最近事件」上屏的断言：真浏览器 + 假宿主，锁住三件事。
//
// 为什么必须单独有这一组（2026-11-30 的血泪）：
// 第 10~13 轮我连改四轮都没让事件显示出来，每轮「22 组 347 条全绿」。
// 第 14 轮才查明根因是**测试桩喂错地方**：
//   test/fixtures/boot-flip.js 的 __set 只设 sessions 和 status，
//   它不设 stateMap —— 而 buildRows 的 state 来自 stateMap（client.js 从 /state 拿的）。
//   唯一的入口是 harness.mjs 的 startServer(port, payload)：payload 会原样返回。
// 这组测试就用那条路，并且锁住「插在 if 外面」这个第 14 轮才修好的位置错误：
//   当时 `if (lastEvent !== '') subParts.push(...)` 被插在
//   `if (row.phase === 'wait' && baseTag !== '') {` 的花括号里面，
//   只有「待批准」的行才显示事件，run/idle 永远不显示。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8979

const now = Date.now()
const t0 = now - 3600000

// 关键：events 放在 payload.sessions 里（→ stateMap），不是 __set（→ sessions/status）
const server = await startServer(PORT, {
  sessions: {
    ev1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: { lastEnd: 'completed', toolErrors: 1, toolTotal: 5, lastToolError: 'ENOENT' },
      events: [
        { t: t0, kind: 'tool', text: '跑 pwsh' },
        { t: t0 + 120000, kind: 'error', text: '工具报错 ENOENT' },
        { t: t0 + 180000, kind: 'end', text: '这轮 completed' },
      ],
      git: null, cwd: 'D:/x/a', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    ne1: {
      total: 8000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/b', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})

const browser = await launch()
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

try {
  const errs = []
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1800, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      p.on('pageerror', (e) => errs.push(e.name + ': ' + e.message))
      await p.evaluate(() => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', 'full')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const n = Date.now()
        window.__set(['ev1', 'ne1'], {
          ev1: { id: 'ev1', title: '有事件的', cwd: 'D:/x/a', updatedAt: n, blank: false, origin: 'user' },
          ne1: { id: 'ne1', title: '没事件的', cwd: 'D:/x/b', updatedAt: n - 3000, blank: false, origin: 'user' },
        }, new Map([['ev1', { running: true }], ['ne1', { running: true }]]))
      })
    },
  })

  await page.waitForTimeout(1500)

  const rows = await page.evaluate(() => [...document.querySelectorAll('.dsh-pitwall-row')].map((r) => ({
    title: (r.querySelector('.dsh-pitwall-ttl') || {}).textContent || '',
    sub: (r.querySelector('.dsh-pitwall-sub') || {}).textContent || '',
  })))
  console.log('实测副标题: ' + JSON.stringify(rows))

  const withEv = rows.find((x) => x.title === '有事件的')
  const noEv = rows.find((x) => x.title === '没事件的')

  // ① 最近事件真的上了副标题（带 HH:MM 时间戳）
  check('有事件的行：副标题含带时间戳的最近事件',
    !!withEv && /\d{2}:\d{2}\s+这轮 completed/.test(withEv.sub),
    withEv ? withEv.sub : '没有那一行')

  // ② 而且这条必须出现在 run 行上 —— 第 14 轮那个 bug 就是拿它锁住的：
  //    当时 push 被插在 wait 分支里，run 行永远不显示。
  check('run 行也能显示（不是只在「待批准」行）',
    !!withEv && withEv.sub.indexOf('这轮 completed') >= 0,
    withEv ? withEv.sub : '没有那一行')

  // ③ 没有事件的行不受影响（不能凭空冒出「1970 年」之类）
  check('没事件的行：副标题干净',
    !!noEv && noEv.sub.indexOf('completed') < 0 && noEv.sub.indexOf(':') < 0,
    noEv ? noEv.sub : '没有那一行')

  // ④ 页面不能有未捕获异常
  check('无 pageerror', errs.length === 0, errs.length ? JSON.stringify(errs) : '干净')

  await ctx.close()
} finally {
  await browser.close()
  server.close()
}

console.log(failed === 0 ? '\n最近事件上屏全部正确 ✅' : `\n有 ${failed} 项不对`)
process.exit(failed === 0 ? 0 : 1)
