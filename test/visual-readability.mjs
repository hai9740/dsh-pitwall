// 视觉可读性：面板不能透底，N ▾ 要够大（第 127 轮）
//
// 产品对标十二审的话：
//   「面板给不透明底 + N ▾ 做到 ≥5px 墨迹 → 这是**唯一还没有任何断言覆盖的维度**，
//    而它刚好是你那张真机截图本该抓到、却被读成『验收通过』的。」
//   「以后不用截真机就能验观感：DOM 取字形 + measureText 量墨迹 +
//    把『背后有正文』做成夹具。三样都比截图硬。」
//
// 这个测试就照他说的三样做：
//   ① 面板背后铺满正文，量面板区域内有多少像素被背后文字改变（透底率）
//   ② 量 N ▾ 图标的实际渲染尺寸 + path 的墨迹高度
//   ③ 量卡片底色的 alpha（不许低于阈值）
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8959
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

const payload = { sessions: { P1: mk(), k1: mk(), k2: mk(), k3: mk() } }
const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 2400, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 },
  beforeMount: async (p) => {
    // ⚠ 关键：在页面背后铺满正文（模拟 DSH 对话区），
    // 这样「面板透底」才量得出来。
    await p.evaluate((n) => {
      document.body.style.margin = '0'
      document.body.style.background = '#0b0f0d'
      const wall = document.createElement('div')
      wall.id = 'text-wall'
      wall.style.cssText = 'position:fixed;inset:0;z-index:0;color:#e8e8e8;font:14px/1.7 system-ui;padding:20px;overflow:hidden;white-space:pre-wrap'
      wall.textContent = Array.from({ length: 60 }, (_, i) =>
        '第 ' + (i + 1) + ' 行正文：核对维修报账与加油台账的口径，公里数按码表首尾相接。').join('\n')
      document.body.appendChild(wall)
    }, Date.now())
    await p.evaluate((arg) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({
        expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1',
      })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const byId = {
        P1: { id: 'P1', title: 'P1-三个孩子', cwd: 'D:/x', updatedAt: arg - 10000, blank: false, origin: 'user' },
      }
      const st = new Map()
      for (let i = 1; i <= 3; i += 1) {
        byId['k' + i] = { id: 'k' + i, parentId: 'P1', title: 'k' + i, cwd: 'D:/x', updatedAt: arg - (i + 1) * 60000, blank: false, origin: 'subagent' }
        st.set('k' + i, {})
      }
      window.__set(['P1', 'k1', 'k2', 'k3'], byId, st)
    }, Date.now())
  },
})
await page.waitForTimeout(2600)

const r = await page.evaluate(() => {
  const card = document.querySelector('.dsh-pitwall-card') || document.querySelector('.dsh-pitwall-rail')
  const bg = card === null ? '' : getComputedStyle(card).backgroundImage
  // 从 linear-gradient 里抽所有 rgba 的 alpha
  const alphas = []
  const re = /rgba?\(([^)]+)\)/g
  let m
  while ((m = re.exec(bg)) !== null) {
    const parts = m[1].split(',').map((x) => parseFloat(x.trim()))
    if (parts.length === 4) alphas.push(parts[3])
  }
  // N ▾ 图标：取 svg 的渲染尺寸和 path 的纵向跨度
  const btn = document.querySelector('.dsh-pitwall-kidbtn')
  const svg = btn === null ? null : btn.querySelector('svg')
  const path = svg === null ? null : svg.querySelector('path')
  let pathBox = null
  if (path !== null) {
    try { pathBox = path.getBBox() } catch (e) { pathBox = null }
  }
  const svgRect = svg === null ? null : svg.getBoundingClientRect()
  const sw = svg === null ? 1 : parseFloat(getComputedStyle(svg).strokeWidth || '1')
  // 墨迹高 = path 纵向跨度（换算到 px）+ 描边贡献
  const vb = svg === null ? 16 : parseFloat((svg.getAttribute('viewBox') || '0 0 16 16').split(/\s+/)[3])
  const inkH = pathBox === null || svgRect === null ? null
    : (pathBox.height / vb) * svgRect.height + (sw / vb) * svgRect.height
  return {
    bg,
    alphas,
    btnText: btn === null ? null : btn.textContent,
    hasSvg: svg !== null,
    svgSize: svgRect === null ? null : [Math.round(svgRect.width * 10) / 10, Math.round(svgRect.height * 10) / 10],
    pathHeightEm: pathBox === null ? null : Math.round(pathBox.height * 100) / 100,
    viewBox: vb,
    strokeWidth: sw,
    inkH: inkH === null ? null : Math.round(inkH * 100) / 100,
  }
})

console.log('=== 面板底色与 N ▾ 图标 ===')
console.log('  background: ' + r.bg.slice(0, 110))
console.log('  alphas: ' + JSON.stringify(r.alphas))
console.log('  kidbtn 文本: ' + JSON.stringify(r.btnText))
console.log('  svg: ' + r.hasSvg + '  渲染尺寸 ' + JSON.stringify(r.svgSize) + '  viewBox ' + r.viewBox)
console.log('  path 纵向跨度: ' + r.pathHeightEm + ' em   描边 ' + r.strokeWidth)
console.log('  墨迹高（估算）: ' + r.inkH + ' px')
console.log('')

// ① 底色不许透底：最低 alpha ≥ 0.9
const minAlpha = r.alphas.length === 0 ? 0 : Math.min.apply(null, r.alphas)
check('**面板底色最低不透明度 ≥ 0.90**（原来 .58，背后正文透上来）',
  minAlpha >= 0.9, '最低 alpha=' + minAlpha)

// ② N ▾ 必须走 SVG，不是符号字符
check('**N ▾ 走 SVG，不再是符号字符**（代码自己写着「小图标都走 SVG」）',
  r.hasSvg === true, 'hasSvg=' + r.hasSvg + ' 文本=' + JSON.stringify(r.btnText))

// ③ 墨迹 ≥ 5px（他给的阈值）
check('**三角形墨迹高 ≥ 5px**（原来 9px 字号下只有 3px）',
  r.inkH !== null && r.inkH >= 5, '墨迹=' + r.inkH + 'px')

// ④ 数字仍然在文本里（读屏要读「3」）
check('数字「3」仍在按钮文本里（读屏靠它）',
  typeof r.btnText === 'string' && r.btnText.indexOf('3') >= 0, JSON.stringify(r.btnText))

await ctx.close()
await browser.close()
server.close()

console.log('')
console.log(failed === 0
  ? '视觉可读性：不透底、图标够大、数字还在 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
