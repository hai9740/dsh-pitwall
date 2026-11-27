// 行内元素逐个体检：每个可见元素是否有 title、会不会被截断、截断了看不看得到全文
//   node tools/row-audit.mjs
// 为什么要它：同一个信息散在「行 / 标题 / 副标题」三层，补漏一层肉眼很难发现。
const H = await import('file:///D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/test/harness.mjs')
const { startServer, launch, openBoard } = H

const PORT = 9309
const server = await startServer(PORT, { sessions: {} })
const browser = await launch()

// 两种宽度都测：窄版最容易截断
for (const width of ['compact', 'full']) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1500,
    context: { viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((w) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:width', w)
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:scope', 'all')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        // 故意用超长标题 / 超长目录 / 大 token，逼出所有截断
        window.__set(['a', 'b', 'c'], {
          a: {
            id: 'a',
            title: '这是一个特别特别长的会话标题用来测试截断行为会不会把信息吃掉',
            cwd: 'D:/Documents/车辆管理工作/非常深的子目录/再深一层/还要更深',
            branch: 'feature/an-extremely-long-branch-name-for-testing',
            updatedAt: now, blank: false, origin: 'user', tokenCount: 1234567,
          },
          b: { id: 'b', title: '待批的一条', cwd: 'D:/b', updatedAt: now - 60000, blank: false, origin: 'user', tokenCount: 2400 },
          c: { id: 'c', title: '刚完成的一条', cwd: 'D:/c', updatedAt: now - 120000, blank: false, origin: 'user', tokenCount: 15800 },
        }, new Map([
          ['a', { running: true, step: { startedAt: now - 125000 } }],
          ['b', { pendingInteraction: { kind: 'approval' } }],
          ['c', { completionUnread: true }],
        ]))
      }, width)
    },
  })
  await page.waitForTimeout(700)

  const report = await page.evaluate(() => {
    const rows = Array.prototype.slice.call(document.querySelectorAll('.dsh-pitwall-row'))
    if (rows.length === 0) return { error: '没有行' }
    const out = []
    // 看第一行（最长的那条）里的每个元素
    // 选标题最长的那条：它最可能触发截断
    const row = rows.slice().sort((x, y) => {
      const tx = (x.querySelector('.dsh-pitwall-ttl') || {}).textContent || ''
      const ty = (y.querySelector('.dsh-pitwall-ttl') || {}).textContent || ''
      return ty.length - tx.length
    })[0]
    const all = Array.prototype.slice.call(row.querySelectorAll('*'))
    for (const el of all) {
      const cls = Array.from(el.classList).filter((c) => c.indexOf('dsh-pitwall-') === 0).join('.')
      if (cls === '') continue
      const text = (el.textContent || '').trim()
      // 只看有文字或有实际内容的元素，跳过纯容器
      const hasText = text !== ''
      const isImg = el.tagName.toLowerCase() === 'svg'
      if (!hasText && !isImg) continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      const savedBy = (() => {
        let n = el
        while (n && n.getAttribute) {
          const t = n.getAttribute('title')
          if (t && t.indexOf(text) >= 0) return n.className || n.tagName
          n = n.parentElement
        }
        return null
      })()
      out.push({
        cls: cls.replace('dsh-pitwall-', ''),
        text: text.slice(0, 34),
        title: el.getAttribute('title'),
        clipped: el.scrollWidth > el.clientWidth + 1,
        savedBy,
        w: Math.round(r.width),
      })
    }
    // 行本身的 title
    return { rowTitle: row.getAttribute('title'), items: out }
  })

  if (report.error) { console.log(width + '：' + report.error); await ctx.close(); continue }

  console.log('=== ' + width + ' ===')
  console.log('行 title: ' + JSON.stringify((report.rowTitle || '').replace(/\n/g, ' ⏎ ').slice(0, 80)))
  console.log('元素：')
  let problems = 0
  for (const it of report.items) {
    // 被截但有「自己或祖先的 title 能看全文」就不算问题
    const flag = it.clipped && !it.title && !it.savedBy ? '  ← 被截且无处可看 ✗' : (it.clipped && !it.title ? '  （由上层 title 兜底）' : '')
    if (flag.indexOf('✗') >= 0) problems += 1
    console.log('  ' + it.cls.padEnd(10) + ' w=' + String(it.w).padStart(4) + (it.clipped ? ' 截' : '   ') + ' title=' + (it.title ? '有' : '无') + '  ' + JSON.stringify(it.text) + flag)
  }
  console.log('真问题：' + problems + ' 个「被截且无处可看」')
  await ctx.close()
}

await browser.close()
server.close()
