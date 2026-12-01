// 「孩子在等」的等待时长必须发得出去，而且不能报错源（第 120 轮）
//
// 可观测十二审的实测：
//   「孩子在等 45 分钟的父行：状态词『待处理』、副标题只有『1 等』、
//    没有『等了45m』、没有 data-waited；
//    同夹具『自己在等 45 分钟』的行有『等了45m』+ data-waited=1。」
//
// 他还警告过修法：
//   「而且不能只换判据：row.waitMs 是父行自己的闲置时长。
//    我造了『孩子只等 5 分钟、父行闲 45 分钟』的行 —— 直接换 eff 就会报出一个 45m 的假时长。
//    得先补 groupWaitMs。」
//
// 这条测试守两个方向：
//   A：孩子在等 45m / 父行闲 5m   → 必须报 45m（发得出去）
//   B：孩子等 15m / 父行闲 45m   → 必须报 15m（不是 45m，源没搞错）
//
// ⚠ waitAgeLabel 在 min < 10 时返回空串 —— 那是有意设计（10 分钟内不算「晾着」），
// 所以 B 用 15 分钟而不是 5 分钟。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8976
const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// ⚠ 不能在 Node 侧构造带 getter/function 的对象再传进去（Playwright 序列化会炸）。
// 传一个标记，在页面内造。

async function shoot(browser, port, cfg) {
  const server = await startServer(port, { sessions: cfg.sessions })
  const { ctx, page } = await openBoard({
    browser, port, settle: 2400, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const byId = {}
        byId[arg.parent] = {
          id: arg.parent, title: arg.title, cwd: 'D:/x',
          updatedAt: now - arg.parentAgeMin * 60000, blank: false, origin: 'user',
        }
        byId.kf = {
          id: 'kf', parentId: arg.parent, title: 'kf', cwd: 'D:/x',
          updatedAt: now - arg.kidAgeMin * 60000, blank: false, origin: 'subagent',
        }
        // 在页面内构造 pendingInteraction（带 getter 的对象过不了 evaluate 序列化）
        const kidState = {
          pendingInteraction: {
            kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: 'x' },
            get answerable() { return true }, answer() { return Promise.resolve() },
          },
        }
        const st = new Map([['kf', kidState]])
        window.__set([arg.parent, 'kf'], byId, st)
      }, cfg)
    },
  })
  await page.waitForTimeout(2600)
  const r = await page.evaluate(() => {
    const row = document.querySelector('.dsh-pitwall-row')
    return {
      phase: row ? row.getAttribute('data-phase') : null,
      waited: row ? row.getAttribute('data-waited') : null,
      sub: row ? (row.querySelector('[class*="-sub"]') || {}).textContent : null,
    }
  })
  await ctx.close()
  server.close()
  return r
}

const browser = await launch()

// A：孩子在等 45 分钟，父行 5 分钟前动过 → 必须报 45m
const A = await shoot(browser, PORT, {
  parent: 'FA', title: 'FA-孩子在等45分', parentAgeMin: 5, kidAgeMin: 45,
  sessions: { FA: mk(), kf: mk() },
})
console.log('=== A：孩子在等 45m / 父行闲 5m ===')
console.log('  ' + JSON.stringify(A))
check('A 行算 wait 档', A.phase === 'wait', String(A.phase))
check('**A 副标题里有「等了45m」**（原来只有「1 等」）',
  typeof A.sub === 'string' && A.sub.indexOf('等了45m') >= 0, String(A.sub))
check('A 有 data-waited（长等待的标记）', A.waited === '1', String(A.waited))

// B：孩子等 15 分钟，父行闲 45 分钟 → 必须报 15m（不是 45m）
const B = await shoot(browser, PORT + 1, {
  parent: 'FB', title: 'FB-孩子等15分父闲45分', parentAgeMin: 45, kidAgeMin: 15,
  sessions: { FB: mk(), kf: mk() },
})
console.log('')
console.log('=== B：孩子等 15m / 父行闲 45m ===')
console.log('  ' + JSON.stringify(B))
check('**B 报的是孩子的 15m，不是父行的 45m**（假时长的另一个方向）',
  typeof B.sub === 'string' && B.sub.indexOf('等了15m') >= 0 && B.sub.indexOf('45m') < 0, String(B.sub))

await browser.close()

console.log('')
console.log(failed === 0
  ? '「孩子在等」的时长：发得出去、且源没搞错 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
