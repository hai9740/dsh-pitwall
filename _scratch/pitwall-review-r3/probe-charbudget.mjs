// 评审探针 5：在「最紧的真实宽度」里，一句话到底能放到第几个字
// 做法：克隆副标题，强制 width=189px（他们自己测试报出的 clientW），
// 用 scrollWidth <= clientWidth 判「放得下」，逐字加长。
// 字号取皮肤态真实值（biotech = 10.5px）。
import { startServer, launch, openBoard } from '../../test/harness.mjs'

const PORT = 8992
const server = await startServer(PORT, {
  sessions: {
    ap1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/pkg', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1500, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'full')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
      const n = Date.now()
      window.__set(['ap1'], {
        ap1: { id: 'ap1', title: '发布构建', cwd: 'D:/x/pkg', updatedAt: n, blank: false, origin: 'user' },
      }, new Map([
        ['ap1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
          get answerable() { return true }, answer() { return Promise.resolve() },
        } }],
      ]))
    })
  },
})
await page.waitForTimeout(1300)

const res = await page.evaluate(() => {
  const sub = document.querySelector('.dsh-pitwall-sub')
  const cs = window.getComputedStyle(sub)
  const cases = [
    '删除 6 个包内 147 个文件，然后发布到 npm',
    '把 24 个目录里的周报合并成一页',
    'git push --force 到 origin/main',
  ]
  const widths = [189, 186, 212, 240]
  const host = sub.closest('[data-skin]') || sub.parentNode
  const out = { fontSize: cs.fontSize, host: host.getAttribute('data-skin'), rows: [] }
  // 先量每个字宽（用来解释）
  for (const boxW of widths) {
    for (const s of cases) {
      const clone = sub.cloneNode(false)
      clone.removeAttribute('title')
      clone.style.cssText = 'position:absolute;left:-9999px;top:0;width:' + boxW
        + 'px;max-width:' + boxW + 'px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
      const b = document.createElement('b')
      b.setAttribute('data-tone', 'bad')
      const tag = document.createElement('b')
      tag.setAttribute('data-tone', 'bad')
      tag.textContent = '待批准'
      clone.appendChild(b)
      clone.appendChild(document.createTextNode(' · '))
      clone.appendChild(tag)
      host.appendChild(clone)
      let best = 0
      let bestW = 0
      for (let i = 1; i <= s.length; i += 1) {
        b.textContent = s.slice(0, i)
        if (clone.scrollWidth <= clone.clientWidth) { best = i; bestW = clone.scrollWidth } else break
      }
      // 全串是否放得下
      b.textContent = s
      const allFits = clone.scrollWidth <= clone.clientWidth
      const needW = clone.scrollWidth
      clone.remove()
      out.rows.push({ boxW, s, maxCharsWithTag: best, usedPx: bestW, fullNeedPx: needW, fullFits: allFits, totalChars: s.length })
    }
  }
  return out
})

console.log('皮肤态字号 = ' + res.fontSize + '（CSS .pitwall-sub 是 10px，皮肤 10.5px）')
for (const r of res.rows) {
  console.log('宽' + String(r.boxW).padEnd(4) + ' | ' + (r.fullFits ? '整句放得下' : '整句放不下（要 ' + r.fullNeedPx + 'px）')
    + ' | 加「 · 待批准」后能放到第 ' + r.maxCharsWithTag + '/' + r.totalChars + ' 字（已用 ' + r.usedPx + 'px） | ' + r.s)
}
await ctx.close()
await browser.close()
server.close()
