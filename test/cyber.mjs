// 赛博皮肤「真的生效了吗」——把两套皮肤的 computed style 逐项对比。
// 这一类 bug（规则被基础选择器压住、看起来写了其实没生效）肉眼极难发现，
// 只有读计算值才靠得住。跑法：node test/cyber.mjs
//
// 依赖：playwright-core + 本机 chromium（路径可改）。没有 playwright 时自动跳过（exit 0）。
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const CLIENT = path.join(ROOT, 'client.js')
// R255：优先吃环境变量（与 test/harness.mjs 一致），旧机器没有这两个变量时退回原硬编码路径。
const PW_PATH = process.env.PITWALL_PLAYWRIGHT ||
  'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/playwright-core/index.js'
const EXE = process.env.PITWALL_CHROME ||
  'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe'

let PW
try {
  PW = await import(PW_PATH)
} catch (_) {
  console.log('跳过：没有 playwright-core（这台机器上没装就不验）')
  process.exit(1)
}

const chromium = (PW.default || PW).chromium
const HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#151517}#overlay{position:fixed;inset:0;pointer-events:none}</style>
</head><body><div id="overlay"></div></body></html>`

const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith('/plugin/')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ sessions: { s1: { total: 328e6 }, s3: { total: 1e6, failed: true } } }))
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(HTML)
})
await new Promise((r) => server.listen(8911, '127.0.0.1', r))

const BOOT = `
window.__errs = []
var st = { sessions: { ids: [], byId: {} }, status: new Map() }
var subs = new Set()
function subscribe(fn) { subs.add(fn); return function () { subs.delete(fn) } }
function emit() { Array.from(subs).forEach(function (f) { try { f() } catch (e) { window.__errs.push(String(e)) } }) }
window.__useSessions = function (sel) { return React.useSyncExternalStore(subscribe, function () { return sel(st.sessions) }) }
window.__useSessionStatus = function (sel) { return React.useSyncExternalStore(subscribe, function () { return sel(st.status) }) }
window.__usePanelInfo = function () { return { activePanel: 's1' } }
window.__set = function (ids, byId, status) { st.sessions = { ids: ids, byId: byId }; st.status = status; emit() }
window.__mount = function () {
  var mod = window.__spec.factory(function (id) { if (id === 'react') return React; throw new Error('req:' + id) })
  var Comp = null
  mod.apply({
    locale: { register: function () {} },
    effect: function (fn) { try { var d = fn(); return typeof d === 'function' ? d : function () {} } catch (e) { return function () {} } },
    slots: { inject: function (_n, cb) { cb() }, register: function (_o, c) { Comp = c; return function () {} } },
    get: function () { return undefined }, on: function () { return function () {} },
  })
  if (!Comp) return false
  ReactDOM.createRoot(document.getElementById('overlay')).render(React.createElement(Comp, {
    useSessions: window.__useSessions, useSessionStatus: window.__useSessionStatus, usePanelInfo: window.__usePanelInfo,
  }))
  return true
}
window.__seed = function () {
  var now = Date.now()
  var ids = ['s1', 's2', 's3']; var byId = {}
  ;[['s1', '优化模型列表并修复 Qoder'], ['s2', '整理 ETC 发票台账'], ['s3', '统计车辆公里数']].forEach(function (r) {
    byId[r[0]] = { id: r[0], title: r[1], cwd: 'Documents/车辆管理工作', updatedAt: now, blank: false, origin: 'user' }
  })
  var status = new Map()
  status.set('s1', { running: true })
  status.set('s2', { pendingInteraction: { kind: 'approval' } })
  status.set('s3', { error: 'boom' })
  window.__set(ids, byId, status)
}
`

const REACT = 'C:/Users/Administrator/.dsh/profiles/desktop/node_modules/react/umd/react.development.js'
const REACT_DOM = 'C:/Users/Administrator/.dsh/profiles/desktop/node_modules/react-dom/umd/react-dom.development.js'
const hasReact = fs.existsSync(REACT) && fs.existsSync(REACT_DOM)

const browser = await chromium.launch({ executablePath: EXE, headless: true })
const snap = {}

for (const skin of ['biotech', 'cyber']) {
  const page = await browser.newPage({ viewport: { width: 900, height: 760 }, deviceScaleFactor: 1 })
  await page.goto('http://127.0.0.1:8911/')
  if (hasReact) {
    await page.addScriptTag({ path: REACT })
    await page.addScriptTag({ path: REACT_DOM })
  } else {
    await page.addScriptTag({ url: 'https://unpkg.com/react@18/umd/react.development.js' })
    await page.addScriptTag({ url: 'https://unpkg.com/react-dom@18/umd/react-dom.development.js' })
  }
  await page.addScriptTag({ content: `window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }` })
  await page.addScriptTag({ content: BOOT })
  await page.evaluate((skin) => {
    localStorage.setItem('dsh-pitwall:expanded', '1')
    localStorage.setItem('dsh-pitwall:skin', skin)
    localStorage.setItem('dsh-pitwall:demo', 'off')
    localStorage.setItem('dsh-pitwall:fx', 'full')
    localStorage.setItem('dsh-pitwall:fx-manual', '1')
    localStorage.removeItem('dsh-pitwall:state')
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: true, top: 0 }))
  }, skin)
  await page.addScriptTag({ path: CLIENT })
  await page.evaluate(() => { window.__seed(); window.__mount() })
  await page.waitForSelector('.dsh-pitwall-row[data-phase="run"]', { timeout: 8000 })
  // 并发跑时机器会慢，固定等 700ms 会读到「皮肤样式还没注入」的中间态，
  // 于是偶发误报「某一项没生效」。改成轮询到皮肤特征真的出现再取样。
  await page.waitForFunction(
    () => {
      // R274：状态图标统一是内联 SVG —— 在跑主环 = .dsh-pitwall-sico-run-spin
      const spin = document.querySelector('.dsh-pitwall-row[data-phase="run"] .dsh-pitwall-sico-run-spin')
      if (!spin) return false
      const cs = getComputedStyle(spin)
      const n = cs.animationName || ''
      return n !== '' && n !== 'none'
    },
    null,
    { timeout: 10000 },
  ).catch(() => {})
  // 赛博走光是无限脉冲动画，固定 120ms 可能恰好落在亮度峰值 1。
  // 等它进入低亮半周期再读，避免并发下随机误报「cyber 不是脉冲」。
  if (skin === 'cyber') {
    await page.waitForFunction(
      () => {
        const beam = document.querySelector('.bio-rowbeam')
        return beam !== null && parseFloat(getComputedStyle(beam).opacity) < 0.99
      },
      null,
      { timeout: 4000 },
    ).catch(() => {})
  }
  await page.waitForTimeout(120)
  snap[skin] = await page.evaluate(() => {
    const node = document.querySelector('.dsh-pitwall-node')
    const card = document.querySelector('.dsh-pitwall-card')
    const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
    const dot = row ? row.querySelector('.dsh-pitwall-dot') : null
    const beam = row ? row.querySelector('.bio-rowbeam') : null
    const cs = (el, pseudo) => (el ? getComputedStyle(el, pseudo || null) : null)
    return {
      celebrate: node ? getComputedStyle(node).getPropertyValue('--bio-celebrate').trim() : '',
      cardRadius: card ? cs(card).borderRadius : '',
      rowRadius: row ? cs(row).borderRadius : '',
      dotRadius: dot ? cs(dot).borderRadius : '',
      dotRingAnim: dot && dot.querySelector('.dsh-pitwall-sico-run-spin') ? cs(dot.querySelector('.dsh-pitwall-sico-run-spin')).animationName : '',
      sico: dot && dot.querySelector('.dsh-pitwall-sico') !== null ? 'svg' : '',
      beamOpacity: beam ? cs(beam).opacity : '',
      beamInnerDisplay: beam && beam.querySelector('i') ? cs(beam.querySelector('i')).display : '',
      failDotRadius: (() => {
        const fr = document.querySelector('.dsh-pitwall-row[data-phase="fail"]')
        const fd = fr ? fr.querySelector('.dsh-pitwall-dot') : null
        return fd ? cs(fd).borderRadius : ''
      })(),
      failDotClip: (() => {
        const fr = document.querySelector('.dsh-pitwall-row[data-phase="fail"]')
        const fd = fr ? fr.querySelector('.dsh-pitwall-dot') : null
        return fd ? String(cs(fd).clipPath).slice(0, 30) : ''
      })(),
      failDotAnim: (() => {
        const fr = document.querySelector('.dsh-pitwall-row[data-phase="fail"]')
        const fd = fr ? fr.querySelector('.dsh-pitwall-dot') : null
        return fd ? cs(fd).animationName : ''
      })(),
      skin: node ? node.getAttribute('data-skin') : null,
    }
  })
  await page.close()
}

await browser.close()
server.close()

const bio = snap.biotech
const cy = snap.cyber
const UNIFIED = new Set(['状态图标', '状态图标动画'])
const rows = [
  ['data-skin', bio.skin, cy.skin, 'biotech≠cyber'],
  ['--bio-celebrate', bio.celebrate, cy.celebrate, '金 vs 电蓝'],
  ['卡片圆角', bio.cardRadius, cy.cardRadius, '必不同'],
  ['行圆角', bio.rowRadius, cy.rowRadius, '必不同'],
  ['走光 opacity', bio.beamOpacity, cy.beamOpacity, 'cyber 是脉冲（<1）'],
  ['走光内层 display', bio.beamInnerDisplay, cy.beamInnerDisplay, 'cyber=none'],
  // R274：状态图标是同一套内联 SVG（鎏金珐琅 ENAMEL），两皮肤的图标本身不再各画各的；仍保留形状与状态色，
  // 皮肤差异由卡片/行圆角、走光与 --bio-* token 承担。这两行断言「同族 SVG + 同一个 spin 动画名」。
  ['状态图标', bio.sico, cy.sico, '两皮肤都是同族 SVG'],
  ['状态图标动画', bio.dotRingAnim, cy.dotRingAnim, '同为 dsh-pitwall-spin'],
]
let bad = 0
console.log('项'.padEnd(18), '生物仪表'.padEnd(16), '赛博仪表'.padEnd(16), '结果')
for (const [k, a, b, note] of rows) {
  const differed = String(a) !== String(b)
  const ok = k === 'data-skin' ? a === 'biotech' && b === 'cyber'
    : UNIFIED.has(k) ? (String(a) !== '' && String(a) === String(b) && String(a) !== 'none')
      : differed
  if (!ok) bad += 1
  console.log(String(k).padEnd(18), String(a || '-').padEnd(16), String(b || '-').padEnd(16), (ok ? '✓ ' : '✗ ') + note)
}

if (bad > 0) {
  console.log(`\n赛博皮肤有 ${bad} 项没真正生效——多半又是基础选择器把覆盖压住了（基础规则带 :not()，皮肤规则得配对加）。`)
  process.exit(1)
}
console.log('\n赛博皮肤逐项生效 ✅')
