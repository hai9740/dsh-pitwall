// R252 / V1a — 窄版每个工作区按多色色盘着色（独占端口 9457）
// 360 色相 × 3 明度档 = 1080 种稳定颜色，按 workspaceId 哈希；V1a 起不再染行背景/左边框，
// 改为标题用工作区色（深色 hsl(hue 70% 80%)，浅色压暗为 hsl(hue 70% 21%)）；
// A 层保留工作区微标，B 层无标签；无工作区行保持原样。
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
    const rowOf = (el) => {
      const cs = getComputedStyle(el)
      const ws = el.querySelector('.dsh-pitwall-wslabel')
      const wcs = ws ? getComputedStyle(ws) : null
      const ttl = el.querySelector('.dsh-pitwall-ttl')
      const tcs = ttl ? getComputedStyle(ttl) : null
      return {
        id: el.getAttribute('data-rowid'), phase: el.getAttribute('data-phase'), compact: el.getAttribute('data-compact'),
        h: el.offsetHeight,
        wsColor: el.style.getPropertyValue('--ws-color').trim(),
        wsTitle: el.style.getPropertyValue('--ws-title').trim(),
        wsTitleLight: el.style.getPropertyValue('--ws-title-light').trim(),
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

  // R277：旧口径是 360 色相直接取模、无避让（两工作区可同色）→ 改为 24 槽 × 15° 稳定映射 + 线性探测避让 + 用满后逐级细分。
  check('1 源码：24 槽 × 15° 最小间距避让色盘（workspaceId 稳定哈希 + 排序分配 + 逐级扩展），workspaceColorOf/Map 已导出',
    SRC.includes('function workspaceColorOf(') && SRC.includes('function workspaceColorMapOf(')
      && SRC.includes('WS_COLOR_BASE_SLOTS = 24') && SRC.includes('WS_COLOR_BASE_STEP = 15')
      && SRC.includes('WS_COLOR_MAX_LEVEL = 10') && SRC.includes('keys.sort()')
      && SRC.includes('workspaceNameOf, workspaceColorOf, workspaceColorMapOf, shortWorkspaceLabel')
      && SRC.includes('Math.imul(h, 0x7feb352d)') && SRC.includes('Math.imul(h, 0x846ca68b)'),
    'workspaceColorOf + 24 slots × 15° + 排序避让 + 逐级扩展')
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
      sameId: sameId && sameId.color,
      missing: T.workspaceColorOf(snap, 'NOPE', 'D:/nowhere'),
      nullSnap: T.workspaceColorOf(null, 'S1', ''),
      fallback: T.workspaceColorOf({ items: [{ workspaceId: 'w-path', path: 'D:/fallback', title: 'x', sessionIds: [] }] }, 'X', 'D:/fallback/sub'),
    }
  }, {})
  check('8 纯函数：8 个工作区 8 种不同颜色，色相 0..359、明度档 0..2，确定性且改名不变色',
    new Set(pure.colors).size === 8 && pure.colors.every((c) => /^hsl\(/.test(c))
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
  await page.waitForTimeout(150)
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
      && la1.titleColor === lb1.titleColor && la2.titleColor === lb2.titleColor && la1.titleColor !== la2.titleColor
      && lb1.borderLeftWidth === '1px' && transparentBorder(lb1.borderLeftColor),
    JSON.stringify({ A1: la1 && la1.ws, A2: la2 && la2.ws, B1: lb1, B2: lb2 }))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-compact-workspace-colors-light.png') })

  check('11 CSS 规则数仍 <1000（四套状态图标重构后实测 999）、0 额外 workspace 网络请求',
    s.rules > 0 && s.rules < 1000 && workspaceRequests.length === 0,
    JSON.stringify({ rules: s.rules, workspaceRequests }))
  check('12 全程 0 pageerror、0 hooks 报错', pageErrors.length === 0 && hooksErrors.length === 0, JSON.stringify({ pageErrors, hooksErrors }))

  // ── R277：撞色回归（旧算法 321° / 323° / 321°，三工作区里两个完全同色、第三个只差 2°）──
  const r277 = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const gap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) }
    const minGap = (hues) => { let m = 360
      for (let i = 0; i < hues.length; i += 1) for (let j = i + 1; j < hues.length; j += 1) m = Math.min(m, gap(hues[i], hues[j]))
      return m
    }
    const mk = (ids) => ({ items: ids.map((id, i) => ({ workspaceId: id, defaultEnvironmentId: 'e', path: 'D:/r277/w' + i, title: '工作区' + i, sessionIds: ['S' + id], createdAt: '', updatedAt: '' })), archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null })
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
    const realOrder = [realIds[1], realIds[2], realIds[0]]
    const realSnap = mk(realOrder)
    const realCols = realIds.map((id) => T.workspaceColorOf(realSnap, 'S' + id, ''))
    const realHues = realCols.map((c) => c && c.hue)
    const oldHues = realIds.map(oldHue)
    // 24 个 → 24 色互不相同、最小间距 15°；25 个 → 自动扩到 7.5° 网格
    const ids24 = []; for (let i = 0; i < 25; i += 1) ids24.push('r277-id-' + i)
    const snap24 = mk(ids24.slice(0, 24)); const snap25 = mk(ids24)
    const hues24 = ids24.slice(0, 24).map((id) => { const c = T.workspaceColorOf(snap24, 'S' + id, ''); return c && c.hue })
    const hues25 = ids24.map((id) => { const c = T.workspaceColorOf(snap25, 'S' + id, ''); return c && c.hue })
    // 48 个 → 用满 24 槽后扩到 7.5° 网格，48 色仍互不相同
    const ids48 = []; for (let i = 0; i < 48; i += 1) ids48.push('r277-q-' + i)
    const snap48 = mk(ids48)
    const hues48 = ids48.map((id) => { const c = T.workspaceColorOf(snap48, 'S' + id, ''); return c && c.hue })
    // 稳定性：同一组 8 个 id，改标题、改时间、打乱条目顺序与 sessionIds 顺序 → 每个 id 颜色不变
    const stableIds = []; for (let i = 0; i < 8; i += 1) stableIds.push('r277-s-' + i)
    const baseSnap = mk(stableIds)
    const baseCols = {}; for (const id of stableIds) baseCols[id] = T.workspaceColorOf(baseSnap, 'S' + id, '').color
    const shuffled = { items: stableIds.slice().reverse().map((id, i) => ({ workspaceId: id, defaultEnvironmentId: 'e2', path: 'D:/r277/moved/' + i, title: '改过名的' + id, sessionIds: ['S' + id + '-extra', 'S' + id], createdAt: 'changed', updatedAt: 'changed' })), archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }
    const shuffledCols = {}; for (const id of stableIds) shuffledCols[id] = T.workspaceColorOf(shuffled, 'S' + id, '').color
    const sameMap = (() => { if (typeof T.workspaceColorMapOf !== 'function') return false
      const m = T.workspaceColorMapOf(shuffled)
      if (typeof m === 'undefined' || m === null || typeof m.get !== 'function') return false
      let ok = true
      for (const id of stableIds) { const hit = m.get(id); if (!hit || hit.color !== T.workspaceColorOf(shuffled, 'S' + id, '').color) ok = false }
      return ok
    })()
    // 同一快照返回同一份映射（Board 每帧共用一份）
    const cachedMap = typeof T.workspaceColorMapOf === 'function' && T.workspaceColorMapOf(baseSnap) === T.workspaceColorMapOf(baseSnap)
    return { realHues, realColors: realCols.map((c) => c && c.color), oldHues, realGap: minGap(realHues),
      hues24, gap24: minGap(hues24), uniq24: new Set(hues24).size,
      hues25, gap25: minGap(hues25), uniq25: new Set(hues25).size,
      hues48, gap48: minGap(hues48), uniq48: new Set(hues48).size,
      stableOk: stableIds.every((id) => shuffledCols[id] === baseCols[id]), sameMap, cachedMap }
  })
  check('13 真实撞色三工作区（乱序快照）：旧算法 hue 321/323/321 间距 0 → 新映射 3 色互不相同、两两色相圆周间距 ≥15°',
    r277.oldHues.join(',') === '321,323,321' && r277.realGap >= 15 && new Set(r277.realHues).size === 3,
    JSON.stringify({ oldHues: r277.oldHues, newHues: r277.realHues, colors: r277.realColors, minGap: r277.realGap }))
  check('14 24 个工作区：24 色互不相同、最小间距 15°；第 25 个自动扩到 7.5° 网格，25 色仍互不相同',
    r277.uniq24 === 24 && r277.gap24 >= 15 && r277.uniq25 === 25 && r277.gap25 >= 7.5,
    JSON.stringify({ uniq24: r277.uniq24, gap24: r277.gap24, uniq25: r277.uniq25, gap25: r277.gap25 }))
  check('15 48 个工作区：24 槽用满后逐级扩展，48 色互不相同、最小间距 7.5°',
    r277.uniq48 === 48 && r277.gap48 >= 7.5,
    JSON.stringify({ uniq48: r277.uniq48, gap48: r277.gap48 }))
  check('16 稳定性：改标题/改时间/打乱条目与 sessionIds 顺序后同一 id 颜色不变；Map 与 ColorOf 同源且快照映射有缓存',
    r277.stableOk === true && r277.sameMap === true && r277.cachedMap === true,
    JSON.stringify({ stableOk: r277.stableOk, sameMap: r277.sameMap, cachedMap: r277.cachedMap }))
  const domSource = await page.evaluate((snap) => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    if (typeof T.workspaceColorMapOf !== 'function') return null
    const m = T.workspaceColorMapOf(snap)
    const get = (rowId, key) => { const el = document.querySelector('.dsh-pitwall-row[data-rowid="' + rowId + '"]')
      return el ? { color: el.style.getPropertyValue('--ws-color').trim(), title: el.style.getPropertyValue('--ws-title').trim(), key, expect: m.get(key) } : null
    }
    return { A1: get('A1', 'w1'), B1: get('B1', 'w1'), A2: get('A2', 'w2'), B2: get('B2', 'w2') }
  }, SNAP)
  check('17 DOM 同源：A1/B1、A2/B2 的 --ws-color 与 --ws-title 都来自同一份 workspaceId→颜色映射（标题 hsl(hue 70% 80%)）',
    domSource !== null && ['A1', 'B1', 'A2', 'B2'].every((id) => domSource[id] && domSource[id].expect
      && domSource[id].color === domSource[id].expect.color
      && domSource[id].title === 'hsl(' + domSource[id].expect.hue + ' 70% 80%)'),
    JSON.stringify(domSource))
  console.log('\nR252 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
