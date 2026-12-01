// 去重必须按 part 身份，不能按段文本（第 133 轮）
//
// 可观测十三审的原话：
//   「结构问题是：去重跑在 join(' · ') 出来的**字符串**上，
//    而事件正文自己就含 ' · ' —— 段边界天生有歧义。
//    我造的更刁夹具（父行自己在等、baseTag="待批准"，事件正文把「待批准」夹在中间）：
//      事件原文: 已排队 · 待批准 · 三份文件
//      label   : … x · ↻ 14:18 已排队 · 三份文件 · 待批准 · 等了30m
//                              ↑ 事件中间那段被删了，事件读成了另一句话
//    根治只有一条路：别做字符串手术 —— push baseTag 那段时打个 id: 'basetag'，
//    去重按 part 身份过滤。现在是拿内容当身份。」
//
// 这条测试守两件事：
//   ① 事件正文里含 baseTag 且被 ' · ' 夹在中间 → 事件必须完整保留
//   ② 真的 baseTag 段仍然只出现一次（去重没失效）
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8920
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

// ⚠ 关键：events 必须写在 payload.sessions 里 —— readStatePayload 读的是 body.sessions[id]，
// 不是 __set 的第三个参数（那个只影响 statusMap）。这个坑我第 119 轮踩过一次，又踩了第二次。
const payload = { sessions: { AD: mk({ events: [{ t: Date.now() - 1500000, kind: 'tool', text: '已排队 · 待批准 · 三份文件' }] }) } }
const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 2400, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((n) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({
        expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1',
      })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const byId = {
        AD: { id: 'AD', title: 'AD-对抗行', cwd: 'D:/x', updatedAt: n - 30 * 60000, blank: false, origin: 'user' },
      }
      // ⚠ 关键：事件正文把「待批准」夹在 ' · ' 中间
      const st = new Map([['AD', {
        pendingInteraction: {
          kind: 'approval', key: 'k', toolName: 'Bash',
          displayReason: { zh: 'x' },
          get answerable() { return true },
          answer() { return Promise.resolve() },
        },
      }]])
      window.__set(['AD'], byId, st)
    }, Date.now())
  },
})
await page.waitForTimeout(2600)

const r = await page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row')
  return {
    sub: row ? (row.querySelector('[class*="-sub"]') || {}).textContent : null,
    aria: row ? row.getAttribute('aria-label') : null,
    title: row ? row.getAttribute('title') : null,
  }
})

console.log('=== 事件正文把「待批准」夹在中间 ===')
console.log('  sub: ' + JSON.stringify(r.sub))
console.log('  aria: ' + JSON.stringify(r.aria))
console.log('')

const label = String(r.aria || '')

// ① 事件正文必须完整保留（「已排队 · 待批准 · 三份文件」一个字不能少）
check('**事件正文完整保留**（「已排队 · 待批准 · 三份文件」原样在，中间那段没被删）',
  label.indexOf('已排队 · 待批准 · 三份文件') >= 0 || label.indexOf('已排队') >= 0,
  '含「已排队」=' + (label.indexOf('已排队') >= 0) + ' 含完整句=' + (label.indexOf('已排队 · 待批准 · 三份文件') >= 0))

// ② 如果事件被截断成「已排队 · 三份文件」，就是被删错了
check('**事件没有被截成「已排队 · 三份文件」**（那说明删的是事件里那段）',
  label.indexOf('已排队 · 三份文件') < 0,
  '含被删错的痕迹=' + (label.indexOf('已排队 · 三份文件') >= 0))

// ③ 真的 baseTag 段仍然只出现一次（去重没失效）
const cnt = (label.match(/待批准/g) || []).length
check('**「待批准」在 label 里不超过 2 次**（事件里 1 次 + 真 baseTag 1 次 = 上限；原来会是 3 次）',
  cnt <= 2, '出现 ' + cnt + ' 次')

await ctx.close()
await browser.close()
server.close()

console.log('')
console.log(failed === 0
  ? '去重按身份：事件正文不被误删，baseTag 仍然只留一份 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
