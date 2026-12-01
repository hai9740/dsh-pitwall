// 「孩子干完了」这件事必须发得出去（第 121 轮）
//
// 可观测十二审的原话：
//   「subCounts 里有 done 桶（L4296/4311），但副标题只渲染 等/跑/败（L5010-5012）——
//    算出来没用。『孩子完成未读』在父行上仍然零表达，
//    这才是『信息在手、发不出去』的现役一例。」
//
// 修：bits 里加「N 成」，但**只在没有 等/跑/败 时**才显示。
// 理由：副标题预算只有 30 权重，「等我」和「失败」是这条行存在的理由，
// 不能让「3 成」去抢它们的位。
//
// 这条测试守两个方向：
//   A：三个孩子全干完、父行闲着 → 必须说「3 成」（原来只剩目录，看不出活都干完了）
//   B：一个孩子在等 + 两个干完     → 只能说「1 等」，不能说「成」（不许抢预算）
import { startServer, launch, openBoard } from './harness.mjs'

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

async function shoot(port, cfg) {
  const server = await startServer(port, { sessions: cfg.sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2400, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      // ⚠ 传纯数据（kids 是数组，带 wait/run 标记），
      // pendingInteraction 带 getter 不能跨 evaluate 序列化，所以标记在页面内展开。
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
          updatedAt: now - 60000, blank: false, origin: 'user',
        }
        const st = new Map()
        arg.kids.forEach((k, i) => {
          byId[k.id] = {
            id: k.id, parentId: arg.parent, title: k.id, cwd: 'D:/x',
            updatedAt: now - (i + 2) * 60000, blank: false, origin: 'subagent',
          }
          if (k.wait === true) {
            st.set(k.id, {
              pendingInteraction: {
                kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: 'x' },
                get answerable() { return true }, answer() { return Promise.resolve() },
              },
            })
          } else if (k.run === true) {
            st.set(k.id, { running: true })
          } else {
            st.set(k.id, {})
          }
        })
        window.__set([arg.parent].concat(arg.kids.map((k) => k.id)), byId, st)
      }, { parent: cfg.parent, title: cfg.title, kids: cfg.kids })
    },
  })
  await page.waitForTimeout(2600)
  const r = await page.evaluate(() => {
    const row = document.querySelector('.dsh-pitwall-row')
    return {
      phase: row ? row.getAttribute('data-phase') : null,
      sub: row ? (row.querySelector('[class*="-sub"]') || {}).textContent : null,
    }
  })
  await ctx.close()
  await browser.close()
  server.close()
  return r
}

// A：三个孩子全干完
const A = await shoot(8975, {
  parent: 'DA', title: 'DA-孩子全干完',
  kids: [{ id: 'k1' }, { id: 'k2' }, { id: 'k3' }],
  sessions: { DA: mk(), k1: mk(), k2: mk(), k3: mk() },
})
console.log('=== A：三个孩子全干完、父行闲着 ===')
console.log('  ' + JSON.stringify(A))
check('**A 副标题里有「3 成」**（原来只剩目录，看不出活都干完了）',
  typeof A.sub === 'string' && A.sub.indexOf('3 成') >= 0, String(A.sub))

// B：一个孩子在等 + 两个干完
const B = await shoot(8974, {
  parent: 'DB', title: 'DB-一个孩子在等',
  kids: [{ id: 'k1', wait: true }, { id: 'k2' }, { id: 'k3' }],
  sessions: { DB: mk(), k1: mk(), k2: mk(), k3: mk() },
})
console.log('')
console.log('=== B：一个孩子在等 + 两个干完 ===')
console.log('  ' + JSON.stringify(B))
check('**B 只说「1 等」，不说「成」**（不许抢预算）',
  typeof B.sub === 'string' && B.sub.indexOf('1 等') >= 0 && B.sub.indexOf('成') < 0, String(B.sub))

console.log('')
console.log(failed === 0
  ? '「孩子干完了」发得出去、且不抢「等我」的预算 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
