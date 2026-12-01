// 窄条方点必须和主数字同一个判据（第 118 轮做，第 130 轮补上漏掉的第五处）
//
// 可观测十三审的实测（我第 118 轮改了四处，漏了第一段选取）：
//   「四处改得都对，但**漏了第五处，恰好是最关键的那一处** ——
//    第一段选取（client.js:7518）还在用 own phase：
//      rows.forEach(function (r) { if (r.phase === 'wait' || r.phase === 'fail') picked.push(r) })
//      const rdPhase = function (r) { ... }   ← 定义在它下面一行
//    你之所以看到「4 个都红」，是因为**第三段（today 选取）也换了 rdPhase**：
//    父行今天动过的行，会从 today 那段进来，再按 rdPhase 标成 wait。
//    所以你的夹具过了，类没关。」
//
// 他造的三组：
//   全今天（4 行孩子在等）   → need=4  dots=[wait,wait,wait,wait]  ← 我的夹具
//   混合（1 今天 + 3 昨天）  → need=4  dots=[wait]                ← 原症状
//   全昨天（4 行孩子在等）   → need=4  dots=[]                    ← 比原来更糟
//
// 这条测试守**三组全部**：不管行是今天动过还是昨天，方点数都必须等于主数字。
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

// todayCount：4 个父行里有几个是「今天动过」的（其余放到昨天）
async function shoot(port, todayCount) {
  const sessions = {}
  const ids = []
  for (let i = 0; i < 4; i += 1) {
    ids.push('P' + i)
    sessions['P' + i] = mk()
    sessions['k' + i] = mk()
  }
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2400, hour: 14,
    context: { viewport: { width: 760, height: 620 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        // 收起态：窄条 + 方点是唯一常驻表面
        for (const [k, v] of Object.entries({
          expanded: '0', hinted: '1', width: 'rail', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const DAY = 24 * 3600 * 1000
        const byId = {}
        const st = new Map()
        const ap = () => ({
          pendingInteraction: {
            kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: 'x' },
            get answerable() { return true }, answer() { return Promise.resolve() },
          },
        })
        for (let i = 0; i < 4; i += 1) {
          // 前 todayCount 个是今天动过的，其余放昨天
          const at = i < arg.todayCount ? now - (i + 1) * 60000 : now - DAY - i * 60000
          byId['P' + i] = { id: 'P' + i, title: 'P' + i + '-孩子在等', cwd: 'D:/x', updatedAt: at, blank: false, origin: 'user' }
          byId['k' + i] = { id: 'k' + i, parentId: 'P' + i, title: 'k' + i, cwd: 'D:/x', updatedAt: at - 60000, blank: false, origin: 'subagent' }
          st.set('k' + i, ap())   // 孩子在等 → 父行 groupPhase = wait
        }
        window.__set(Object.keys(byId), byId, st)
      }, { todayCount: todayCount })
    },
  })
  await page.waitForTimeout(2800)
  const r = await page.evaluate(() => {
    const num = document.querySelector('[class*="railnum"]')
    const dots = [...document.querySelectorAll('.dsh-pitwall-raildot')].map((x) => x.getAttribute('data-dot'))
    return {
      railText: (document.querySelector('[class*="rail"]') || {}).textContent || '',
      num: num === null ? null : num.textContent,
      dots,
    }
  })
  await ctx.close()
  await browser.close()
  server.close()
  return r
}

const browser0 = null // 每个 shoot 自己起浏览器

// ① 全今天（4 行孩子在等）—— 我原来的夹具
const A = await shoot(8940, 4)
console.log('=== ① 全今天（4 行孩子在等）===')
console.log('  num=' + A.num + '  dots=' + JSON.stringify(A.dots))
check('① 方点数 = 4', A.dots.filter((d) => d === 'wait').length === 4, JSON.stringify(A.dots))

// ② 混合（1 今天 + 3 昨天）—— 原症状
const B = await shoot(8941, 1)
console.log('')
console.log('=== ② 混合（1 今天 + 3 昨天）===')
console.log('  num=' + B.num + '  dots=' + JSON.stringify(B.dots))
check('**② 方点数仍是 4**（第 118 轮漏的就是这一组：原来只有 1 个）',
  B.dots.filter((d) => d === 'wait').length === 4, JSON.stringify(B.dots))

// ③ 全昨天（4 行孩子在等）—— 比原来更糟那组
const C = await shoot(8942, 0)
console.log('')
console.log('=== ③ 全昨天（4 行孩子在等）===')
console.log('  num=' + C.num + '  dots=' + JSON.stringify(C.dots))
check('**③ 方点数仍是 4**（原来 0 个，比修之前更糟）',
  C.dots.filter((d) => d === 'wait').length === 4, JSON.stringify(C.dots))

console.log('')
console.log(failed === 0
  ? '方点与主数字：三组夹具全部一致 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
