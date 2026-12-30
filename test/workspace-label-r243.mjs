// R243/R247 — 窄版 A 层对话行上覆盖式工作区名小标签（独占端口 9367）
// 先生原话：「以合适的元素形式在窄版的对话上显示工作区名」，选型「标题行尾极淡微标」。
// 数据来源：R235 已订阅的 useWorkspaces 快照 items[].title，按 sessionIds 反查，0 额外请求。
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照。
// R282（先生拍板「方案 A：哪空放哪」+ 放宽英文显示）：标签不再绝对定位悬浮，
// 标题行放得下 → 贴标题行尾（data-ws-pos="top"）；放不下 → 落副行右端（data-ws-pos="sub"）。
// R283（先生拍板「优先保行高」）：副行最终没有文字的行（如 done 未读）一律锁 top，
// 绝不为了给标签落脚把空副行撑起来（done 未读 31px 会被抬到 44px）；标题行挤不下就让 .ttl 自己省略。
// wait/fail 行标签落标题行时，标题行让出 32px 内联 padding 避让右下角小鲸鱼（不新增 CSS 规则）。
// 老断言里「必须 absolute / 必须叠在标题上 / ≤64px / 只截 6 字」全部按新口径改写。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch } from './harness.mjs'

const PORT = Number(process.env.R243_PORT || 9367)
const SHOT_DIR = process.env.R243_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r243-shots')
// R282：正式实现效果图（不删，留给 lead 给先生看）
const REAL_BOARD_SHOT = process.env.R282_BOARD_SHOT || path.join(process.env.TEMP || process.env.TMP || '.', 'ws-label-flex-real-board.png')
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url))
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const NOW = Date.now()
const M = 60000
const H = 3600000
const LONG_NAME = '曲靖变电运行二所' // 7 个中文 → 显示「曲靖变电运行…」（6 字 + …）
const OLD_LONG_NAME = '超长工作区名字需要截断显示' // 保留给同一行 data-ws-name 属性比对（不截断）
const SHORT_NAME = '者海'
const RENAMED = '行政区簿流程验收复核' // 7 个中文，与 LONG_NAME 不同，验证改名后微标立刻刷新
const EN_NAME = 'dsh-magpie-monitor' // 英文 → 显示「dsh-magpie…」（10 个 ASCII + …）
const TOP_TITLE = '车辆台账核对'
const LONG_TITLE = '协调四季度安全大检查排期确认'
const TOP_REMIND_TITLE = '月度总结'
const REMIND_TITLE = '新'

const ids = ['W_WAIT', 'A_FAIL', 'A_RUN', 'A_DONE', 'A_ORPHAN', 'B_12', 'B_59', 'EN_RUN', 'TOP_RUN', 'LONG_TOP', 'REM_TOP']
const byId = {}
for (const id of ids) {
  const age = id === 'W_WAIT' ? 140 * M
    : id === 'A_FAIL' ? 20 * M
      : id === 'A_RUN' ? 2 * M
        : id === 'A_DONE' ? 8 * M
          : id === 'A_ORPHAN' ? 3 * M
            : id === 'B_12' ? 12 * M
              : id === 'B_59' ? 59 * M
                : id === 'EN_RUN' ? 4 * M
                  : id === 'TOP_RUN' ? 6 * M : id === 'LONG_TOP' ? 10 * M : 14 * M
  // 标题按场景分工：短标题（→ top）/ 长标题（→ sub）/ 带「新」胶囊的行
  const title = id === 'LONG_TOP' ? TOP_TITLE
    : id === 'REM_TOP' ? TOP_REMIND_TITLE
      : id === 'A_DONE' ? LONG_TITLE
        : id === 'TOP_RUN' ? TOP_TITLE
          : id === 'EN_RUN' ? 'R243 ' + EN_NAME
            : 'R243 ' + id
  byId[id] = { id, title, cwd: 'D:/r243/' + id, updatedAt: NOW - age, blank: false, origin: 'user' }
}
const statusSeed = [
  ['W_WAIT', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r243-approval', displayReason: { zh: '允许读取测试目录' } } }],
  ['A_FAIL', { completionFailed: true }],
  ['A_RUN', { running: true }],
  ['A_DONE', { completionUnread: true }],
  ['A_ORPHAN', { running: true }],
  ['EN_RUN', { running: true, completionUnread: true }],
  ['TOP_RUN', { running: true, completionUnread: true }],
  ['LONG_TOP', { running: true, completionUnread: true }],
  ['REM_TOP', { completionUnread: true }],
]
const stateSessions = {
  W_WAIT: { total: 45678, failed: 0, phase: 'wait', waitMs: 2 * H, cwd: byId.W_WAIT.cwd, title: byId.W_WAIT.title, model: { provider: 'anthropic', model: 'claude' }, ctx: { window: 100000, pressure: 91000 }, todos: null, events: null, verify: null },
  A_FAIL: { total: 1200, failed: 1, phase: 'fail', waitMs: 5 * M, cwd: byId.A_FAIL.cwd, title: byId.A_FAIL.title, model: { provider: 'openai', model: 'gpt' }, ctx: null, todos: null, events: [{ kind: 'error', t: NOW - 2 * M, text: '工具超时未返回' }], verify: { lastEnd: 'error', lastToolError: 'TOOL_TIMEOUT', toolErrors: 1 } },
  A_RUN: { total: 23456, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A_RUN.cwd, title: byId.A_RUN.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: { current: '整理测试清单', done: 1, total: 4 }, events: null, verify: null, tools: { count: 2, since: NOW - 4000 } },
  A_DONE: { total: 5000, failed: 0, phase: 'done', waitMs: 30000, cwd: byId.A_DONE.cwd, title: byId.A_DONE.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: { lastEnd: 'completed', toolErrors: 0 } },
  A_ORPHAN: { total: 3000, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A_ORPHAN.cwd, title: byId.A_ORPHAN.title, model: null, ctx: null, todos: null, events: null, verify: null },
  B_12: { total: 800, failed: 0, phase: 'idle', waitMs: 12 * M, cwd: byId.B_12.cwd, title: byId.B_12.title, model: null, ctx: null, todos: null, events: null, verify: null },
  B_59: { total: 900, failed: 0, phase: 'idle', waitMs: 59 * M, cwd: byId.B_59.cwd, title: byId.B_59.title, model: null, ctx: null, todos: null, events: null, verify: null },
  // EN_RUN：英文工作区名 + 长标题 → 微标落副行右端，文字为 dsh-magpie…
  EN_RUN: { total: 6000, failed: 0, phase: 'run', waitMs: 4 * M, cwd: byId.EN_RUN.cwd, title: byId.EN_RUN.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: { current: '抽样核对英文截断口径', done: 1, total: 3 }, events: null, verify: null },
  // TOP_RUN：短标题（车辆台账核对）+ 短工作区名（者海）→ 微标贴标题行尾
  TOP_RUN: { total: 7000, failed: 0, phase: 'run', waitMs: 6 * M, cwd: byId.TOP_RUN.cwd, title: byId.TOP_RUN.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: null },
  // LONG_TOP：同一个短标题，但挂在英文长工作区名下 → 仍贴标题行尾
  LONG_TOP: { total: 8000, failed: 0, phase: 'run', waitMs: 10 * M, cwd: byId.LONG_TOP.cwd, title: byId.LONG_TOP.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: null },
  // REM_TOP：短标题 +「新」提醒胶囊 → 微标贴标题行尾
  REM_TOP: { total: 9000, failed: 0, phase: 'done', waitMs: 14 * M, cwd: byId.REM_TOP.cwd, title: byId.REM_TOP.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: { lastEnd: 'completed', toolErrors: 0 } },
}

const SNAP = {
  items: [
    { workspaceId: 'w-long', defaultEnvironmentId: 'e1', path: 'D:/r243/W_WAIT', title: LONG_NAME, sessionIds: ['W_WAIT', 'A_FAIL'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
    { workspaceId: 'w-short', defaultEnvironmentId: 'e2', path: 'D:/r243/A_RUN', title: SHORT_NAME, sessionIds: ['A_RUN', 'A_DONE', 'B_12', 'B_59'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
    { workspaceId: 'w-en', defaultEnvironmentId: 'e4', path: 'D:/r243/EN_RUN', title: EN_NAME, sessionIds: ['EN_RUN', 'LONG_TOP'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
    { workspaceId: 'w-top', defaultEnvironmentId: 'e5', path: 'D:/r243/TOP_RUN', title: SHORT_NAME, sessionIds: ['TOP_RUN', 'REM_TOP'], createdAt: '', updatedAt: '2026-12-25T00:00:00.000Z' },
  ],
  archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
}
const SNAP_RENAMED = Object.assign({}, SNAP, {
  items: SNAP.items.map((it) => it.workspaceId === 'w-short' ? Object.assign({}, it, { title: RENAMED }) : it),
})
const NO_SESSION_IDS = { items: [{ workspaceId: 'w-fallback', defaultEnvironmentId: 'e3', path: 'D:/r243', title: '目录回退', createdAt: '', updatedAt: '' }], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }

const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}
const FORBIDDEN = [
  '.dsh-pitwall-tok', '.dsh-pitwall-spk', '.dsh-pitwall-ctx', '.dsh-pitwall-avatar',
  '.dsh-pitwall-kidbtn', '.dsh-pitwall-ptag', '.dsh-pitwall-ans', '.dsh-pitwall-stop',
  '.dsh-pitwall-wage', '.bio-waite',
]

const server = await startServer(PORT, { sessions: stateSessions, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const hooksErrors = []
const workspaceRequests = []
let ctx
let page

// 与 r235 同构：在 boot-flip 之后、CLIENT 之前装 useWorkspaces selectorHook 与 props 注入，
// 不动共用夹具；withWorkspaces=false 用于验证「无 useWorkspaces prop」兼容口径。
async function install(p, arg) {
  await p.addScriptTag({ path: FIXTURES + 'react.development.js' })
  await p.addScriptTag({ path: FIXTURES + 'react-dom.development.js' })
  await p.addScriptTag({ content: 'window.__ModuleLoader__ = { load: function (s) { window.__spec = s } }' })
  await p.addScriptTag({ path: FIXTURES + 'boot-flip.js' })
  await p.evaluate(({ ids: argIds, byId: argById, status, ls, withWorkspaces, snapVal }) => {
    localStorage.clear()
    for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
    window.__current = 'A_RUN'
    window.__answers = []
    const st = new Map()
    for (const [id, raw] of status) st.set(id, Object.assign({}, raw))
    window.__set(argIds, argById, st)
    let snap = snapVal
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
          const extra = withWorkspaces ? { useWorkspaces: window.__useWorkspaces } : {}
          element = Object.assign({}, element, { props: Object.assign({}, element.props, extra) })
        }
        return origRender(element)
      }
      return root
    }
  }, Object.assign({ ids, byId, status: statusSeed, ls: BASE_LS }, arg))
  await p.addScriptTag({ path: process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url)) })
  await p.evaluate(() => window.__mount())
  await p.waitForTimeout(500)
}
async function remount(arg) {
  await page.reload()
  await install(page, arg)
}

try {
  ctx = await browser.newContext({ viewport: { width: 1200, height: 760 }, locale: 'zh-CN', deviceScaleFactor: 1 })
  page = await ctx.newPage()
  await page.addInitScript((h) => { window.__harnessHour = h; Date.prototype.getHours = function () { return h } }, 14)
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { const txt = msg.text(); if (msg.type() === 'error' && /hooks|Rendered fewer|Rendered more/i.test(txt)) hooksErrors.push(txt) })
  page.on('request', (req) => { if (/workspace/i.test(req.url())) workspaceRequests.push(req.url()) })
  await page.goto('http://127.0.0.1:' + PORT + '/')
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ content: ':root{--dsw-alias-card-fill:#1e1e21;--dsw-alias-border-l2:rgba(255,255,255,.12);--dsw-alias-label-secondary:#9aa0a6;--dsw-alias-label-primary:#e6e6e6}' })
  await install(page, { withWorkspaces: true, snapVal: SNAP })

  const snap = () => page.evaluate((forbidden) => {
    const card = document.querySelector('.dsh-pitwall-card')
    const cap = document.querySelector('.dsh-pitwall-standby')
    const head = card ? card.querySelector('.dsh-pitwall-head') : null
    const foot = card ? card.querySelector('.dsh-pitwall-foot') : null
    const seg = (head || foot) ? (head || foot).querySelector('.dsh-pitwall-seg') : null
    const segBtns = seg ? Array.from(seg.querySelectorAll('button')) : []
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const infinite = [...document.querySelectorAll('.dsh-pitwall-card *')].filter((el) => {
      // R257：默认 lite 档保留在跑点主环（::before）+ 中心核（>i，dotcore 无限）——要的「还在动」信号；
      // 这里只数除在跑点之外的无限循环动画（装饰/呼吸类仍不许常驻）。
      if (el.closest && el.closest('.dsh-pitwall-dot[data-run="1"]') !== null) return false
      // R282：状态图标内部（.sico-* / .gl-* / .ne-*）由行 data-iloop 自走循环（R255 设计内），不是装饰常驻
      if (el.closest && el.closest('.dsh-pitwall-dot') !== null) return false
      // R265：窄版补回未读循环层后，lite 档由 CSS display:none 关闭；隐藏节点不产生实际动画，不计入。
      if (el.getClientRects().length === 0) return false
      // R268/R271：提醒脉冲（≤3 行）与鲸鱼循环（≤3 条）是设计内的无限动画，由 meta.mjs 守上限；
      // 这里只放过这两类，其他装饰/呼吸类仍禁止常驻。
      if (el.closest && el.closest('.dsh-pitwall-rowalert, .bio-burst-loop') !== null) return false
      // R276：状态图标（.sico 及其内部层）的常驻动画是设计内动效；run 全行 + 非 run 每类前 3 行由 meta.mjs 守住。
      if (el.closest && el.closest('.dsh-pitwall-sico') !== null) return false
      const a = getComputedStyle(el).animationName
      return a && a !== 'none' && /infinite/.test(getComputedStyle(el).animationIterationCount)
    }).map((el) => ({ cls: String(el.className), phase: (el.closest('.dsh-pitwall-row') || {}).getAttribute ? el.closest('.dsh-pitwall-row').getAttribute('data-phase') : null, an: getComputedStyle(el).animationName, parent: el.parentElement ? String(el.parentElement.className) : '' }))
    const secondary = getComputedStyle(document.documentElement).getPropertyValue('--dsw-alias-label-secondary').trim()
    const probe = document.createElement('span')
    probe.style.color = 'var(--dsw-alias-label-secondary,#8a8f98)'
    document.body.appendChild(probe)
    const secondaryRgb = getComputedStyle(probe).color
    probe.remove()
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const rowOf = (el) => {
      const sub = el.querySelector('.dsh-pitwall-sub')
      const ttlrow = el.querySelector('.dsh-pitwall-ttlrow')
      const ttl = el.querySelector('.dsh-pitwall-ttl')
      const ws = el.querySelector('.dsh-pitwall-wslabel')
      const wcs = ws ? getComputedStyle(ws) : null
      const wrect = ws ? ws.getBoundingClientRect() : null
      const rowrect = el.getBoundingClientRect()
      const ttlrect = ttl ? ttl.getBoundingClientRect() : null
      const subrect = sub ? sub.getBoundingClientRect() : null
      const trrect = ttlrow ? ttlrow.getBoundingClientRect() : null
      const remind = el.querySelector('.dsh-pitwall-remind')
      const remindrect = remind ? remind.getBoundingClientRect() : null
      const whaleVisible = (function () {
        // R282：wait/fail 行右下角白色小鲸鱼——.bio-whale-state 本体 .b-whale 的可见矩形
        const st = el.querySelector('.bio-whale-state')
        if (st === null) return null
        const b = st.querySelector('.b-whale')
        if (b === null) return null
        let r = null
        try { r = b.getBoundingClientRect() } catch (_) { return null }
        if (r === null || r.width === 0 || r.height === 0) return null
        return { left: +r.left.toFixed(1), top: +r.top.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }
      })()
      const subTextOf = (function () {
        // R282：sub 里若有 span 包装，就取那个 span（副行原文一字不改）
        if (sub === null) return null
        const sp = sub.querySelector('.dsh-pitwall-subtxt')
        return sp !== null ? sp.textContent : sub.textContent
      })()
      return {
        id: el.getAttribute('data-rowid'),
        phase: el.getAttribute('data-phase'),
        compact: el.getAttribute('data-compact'),
        h: +el.getBoundingClientRect().height.toFixed(1),
        aria: el.getAttribute('aria-label') || '',
        title: el.getAttribute('title') || '',
        subText: sub ? sub.textContent : null,
        subTxt: subTextOf,
        subRect: subrect ? { left: +subrect.left.toFixed(1), top: +subrect.top.toFixed(1), right: +subrect.right.toFixed(1), bottom: +subrect.bottom.toFixed(1), h: +subrect.height.toFixed(1) } : null,
        ttlrowRect: trrect ? { left: +trrect.left.toFixed(1), top: +trrect.top.toFixed(1), right: +trrect.right.toFixed(1), bottom: +trrect.bottom.toFixed(1) } : null,
        // R283：wait/fail 行标签落标题行时，.ttlrow 用内联 paddingRight 32px 避让右下角小鲸鱼
        ttlrowPadRight: ttlrow ? getComputedStyle(ttlrow).paddingRight : null,
        subKids: sub ? Array.from(sub.children).map((c) => String(c.className)) : [],
        subDisplay: sub ? getComputedStyle(sub).display : null,
        subPadRight: sub ? getComputedStyle(sub).paddingRight : null,
        remindRect: remindrect ? { left: +remindrect.left.toFixed(1), top: +remindrect.top.toFixed(1), right: +remindrect.right.toFixed(1), bottom: +remindrect.bottom.toFixed(1) } : null,
        remindText: remind ? remind.textContent : '',
        whaleRect: whaleVisible,
        ttlText: ttl ? ttl.textContent : '',
        ttlW: ttl ? +ttl.getBoundingClientRect().width.toFixed(1) : -1,
        ttlOverflow: (function () {
          // .ttl 文字是否被省略：clientWidth < scrollWidth 或 text-overflow 生效
          if (ttl === null) return null
          const cs = getComputedStyle(ttl)
          return { clipped: ttl.scrollWidth > ttl.clientWidth + 0.5, textOverflow: cs.textOverflow, scrollW: ttl.scrollWidth, clientW: ttl.clientWidth }
        })(),
        rowRect: { left: +rowrect.left.toFixed(1), top: +rowrect.top.toFixed(1), right: +rowrect.right.toFixed(1), bottom: +rowrect.bottom.toFixed(1) },
        ttlRect: ttlrect ? { left: +ttlrect.left.toFixed(1), top: +ttlrect.top.toFixed(1), right: +ttlrect.right.toFixed(1), bottom: +ttlrect.bottom.toFixed(1) } : null,
        timeText: (el.querySelector('.dsh-pitwall-time') || {}).textContent || '',
        hasSbar: !!el.querySelector('.dsh-pitwall-sbar'),
        hasDot: !!el.querySelector('.dsh-pitwall-dot'),
        hasUnread: !!el.querySelector('.bio-unread'),
        forbidden: forbidden.filter((sel) => !!el.querySelector(sel)),
        ttlrowKids: ttlrow ? Array.from(ttlrow.children).map((c) => String(c.className)) : [],
        ws: ws ? {
          text: ws.textContent, title: ws.getAttribute('title'), pos: ws.getAttribute('data-ws-pos'), wsTag: ws.getAttribute('data-ws-tag'),
          ariaHidden: ws.getAttribute('aria-hidden'), ariaLabel: ws.getAttribute('aria-label'),
          parentCls: ws.parentElement ? String(ws.parentElement.className) : '',
          prevCls: ws.previousElementSibling ? String(ws.previousElementSibling.className) : '',
          fontSize: wcs.fontSize, opacity: wcs.opacity, color: wcs.color,
          borderWidth: wcs.borderTopWidth + '/' + wcs.borderRightWidth + '/' + wcs.borderBottomWidth + '/' + wcs.borderLeftWidth,
          background: wcs.backgroundColor, maxWidth: wcs.maxWidth,
          position: wcs.position, pointerEvents: wcs.pointerEvents, borderRadius: wcs.borderRadius, padding: wcs.padding,
          left: +wrect.left.toFixed(1), top: +wrect.top.toFixed(1), right: +wrect.right.toFixed(1), bottom: +wrect.bottom.toFixed(1),
          width: +wrect.width.toFixed(1), maxH: +wrect.height.toFixed(1),
          overflow: wcs.overflow, textOverflow: wcs.textOverflow,
          whiteSpace: wcs.whiteSpace, flex: wcs.flex, marginLeft: wcs.marginLeft,
          clientW: ws.clientWidth, scrollW: ws.scrollWidth,
        } : null,
      }
    }
    return {
      cap: cap ? cap.textContent.trim() : null,
      mode: card ? card.getAttribute('data-mode') : null,
      ids: rows.map((r) => r.getAttribute('data-rowid')),
      rows: rows.map(rowOf),
      hasHead: !!head,
      segVisible: segBtns.filter((b) => b.getClientRects().length > 0).map((b) => ({ text: b.textContent.trim(), toggle: b.getAttribute('data-scope-toggle') })),
      status: foot && foot.querySelector('[data-r241-status="1"]') ? foot.querySelector('[data-r241-status="1"]').textContent.replace(/\s+/g, '').trim() : null,
      rules, infinite, secondary, secondaryRgb,
    }
  }, FORBIDDEN)
  const unit = () => page.evaluate((fixtures) => {
    const T = window.__spec.factory((id) => id === 'react' ? React : undefined).__test
    return {
      sameIdentical: typeof T.sameWorkspaces === 'function' ? T.sameWorkspaces(fixtures.snap, JSON.parse(JSON.stringify(fixtures.snap))) : null,
      sameRenamed: typeof T.sameWorkspaces === 'function' ? T.sameWorkspaces(fixtures.snap, fixtures.renamed) : null,
      nameLong: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.snap, 'W_WAIT') : null,
      nameShort: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.snap, 'A_RUN') : null,
      nameMissing: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.snap, 'A_ORPHAN', 'D:/r243/A_ORPHAN') : null,
      nameNullSnap: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(null, 'A_RUN') : null,
      nameFallback: typeof T.workspaceNameOf === 'function' ? T.workspaceNameOf(fixtures.noIds, 'A_RUN', 'D:/r243/A_RUN/sub') : null,
      shortLong: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel(fixtures.longName) : null,
      shortShort: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel('者海') : null,
      // R282：英文放宽 + 中文仍 6 字；判定纯函数 top/sub 口径
      shortEn: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel(fixtures.enName) : null,
      shortEn10: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel('abcdefghij') : null,
      shortEn11: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel('abcdefghijk') : null,
      shortBlank: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel('   ') : null,
      shortNull: typeof T.shortWorkspaceLabel === 'function' ? T.shortWorkspaceLabel(null) : null,
      // 生产口径：标签字体要按「内联权重 500 + 100」量，与 client.js 里 wsLabelFontBold 一致；否则会低估算出 risky 的 top
      posTop: typeof T.workspaceLabelPosOf === 'function' ? T.workspaceLabelPosOf({ title: fixtures.topTitle, label: '者海', titleFont: '600 13px system-ui, "Segoe UI", sans-serif', labelFont: '600 8.5px system-ui, "Segoe UI", sans-serif', hasRemind: false }) : null,
      posLong: typeof T.workspaceLabelPosOf === 'function' ? T.workspaceLabelPosOf({ title: fixtures.longTitle, label: '曲靖变电运行…', titleFont: '600 13px system-ui, "Segoe UI", sans-serif', labelFont: '600 8.5px system-ui, "Segoe UI", sans-serif', hasRemind: false }) : null,
      posRemind: typeof T.workspaceLabelPosOf === 'function' ? T.workspaceLabelPosOf({ title: fixtures.topRemindTitle, label: '者海', titleFont: '600 13px system-ui, "Segoe UI", sans-serif', labelFont: '600 8.5px system-ui, "Segoe UI", sans-serif', hasRemind: true }) : null,
      posNoLabel: typeof T.workspaceLabelPosOf === 'function' ? T.workspaceLabelPosOf({ title: fixtures.topTitle, label: '' }) : null,
      // R283：subEmpty=true（副行没有文字）时必须一律给 top，哪怕标题行余量是负的；
      // 同时旧口径（不传 subEmpty）必须一字不变——原来判 sub 的长标题这里仍是 sub。
      posLongSubEmpty: typeof T.workspaceLabelPosOf === 'function' ? T.workspaceLabelPosOf({ title: fixtures.longTitle, label: '曲靖变电运行…', titleFont: '600 13px system-ui, "Segoe UI", sans-serif', labelFont: '600 8.5px system-ui, "Segoe UI", sans-serif', hasRemind: false, subEmpty: true }) : null,
      posTopSubEmpty: typeof T.workspaceLabelPosOf === 'function' ? T.workspaceLabelPosOf({ title: fixtures.topTitle, label: '者海', titleFont: '600 13px system-ui, "Segoe UI", sans-serif', labelFont: '600 8.5px system-ui, "Segoe UI", sans-serif', hasRemind: false, subEmpty: true }) : null,
      posRemindSubEmpty: typeof T.workspaceLabelPosOf === 'function' ? T.workspaceLabelPosOf({ title: fixtures.topRemindTitle, label: '者海', titleFont: '600 13px system-ui, "Segoe UI", sans-serif', labelFont: '600 8.5px system-ui, "Segoe UI", sans-serif', hasRemind: true, subEmpty: true }) : null,
      measureCjk: typeof T.measureTextPx === 'function' ? T.measureTextPx('车辆台账核对', '600 13px system-ui, "Segoe UI", sans-serif') : null,
      measureAscii: typeof T.measureTextPx === 'function' ? T.measureTextPx('abcdef', '600 13px system-ui, "Segoe UI", sans-serif') : null,
      rowTextW: typeof T.WS_LABEL_ROW_TEXT_W === 'number' ? T.WS_LABEL_ROW_TEXT_W : null,
      safeGap: typeof T.WS_LABEL_SAFE_GAP === 'number' ? T.WS_LABEL_SAFE_GAP : null,
    }
  }, { snap: SNAP, renamed: SNAP_RENAMED, noIds: NO_SESSION_IDS, longName: LONG_NAME, enName: EN_NAME, topTitle: TOP_TITLE, longTitle: '协调四季度安全大检查排期确认', topRemindTitle: TOP_REMIND_TITLE }).catch(() => null)

  fs.mkdirSync(SHOT_DIR, { recursive: true })
  let s = await snap()
  const byRow = Object.fromEntries(s.rows.map((r) => [r.id, r]))
  const aIds = ['W_WAIT', 'A_FAIL', 'A_RUN', 'A_DONE']
  const bIds = ['B_12', 'B_59']

  // R282：重叠面积工具——标签矩形与标题矩形重叠的像素面积（要求为 0）
  const overlapArea = (a, b) => {
    if (!a || !b) return -1
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    return w > 0 && h > 0 ? +(w * h).toFixed(2) : 0
  }
  const insideParent = (r, p) => !!r && !!p && r.left >= p.left - 0.5 && r.right <= p.right + 0.5 && r.top >= p.top - 0.5 && r.bottom <= p.bottom + 0.5
  // R282：sub 摆法的副行文字不变量——标签在 .sub 里时，.sub 的文字内容原样 = 原文 + 短标签（不丢字、不加戏）
  const SUB_INVARIANT_OK = (r) => {
    if (!r || !r.ws) return false
    if (r.ws.pos !== 'sub') return true
    return typeof r.subText === 'string' && typeof r.subTxt === 'string' && r.subText === r.subTxt + r.ws.text
  }
  // R282：sub 摆法的「靠右贴齐」判据。wait/fail 行 .sub 带 paddingRight:32px 避让小鲸鱼，
  // 标签是盒内最后一项 → 右缘落在 padding 内侧（sub.right - paddingRight），不是容器外缘。
  // 因此允许的右缘 = 容器右缘减掉 paddingRight；其余行 paddingRight 为 0，等价贴齐容器右缘。
  const barRight = (r) => (r && r.subRect ? r.subRect.right - (parseFloat(r.subPadRight) || 0) : null)
  const flushRight = (r) => !!r && !!r.ws && barRight(r) !== null && Math.abs(r.ws.right - barRight(r)) <= 2.5
  check('1 A 层四类行都出现 .dsh-pitwall-wslabel（R282 方案 A：不再 absolute——position=static、保留 data-ws-tag、按 data-ws-pos 挂父容器）',
    aIds.every((id) => !!(byRow[id] && byRow[id].ws) && byRow[id].ws.position === 'static'
      && byRow[id].ws.wsTag === '1'
      && ((byRow[id].ws.pos === 'top' && byRow[id].ws.parentCls === 'dsh-pitwall-ttlrow' && byRow[id].ws.prevCls === 'dsh-pitwall-ttl')
        || (byRow[id].ws.pos === 'sub' && byRow[id].ws.parentCls === 'dsh-pitwall-sub'))),
    JSON.stringify(aIds.map((id) => byRow[id] && byRow[id].ws && { pos: byRow[id].ws.pos, parent: byRow[id].ws.parentCls, prev: byRow[id].ws.prevCls, st: byRow[id].ws.position })))
  const wStyle = byRow.A_RUN && byRow.A_RUN.ws
  check('2 微标 computed 实测：8.5px / opacity .92 / 工作区染色非灰 / 无边框 / 同色淡底 / maxWidth 84px 且宽度 ≤84.5px / 圆角 4px',
    !!wStyle && wStyle.fontSize === '8.5px' && Math.abs(Number(wStyle.opacity) - 0.92) < 0.001
      && wStyle.color !== s.secondaryRgb && /^0px(\/0px){3}$/.test(wStyle.borderWidth)
      && wStyle.background !== 'rgba(0, 0, 0, 0)' && wStyle.background !== 'transparent'
      && wStyle.maxWidth === '84px' && wStyle.width <= 84.5 && wStyle.maxH <= 16
      && wStyle.borderRadius === '4px',
    JSON.stringify(wStyle && { fontSize: wStyle.fontSize, opacity: wStyle.opacity, color: wStyle.color, secondary: s.secondaryRgb, border: wStyle.borderWidth, bg: wStyle.background, maxWidth: wStyle.maxWidth, width: wStyle.width, maxH: wStyle.maxH, radius: wStyle.borderRadius }))
  check('3 微标无按钮感：nowrap/ellipsis/pointer-events none/无 aria-hidden 与 aria-label；且 top/sub 两类行标签与标题 .ttl 矩形重叠面积均为 0、不出行界',
    (() => { try { return !!wStyle && wStyle.whiteSpace === 'nowrap' && wStyle.textOverflow === 'ellipsis'
      && wStyle.overflow === 'hidden' && wStyle.pointerEvents === 'none'
      && wStyle.ariaHidden === null && wStyle.ariaLabel === null
      && ['W_WAIT', 'A_DONE', 'TOP_RUN', 'LONG_TOP'].every((id) => {
        const r = byRow[id]
        if (!r || !r.ws || !r.ttlRect) return false
        return overlapArea(r.ws, r.ttlRect) === 0
          && r.ws.left >= r.rowRect.left && r.ws.right <= r.rowRect.right
          && r.ws.top >= r.rowRect.top && r.ws.bottom <= r.rowRect.bottom
      }) } catch (e) { return 'ERR:' + String(e && e.message) } })(),
    JSON.stringify(['W_WAIT', 'A_DONE', 'TOP_RUN', 'LONG_TOP'].map((id) => {
      const r = byRow[id]
      return { id, pos: r && r.ws && r.ws.pos, overlapTtl: r && r.ws ? overlapArea(r.ws, r.ttlRect) : -1 }
    })))
  check('4 短工作区名原样显示不截断', !!byRow.A_RUN.ws && byRow.A_RUN.ws.text === SHORT_NAME && !byRow.A_RUN.ws.text.includes('…'), byRow.A_RUN.ws && byRow.A_RUN.ws.text)
  const longWs = byRow.W_WAIT.ws
  check('5 中文长工作区名（>6 字）截断为 6 字 + …，微标宽度 ≤84.5px',
    !!longWs && longWs.text === Array.from(LONG_NAME).slice(0, 6).join('') + '…' && longWs.width <= 84.5,
    JSON.stringify(longWs && { text: longWs.text, width: longWs.width, clientW: longWs.clientW, scrollW: longWs.scrollW }))
  // R282 新增场景 5：英文放宽到 10 字符；中文仍 6 字
  const enWs = byRow.EN_RUN && byRow.EN_RUN.ws
  check('5b 英文工作区名 dsh-magpie-monitor 的微标文本为 dsh-magpie…、宽度 ≤84.5px；中文 7 字名截成 6 字 + …',
    !!enWs && enWs.text === 'dsh-magpie…' && enWs.width <= 84.5
      && !!longWs && longWs.text.length === 7 && longWs.text.endsWith('…'),
    JSON.stringify(enWs && { text: enWs.text, width: enWs.width, pad: enWs.padding }))
  check('6 长名 hover title 给完整名，行 aria-label 含完整名且只念一次，行 hover title 也含完整名',
    !!longWs && longWs.title === LONG_NAME
      && (byRow.W_WAIT.aria.split(LONG_NAME).length - 1) === 1
      && byRow.W_WAIT.title.includes(LONG_NAME),
    JSON.stringify(longWs && { title: longWs.title, aria: byRow.W_WAIT.aria, rowTitle: byRow.W_WAIT.title }))
  check('7 B 层 1 小时内紧凑行无工作区名微标（点 + 标题 + 相对时间纯粹）',
    bIds.every((id) => byRow[id] && byRow[id].ws === null && byRow[id].compact === '1' && byRow[id].timeText !== ''),
    JSON.stringify(bIds.map((id) => byRow[id] && { id, ws: byRow[id].ws, compact: byRow[id].compact, time: byRow[id].timeText })))
  check('8 无所属工作区的 A 层运行行不显示微标、不留空占位、不挤标题',
    !!byRow.A_ORPHAN && byRow.A_ORPHAN.ws === null
      && byRow.A_ORPHAN.ttlrowKids.length === 1 && byRow.A_ORPHAN.ttlrowKids[0] === 'dsh-pitwall-ttl'
      && byRow.A_ORPHAN.ttlW >= byRow.A_RUN.ttlW,
    JSON.stringify({ orphan: byRow.A_ORPHAN && { ws: byRow.A_ORPHAN.ws, kids: byRow.A_ORPHAN.ttlrowKids, ttlW: byRow.A_ORPHAN.ttlW }, runTtlW: byRow.A_RUN.ttlW }))
  check('9 数据全取自已订阅快照，0 额外 workspace 网络请求', workspaceRequests.length === 0, JSON.stringify(workspaceRequests))
  await page.screenshot({ path: path.join(SHOT_DIR, '01-compact-ab-wslabel.png') })

  // 工作区名变更（同一 workspaceId、不同 title）→ 微标刷新，验证 sameWorkspaces 补了 title 比较
  await page.evaluate((next) => window.__setWorkspaces(next), SNAP_RENAMED)
  await page.waitForTimeout(350)
  s = await snap()
  const renamedRun = s.rows.find((r) => r.id === 'A_RUN')
  check('10 同一 workspaceId 改 title 后微标立刻刷新（sameWorkspaces 比较 title；中文 7 字仍截 6 字 + …）',
    !!renamedRun && !!renamedRun.ws && renamedRun.ws.text === Array.from(RENAMED).slice(0, 6).join('') + '…'
      && renamedRun.ws.title === RENAMED && renamedRun.aria.includes(RENAMED),
    JSON.stringify(renamedRun && renamedRun.ws && { text: renamedRun.ws.text, title: renamedRun.ws.title }))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-renamed.png') })

  // 空快照 / 异常结构 / 不传 useWorkspaces
  for (const bad of [{ items: [] }, {}, null, 42]) {
    await page.evaluate((v) => window.__setWorkspaces(v), bad)
    await page.waitForTimeout(180)
    s = await snap()
    const label = bad === null ? 'null' : typeof bad === 'number' ? '42' : JSON.stringify(bad)
    check('11 快照=' + label + ' 时无微标、无空白占位、不白屏',
      s.mode === 'compact' && s.rows.length === ids.length && s.rows.every((r) => r.ws === null && r.ttlrowKids.length <= 2),
      JSON.stringify({ mode: s.mode, rows: s.rows.length, wsCount: s.rows.filter((r) => r.ws !== null).length }))
  }
  await page.evaluate((v) => window.__setWorkspaces(v), SNAP)
  await page.waitForTimeout(300)

  await remount({ withWorkspaces: false })
  s = await snap()
  check('12 不传 useWorkspaces prop 时无微标、不报错、行高不变',
    s.mode === 'compact' && s.rows.every((r) => r.ws === null) && pageErrors.length === 0,
    JSON.stringify({ mode: s.mode, wsCount: s.rows.filter((r) => r.ws !== null).length, errors: pageErrors.length }))

  // 纯函数边界
  await remount({ withWorkspaces: true, snapVal: SNAP })
  const u = await unit()
  check('13 纯函数 sameWorkspaces：相同内容 true、仅改 title 变 false', u && u.sameIdentical === true && u.sameRenamed === false, JSON.stringify(u))
  check('14 纯函数 workspaceNameOf：sessionIds 反查、查不到/空快照 null、无 sessionIds 按 cwd 回退',
    u && u.nameLong === LONG_NAME && u.nameShort === SHORT_NAME && u.nameMissing === null && u.nameNullSnap === null && u.nameFallback === '目录回退',
    JSON.stringify(u))
  check('15 纯函数 shortWorkspaceLabel：中文 >6 字截 6+…、英文 ≤10 字符原样 / >10 截 10+…、空串与非法入参返回空',
    u && u.shortLong === Array.from(LONG_NAME).slice(0, 6).join('') + '…' && u.shortShort === SHORT_NAME
      && u.shortEn === 'dsh-magpie…' && u.shortEn10 === 'abcdefghij' && u.shortEn11 === 'abcdefghij…'
      && u.shortBlank === '' && u.shortNull === '',
    JSON.stringify(u && { long: u.shortLong, en: u.shortEn, en10: u.shortEn10, en11: u.shortEn11, blank: u.shortBlank, nil: u.shortNull }))

  s = await snap()
  const byRow2 = Object.fromEntries(s.rows.map((r) => [r.id, r]))
  check('16 A 层介入理由副行、R239 元素清单与行高不受影响（不新增一行、不撑高）',
    aIds.every((id) => byRow2[id] && byRow2[id].h < 46 && byRow2[id].hasSbar && byRow2[id].hasDot
      && byRow2[id].subDisplay !== 'none' && byRow2[id].forbidden.length === 0 && !byRow2[id].timeText)
      && byRow2.W_WAIT.subTxt.includes('待批准') && byRow2.A_FAIL.subTxt.includes('TOOL_TIMEOUT')
      && byRow2.A_RUN.subTxt.includes('整理测试清单') && byRow2.A_DONE.hasUnread
      && (byRow2.A_DONE.subTxt === '' || byRow2.A_DONE.subTxt === null),
    JSON.stringify(aIds.map((id) => byRow2[id] && { id, h: byRow2[id].h, sub: byRow2[id].subTxt, forbidden: byRow2[id].forbidden.length })))
  check('17 B 层真·单行紧凑行高 <24px、无副行内容',
    bIds.every((id) => byRow2[id] && byRow2[id].h < 24 && byRow2[id].subDisplay === 'none'
      && (byRow2[id].subText === '' || byRow2[id].subText === null)),
    JSON.stringify(bIds.map((id) => byRow2[id] && { id, h: byRow2[id].h, sub: byRow2[id].subText })))
  check('18 R240 无表头、R241 细底栏「全/本」微标与状态计数不受影响',
    s.hasHead === false && s.segVisible.length === 1 && s.segVisible[0].toggle === '1' && s.status !== null,
    JSON.stringify({ hasHead: s.hasHead, seg: s.segVisible, status: s.status }))
  // ===== R282 方案 A「哪空放哪」场景断言 =====
  // 5a 短标题（车辆台账核对）+ 短工作区名（者海）→ top：贴标题行尾、标题文字完整不省略
  const topRow = byRow2.LONG_TOP
  check('21 方案A场景1：短标题行（车辆台账核对 + 者海）落 data-ws-pos="top"，标签贴在 .ttlrow 末尾靠右、与整行右缘贴齐，.ttl 完整无省略且不重叠',
    !!topRow && !!topRow.ws && topRow.ws.pos === 'top' && topRow.ws.parentCls === 'dsh-pitwall-ttlrow'
      && topRow.ttlrowKids.length === 2 && topRow.ttlrowKids[1] === 'dsh-pitwall-wslabel'
      && topRow.ttlOverflow && topRow.ttlOverflow.clipped === false
      && overlapArea(topRow.ws, topRow.ttlRect) === 0
      && Math.abs(topRow.ws.right - topRow.subRect.right) <= 2.5
      && insideParent(topRow.ws, insideParent(topRow.ws, topRow.ttlrowRect) ? topRow.ttlrowRect : topRow.subRect),
    JSON.stringify(topRow && { pos: topRow.ws && topRow.ws.pos, kids: topRow.ttlrowKids, clipped: topRow.ttlOverflow, wsR: topRow.ws && topRow.ws.right, subR: topRow.subRect && topRow.subRect.right, ttlrowRect: topRow.ttlrowRect, ttlrowR: topRow.ttlrowRect && topRow.ttlrowRect.right, overlap: overlapArea(topRow.ws, topRow.ttlRect) }))
  const topRun = byRow2.TOP_RUN
  check('22 方案A场景1b：运行态短标题行（车辆台账核对 + 者海）同样落 top，标签与标题不重叠、标题不省略',
    !!topRun && !!topRun.ws && topRun.ws.pos === 'top' && topRun.ttlOverflow && topRun.ttlOverflow.clipped === false
      && overlapArea(topRun.ws, topRun.ttlRect) === 0 && Math.abs(topRun.ws.right - topRun.subRect.right) <= 2.5,
    JSON.stringify(topRun && { pos: topRun.ws && topRun.ws.pos, clipped: topRun.ttlOverflow, overlap: overlapArea(topRun.ws, topRun.ttlRect) }))
  // 5b 长标题 + 副行 → sub：标签在 .sub 内右端，副行文字在独立 span 里（原样、不变空、不加戏）
  const longRow = byRow2.W_WAIT
  check('23 方案A场景2：长标题行（协调四季度安全大检查排期确认）落 data-ws-pos="sub"，标签在 .sub 内右端（wait 行按 paddingRight 32px 避让后贴齐内侧右缘）、副行文字原样保留在可收缩 span 内、标签订阅矩形与标题不重叠',
    !!longRow && !!longRow.ws && longRow.ws.pos === 'sub' && longRow.ws.parentCls === 'dsh-pitwall-sub'
      && longRow.subDisplay === 'flex' && longRow.subKids.length === 2
      && longRow.subKids[0] === 'dsh-pitwall-subtxt' && longRow.subKids[1] === 'dsh-pitwall-wslabel'
      && SUB_INVARIANT_OK(longRow) && longRow.subTxt.includes('待批准')
      && insideParent(longRow.ws, longRow.subRect) && overlapArea(longRow.ws, longRow.ttlRect) === 0
      && flushRight(longRow)
      && longRow.ws.left >= longRow.subRect.left && longRow.ws.width <= 84.5
      && overlapArea(longRow.ws, longRow.subRect) > 10, // 标签确实落在副行盒子里（面积必须 > 10px²）
    JSON.stringify(longRow && { pos: longRow.ws && longRow.ws.pos, parent: longRow.ws && longRow.ws.parentCls, kids: longRow.subKids, subTxt: longRow.subTxt, subText: longRow.subText, subDisplay: longRow.subDisplay, wsL: longRow.ws && longRow.ws.left, wsR: longRow.ws && longRow.ws.right, subL: longRow.subRect && longRow.subRect.left, subR: longRow.subRect && longRow.subRect.right, barR: barRight(longRow), padR: longRow.subPadRight, inv: SUB_INVARIANT_OK(longRow), ovSub: overlapArea(longRow.ws, longRow.subRect), ovTtl: overlapArea(longRow.ws, longRow.ttlRect) }))
  // R283（先生拍板「优先保行高」）：已完成长标题行（A_DONE）副行为空 → 必须锁在标题行，
  // 绝不能为了给标签落脚把空副行撑起来（那会把 31px 抬到 44px）。标题挤不下就让 .ttl 自己省略。
  const longRowDone = byRow2.A_DONE
  check('24 方案A场景2b（R283 反向）：已完成长标题行（A_DONE）副行为空 → 落 data-ws-pos="top"，标签在 .ttlrow 内、排 .ttl 之后，标题以省略号自然缩短（scrollWidth > clientWidth），副行仍为空（无假文案），行高保持未读 done 紧凑高度（<33px），标签与标题零重叠',
    !!longRowDone && !!longRowDone.ws && longRowDone.ws.pos === 'top' && longRowDone.ws.parentCls === 'dsh-pitwall-ttlrow'
      && longRowDone.ws.prevCls === 'dsh-pitwall-ttl'
      && longRowDone.ttlrowKids.length >= 2
      && longRowDone.ttlrowKids[longRowDone.ttlrowKids.length - 1] === 'dsh-pitwall-wslabel'
      && longRowDone.ttlrowKids[longRowDone.ttlrowKids.indexOf('dsh-pitwall-ttl') + 1] === 'dsh-pitwall-wslabel'
      && longRowDone.ttlOverflow && longRowDone.ttlOverflow.clipped === true
      && longRowDone.ttlOverflow.textOverflow === 'ellipsis' && longRowDone.ttlOverflow.scrollW > longRowDone.ttlOverflow.clientW
      && longRowDone.subKids.length === 0 && longRowDone.subTxt === '' && longRowDone.subText === ''
      && !/已完成|核对台账|完成|检查|待办|总结/.test(String(longRowDone.subText || ''))
      && longRowDone.h < 33
      && overlapArea(longRowDone.ws, longRowDone.ttlRect) === 0,
    JSON.stringify(longRowDone && { pos: longRowDone.ws && longRowDone.ws.pos, parent: longRowDone.ws && longRowDone.ws.parentCls, kids: longRowDone.ttlrowKids, ov: longRowDone.ttlOverflow, ttlText: longRowDone.ttlText, subTxt: JSON.stringify(longRowDone.subTxt), sub: JSON.stringify(longRowDone.subText), h: longRowDone.h, ovTtl: overlapArea(longRowDone.ws, longRowDone.ttlRect) }))
  // 5c 提醒胶囊「新」：短标题 → top；长标题 → sub；两种都不重叠
  const remindTop = byRow2.REM_TOP
  const remindWait = byRow2.W_WAIT
  check('25 方案A场景3：带「新」提醒胶囊时——短标题行（月度总结）余量够 → top 且不与提醒胶囊/标题重叠；长标题行 → sub 且与标题/胶囊不重叠',
    !!remindTop && !!remindTop.ws && remindTop.ws.pos === 'top' && remindTop.remindText === REMIND_TITLE
      && remindTop.ttlOverflow && remindTop.ttlOverflow.clipped === false
      && overlapArea(remindTop.ws, remindTop.ttlRect) === 0 && overlapArea(remindTop.ws, remindTop.remindRect) === 0
      && !!remindWait && remindWait.remindRect !== null && remindWait.ws.pos === 'sub'
      && overlapArea(remindWait.ws, remindWait.ttlRect) === 0 && overlapArea(remindWait.ws, remindWait.remindRect) === 0,
    JSON.stringify({ top: remindTop && { pos: remindTop.ws && remindTop.ws.pos, remind: remindTop.remindText, ovTtl: overlapArea(remindTop.ws, remindTop.ttlRect), ovRemind: overlapArea(remindTop.ws, remindTop.remindRect) }, wait: remindWait && { pos: remindWait.ws && remindWait.ws.pos, ovTtl: overlapArea(remindWait.ws, remindWait.ttlRect), ovRemind: overlapArea(remindWait.ws, remindWait.remindRect) } }))
  // 5d wait/fail 行标签避让小鲸鱼
  const whaleRows = ['W_WAIT', 'A_FAIL']
  check('26 方案A场景4：wait/fail 行落 sub 时标签右缘与小鲸鱼（.bio-whale-state 本体可见矩形）无重叠，且 .sub 让出 paddingRight 32px',
    whaleRows.every((id) => {
      const r = byRow2[id]
      if (!r || !r.ws) return false
      if (r.ws.pos !== 'sub') return false
      if (r.whaleRect === null) return false
      return overlapArea(r.ws, r.whaleRect) === 0 && r.ws.right <= r.whaleRect.left - 1.5
        && r.subPadRight === '32px'
    }),
    JSON.stringify(whaleRows.map((id) => {
      const r = byRow2[id]
      return { id, pos: r && r.ws && r.ws.pos, wsR: r && r.ws && r.ws.right, whale: r && r.whaleRect, padR: r && r.subPadRight, ov: r && r.ws ? overlapArea(r.ws, r.whaleRect) : -1 }
    })))
  // 26b（R283）：wait/fail 行标签落「标题行」时必须与小鲸鱼可见矩形零重叠（产品内联避让 = .ttlrow paddingRight 32px）。
  // 为什么合成：真实数据里 wait 行副行永远有字（baseTag 缺省给「待处理/待批准」等，waitAgeLabel <10 分钟才返回空串），
  // 「wait + 空副行」不可构造；而这条避让只跟几何有关（标签落在标题行右端 vs 右下角小鲸鱼），
  // 所以把标签按产品同款内联样式（wsLabelSkin + wsLabelStyle：flex:none / marginLeft:auto / maxWidth 84px）
  // 临时挂进真实 wait/fail 行的真实 .ttlrow，再用 getBoundingClientRect 实测；测完立刻摘掉合成节点，不污染其它断言。
  const whaleProbe = await page.evaluate(() => {
    const out = {}
    const mk = (id, pad) => {
      const row = document.querySelector('.dsh-pitwall-body .dsh-pitwall-row[data-rowid="' + id + '"]')
      const ttlrow = row ? row.querySelector('.dsh-pitwall-ttlrow') : null
      const sub = row ? row.querySelector('.dsh-pitwall-sub') : null
      const st = row ? row.querySelector('.bio-whale-state') : null
      const bw = st ? st.querySelector('.b-whale') : null
      if (ttlrow === null || bw === null) return { ok: false, why: 'no ttlrow/whale' }
      if (pad !== null) ttlrow.style.paddingRight = pad
      const label = document.createElement('span')
      label.className = 'dsh-pitwall-wslabel'
      label.setAttribute('data-ws-tag', '1')
      label.setAttribute('data-ws-pos', 'top')
      label.style.position = 'static'
      label.style.flex = 'none'
      label.style.marginLeft = 'auto'
      label.style.fontSize = '8.5px'
      label.style.lineHeight = '11px'
      label.style.fontWeight = '500'
      label.style.letterSpacing = '.02em'
      label.style.color = 'rgb(200,170,190)'
      label.style.background = 'rgb(70,50,60)'
      label.style.opacity = '.92'
      label.style.border = '0'
      label.style.borderRadius = '4px'
      label.style.padding = '1px 4px'
      label.style.whiteSpace = 'nowrap'
      label.style.overflow = 'hidden'
      label.style.textOverflow = 'ellipsis'
      label.style.maxWidth = '84px'
      label.style.pointerEvents = 'none'
      label.textContent = '者海'
      ttlrow.appendChild(label)
      const labelR = label.getBoundingClientRect()
      const whaleR = bw.getBoundingClientRect()
      const ttlEl = ttlrow.querySelector('.dsh-pitwall-ttl')
      const ttlR = ttlEl ? ttlEl.getBoundingClientRect() : null
      const rowH = row.getBoundingClientRect().height
      const subText = sub ? sub.textContent : null
      // 记录完就把合成节点撤掉，别污染后面的断言
      ttlrow.removeChild(label)
      if (pad !== null) ttlrow.style.paddingRight = ''
      return {
        ok: true,
        label: { left: +labelR.left.toFixed(1), top: +labelR.top.toFixed(1), right: +labelR.right.toFixed(1), bottom: +labelR.bottom.toFixed(1) },
        whale: { left: +whaleR.left.toFixed(1), top: +whaleR.top.toFixed(1), right: +whaleR.right.toFixed(1), bottom: +whaleR.bottom.toFixed(1) },
        ttlRight: ttlR ? +ttlR.right.toFixed(1) : null,
        rowH: +rowH.toFixed(1),
        subText,
        pos: label.getAttribute('data-ws-pos'),
      }
    }
    out.wait = mk('W_WAIT', '32px')            // wait 态鲸鱼上抬 13px，最容易压标签
    out.fail = mk('A_FAIL', '32px')            // fail 态鲸鱼翻转落水
    out.noPad = mk('W_WAIT', null)             // 对照组：不给 padding 时标签会压进鲸鱼矩形（证明避让必需）
    return out
  })
  const whaleClear = (r) => !!r && r.ok === true && overlapArea(r.label, r.whale) === 0 && r.label.right <= r.whale.left - 1.5
  check('26b（R283）wait/fail 行标签落标题行（data-ws-pos="top"、产品同款内联样式）时，.ttlrow 内联 paddingRight 32px 提供避让：标签矩形与小鲸鱼可见矩形零重叠，且行高仍为 44px；对照组不给 padding 时标签会压进鲸鱼矩形（overlap>0），证明这 32px 是必需的',
    whaleClear(whaleProbe.wait) && whaleClear(whaleProbe.fail)
      && whaleProbe.wait.rowH === 44 && whaleProbe.fail.rowH === 44
      && !!whaleProbe.noPad && whaleProbe.noPad.ok === true
      && overlapArea(whaleProbe.noPad.label, whaleProbe.noPad.whale) > 0,
    JSON.stringify(whaleProbe))
  // 5e 纯函数口径：measureTextPx / workspaceLabelPosOf（R283 追加 subEmpty 入参）
  check('27 纯函数 measureTextPx 与 workspaceLabelPosOf：短标题判 top、长标题判 sub、带「新」胶囊的短标题仍判 top（余量 74px）、无标签判 sub；R283 subEmpty=true 时无论余量正负一律 top（长标题余量为负仍给 top，短标题与带胶囊的一致给 top），旧口径不传 subEmpty 行为不变；行宽常量 202 / 安全余量 14',
    u && typeof u.measureCjk === 'number' && u.measureCjk > 40 && u.measureCjk < 120
      && typeof u.measureAscii === 'number' && u.measureAscii > 20 && u.measureAscii < 80
      && u.posTop && u.posTop.pos === 'top'
      && u.posLong && u.posLong.pos === 'sub' && u.posLong.room < 0
      && u.posRemind && u.posRemind.pos === 'top'
      && u.posNoLabel && u.posNoLabel.pos === 'sub'
      && u.posLongSubEmpty && u.posLongSubEmpty.pos === 'top' && u.posLongSubEmpty.room < 0
      && u.posTopSubEmpty && u.posTopSubEmpty.pos === 'top'
      && u.posRemindSubEmpty && u.posRemindSubEmpty.pos === 'top'
      && u.rowTextW === 202 && u.safeGap === 14,
    JSON.stringify(u && { cjk: u.measureCjk, ascii: u.measureAscii, top: u.posTop && u.posTop.pos, long: u.posLong && u.posLong.pos, longRoom: u.posLong && +u.posLong.room.toFixed(1), remind: u.posRemind && u.posRemind.pos, noLabel: u.posNoLabel && u.posNoLabel.pos, longEmpty: u.posLongSubEmpty && u.posLongSubEmpty.pos, longEmptyRoom: u.posLongSubEmpty && +u.posLongSubEmpty.room.toFixed(1), topEmpty: u.posTopSubEmpty && u.posTopSubEmpty.pos, remindEmpty: u.posRemindSubEmpty && u.posRemindSubEmpty.pos, w: u.rowTextW, gap: u.safeGap }))
  // ===== R283 真机效果图（正式看板）=====
  // 看板上「已完成未读 + 长标题 + 无副行」的真实行就是 A_DONE：单行 31px、标签在标题行右端、标题以省略号收尾。
  // 截图保留不删，方便先生对照：对照组 A_RUN（有副行文字的 run 行）行高 44px，标签仍落副行。
  try { fs.mkdirSync(path.dirname(REAL_BOARD_SHOT), { recursive: true }) } catch (_) {}
  await page.screenshot({ path: REAL_BOARD_SHOT })
  await page.screenshot({ path: path.join(SHOT_DIR, '03-r282-plan-a.png') })
  console.log('R283 正式实现效果图：' + REAL_BOARD_SHOT)

  await page.evaluate(() => window.__set([]))
  await page.waitForTimeout(300)
  s = await snap()
  check('19 R237/R242 待机胶囊在空任务时出现、有任务时消失', s.cap !== null && s.mode === null, JSON.stringify({ cap: s.cap, mode: s.mode }))
  await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(arg.status)), { ids, byId, status: statusSeed })
  await page.waitForTimeout(300)
  s = await snap()
  check('20 CSS 规则数 998（R301 拖动期暂停动画 +1；本组仍零新增规则）、0 pageerror、0 hooks 报错、无多余无限循环动画（在跑点主环/核心、提醒脉冲、鲸鱼循环除外）',
    s.rules === 998 && pageErrors.length === 0 && hooksErrors.length === 0 && s.infinite.length === 0,
    JSON.stringify({ rules: s.rules, pageErrors, hooksErrors, infinite: s.infinite }))
} catch (err) {
  check('浏览器场景不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}

console.log('\n合计 ' + passed + ' 过 / ' + failed + ' 失败（共 ' + (passed + failed) + ' 条）')
process.exit(failed === 0 ? 0 : 1)
