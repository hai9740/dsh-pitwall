// 性能基线：采样 rAF 帧间隔（3 秒），对比「安静态」与「12 会话 + 3 在跑」两种负载
import fs from 'node:fs'
import http from 'node:http'
import PW from 'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js'
const pw = PW.default || PW
const chromium = pw.chromium || pw.chromium
const DIR = 'E:/工作DSH/_scratch/pitwall-jitter-20261120'
const CLIENT = 'D:/Documents/deepseek-harness/default-workspace/dsh-pitwall-src/client.js'
const PORT = 8976
const HTML = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#0b0f0d;overflow:hidden}#overlay{position:fixed;inset:0}</style></head><body><div id="overlay"></div></body></html>'
const server = http.createServer((req, res) => {
  if (req.url && req.url.indexOf('plugin') >= 0) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ at: Date.now(), source: 'seed', totals: {}, sessions: {} }))
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(HTML)
})
await new Promise((r) => server.listen(PORT, '127.0.0.1', r))
const browser = await chromium.launch({ executablePath: 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe', headless: true })

async function measure(runCount, waitCount, label) {
  const page = await browser.newPage({ viewport: { width: 760, height: 700 } })
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.addScriptTag({ path: DIR + '/react.development.js' })
  await page.addScriptTag({ path: DIR + '/react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: DIR + '/boot-flip.js' })
  await page.evaluate((cfg) => {
    localStorage.clear()
    localStorage.setItem('dsh-pitwall:expanded', '1')
    localStorage.setItem('dsh-pitwall:skin', 'biotech')
    localStorage.setItem('dsh-pitwall:demo', 'off')
    localStorage.setItem('dsh-pitwall:fx', 'full')
    localStorage.setItem('dsh-pitwall:fx-manual', '1')
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 0 }))
    const now = Date.now()
    const ids = []
    const byId = {}
    const status = new Map()
    let n = 0
    for (let i = 0; i < cfg.run; i += 1) {
      const id = 'r' + i
      ids.push(id)
      byId[id] = { id, title: '在跑 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - 2000, blank: false, origin: 'user' }
      status.set(id, { running: true })
      n += 1
    }
    for (let i = 0; i < cfg.wait; i += 1) {
      const id = 'w' + i
      ids.push(id)
      byId[id] = { id, title: '等批 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - (i + 1) * 60000, blank: false, origin: 'user' }
      status.set(id, { pendingInteraction: { kind: 'approval' } })
      n += 1
    }
    for (let i = n; i < cfg.total; i += 1) {
      const id = 'i' + i
      ids.push(id)
      byId[id] = { id, title: '空闲 ' + (i + 1), cwd: 'Documents/车辆管理工作', updatedAt: now - i * 30000, blank: false, origin: 'user' }
    }
    window.__set(ids, byId, status)
  }, { run: runCount, wait: waitCount, total: 12 })
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => window.__mount())
  await page.waitForTimeout(1500)
  const sample = await page.evaluate(() => new Promise((resolve) => {
    const gaps = []
    let last = performance.now()
    let frames = 0
    function tick(t) {
      gaps.push(t - last)
      last = t
      frames += 1
      if (frames < 180) requestAnimationFrame(tick)
      else {
        const sorted = gaps.slice(1).sort((a, b) => a - b)
        const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length
        const p95 = sorted[Math.floor(sorted.length * 0.95)]
        resolve({
          frames: sorted.length,
          avgMs: Math.round(avg * 100) / 100,
          p95Ms: Math.round(p95 * 100) / 100,
          fps: Math.round(1000 / avg),
          heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
        })
      }
    }
    requestAnimationFrame(tick)
  }))
  const rows = await page.evaluate(() => document.querySelectorAll('.dsh-pitwall-row').length)
  await page.close()
  console.log(label.padEnd(22), JSON.stringify({ ...sample, rows }))
  return { ...sample, rows }
}

const quiet = await measure(0, 1, '安静（1 待批 / 12 行）')
const busy = await measure(3, 2, '在跑（3 在跑 + 2 待批）')
console.log('')
console.log('帧耗时：安静 ' + quiet.avgMs + 'ms / 在跑 ' + busy.avgMs + 'ms（差 ' + Math.round((busy.avgMs - quiet.avgMs) * 100) / 100 + 'ms）')
await browser.close(); server.close()
