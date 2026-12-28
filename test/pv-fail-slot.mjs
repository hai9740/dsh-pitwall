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

const PORT = Number(process.env.PITWALL_PVFAIL_PORT || 8972)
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

// R278：父行「失败」只看父会话自身 → 1 个自己挂了（BF）+ 2 个孩子在等 + 1 个自己在等 → needCount = 4，而列表只有 3 格
const payload = {
  sessions: {
    BF: mk({ failed: true }), W1: mk(), W2: mk(), W3: mk(),
    kf: mk(), kw1: mk(), kw2: mk(),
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
        BF: { id: 'BF', title: 'BF-自己挂了', cwd: 'D:/x', updatedAt: n - 10000, blank: false, origin: 'user' },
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
  const needNode = document.querySelector('.dsh-pitwall-pv-needmore')
  const moreNodes = [...document.querySelectorAll('.dsh-pitwall-pv-more')]
  return {
    cardText: card ? card.textContent.slice(0, 120) : null,
    rows: [...document.querySelectorAll('.dsh-pitwall-pv-txt')].map((x) => x.textContent),
    // 第 142 轮：「要你管的没列出」必须自己一行说清楚，不能靠「还有 N」兜底
    needText: needNode ? needNode.textContent : null,
    moreTexts: moreNodes.map((x) => x.textContent),
    needHiddenRows: document.querySelectorAll('.dsh-pitwall-pv-needmore').length,
  }
})

console.log('=== 标题说 4 个要你管，列表 3 格 ===')
console.log('  ' + JSON.stringify(r))
console.log('')

check('标题写的是「要你管的 4」',
  typeof r.cardText === 'string' && r.cardText.indexOf('要你管的 4') >= 0, String(r.cardText))

// 核心：失败（BF 自身失败）的那一行必须进得去（原来被 3 个 wait 挤掉）
check('**失败行（BF 自身失败）进到了预览列表里**（原来被 wait 挤掉）',
  r.rows.some((x) => x && x.indexOf('BF') >= 0), JSON.stringify(r.rows))

// 顺序合规：fail 仍然排在 wait 之后（smoke 那条断言守的就是这个）
const failIdx = r.rows.findIndex((x) => x && x.indexOf('BF') >= 0)
check('**fail 仍然排在 wait 之后**（PHASE_ORDER 不许破，smoke 守着这条）',
  failIdx === r.rows.length - 1, 'failIdx=' + failIdx + ' 共 ' + r.rows.length + ' 条')

// ⚠ 第 142 轮：可观测十二审的「标题 4 / 列表 3」最后那半句 ——
//   他原话：「标题仍写「要你管的 4」（靠「还有 1」兜底披露）」。
//   但「还有 1」算的是 allRows.length - previewRows.length，它说的是
//   「还有 1 个会话没显示」，**不是**「还有 1 个要你管的没显示」。
//   两个意思被同一个数字吞掉 → 读者看到「还有 1」根本不知道那就是第 4 个要你管的。
//   所以这里要三条：①那一行必须存在 ②它必须说「要你管的」 ③数字必须是 4-3=1
check('**「要你管的没列出」自己占一行说清楚**（不许靠「还有 N」兜底）',
  r.needHiddenRows === 1 && typeof r.needText === 'string' && r.needText.indexOf('要你管的') >= 0,
  '行数=' + r.needHiddenRows + ' 文本=' + JSON.stringify(r.needText))
check('**那一行说的是「1 个」**（4 个要你管的 - 列出 3 条 = 1）',
  typeof r.needText === 'string' && /还有\s*1\s*个要你管的没列出/.test(r.needText),
  JSON.stringify(r.needText))
// 反证：不能同时又冒出一条「还有 N」把同一个 1 再说一遍（重复计会让数加起来对不上）
check('**没有重复计**：「还有 N」那一行不能再出现（restCount = 4-3-1 = 0）',
  r.moreTexts.filter((x) => x && x.indexOf('要你管的') < 0 && /^还有\s*\d+\s*$/.test(x.trim())).length === 0,
  JSON.stringify(r.moreTexts))

// ⚠ 对称情形：1 个在等 + 3 个失败（第 132 轮，可观测十三审实测）
// 他的原话：「fail 进得去了，但**反向把唯一的「等我」挤掉**：
//   1等+3败 → 列表 [F3,F1,F2]，零个 wait，标题仍写「要你管的 4」（靠「还有 1」兜底披露）。」
// 这和第 122 轮修的「fail 被 wait 挤掉」是同一个坑的另一半。
await ctx.close()
await browser.close()
server.close()

const payload2 = {
  sessions: {
    W1: mk(), F1: mk({ failed: true }), F2: mk({ failed: true }), F3: mk({ failed: true }),
  },
}
const server2 = await startServer(PORT + 1, payload2)
const browser2 = await launch()
const r2 = await (async () => {
  const o = await openBoard({
    browser: browser2, port: PORT + 1, settle: 2400, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((n) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '0', hinted: '1', width: 'rail', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const byId = {
          W1: { id: 'W1', title: 'W1-自己在等', cwd: 'D:/x', updatedAt: n - 10000, blank: false, origin: 'user' },
          F1: { id: 'F1', title: 'F1-失败', cwd: 'D:/x', updatedAt: n - 20000, blank: false, origin: 'user' },
          F2: { id: 'F2', title: 'F2-失败', cwd: 'D:/x', updatedAt: n - 30000, blank: false, origin: 'user' },
          F3: { id: 'F3', title: 'F3-失败', cwd: 'D:/x', updatedAt: n - 40000, blank: false, origin: 'user' },
        }
        const ap = () => ({
          pendingInteraction: {
            kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: 'x' },
            get answerable() { return true }, answer() { return Promise.resolve() },
          },
        })
        // W1 自己在等（pendingInteraction），三个 F 是 failed
        const st = new Map([['W1', ap()]])
        window.__set(Object.keys(byId), byId, st)
      }, Date.now())
    },
  })
  await o.page.waitForTimeout(3000)
  const res = await o.page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-pv-card')
    return {
      cardText: card ? card.textContent.slice(0, 90) : null,
      rows: [...document.querySelectorAll('.dsh-pitwall-pv-txt')].map((x) => x.textContent),
    }
  })
  await o.ctx.close()
  return res
})()
await browser2.close()
server2.close()

console.log('')
console.log('=== 对称情形：1 个在等 + 3 个失败 ===')
console.log('  ' + JSON.stringify(r2))
check('**「等我」那一档必须还在列表里**（原来零个 wait）',
  r2.rows.some((x) => x && x.indexOf('W1') >= 0), JSON.stringify(r2.rows))
check('「失败」那一档也在（各保一个）',
  r2.rows.some((x) => x && x.indexOf('F') >= 0), JSON.stringify(r2.rows))

await ctx.close()
await browser.close()
server.close()

console.log('')
console.log(failed === 0
  ? '预览面板：标题说几个、就能点到失败那一类，且顺序合规 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
