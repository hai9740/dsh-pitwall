// 样张整页截图（无头 Chromium，2x DPR）。用途：交付时附一张可直接转发的长图。
//   node tools/shoot-page.mjs
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const P = path.join(here, '..')
const PAGE = process.env.SKIN_PAGE || path.join(P, '..', '_shots', 'skin-biotech.html')
const OUT = process.env.SHOOT_OUT || path.join(P, '..', '_shots', 'skin-biotech-full.png')
const PW = process.env.PW_PATH || 'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js'
const EXE = process.env.CHROME_EXE || 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'

const pw = await import(PW)
const chromium = pw.chromium || (pw.default && pw.default.chromium)
const browser = await chromium.launch({ executablePath: EXE, headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: Number(process.env.SHOOT_DPR || 1) })
await page.goto('file:///' + PAGE.replace(/\\/g, '/'))
await page.waitForTimeout(1200)
// 冻结演示定时器，避免长图里出现半截数字
await page.evaluate(() => { for (let i = 1; i < 20000; i += 1) clearInterval(i) })
await page.screenshot({ path: OUT, fullPage: true })
console.log('written:', OUT)
await browser.close()
