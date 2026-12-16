// R200 — 先生（第 149 轮）：彻底取消「最小化／收起」态。
// 正式环境看板常驻展开：没有收起按钮、Esc 不收起、点外面不收起；旧 localStorage expanded=0 也无效。
// window.__PITWALL_NO_COLLAPSE 用来把 __set 夹具的旧行为关掉，模拟真机（无 __set）。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9106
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
  const id = 'R200-' + i
  sessions[id] = { total: 100, failed: false, plan: false, ctx: null, todos: null, events: null, title: 'R200 会话 ' + i, model: { provider: 'x', model: 'x' }, cwd: 'D:/x', phase: 'idle' }
  byId[id] = { id, title: 'R200 会话 ' + i, cwd: 'D:/x', updatedAt: now - i * 60000, blank: false, origin: 'user' }
}

const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1500, hour: 14,
  context: { viewport: { width: 760, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      window.__PITWALL_NO_COLLAPSE = true
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '0') // 旧版留下的「已收起」偏好，正式环境应当无视
      localStorage.setItem('dsh-pitwall:width', 'full')
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: Object.keys(byId), byId, status: statusObj })
  },
})

const state = () => page.evaluate(() => ({
  node: !!document.querySelector('.dsh-pitwall-node'),
  active: document.querySelector('.dsh-pitwall-node') ? document.querySelector('.dsh-pitwall-node').getAttribute('data-active') : null,
  x: document.querySelectorAll('.dsh-pitwall-x').length,
  visibleRail: document.querySelectorAll('.dsh-pitwall-node[data-active="1"] .dsh-pitwall-rail').length,
  visibleRay: document.querySelectorAll('.dsh-pitwall-node[data-active="1"] .dsh-pitwall-railexpand').length,
  st: localStorage.getItem('dsh-pitwall:expanded'),
  rootClass: document.documentElement.className,
}))
const s0 = await state()
check('正式环境常驻展开（旧 expanded=0 无效）', s0.node && s0.active === '0', JSON.stringify(s0))
check('没有收起按钮，也没有可见的窄条/展开入口', s0.x === 0 && s0.visibleRail === 0 && s0.visibleRay === 0, JSON.stringify(s0))

await page.keyboard.press('Escape')
await page.waitForTimeout(250)
const s1 = await state()
check('Esc 不再收起看板', s1.node && s1.active === '0', JSON.stringify(s1))

await page.mouse.click(3, 3)
await page.waitForTimeout(300)
const s2 = await state()
check('点看板外面不再自动收起', s2.node && s2.active === '0', JSON.stringify(s2))

// 静置 600ms 后（R199 的 idle 态）仍应是展开的，不能回到「最小化打不开」。
await page.waitForTimeout(700)
const s3 = await state()
check('静置后仍是展开态', s3.node && s3.active === '0', JSON.stringify(s3))

if (failed > 0) { console.log('有 ' + failed + ' 项不合格 ❌'); await browser.close(); server.close(); process.exit(1) }
console.log('全部通过。')
await browser.close()
server.close()
process.exit(0)
