// 第180轮产品评审：唯一会话且它在等我时，不能因为「只剩自己」就把整块看板藏掉。
// 以前 others===0 && !keepAlive 直接 return null，用户连「有一个会话在等我」都看不到。
import { startServer, launch, openBoard } from './harness.mjs'

// R255：原端口 9013 在本机被华硕奥创的 ArmourySocketServer.exe 常驻占用（EADDRINUSE），
// 与 run-loader 同因；挪到无人使用的 9240，port-map 仍静态校验两两不交。
const PORT = 9240
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : '')) }

const server = await startServer(PORT, { sessions: {} })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 720, height: 900 } },
  beforeMount: async (p) => p.evaluate(() => {
    localStorage.clear()
    for (const [k, v] of Object.entries({ hinted: '1', width: 'full', skin: 'deepseek', filter: 'all', showall: '1' })) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    window.__current = 'ONLY'
    const now = Date.now()
    const byId = { ONLY: { id: 'ONLY', title: '唯一在等我的会话', cwd: 'D:/x', updatedAt: now - 60000, blank: false, origin: 'user' } }
    const st = new Map()
    st.set('ONLY', { pendingInteraction: { kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: '请确认' }, get answerable() { return true }, answer() { return Promise.resolve() } } })
    window.__set(['ONLY'], byId, st)
  }),
})
await page.waitForTimeout(1400)
const r = await page.evaluate(() => {
  const node = document.querySelector('.dsh-pitwall-node')
  const rail = document.querySelector('.dsh-pitwall-rail')
  return { node: node !== null, rail: rail !== null, text: document.body.innerText }
})
check('唯一会话在等我时看板仍有节点', r.node === true, `node=${r.node}`)
check('唯一会话在等我时不是空白页', r.text.trim() !== '', JSON.stringify(r.text.slice(0, 60)))
check('告警说清楚「1 个要你管」', /1/.test(r.text) && /(要你管|等我|待处理)/.test(r.text), r.text.replace(/\s+/g, ' ').slice(0, 80))
check('窄条还在（没有整块消失）', r.rail === true, `rail=${r.rail}`)

await browser.close(); server.close()
console.log(failed === 0 ? '\n唯一会话告警 4 条全过 ✅' : `\n有 ${failed} 条没过`)
process.exit(failed === 0 ? 0 : 1)

