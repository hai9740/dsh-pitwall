// 会话行上的提供商图标（第 143 轮）
//
// 先生的原话：「学习模型列表插件中获取的提供商图标，将对话的提供商图标
// 以合适的尺寸显示到对话上合适位置。」
//
// 数据从哪来（不新开请求）：`/state` 的 entry.model = { provider, model }，
// readStatePayload 早就存进 stateMap 了，Row 里 `row.state.model` 直接可用。
//
// 判据为什么先看 model 前缀：
//   活宿主 411 个会话里 303 个 provider 是网关 `magpie`，真来源写在 model 前缀里
//   （magpie || opencode-go/deepseek-v4.1-flash）。只看 provider 会让 303 行
//   全显示成同一个 Magpie 图标 —— 那等于没做。
//   例外（第 144 轮补）：provider 本身是无图标渠道（commandcode / minimax-cn）时，
//   model 前缀只是它调用的模型家族，不能冒充来源 —— 见 ⑨ 组。
//
// 这个夹具盯的六件事：
//   ① 图标真的解码出来了（naturalWidth > 0）—— data URL 少写 xmlns 时
//      <img> 仍是 12x12 的破图框，只看尺寸断言照样绿。
//   ② 位置在 -dot 与 -txt 之间，且**不在** -ttl / -sub 内部
//      （塞进去会污染 9 个测试读的 textContent）。
//   ③ 尺寸 12px，且代价可量化（行内没有免费空隙，每 1px 都从标题里扣）。
//   ④ 认不出的来源不编假 logo（两字母缩写），连 provider 都没有就什么都不画。
//   ⑤ 视觉能看到、读屏也听得到（aria-label 带来源名）。
//   ⑥ 渠道不被模型家族名冒充（commandcode/deepseek/... 必须画 CC，不是鲸鱼）。
import { startServer, launch, openBoard } from './harness.mjs'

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

// 行根元素上没有 data-id（只有 data-cur / data-phase / data-fail …），
// 所以只能靠标题文字反查是哪一行。
async function shoot(port, rows, opts) {
  const o = Object.assign({ width: 'full', ageMs: 60000 }, opts || {})
  const sessions = {}
  for (const r of rows) {
    sessions[r.id] = mk({ title: r.title, model: r.model === undefined ? null : r.model })
  }
  const server = await startServer(port, { sessions })
  const browser = await launch()
  const { ctx, page } = await openBoard({
    browser, port, settle: 2400, hour: 14,
    context: { viewport: { width: 820, height: 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries({
          expanded: '1', hinted: '1', width: arg.width, skin: 'neutral', filter: 'all', showall: '1',
        })) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        const now = Date.now()
        const byId = {}
        const ids = []
        for (const s of arg.rows) {
          ids.push(s.id)
          // ⚠ 标题必须走 __set（DSH useSessions 桩），model 必须走 startServer 的 payload
          //（→ stateMap）。两个都缺一个，行要么不画、要么没有图标。
          byId[s.id] = { id: s.id, title: s.title, cwd: 'D:/x', updatedAt: now - arg.ageMs, blank: false, origin: 'user' }
        }
        const st = new Map()
        for (const [id, raw] of arg.status || []) st.set(id, Object.assign({}, raw))
        window.__set(ids, byId, st)
      }, { rows, width: o.width, ageMs: o.ageMs, status: o.status || [] })
    },
  })
  await page.waitForTimeout(1200)
  const r = await page.evaluate(() => {    const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
    return rows.map((el) => {
      // ⚠ 用 querySelectorAll 而不是 querySelector：图标如果被同时插到两个地方
      // （比如原位置留一份、又被塞进标题里一份），只取第一个会永远看不见第二个。
      // 这条是变异测试逼出来的 —— 我原来那版在「两份图标」下仍然全绿。
      const all = (c) => Array.from(el.querySelectorAll('[class*="' + c + '"]'))
      const one = (c) => { const a = all(c); return a.length === 0 ? null : a[0] }
      const dot = one('-dot')
      const txt = one('-txt')
      const ttl = el.querySelector('.dsh-pitwall-ttl')
      const imgs = all('-pico')
      const monos = all('-pmono')
      const img = imgs.length === 0 ? null : imgs[0]
      const mono = monos.length === 0 ? null : monos[0]
      const box = (n) => {
        if (n === null) return null
        const b = n.getBoundingClientRect()
        return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right) }
      }
      const icon = img !== null ? img : mono
      return {
        ttlText: ttl === null ? null : ttl.textContent,
        aria: el.getAttribute('aria-label'),
        ttlW: ttl === null ? null : ttl.clientWidth,
        compact: el.getAttribute('data-compact'),
        hasImg: img !== null,
        hasMono: mono !== null,
        // 图标总个数：正常每行 0 或 1 个，2 个以上说明被插重了
        iconCount: imgs.length + monos.length,
        imgCount: imgs.length,
        srcHead: img === null ? null : String(img.getAttribute('src')).slice(0, 24),
        naturalW: img === null ? null : img.naturalWidth,
        complete: img === null ? null : img.complete,
        title: icon === null ? null : icon.getAttribute('title'),
        // 任何一个图标落在 -ttl / -txt 里都算污染（不是只看第一个）
        inTtl: imgs.concat(monos).some((n) => ttl !== null && ttl.contains(n)),
        inTxt: imgs.concat(monos).some((n) => txt !== null && txt.contains(n)),
        box: box(icon),
        dotBox: box(dot),
        txtBox: box(txt),
        ttlBox: box(ttl),
      }
    })
  })

  // ── opt-in：把每个图标连同周边一起截下来，量它真实的亮度 ────────────────
  //   为什么不拿纯色值做分母：标题是一行文字，字间与行间大量是底色，
  //   它「渲染出来的平均亮度」远低于 CSS 里那个 #e6edf3 的纯色值。
  //   拿纯色值比出来的比例会整体偏高（workbuddy 一度算出 69%）。
  //   正确做法：图标与标题**用同一套量法**（各自的包围盒、同样的均值），
  //   再直接比谁更亮 —— 这样「图标比标题还抢眼」才是可测的，而不是我拍的一个阈值。
  const PAD = 5
  let visual = {}
  if (o.shotIcons === true) {
    const targets = r.filter((x) => x.box !== null).map((x) => ({ kind: 'icon', title: x.ttlText, box: x.box, pad: PAD }))
    const titleTargets = r.filter((x) => x.box !== null).map((x) => ({ kind: 'title', title: x.ttlText, pad: 0 }))
    const shots = []
    for (const tg of targets) {
      const png = await page.screenshot({
        clip: {
          x: Math.round(tg.box.x) - tg.pad,
          y: Math.round(tg.box.y) - tg.pad,
          width: Math.max(1, Math.round(tg.box.w)) + tg.pad * 2,
          height: Math.max(1, Math.round(tg.box.h)) + tg.pad * 2,
        },
      })
      shots.push({ kind: tg.kind, title: tg.title, b64: Buffer.from(png).toString('base64'), pad: tg.pad })
    }
    // 标题文字的包围盒（同一批行，逐个截）
    const titleBoxes = await page.evaluate(() => {
      const out = {}
      const rows = Array.from(document.querySelectorAll('.dsh-pitwall-row'))
      for (const el of rows) {
        const ttl = el.querySelector('.dsh-pitwall-ttl')
        if (ttl === null) continue
        const b = ttl.getBoundingClientRect()
        out[ttl.textContent] = { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }
      }
      return out
    })
    for (const tg of titleTargets) {
      const b = titleBoxes[tg.title]
      if (b === undefined || b.w <= 0 || b.h <= 0) continue
      const png = await page.screenshot({ clip: { x: b.x, y: b.y, width: b.w, height: b.h } })
      shots.push({ kind: 'title', title: tg.title, b64: Buffer.from(png).toString('base64'), pad: 0 })
    }
    // 在干净页面里解码（省一个 png 依赖）
    const p2 = await ctx.newPage()
    await p2.setContent('<body style="margin:0;background:#000"></body>')
    const measured = await p2.evaluate(async (arg) => {
      const load = (b64) => new Promise((res, rej) => {
        const im = new Image()
        im.onload = () => res(im)
        im.onerror = () => rej(new Error('decode failed'))
        im.src = 'data:image/png;base64,' + b64
      })
      // WCAG 相对亮度（先把 sRGB 通道线性化 —— 直接用 0-255 算会系统性偏高）
      const lin = (v) => {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
      }
      const relLum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
      // WCAG 对比度：(亮的 + 0.05) / (暗的 + 0.05)
      const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      const out = {}
      for (const s of arg.shots) {
        const im = await load(s.b64)
        const W = im.width
        const H = im.height
        const cv = document.createElement('canvas')
        cv.width = W
        cv.height = H
        const g = cv.getContext('2d', { willReadFrequently: true })
        g.drawImage(im, 0, 0)
        const d = g.getImageData(0, 0, W, H).data
        const pad = s.pad
        const relAt = (x, y) => {
          const i = (y * W + x) * 4
          return relLum(d[i], d[i + 1], d[i + 2])
        }
        // 外圈（边框带）→ 这一行的底色（取中位数，避开圆角与文字残留）
        const band = []
        for (let y = 0; y < H; y += 1) {
          for (let x = 0; x < W; x += 1) {
            if (x >= pad && x < W - pad && y >= pad && y < H - pad) continue
            band.push(relAt(x, y))
          }
        }
        band.sort((a, b) => a - b)
        const bgL = band.length === 0 ? 0.012 : band[Math.floor(band.length / 2)]
        // 内部：只算「墨迹」像素（与底色明显不同），空白格子不参与平均
        // —— 否则 12x12 图标框和 209x18 标题框的「底色占比」不同，比出来没有意义
        let inkSum = 0
        let inkN = 0
        let solidN = 0
        let innerN = 0
        for (let y = pad; y < H - pad; y += 1) {
          for (let x = pad; x < W - pad; x += 1) {
            const v = relAt(x, y)
            innerN += 1
            // 以「明显亮于底、或明显暗于底」判为墨迹
            if (v > bgL + 0.02 || v < bgL - 0.02) {
              inkSum += v
              inkN += 1
            }
            // 「刺眼块」：又亮又没彩色的像素。
            // 为什么不是简单的「亮块占比」：workbuddy 是一块饱和绿底（67% 都亮，
            // 但它是品牌色，看着舒服）；magpie 是一块**白底**（76% 都亮，且几乎无彩色）。
            // 真正刺眼的是后者 —— 差在饱和度，不在亮度。所以判据是「亮 + 无彩」。
            const i = (y * W + x) * 4
            const mx = Math.max(d[i], d[i + 1], d[i + 2])
            const mn = Math.min(d[i], d[i + 1], d[i + 2])
            const sat = mx === 0 ? 0 : (mx - mn) / mx
            if (v > bgL + 0.10 && sat < 0.12) solidN += 1
          }
        }
        const inkL = inkN === 0 ? bgL : inkSum / inkN
        // 形状指纹：把框内压成 12x12 格，每格取平均亮度，再二值化成「有墨 / 没墨」。
        // 为什么光有对比度不够：对比度只回答「看不看得见」，不回答「画的是哪一家」。
        // 如果所有来源都拿到同一张图，尺寸 / 位置 / decode / 对比度 / 白底片六条全会绿，
        // 而屏幕上其实是 30 行一模一样的 logo —— 这正是「有图标」与「图标认得出是哪家」的差别。
        //
        // ⚠ 必须是二值掩膜，不能存绝对亮度（第 143 轮变异实测）：
        // 我第一版存的是「0..15 的绝对亮度格」，结果把 bailian 换成 deepseek 的图之后
        // 两两差还有 1.22、断言照绿 —— 因为 deepseek 带 brightness(1.5)、bailian 不带，
        // 同一张图被滤镜拉成了不同的亮度曲线，那个 1.22 量的是**滤镜差**不是形状差。
        // 二值化之后「乘一个常数」不影响任何一格，所以滤镜再不同，同图必然是 0 差。
        const S = 12
        const cells = []
        for (let j = 0; j < S; j += 1) {
          for (let i = 0; i < S; i += 1) {
            const x0 = pad + Math.floor(i * (W - pad * 2) / S)
            const x1 = pad + Math.floor((i + 1) * (W - pad * 2) / S)
            const y0 = pad + Math.floor(j * (H - pad * 2) / S)
            const y1 = pad + Math.floor((j + 1) * (H - pad * 2) / S)
            let sum = 0
            let cnt = 0
            for (let y = y0; y < Math.max(y0 + 1, y1); y += 1) {
              for (let x = x0; x < Math.max(x0 + 1, x1); x += 1) {
                sum += relAt(Math.min(W - 1, x), Math.min(H - 1, y))
                cnt += 1
              }
            }
            cells.push(cnt === 0 ? 0 : (sum / cnt) - bgL)
          }
        }
        // 自适应阈值：本图自己最亮那格的一半 —— 不依赖任何全局常数，也就不依赖滤镜
        const peak = Math.max(...cells)
        const cut = Math.max(0.004, peak * 0.45)
        const sig = cells.map((c) => (c >= cut ? 1 : 0))
        out[s.kind + ':' + s.title] = {
          kind: s.kind,
          inkLen: inkN,
          inkLum: inkL,
          bgLum: bgL,
          contrast: contrast(inkL, bgL),
          solidPct: innerN === 0 ? 0 : solidN / innerN,
          sig: sig,
          sigSum: sig.reduce((a, b) => a + b, 0),
        }
      }
      return out
    }, { shots })
    await p2.close()
    for (const [k, v] of Object.entries(measured)) {
      const title = k.slice(k.indexOf(':') + 1)
      if (v.kind === 'icon') {
        visual[title] = {
          iconContrast: v.contrast,
          iconInk: v.inkLen,
          solidPct: v.solidPct,
          bgL: v.bgLum,
          iconLum: v.inkLum,
          sig: v.sig,
          sigSum: v.sigSum,
        }
      }
    }
  }

  await ctx.close()
  await browser.close()
  server.close()
  // 标题 → 行记录
  const by = {}
  for (const x of r) by[x.ttlText] = x
  return { rows: r, by, visual }
}

// 真实组合，全部取自活宿主 411 会话的实测分布
const T1 = '优化模型列表并修复 Qoder'   // 网关 + opencode-go 前缀（124 行，最常见）
const T2 = '整理 ETC 发票台账'          // provider 本身是品牌，没有前缀（29 行）
const T3 = '统计车辆公里数'             // provider 是缩写 od（18 行）
const T4 = '月度安全生产分析会'          // 网关 + trae 前缀（40 行）
const T5 = '护网日报统计台账'            // 网关 + bailian 前缀（50 行）
const T6 = 'MiniMax 试一下'             // 认不出来的品牌 → 两字母缩写（2 行）
const T7 = '空壳会话'                   // 连 model 都没有（10 行）→ 什么都不画
const T8 = 'CommandCode 直接会话'        // 真机 3 条：provider=commandcode，model 前缀是 deepseek（模型家族，不是来源）
const T9 = 'CommandCode 经网关'          // 真机 4 条：magpie 网关 + commandcode 前缀
const ROWS = [
  { id: 'p1', title: T1, model: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' } },
  { id: 'p2', title: T2, model: { provider: 'workbuddy', model: 'step-5-preview' } },
  { id: 'p3', title: T3, model: { provider: 'od', model: 'deepseek-v4.1-flash' } },
  { id: 'p4', title: T4, model: { provider: 'magpie', model: 'trae-cn/deepseek-v4.1-flash-max' } },
  { id: 'p5', title: T5, model: { provider: 'magpie', model: 'bailian-token-plan/deepseek-v4.1-flash-1017' } },
  { id: 'p6', title: T6, model: { provider: 'minimax-cn', model: 'MiniMax M3.1-Flash-Preview' } },
  { id: 'p7', title: T7, model: null },
  { id: 'p8', title: T8, model: { provider: 'commandcode', model: 'deepseek/deepseek-v4.1-flash' } },
  { id: 'p9', title: T9, model: { provider: 'magpie', model: 'commandcode/deepseek/deepseek-v4.1-flash' } },
]

const A = await shoot(9100, ROWS)
const by = A.by
console.log('=== ① 七种真实来源各画成什么 ===')
for (const r of A.rows) {
  console.log('  ' + String(r.ttlText).slice(0, 22) + '  img=' + (r.hasImg ? r.srcHead + '…(nat ' + r.naturalW + ')' : '—')
    + ' mono=' + (r.hasMono ? '有' : '—') + ' title=' + JSON.stringify(r.title))
}

const need = [T1, T2, T3, T4, T5]
check('**五个有品牌的来源都画出了图标**',
  need.every((t) => by[t] !== undefined && by[t].hasImg === true),
  need.map((t) => (by[t] === undefined ? 'noRow' : by[t].hasImg)).join(' '))

// 这条是本轮最该有的一条：data URL 里少写 xmlns / base64 写坏，
// <img> 依然是 12x12 的破图框，只断言「有 img、尺寸对」会全绿。
check('**图标真的解码出来了（naturalWidth > 0，不是破图框）**',
  need.every((t) => by[t] !== undefined && by[t].complete === true && by[t].naturalW > 0),
  need.map((t) => (by[t] === undefined ? 'noRow' : by[t].naturalW)).join(' '))

check('**网关后面认前缀**（p1 是 OpenCode 不是 Magpie）',
  by[T1] !== undefined && by[T1].hasImg === true && by[T1].title === 'OpenCode',
  by[T1] === undefined ? 'noRow' : String(by[T1].title))
check('**没有前缀时认 provider 本身**（workbuddy / od）',
  by[T2] !== undefined && by[T2].title === 'WorkBuddy'
  && by[T3] !== undefined && by[T3].title === 'Open Design',
  (by[T2] === undefined ? '?' : by[T2].title) + ' / ' + (by[T3] === undefined ? '?' : by[T3].title))
check('**网关后面是 trae / bailian 时也认得出**',
  by[T4] !== undefined && by[T4].title === 'Trae'
  && by[T5] !== undefined && by[T5].title === '百炼',
  (by[T4] === undefined ? '?' : by[T4].title) + ' / ' + (by[T5] === undefined ? '?' : by[T5].title))

console.log('')
console.log('=== ② 认不出来的不编假 logo ===')
check('**minimax-cn → 两字母缩写 MM，没有 img**',
  by[T6] !== undefined && by[T6].hasImg === false && by[T6].hasMono === true,
  by[T6] === undefined ? 'noRow' : 'img=' + by[T6].hasImg + ' mono=' + by[T6].hasMono)
check('**连 model 都没有 → 什么都不画**（不是画个问号）',
  by[T7] !== undefined && by[T7].hasImg === false && by[T7].hasMono === false,
  by[T7] === undefined ? 'noRow' : 'img=' + by[T7].hasImg + ' mono=' + by[T7].hasMono)

console.log('')
console.log('=== ③ 位置与尺寸 ===')
check('**12px**（图标尺寸，不是随手 1em）',
  by[T1] !== undefined && by[T1].box !== null && by[T1].box.w === 12 && by[T1].box.h === 12,
  by[T1] === undefined || by[T1].box === null ? 'noRow' : by[T1].box.w + 'x' + by[T1].box.h)
check('**在圆点右边、标题左边**（不是浮在别处）',
  by[T1] !== undefined && by[T1].box !== null && by[T1].dotBox !== null && by[T1].txtBox !== null
  && by[T1].box.x >= by[T1].dotBox.r && by[T1].box.r <= by[T1].txtBox.x + 1,
  by[T1] === undefined || by[T1].box === null ? 'noRow'
    : 'dot.r=' + by[T1].dotBox.r + ' icon=[' + by[T1].box.x + ',' + by[T1].box.r + '] txt.x=' + by[T1].txtBox.x)
check('**不在标题里、不在副标题里**（塞进去会污染 9 个测试读的 textContent）',
  A.rows.every((r) => r.inTtl === false && r.inTxt === false),
  A.rows.filter((r) => r.inTtl || r.inTxt).map((r) => r.ttlText).join(',') || '全部干净')
check('**每行最多一个图标**（插重了会同时出现两个 logo，肉眼很难发现）',
  A.rows.every((r) => r.iconCount <= 1),
  A.rows.map((r) => r.iconCount).join(' '))
check('**标题文字没被污染**（ttl.textContent 就是原标题）',
  by[T1] !== undefined && by[T1].ttlText === T1,
  by[T1] === undefined ? 'noRow' : JSON.stringify(by[T1].ttlText))

console.log('')
console.log('=== ④ 视觉能看到、读屏也听得到 ===')
check('**aria-label 带来源名**（视觉看到图标、读屏听不到＝同一行两张脸）',
  by[T1] !== undefined && typeof by[T1].aria === 'string' && by[T1].aria.indexOf('OpenCode') >= 0,
  by[T1] === undefined ? 'noRow' : String(by[T1].aria))
check('**悬停 title 就是来源名**',
  by[T1] !== undefined && by[T1].title === 'OpenCode',
  by[T1] === undefined ? 'noRow' : String(by[T1].title))

// ⑤ 代价：同一批长标题，一次给 model（有图标）、一次不给（无图标），比 ttl 宽度。
//    为什么要量：行内 padding-left 16px 全被 5px 圆点 + 8px gap 吃掉，
//    没有任何免费空隙 —— 加图标必然从标题里扣，不量就不知道扣了多少。
const LONG = [
  'Researching Open Design quota APIs and plugin',
  'Side: 2026年10月曲靖供电局驾驶员资质审查及安全学习情况排',
  'QuotaHUD 主进程 main.js 结构分析报告',
  'https://api-docs.deepseek.com/zh-cn/guid',
  '分析文件 C:\\Users\\Administrator\\proj',
  '更新 Gitee 仓库 workbuddy-Briedge',
]
const WITH = LONG.map((t, i) => ({ id: 'w' + i, title: t, model: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' } }))
const WITHOUT = LONG.map((t, i) => ({ id: 'w' + i, title: t, model: null }))
const B = await shoot(9101, WITH)
const C = await shoot(9102, WITHOUT)
console.log('')
console.log('=== ⑤ 代价：同一批标题，有图标 vs 无图标 ===')
const sum = (o) => o.rows.reduce((a, r) => a + (r.ttlW === null ? 0 : r.ttlW), 0)
const bw = sum(B)
const cw = sum(C)
console.log('  有图标 ttl 宽合计 ' + bw + ' / 无图标 ' + cw + ' / 差 ' + (cw - bw) + 'px（' + B.rows.length + ' 行）')
check('**每行代价 ≤ 12px**（12px 图标 + 两侧 gap，靠负边距收回）',
  B.rows.length === C.rows.length && B.rows.length > 0 && (cw - bw) >= 0 && (cw - bw) / B.rows.length <= 12,
  '每行 ' + ((cw - bw) / Math.max(1, B.rows.length)).toFixed(1) + 'px')

// ⑥a 满宽紧凑行（R240 适配）：R239 的 CompactRow 按先生规格不渲染 ProviderIcon，
//    所以「紧凑行图标缩到 10px、每行宽度代价 ≤10px」的几何验证迁到满宽 data-compact="1"
//    场景（3 天前 idle，isToday=false → shouldCompactRow=true，Row 内图标同样缩到 10px）。
const COMPACT = LONG.slice(0, 3)
const CI = COMPACT.map((t, i) => ({ id: 'k' + i, title: t, model: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' } }))
const CN = COMPACT.map((t, i) => ({ id: 'k' + i, title: t, model: null }))
const D3 = await shoot(9103, CI, { width: 'full', ageMs: 3 * 24 * 3600 * 1000 })
const E3 = await shoot(9104, CN, { width: 'full', ageMs: 3 * 24 * 3600 * 1000 })
console.log('')
console.log('=== ⑥a 满宽紧凑行（data-compact=1，10px 图标几何）===')
const dw3 = sum(D3)
const ew3 = sum(E3)
console.log('  有图标 ' + dw3 + ' / 无图标 ' + ew3 + ' / 差 ' + (ew3 - dw3) + 'px（' + D3.rows.length + ' 行）')
console.log('  compact 标记：' + D3.rows.map((x) => x.compact).join(',') + '（1 = 真的进了缩略档）')
check('**夹具真的进了缩略档**（否则下面两条是在量一个不存在的场景）',
  D3.rows.length > 0 && D3.rows.every((x) => x.compact === '1'),
  D3.rows.map((x) => x.compact).join(','))
check('**紧凑行下图标缩到 10px**（不是死守 12px 把 20px 行撑满）',
  D3.rows.length > 0 && D3.rows.every((x) => x.box !== null && x.box.w === 10 && x.box.h === 10),
  D3.rows.map((x) => (x.box === null ? 'null' : x.box.w + 'x' + x.box.h)).join(' '))
check('**紧凑行下图标仍然真的解码出来了**（缩到 10px 也是真图，不是破框）',
  D3.rows.length > 0 && D3.rows.every((x) => x.complete === true && x.naturalW > 0),
  D3.rows.map((x) => x.naturalW).join(' '))
check('**紧凑行下每行代价 ≤ 10px**',
  D3.rows.length === E3.rows.length && D3.rows.length > 0 && (ew3 - dw3) >= 0 && (ew3 - dw3) / D3.rows.length <= 10,
  '每行 ' + ((ew3 - dw3) / Math.max(1, D3.rows.length)).toFixed(1) + 'px')

// ⑥b 窄版（R245 修正 R239）：先生要求「窄版供应商图标不需要删除，很紧凑不占位置」，
//    A/B 层均在 dot 之后、标题之前恢复 ProviderIcon；B 层（data-compact=1）沿用 10px。
const D = await shoot(9108, CI, { width: 'compact', ageMs: 30 * 60 * 1000 })
const E = await shoot(9109, CN, { width: 'compact', ageMs: 30 * 60 * 1000 })
console.log('')
console.log('=== ⑥b 窄版 CompactRow B 层（显示 10px 图标，aria-label 保留来源）===')
check('**窄版 B 层显示 10px .dsh-pitwall-pico 且真解码、不重复、不污染标题**',
  D.rows.length > 0 && D.rows.every((x) => x.hasImg === true && x.hasMono === false && x.iconCount === 1
    && x.box !== null && x.box.w === 10 && x.box.h === 10 && x.complete === true && x.naturalW > 0
    && x.inTtl === false && x.inTxt === false && x.compact === '1'),
  D.rows.map((x) => (x.box === null ? 'null' : x.box.w + 'x' + x.box.h) + '/' + x.naturalW).join(' '))
check('**窄版来源信息不丢：aria-label 含来源名**',
  D.rows.length > 0 && D.rows.every((x) => typeof x.aria === 'string' && /opencode/i.test(x.aria)),
  D.rows.map((x) => x.aria).join(' | '))
check('**窄版 B 层图标与无图标对照每行宽度代价 ≤ 10px**',
  D.rows.length === E.rows.length && D.rows.length > 0
  && E.rows.every((x, i) => x.ttlW !== null && D.rows[i].ttlW !== null)
  && E.rows.every((x, i) => x.ttlW - D.rows[i].ttlW >= 0 && x.ttlW - D.rows[i].ttlW <= 10),
  E.rows.map((x, i) => x.ttlW - D.rows[i].ttlW).join(' '))

// ⑥c 窄版 A 层（R245）：A 层无 data-compact，沿用 12px 图标
const AR_STATUS = CI.map((r) => [r.id, { pendingInteraction: { kind: 'approval', answerable: true, key: 'r245-a-' + r.id, displayReason: { zh: '允许读取测试目录' } } }])
const AR = await shoot(9113, CI, { width: 'compact', ageMs: 30 * 60 * 1000, status: AR_STATUS })
console.log('')
console.log('=== ⑥c 窄版 CompactRow A 层（显示 12px 图标）===')
check('**窄版 A 层显示 12px .dsh-pitwall-pico 且真解码、不重复、不污染标题**',
  AR.rows.length > 0 && AR.rows.every((x) => x.hasImg === true && x.hasMono === false && x.iconCount === 1
    && x.box !== null && x.box.w === 12 && x.box.h === 12 && x.complete === true && x.naturalW > 0
    && x.inTtl === false && x.inTxt === false && x.compact === null),
  AR.rows.map((x) => (x.box === null ? 'null' : x.box.w + 'x' + x.box.h) + '/' + x.naturalW + '/' + x.compact).join(' '))

// ⑦ 图标到底看不看得见 —— 量屏幕上真实的像素。
//    为什么要量：尺寸/位置/decode 三条全绿，图标的视觉重量仍可能反向出错 ——
//    实测过的两个真例子：qoder 原样是「透明底+黑线」，深色面板上比底还黑（-6%）＝隐形；
//    magpie 是「白底方块+黑鸟」，翻转后白底被翻成黑底，整张图只剩 4% 亮度。
//    这两件事任何结构断言都抓不到，只有把像素读回来才知道。
//    判据区间（占标题亮度的比例）：≥12%（看得见）且 ≤65%（不许比标题还抢眼）。
//    参照实测值：opencode 39 / trae 36 / qoder 37 / magpie 40 / bailian 48 / workbuddy 47 / qwen 30 / deepseek 14。
const VIS = [
  { id: 'v1', title: 'v-opencode', model: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' } },
  { id: 'v2', title: 'v-qoder', model: { provider: 'qoder', model: 'dfmodel' } },
  { id: 'v3', title: 'v-magpie', model: { provider: 'magpie', model: 'auto/deepseek-v4.1-flash' } },
  { id: 'v4', title: 'v-deepseek', model: { provider: 'deepseek-official', model: 'deepseek-flash' } },
  { id: 'v5', title: 'v-workbuddy', model: { provider: 'workbuddy', model: 'step-5-preview' } },
  { id: 'v6', title: 'v-bailian', model: { provider: 'magpie', model: 'bailian-token-plan/deepseek-v4.1-flash-1017' } },
]
const V = await shoot(9105, VIS, { shotIcons: true })
console.log('')
console.log('=== ⑦ 图标在真实像素上的对比度（WCAG 相对亮度，只算墨迹像素）===')
const vis = V.visual
for (const key of Object.keys(vis)) {
  const v = vis[key]
  console.log('  ' + (key + '            ').slice(0, 13)
    + '对比度 ' + String(v.iconContrast.toFixed(2)).padStart(5)
    + '  墨迹像素 ' + String(v.iconInk).padStart(3)
    + '  底色 ' + v.bgL.toFixed(3))
}
const visKeys = Object.keys(vis)
// WCAG 1.4.11「非文本内容」门槛是 3.0:1。图标不是纯装饰 ——
// 它在回答「这一行是哪家的模型」，是信息，所以按 3.0:1 要求。
check('**每个图标都过 WCAG 3:1**（信息性非文本内容的门槛；低于这个等于画了个影子）',
  visKeys.length > 0 && visKeys.every((k) => vis[k].iconContrast >= 3.0),
  visKeys.map((k) => k + '=' + vis[k].iconContrast.toFixed(2)).join(' '))
// 对比度只管「墨迹多亮」，管不了「亮块多大、有多白」：
// 白底方块与细线框可以算出同样的对比度，但前者整块发亮、后者只有线条。
// magpie 就是白底方块 —— 去掉压暗后对比度从 3.83 涨到 7.81，
// 因为「底色」被它自己的白底取代了，算式反而更「合格」。
// 所以单独量「又亮又没彩色」的面积：这正好把 saturate 的绿底（workbuddy）放过去，
// 只抓无彩的白底片（magpie / 白底 logo）。
check('**没有整块发白、无彩的图标**（「亮 + 无彩」占比 ≤ 60%；超了就是一张白底片贴在深色面板上）',
  visKeys.length > 0 && visKeys.every((k) => vis[k].solidPct <= 0.60),
  visKeys.map((k) => k + '=' + (vis[k].solidPct * 100).toFixed(0) + '%').join(' '))
check('**墨迹真的落在框里**（墨迹像素 > 12；太少说明画歪了或者根本没画）',
  visKeys.length > 0 && visKeys.every((k) => vis[k].iconInk > 12),
  visKeys.map((k) => k + '=' + vis[k].iconInk).join(' '))
check('**同一档里不许有掉队的**（最暗与最亮相差不超过 4 倍）',
  visKeys.length > 1
  && Math.max(...visKeys.map((k) => vis[k].iconContrast)) / Math.max(1e-6, Math.min(...visKeys.map((k) => vis[k].iconContrast))) <= 4,
  '最亮 ' + Math.max(...visKeys.map((k) => vis[k].iconContrast)).toFixed(2)
  + ' / 最暗 ' + Math.min(...visKeys.map((k) => vis[k].iconContrast)).toFixed(2))

// ⑧ 形状指纹：每个来源画出来必须是**不同的图**。
//    缺口在哪（这是本轮真机取证才发现的）：
//    如果 PROVIDER_BY_PREFIX 认错、或者九个 data URL 被写成同一个，
//    上面七条**全部照绿** —— 尺寸 12x12、位置对、decode 成功、对比度合格、没有白底片。
//    屏幕上却是 30 行一模一样的 logo，而「一样的 logo」恰恰是最难被注意的错：
//    它不刺眼、不破版、不像 bug。所以必须比形状。
//    做法：每张图压成 12x12 的「有墨 / 没墨」二值掩膜，两两算**不同格占比**。
//    为什么二值：见上面 sig 那段注释 —— 存绝对亮度时，同一张图被 brightness(1.5) 与不带滤镜
//    拉出不同的亮度曲线，差 1.22 照样混过。二值之后「同一张图」必然差 0。
const dist2 = (a, b) => {
  let s = 0
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) s += 1
  return s / a.length
}
const pairs = []
for (let i = 0; i < visKeys.length; i += 1) {
  for (let j = i + 1; j < visKeys.length; j += 1) {
    pairs.push({ a: visKeys[i], b: visKeys[j], d: dist2(vis[visKeys[i]].sig, vis[visKeys[j]].sig) })
  }
}
pairs.sort((x, y) => x.d - y.d)
console.log('  形状掩膜墨迹格数：' + visKeys.map((k) => k + '=' + vis[k].sigSum).join(' '))
console.log('  两两不同格占比（最小三对 / 最大三对）：')
for (const p of pairs.slice(0, 3)) console.log('    ' + p.a + ' vs ' + p.b + ' = ' + (p.d * 100).toFixed(1) + '%')
console.log('    …')
for (const p of pairs.slice(-3)) console.log('    ' + p.a + ' vs ' + p.b + ' = ' + (p.d * 100).toFixed(1) + '%')
// 阈值为什么取 15%：六张图在 12x12 上只要有一成半的格子落墨位置不同，就是两张不同的图。
// 取太松（比如 3%）挡不住近似 logo；取太紧（比如 40%）会把「同一族的两版图标」误判成重复。
// 实测正常值在 28%~52%，重复图必然是 0% —— 15% 落在两者之间，且离「0」很远。
check('**六个来源画的是六张不同的图**（两两不同格 ≥ 15%；0% 就是同一张图贴了六遍）',
  visKeys.length >= 2 && pairs.length > 0 && pairs.every((p) => p.d >= 0.15),
  '最小一对 ' + (pairs.length === 0 ? '—' : pairs[0].a + '/' + pairs[0].b + '=' + (pairs[0].d * 100).toFixed(1) + '%'))

// ⑨ 来源误认：provider 是渠道（commandcode）、model 前缀只是它调用的模型家族时，
//    不能把模型家族当成来源。真机 527 会话里 7 条曾被画成 deepseek 鲸鱼 / magpie 喜鹊。
//    这一组是第 144 轮补的：上一轮写夹具时撞见这个 bug，却把 commandcode 的 model
//    改成空串绕过去了 —— 测试全绿，真机照错。这里把真实 model 还原回来。
console.log('')
console.log('=== ⑨ 渠道不被模型家族名冒充 ===')
for (const [t, label] of [[T8, '直接会话'], [T9, '经网关']]) {
  const row = by[t]
  console.log('  ' + label + ' ' + t + '  mono=' + (row === undefined ? 'noRow' : (row.hasMono ? row.title : '—'))
    + ' img=' + (row === undefined ? '?' : String(row.hasImg)))
}
check('**commandcode 直接会话画 CC，不画 deepseek 鲸鱼**',
  by[T8] !== undefined && by[T8].hasImg === false && by[T8].hasMono === true && by[T8].title === 'CommandCode',
  by[T8] === undefined ? 'noRow' : 'img=' + by[T8].hasImg + ' mono=' + by[T8].hasMono + ' title=' + JSON.stringify(by[T8].title))
check('**commandcode 经网关也画 CC，不画 magpie 喜鹊**',
  by[T9] !== undefined && by[T9].hasImg === false && by[T9].hasMono === true && by[T9].title === 'CommandCode',
  by[T9] === undefined ? 'noRow' : 'img=' + by[T9].hasImg + ' mono=' + by[T9].hasMono + ' title=' + JSON.stringify(by[T9].title))

console.log('')
console.log(failed === 0
  ? '提供商图标：来源、尺寸、位置、读屏、代价、窄版六处一致 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
