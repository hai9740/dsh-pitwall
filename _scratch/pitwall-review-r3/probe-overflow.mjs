// 评审探针 2：专查「clipped=false 到底能不能当证据」
// 起因：上一支探针里 client=240、Range 量出内容实宽 278，却 scroll=240 clipped=false。
// 如果 scrollWidth 在 .dsh-pitwall-sub 上不反映溢出，那第 25 轮建立的
// 「scrollWidth > clientWidth 就是被裁」这条判据就是假绿。
import { startServer, launch, openBoard } from '../../test/harness.mjs'

const PORT = 8995

const server = await startServer(PORT, {
  sessions: {
    ap1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/pkg', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    sz1: {
      total: 5000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/sz', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})

const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1800, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'full')
      localStorage.setItem('dsh-pitwall:skin', 'none')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
      const n = Date.now()
      window.__set(['ap1', 'sz1'], {
        ap1: { id: 'ap1', title: '发布构建', cwd: 'D:/x/pkg', updatedAt: n, blank: false, origin: 'user' },
        sz1: { id: 'sz1', title: '沙箱升级', cwd: 'D:/x/sz', updatedAt: n - 2000, blank: false, origin: 'user' },
      }, new Map([
        ['ap1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
          get answerable() { return true }, answer() { return Promise.resolve() },
        } }],
        ['sz1', { running: true, pendingInteraction: {
          kind: 'approval', key: 'k2', toolName: 'Bash',
          displayReason: { zh: '允许本次操作使用 danger-full-access 权限：把 24 个目录里的周报合并成一页' },
          get answerable() { return true }, answer() { return Promise.resolve() },
        } }],
      ]))
    })
  },
})
await page.waitForTimeout(1400)

const probe = await page.evaluate(() => {
  const out = []
  for (const row of document.querySelectorAll('.dsh-pitwall-row')) {
    const ttl = row.querySelector('.dsh-pitwall-ttl')
    const sub = row.querySelector('.dsh-pitwall-sub')
    if (!sub) continue
    const cs = window.getComputedStyle(sub)
    // 1) 内容真实宽度：克隆一个 auto 宽的同样元素，量 offsetWidth
    const clone = sub.cloneNode(true)
    clone.removeAttribute('title')
    clone.style.cssText = 'position:absolute;left:-9999px;top:0;width:auto;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap;'
    document.body.appendChild(clone)
    const trueW = Math.round(clone.getBoundingClientRect().width)
    clone.remove()
    // 2) 最后一个「完全可见」的字符下标：逐字量 Range 的 right 边
    const node = sub.firstChild
    let lastVisible = -1
    if (node && node.nodeType === 3) {
      const box = sub.getBoundingClientRect()
      for (let i = 1; i <= node.textContent.length; i += 1) {
        const r = document.createRange()
        r.setStart(node, i - 1)
        r.setEnd(node, i)
        const rr = r.getBoundingClientRect()
        if (rr.right <= box.right + 0.5) lastVisible = i - 1
      }
    }
    out.push({
      title: ttl ? ttl.textContent : '',
      display: cs.display,
      overflow: cs.overflow,
      textOverflow: cs.textOverflow,
      clientW: Math.round(sub.clientWidth),
      scrollW: Math.round(sub.scrollWidth),
      offsetW: Math.round(sub.getBoundingClientRect().width),
      trueContentW: trueW,
      harnessSaysClipped: sub.scrollWidth > sub.clientWidth + 1,
      realOverflowPx: Math.max(0, trueW - Math.round(sub.clientWidth)),
      text: sub.textContent,
      lastFullyVisibleCharIndex: lastVisible,
      visibleTail: lastVisible >= 0 ? sub.textContent.slice(0, lastVisible + 1) : '',
    })
  }
  return out
})

console.log('════ 探针 2：clipped=false 可信吗 ════')
for (const p of probe) {
  console.log('\n行「' + p.title + '」 ' + JSON.stringify(p.text))
  console.log('  CSS            : display=' + p.display + ' overflow=' + p.overflow + ' text-overflow=' + p.textOverflow)
  console.log('  几何           : client=' + p.clientW + ' scroll=' + p.scrollW + ' boxRect=' + p.offsetW + ' 内容真宽=' + p.trueContentW)
  console.log('  harness 判据   : clipped=' + p.harnessSaysClipped + '（scroll > client）')
  console.log('  真实溢出       : ' + p.realOverflowPx + 'px')
  console.log('  最后一个全可见字: ' + JSON.stringify(p.visibleTail))
}
// 视觉证据：把两行截下来
await page.screenshot({ path: 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/_scratch/pitwall-review-r3/sub-rows.png', clip: { x: 0, y: 0, width: 420, height: 200 } })
await ctx.close()
await browser.close()
server.close()
