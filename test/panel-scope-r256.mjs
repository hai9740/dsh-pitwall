// R256 — 浮层只在对话主视图显示；插件页 / 设置页等 MainPanel 必须完全不渲染（否则盖住页面）
//
// 先生原话：「插件窗口在非对话界面不应该显示，比如说插件页面不应该显示，反而产生了遮挡」
//
// 机理：DSH 0.4 的 layout 用 `activePanelId: string | null` 表示主视图 ——
//   · null   = 会话/对话视图（DocumentTitle 也拿这个判「显示会话标题」）
//   · 非 null = 插件页、设置页、用量页等 MainPanel
// 插件的 `shell.overlay` 槽位是常驻的，不区分主视图，所以切到插件页时浮层还挂着、把页面盖住。
// 修复：PitwallOverlay 里读 activePanelId，非 null 直接 return null（连容器都不创建）。
// 兼容：老宿主 / 测试桩只给 `activePanel`（会话 id）、没有 `activePanelId`，此时按对话视图处理。
//
// 反假对照（手工）：把 client.js 里那段 guard 删掉（或改成永远 null）后本组必须红。
// @browser-group
import { startServer, launch, openBoard } from './harness.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PORT = 9497
const HERE = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(HERE, '..', 'client.js'), 'utf8')

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const now = Date.now()
const M = 60000
const ids = ['A1', 'A2', 'W1']
const byId = {}
for (const id of ids) {
  byId[id] = { id, title: 'R256 ' + id, cwd: 'D:/r256', updatedAt: now - (id === 'A1' ? 2 : 20) * M, blank: false, origin: 'user' }
}
const sessions = {
  A1: { total: 1000, ctx: null, todos: null, events: null, phase: 'run', turnOpen: true, step: { turn: 1, step: 1, startedAt: now - 5000, firstTokenAt: 0 } },
  A2: { total: 0, ctx: null, todos: null, events: null, phase: 'idle' },
  W1: { total: 0, ctx: null, todos: null, events: null, phase: 'wait', waitMs: 3 * M },
}

// ── ① 源码形状：guard 在返回 Panel 之前，且用 activePanelId ----------
check('1 client.js 的 overlay 入口按 activePanelId 判主视图（非 null 直接 return null，且 guard 在 return Panel 之前）', (() => {
  const iInfo = SRC.indexOf('info.activePanelId !== undefined')
  const iGuard = SRC.indexOf("if (panelId !== null && panelId !== '') return null")
  const iReturn = SRC.indexOf('return h(Panel, Object.assign({}, props, { services: ctx, openSession')
  return iInfo > 0 && iGuard > iInfo && iReturn > iGuard
})(), JSON.stringify({ info: SRC.indexOf('info.activePanelId !== undefined'), guard: SRC.indexOf("if (panelId !== null && panelId !== '') return null") }))

const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
const ctxs = []
const seen = []

const snap = async (page) => page.evaluate(() => ({
  node: document.querySelectorAll('.dsh-pitwall-node').length,
  shell: document.querySelectorAll('.dsh-pitwall-shell').length,
  card: document.querySelectorAll('.dsh-pitwall-card').length,
  standby: document.querySelectorAll('.dsh-pitwall-standby').length,
  rail: document.querySelectorAll('.dsh-pitwall-rail').length,
  overlayChildren: document.getElementById('overlay') ? document.getElementById('overlay').children.length : -1,
  panelId: window.__panelId === undefined ? null : window.__panelId,
  bootErrs: Array.isArray(window.__errs) ? window.__errs.slice(0, 3) : [],
}))

const mountScene = async (panelId) => {
  const opened = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 900, height: 640 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        const ls = { expanded: '1', hinted: '1', filter: 'all', skin: 'neutral', fx: 'full', showall: '1' }
        for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = 'A1'
        window.__panelId = arg.panelId
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { panelId, ids, byId, status: [['A1', { running: true }]] })
    },
  })
  opened.page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  opened.page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  ctxs.push(opened.ctx)
  const s = await snap(opened.page)
  seen.push(s)
  return s
}

try {
  // ── ② 对话视图（activePanelId === null）：浮层照常全量渲染 ─────────────────
  const chat = await mountScene(null)
  check('2 对话视图（activePanelId=null）：浮层照常渲染——卡片与窄条节点都在、overlay 有内容、无报错',
    chat.node >= 1 && chat.shell >= 1 && (chat.card >= 1 || chat.standby >= 1) && chat.overlayChildren >= 1 && chat.bootErrs.length === 0,
    JSON.stringify({ node: chat.node, card: chat.card, standby: chat.standby, overlayChildren: chat.overlayChildren, bootErrs: chat.bootErrs }))

  // ── ③ 插件页（activePanelId 非 null）：一个节点都不许留 ────────────────────
  const plug = await mountScene('plugins')
  check('3 插件页（activePanelId="plugins"）：完全不渲染——无 node/shell/card/standby/rail，overlay 容器为空',
    plug.node === 0 && plug.shell === 0 && plug.card === 0 && plug.standby === 0 && plug.rail === 0
      && plug.overlayChildren === 0 && plug.bootErrs.length === 0,
    JSON.stringify({ node: plug.node, shell: plug.shell, card: plug.card, standby: plug.standby, rail: plug.rail, overlayChildren: plug.overlayChildren }))

  // ── ④ 设置页（另一种 MainPanel）：同样不渲染 ────────────────────────────────
  const settings = await mountScene('settings')
  check('4 设置页（activePanelId="settings"）：同样完全不渲染（不是只对 plugins 特判）',
    settings.node === 0 && settings.overlayChildren === 0 && settings.bootErrs.length === 0,
    JSON.stringify({ node: settings.node, overlayChildren: settings.overlayChildren, panelId: settings.panelId }))

  // ── ⑤ 兼容：只有 activePanel、没有 activePanelId 的老宿主/桩 → 按对话视图显示 ──
  const legacy = await mountScene(undefined)
  check('5 老宿主没有 activePanelId（undefined）：按对话视图处理，浮层照常显示（不误伤旧版）',
    legacy.node >= 1 && legacy.shell >= 1 && (legacy.card >= 1 || legacy.standby >= 1) && legacy.overlayChildren >= 1,
    JSON.stringify({ node: legacy.node, card: legacy.card, standby: legacy.standby, panelId: legacy.panelId }))

  // ── ⑥ 全程无 pageerror / console.error ──────────────────────────────────────
  check('6 三种视图切换全程 0 pageerror、0 console.error',
    pageErrors.length === 0 && consoleErrors.length === 0,
    JSON.stringify({ pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))

  console.log('\nR256 面板可见性合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
  console.log('  场景快照：' + JSON.stringify(seen))
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  for (const c of ctxs) { try { await c.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
