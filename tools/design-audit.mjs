// 设计审计：间距体系 / 文字对比度 / 行内对齐
//   node tools/design-audit.mjs
// 为什么要有它：这三样靠肉眼看不准，改样式时容易悄悄破坏。
// 只报数，不判对错——间距该不该统一是设计判断，不是断言。
import { startServer, launch, openBoard } from '../test/harness.mjs'
import fs from 'node:fs'

const PORT = 9294
const OUT = 'E:/工作DSH/_scratch/pitwall-jitter-20261120/audit'
fs.mkdirSync(OUT, { recursive: true })

// ── ① 间距体系（纯静态，读 CSS）──────────────────────────────
const SRC = new URL('../client.js', import.meta.url)
const src = fs.readFileSync(SRC, 'utf8')
const cssMatch = /(?:const|let)\s+CSS\s*=\s*`([\s\S]*?)`\s*\n/.exec(src)
if (cssMatch) {
  const css = cssMatch[1]
  const props = ['padding', 'margin', 'gap', 'row-gap', 'column-gap']
  const counts = {}
  for (const p of props) {
    const re = new RegExp('(?:^|[;{\\s])' + p + '\\s*:\\s*([^;}]+)', 'g')
    let m
    while ((m = re.exec(css)) !== null) {
      const vals = m[1].match(/-?\d+(?:\.\d+)?px/g)
      if (!vals) continue
      for (const v of vals) {
        const n = parseFloat(v)
        if (n === 0) continue
        counts[n] = (counts[n] || 0) + 1
      }
    }
  }
  const keys = Object.keys(counts).map(Number).sort((a, b) => a - b)
  const top = keys.slice().sort((a, b) => counts[b] - counts[a]).slice(0, 6)
  console.log('① 间距体系')
  console.log('   共 ' + keys.length + ' 种取值；最常用：' + top.map((k) => k + 'px×' + counts[k]).join('  '))
  const offGrid = keys.filter((k) => k > 0 && k % 2 !== 0)
  console.log('   非偶数：' + (offGrid.length ? offGrid.join(', ') + 'px（中文排版微调，正常）' : '无'))
}

// ── ② 对比度 + ③ 对齐（要浏览器）──────────────────────────────
const server = await startServer(PORT, { sessions: { a: { total: 12500 } } })
const browser = await launch()

for (const skin of ['none', 'jade', 'cyber', 'biotech']) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1200,
    context: { viewport: { width: 1200, height: 900 }, deviceScaleFactor: 3 },
    beforeMount: async (p) => {
      await p.evaluate((sk) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:width', 'full')
        localStorage.setItem('dsh-pitwall:skin', sk)
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:scope', 'all')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        window.__set(['a', 'b'], {
          a: { id: 'a', title: '一条在跑的会话标题', cwd: 'D:/Documents/车辆管理工作', updatedAt: now, blank: false, origin: 'user' },
          b: { id: 'b', title: '待批的一条', cwd: 'D:/b', updatedAt: now - 60000, blank: false, origin: 'user' },
        }, new Map([['a', { running: true }], ['b', { pendingInteraction: { kind: 'approval' } }]]))
      }, skin)
    },
  })
  await page.waitForTimeout(500)

  const r = await page.evaluate(() => {
    const lum = (c) => {
      const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c)
      if (!m) return null
      const v = [1, 2, 3].map((i) => {
        const x = Number(m[i]) / 255
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)
      })
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
    }
    const ratio = (a, b) => {
      const x = lum(a), y = lum(b)
      if (x === null || y === null) return null
      const hi = Math.max(x, y), lo = Math.min(x, y)
      return (hi + 0.05) / (lo + 0.05)
    }
    // 找最近的不透明底色
    const solidBg = (el) => {
      let n = el
      while (n && n !== document.documentElement) {
        const bg = getComputedStyle(n).backgroundColor
        const a = /rgba?\([^)]*,\s*([\d.]+)\)/.exec(bg)
        if (bg !== 'rgba(0, 0, 0, 0)' && (!a || Number(a[1]) > 0.5)) return bg
        n = n.parentElement
      }
      return getComputedStyle(document.body).backgroundColor
    }
    const out = { contrast: [], align: null }
    for (const [sel, name] of [['.dsh-pitwall-ttl', '标题'], ['.dsh-pitwall-sub', '副标题'], ['.dsh-pitwall-group', '分组'], ['.dsh-pitwall-tok', 'token'], ['.dsh-pitwall-foot', '底栏']]) {
      const el = document.querySelector(sel)
      if (!el) continue
      const cs = getComputedStyle(el)
      out.contrast.push([name, Number((ratio(cs.color, solidBg(el)) || 0).toFixed(2)), cs.fontSize])
    }
    const row = document.querySelector('.dsh-pitwall-row')
    if (row) {
      const rr = row.getBoundingClientRect()
      const c = []
      for (const [sel, name] of [['.dsh-pitwall-dot', '状态点'], ['svg', 'SVG']]) {
        const el = row.querySelector(sel)
        if (!el) continue
        const b = el.getBoundingClientRect()
        c.push([name, Number((b.top - rr.top + b.height / 2).toFixed(1))])
      }
      if (c.length >= 2) out.align = { rowCenter: Number((rr.height / 2).toFixed(1)), items: c }
    }
    return out
  })

  const bad = r.contrast.filter(([, v]) => v < 3)
  console.log((skin === 'none' ? '② 对比度' : '        ') + ' ' + skin.padEnd(8) + r.contrast.map(([n, v, s]) => n + ' ' + v + ':' + s).join('  ') + (bad.length ? '   ✗<3: ' + bad.map(([n]) => n).join(',') : ''))
  if (r.align) {
    const spread = Math.max(...r.align.items.map(([, y]) => y)) - Math.min(...r.align.items.map(([, y]) => y))
    console.log('        ' + '对齐'.padEnd(8) + '行中心 ' + r.align.rowCenter + '  ' + r.align.items.map(([n, y]) => n + ' ' + y).join('  ') + '  跨度 ' + spread.toFixed(1) + 'px')
  }
  await ctx.close()
}

await browser.close()
server.close()
console.log('')
console.log('注：none 皮肤的颜色来自宿主主题，可能是 oklch() 格式，本工具解析不了（显示 0 是解析失败不是真 0）；')
console.log('提示：间距是否统一、对比度是否够，都要结合「信息重要程度」判断；')
console.log('      上面的数字只是让判断有依据，不是及格线。')
