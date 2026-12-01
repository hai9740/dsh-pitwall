// 「未知」不能说成「完成」，失败孩子不能冒充「等了」（第 131 轮）
//
// 可观测十三审的实测（两条边缘错数）：
//   ① 「孩子 summary.running=true、status 无条目时，父行 data-phase=idle + 1 成，
//      而同字段的顶层会话是 run（同一字段两种读法）。」
//      —— 这正是第 39 轮我自己点名的「乐观方向的谎」，现在它上了屏：
//      `ks === undefined` 时原来无条件落进 done，等于把「不知道」说成「干完了」。
//   ② 「失败孩子被计进 groupWaitMs（client.js:4363 注释里写明是故意的）。
//      夹具：孩子A 3h 前挂了、孩子B 在等 12m → `1 等·1 败 · 等了3h`。
//      字是「等了」，数来自「败了」，读者会以为有人在等 3 小时。」
//   ③ 「孩子 updatedAt 缺失 → 回落到父行的时长。
//      夹具：父闲 45m、孩子无时间戳且在等 → `1 等 · 等了45m` + data-waited=1。
//      那个 45m 是父行的，正是你警告过的假时长，只是换了个触发条件（未知 → 借父行）。」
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
    context: { viewport: { width: 760, height: 620 }, deviceScaleFactor: 1 },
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
        const st = new Map()
        for (const k of arg.kids) {
          byId[k.id] = {
            id: k.id, parentId: arg.parent, title: k.id, cwd: 'D:/x',
            updatedAt: k.ageMin === null ? undefined : now - k.ageMin * 60000,
            blank: false, origin: 'subagent',
          }
          if (k.kind === 'wait') {
            st.set(k.id, {
              pendingInteraction: {
                kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: 'x' },
                get answerable() { return true }, answer() { return Promise.resolve() },
              },
            })
          } else if (k.kind === 'run') {
            st.set(k.id, { running: true })
          } else if (k.kind === 'done') {
            st.set(k.id, {})
          }
          // k.kind === 'unknown' → 完全不放进 statusMap
        }
        window.__set([arg.parent].concat(arg.kids.map((k) => k.id)), byId, st)
      }, cfg)
    },
  })
  await page.waitForTimeout(2600)
  const r = await page.evaluate(() => {
    const row = document.querySelector('.dsh-pitwall-row')
    return {
      phase: row ? row.getAttribute('data-phase') : null,
      sub: row ? (row.querySelector('[class*="-sub"]') || {}).textContent : null,
      waited: row ? row.getAttribute('data-waited') : null,
    }
  })
  await ctx.close()
  await browser.close()
  server.close()
  return r
}

// ① 一个孩子状态未知 → 必须说「?」，不能说「成」
const A = await shoot(8930, {
  parent: 'UA', title: 'UA-孩子状态未知', parentAgeMin: 2,
  kids: [{ id: 'ku', kind: 'unknown', ageMin: 5 }],
  sessions: { UA: mk(), ku: mk() },
})
console.log('=== ① 一个孩子状态未知（statusMap 里没有它）===')
console.log('  ' + JSON.stringify(A))
check('**副标题说「1 ?」，不说「1 成」**（把「不知道」说成「干完了」是乐观方向的谎）',
  typeof A.sub === 'string' && A.sub.indexOf('?') >= 0 && A.sub.indexOf('成') < 0, String(A.sub))

// ② 失败孩子 3h 前挂了 + 在等孩子 12m → 只能报 12m，不能报 3h
const B = await shoot(8931, {
  parent: 'WB', title: 'WB-败孩子冒充等了', parentAgeMin: 2,
  kids: [{ id: 'kf', kind: 'fail', ageMin: 180 }, { id: 'kw', kind: 'wait', ageMin: 12 }],
  sessions: { WB: mk(), kf: mk({ failed: true }), kw: mk() },
})
console.log('')
console.log('=== ② 孩子A 3h 前挂了 + 孩子B 在等 12m ===')
console.log('  ' + JSON.stringify(B))
check('**报的是 12m，不是 3h**（字是「等了」，数不能来自「败了」）',
  typeof B.sub === 'string' && B.sub.indexOf('等了12m') >= 0 && B.sub.indexOf('3h') < 0, String(B.sub))

// ③ 孩子无时间戳 + 父行闲 45m → 不能借父行的 45m
const C = await shoot(8932, {
  parent: 'WC', title: 'WC-孩子无时间戳', parentAgeMin: 45,
  kids: [{ id: 'kn', kind: 'wait', ageMin: null }],
  sessions: { WC: mk(), kn: mk() },
})
console.log('')
console.log('=== ③ 孩子无时间戳 + 父行闲 45m ===')
console.log('  ' + JSON.stringify(C))
check('**不报 45m**（那是父行的闲置时长，不是孩子的等待时长）',
  typeof C.sub === 'string' && C.sub.indexOf('45m') < 0, String(C.sub))

console.log('')
console.log(failed === 0
  ? '未知不说成完成、失败不冒充等待、无时间戳不借父行 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
