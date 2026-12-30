// R252 / R280 — 窄版每个工作区按 16 主色高区分色板着色（独占端口 9457，R252_PORT 可覆盖）
// R280 v2：16 主色槽（色相两两圆周间距 ≥22°、CIEDE2000 调色）+ workspaceId 哈希起点偏好 + 冲突最远点避让 + >16 扩展候选池；
// 暗色标题用色板专属 hsl(h ts% tl%)，亮色标题用 hsl(h ls% ll%)（对比度均≥4.5），不再写死 70% 80% / 70% 21%；
// A 层保留工作区微标，B 层无标签；不染行背景/左边框；无工作区行保持原样。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, FIXTURES } from './harness.mjs'

const PORT = Number(process.env.R252_PORT || 9457)
const SHOT_DIR = process.env.R252_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r252-shots')
const HERE = path.dirname(fileURLToPath(import.meta.url))
const CLIENT_PATH = process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))
const SRC = fs.readFileSync(CLIENT_PATH, 'utf8')
const NOW = Date.now()
const M = 60000
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

// ── CIE sRGB → Lab → CIEDE2000 与 WCAG 对比度（与 client.js / 调色脚本同公式，用于独立断言）──
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360; s = s / 100; l = l / 100
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0, g = 0, b = 0
  if (h < 60) { r = c; g = x } else if (h < 120) { r = x; g = c } else if (h < 180) { g = c; b = x }
  else if (h < 240) { g = x; b = c } else if (h < 300) { r = x; b = c } else { r = c; b = x }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}
const srgbLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
function hslToLab(h, s, l) {
  const rgb = hslToRgb(h, s, l)
  const r = srgbLin(rgb[0]), g = srgbLin(rgb[1]), b = srgbLin(rgb[2])
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
  const y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b
  const z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883
  const ff = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((1 / 3) * Math.pow(29 / 6, 2) * t + 4 / 29))
  const fx = ff(x), fy = ff(y), fz = ff(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}
function ciede2000(lab1, lab2) {
  const rad = Math.PI / 180
  const L1 = lab1[0], a1 = lab1[1], b1 = lab1[2]
  const L2 = lab2[0], a2 = lab2[1], b2 = lab2[2]
  const C1 = Math.sqrt(a1 * a1 + b1 * b1), C2 = Math.sqrt(a2 * a2 + b2 * b2)
  const Cbar = (C1 + C2) / 2, Cbar7 = Math.pow(Cbar, 7)
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))))
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2
  const C1p = Math.sqrt(a1p * a1p + b1 * b1), C2p = Math.sqrt(a2p * a2p + b2 * b2)
  const h1p = C1p === 0 ? 0 : (Math.atan2(b1, a1p) / rad + 360) % 360
  const h2p = C2p === 0 ? 0 : (Math.atan2(b2, a2p) / rad + 360) % 360
  const dLp = L2 - L1, dCp = C2p - C1p
  let dhp = 0
  if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360 }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad)
  const Lbarp = (L1 + L2) / 2, Cbarp = (C1p + C2p) / 2
  let hbarp = h1p + h2p
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2
    else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2
    else hbarp = (h1p + h2p - 360) / 2
  }
  const T = 1 - 0.17 * Math.cos((hbarp - 30) * rad) + 0.24 * Math.cos(2 * hbarp * rad)
    + 0.32 * Math.cos((3 * hbarp + 6) * rad) - 0.2 * Math.cos((4 * hbarp - 63) * rad)
  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2))
  const Cbarp7 = Math.pow(Cbarp, 7)
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)))
  const Lbarp50 = Math.pow(Lbarp - 50, 2)
  const SL = 1 + (0.015 * Lbarp50) / Math.sqrt(20 + Lbarp50)
  const SC = 1 + 0.045 * Cbarp, SH = 1 + 0.015 * Cbarp * T
  const RT = -Math.sin(2 * dTheta * rad) * RC
  const t1 = dLp / SL, t2 = dCp / SC, t3 = dHp / SH
  return Math.sqrt(t1 * t1 + t2 * t2 + t3 * t3 + RT * t2 * t3)
}
const relLum = (rgb) => 0.2126 * srgbLin(rgb[0]) + 0.7152 * srgbLin(rgb[1]) + 0.0722 * srgbLin(rgb[2])
function contrastHsl(h, s, l, bgRgb) {
  const l1 = relLum(hslToRgb(h, s, l)), l2 = relLum(bgRgb)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) }
const parseHsl = (str) => { const m = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/.exec(String(str || '')); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null }
const f2 = (x) => (Number.isFinite(x) ? +x.toFixed(3) : x)
function minPairDE(cols, field) {
  if (!Array.isArray(cols) || cols.length < 2 || cols.some((c) => !parseHsl(c && c[field]))) return { min: -1, pair: [-1, -1] }
  const labs = cols.map((c) => { const p = parseHsl(c[field]); return hslToLab(p[0], p[1], p[2]) })
  let m = Infinity, pair = null
  for (let i = 0; i < labs.length; i += 1) for (let j = i + 1; j < labs.length; j += 1) { const d = ciede2000(labs[i], labs[j]); if (d < m) { m = d; pair = [i, j] } }
  return { min: m, pair }
}
function minHueGapCols(cols) {
  if (!Array.isArray(cols) || cols.length < 2 || cols.some((c) => typeof c.hue !== 'number')) return -1
  let m = 360
  for (let i = 0; i < cols.length; i += 1) for (let j = i + 1; j < cols.length; j += 1) m = Math.min(m, hueGap(cols[i].hue, cols[j].hue))
  return m
}
function minContrastField(cols, field, bgRgb) {
  if (!Array.isArray(cols) || cols.length === 0 || cols.some((c) => !parseHsl(c && c[field]))) return -1
  let m = Infinity
  for (const c of cols) { const p = parseHsl(c[field]); m = Math.min(m, contrastHsl(p[0], p[1], p[2], bgRgb)) }
  return m
}
const uniqField = (cols, field) => (Array.isArray(cols) ? new Set(cols.map((c) => c && c[field])).size : -1)
// 有限合法范围：hue 0..360、ts/tl/ls/ll 0..100；标签色/暗标题/亮标题/亮标题三个 HSL 字符串非空且为合法 hsl(h s% l%)，解析值须与数值字段一致。
const validColorFields = (cols) => Array.isArray(cols) && cols.length > 0 && cols.every((c) => c
  && [c.hue, c.ts, c.tl, c.ls, c.ll].every((x) => typeof x === 'number' && Number.isFinite(x))
  && c.hue >= 0 && c.hue <= 360 && c.ts >= 0 && c.ts <= 100 && c.tl >= 0 && c.tl <= 100 && c.ls >= 0 && c.ls <= 100 && c.ll >= 0 && c.ll <= 100
  && ['color', 'title', 'titleLight'].every((f) => { const p = parseHsl(c[f]); return p !== null && p.every(Number.isFinite) }))
const BG_DARK = [0x1b, 0x1d, 0x21], BG_DARK_CUR = [0x2f, 0x36, 0x43], BG_WHITE = [0xff, 0xff, 0xff], BG_LROW = [0xe5, 0xea, 0xf7]
// 四底色最小对比度：暗标题对 #1b1d21、#2f3643；亮标题对 #fff、#E5EAF7。
const allContrasts = (cols) => [minContrastField(cols, 'title', BG_DARK), minContrastField(cols, 'title', BG_DARK_CUR), minContrastField(cols, 'titleLight', BG_WHITE), minContrastField(cols, 'titleLight', BG_LROW)]
const allContrastsOk = (cols, floor = 4.5) => allContrasts(cols).every((c) => c >= floor)
// 多个尺寸（15/16/24/32/48/64）多组 key：纯函数在页面内跑，返回四类色差/对比度/互异数汇总（离线实测阈值依据见 #20）。
const MATRIX_SIZES = [15, 16, 17, 24, 32, 48, 64]

// 先生机器真实 15 个工作区 workspaceId（只读自 workspace.json；顺序无关，映射内部按 key 排序）
const REAL15_IDS = [
  'a4de3d68-465f-470d-834d-2827f1085941', '0aba2e3c-b4c2-465d-8128-1ade3a0dd498', 'c42ddcd6-e0e9-417c-b241-8228566d04de',
  '984153aa-45cb-4867-85fd-084ed7e0fdee', '2f90ca1d-b04c-41d7-a385-b6ae548dac01', '93b09dd0-3006-4485-84d7-f1f819076960',
  '7488a3cc-07c0-4cee-85cd-284456ab7ac9', '68d88441-7be9-4441-8e70-f004b576d0b8', '616b33a8-6b02-404e-a4af-1d1548398153',
  '1aaeae9e-76e3-45f4-9748-d547926d0508', '83c20c00-29be-4be4-87ba-34913a15d11e', '8f03a7fb-f362-4f5c-8bd6-3dda5b2db69f',
  '4c44a537-45ce-4819-94a5-728ca3a27e9b', '9693a952-9666-45a7-8c07-11eae09ed36b', 'd2ff2908-6d93-4e1a-a6fc-ab84c1d9f3e2',
]

const ids = ['A1', 'A2', 'B1', 'B2', 'ORPHAN']
const byId = {
  A1: { id: 'A1', title: 'R252 在跑 A1', cwd: 'D:/r252/w1', updatedAt: NOW - 2 * M, blank: false, origin: 'user' },
  A2: { id: 'A2', title: 'R252 等我 A2', cwd: 'D:/r252/w2', updatedAt: NOW - 5 * M, blank: false, origin: 'user' },
  B1: { id: 'B1', title: 'R252 动态 B1', cwd: 'D:/r252/w1', updatedAt: NOW - 12 * M, blank: false, origin: 'user' },
  B2: { id: 'B2', title: 'R252 动态 B2', cwd: 'D:/r252/w2', updatedAt: NOW - 30 * M, blank: false, origin: 'user' },
  ORPHAN: { id: 'ORPHAN', title: 'R252 无工作区', cwd: 'D:/r252/orphan', updatedAt: NOW - 3 * M, blank: false, origin: 'user' },
}
const statusSeed = [
  ['A1', { running: true }],
  ['A2', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r252-approval', displayReason: { zh: '允许读取测试目录' } } }],
  ['ORPHAN', { running: true }],
]
const stateSessions = {
  A1: { total: 12345, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A1.cwd, title: byId.A1.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: { current: '整理测试清单', done: 1, total: 4 }, events: null, verify: null },
  A2: { total: 23456, failed: 0, phase: 'wait', waitMs: 2 * 3600000, cwd: byId.A2.cwd, title: byId.A2.title, model: { provider: 'openai', model: 'gpt' }, ctx: null, todos: null, events: null, verify: null },
  B1: { total: 800, failed: 0, phase: 'idle', waitMs: 12 * M, cwd: byId.B1.cwd, title: byId.B1.title, model: null, ctx: null, todos: null, events: null, verify: null },
  B2: { total: 900, failed: 0, phase: 'idle', waitMs: 30 * M, cwd: byId.B2.cwd, title: byId.B2.title, model: null, ctx: null, todos: null, events: null, verify: null },
  ORPHAN: { total: 3000, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.ORPHAN.cwd, title: byId.ORPHAN.title, model: null, ctx: null, todos: null, events: null, verify: null },
}
const SNAP = {
  items: [
    { workspaceId: 'w1', defaultEnvironmentId: 'e1', path: 'D:/r252/w1', title: '者海', sessionIds: ['A1', 'B1'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
    { workspaceId: 'w2', defaultEnvironmentId: 'e2', path: 'D:/r252/w2', title: '虹桥', sessionIds: ['A2', 'B2'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
  ],
  archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
}
const LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

const server = await startServer(PORT, { sessions: stateSessions, totals: {}, archived: [] })
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, locale: 'zh-CN', deviceScaleFactor: 1 })
const page = await ctx.newPage()
const pageErrors = []
const hooksErrors = []
const workspaceRequests = []
page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
page.on('console', (msg) => { const txt = msg.text(); if (msg.type() === 'error' && /hooks|Rendered fewer|Rendered more/i.test(txt)) hooksErrors.push(txt) })
page.on('request', (req) => { if (/workspace/i.test(req.url())) workspaceRequests.push(req.url()) })

try {
  await page.addInitScript((h) => { window.__harnessHour = h; Date.prototype.getHours = function () { return h } }, 14)
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await page.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await page.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await page.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await page.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await page.evaluate((arg) => {
    localStorage.clear()
    for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
    window.__current = 'A1'
    const st = new Map()
    for (const [id, raw] of arg.status) st.set(id, Object.assign({}, raw))
    window.__set(arg.ids, arg.byId, st)
    let snap = arg.snap
    const subs = new Set()
    window.__setWorkspaces = (next) => { snap = next; Array.from(subs).forEach((f) => { try { f() } catch (e) {} }) }
    window.__useWorkspaces = function (sel, eq) {
      const cache = React.useRef(null)
      if (cache.current === null) cache.current = { has: false, input: undefined, out: undefined }
      const getSnapshot = () => {
        const c = cache.current
        if (c.has && c.input === snap) return c.out
        const next = sel(snap)
        if (c.has && typeof eq === 'function' && eq(c.out, next)) { c.input = snap; return c.out }
        c.has = true; c.input = snap; c.out = next
        return next
      }
      return React.useSyncExternalStore((fn) => { subs.add(fn); return () => subs.delete(fn) }, getSnapshot)
    }
    const origCreateRoot = ReactDOM.createRoot
    ReactDOM.createRoot = function (el) {
      const root = origCreateRoot(el)
      const origRender = root.render.bind(root)
      root.render = function (element) {
        if (element && element.props && typeof element.props.useSessions === 'function') {
          element = Object.assign({}, element, { props: Object.assign({}, element.props, { useWorkspaces: window.__useWorkspaces }) })
        }
        return origRender(element)
      }
      return root
    }
  }, { ids, byId, status: statusSeed, snap: SNAP, ls: LS })
  await page.addScriptTag({ path: CLIENT_PATH })
  await page.evaluate(() => window.__mount())
  await page.waitForTimeout(700)
  // R272b：等 /state 与 A1 的副行内容真正渲染出来再量——主目录热停启/并发时 700ms 可能不够，
  // 没到齐时 A1 少一条副行，行高 44 会掉到约 31，被误判成布局被工作区色破坏。
  await page.waitForFunction(() => {
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="A1"]')
    const sub = row ? row.querySelector('.dsh-pitwall-sub') : null
    return sub !== null && sub.textContent.includes('整理测试清单')
  }, null, { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(300)

  const snap = () => page.evaluate(() => {
    const card = document.querySelector('.dsh-pitwall-card')
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const probe = document.createElement('span')
    probe.style.color = 'var(--dsw-alias-label-secondary,#8a8f98)'
    document.body.appendChild(probe)
    const secondaryRgb = getComputedStyle(probe).color
    probe.remove()
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const probeRgb = (hslStr) => { if (!hslStr) return null; const p = document.createElement('span'); p.style.color = hslStr; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c }
    const rowOf = (el) => {
      const cs = getComputedStyle(el)
      const ws = el.querySelector('.dsh-pitwall-wslabel')
      const wcs = ws ? getComputedStyle(ws) : null
      const ttl = el.querySelector('.dsh-pitwall-ttl')
      const tcs = ttl ? getComputedStyle(ttl) : null
      const wt = el.style.getPropertyValue('--ws-title').trim()
      const wtl = el.style.getPropertyValue('--ws-title-light').trim()
      return {
        id: el.getAttribute('data-rowid'), phase: el.getAttribute('data-phase'), compact: el.getAttribute('data-compact'),
        h: el.offsetHeight,
        wsColor: el.style.getPropertyValue('--ws-color').trim(),
        wsTitle: wt,
        wsTitleLight: wtl,
        titleAsDarkRgb: probeRgb(wt),
        titleAsLightRgb: probeRgb(wtl),
        titleColor: tcs ? tcs.color : null,
        borderLeftWidth: cs.borderLeftWidth, borderLeftColor: cs.borderLeftColor, paddingLeft: cs.paddingLeft,
        bg: cs.backgroundColor,
        ws: ws ? { text: ws.textContent, title: ws.getAttribute('title'), color: wcs.color, background: wcs.backgroundColor, width: +ws.getBoundingClientRect().width.toFixed(1) } : null,
      }
    }
    return { mode: card ? card.getAttribute('data-mode') : null, rows: rows.map(rowOf), rules, secondaryRgb }
  })
  const s = await snap()
  const byRow = Object.fromEntries(s.rows.map((r) => [r.id, r]))
  const a1 = byRow.A1
  const a2 = byRow.A2
  const b1 = byRow.B1
  const b2 = byRow.B2
  const orphan = byRow.ORPHAN

  // #1 的运行时部分：真调 __test 导出的 wsColorCiede2000，用 Sharma/Wu/Dalal 2005 标准样本对验证公式实现（不再靠源码里是否有 'CIEDE2000' 注释字样）。
  const ciedeRuntime = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const fn = T.wsColorCiede2000
    const pairs = [
      { a: [50, 2.6772, -79.7751], b: [50, 0, -82.7485], expect: 2.0425 },
      { a: [50, 3.1571, -77.2803], b: [50, 0, -82.7485], expect: 2.8615 },
      { a: [50, 2.8361, -74.02], b: [50, 0, -82.7485], expect: 3.4412 },
      { a: [60.2574, -34.0099, 36.2677], b: [60.4626, -34.1751, 39.4387], expect: 1.2644 },
      { a: [22.7233, 20.0904, -46.694], b: [23.0331, 14.973, -42.5619], expect: 2.0373 },
    ]
    const got = typeof fn === 'function' ? pairs.map((q) => ({ got: fn(q.a, q.b), expect: q.expect, sym: fn(q.b, q.a) === fn(q.a, q.b) || Math.abs(fn(q.b, q.a) - fn(q.a, q.b)) < 1e-9 })) : []
    const zero = typeof fn === 'function' ? fn([50, 2.5, 0], [50, 2.5, 0]) : null
    const run = typeof fn === 'function' && pairs.every((q) => { const r = fn(q.a, q.b); return Number.isFinite(r) && Math.abs(r - q.expect) <= 0.001 })
    return { type: typeof fn, mapOf: typeof T.workspaceColorMapOf, of: typeof T.workspaceColorOf, got, zero, run }
  })
  check('1 源码结构 + 运行时：16 主色槽常量/扩展池/排序/导出 + __test.wsColorCiede2000 真调（Sharma 5 组标准样本对，容差 0.001）+ workspaceColorMapOf/Of 均为函数',
    SRC.includes('function workspaceColorOf(') && SRC.includes('function workspaceColorMapOf(')
      && SRC.includes('WS_COLOR_MAIN_SLOTS') && SRC.includes('WS_COLOR_MAIN_COUNT = 16')
      && SRC.includes('WS_COLOR_TIERS') && SRC.includes('wsColorCiede2000')
      && SRC.includes('keys.sort()')
      && !SRC.includes('WS_COLOR_BASE_SLOTS') && !SRC.includes('WS_COLOR_BASE_STEP') && !SRC.includes('WS_COLOR_MAX_LEVEL')
      && ciedeRuntime.type === 'function' && ciedeRuntime.mapOf === 'function' && ciedeRuntime.of === 'function'
      && ciedeRuntime.run === true && ciedeRuntime.zero === 0 && ciedeRuntime.got.every((g) => Math.abs(g.got - g.expect) <= 0.001 && g.sym),
    JSON.stringify(ciedeRuntime))
  check('2 夹具：compact 模式，A1/A2/ORPHAN 在 A 层、B1/B2 在 B 层',
    s.mode === 'compact' && a1 && a2 && b1 && b2 && orphan && b1.compact === '1' && b2.compact === '1' && a1.compact !== '1',
    JSON.stringify({ ids: s.rows.map((r) => r.id), compact: s.rows.map((r) => r.compact) }))
  check('3 不同工作区颜色不同：A1/A2 标签文字与底色都不同，且都不是旧淡灰文字',
    !!a1.ws && !!a2.ws && a1.ws.color !== a2.ws.color && a1.ws.background !== a2.ws.background
      && a1.ws.color !== s.secondaryRgb && a2.ws.color !== s.secondaryRgb,
    JSON.stringify({ a1: a1.ws, a2: a2.ws, secondary: s.secondaryRgb }))
  check('4 同一工作区 A/B 同色：A1 与 B1 的 --ws-color 相同、A2 与 B2 相同，且两工作区互不相同',
    a1.wsColor !== '' && a1.wsColor === b1.wsColor && a2.wsColor !== '' && a2.wsColor === b2.wsColor && a1.wsColor !== a2.wsColor,
    JSON.stringify({ A1: a1.wsColor, B1: b1.wsColor, A2: a2.wsColor, B2: b2.wsColor }))
  const transparentBorder = (c) => /rgba\(0, 0, 0, 0\)|transparent/.test(c)
  check('5 A/B 行标题都用工作区色：非当前行 1px 左边框透明（无工作区左条），当前行 A1 保留选中蓝边（V1a 不动它）+ 不改内边距；B 层无标签但同色标题、行高仍在 18–21px 且两行等高',
    a1.borderLeftWidth === '1px' && b1.borderLeftWidth === '1px' && a2.borderLeftWidth === '1px' && b2.borderLeftWidth === '1px'
      && transparentBorder(b1.borderLeftColor)
      && transparentBorder(a2.borderLeftColor) && transparentBorder(b2.borderLeftColor)
      && a1.borderLeftColor !== a1.wsColor && a1.borderLeftColor !== a2.wsColor
      && a1.paddingLeft === orphan.paddingLeft && b1.paddingLeft === orphan.paddingLeft
      && a1.wsTitle !== '' && a1.wsTitle === b1.wsTitle && a2.wsTitle === b2.wsTitle && a1.wsTitle !== a2.wsTitle
      && a1.wsTitle !== 'hsl(' + parseHsl(a1.wsColor)[0] + ' 70% 80%)' && a2.wsTitle !== 'hsl(' + parseHsl(a2.wsColor)[0] + ' 70% 80%)'
      && a1.titleColor === a1.titleAsDarkRgb && b1.titleColor === b1.titleAsDarkRgb
      && a1.titleColor === b1.titleColor && a2.titleColor === b2.titleColor && a1.titleColor !== a2.titleColor
      && b1.ws === null && b2.ws === null && b1.h >= 18 && b1.h <= 21 && Math.abs(b1.h - b2.h) <= 0.2,
    JSON.stringify({ A1: [a1.borderLeftWidth, a1.borderLeftColor, a1.paddingLeft, a1.wsTitle, a1.titleColor], B1: [b1.wsTitle, b1.titleColor, b1.h, b1.ws], B2: [b2.wsTitle, b2.titleColor, b2.h, b2.ws] }))
  check('6 行背景不再按工作区染色（B1/B2 背景相同 = 皮肤中性底）；A1/A2 行高仍在 40–46px 且两行等高、标签宽度 ≤84px（R282 英文放宽）',
    b1.bg === b2.bg && a1.h >= 40 && a1.h <= 46 && Math.abs(a1.h - a2.h) <= 0.2
      && a1.ws.width <= 84.5 && a2.ws.width <= 84.5,
    JSON.stringify({ b1bg: b1.bg, b2bg: b2.bg, heights: [a1.h, a2.h, orphan.h], widths: [a1.ws.width, a2.ws.width] }))
  check('7 无工作区行保持原样：无 --ws-color/--ws-title、无标签、默认 1px 透明左边框与内边距',
    orphan.wsColor === '' && orphan.wsTitle === '' && orphan.wsTitleLight === '' && orphan.ws === null
      && orphan.borderLeftWidth === '1px' && transparentBorder(orphan.borderLeftColor) && orphan.paddingLeft === a1.paddingLeft,
    JSON.stringify({ wsColor: orphan.wsColor, wsTitle: orphan.wsTitle, ws: orphan.ws, border: orphan.borderLeftWidth, pad: orphan.paddingLeft }))

  const pure = await page.evaluate((arg) => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    if (typeof T.workspaceColorOf !== 'function') return { colors: [], hues: [], tones: [], sameId: null, missing: null, nullSnap: null, fallback: null }
    const items = []
    for (let i = 1; i <= 8; i += 1) items.push({ workspaceId: 'w' + i, defaultEnvironmentId: 'e', path: 'D:/x/w' + i, title: '工作区' + i, sessionIds: ['S' + i], createdAt: '', updatedAt: '' })
    const snap = { items, archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }
    const cols = []
    for (let i = 1; i <= 8; i += 1) cols.push(T.workspaceColorOf(snap, 'S' + i, ''))
    const renamed = JSON.parse(JSON.stringify(snap)); renamed.items[0].title = '改名不影响色'
    const sameId = T.workspaceColorOf(renamed, 'S1', '')
    return {
      colors: cols.map((c) => c && c.color), hues: cols.map((c) => c && c.hue), tones: cols.map((c) => c && c.tone),
      titles: cols.map((c) => c && c.title), titlesLight: cols.map((c) => c && c.titleLight),
      sameId: sameId && sameId.color,
      missing: T.workspaceColorOf(snap, 'NOPE', 'D:/nowhere'),
      nullSnap: T.workspaceColorOf(null, 'S1', ''),
      fallback: T.workspaceColorOf({ items: [{ workspaceId: 'w-path', path: 'D:/fallback', title: 'x', sessionIds: [] }] }, 'X', 'D:/fallback/sub'),
    }
  }, {})
  check('8 纯函数：8 个工作区标签/暗标题/亮标题各自 8 色互异，色相 0..359、明度档 0..2，确定性且改名不变色',
    new Set(pure.colors).size === 8 && pure.colors.every((c) => /^hsl\(/.test(c))
      && new Set(pure.titles).size === 8 && pure.titles.every((c) => /^hsl\(/.test(c))
      && new Set(pure.titlesLight).size === 8 && pure.titlesLight.every((c) => /^hsl\(/.test(c))
      && pure.hues.every((h) => h >= 0 && h <= 359) && pure.tones.every((t) => t >= 0 && t <= 2)
      && pure.sameId === pure.colors[0],
    JSON.stringify(pure))
  check('9 纯函数：查不到工作区/空快照返回 null；无 sessionIds 时按 cwd 回退',
    pure.missing === null && pure.nullSnap === null && pure.fallback !== null && pure.fallback.key === 'w-path',
    JSON.stringify({ missing: pure.missing, nullSnap: pure.nullSnap, fallback: pure.fallback }))

  fs.mkdirSync(SHOT_DIR, { recursive: true })
  await page.screenshot({ path: path.join(SHOT_DIR, '01-compact-workspace-colors-dark.png') })
  // 浅色主题：标签仍染色；标题改用压暗版工作区色（--ws-title-light），左条保持透明
  await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
  await page.waitForFunction(() => {
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="B1"]')
    const ttl = row ? row.querySelector('.dsh-pitwall-ttl') : null
    if (!ttl) return false
    const wt = row.style.getPropertyValue('--ws-title-light').trim()
    const p = document.createElement('span'); p.style.color = wt; document.body.appendChild(p); const target = getComputedStyle(p).color; p.remove()
    return getComputedStyle(ttl).color === target
  }, null, { timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(100)
  const light = await snap()
  const la1 = light.rows.find((r) => r.id === 'A1')
  const la2 = light.rows.find((r) => r.id === 'A2')
  const lb1 = light.rows.find((r) => r.id === 'B1')
  const lb2 = light.rows.find((r) => r.id === 'B2')
  check('10 浅色主题：A1/A2 标签仍彩色、底色非透明且两工作区不同；B 层无标签、标题用压暗版工作区色、左条透明',
    la1 && la2 && la1.ws && la2.ws && la1.ws.color !== light.secondaryRgb && la2.ws.color !== light.secondaryRgb
      && la1.ws.color !== la2.ws.color && la1.ws.background !== 'rgba(0, 0, 0, 0)' && la1.ws.background !== 'transparent'
      && lb1 && lb2 && lb1.ws === null && lb2.ws === null
      && la1.wsTitleLight !== '' && la1.wsTitleLight === lb1.wsTitleLight && la2.wsTitleLight === lb2.wsTitleLight && la1.wsTitleLight !== la2.wsTitleLight
      && la1.wsTitleLight !== 'hsl(' + parseHsl(la1.wsColor)[0] + ' 70% 21%)' && la2.wsTitleLight !== 'hsl(' + parseHsl(la2.wsColor)[0] + ' 70% 21%)'
      && la1.titleColor === la1.titleAsLightRgb && lb1.titleColor === lb1.titleAsLightRgb
      && la1.titleColor === lb1.titleColor && la2.titleColor === lb2.titleColor && la1.titleColor !== la2.titleColor
      && lb1.borderLeftWidth === '1px' && transparentBorder(lb1.borderLeftColor),
    JSON.stringify({ A1: la1 && la1.ws, A2: la2 && la2.ws, B1: lb1, B2: lb2 }))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-compact-workspace-colors-light.png') })

  check('11 CSS 规则数 998（R301 拖动期暂停动画 +1；本组仍不加删规则、样式全走行内变量）、0 额外 workspace 网络请求',
    s.rules === 998 && workspaceRequests.length === 0,
    JSON.stringify({ rules: s.rules, workspaceRequests }))
  check('12 全程 0 pageerror、0 hooks 报错', pageErrors.length === 0 && hooksErrors.length === 0, JSON.stringify({ pageErrors, hooksErrors }))

  // ── R280：真实撞色三 id + 24/25/48 互异与 ΔE00/对比度 + 真实 15 指标 + 20 主色板自洽 ──
  const r277 = await page.evaluate((arg) => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const minGap = (hues) => { let m = 360
      for (let i = 0; i < hues.length; i += 1) for (let j = i + 1; j < hues.length; j += 1) { const d = Math.abs(hues[i] - hues[j]) % 360; m = Math.min(m, Math.min(d, 360 - d)) }
      return m
    }
    const mk = (ids) => ({ items: ids.map((id, i) => ({ workspaceId: id, defaultEnvironmentId: 'e', path: 'D:/r277/w' + i, title: '工作区' + i, sessionIds: ['S' + id], createdAt: '', updatedAt: '' })), archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null })
    const colOf = (snap, id, sid) => { const c = T.workspaceColorOf(snap, sid || ('S' + id), ''); return c ? { hue: c.hue, color: c.color, title: c.title, titleLight: c.titleLight, ts: c.ts, tl: c.tl, ls: c.ls, ll: c.ll } : null }
    const colsOf = (ids) => { const snap = mk(ids); return ids.map((id) => colOf(snap, id)) }
    const oldHue = (key) => { let h = 2166136261
      for (let i = 0; i < key.length; i += 1) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) }
      h = h >>> 0
      h ^= h >>> 16; h = Math.imul(h, 0x7feb352d)
      h ^= h >>> 15; h = Math.imul(h, 0x846ca68b)
      h ^= h >>> 16
      return (h >>> 0) % 360
    }
    // 真实撞色三 id：车辆管理工作 / dsh-magpie-monitor / 甘韵明；快照条目顺序故意打乱
    const realIds = ['7488a3cc-07c0-4cee-85cd-284456ab7ac9', '984153aa-45cb-4867-85fd-084ed7e0fdee', 'd2ff2908-6d93-4e1a-a6fc-ab84c1d9f3e2']
    const realSnap = mk([realIds[1], realIds[2], realIds[0]])
    const realCols = realIds.map((id) => colOf(realSnap, id))
    const realHues = realCols.map((c) => c && c.hue)
    const oldHues = realIds.map(oldHue)
    // 16 个不同 id → 恰好用满 16 个主色槽各一次
    const ids16 = []; for (let i = 0; i < 16; i += 1) ids16.push('r280-main-' + i)
    const cols16 = colsOf(ids16)
    // 真实 15 工作区
    const real15Ids = arg.real15Ids
    const cols15 = colsOf(real15Ids)
    const threeIn15 = realIds.map((id) => cols15[real15Ids.indexOf(id)])
    // 24 / 25 / 48 工作区
    const ids25 = []; for (let i = 0; i < 25; i += 1) ids25.push('r277-id-' + i)
    const cols24 = colsOf(ids25.slice(0, 24))
    const cols25 = colsOf(ids25)
    const ids48 = []; for (let i = 0; i < 48; i += 1) ids48.push('r277-q-' + i)
    const cols48 = colsOf(ids48)
    // 稳定性：同一组 8 个 id，改标题、改路径、改时间、打乱条目顺序、改 sessionIds 内容与顺序 → 每个 id 颜色不变
    const stableIds = []; for (let i = 0; i < 8; i += 1) stableIds.push('r277-s-' + i)
    const baseSnap = mk(stableIds)
    const baseCols = {}; for (const id of stableIds) baseCols[id] = T.workspaceColorOf(baseSnap, 'S' + id, '').color
    const shuffled = { items: stableIds.slice().reverse().map((id, i) => ({ workspaceId: id, defaultEnvironmentId: 'e2', path: 'D:/r277/moved/' + i, title: '改过名的' + id, sessionIds: ['S' + id + '-extra', 'S' + id], createdAt: 'changed', updatedAt: 'changed' })), archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }
    const shuffledCols = {}; for (const id of stableIds) shuffledCols[id] = T.workspaceColorOf(shuffled, 'S' + id, '').color
    const byExtraSessionOk = stableIds.every((id) => { const c = T.workspaceColorOf(shuffled, 'S' + id + '-extra', ''); return c && c.color === baseCols[id] })
    const sameMap = (() => { if (typeof T.workspaceColorMapOf !== 'function') return false
      const m = T.workspaceColorMapOf(shuffled)
      if (typeof m === 'undefined' || m === null || typeof m.get !== 'function') return false
      let ok = true
      for (const id of stableIds) { const hit = m.get(id); if (!hit || hit.color !== T.workspaceColorOf(shuffled, 'S' + id, '').color) ok = false }
      return ok
    })()
    const cachedMap = typeof T.workspaceColorMapOf === 'function' && T.workspaceColorMapOf(baseSnap) === T.workspaceColorMapOf(baseSnap)
    const colsOfN = (n, tag, seed) => { const ids = []; for (let i = 0; i < n; i += 1) ids.push(tag + seed + '-' + i); const snap = mk(ids); return ids.map((id) => colOf(snap, id)) }
    const matrix = {}
    for (const n of arg.sizes) {
      matrix[n] = {}
      for (const seed of [1, 2, 3]) matrix[n]['rand' + seed] = colsOfN(n, 'r280-rand-', seed)
      matrix[n]['seq-id'] = colsOfN(n, 'r277-id-', 0).slice(0, n)
      matrix[n]['seq-q'] = colsOfN(n, 'r277-q-', 0).slice(0, n)
      matrix[n]['real15'] = n === 15 ? cols15 : null
    }
    return { realHues, realCols, realGap: minGap(realHues), oldHues, cols16, cols15, threeIn15, cols24, cols25, cols48,
      stableOk: stableIds.every((id) => shuffledCols[id] === baseCols[id]), byExtraSessionOk, sameMap, cachedMap, matrix }
  }, { real15Ids: REAL15_IDS, sizes: MATRIX_SIZES })

  const de16L = minPairDE(r277.cols16, 'color'), de16T = minPairDE(r277.cols16, 'title'), de16TL = minPairDE(r277.cols16, 'titleLight')
  const main16Hg = minHueGapCols(r277.cols16)
  check('13 真实撞色三工作区（单独成快照且乱序）：旧算法 hue 321/323/321 间距 0 → 新映射两两色相差 ≥30° 且标签 ΔE00 ≥10',
    r277.oldHues.join(',') === '321,323,321' && r277.realGap >= 30 && minPairDE(r277.realCols, 'color').min >= 10 && new Set(r277.realHues).size === 3,
    JSON.stringify({ oldHues: r277.oldHues, newHues: r277.realHues, minHueGap: r277.realGap, minLabelDE: f2(minPairDE(r277.realCols, 'color').min) }))

  const c24 = minPairDE(r277.cols24, 'color'), c25 = minPairDE(r277.cols25, 'color')
  const uAll = (cols, n) => uniqField(cols, 'hue') === n && uniqField(cols, 'color') === n && uniqField(cols, 'title') === n && uniqField(cols, 'titleLight') === n
  // 扩展阶段阈值（实测依据）：N=24/25 用 5 组以上随机 key + 3 组顺序 key，色相差稳定 ≥11°，标签 ΔE00 ≥3.21、暗标题 ≥2.34、亮标题 ≥2.47，对比度 ≥4.5。
  // 断言留余量：色相差 ≥10°、标签 ≥2.8、暗标题 ≥2、亮标题 ≥2、对比度全 ≥4.5。
  const extFloor = { hueGap: 10, label: 2.8, dark: 2, light: 2 }
  check('14 24/25 个工作区：色相、标签色、暗标题、亮标题全互异，标签最小 ΔE00 ≥2.8、暗/亮标题 ΔE00 ≥2，四底色对比度均 ≥4.5，最小色相差 ≥10°',
    uAll(r277.cols24, 24) && uAll(r277.cols25, 25)
      && c24.min >= extFloor.label && c25.min >= extFloor.label
      && minPairDE(r277.cols24, 'title').min >= extFloor.dark && minPairDE(r277.cols24, 'titleLight').min >= extFloor.light
      && allContrastsOk(r277.cols24) && allContrastsOk(r277.cols25)
      && minHueGapCols(r277.cols24) >= extFloor.hueGap && minHueGapCols(r277.cols25) >= extFloor.hueGap,
    JSON.stringify({ uniq24: [uniqField(r277.cols24, 'hue'), uniqField(r277.cols24, 'color'), uniqField(r277.cols24, 'title'), uniqField(r277.cols24, 'titleLight')], uniq25: [uniqField(r277.cols25, 'hue'), uniqField(r277.cols25, 'color'), uniqField(r277.cols25, 'title'), uniqField(r277.cols25, 'titleLight')], minHg24: minHueGapCols(r277.cols24), minHg25: minHueGapCols(r277.cols25), minLabelDE24: f2(c24.min), minLabelDE25: f2(c25.min), minDarkDE24: f2(minPairDE(r277.cols24, 'title').min), minLightDE24: f2(minPairDE(r277.cols24, 'titleLight').min), contrasts24: allContrasts(r277.cols24).map(f2) }))
  // N=48 实测：最小色相差 1°（色相环 360 个整数位被 48 个候选占用，扩展池 6 档偏移 ±6/±11/±17 相邻档只差 1°——物理限制，
  // 分配优先最大化感知色差而非色相整数间距）；标签 ΔE00 ≥2.64、暗标题 ≥1.19、亮标题 ≥2.47，对比度 ≥4.58。
  // 断言：全互异 + 标签 ≥2.2、暗 ≥0.9、亮 ≥1.8、对比度 ≥4.5、色相差 ≥1（明确不承诺 ≥3.5/≥2 的旧阈值）。
  const extFloor48 = { label: 2.2, dark: 0.9, light: 1.8 }
  check('15 48 个工作区：扩展池色相/标签/暗标题/亮标题全互异，标签最小 ΔE00 ≥2.2、暗/亮标题 ΔE00 ≥0.9/≥1.8，四底色对比度均 ≥4.5（不承诺色相差 ≥3.5）',
    uAll(r277.cols48, 48) && minPairDE(r277.cols48, 'color').min >= extFloor48.label
      && minPairDE(r277.cols48, 'title').min >= extFloor48.dark && minPairDE(r277.cols48, 'titleLight').min >= extFloor48.light
      && allContrastsOk(r277.cols48) && minHueGapCols(r277.cols48) >= 1,
    JSON.stringify({ uniq48: [uniqField(r277.cols48, 'hue'), uniqField(r277.cols48, 'color'), uniqField(r277.cols48, 'title'), uniqField(r277.cols48, 'titleLight')], minHg48: minHueGapCols(r277.cols48), minDE: f2(minPairDE(r277.cols48, 'color').min), minDarkDE: f2(minPairDE(r277.cols48, 'title').min), minLightDE: f2(minPairDE(r277.cols48, 'titleLight').min), contrasts48: allContrasts(r277.cols48).map(f2) }))
  check('16 稳定性：改标题/改路径/改时间/打乱条目与 sessionIds（含新 sessionId 查询）后同一 id 颜色不变；Map 与 ColorOf 同源且有缓存',
    r277.stableOk === true && r277.byExtraSessionOk === true && r277.sameMap === true && r277.cachedMap === true,
    JSON.stringify({ stableOk: r277.stableOk, byExtraSessionOk: r277.byExtraSessionOk, sameMap: r277.sameMap, cachedMap: r277.cachedMap }))

  // 当前处于浅色主题（见 #10 切浅色后未切回）：校验 --ws-title-light 与渲染色同源；再切回暗色校验 --ws-title
  const domLight = await page.evaluate((snap) => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    if (typeof T.workspaceColorMapOf !== 'function') return null
    const m = T.workspaceColorMapOf(snap)
    const get = (rowId, key) => { const el = document.querySelector('.dsh-pitwall-row[data-rowid="' + rowId + '"]')
      if (!el) return null
      const p = document.createElement('span'); const wt = el.style.getPropertyValue('--ws-title-light').trim(); p.style.color = wt; document.body.appendChild(p); const prgb = getComputedStyle(p).color; p.remove()
      const ttl = el.querySelector('.dsh-pitwall-ttl')
      return { color: el.style.getPropertyValue('--ws-color').trim(), title: el.style.getPropertyValue('--ws-title').trim(), titleLight: wt, titleColor: ttl ? getComputedStyle(ttl).color : null, probeLightRgb: prgb, expect: m.get(key) }
    }
    return { A1: get('A1', 'w1'), B1: get('B1', 'w1'), A2: get('A2', 'w2'), B2: get('B2', 'w2') }
  }, SNAP)
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.waitForFunction(() => {
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="A1"]')
    const ttl = row ? row.querySelector('.dsh-pitwall-ttl') : null
    if (!ttl) return false
    const wt = row.style.getPropertyValue('--ws-title').trim()
    const p = document.createElement('span'); p.style.color = wt; document.body.appendChild(p); const target = getComputedStyle(p).color; p.remove()
    return getComputedStyle(ttl).color === target
  }, null, { timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(80)
  const domDark = await page.evaluate((snap) => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const m = T.workspaceColorMapOf(snap)
    const get = (rowId, key) => { const el = document.querySelector('.dsh-pitwall-row[data-rowid="' + rowId + '"]')
      if (!el) return null
      const p = document.createElement('span'); const wt = el.style.getPropertyValue('--ws-title').trim(); p.style.color = wt; document.body.appendChild(p); const prgb = getComputedStyle(p).color; p.remove()
      const ttl = el.querySelector('.dsh-pitwall-ttl')
      return { color: el.style.getPropertyValue('--ws-color').trim(), title: wt, titleLight: el.style.getPropertyValue('--ws-title-light').trim(), titleColor: ttl ? getComputedStyle(ttl).color : null, probeDarkRgb: prgb, expect: m.get(key) }
    }
    return { A1: get('A1', 'w1'), B1: get('B1', 'w1'), A2: get('A2', 'w2'), B2: get('B2', 'w2') }
  }, SNAP)
  await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
  check('17 DOM 同源：A1/B1、A2/B2 的 --ws-color / --ws-title / --ws-title-light 均来自 workspaceColorMapOf，渲染标题色与之一致且非旧写死格式',
    domLight !== null && domDark !== null && ['A1', 'B1', 'A2', 'B2'].every((id) => domDark[id] && domLight[id] && domDark[id].expect
      && domDark[id].color === domDark[id].expect.color && domLight[id].color === domLight[id].expect.color
      && domDark[id].title === domDark[id].expect.title && domLight[id].titleLight === domLight[id].expect.titleLight
      && domDark[id].title !== 'hsl(' + domDark[id].expect.hue + ' 70% 80%)'
      && domLight[id].titleLight !== 'hsl(' + domLight[id].expect.hue + ' 70% 21%)'
      && domDark[id].titleColor === domDark[id].probeDarkRgb && domLight[id].titleColor === domLight[id].probeLightRgb),
    JSON.stringify({ darkA1: domDark && domDark.A1, lightA1: domLight && domLight.A1 }))

  check('18 16 主色板自身：16 主色相两两间距 ≥22°；标签 ΔE00 ≥7（实测 9.43）、暗标题 ≥6（实测 7.68）、亮标题 ≥6（实测 7.40），四底色对比度全 ≥4.5',
    uniqField(r277.cols16, 'color') === 16 && main16Hg >= 22
      && de16L.min >= 7 && de16T.min >= 6 && de16TL.min >= 6
      && minContrastField(r277.cols16, 'title', BG_DARK) >= 4.5 && minContrastField(r277.cols16, 'title', BG_DARK_CUR) >= 4.5
      && minContrastField(r277.cols16, 'titleLight', BG_WHITE) >= 4.5 && minContrastField(r277.cols16, 'titleLight', BG_LROW) >= 4.5,
    JSON.stringify({ minHueGap16: main16Hg, deLabel: f2(de16L.min), deDark: f2(de16T.min), deLight: f2(de16TL.min), cDark: f2(minContrastField(r277.cols16, 'title', BG_DARK)), cDarkRow: f2(minContrastField(r277.cols16, 'title', BG_DARK_CUR)), cLight: f2(minContrastField(r277.cols16, 'titleLight', BG_WHITE)), cLightRow: f2(minContrastField(r277.cols16, 'titleLight', BG_LROW)) }))

  const de15L = minPairDE(r277.cols15, 'color'), de15T = minPairDE(r277.cols15, 'title'), de15TL = minPairDE(r277.cols15, 'titleLight')
  const minHg15 = minHueGapCols(r277.cols15)
  // 16 主槽色相两两圆周间距 ≥22°，前 16 工作区占满 16 个不同主槽，故任意 15 个工作区两两色相差数学上必 ≥22°（实测恰为 22°）。
  check('19 真实 15 工作区：两两色相差 ≥22°（杜绝相近色相邻）；标签 ΔE00 ≥7、暗标题 ≥5.5、亮标题 ≥5.5、对比度全 ≥4.5；三撞角色相差 ≥30° 且 ΔE00 ≥10',
    minHg15 >= 22
      && de15L.min >= 7 && de15T.min >= 5.5 && de15TL.min >= 5.5
      && minContrastField(r277.cols15, 'title', BG_DARK) >= 4.5 && minContrastField(r277.cols15, 'title', BG_DARK_CUR) >= 4.5
      && minContrastField(r277.cols15, 'titleLight', BG_WHITE) >= 4.5 && minContrastField(r277.cols15, 'titleLight', BG_LROW) >= 4.5
      && minHueGapCols(r277.threeIn15) >= 30 && minPairDE(r277.threeIn15, 'color').min >= 10,
    JSON.stringify({ minHg: minHg15, deLabel: f2(de15L.min), deDark: f2(de15T.min), deLight: f2(de15TL.min), cDark: f2(minContrastField(r277.cols15, 'title', BG_DARK)), cDarkRow: f2(minContrastField(r277.cols15, 'title', BG_DARK_CUR)), cLight: f2(minContrastField(r277.cols15, 'titleLight', BG_WHITE)), cLightRow: f2(minContrastField(r277.cols15, 'titleLight', BG_LROW)), threeIn15MinHg: minHueGapCols(r277.threeIn15), threeIn15MinDE: f2(minPairDE(r277.threeIn15, 'color').min) }))
  // ── 扩展池行为（#20）：N=15/16/24/32/48/64 各 3 组不同随机 key + 顺序 key + 真实 15 组，逐条打印实测数据 ──
  const mat = r277.matrix
  const measure = (cols) => ({ n: cols.length, valid: validColorFields(cols), hueGap: f2(minHueGapCols(cols)), label: f2(minPairDE(cols, 'color').min), dark: f2(minPairDE(cols, 'title').min), light: f2(minPairDE(cols, 'titleLight').min), contrasts: allContrasts(cols).map(f2), uniq: [uniqField(cols, 'hue'), uniqField(cols, 'color'), uniqField(cols, 'title'), uniqField(cols, 'titleLight')] })
  const summary = {}
  for (const n of MATRIX_SIZES) {
    summary[n] = {}
    for (const k of Object.keys(mat[n])) { if (mat[n][k]) summary[n][k] = measure(mat[n][k]); if (mat[n][k]) console.log('扩展实测 N=' + n + ' ' + k + ' ' + JSON.stringify(summary[n][k])) }
  }
  // N=15/16（纯主槽）：任意 key 均色相差 ≥22、标签 ΔE00 ≥9.43、暗 ≥7.68、亮 ≥7.4、对比度 ≥4.5、四类全互异。
  const allKeys = (n) => Object.keys(mat[n]).filter((k) => mat[n][k])
  const mainOk = [15, 16].every((n) => allKeys(n).every((k) => { const m = summary[n][k]; return m.valid && m.hueGap >= 22 && m.label >= 9 && m.dark >= 7.5 && m.light >= 7.3 && Math.min(...m.contrasts) >= 4.5 && m.uniq.every((u) => u === n) }))
  // N=24：色相差 ≥10（实测 11）、四类全互异、标签 ≥2.8、暗 ≥2、亮 ≥2、对比度 ≥4.5（与 #14 同口径但多组随机 key）
  const n24Ok = allKeys(24).every((k) => { const m = summary[24][k]; return m.valid && m.hueGap >= 10 && m.label >= 2.8 && m.dark >= 2 && m.light >= 2 && Math.min(...m.contrasts) >= 4.5 && m.uniq.every((u) => u === 24) })
  // N=32：色相差 ≥10（实测 11）、四类全互异、标签 ≥2.2、暗 ≥2、亮 ≥2、对比度 ≥4.5
  const n32Ok = allKeys(32).every((k) => { const m = summary[32][k]; return m.valid && m.hueGap >= 10 && m.label >= 2.2 && m.dark >= 2 && m.light >= 2 && Math.min(...m.contrasts) >= 4.5 && m.uniq.every((u) => u === 32) })
  // N=48：四类全互异、标签 ≥2.2、暗 ≥0.9、亮 ≥1.8、对比度 ≥4.5、色相差 ≥1（物理限制）
  const n48Ok = allKeys(48).every((k) => { const m = summary[48][k]; return m.valid && m.hueGap >= 1 && m.label >= 2.2 && m.dark >= 0.9 && m.light >= 1.8 && Math.min(...m.contrasts) >= 4.5 && m.uniq.every((u) => u === 48) })
  // N=64：四类全互异、标签 ≥2.2、暗 ≥0.8、亮 ≥1.8、对比度 ≥4.5、色相差 ≥1（实测暗标题 1.02，留余量到 0.8）
  const n64Ok = allKeys(64).every((k) => { const m = summary[64][k]; return m.valid && m.hueGap >= 1 && m.label >= 2.2 && m.dark >= 0.8 && m.light >= 1.8 && Math.min(...m.contrasts) >= 4.5 && m.uniq.every((u) => u === 64) })
  check('20 多尺寸多组 key：N=15/16（纯主槽）与 N=24/32/48/64（扩展池）各 3 组随机 key + 顺序 key 下均不抛错，h/s/l/ts/tl/ls/ll 有限合法、三色串非空合法、四底色对比度 ≥4.5；色相差/ΔE00/互异数达稳健下限（N≤32 色相差 ≥10°，N≥48 仅要求 ≥1°）',
    mainOk && n24Ok && n32Ok && n48Ok && n64Ok,
    JSON.stringify({ mainOk, n24Ok, n32Ok, n48Ok, n64Ok, brief: Object.fromEntries([15, 16, 24, 32, 48, 64].map((n) => [n, Object.fromEntries(allKeys(n).map((k) => [k, { hg: summary[n][k].hueGap, L: summary[n][k].label, T: summary[n][k].dark, TL: summary[n][k].light, C: Math.min(...summary[n][k].contrasts), u: summary[n][k].uniq.join('/') }]))])) }))
  // ── 扩展池常量与兜底（#21）：6 档 dh 两两不同（11/-11/6/-6/17/-17）；源码不再有 mode 死循环；超大 N（120/200）不抛错、全部合法、无 NaN。──
  const ext = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const big = (n) => { const ids = []; for (let i = 0; i < n; i += 1) ids.push('r280-big-' + i); const snap = { items: ids.map((id, i) => ({ workspaceId: id, defaultEnvironmentId: 'e', path: 'D:/big/w' + i, title: '工作区' + i, sessionIds: ['S' + id], createdAt: '', updatedAt: '' })) }
      let err = null, cols = null
      try { cols = ids.map((id) => { const c = T.workspaceColorOf(snap, 'S' + id, ''); return c ? { key: c.key, hue: c.hue, color: c.color, title: c.title, titleLight: c.titleLight, ts: c.ts, tl: c.tl, ls: c.ls, ll: c.ll, tone: c.tone } : null }) } catch (e) { err = String(e && e.message) }
      return { n, err, cols }
    }
    return { big120: big(120), big200: big(200), bad: T.workspaceColorOf({ items: [{ workspaceId: 'wz', path: 'D:/z', title: 'z', sessionIds: ['SZ'] }] }, 'NOPE', 'D:/nowhere'), bad2: T.workspaceColorOf({ items: [{ workspaceId: 'wz', path: 'D:/z', title: 'z', sessionIds: ['SZ'] }] }, 'NOPE', 'D:/nowhere', new Map()) }
  })
  const bigOk = (r) => r.err === null && Array.isArray(r.cols) && r.cols.length === r.n && r.cols.every((c) => c && Number.isFinite(c.hue) && c.hue >= 0 && c.hue <= 360 && [c.ts, c.tl, c.ls, c.ll].every((x) => Number.isFinite(x) && x >= 0 && x <= 100) && parseHsl(c.color) && parseHsl(c.title) && parseHsl(c.titleLight) && c.color !== 'hsl(NaN NaN% NaN%)')
  const tiers = SRC.match(/const WS_COLOR_TIERS = \[([\s\S]*?)\r?\n    \]/)
  const dhs = tiers ? [...tiers[1].matchAll(/dh: (-?\d+)/g)].map((m) => Number(m[1])) : []
  check('21 扩展池常量与兜底：WS_COLOR_TIERS 6 档 dh 互异（11/-11/6/-6/17/-17）；源码无 mode 0..3 死循环、无死常量、无 WS_SESSION_MAP_CACHE 索引残留；N=120/200 不抛错、每项字段有限合法、无 NaN；未知 session + 不匹配 cwd 返回 null（含自定义空 Map）',
    JSON.stringify(dhs) === JSON.stringify([11, -11, 6, -6, 17, -17])
      && !SRC.includes('WS_SESSION_MAP_CACHE') && !SRC.includes('for (let mode = 0')
      && bigOk(ext.big120) && bigOk(ext.big200)
      && ext.bad === null && ext.bad2 === null,
    JSON.stringify({ dhs, big120: { err: ext.big120.err, n: ext.big120.cols && ext.big120.cols.length, uniqHue: ext.big120.cols ? new Set(ext.big120.cols.map((c) => c.hue)).size : -1, minHg: ext.big120.cols ? minHueGapCols(ext.big120.cols) : -1 }, big200: { err: ext.big200.err, n: ext.big200.cols && ext.big200.cols.length, uniqHue: ext.big200.cols ? new Set(ext.big200.cols.map((c) => c.hue)).size : -1 }, bad: ext.bad, bad2: ext.bad2 }))
  // ── workspaceColorOf 旧语义（#22：已回退选做的 sessionId 索引，不再固化「索引 key 缺失就回退 cwd」的错误行为）──
  // 旧（2464d5f）口径：sessionId 命中某条 item 后只看 map.get(该 item 的 key)；不中直接返回 null，不会失败后再回退 cwd；
  // cwd 最长路径前缀回退只在 sessionId 未命中任何 item 时发生。
  const idx = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const mk = (items) => ({ items, archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null })
    const snap = mk([{ workspaceId: 'w1', path: 'D:/a', title: 't1', sessionIds: ['A1', 'B1'] }, { workspaceId: 'w2', path: 'D:/a/b', title: 't2', sessionIds: ['A2'] }])
    const out = {}
    out.hitA1 = T.workspaceColorOf(snap, 'A1', '') && T.workspaceColorOf(snap, 'A1', '').key
    out.hitB1 = T.workspaceColorOf(snap, 'B1', 'D:/zzz') && T.workspaceColorOf(snap, 'B1', 'D:/zzz').key
    out.hitA1Full = T.workspaceColorOf(snap, 'A1', '') && T.workspaceColorOf(snap, 'A1', '').color
    out.hitA2Full = T.workspaceColorOf(snap, 'A2', '') && T.workspaceColorOf(snap, 'A2', '').color
    out.cwdOnly = T.workspaceColorOf(snap, 'NOPE', 'D:/a/b/sub') && T.workspaceColorOf(snap, 'NOPE', 'D:/a/b/sub').key
    out.cwdShallow = T.workspaceColorOf(snap, 'NOPE', 'D:/a') && T.workspaceColorOf(snap, 'NOPE', 'D:/a').key
    out.none = T.workspaceColorOf(snap, 'NOPE', 'D:/nowhere')
    const dup = mk([{ workspaceId: 'wB', path: 'D:/b', title: 'b', sessionIds: ['S'] }, { workspaceId: 'wA', path: 'D:/a', title: 'a', sessionIds: ['S'] }])
    out.dupFirst = T.workspaceColorOf(dup, 'S', '') && T.workspaceColorOf(dup, 'S', '').key
    const custom = new Map([['w2', { key: 'w2', hue: 1, color: 'hsl(1 1% 1%)', title: 'hsl(1 1% 1%)', titleLight: 'hsl(1 1% 1%)', ts: 1, tl: 1, ls: 1, ll: 1, tone: 0 }]])
    // 反例：A1 命中 w1，但自定义 colorMap 里只有 w2 —— 旧实现直接返回 null（不回退 cwd 去拿 w2）
    out.customMiss = T.workspaceColorOf(snap, 'A1', 'D:/a/b', custom)
    out.customHit = T.workspaceColorOf(snap, 'A2', '', custom) && T.workspaceColorOf(snap, 'A2', '', custom).key
    out.customHitColor = T.workspaceColorOf(snap, 'A2', '', custom) && T.workspaceColorOf(snap, 'A2', '', custom).color
    out.customUndefinedMapSame = T.workspaceColorOf(snap, 'A1', 'D:/a/b', undefined) && T.workspaceColorOf(snap, 'A1', 'D:/a/b', undefined).key
    out.mapSame = T.workspaceColorMapOf(snap) === T.workspaceColorMapOf(snap)
    out.mapA1 = T.workspaceColorMapOf(snap).get('w1') && T.workspaceColorMapOf(snap).get('w1').color
    return out
  })
  check('22 workspaceColorOf 旧语义：sessionId 命中返回对应工作区色（与 Map 同源）；命中后自定义 colorMap 缺 key 直接返回 null（不回退 cwd）；命中且 colorMap 有该 key 用自定义色；未命中时 cwd 回退最长路径前缀；未知会话+cwd 返回 null；重复 sessionId 取 rows 顺序第一个；Map 有缓存',
    idx.hitA1 === 'w1' && idx.hitB1 === 'w1' && idx.cwdOnly === 'w2' && idx.cwdShallow === 'w1' && idx.none === null && idx.dupFirst === 'wB'
      && idx.customMiss === null && idx.customHit === 'w2' && idx.customHitColor === 'hsl(1 1% 1%)' && idx.customUndefinedMapSame === 'w1'
      && idx.hitA1Full === idx.mapA1 && idx.hitA1Full !== idx.hitA2Full && idx.mapSame === true,
    JSON.stringify(idx))
  console.log('\nR252 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
