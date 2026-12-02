// 「N ▾」那个三角形到底画出来多高 —— 量屏幕像素（第 141 轮）
//
// ── 为什么必须有这一条 ─────────────────────────────────────────────
// `test/visual-readability.mjs` 文件头第一行写着：
//   「视觉可读性：面板不能透底，N ▾ 要够大（第 127 轮做，第 129 轮改成像素级判据）」
// 而它全文只有两条断言：夹具自证 + maxDelta ≤ 8。**两条都是量的「透不透底」。**
// 「N ▾ 要够大」这句话从第 129 轮起就没有任何断言在管它了 ——
// 而 `tools/gen-test-table.mjs` 的 PURPOSE 表里还写着「N ▾ 走 SVG 且墨迹≥5px」。
// 产品对标十二审的原话是：
//   「9px 字号、墨迹只有 3px 高；而代码自己写着『小图标四个都走 SVG，不用符号字符
//     （↻ ⇥ × ▾）』，周期按钮也确实用了 IconCaret()，**唯独这个 N ▾ 还是 9px 符号字符**
//     —— 这是自相矛盾，不只是观感。」
// 第 127 轮把符号字符换成了 SVG（client.js:5926-5937），
// 但**换完之后没人量过它现在到底多高**。CSS 注释里那句
// 「在 12px 下实测约 5.4px 墨迹（11px 只有 4.95px，差 0.05 没过线）」
// 是手写在注释里的数，不是断言跑出来的数。
//
// ── 怎么量（不读 CSS、不读 SVG 属性，只读屏幕）─────────────────────
// 同一个夹具渲染两遍，唯一变量是**三角形画不画**：
//   A：正常
//   B：给 .dsh-pitwall-kidmore-ico 加 visibility:hidden（按钮、数字、边框全在，只是三角不画）
// 在按钮矩形内逐像素比，把 A/B 不同的像素收集起来，量它们的**纵向跨度**（CSS px）。
// 判据：≥6px。
// 为什么不是 5px：产品对标十二审的评审线是 5px（他实测旧符号字符 3px）。
// 但第 141 轮把盒子从 12px 调到 13px 之前，12px 量出来**恰好 5px** ——
// 压在线上等于没有余量，换 DPI 或换字体就可能掉到 4px。
// 所以门槛定 6px（过线 + 至少 1px 余量），当前 13px 实测 7px。
// 负控：PITWALL_CHEVRON_BOX=12px → 5px 必红；=10px → 4px 必红。
//
// ── 负控 ──────────────────────────────────────────────────────────
//   PITWALL_CHEVRON_BOX=12px 跑一次 → 期望红（5px < 6px，正是第 127 轮那版的值）
//   PITWALL_CHEVRON_BOX=13px 跑一次 → 期望绿（当前值，7px）
// 这个变量只在测试里覆盖 CSS 变量，不改产品代码。
//
// @browser-group —— 这个组用浏览器（tools/doc-health.mjs:127 靠这个标记认出来）。
// 不写的话它会被算成「非浏览器组」，doc-health 那条
// 「慢组 N 个且都用浏览器」就会红（第 99 轮踩过一次同样的坑）。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PORT = 8900
const MIN_INK = 6.0
const BOX = process.env.PITWALL_CHEVRON_BOX || ''

let pass = 0
let fail = 0
function check(name, ok, extra) {
  if (ok) { pass += 1; process.stdout.write('✓ ' + name + '\n') }
  else { fail += 1; process.stdout.write('✗ ' + name + (extra === undefined ? '' : '  [' + extra + ']') + '\n') }
}

const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})
const payload = { sessions: { P1: mk({ total: 200000 }) } }
const ids = ['P1']
for (let i = 1; i <= 3; i += 1) {
  ids.push('k' + i)
  payload.sessions['k' + i] = mk()
}

const { startServer, launch, openBoard, CLIENT } = await import(
  'file://' + path.join(ROOT, 'test/harness.mjs').replace(/\\/g, '/')
)
process.stdout.write('被测 client.js：' + CLIENT + '\n')
if (BOX !== '') process.stdout.write('覆盖三角盒子尺寸：' + BOX + '（负控）\n')

const server = await startServer(PORT, payload)
const browser = await launch()

/** hidden=true 时不画三角形。返回 {png, rect}（rect 是按钮的 CSS 矩形） */
async function shoot(hidden) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1800, hour: 14,
    context: { viewport: { width: 820, height: 640 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '1', hinted: '1', width: 'full', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const byId = { P1: { id: 'P1', title: 'P1-三个孩子', cwd: 'D:/x', updatedAt: now, blank: false, origin: 'user' } }
        const st = new Map()
        for (let i = 1; i <= 3; i += 1) {
          byId['k' + i] = { id: 'k' + i, parentId: 'P1', title: 'k' + i, cwd: 'D:/x', updatedAt: now - i * 60000, blank: false, origin: 'subagent' }
          st.set('k' + i, {})
        }
        window.__set(arg.ids, byId, st)
      }, { ids: ids })
    },
  })
  await page.waitForTimeout(1500)
  // 负控：只覆盖尺寸，不动产品代码
  if (BOX !== '') {
    await page.addStyleTag({ content:
      '.dsh-pitwall-kidbtn .dsh-pitwall-kidmore-ico,' +
      '.dsh-pitwall-kidbtn .dsh-pitwall-kidmore-ico .dsh-pitwall-ico' +
      '{width:' + BOX + '!important;height:' + BOX + '!important;flex:0 0 ' + BOX + '!important}' })
    await page.waitForTimeout(200)
  }  // 关掉一切动画与过渡，免得光标闪烁混进「墨迹」
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' })
  await page.waitForTimeout(200)

  const btn = await page.$('.dsh-pitwall-kidbtn')
  if (btn === null) {
    process.stderr.write('找不到 .dsh-pitwall-kidbtn\n')
    await ctx.close()
    return null
  }
  const rect = await btn.boundingBox()
  const btnText = await page.evaluate(() => {
    const b = document.querySelector('.dsh-pitwall-kidbtn')
    return b === null ? null : { text: b.textContent, aria: b.getAttribute('aria-label'), expanded: b.getAttribute('aria-expanded') }
  })
  if (hidden) {
    await page.evaluate(() => {
      const s = document.createElement('style')
      s.textContent = '.dsh-pitwall-kidmore-ico{visibility:hidden!important}'
      document.head.appendChild(s)
    })
    await page.waitForTimeout(200)
  }
  const png = await page.screenshot({
    clip: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    animations: 'disabled',
  })
  await ctx.close()
  return { png, rect, btnText }
}

const A = await shoot(false)
const B = await shoot(true)
if (A === null || B === null) {
  process.stdout.write('✗ 找不到折叠按钮，测不了\n')
  await browser.close(); server.close(); process.exit(1)
}
await browser.close(); server.close()

process.stdout.write('\n按钮矩形 ' + Math.round(A.rect.width) + 'x' + Math.round(A.rect.height) +
  '（截图 ' + Math.round(A.rect.width) + 'x' + Math.round(A.rect.height) + '）\n')
process.stdout.write('按钮文本=' + JSON.stringify(A.btnText) + '\n')

// ── 逐像素比，量墨迹纵向跨度 ─────────────────────────────────────
const b2 = await launch()
const c2 = await b2.newContext({ viewport: { width: 300, height: 200 } })
const p2 = await c2.newPage()
const ink = await p2.evaluate(async (arg) => {
  const load = (b64) => new Promise((res, rej) => {
    const im = new Image()
    im.onload = () => res(im)
    im.onerror = rej
    im.src = 'data:image/png;base64,' + b64
  })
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
  // 只收集「A 有、B 没有」的像素（即三角自己画出来的那些）
  //
  // ⚠ 第 141 轮第一版这里写错了：只要某一行有**一个** d>8 的像素就把它算进跨度，
  //   于是抗锯齿的羽化边缘把 9px 盒子也撑成「5px 墨迹」，负控两个全绿 ——
  //   一条对 9px 和 12px 都给绿灯的断言，等于没有断言。
  //   改成：某一行至少要有 MIN_ROW_PX 个像素被改，才算「这一行有墨迹」；
  //   再在**这些行**里量跨度。三角形是实心的，中间行每行有 4~10 个像素；
  //   而羽化边缘每行只有 1~2 个。用 3 做门槛能把两者分开。
  const MIN_ROW_PX = 3
  const rowHits = new Array(H).fill(0)
  const colHits = new Array(W).fill(0)
  let n = 0
  let maxD = 0
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]))
      if (d > 8) {
        n += 1
        if (d > maxD) maxD = d
        rowHits[y] += 1
        colHits[x] += 1
      }
    }
  }
  if (n === 0) return { mismatch: false, n: 0, inkH: 0, inkW: 0, maxD: 0, solidRows: 0, minRowPx: MIN_ROW_PX }
  const solid = []
  for (let y = 0; y < H; y += 1) if (rowHits[y] >= MIN_ROW_PX) solid.push(y)
  const solidCols = []
  for (let x = 0; x < W; x += 1) if (colHits[x] >= MIN_ROW_PX) solidCols.push(x)
  const inkH = solid.length === 0 ? 0 : Math.max(...solid) - Math.min(...solid) + 1
  const inkW = solidCols.length === 0 ? 0 : Math.max(...solidCols) - Math.min(...solidCols) + 1
  return { mismatch: false, n, inkH, inkW, maxD, solidRows: solid.length, minRowPx: MIN_ROW_PX }
}, { a: A.png.toString('base64'), b: B.png.toString('base64') })
await c2.close(); await b2.close()

if (ink.mismatch) {
  process.stdout.write('✗ 两次截图尺寸不同，测量不成立\n')
  process.exit(1)
}

process.stdout.write('三角墨迹：' + ink.n + ' 像素，纵向 ' + ink.inkH + 'px，横向 ' + ink.inkW +
  'px（实心行 ' + ink.solidRows + ' 行，每行门槛 ' + ink.minRowPx + ' 像素；最大单通道差 ' + ink.maxD + '）\n\n')

check('**三角形真的画出来了**（否则下面那条恒真）', ink.n > 0, ink.n + ' 像素')
check('**三角墨迹纵向 ≥ ' + MIN_INK + 'px**（评审员线 5px；12px 盒子恰好 5px 压在线上，故门槛提到 6px 留余量）',
  ink.inkH >= MIN_INK, ink.inkH + 'px < ' + MIN_INK + 'px')
check('**按钮里的数字还在文本里**（读屏要读「3」）',
  A.btnText !== null && /3/.test(A.btnText.text), A.btnText === null ? 'null' : A.btnText.text)
check('**可访问名带数字**（getByRole name:/3/ 要能命中）',
  A.btnText !== null && /3/.test(String(A.btnText.aria)), A.btnText === null ? 'null' : String(A.btnText.aria))
check('**按钮有 aria-expanded**（折叠态要能读出来）',
  A.btnText !== null && (A.btnText.expanded === 'true' || A.btnText.expanded === 'false'),
  A.btnText === null ? 'null' : String(A.btnText.expanded))

const keepDir = process.env.PITWALL_CHEVRON_OUT || path.join(os.tmpdir(), 'pitwall-chevron-ink')
if (!fs.existsSync(keepDir)) fs.mkdirSync(keepDir, { recursive: true })
fs.writeFileSync(path.join(keepDir, 'A-with-chevron.png'), A.png)
fs.writeFileSync(path.join(keepDir, 'B-no-chevron.png'), B.png)
process.stdout.write('留档：' + keepDir + '\\A-with-chevron.png（有三角）/ B-no-chevron.png（无三角）\n')

process.stdout.write('\n通过 ' + pass + ' 项，失败 ' + fail + ' 项\n')
process.exit(fail === 0 ? 0 : 1)
