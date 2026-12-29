// 第189轮视觉 V8：safety / patina / night / indigo 的纹理要「看得见」且互不相同。
//
// 为什么不能只读 CSS 声明：R185 的四条 ::before 都在，声明里写着 radial/repeating，
// 但实测局部梯度能量 4.48–5.94，和一条普通渐变（biotech 4.38）同档 —— 写了不等于看得见。
// 这里把卡片子元素全部隐藏，只截背景层，逐像素算 Laplacian 高频能量，再量三个专属记号：
//   safety 顶部 7px 黄黑警示带 → topDiff（整张卡唯一强记号，不靠满屏斜条）
//   patina 左缘 2px 铜线 + 1px 细砂 → leftDiff
//   night  星点密度 → grad + 底部冷光地平线 → bottomBR
//   indigo 28px 蓝图网格 → lap（整体纹理能量）
// 判据用「比同主题四套基础皮肤的最高值再高 1.0–2.0」，再要求四套指纹两两不同；不靠写死绝对值。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9066
const SKINS = ['biotech', 'jade', 'cyber', 'deepseek', 'safety', 'patina', 'night', 'indigo']
const TARGET = ['safety', 'patina', 'night', 'indigo']
const BASE = ['biotech', 'jade', 'cyber', 'deepseek']
const THEMES = ['dark', 'light']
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

const server = await startServer(PORT, { sessions: { P1: mk() } })
const browser = await launch()
const shots = []

for (const theme of THEMES) {
  for (const skin of SKINS) {
    const { ctx, page } = await openBoard({
      browser, port: PORT, settle: 700,
      context: { viewport: { width: 800, height: 900 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate(([sk]) => {
          localStorage.clear()
          for (const [k, v] of Object.entries({
            expanded: '1', hinted: '1', width: 'full', skin: sk, filter: 'all', showall: '1',
          })) localStorage.setItem('dsh-pitwall:' + k, v)
          localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
          window.__set(['P1'], { P1: { id: 'P1', title: '纹理测试', cwd: 'Documents/车辆管理工作', updatedAt: Date.now() - 60000, blank: false, origin: 'user' } }, new Map())
        }, [skin])
      },
    })
    if (theme === 'light') {
      await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
      // 并发跑时 CSS 主题切换的 300ms 过渡可能还没走完，浅色纹理只截到半途。
      // 量的是静态纹理，不是过渡动画，先冻结再取样。
      await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' })
    }
    await page.waitForTimeout(350)
    const rect = await page.evaluate(() => {
      const card = document.querySelector('.dsh-pitwall-card')
      if (!card) return null
      for (const el of card.querySelectorAll('*')) el.style.visibility = 'hidden'
      // 只量背景纹理：底栏在 R191 放大到 24px 命中区后，按钮底色会抬高整张卡的
      // Laplacian 能量，把「浅色 cyber 的 1px 扫描线」也算成基线，纹理阈值随之失真。
      // 直接从布局里拿掉，避免任何子元素（含隐藏后仍占位的）污染背景采样。
      const foot = card.querySelector('.dsh-pitwall-foot')
      if (foot) foot.style.display = 'none'
      const r = card.getBoundingClientRect()
      return { x: r.left, y: r.top, w: r.width, h: r.height }
    })
    if (!rect) throw new Error('找不到卡片：' + skin)
    const buf = await page.screenshot({
      clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h },
      animations: 'disabled',
    })
    shots.push({ skin, theme, b64: buf.toString('base64') })
    await ctx.close()
  }
}
await browser.close()
server.close()

// 用浏览器自己的 canvas 解码（不引 pngjs / sharp，和 visual-readability 同一条路）
const b2 = await launch()
const c2 = await b2.newContext()
const p2 = await c2.newPage()
const stats = await p2.evaluate(async (arg) => {
  const load = (b64) => new Promise((res, rej) => {
    const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = 'data:image/png;base64,' + b64
  })
  const out = []
  for (const s of arg) {
    const im = await load(s.b64)
    const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height
    const g = cv.getContext('2d'); g.drawImage(im, 0, 0)
    const W = im.width, H = im.height
    const d = g.getImageData(0, 0, W, H).data
    const gray = new Float64Array(W * H)
    let sum = 0
    for (let i = 0; i < W * H; i += 1) {
      const j = i * 4
      gray[i] = 0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2]
      sum += gray[i]
    }
    const mean = sum / (W * H)
    let lapSum = 0, lapN = 0, gradSum = 0
    for (let y = 4; y < H - 4; y += 1) {
      for (let x = 4; x < W - 4; x += 1) {
        const i = y * W + x
        lapSum += Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - W] - gray[i + W])
        gradSum += Math.abs(gray[i + 1] - gray[i - 1]) + Math.abs(gray[i + W] - gray[i - W])
        lapN += 1
      }
    }
    const rowAvg = (y0, y1, x0, x1) => {
      let v = 0, n = 0
      for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { v += gray[y * W + x]; n += 1 }
      return n ? v / n : 0
    }
    const topDiff = Math.abs(rowAvg(1, 8, 8, W - 8) - rowAvg(16, 34, 8, W - 8))
    const leftDiff = Math.abs(rowAvg(16, H - 16, 1, 3) - rowAvg(16, H - 16, 10, 22))
    // R276：暗色 night 的底部冷光是一条 1px 细线，clip 取整偶发让采样行（原 H-3..H-2）
    // 错过它一像素 → bottomBR 从 18.6 掉到 10.2。改为在底部 8 行里逐行求 (B-R) 均值，
    // 找出均值最高的那一行（冷光所在行），再取该行及其上下相邻有效行的均值；
    // 仍只量卡片背景；用邻行均值而不是单行峰值，避免只取单行像素抖动的最高点。
    const rowBR = []
    for (let y = Math.max(0, H - 8); y < H; y += 1) {
      let bRow = 0, rRow = 0, nRow = 0
      for (let x = 8; x < W - 8; x += 1) {
        const j = (y * W + x) * 4
        bRow += d[j + 2]; rRow += d[j]; nRow += 1
      }
      if (nRow > 0) rowBR.push((bRow - rRow) / nRow)
    }
    let bottomBR = 0
    if (rowBR.length > 0) {
      let peakAt = 0
      for (let k = 1; k < rowBR.length; k += 1) if (rowBR[k] > rowBR[peakAt]) peakAt = k
      let sumBR = 0, nBR = 0
      for (let k = Math.max(0, peakAt - 1); k <= Math.min(rowBR.length - 1, peakAt + 1); k += 1) { sumBR += rowBR[k]; nBR += 1 }
      bottomBR = sumBR / nBR
    }
    out.push({
      skin: s.skin, theme: s.theme, w: W, h: H,
      mean: Math.round(mean * 10) / 10,
      lap: Math.round((lapSum / lapN) * 100) / 100,
      grad: Math.round((gradSum / lapN) * 100) / 100,
      topDiff: Math.round(topDiff * 10) / 10,
      leftDiff: Math.round(leftDiff * 10) / 10,
      bottomBR: Math.round(bottomBR * 10) / 10,
    })
  }
  return out
}, shots)
await b2.close()

const at = (theme, skin) => stats.find((s) => s.theme === theme && s.skin === skin)
console.log('=== 纹理指纹（隐藏内容后的卡片背景）===')
for (const s of stats) console.log(`  ${s.theme.padEnd(5)} ${s.skin.padEnd(9)} lap=${s.lap} grad=${s.grad} top=${s.topDiff} left=${s.leftDiff}`)

for (const theme of THEMES) {
  if (theme === 'dark') {
    const baseMax = Math.max(...BASE.map((s) => at(theme, s).lap))
    // 深色下四套基础皮肤仍是柔和渐变，目标纹理应当比它们更高频。
    const need = { patina: 2.0, night: 2.0, indigo: 1.0 }
    for (const [skin, add] of Object.entries(need)) {
      const v = at(theme, skin)
      check(`dark ${skin}：纹理能量 > 基础皮肤最高值 ${baseMax} + ${add}`,
        v.lap > baseMax + add, `lap=${v.lap}`)
    }
  } else {
    // 浅色下 R191 已给四套基础皮肤各自加了 1px 纹理（cyber 扫描线 lap 11.7），
    // 再拿「全局 Laplacian 最高值」当基线等于要求目标纹理比扫描线更密——那不是设计目标。
    // 浅色改用每套纹理自己的识别记号：铜线、冷光地平线、蓝图网格，各自必须过可见门槛。
    check('light patina：左缘铜线可见（leftDiff ≥ 30）', at('light', 'patina').leftDiff >= 30,
      `left=${at('light', 'patina').leftDiff}`)
    check('light night：底部冷光地平线可见（bottomBR ≥ 20）', at('light', 'night').bottomBR >= 20,
      `bottomBR=${at('light', 'night').bottomBR}`)
    check('light indigo：28px 蓝图网格可见（lap ≥ 5.5）', at('light', 'indigo').lap >= 5.5,
      `lap=${at('light', 'indigo').lap}`)
  }
  // 四条目标纹理彼此不能是同一种花纹：用 [lap, grad, topDiff, leftDiff] 的归一化向量距离粗筛
  for (let i = 0; i < TARGET.length; i += 1) {
    for (let j = i + 1; j < TARGET.length; j += 1) {
      const a = at(theme, TARGET[i]), b = at(theme, TARGET[j])
      const dist = Math.sqrt(
        ((a.lap - b.lap) / 12) ** 2 + ((a.grad - b.grad) / 12) ** 2 +
        ((a.topDiff - b.topDiff) / 60) ** 2 + ((a.leftDiff - b.leftDiff) / 60) ** 2)
      check(`${theme} ${TARGET[i]} 与 ${TARGET[j]} 的纹理指纹不同`, dist > 0.05, `dist=${dist.toFixed(3)}`)
    }
  }
  if (theme === 'dark') {
    const topOthers = Math.max(...SKINS.filter((s) => s !== 'safety').map((s) => at(theme, s).topDiff))
    check(`dark safety：顶部警示带是全场最强（>${Math.round(topOthers * 2)}）`,
      at(theme, 'safety').topDiff > topOthers * 2, `top=${at(theme, 'safety').topDiff} vs ${topOthers}`)
    const leftOthers = Math.max(...SKINS.filter((s) => s !== 'patina').map((s) => at(theme, s).leftDiff))
    // R276：单跑 patina left=47.4、次强 14；全量并发下 1px 铜线的截图采样会抖到 20 vs 14。
    // 单跑复核把倍数门槛从 1.25 收紧回 1.35（仍须是全场最强），绝对下限 ≥15 不变。
    const leftPatina = at(theme, 'patina').leftDiff
    check(`dark patina：左缘铜线是全场最强且明显（>${Math.round(leftOthers * 1.35)} 且 ≥15）`,
      leftPatina > leftOthers * 1.35 && leftPatina >= 15, `left=${leftPatina} vs ${leftOthers}`)
  } else {
    // 浅色 cyber 的 1px 扫描线本身就会把 topDiff/leftDiff 拉高，不能要求
    // safety/patina 比它“全场最强”；改为守住各自的绝对可见门槛。
    check('light safety：顶部警示带可见（topDiff ≥ 15）', at('light', 'safety').topDiff >= 15,
      `top=${at('light', 'safety').topDiff}`)
    check('light patina：左缘铜线可见（leftDiff ≥ 50）', at('light', 'patina').leftDiff >= 50,
      `left=${at('light', 'patina').leftDiff}`)
  }
  check(`${theme} night：底部冷光地平线（蓝-红 > 12）`,
    at(theme, 'night').bottomBR > 12, `bottomBR=${at(theme, 'night').bottomBR}`)
}

console.log('')
console.log(failed === 0 ? '第189轮四套皮肤纹理：看得见、互不同 ✅' : `有 ${failed} 项失败 ❌`)
process.exit(failed === 0 ? 0 : 1)
