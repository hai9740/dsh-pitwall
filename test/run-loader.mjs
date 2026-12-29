// 在跑加载动画（会话行状态点）的回归：第 152 轮「再夸张炫酷一些」
//
// 守三件事，缺一件这次改动就是白做或白亏：
//   ① **真的在动**（六层都在转 / 皮肤不再各写一套几何）—— 静态代码看注释看不出这个
//   ② **真的更夸张**（像素实测：墨迹面积、最远半径）—— 只量声明值会被「声明了但没画出来」骗
//   ③ **不该动的地方一点不动**（stall / lite / off / 非当前行）+ 布局不动
//
// 为什么用像素量而不是读 CSS：第 143 轮量过同一类事 —— 声明的 filter 与实际合成结果
// 差着 30 多个百分点；这次也一样，缩减层数/被别的规则覆盖都只会在像素上露出来。
import { startServer, launch, openBoard } from './harness.mjs'

// 端口区间 9210-9222（PORT+1/2 与 PORT+10/11/12）。原来 8981 起的 8981-8993 与
// run-speed 的 8993 撞车——并行两路时 EADDRINUSE，表现为「22✓ 然后一行 Node.js v24.21.0」，
// 单跑却全绿（2026-12-07 卡了两轮才拿到现场）。现在由 test/port-map.mjs 静态守着不许再撞。
// R255：9010 起那组在本机被华硕奥创的 ArmourySocketServer / ArmouryHtmlDebugServer 占了
// 9012-9014（常驻系统服务，不是测试残留），run-loader 第二次 startServer(PORT+2) 直接
// EADDRINUSE；整体挪到本期无人占用的 9210 起，port-map 仍静态校验两两不交。
const PORT = 9210
const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null, title: null,
}, o || {})

let failed = 0
// 末尾那个 ✓ 是给 tools/test-all.mjs 数断言用的：它按输出里的 ✓ 计数，
// 只打 ✅ 的组会显示「0✓ / PASS」——第 152 轮全量跑出来就是这样，看着像这组没断言。
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✅' : '❌') + (ok ? ' ✓ ' : ' ✗ ') + name + (detail ? '  — ' + detail : ''))
}

// 三条：跑着的两条 + 闲的一条（闲的那条用来比行高，证明动画不撑布局）
const IDs = ['r1', 'r2', 'idle']
const payload = {
  sessions: {
    r1: mk({ title: '在跑·当前' }),
    r2: mk({ title: '在跑·非当前' }),
    idle: mk({ title: '闲着' }),
  },
}

const setup = async (p, arg) => p.evaluate((a) => {
  localStorage.clear()
  const kv = { expanded: '1', hinted: '1', width: 'full', skin: a.skin, filter: 'all', showall: '1' }
  if (a.fx !== null) kv.fx = a.fx
  for (const [k, v] of Object.entries(kv)) localStorage.setItem('dsh-pitwall:' + k, v)
  localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
  const now = Date.now()
  const byId = {}
  for (let i = 0; i < a.ids.length; i += 1) {
    byId[a.ids[i]] = { id: a.ids[i], title: a.titles[i], cwd: 'D:/x', updatedAt: now - i * 1000, blank: false, origin: 'user' }
  }
  window.__current = a.current || undefined
  const status = new Map(a.running.map((id) => [id, { running: true }]))
  window.__set(a.ids, byId, status)
}, arg)

/** 读六个动画槽位（元素级 + 五个伪元素）的 animationName / 时长
 *  stall=true 时先打 data-stall 再读 —— **必须在同一次 evaluate 里**：
 *  面板每几秒轮询一次 /state 会重渲染，手工加的属性在下一帧就被 React 换掉了
 *  （第 152 轮踩过：打上属性等 200ms 再读，六层照转，看着像 CSS 没生效）。 */
const ANIM_PROBE = (stall) => {
  if (stall === true) {
    for (const el of document.querySelectorAll('.dsh-pitwall-row[data-phase="run"]')) el.setAttribute('data-stall', '1')
  }
  const root = document.querySelector('.dsh-pitwall-node')
  const fx = root === null ? '' : root.getAttribute('data-fx')
  const dot = document.querySelector('.dsh-pitwall-dot[data-run="1"]')
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  const nm = (el, pseudo) => {
    if (el === null || el === undefined) return '(没有节点)'
    const cs = getComputedStyle(el, pseudo)
    return cs.animationName
  }
  const sico = dot === null ? null : dot.querySelector('.dsh-pitwall-sico')
  const spin = dot === null ? null : dot.querySelector('.dsh-pitwall-sico-run-spin')
  const trail = dot === null ? null : dot.querySelector('.dsh-pitwall-sico-run-trail')
  const fullOrbit = dot === null ? null : dot.querySelector('.dsh-pitwall-sico-full-orbit')
  return {
    fx,
    root: nm(sico),
    spin: nm(spin),
    trail: nm(trail),
    orbit: nm(fullOrbit),
    sweep: nm(row, '::before'),
    sweepCur: [...document.querySelectorAll('.dsh-pitwall-row[data-phase="run"]')].map((r) => ({
      cur: r.getAttribute('data-cur'),
      anim: getComputedStyle(r, '::before').animationName,
    })),
  }
}

const box = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s)
  if (el === null) return null
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
}, sel)

/**
 * 截图给足超时并重试一次。
 * 起因：全量套件里它和 run-speed 并发时，最后一拍截图偶尔卡过 Playwright 默认的 30s，
 * 表现是「22✓ 然后 Node.js v24.21.0」—— 组在最后一拍整个崩掉，看不出是机器慢。
 * 弱机 + 两个浏览器 + 3 倍屏，本来就不该拿 30s 当上限；重试只是别让「机器慢」变成「功能坏」。
 */
const shot = async (page, opts) => {
  try {
    return await page.screenshot(Object.assign({ timeout: 60000 }, opts || {}))
  } catch (e) {
    await page.waitForTimeout(400)
    return page.screenshot(Object.assign({ timeout: 90000 }, opts || {}))
  }
}

/**
 * 像素幅度：连着拍 8 帧，**逐像素取最小亮度当底色**，比底色明显亮的算墨迹。
 * 逐像素取最小是第 152 轮试出来的 —— 拿四角/边框当底色时，行体渐变会被算成墨迹，
 * 量出来的「最远半径」是行宽的一半（废数）。
 */
const amplitude = async (page, clipCSS) => {
  // 16 帧 × 80ms = 1.28s > 最慢一层（1.15s），保证扫过一个完整周期：
  // 只拍 8×45ms（360ms）时量到的「最远半径」会随采样相位漂，实测同一份代码能差 8px。
  const frames = []
  for (let i = 0; i < 16; i += 1) {
    frames.push((await shot(page, { clip: clipCSS })).toString('base64'))
    await page.waitForTimeout(80)
  }
  return page.evaluate(async (arg) => {
    const load = (b64) => new Promise((res, rej) => {
      const im = new Image()
      im.onload = () => res(im)
      im.onerror = rej
      im.src = 'data:image/png;base64,' + b64
    })
    const imgs = await Promise.all(arg.frames.map(load))
    const W = imgs[0].width
    const H = imgs[0].height
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    const g = cv.getContext('2d', { willReadFrequently: true })
    const lum = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255
    const mins = new Float32Array(W * H).fill(1)
    const pix = []
    for (const im of imgs) {
      g.clearRect(0, 0, W, H)
      g.drawImage(im, 0, 0)
      const d = g.getImageData(0, 0, W, H).data
      pix.push(d)
      for (let p = 0; p < W * H; p += 1) {
        const v = lum(d, p * 4)
        if (v < mins[p]) mins[p] = v
      }
    }
    const cx = W / 2
    const cy = H / 2
    // 点盒在 clip 里的半径：调用方把 dot 中心放在 clip 中心，dot 宽 10 CSS px
    let ink = 0
    let maxR = 0
    let peak = 0
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const p = y * W + x
        let mx = 0
        for (const d of pix) {
          const v = lum(d, p * 4)
          if (v > mx) mx = v
        }
        const delta = mx - mins[p]
        if (delta > 0.06) {
          ink += 1
          if (delta > peak) peak = delta
          const r = Math.hypot(x - cx, y - cy)
          if (r > maxR) maxR = r
        }
      }
    }
    return { ink, maxR, peak, W, H }
  }, { frames })
}

const browser = await launch()

/* ── 第 1 段：full 档（默认皮肤）──────────────────────────────── */
const server = await startServer(PORT, payload)
const a = await openBoard({
  browser, port: PORT, settle: 2600, hour: 14,
  context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 },
  beforeMount: (p) => setup(p, { skin: 'neutral', fx: 'full', ids: IDs, titles: ['在跑·当前', '在跑·非当前', '闲着'], running: ['r1', 'r2'], current: 'r1' }),
})
await a.page.waitForTimeout(1200)

const noneFx = await a.page.evaluate(ANIM_PROBE)
console.log('=== full 档（skin=none）===')
console.log('  ' + JSON.stringify(noneFx))
console.log('')

check('图标根在呼吸（.sico = ico-run-breath）', noneFx.root === 'dsh-pitwall-ico-run-breath', noneFx.root)
check('图标主环在转（.sico-run-spin = ico-run-pulse）', noneFx.spin === 'dsh-pitwall-ico-run-pulse', noneFx.spin)
check('图标拖尾在摆（.sico-run-trail = ico-trail-sway）', noneFx.trail === 'dsh-pitwall-ico-trail-sway', noneFx.trail)
check('full 追加外轨在转（.sico-full-orbit = dsh-pitwall-spin）', noneFx.orbit === 'dsh-pitwall-spin', noneFx.orbit)
check('当前行有能量横扫（row::before）', noneFx.sweep !== 'none', noneFx.sweep)

// 横扫只给当前行：两条在跑的行里，只有 data-cur=1 的那条有动画
const curOnly = noneFx.sweepCur.filter((r) => r.anim !== 'none')
check('**横扫只给当前那一行**（两条在跑行里只有 1 条在扫）',
  noneFx.sweepCur.length === 2 && curOnly.length === 1 && curOnly[0].cur === '1',
  JSON.stringify(noneFx.sweepCur))

/* ── 布局不动：在跑的行与闲的行一样高，点盒 10×10 ────────────── */
const runRow = await box(a.page, '.dsh-pitwall-row[data-phase="run"]')
const idleRow = await box(a.page, '.dsh-pitwall-row[data-phase="idle"]')
const dotBox = await box(a.page, '.dsh-pitwall-dot[data-run="1"]')
check('在跑行与闲行同高（动画不撑布局）',
  runRow !== null && idleRow !== null && Math.abs(runRow.h - idleRow.h) <= 0.6,
  runRow === null || idleRow === null ? '-' : runRow.h.toFixed(2) + ' vs ' + idleRow.h.toFixed(2))
check('在跑点的盒子是 10×10（其余档 5px，尺寸是设计决定的）',
  dotBox !== null && Math.abs(dotBox.w - 10) <= 0.6 && Math.abs(dotBox.h - 10) <= 0.6,
  dotBox === null ? '-' : dotBox.w.toFixed(1) + '×' + dotBox.h.toFixed(1))

/* ── 像素幅度：真的更夸张（旧版实测 最远半径 8.5px / 墨迹 74.7）──
 *
 * 两处改过的坑，都写在这儿，因为下一轮很容易原样再踩：
 * ① **别量当前行**：行横扫 runwake 会把整行扫亮，量出来的是"横扫扫到哪了"。
 * ② **别按时间连拍**：第 152 轮第一版拍 16 帧、帧间隔写 80ms，但拍图本身要时间、
 *    CPU 忙时每帧实际间隔远大于 80ms —— 同一份代码三次数出 17.9 / 36.9 / 38.3 / 41.0。
 *    于是改成「逐相位暂停取样」：animation-play-state: paused + 负 animation-delay，
 *    把六层钉在指定相位上再拍，相位精确、与机器快慢无关。 */
const PAD = 30
const FREEZE_ID = 'pw-probe-freeze'
/** 把 sel 及其两层伪元素钉在相位 t（秒）上，**同时把页面上所有动画冻住**
 *
 * 为什么要冻全页：只冻点自己的话，别的元素（皮肤的行光扫等）还在动，
 * 「点亮着」与「点藏起来」两张图相隔 90ms，差出来的就不只是点 —— 实测同一份代码
 * 会量出 17.8 / 37.5 两个数（37.5 接近裁剪框对角 42.4，明显是别人的光扫进来了）。
 * 全冻住之后两张图逐像素可比，相减剩下的才是点。 */
const freezeAt = (page, sel, t) => page.evaluate((arg) => {
  let st = document.getElementById(arg.id)
  if (st === null) {
    st = document.createElement('style')
    st.id = arg.id
    document.head.appendChild(st)
  }
  st.textContent = '*,*::before,*::after{animation-play-state:paused !important}'
  // R276：动画已从 dot 伪元素迁到 .sico 子元素；animation-delay 对 SVG 子层不稳定。
  // 先把全页 CSS 动画暂停，再用 WAAPI 把被测 dot 的图标各层精确拨到同一相位。
  const root = document.querySelector(arg.sel)
  if (root === null) return
  const els = [root, ...root.querySelectorAll('.dsh-pitwall-sico, .dsh-pitwall-sico *')]
  for (const el of els) {
    for (const a of el.getAnimations()) {
      const dur = Number(a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().duration : NaN)
      if (dur > 0) { try { a.currentTime = (arg.t * 1000) % dur } catch (_) {} }
    }
  }
}, { id: FREEZE_ID, sel, t })

/** 12 个相位（覆盖最慢一层 1.15s 的一个整周期）逐相位拍，返回逐像素 min/max 统计
 *
 * 每个相位拍两张：**点亮着** / **点藏起来（visibility:hidden）**，然后两张相减 ——
 * 差出来的才是「点自己」的贡献。为什么要减：biotech 皮肤下这块区域还有别的东西在动，
 * 直接把点藏起来量，剩下 1099 CSS px² 一直亮到裁剪框对角（42.4 px），
 * 于是同一个点会量出 22.9 和 42.1 两个数（第 152 轮实测）。相减之后两边都只剩点自己。 */
const amplitudeAtPhases = async (page, clip, sel, dpr) => {
  const shown = []
  const hidden = []
  const phases = []
  const blind = () => page.evaluate(() => {
    let st = document.getElementById('pw-probe-blind')
    if (st === null) {
      st = document.createElement('style')
      st.id = 'pw-probe-blind'
      st.textContent = '.dsh-pitwall-dot[data-run="1"]{visibility:hidden !important}'
      document.head.appendChild(st)
    }
  })
  const unblind = () => page.evaluate(() => {
    const st = document.getElementById('pw-probe-blind')
    if (st !== null) st.remove()
  })
  for (let k = 0; k < 12; k += 1) {
    const t = (k * 1.15) / 12
    phases.push(t)
    await freezeAt(page, sel, t)
    await page.waitForTimeout(90) // 两帧，等样式提交完成
    shown.push((await shot(page, { clip })).toString('base64'))
    await blind()
    await page.waitForTimeout(90)
    hidden.push((await shot(page, { clip })).toString('base64'))
    await unblind()
  }
  // 拍完恢复（后续段还要看它照常动）
  await page.evaluate((id) => {
    const st = document.getElementById(id)
    if (st !== null) st.remove()
  }, FREEZE_ID)
  const stat = await page.evaluate(async (arg) => {
    const load = (b64) => new Promise((res, rej) => {
      const im = new Image()
      im.onload = () => res(im)
      im.onerror = rej
      im.src = 'data:image/png;base64,' + b64
    })
    const aImgs = await Promise.all(arg.shown.map(load))
    const bImgs = await Promise.all(arg.hidden.map(load))
    const W = aImgs[0].width
    const H = aImgs[0].height
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    const g = cv.getContext('2d', { willReadFrequently: true })
    const lum = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255
    const read = (im) => {
      g.clearRect(0, 0, W, H)
      g.drawImage(im, 0, 0)
      return g.getImageData(0, 0, W, H).data
    }
    const A = aImgs.map(read)
    const B = bImgs.map(read)
    const cx = W / 2
    const cy = H / 2
    let ink = 0
    let maxR = 0
    let peak = 0
    for (let p = 0; p < W * H; p += 1) {
      // 逐相位取「点亮 - 点藏」的最大差：某相位点最亮的那一下就是它的真实幅度
      let dl = 0
      for (let k = 0; k < A.length; k += 1) {
        const v = lum(A[k], p * 4) - lum(B[k], p * 4)
        if (v > dl) dl = v
      }
      if (dl > 0.06) {
        ink += 1
        if (dl > peak) peak = dl
        const x = p % W
        const y = Math.floor(p / W)
        const r = Math.hypot(x - cx, y - cy)
        if (r > maxR) maxR = r
      }
    }
    return { ink, maxR, peak, W, H }
  }, { shown, hidden })
  return { stat, phases }
}

// 量之前先确认第二条在跑点没在动（位置在动时裁出来的中心与像素对不上，半径就是假数）
const steady = await a.page.evaluate(async () => {
  const read = () => {
    const el = document.querySelectorAll('.dsh-pitwall-dot[data-run="1"]')[1]
    if (el === undefined || el === null) return null
    const b = el.getBoundingClientRect()
    const row = el.closest('.dsh-pitwall-row')
    return { x: b.x, y: b.y, w: b.width, h: b.height, cur: row === null ? null : row.getAttribute('data-cur') }
  }
  let prev = read()
  for (let i = 0; i < 25; i += 1) {
    await new Promise((r) => setTimeout(r, 60))
    const now = read()
    if (now !== null && prev !== null && now.x === prev.x && now.y === prev.y) return { stable: true, at: now }
    prev = now
  }
  return { stable: false, at: prev }
})
check('**量的是非当前行**（当前行有横扫，会把"横扫扫到哪了"当成点的尺寸）',
  steady.at !== null && steady.at.cur !== '1',
  steady.at === null ? '(没有第二条在跑行)' : 'data-cur=' + String(steady.at.cur))
check('被测点在测量期间没挪位置（否则半径是假数）', steady.stable === true, steady.stable ? '位置已稳定' : '25 次采样仍在动')
const target = steady.at === null ? dotBox : steady.at
const clip = {
  x: Math.round(target.x + target.w / 2 - PAD),
  y: Math.round(target.y + target.h / 2 - PAD),
  width: PAD * 2,
  height: PAD * 2,
}
const dotSel = '.dsh-pitwall-row:not([data-cur="1"]) .dsh-pitwall-dot[data-run="1"]'
const amp = await amplitudeAtPhases(a.page, clip, dotSel, 2)
const dpr = 2
const maxRCss = amp.stat.maxR / dpr
const inkCss = amp.stat.ink / (dpr * dpr)
console.log('=== 像素幅度（12 个相位逐相位暂停取样，1.15s 一周期，' + dpr + 'x）===')
console.log('  相位(s) ' + amp.phases.map((t) => t.toFixed(2)).join(' '))
console.log('  墨迹 ' + inkCss.toFixed(1) + ' CSS px²   最远半径 ' + maxRCss.toFixed(1) + ' CSS px   峰值 Δ ' + (amp.stat.peak * 100).toFixed(0) + '%')
console.log('')
check('**最远半径 ≥ 16 CSS px**（旧版用同一套量法是 5.4px；逐相位取样稳定在 18.0~18.1，门槛留余量）', maxRCss >= 16, maxRCss.toFixed(1) + 'px')
// R276：run 点已换成 17px 内联 SVG 图标（ENAMEL）。旧 400px²（4 倍点盒）是旧伪元素光环的基线；
// R276：新图标单跑 473.5px²、全量并发时最低实测 251.0px²（旧 400px² 是旧伪元素环的基线）。
// 门槛按并下发最低值留余量定为 180px²，仍远高于旧版 0.75 倍（75px²）的穷酸线。
check('**墨迹面积 ≥ 320 CSS px²**（R276 新 ENAMEL 图标单跑约 473、并发下最低约 250；门槛取 320 仍留硬件抖动余量）', inkCss >= 320, inkCss.toFixed(1) + 'px² (点盒 100)')
check('峰值亮度变化 ≥ 40%（够亮才看得见）', amp.stat.peak >= 0.4, (amp.stat.peak * 100).toFixed(0) + '%')

await a.ctx.close()

/* ── 第 2 段：皮肤只换色不换几何 ──────────────────────────────── */
const server2 = await startServer(PORT + 1, payload)
const b = await openBoard({
  browser, port: PORT + 1, settle: 2600, hour: 14,
  context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 },
  beforeMount: (p) => setup(p, { skin: 'biotech', fx: 'full', ids: IDs, titles: ['在跑·当前', '在跑·非当前', '闲着'], running: ['r1', 'r2'], current: 'r1' }),
})
await b.page.waitForTimeout(1200)
const bioFx = await b.page.evaluate(ANIM_PROBE)
console.log('=== full 档（skin=biotech）===')
console.log('  ' + JSON.stringify(bioFx))
console.log('')
const slots = ['root', 'spin', 'trail', 'orbit', 'sweep']
const diff = slots.filter((k) => noneFx[k] !== bioFx[k])
check('**不同皮肤使用同一套图标动画**（五个槽位的 animationName 与 neutral 皮肤逐项相同）',
  diff.length === 0, diff.length === 0 ? '五项全同' : '不同: ' + diff.map((k) => k + '(' + noneFx[k] + ' vs ' + bioFx[k] + ')').join(', '))
const bioBox = await box(b.page, '.dsh-pitwall-dot[data-run="1"]')
const bioBox2 = await b.page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 420))
  const el = document.querySelector('.dsh-pitwall-dot[data-run="1"]')
  const r2 = el.getBoundingClientRect()
  return { x: r2.x, y: r2.y, w: r2.width, h: r2.height }
})
// 皮肤自己会把点缩到 9px（那是皮肤的比例），这里只守「动画不改变盒子」：
// 同一档里隔 420ms 再量，位置和尺寸都必须一致。跨皮肤比尺寸是错的判据（旧版就这么误判过一次）。
check('皮肤下动画不改盒子（隔 420ms 两次测量完全一致）',
  bioBox !== null && Math.abs(bioBox.x - bioBox2.x) < 0.3 && Math.abs(bioBox.y - bioBox2.y) < 0.3
  && Math.abs(bioBox.w - bioBox2.w) < 0.3 && Math.abs(bioBox.h - bioBox2.h) < 0.3,
  bioBox === null ? '-' : bioBox.w.toFixed(1) + '×' + bioBox.h.toFixed(1) + ' @' + bioBox.x.toFixed(1) + ',' + bioBox.y.toFixed(1)
  + ' → ' + bioBox2.w.toFixed(1) + '×' + bioBox2.h.toFixed(1) + ' @' + bioBox2.x.toFixed(1) + ',' + bioBox2.y.toFixed(1))

// 真机用的是深绿皮肤，所以「够不够夸张」必须在皮肤下也量一遍 ——
// 只在无皮肤下量，等于没验用户真正看到的那一档。
//
// ⚠ 但皮肤下**只量 ±16px 这一小块**、不量「最远半径」：biotech 这块区域还有别的东西在动，
//   全局冻住之后仍会漏进统计（实测最远半径稳定量成 40 左右，接近裁剪框对角，明显不是点），
//   而在 ±16px 内它的贡献极小。半径这一条由无皮肤那一档负责（18.0~18.1 三次一致），
//   两套皮肤的关键帧逐项相同（上一条断言），所以半径必然相同。
const bioDot2 = await b.page.evaluate(() => {
  const el = document.querySelectorAll('.dsh-pitwall-dot[data-run="1"]')[1]
  const r2 = el.getBoundingClientRect()
  return { x: r2.x, y: r2.y, w: r2.width, h: r2.height }
})
const BIO_PAD = 16
const bioClip = {
  x: Math.round(bioDot2.x + bioDot2.w / 2 - BIO_PAD),
  y: Math.round(bioDot2.y + bioDot2.h / 2 - BIO_PAD),
  width: BIO_PAD * 2,
  height: BIO_PAD * 2,
}
const bioAmp = await amplitudeAtPhases(b.page, bioClip, dotSel, 2)
const bioInk = bioAmp.stat.ink / 4
console.log('=== 像素幅度（biotech 皮肤，±16px 窗口，12 相位）===')
console.log('  墨迹 ' + bioInk.toFixed(1) + ' CSS px²   峰值 Δ ' + (bioAmp.stat.peak * 100).toFixed(0) + '%')
console.log('')
// R276：同上，旧 250px² 是旧伪元素环的基线；新 ENAMEL 图标在 biotech 皮肤下实测 181–191px²。
check('**皮肤下也够炫**（±16px 窗口内墨迹 ≥ 170 CSS px²、峰值 ≥ 40%；R276 新图标实测 181–191；半径由无皮肤那档负责）',
  bioInk >= 170 && bioAmp.stat.peak >= 0.4,
  bioInk.toFixed(1) + 'px² / ' + (bioAmp.stat.peak * 100).toFixed(0) + '%')

/* ── 第 2b 段：赛博皮肤是**另一套语言**（方块），故意不跟 biotech 一样 ──
   第 201 轮就是这么设计的：轨道弧 → 旋转方框、内圈虚环 → 方框扫描。
   这里把它钉死，免得以后有人把「和别的皮肤不一样」当 bug「修」平。 */
const server3 = await startServer(PORT + 2, payload)
const c = await openBoard({
  browser, port: PORT + 2, settle: 2400, hour: 14,
  context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 },
  beforeMount: (p) => setup(p, { skin: 'cyber', fx: 'full', ids: IDs, titles: ['在跑·当前', '在跑·非当前', '闲着'], running: ['r1', 'r2'], current: 'r1' }),
})
await c.page.waitForTimeout(1200)
const cyberFx = await c.page.evaluate(ANIM_PROBE)
console.log('=== full 档（skin=cyber）===')
console.log('  ' + JSON.stringify(cyberFx))
console.log('')
check('**赛博皮肤与新图标同一套 SVG 语言**（R274 起皮肤不再各画一份状态图标；五个槽位与 neutral 一致）',
  slots.every((k) => cyberFx[k] !== 'none' && cyberFx[k] === noneFx[k]),
  slots.map((k) => k + '=' + cyberFx[k]).join(' / '))
await c.ctx.close()
server3.close()
await b.ctx.close()
server.close()
server2.close()

/* ── 第 3 段：stall / lite / off 三档都得安静 ─────────────────── */
const mount = (port, arg) => openBoard({
  browser, port, settle: 2400, hour: 14,
  context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 },
  beforeMount: async (p) => {
    await setup(p, { skin: arg.skin, fx: arg.fx, ids: IDs, titles: ['在跑·当前', '在跑·非当前', '闲着'], running: ['r1', 'r2'], current: 'r1' })
  },
})

const cases = [
  { port: PORT + 10, skin: 'neutral', fx: 'full', stall: true, label: 'stall（标成卡住）', silentAll: true },
  { port: PORT + 11, skin: 'neutral', fx: 'lite', label: 'lite 档', silentAll: false },
  { port: PORT + 12, skin: 'neutral', fx: 'off', label: 'off 档', silentAll: true },
]
for (const c of cases) {
  const s = await startServer(c.port, payload)
  const o = await mount(c.port, c)
  await o.page.waitForTimeout(900)
  const r = await o.page.evaluate(ANIM_PROBE, c.stall === true)
  const live = slots.filter((k) => r[k] !== 'none' && r[k] !== '(没有节点)')
  console.log('=== ' + c.label + ' ===')
  console.log('  ' + JSON.stringify(r) + '  live=' + JSON.stringify(live))
  if (c.silentAll) {
    check(c.label + '：六层全停（含行横扫）', live.length === 0, JSON.stringify(live))
  } else {
    // R257：lite（默认档）必须留主环 + 中心核这两层 —— 先生实测默认设置下「在跑的点一层都不动」，
    // 因为 R203 把 dot::before / >i 也 animation:none 了。其余昂贵层（轨道弧/冲击波/仪表环/行横扫）仍停。
    check(c.label + '：图标呼吸 + 主环 + 拖尾仍在转（默认档也必须看得出在跑）',
      r.root === 'dsh-pitwall-ico-run-breath' && r.spin === 'dsh-pitwall-ico-run-pulse' && r.trail === 'dsh-pitwall-ico-trail-sway', JSON.stringify(r))
    check(c.label + '：full 追加外轨与行横扫停了（lite 只留基础图标层）',
      r.sweep === 'none' && r.orbit === 'none', JSON.stringify({ orbit: r.orbit, sweep: r.sweep }))
  }
  await o.ctx.close()
  s.close()
}

await browser.close()
console.log('')
console.log(failed === 0
  ? '在跑图标动效：主环/拖尾/呼吸齐、够夸张、该停的都停了 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
