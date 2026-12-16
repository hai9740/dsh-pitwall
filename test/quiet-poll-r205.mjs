// R205 — 正式界面不再自动轮询（先生 2026-12-16「对话列表不要再一直自动刷新」）。
// 真机（__pitwallHarness=false）挂载时只拉一次状态；之后静置不再 fetch，点「刷新」按钮仍可手刷。
// 旧回归夹具（带 window.__set）保持原轮询行为不受影响（本测用 __PITWALL_NO_COLLAPSE 模拟真机）。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9131
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
const statusObj = {}
for (let i = 0; i < 3; i += 1) {
  const id = 'R205-' + i
  sessions[id] = { total: 100, failed: false, plan: false, ctx: null, todos: null, events: null, title: 'R205 会话 ' + i, model: { provider: 'x', model: 'x' }, cwd: 'D:/x', phase: 'idle' }
  byId[id] = { id, title: 'R205 会话 ' + i, cwd: 'D:/x', updatedAt: now - i * 60000, blank: false, origin: 'user' }
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 760, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      window.__PITWALL_NO_COLLAPSE = true
      window.__fetchLog = []
      const orig = window.fetch
      window.fetch = function (...args) {
        try { window.__fetchLog.push(String(args[0])) } catch (_) {}
        return orig.apply(this, args)
      }
      localStorage.clear()
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: Object.keys(byId), byId, status: statusObj })
  },
})

const countPluginFetches = () => page.evaluate(() => window.__fetchLog.filter((u) => u.includes('plugin')).length)
await page.waitForTimeout(500)
const n0 = await countPluginFetches()
check('首次加载会拉一次状态', n0 >= 1, 'n=' + n0)

await page.waitForTimeout(8500)
const n1 = await countPluginFetches()
check('静置 8.5 秒不再自动轮询', n1 === n0, 'n=' + n1 + ' (首次 ' + n0 + ')')

const rf = await page.$('.dsh-pitwall-rf')
check('刷新按钮仍在', !!rf)
if (rf) {
  await rf.click()
  await page.waitForTimeout(800)
  const n2 = await countPluginFetches()
  check('点刷新按钮仍可手动刷新', n2 > n1, 'n=' + n2 + ' (之前 ' + n1 + ')')
}

if (failed > 0) { console.log('有 ' + failed + ' 项不合格 ❌'); await browser.close(); server.close(); process.exit(1) }
console.log('全部通过。')
await browser.close()
server.close()
process.exit(0)
