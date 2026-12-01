// 预览面板：标题说几个，就得能点到「失败」那一类（第 122 轮）
//
// 可观测十二审的实测：
//   「窄条主数字 needCount = 4 / 预览标题「要你管的 4」/ 预览列表 3 条
//    （孩子挂了的被挤掉）/ 方点 data-dot=wait = 1 个」
//   「标题 4 ≠ 列表 3：previewRows.length < 3 是硬上限，wait 先占满 3 格，
//    fail 行永远进不去。」
//
// ⚠ 这条断言和 smoke 的一条**互相牵制**，这是本测试存在的理由：
//   smoke 有一条「失败应排在等我之后、在跑之前」（守 PHASE_ORDER 全局排序），
//   而它读的正是这块预览面板。所以修法不能是「把 fail 提到前面」——
//   我前两版都栽在这里（版一 fail 全优先、版二 先取 1 条 fail），smoke 两次都红。
//   正确做法：先按全局顺序取满 3 条，再检查有没有 fail 被挤掉，
//   有的话把**最后一条不是 fail 的**替换成它。顺序合规，且失败永远有位置。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8972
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

// 1 个孩子挂了 + 2 个孩子在等 + 1 个自己在等 → needCount = 4，而列表只有 3 格
const payload = {
  sessions: {
    BF: mk(), W1: mk(), W2: mk(), W3: mk(),
    kf: mk({ failed: true }), kw1: mk(), kw2: mk(),
  },
}
const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 2400, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((n) => {
      localStorage.clear()
      // 收起态：预览面板就在窄条旁边，是常驻表面
      for (const [k, v] of Object.entries({
        expanded: '0', hinted: '1', width: 'rail', skin: 'biotech', filter: 'all', showall: '1',
      })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const byId = {
        BF: { id: 'BF', title: 'BF-孩子挂了', cwd: 'D:/x', updatedAt: n - 10000, blank: false, origin: 'user' },
        W1: { id: 'W1', title: 'W1-自己在等', cwd: 'D:/x', updatedAt: n - 20000, blank: false, origin: 'user' },
        W2: { id: 'W2', title: 'W2-孩子在等', cwd: 'D:/x', updatedAt: n - 30000, blank: false, origin: 'user' },
        W3: { id: 'W3', title: 'W3-孩子在等', cwd: 'D:/x', updatedAt: n - 40000, blank: false, origin: 'user' },
        kf: { id: 'kf', parentId: 'BF', title: 'kf', cwd: 'D:/x', updatedAt: n - 50000, blank: false, origin: 'subagent' },
        kw1: { id: 'kw1', parentId: 'W2', title: 'kw1', cwd: 'D:/x', updatedAt: n - 60000, blank: false, origin: 'subagent' },
        kw2: { id: 'kw2', parentId: 'W3', title: 'kw2', cwd: 'D:/x', updatedAt: n - 70000, blank: false, origin: 'subagent' },
      }
      const ap = () => ({
        pendingInteraction: {
          kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: 'x' },
          get answerable() { return true }, answer() { return Promise.resolve() },
        },
      })
      const st = new Map([['W1', ap()], ['kw1', ap()], ['kw2', ap()]])
      window.__set(Object.keys(byId), byId, st)
    }, Date.now())
  },
})
await page.waitForTimeout(3000)

const r = await page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-pv-card')
  return {
    cardText: card ? card.textContent.slice(0, 90) : null,
    rows: [...document.querySelectorAll('.dsh-pitwall-pv-txt')].map((x) => x.textContent),
  }
})

console.log('=== 标题说 4 个要你管，列表 3 格 ===')
console.log('  ' + JSON.stringify(r))
console.log('')

check('标题写的是「要你管的 4」',
  typeof r.cardText === 'string' && r.cardText.indexOf('要你管的 4') >= 0, String(r.cardText))

// 核心：孩子挂了的那一行必须进得去（原来被 3 个 wait 挤掉）
check('**孩子挂了的行进到了预览列表里**（原来被 wait 挤掉）',
  r.rows.some((x) => x && x.indexOf('BF') >= 0), JSON.stringify(r.rows))

// 顺序合规：fail 仍然排在 wait 之后（smoke 那条断言守的就是这个）
const failIdx = r.rows.findIndex((x) => x && x.indexOf('BF') >= 0)
check('**fail 仍然排在 wait 之后**（PHASE_ORDER 不许破，smoke 守着这条）',
  failIdx === r.rows.length - 1, 'failIdx=' + failIdx + ' 共 ' + r.rows.length + ' 条')

await ctx.close()
await browser.close()
server.close()

console.log('')
console.log(failed === 0
  ? '预览面板：标题说几个、就能点到失败那一类，且顺序合规 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
