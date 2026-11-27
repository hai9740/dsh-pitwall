// 完成动画逐帧取证：无头 Chromium 打开样张 → 清掉演示定时器 → 重新注入那一行
// → 用负 animation-delay 把动画冻在指定时刻 → 元素截图（含伪元素：靠注入 style 冻）。
//
//   node tools/shoot-done.mjs
//
// 覆盖三版：A 像素结晶 / B 过关金条 / C 叠加
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const P = path.join(here, '..')
const PAGE = process.env.SKIN_PAGE || path.join(P, '..', '_shots', 'skin-biotech.html')
const OUT = process.env.SHOOT_OUT || path.join(P, '..', '_shots')
const PW = process.env.PW_PATH || 'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js'
const EXE = process.env.CHROME_EXE || 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'

const pw = await import(PW)
const chromium = pw.chromium || (pw.default && pw.default.chromium)

const SHOTS = [
  { box: 'clearReplay', key: 'clear', t: 0.10, name: 'clear-1', note: '金条从左沿进来' },
  { box: 'clearReplay', key: 'clear', t: 0.26, name: 'clear-2', note: '扫到行中 · 前端白光' },
  { box: 'clearReplay', key: 'clear', t: 0.44, name: 'clear-3', note: '扫到右半 · 暖金余晖' },
  { box: 'clearReplay', key: 'clear', t: 0.60, name: 'clear-4', note: '扫出右沿 · 收口' },
  { box: 'bothReplay', key: 'both', t: 0.30, name: 'both-1', note: '金条已扫 + 结晶 0.16s 跟上' },
  { box: 'bothReplay', key: 'both', t: 0.55, name: 'both-2', note: '金条退场 · 结晶与星章在位' },
  { box: 'doneReplay', key: 'burst', t: 0.20, name: 'done-1', note: '方块网擦亮 + 结晶长出' },
  { box: 'doneReplay', key: 'burst', t: 0.42, name: 'done-2', note: '像素屑炸开 + 描边亮起' },
  { box: 'doneReplay', key: 'burst', t: 0.62, name: 'done-3', note: '像素星章浮起' },
]

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
await page.goto('file:///' + PAGE.replace(/\\/g, '/'))
await page.waitForSelector('#doneReplay .dsh-pitwall-row', { timeout: 8000 })
await page.evaluate(() => { for (let i = 1; i < 20000; i += 1) clearInterval(i) })

// 伪元素不能写内联，用注入的 style 冻它：每个抓拍时刻重写一次
async function freezePseudo(box, t) {
  await page.evaluate(({ box, t }) => {
    const el = document.getElementById(box)
    const scope = '#' + box
    let tag = document.getElementById('freeze-pseudo')
    if (!tag) {
      tag = document.createElement('style')
      tag.id = 'freeze-pseudo'
      document.head.appendChild(tag)
    }
    tag.textContent = [
      scope + ' .bio-clear::after{animation-delay:' + (-t) + 's !important;animation-play-state:paused !important;animation-fill-mode:both !important}',
      scope + ' .bio-clear i::after{animation-delay:' + (-t) + 's !important;animation-play-state:paused !important;animation-fill-mode:both !important}',
    ].join('\n')
    return !!el
  }, { box, t })
}

for (const s of SHOTS) {
  // 1) 重新注入那一行，拿到干净的动画起点
  await page.evaluate(({ box, key }) => {
    const host = document.getElementById(box)
    host.innerHTML = window.__CLEAR_ROWS[key]
    host.querySelectorAll('*').forEach((el) => {
      const base = parseFloat(getComputedStyle(el).animationDelay) || 0
      el.dataset.baseDelay = String(base)
    })
  }, { box: s.box, key: s.key })

  // 2) 冻住所有元素上的动画
  await page.evaluate(({ box, t }) => {
    const host = document.getElementById(box)
    host.querySelectorAll('*').forEach((el) => {
      if (!el.dataset.baseDelay) return
      const base = parseFloat(el.dataset.baseDelay) || 0
      const local = t - base
      if (local < 0) { el.style.animationDelay = '0s'; return }
      el.style.animationPlayState = 'paused'
      el.style.animationFillMode = 'both'
      el.style.animationDelay = (-local) + 's'
    })
  }, { box: s.box, t: s.t })

  // 3) 冻住伪元素
  await freezePseudo(s.box, s.t)

  await page.waitForTimeout(70)
  const row = page.locator('#' + s.box + ' .dsh-pitwall-row').first()
  const file = path.join(OUT, s.name + '.png')
  await row.screenshot({ path: file })
  console.log('shot', s.name, s.t + 's', s.note)
}

await browser.close()
