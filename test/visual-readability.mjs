// 视觉可读性：面板不能透底（第 127 轮做，第 129 轮改成像素级判据）
//
// ⚠ 第 141 轮改标题：原第一行写的是「面板不能透底，N ▾ 要够大」——
//   后半句是**假的**。这个文件从第 129 轮起就只有两条断言（夹具自证 + maxDelta），
//   两条量的都是「透不透底」。那个三角形它一个字节都没测过，
//   而 tools/gen-test-table.mjs 的 PURPOSE 表里还跟着写「N ▾ 走 SVG 且墨迹≥5px」。
//   一句话在文件头、一句话在清单表里，两处都在替一条不存在的断言作证。
//   「N ▾ 够不够大」现在由 test/chevron-ink.mjs 量（同夹具渲两遍，唯一变量是三角画不画）。
//   这里只管透底，标题也只写透底。
//
// ⚠ 为什么从「读声明值」改成「读屏幕像素」——
// 产品对标十三审的实测：
//   「M10 给外层 .node 加 opacity:.8（声明 alpha 一个字不动，实际合成 .93×.8=.744）
//    → ✓ 4/4 全绿 exit=0，而面板内 28.6% 像素改变 / 最大级差 59（基线是 17）」
//   「第 ① 条断言读的是 getComputedStyle(card).backgroundImage 里的声明值，
//    不是屏幕上的像素。任何让面板变透的改法（外层 opacity、mix-blend-mode、
//    filter:opacity()、祖先 opacity），它一条都抓不到 ——
//    和它想取代的『真机截图读成验收通过』是同一类错，只降了一层。」
//
// 所以这一版照他给的夹具做：
//   ① 正文墙插到 #overlay **前面**（并用 elementFromPoint 自证夹具对）
//   ② 同一夹具渲染两次：背后铺正文 / 背后铺纯色（字色透明、亮度一致）
//   ③ animations:'disabled' 关掉无限动画
//   ④ 面板矩形**内缩 18 CSS px**（避开 14px 圆角，否则圆角外的字会算成面板内）
//   ⑤ 逐像素比，看**最大级差**（不是「改变的像素数」—— 抗锯齿让任何非零差异都算改变，
//      那个指标从 .58 到 1.0 几乎不动，是错的）
//
// 判据：最大级差 ≤ 8（真不透明下实测 0；.97 是 7；.93 是 17，1x 下仍能读出字形）
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 8950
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

// 一次渲染：背后铺什么由 withText 决定
async function shoot(browser, withText) {
  const server = await startServer(PORT, { sessions: { P1: mk(), k1: mk(), k2: mk(), k3: mk() } })
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 2400, hour: 14,
    context: { viewport: { width: 760, height: 620 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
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
  // ⚠ 正文墙插到 #overlay **前面**（他实测：appendChild 到 body 末尾 + z-index:0 会盖住面板，
  //   那个夹具量不到透底，只能量声明值）
  const probe = await page.evaluate((withText) => {
    document.body.style.margin = '0'
    document.body.style.background = '#0b0f0d'
    const wall = document.createElement('div')
    wall.id = 'text-wall'
    // 两种模式亮度一致，只有「有没有字形」不同 —— 这样才能把「被文字改变」单独量出来
    wall.style.cssText = 'position:fixed;inset:0;color:' + (withText ? '#e8e8e8' : 'transparent') +
      ';font:14px/1.7 system-ui;padding:16px;overflow:hidden;white-space:pre-wrap;background:#0b0f0d'
    wall.textContent = Array.from({ length: 40 }, (_, i) =>
      '第 ' + (i + 1) + ' 行正文：核对维修报账与加油台账的口径。').join('\n')
    const overlay = document.getElementById('overlay') || document.querySelector('.dsh-pitwall-node').parentElement
    overlay.parentElement.insertBefore(wall, overlay)
    // 自证夹具：面板矩形中心点必须命中面板，不能命中墙
    const card = document.querySelector('.dsh-pitwall-card')
    const r = card.getBoundingClientRect()
    const pts = []
    for (let gy = 1; gy <= 3; gy += 1) for (let gx = 1; gx <= 3; gx += 1) {
      const el = document.elementFromPoint(r.left + (r.width * gx) / 4, r.top + (r.height * gy) / 4)
      pts.push(el !== null && el.closest('.dsh-pitwall-node') !== null)
    }
    return { hits: pts.filter(Boolean).length, total: pts.length, rect: { x: r.left, y: r.top, w: r.width, h: r.height } }
  }, withText)
  const buf = await page.screenshot({ animations: 'disabled' })
  await ctx.close()
  server.close()
  return { buf, probe }
}

const browser = await launch()
const withT = await shoot(browser, true)
const withoutT = await shoot(browser, false)
await browser.close()

console.log('=== 夹具自证 ===')
console.log('  面板矩形中心 9 点命中面板: ' + withT.probe.hits + '/' + withT.probe.total)
console.log('  矩形: ' + JSON.stringify(withT.probe.rect))
console.log('')
check('**夹具自证：面板矩形内 9 点全命中面板**（否则量的是别的东西）',
  withT.probe.hits === withT.probe.total, withT.probe.hits + '/' + withT.probe.total)

// 逐像素比：面板矩形内缩 18px（避开 14px 圆角）
// ⚠ 不引 pngjs / sharp（这台机器上都没有）。用浏览器自己的 canvas 解码 ——
// 这个项目一贯的规矩：能用浏览器就别加依赖。
const pixel = await (async () => {
  const b2 = await launch()
  const c2 = await b2.newContext()
  const p2 = await c2.newPage()
  const r = await p2.evaluate(async (arg) => {
    const load = (b64) => new Promise((res, rej) => {
      const im = new Image()
      im.onload = () => res(im)
      im.onerror = rej
      im.src = 'data:image/png;base64,' + b64
    })
    const [ia, ib] = await Promise.all([load(arg.a), load(arg.b)])
    const cv = document.createElement('canvas')
    cv.width = ia.width
    cv.height = ia.height
    const g = cv.getContext('2d')
    g.drawImage(ia, 0, 0)
    const da = g.getImageData(0, 0, cv.width, cv.height).data
    g.clearRect(0, 0, cv.width, cv.height)
    g.drawImage(ib, 0, 0)
    const db = g.getImageData(0, 0, cv.width, cv.height).data
    const PAD = 18
    const x0 = Math.max(0, Math.round(arg.rect.x + PAD))
    const y0 = Math.max(0, Math.round(arg.rect.y + PAD))
    const x1 = Math.min(cv.width, Math.round(arg.rect.x + arg.rect.w - PAD))
    const y1 = Math.min(cv.height, Math.round(arg.rect.y + arg.rect.h - PAD))
    let changed = 0, total = 0, maxDelta = 0
    const deltas = []
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const i = (y * cv.width + x) * 4
        const d = Math.round((Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3)
        total += 1
        if (d > 0) changed += 1
        if (d > maxDelta) maxDelta = d
        deltas.push(d)
      }
    }
    deltas.sort((p, q) => p - q)
    return { changedPct: total === 0 ? 0 : Math.round((changed / total) * 1000) / 10, maxDelta, p99: deltas.length === 0 ? 0 : deltas[Math.floor(deltas.length * 0.99)], total }
  }, { a: withT.buf.toString('base64'), b: withoutT.buf.toString('base64'), rect: withT.probe.rect })
  await b2.close()
  return r
})()

// ⚠ 第 141 轮：原来这里写的是 if (pixel !== null) { ...断言... } else { console.log('（pngjs 不可用，跳过像素级比对）') }。
//   两处都是假的：
//     ① 根本没用 pngjs —— 解码走的是浏览器自己的 canvas（见上面那段注释）；
//     ② `pixel` 是上面那个 IIFE 的返回值，任何路径都返回对象，**永远不为 null**。
//        于是 else 分支是死代码，而 if 分支里那条断言看上去被「保护」着 ——
//        真要有一天 pixel 变成 null，它会打印一行「跳过」然后 exit 0，
//        汇总里这一组照样是绿的。这正是 audit.mjs 反复说的「跳过 = 这条断言废了」。
//   现在没有分支：量不出来就直接失败。
if (pixel === null || pixel === undefined || typeof pixel.maxDelta !== 'number') {
  console.log('✗ 像素比对没跑出结果（不是「跳过」，是失败）')
  process.exit(1)
}
console.log('=== 面板内逐像素比（背后有正文 vs 背后纯色，亮度一致）===')
console.log('  采样像素: ' + pixel.total)
console.log('  被改变: ' + pixel.changedPct + '%   最大级差: ' + pixel.maxDelta + '   p99: ' + pixel.p99)
console.log('')
check('**面板内最大级差 ≤ 8**（他实测：不透明=0、.97=7、.93=17、外层 opacity:.8 的变异=59）',
  pixel.maxDelta <= 8, 'maxDelta=' + pixel.maxDelta)

console.log('')
console.log(failed === 0
  ? '视觉可读性：像素级不透底 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
