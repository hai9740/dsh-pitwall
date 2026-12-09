// 收起态窄条上的「来源图标 + 阶段徽章」（第 165 轮）
//
// 为什么要有这一组：第 143 轮把提供商图标上了会话行，但收起态那 44px 窄条仍是
// 一串同色方点 —— 一个点一条会话，颜色只说阶段、不说这是谁的会话。
// 这一轮把方点的「脸」换成来源图标（复用展开行同一张 PROVIDER_IMG、同一套翻色规则），
// 右下角 7px 小圆点用阶段徽章（等我橙 / 失败红 / 未读金），阶段信息一个都没丢：
// 主数字和色条仍按阶段汇总，徽章只是第二编码。
//
// 这组夹具有两个易踩的点：
//   ① 有「等我 / 失败」时面板会自动弹开（产品既有行为），必须先点收起（-x）才能看到窄条；
//   ② 图标是品牌色，不能只量对比度（对比度只回答「看不看得见」，不回答「画的是哪家」），
//      所以除了墨水覆盖率，还要比 8x8 二值指纹 —— 八家来源必须画出八张不同的图。
import { startServer, launch, openBoard } from './harness.mjs'

const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const A = [
  { id: 'S0', title: 'WorkBuddy 的会话', provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash', phase: 'idle', name: 'WorkBuddy' },
  { id: 'S1', title: 'Trae 的会话', provider: 'magpie', model: 'trae-cn/deepseek-v4.1-flash-max', phase: 'idle', name: 'Trae' },
  { id: 'S2', title: 'OpenCode 的会话', provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash', phase: 'idle', name: 'OpenCode' },
  { id: 'S3', title: '百炼的会话', provider: 'bailian-token-plan', model: 'bailian-token-plan/deepseek-v4.1-flash-1017', phase: 'idle', name: '百炼' },
  { id: 'S4', title: 'Qwen 的会话', provider: 'qwen-token-plan-cn', model: 'qwen-token-plan-cn/qwen3-max', phase: 'idle', name: 'Qwen' },
  { id: 'S5', title: 'DeepSeek 的会话', provider: 'deepseek-official', model: 'deepseek/deepseek-v4.1', phase: 'idle', name: 'DeepSeek' },
  { id: 'S6', title: 'Open Design 的会话', provider: 'magpie', model: 'opendesigner/deepseek-v4.1-flash-eco', phase: 'idle', name: 'Open Design' },
  { id: 'S7', title: 'Qoder 的会话', provider: 'qoder-cn', model: 'qoder-cn/qwen3-coder', phase: 'idle', name: 'Qoder' },
  { id: 'S8', title: 'CommandCode 的会话', provider: 'commandcode', model: 'deepseek/deepseek-v4.1-flash', phase: 'idle', name: 'CommandCode' },
  { id: 'S9', title: '空壳会话', provider: null, model: null, phase: 'idle', name: '' },
]
const B = [
  { id: 'W1', title: '等我的会话', provider: 'magpie', model: 'workbuddy/deepseek-v4.1-flash', phase: 'wait' },
  { id: 'F1', title: '失败的会话', provider: 'magpie', model: 'trae-cn/deepseek-v4.1-flash-max', phase: 'fail' },
  { id: 'U1', title: '未读的会话', provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash', phase: 'done' },
  { id: 'T1', title: '今天的会话', provider: 'deepseek-official', model: 'deepseek/deepseek-v4.1', phase: 'idle' },
]

async function mount(port, cases) {
  const sessions = {}
  const byId = {}
  const ids = []
  const now = Date.now()
  cases.forEach((c, i) => {
    ids.push(c.id)
    sessions[c.id] = mk({ total: 1000, failed: c.phase === 'fail', model: c.model === null ? null : { provider: c.provider, model: c.model } })
    // 每条给不同的 updatedAt（S0 最新、S9 最旧）：否则「今天」那一档的先后由毫秒差决定，
    // 界面按时间排序时顺序会飘，索引断言跟着飘（第一次跑就撞上了）。
    byId[c.id] = { id: c.id, title: c.title, cwd: 'D:/x', updatedAt: now - (i + 1) * 60_000, blank: false, origin: 'user' }
  })
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2600, hour: 14,
    context: { viewport: { width: 760, height: 900 }, deviceScaleFactor: 4 },
    beforeMount: async (p) => {
      await p.evaluate(() => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '0', hinted: '1', width: 'rail', skin: 'biotech', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      })
      await p.evaluate((arg) => {
        const st = new Map()
        for (const c of arg.cases) {
          if (c.phase === 'wait') {
            st.set(c.id, { pendingInteraction: { kind: 'approval', key: 'k' + c.id, toolName: 'Bash', displayReason: { zh: '测试' }, get answerable() { return true }, answer() { return Promise.resolve() } } })
          } else if (c.phase === 'done') {
            st.set(c.id, { completionUnread: true })
          }
        }
        window.__set(arg.ids, arg.byId, st)
      }, { ids, byId, cases })
    },
  })
  await page.waitForTimeout(900)
  // 有「等我/失败」→ 面板会自动弹开；点收起才回到窄条（这是真实用户的走法）。
  // 注意：收起态里整张卡仍在 DOM 里、只是包在 [inert] 里（Playwright 仍判 isVisible），
  // 所以判据必须是「不在 inert 子树里且宽度 > 0」，不能只看 count()/isVisible()。
  const canCollapse = await page.evaluate(() => {
    const btn = document.querySelector('.dsh-pitwall-x')
    if (btn === null) return false
    const r = btn.getBoundingClientRect()
    return btn.closest('[inert]') === null && r.width > 0 && r.height > 0
  })
  if (canCollapse) {
    await page.locator('.dsh-pitwall-x').click()
    await page.waitForTimeout(1200)
  }
  await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' })
  return { server, browser, ctx, page }
}

// ── 第一块：结构 / 身份 / 尺寸 ────────────────────────────────────────────
// 端口写成 PORT 常量 + 偏移：test/port-map.mjs 只认这种写法（认不出就判「数不出端口」）。
const RAIL_BASE_PORT = 9070
const a = await mount(RAIL_BASE_PORT, A)
const domA = await a.page.evaluate(() => {
  const dots = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
  const rail = document.querySelector('.dsh-pitwall-rail')
  const rb = rail === null ? null : rail.getBoundingClientRect()
  return {
    rail: rb === null ? null : { w: rb.width, h: rb.height },
    dots: dots.map((d) => {
      const b = d.getBoundingClientRect()
      const img = d.querySelector('img')
      const mono = d.querySelector('[class*="-pmono-rail"]')
      const gen = d.querySelector('[class*="-railgen"]')
      const badge = d.querySelector('[class*="-railbadge"]')
      const bb = badge === null ? null : badge.getBoundingClientRect()
      return {
        dot: d.getAttribute('data-dot'),
        aria: d.getAttribute('aria-label'),
        title: d.getAttribute('title'),
        w: Math.round(b.width), h: Math.round(b.height),
        x: b.x, y: b.y,
        img: img === null ? null : { ok: img.naturalWidth > 0, src: img.getAttribute('src') },
        mono: mono !== null,
        monoText: mono === null ? '' : mono.textContent,
        gen: gen !== null,
        badge: bb === null ? null : { w: bb.width, h: bb.height, insetR: b.right - bb.right, insetB: b.bottom - bb.bottom },
      }
    }),
  }
})
await a.ctx.close(); await a.browser.close(); a.server.close()

console.log('=== ① 窄条：十颗点，来源不重复，尺寸不挤 ===')
console.log('  rail=' + JSON.stringify(domA.rail) + ' dots=' + domA.dots.length)
check('**窄条最多挂 10 颗点（超出只留前 10）**', domA.dots.length === 10, '实际 ' + domA.dots.length)
check('**每颗点都是 16x16，不是被压扁的小方块**',
  domA.dots.every((d) => d.w === 16 && d.h === 16),
  domA.dots.map((d) => d.w + 'x' + d.h).join(','))
check('**十颗点间距 ≥ 20px（互不叠压）**',
  domA.dots.every((d, i) => i === 0 || d.y - domA.dots[i - 1].y >= 20),
  domA.dots.slice(1).map((d, i) => (d.y - domA.dots[i].y).toFixed(0)).join(','))
check('**十颗点加主数字不超过 300px 高**', domA.rail !== null && domA.rail.h <= 300, domA.rail === null ? 'noRail' : String(Math.round(domA.rail.h)))

const names = ['WorkBuddy', 'Trae', 'OpenCode', '百炼', 'Qwen', 'DeepSeek', 'Open Design', 'Qoder']
// 顺序无关：窄条按「最急/最新」排，不保证和夹具顺序一致；用 aria-label 反查那颗点。
const idxOf = (name) => domA.dots.findIndex((d) => typeof d.aria === 'string' && d.aria.indexOf(name + ' · ') === 0)
const unknownIdx = domA.dots.findIndex((d) => typeof d.aria === 'string' && d.aria.indexOf(' · ') < 0)
const imgDots = names.map((n) => domA.dots[idxOf(n)]).filter((d) => d !== undefined && d.img !== null)
const srcs = new Set(imgDots.map((d) => d.img.src))
check('**8 家来源画 8 张不同的图（不是同一张贴八遍）**', imgDots.length === 8 && srcs.size === 8,
  'img=' + imgDots.length + ' distinct=' + srcs.size)
check('**每张图都真的解码出来了（naturalWidth > 0）**', imgDots.every((d) => d.img.ok), imgDots.length + ' 张')

console.log('=== ② 来源名进 aria-label，不只靠颜色 ===')
const labelOk = names.every((n) => {
  const i = idxOf(n)
  return i >= 0 && domA.dots[i].aria.startsWith(n + ' · ') && domA.dots[i].title.startsWith(n + ' · ')
})
console.log('  ' + names.map((n) => (idxOf(n) >= 0 ? domA.dots[idxOf(n)].aria.split(' · ')[0] : 'MISSING')).join(' / '))
check('**8 颗点各自的 aria-label 与 title 都以来源名开头**', labelOk,
  names.map((n) => (idxOf(n) >= 0 ? domA.dots[idxOf(n)].aria.split(' · ')[0] : 'MISSING')).join(','))
const ccIdx = idxOf('CommandCode')
check('**commandcode 用 CC 字母块（不冒充模型家族 logo）**',
  ccIdx >= 0 && domA.dots[ccIdx].mono === true && domA.dots[ccIdx].monoText === 'CC' && domA.dots[ccIdx].img === null,
  ccIdx < 0 ? 'noDot' : 'mono=' + domA.dots[ccIdx].mono + ' text=' + JSON.stringify(domA.dots[ccIdx].monoText))
check('**没有来源的空壳画中性小方块，不编假 logo**',
  unknownIdx >= 0 && domA.dots[unknownIdx].gen === true && domA.dots[unknownIdx].img === null && domA.dots[unknownIdx].mono === false,
  unknownIdx < 0 ? 'noDot' : 'gen=' + domA.dots[unknownIdx].gen)

// 像素：每颗点单独截图，再在干净页面里解码（省一个 png 依赖）
const a2 = await mount(RAIL_BASE_PORT + 1, A)
const boxes = await a2.page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-raildot')).map((d) => {
  const b = d.getBoundingClientRect()
  return { x: b.x, y: b.y, w: b.width, h: b.height, dot: d.getAttribute('data-dot') }
}))
const shots = []
for (let i = 0; i < boxes.length; i += 1) {
  const b = boxes[i]
  const png = await a2.page.screenshot({ clip: { x: b.x, y: b.y, width: b.w, height: b.h } })
  shots.push({ i, dot: b.dot, b64: Buffer.from(png).toString('base64') })
}
const p2 = await a2.ctx.newPage()
await p2.setContent('<body style="margin:0;background:#000"></body>')
const px = await p2.evaluate(async (arg) => {
  const load = (b64) => new Promise((res, rej) => {
    const im = new Image()
    im.onload = () => res(im)
    im.onerror = () => rej(new Error('decode failed'))
    im.src = 'data:image/png;base64,' + b64
  })
  const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) }
  const relLum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  const out = []
  for (const s of arg.shots) {
    const im = await load(s.b64)
    const W = im.width; const H = im.height
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H
    const g = cv.getContext('2d', { willReadFrequently: true })
    g.drawImage(im, 0, 0)
    const d = g.getImageData(0, 0, W, H).data
    // 底色取四角（圆角外是页面底，圆角内是方块自己的淡底）—— 取中位数更稳
    const corner = []
    for (const [x, y] of [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]]) {
      const i = (y * W + x) * 4
      corner.push(relLum(d[i], d[i + 1], d[i + 2]))
    }
    corner.sort((x, y) => x - y)
    const bg = corner[1]
    let ink = 0; let n = 0
    const S = 8
    const cells = []
    for (let j = 0; j < S; j += 1) {
      for (let k = 0; k < S; k += 1) {
        const x0 = Math.floor(k * W / S); const x1 = Math.floor((k + 1) * W / S)
        const y0 = Math.floor(j * H / S); const y1 = Math.floor((j + 1) * H / S)
        let sum = 0; let cnt = 0
        for (let y = y0; y < Math.max(y0 + 1, y1); y += 1) {
          for (let x = x0; x < Math.max(x0 + 1, x1); x += 1) {
            const i = (y * W + x) * 4
            sum += relLum(d[i], d[i + 1], d[i + 2]); cnt += 1
          }
        }
        const v = cnt === 0 ? 0 : sum / cnt
        if (Math.abs(v - bg) > 0.02) { ink += 1 }
        cells.push(v - bg)
        n += 1
      }
    }
    const peak = Math.max(...cells)
    const cut = Math.max(0.004, peak * 0.45)
    const sig = cells.map((c) => (c >= cut ? 1 : 0))
    // 右下角 6x6 CSS 区域（截图里是 24x24）的平均色 —— 用来看徽章到底画没画出来
    const r0 = Math.floor(W * 0.62); const r1 = W
    const b0 = Math.floor(H * 0.62); const b1 = H
    let sr = 0; let sg = 0; let sb = 0; let sc = 0
    for (let y = b0; y < b1; y += 1) {
      for (let x = r0; x < r1; x += 1) {
        const i = (y * W + x) * 4
        sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; sc += 1
      }
    }
    out.push({ i: s.i, dot: s.dot, inkPct: n === 0 ? 0 : ink / n, sig, corner: { r: Math.round(sr / sc), g: Math.round(sg / sc), b: Math.round(sb / sc) } })
  }
  return out
}, { shots })
await p2.close()
await a2.ctx.close(); await a2.browser.close(); a2.server.close()

console.log('=== ③ 屏幕上真有墨（不是空框），八家指纹互不相同 ===')
const provIdx = names.map(idxOf).filter((i) => i >= 0)
console.log('  墨迹格占比 ' + provIdx.map((i, k) => names[k] + ' ' + (px[i].inkPct * 100).toFixed(0) + '%').join(' / '))
check('**每颗来源点的图都有墨（≥ 8% 的格子）**', provIdx.length === 8 && provIdx.every((i) => px[i].inkPct >= 0.08), provIdx.map((i) => (px[i].inkPct * 100).toFixed(0) + '%').join(','))
let minDiff = 1
let minPair = ''
for (let a1 = 0; a1 < provIdx.length; a1 += 1) {
  for (let b1 = a1 + 1; b1 < provIdx.length; b1 += 1) {
    let diff = 0
    const sa = px[provIdx[a1]].sig
    const sb = px[provIdx[b1]].sig
    for (let k = 0; k < sa.length; k += 1) if (sa[k] !== sb[k]) diff += 1
    diff /= sa.length
    if (diff < minDiff) { minDiff = diff; minPair = names[a1] + '/' + names[b1] }
  }
}
console.log('  八张图两两最小差 ' + (minDiff * 100).toFixed(0) + '%（' + minPair + '）')
check('**八张来源图的 8x8 指纹两两不同（最小差 ≥ 12%）**', minDiff >= 0.12, (minDiff * 100).toFixed(1) + '%')
check('**没有来源那颗画的是中性块，不是空白**', unknownIdx >= 0 && px[unknownIdx].inkPct >= 0.05, unknownIdx < 0 ? 'noDot' : (px[unknownIdx].inkPct * 100).toFixed(0) + '%')

// ── 第二块：阶段徽章（等我 / 失败 / 未读 / 今天）──────────────────────────
console.log('=== ④ 阶段徽章：颜色、位置、该藏就藏 ===')
const b = await mount(RAIL_BASE_PORT + 2, B)
const domB = await b.page.evaluate(() => {
  const dots = Array.from(document.querySelectorAll('.dsh-pitwall-raildot'))
  return dots.map((d) => {
    const dot = d.getBoundingClientRect()
    const badge = d.querySelector('[class*="-railbadge"]')
    const bb = badge === null ? null : badge.getBoundingClientRect()
    const cs = badge === null ? null : getComputedStyle(badge)
    return {
      dot: d.getAttribute('data-dot'),
      aria: d.getAttribute('aria-label'),
      badge: bb === null ? null : {
        w: bb.width, h: bb.height,
        inside: bb.left >= dot.left - 0.5 && bb.right <= dot.right + 0.5 && bb.top >= dot.top - 0.5 && bb.bottom <= dot.bottom + 0.5,
        bg: cs.backgroundColor, bgi: cs.backgroundImage, display: cs.display,
      },
    }
  })
})
const boxB = await b.page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-raildot')).map((d) => {
  const r = d.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height, dot: d.getAttribute('data-dot') }
}))
const shotsB = []
for (let i = 0; i < boxB.length; i += 1) {
  const png = await b.page.screenshot({ clip: { x: boxB[i].x, y: boxB[i].y, width: boxB[i].w, height: boxB[i].h } })
  shotsB.push({ i, dot: boxB[i].dot, b64: Buffer.from(png).toString('base64') })
}
const p3 = await b.ctx.newPage()
await p3.setContent('<body style="margin:0;background:#000"></body>')
const pxB = await p3.evaluate(async (arg) => {
  const load = (b64) => new Promise((res, rej) => {
    const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('decode failed'))
    im.src = 'data:image/png;base64,' + b64
  })
  const out = []
  for (const s of arg.shots) {
    const im = await load(s.b64)
    const W = im.width; const H = im.height
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H
    const g = cv.getContext('2d', { willReadFrequently: true })
    g.drawImage(im, 0, 0)
    const d = g.getImageData(0, 0, W, H).data
    const r0 = Math.floor(W * 0.62); const b0 = Math.floor(H * 0.62)
    let sr = 0; let sg = 0; let sb = 0; let sc = 0
    for (let y = b0; y < H; y += 1) for (let x = r0; x < W; x += 1) { const i = (y * W + x) * 4; sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; sc += 1 }
    out.push({ i: s.i, dot: s.dot, corner: { r: Math.round(sr / sc), g: Math.round(sg / sc), b: Math.round(sb / sc) } })
  }
  return out
}, { shots: shotsB })
await p3.close()
await b.ctx.close(); await b.browser.close(); b.server.close()

const near = (c, r, g, bb, tol) => Math.abs(c.r - r) + Math.abs(c.g - g) + Math.abs(c.b - bb) <= tol
const byDot = (phase) => domB.filter((d) => d.dot === phase)
console.log('  ' + domB.map((d) => d.dot + ':' + (d.badge === null ? 'none' : d.badge.display)).join(' '))
check('**等我颗有徽章，7x7，落在方点里面**',
  byDot('wait').length === 1 && byDot('wait')[0].badge !== null && byDot('wait')[0].badge.display !== 'none' &&
  Math.round(byDot('wait')[0].badge.w) === 7 && Math.round(byDot('wait')[0].badge.h) === 7 && byDot('wait')[0].badge.inside,
  JSON.stringify(byDot('wait')[0] && byDot('wait')[0].badge))
check('**失败颗有徽章，7x7，落在方点里面**',
  byDot('fail').length === 1 && byDot('fail')[0].badge !== null && byDot('fail')[0].badge.display !== 'none' &&
  Math.round(byDot('fail')[0].badge.w) === 7 && Math.round(byDot('fail')[0].badge.h) === 7 && byDot('fail')[0].badge.inside,
  JSON.stringify(byDot('fail')[0] && byDot('fail')[0].badge))
check('**未读颗徽章是金色渐变（不是一块死色）**',
  byDot('unread').length === 1 && byDot('unread')[0].badge !== null && /gradient/.test(byDot('unread')[0].badge.bgi),
  byDot('unread').length === 0 ? 'noDot' : String(byDot('unread')[0].badge && byDot('unread')[0].badge.bgi))
check('**今天颗不挂徽章（不是每条都闪）**',
  byDot('today').length === 1 && (byDot('today')[0].badge === null || byDot('today')[0].badge.display === 'none'),
  JSON.stringify(byDot('today')[0] && byDot('today')[0].badge))

const pw = pxB.find((p) => p.dot === 'wait')
const pf = pxB.find((p) => p.dot === 'fail')
const pu = pxB.find((p) => p.dot === 'unread')
console.log('  右下角实色 wait=' + JSON.stringify(pw.corner) + ' fail=' + JSON.stringify(pf.corner) + ' unread=' + JSON.stringify(pu.corner))
check('**等我徽章真是橙的（实色像素 ≈ #f5a524）**', near(pw.corner, 245, 165, 36, 90), JSON.stringify(pw.corner))
check('**失败徽章真是红的（实色像素 ≈ #e5484d）**', near(pf.corner, 229, 72, 77, 90), JSON.stringify(pf.corner))
check('**未读徽章真是暖金色（不是灰的）**', pu.corner.r > 150 && pu.corner.g > 110 && pu.corner.b < 130, JSON.stringify(pu.corner))
// 第 167 轮起 aria-label 的第一段**故意**是阶段（等我/失败/已达成），来源在第二段。
// 这条守的是另一件事：来源那一段绝不能被阶段词顶替——那说明 providerOf 把 phase 当成了 provider。
check('**aria-label 的阶段与来源各就各位**',
  domB.every((d) => d.aria !== null && d.aria.indexOf(' · ') > 0 && !/^(等我|失败|已达成)$/.test(d.aria.split(' · ')[1] || '')),
  domB.map((d) => (d.aria || '')).join(' | '))

console.log('')
console.log(failed === 0
  ? '窄条来源图标：身份、尺寸、徽章、读屏四处一致 ✓'
  : '有 ' + failed + ' 项失败 ✗')
process.exit(failed === 0 ? 0 : 1)
