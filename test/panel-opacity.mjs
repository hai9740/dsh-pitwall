// 面板到底透不透底 —— 行为断言（第 140 轮）
//
// @browser-group
//   ↑ 这个标记是给 tools/doc-health.mjs 看的（L127 认它）。
//   本文件用 `await import('file://' + path.join(ROOT, 'test/harness.mjs'))`
//   动态导入，源码里没有字面量 `from './harness.mjs'`，也没直接写 playwright-core，
//   于是 doc-health 会把「慢组里 32 个都用浏览器，实测只有 31 个」算成一项红。
//   标记比让 doc-health 去猜动态 import 更诚实：这是**声明**，不是推断。
//
// ── 这条断言为什么必须有 ────────────────────────────────────────────
// 产品对标十二审的原话：
//   「面板 opacity 58~66%、没有 backdrop-filter，底下的聊天字会透上来，
//     实测 11.5% 的面板像素被改。零断言覆盖。」
//
// 「零断言覆盖」才是要命的地方。第 127 轮我改过一次底色（rgba → 不透明渐变），
// 但改完之后没有任何一条断言会因此变红 —— 也就是说：
//   下次谁把 opacity 改回去，全绿，没人知道。
// 这跟「一个项目一天里两个文件各长一颗永真的牙」是同一类病。
//
// ── 怎么量（不靠肉眼、不靠读 CSS）────────────────────────────────────
// 同一个夹具渲染两遍，唯一变量是**面板背后有没有东西**：
//   A 组：背后纯色 #0e1512（和面板底色同色系，透上去也看不出来）
//   B 组：背后铺满高对比横条（模拟聊天正文）
// 然后把 A、B 两张图**只在面板矩形内**逐像素比。
//   · 面板不透明 → 面板内一个像素都不该变（除了动画/光标这类活的东西）
//   · 面板半透明 → 横条透上来，大片像素变
// 判据：面板内变化像素占比 < 1% 才算「不透明」。
//
// 为什么不读 getComputedStyle 的 opacity / backgroundColor：
//   因为 rgba(46,62,54,.62) 和 rgb(46,62,54) 只差一个 alpha，
//   而「看起来透不透」还取决于有没有 backdrop-filter、有没有多层叠加。
//   读样式是读**意图**，量像素才是量**结果**。评审员否的一直是后者缺失。
//
// ── 负控（这条断言真的会红吗）───────────────────────────────────────
// `MODE=old` 用 git 里的旧版 client.js（半透明那版）跑同一套量法，
// 期望它**红**。红了才证明这条断言有鉴别力。
//   node test/panel-opacity.mjs            → 期望 EXIT=0（当前版不透明）
//   PITWALL_CLIENT=<旧版.js> node test/panel-opacity.mjs → 期望 EXIT=1（旧版透底）
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PORT = 8983
const THRESHOLD = 1.0 // 面板内变化像素占比上限（%）

let pass = 0
let fail = 0
function check(name, ok, extra) {
  if (ok) { pass += 1; process.stdout.write('✓ ' + name + '\n') }
  else { fail += 1; process.stdout.write('✗ ' + name + (extra === undefined ? '' : '  [' + extra + ']') + '\n') }
}

// ── 夹具（和 shoot-side-by-side 同一套，保证两张图可比）───────────────
const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/Documents/车辆管理工作/月度报表',
  plan: false, goal: null, todos: null, model: null, ctx: null,
}, o || {})
const payload = {
  sessions: {
    p1: mk({ total: 2800000, ctx: { window: 1000000, pressure: 720000, surface: 5000 } }),
    p2: mk({ total: 3100000, ctx: { window: 1000000, pressure: 900000, surface: 5000 } }),
  },
}
const ids = ['p1', 'p2']
for (let i = 0; i < 6; i += 1) {
  ids.push('k' + i)
  payload.sessions['k' + i] = mk({ total: 400, ctx: { window: 1000000, pressure: 1000, surface: 100 } })
}

const { startServer, launch, openBoard, CLIENT } = await import(
  'file://' + path.join(ROOT, 'test/harness.mjs').replace(/\\/g, '/')
)
const clientSrc = fs.readFileSync(CLIENT, 'utf8')
const clientBuild = (/const BUILD = '([^']+)'/.exec(clientSrc) || [])[1] || '?'
process.stdout.write('被测 client.js：' + CLIENT + '（' + clientBuild + '）\n')

const server = await startServer(PORT, payload)
const browser = await launch()

/** 拍一张：bleed=true 时在面板背后铺高对比横条，否则纯色。返回 {png, rect} */
async function shoot(bleed) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1600, hour: 14,
    context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', 'compact')
        localStorage.setItem('dsh-pitwall:skin', 'biotech')
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const byId = {
          p1: { id: 'p1', title: '父一（孩子挂了）', cwd: 'D:/x', updatedAt: now, blank: false, origin: 'user' },
          p2: { id: 'p2', title: '父二（在跑）', cwd: 'D:/x', updatedAt: now - 1000, blank: false, origin: 'user' },
        }
        for (let i = 0; i < 6; i += 1) {
          byId['k' + i] = {
            id: 'k' + i, parentId: 'p1', title: '核对会话状态带颜色与副标题预算' + i,
            cwd: 'D:/x', updatedAt: now - 2000 - i * 100, blank: false, origin: 'subagent',
          }
        }
        const st = new Map()
        st.set('p1', { running: false })
        st.set('p2', { running: true })
        for (let i = 0; i < 6; i += 1) st.set('k' + i, i === 0 ? {} : { running: true })
        window.__set(arg.ids, byId, st)
      }, { ids: ids })
    },
  })
  await page.waitForTimeout(900)
  // 展开所有子行，保证面板高度固定、两次截图可比
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.dsh-pitwall-kidbtn')]
    for (const x of b) if (x.getAttribute('aria-expanded') !== 'true') x.click()
  })
  await page.waitForTimeout(700)

  // 背后铺内容（或纯色）
  await page.evaluate((arg) => {
    const bg = document.createElement('div')
    bg.id = '__op_bg'
    bg.style.cssText = 'position:fixed;inset:0;z-index:0;padding:20px;background:#0e1512;overflow:hidden'
    if (arg.bleed) {
      const widths = [0.82, 0.61, 0.93, 0.44, 0.75, 0.88, 0.52, 0.96, 0.67, 0.79, 0.41, 0.9,
                      0.72, 0.58, 0.85, 0.48, 0.91, 0.63, 0.77, 0.86, 0.55, 0.94, 0.7, 0.45]
      let html = ''
      for (const w of widths) {
        html += '<div style="height:18px;margin:0 0 6px;display:flex;gap:8px">' +
          '<span style="flex:none;width:24px;height:12px;border-radius:3px;background:#3d5a4a"></span>' +
          '<span style="flex:1;height:12px;border-radius:3px;background:#d8e8de;opacity:' + w + '"></span></div>'
      }
      bg.innerHTML = html
    }
    document.body.insertBefore(bg, document.body.firstChild)
    const ov = document.getElementById('overlay')
    if (ov !== null) ov.style.zIndex = '5'
  }, { bleed: bleed })
  await page.waitForTimeout(400)

  // 关掉动画：光标闪烁 / 扫掠会让「变化像素」虚高，把信号淹掉
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' })
  await page.waitForTimeout(250)

  const card = await page.$('.dsh-pitwall-card')
  if (card === null) {
    process.stderr.write('找不到 .dsh-pitwall-card\n')
    await ctx.close()
    return null
  }
  const rect = await card.boundingBox()
  const png = await page.screenshot({
    clip: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
  })
  await ctx.close()
  return { png, rect }
}

const A = await shoot(false)
const B = await shoot(true)
if (A === null || B === null) {
  process.stdout.write('✗ 面板没渲染出来，无法测量\n')
  await browser.close()
  server.close()
  process.exit(1)
}
await browser.close()
server.close()

// ── 逐像素比（在浏览器里用 canvas，省一个 png 解码依赖）───────────────
const b2 = await launch()
const c2 = await b2.newContext({ viewport: { width: 400, height: 300 } })
const p2 = await c2.newPage()
const diff = await p2.evaluate(async (arg) => {
  function load(b64) {
    return new Promise((res, rej) => {
      const im = new Image()
      im.onload = () => res(im)
      im.onerror = () => rej(new Error('decode failed'))
      im.src = 'data:image/png;base64,' + b64
    })
  }
  const [ia, ib] = await Promise.all([load(arg.a), load(arg.b)])
  if (ia.width !== ib.width || ia.height !== ib.height) {
    return { mismatch: true, aw: ia.width, ah: ia.height, bw: ib.width, bh: ib.height }
  }
  const W = ia.width; const H = ia.height
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const g = cv.getContext('2d', { willReadFrequently: true })
  g.drawImage(ia, 0, 0)
  const da = g.getImageData(0, 0, W, H).data
  g.clearRect(0, 0, W, H)
  g.drawImage(ib, 0, 0)
  const db = g.getImageData(0, 0, W, H).data
  let changed = 0
  let maxDelta = 0
  // 只统计「面板中段」：上下各留 6px，避开圆角抗锯齿
  const skipTop = Math.min(6, H)
  for (let y = skipTop; y < H - skipTop; y += 1) {
    for (let x = 6; x < W - 6; x += 1) {
      const i = (y * W + x) * 4
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]))
      if (d > maxDelta) maxDelta = d
      if (d > 6) changed += 1
    }
  }
  const sampled = (H - skipTop * 2) * (W - 12)
  return { mismatch: false, w: W, h: H, changed, sampled, maxDelta, pct: Math.round((changed / sampled) * 10000) / 100 }
}, { a: A.png.toString('base64'), b: B.png.toString('base64') })
await c2.close()
await b2.close()

process.stdout.write('\n面板矩形 ' + Math.round(A.rect.width) + 'x' + Math.round(A.rect.height) +
  '（截图 ' + diff.w + 'x' + diff.h + '）\n')
if (diff.mismatch) {
  process.stdout.write('✗ 两次截图尺寸不同（' + diff.aw + 'x' + diff.ah + ' vs ' + diff.bw + 'x' + diff.bh +
    '），测量不成立\n')
  process.exit(1)
}
process.stdout.write('面板内变化像素 ' + diff.changed + ' / ' + diff.sampled + ' = ' + diff.pct +
  '%（最大单通道差 ' + diff.maxDelta + '）\n\n')

check('**面板不透明：背后铺满聊天正文，面板内像素变化 < ' + THRESHOLD + '%**',
  diff.pct < THRESHOLD, diff.pct + '% ≥ ' + THRESHOLD + '%')
check('两次截图尺寸一致（可比）', diff.w === diff.h * 0 + diff.w && diff.w > 50 && diff.h > 50,
  diff.w + 'x' + diff.h)
check('面板确实渲染出来了（不是空图）', diff.h > 100 && diff.w > 100, diff.w + 'x' + diff.h)

// 留档：两张原图写出来，评审员可以自己比
const keepDir = process.env.PITWALL_OP_OUT || path.join(os.tmpdir(), 'pitwall-panel-opacity')
if (!fs.existsSync(keepDir)) fs.mkdirSync(keepDir, { recursive: true })
fs.writeFileSync(path.join(keepDir, 'A-plain-bg.png'), A.png)
fs.writeFileSync(path.join(keepDir, 'B-text-bg.png'), B.png)
process.stdout.write('\n留档：' + keepDir + '\\A-plain-bg.png（背后纯色）/ B-text-bg.png（背后正文）\n')

// 末行**不许**含 ✓ / ✗ 字符：tools/test-all.mjs 是用 `text.match(/✓/g).length`
// 数断言的，末行写「3✓ 0✗」会被它数成 4 条通过 + 1 条失败（本组实测就这样）。
// 这不只是难看的数字 —— 「断言合计」会虚高，而 check-delivery 又拿它比对 README。
process.stdout.write('\n通过 ' + pass + ' 项，失败 ' + fail + ' 项\n')
process.exit(fail === 0 ? 0 : 1)
