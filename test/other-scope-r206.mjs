// R206 — 「其他工作区 N」必须等于点「全部」后真的多出来的可显示会话数（第 206 轮，先生）
//
// 复现：池子里 934 条 = 272 条非子代理 + 662 条 subagent。默认 cwd 只占 139 条。
// 旧算式 list.ids.length - allRows.length - hiddenIds.size = 934 - 139 = 795，
// 可点「全部」实际只多 133 条（272 - 139）；多出来的 662 全是子代理。
// 更糟：archived 的 id 从 allRows 里扣了、otherScopeCount 没扣 -> 每归档 1 条反而 +1。
// 修后：只数「点全部后真会多出来的可显示行」（非 subagent、不在 skipIds、非空白 idle、cwd 不同）。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9135
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const ids = []
const byId = {}
const sessions = {}
const add = (id, title, cwd, extra) => {
  ids.push(id)
  byId[id] = Object.assign({ id, title, cwd, updatedAt: now - ids.length * 60e3, blank: false, origin: 'user' }, extra || {})
  sessions[id] = { total: 100, failed: false, plan: false, ctx: null, todos: null, events: null, title, model: { provider: 'x', model: 'y' }, cwd, phase: 'idle' }
}
for (let i = 1; i <= 5; i += 1) add('CUR' + i, '当前区会话' + i, 'D:/cur')
for (let i = 1; i <= 3; i += 1) add('OTH' + i, '其他区会话' + i, 'D:/other')
for (let i = 1; i <= 2; i += 1) add('SUB' + i, '子代理会话' + i, 'D:/cur', { origin: 'subagent' })
add('ARCH1', '已归档会话', 'D:/cur')
add('BLANK1', '空白会话', 'D:/cur', { blank: true })

const server = await startServer(PORT, { sessions, totals: {}, archived: ['ARCH1'] })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 760, height: 760 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      // R208 起默认范围是「全部」；本组测的是「本工作区」口径下的「其他工作区 N」，显式种上 showall=0。
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '0' })) localStorage.setItem('dsh-pitwall:' + k, v)
      window.__current = 'CUR1'
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map()), { ids, byId })
  },
})
await page.waitForTimeout(800)

const snap = () => page.evaluate(() => ({
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  titles: [...document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')].map((x) => x.textContent.trim()),
  other: (() => {
    const b = [...document.querySelectorAll('.dsh-pitwall-more')].find((x) => x.textContent.includes('其他工作区'))
    return b ? b.textContent.replace(/\s+/g, ' ').trim() : ''
  })(),
}))

const a = await snap()
check('默认本区只画 5 条可显示会话', a.rows === 5, 'rows=' + a.rows + ' ' + JSON.stringify(a.titles))
check('「其他工作区」只报 3（不再把子代理/归档/空白算进来）', a.other === '其他工作区 3', a.other)
check('默认不画子代理、归档、空白会话', !a.titles.some((x) => x.includes('子代理') || x.includes('已归档') || x.includes('空白')), a.titles.join('/'))

await page.evaluate(() => {
  const b = [...document.querySelectorAll('.dsh-pitwall-more')].find((x) => x.textContent.includes('其他工作区'))
  if (b) b.click()
})
await page.waitForTimeout(300)
const b = await snap()
check('点「其他工作区」→ 全部范围显示全部 8 条（5+3）', b.rows === 8 && ['其他区会话1', '其他区会话2', '其他区会话3'].every((x) => b.titles.includes(x)), 'rows=' + b.rows + ' ' + JSON.stringify(b.titles))
check('全部范围仍不画子代理', !b.titles.some((x) => x.includes('子代理')), b.titles.join('/'))
check('「其他工作区」按钮点后消失', b.other === '', b.other)

await browser.close()
server.close()
console.log(failed === 0 ? '\n全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
