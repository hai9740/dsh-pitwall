// R227 — 未读（已达成）改回 DSH 原版逻辑：直接读 useSessionStatus 的 SessionStatus.completionUnread。
//
// 先生：「让本插件使用dsh原版的未读标记的逻辑」。
// 原版（packages/client/ui-session-status）：宿主 reading 记录 -> completionUnread；
// 可见且聚焦的主视图打开会话一帧后自动 acknowledge（readTurn）；手动 mark(sessionId, unread)
// 走 ctx.uiSession.sessionStatus.mark。插件不再自建 unread/doneAck 本地账本，不再用全局
// wheel/pointerdown/... 监听替宿主判断「已读」。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9178
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

// ── 源码：R211 本地账本已退役，直读原版 completionUnread，一键已完成走 sessionStatus.mark ──
check('R227 无 dsh-pitwall:unread / dsh-pitwall:done-ack 本地账本', !SRC.includes('dsh-pitwall:unread') && !SRC.includes('dsh-pitwall:done-ack'))
check('R227 无 withLocalUnread / ackSession / ackDoneGroup / readDoneAck', !SRC.includes('withLocalUnread') && !SRC.includes('ackSession') && !SRC.includes('ackDoneGroup') && !SRC.includes('readDoneAck'))
check('R227 statusMap 直接用 rawStatusMap', SRC.includes('const statusMap = rawStatusMap'))
check('R227 有一键已完成用的 sessionStatus.mark 批量封装', SRC.includes('const markSessions = React.useCallback(') && SRC.includes('svc.mark(id, unread)'))
check('R227 inject 带上 uiSession 与 uiSession:sessionStatus', SRC.includes("'uiSession', 'uiSession:sessionStatus'"))
check('R227 buildRows 不再带 doneAck 参数', !SRC.includes('hidden, doneAck, prevOrder'))

const now = Date.now()
const ids = ['u1', 'u2', 'u3', 'c1']
const byId = {}
for (const id of ids) byId[id] = { id, title: 'R227 ' + id, cwd: 'D:/x', updatedAt: now - 60000, origin: 'user' }
const sessions = {}; for (const id of ids) sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 500, hour: 14, context: { viewport: { width: 760, height: 700 } },
  beforeMount: async (p) => {
    await p.evaluate(() => { localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', filter: 'all', showall: '1', skin: 'deepseek', fx: 'full' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      // R211 遗留账本：若还会读它，u3 会被错误抬成 done
      localStorage.setItem('dsh-pitwall:unread', JSON.stringify(['u1', 'u3']))
      localStorage.setItem('dsh-pitwall:done-ack', JSON.stringify({ u1: Date.now() }))
      window.__current = 'c1'
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['u1', { completionUnread: true }], ['c1', { running: true }]])), { ids, byId })
  },
})
await page.waitForTimeout(500)
const phase = (id) => page.evaluate((x) => { const r = document.querySelector('.dsh-pitwall-row[data-rowid="' + x + '"]'); return r ? r.getAttribute('data-phase') : null }, id)

check('R227 原版 completionUnread=true → u1 已达成', (await phase('u1')) === 'done')
check('R227 旧 localStorage 账本不再生效（u3 仍是 idle，不被抬成 done）', (await phase('u3')) !== 'done')
await page.evaluate(() => { document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 120 })); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true })); window.dispatchEvent(new FocusEvent('focus')) })
await page.waitForTimeout(250)
check('R227 页面滚轮/按键/focus 不再被插件当已读（u1 仍 done，等宿主原版逻辑）', (await phase('u1')) === 'done')
await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['u1', { completionUnread: false }], ['c1', { running: true }]])), { ids, byId })
await page.waitForTimeout(300)
check('R227 宿主 completionUnread 变 false → u1 立刻不再是已达成（跟着原版）', (await phase('u1')) !== 'done')

// 原版不会再由插件「running 真→假」补记
await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['c1', { running: true }]])), { ids, byId })
await page.waitForTimeout(200)
await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['c1', { running: false, completionUnread: false }]])), { ids, byId })
await page.waitForTimeout(300)
check('R227 当前会话 running 真→假：没 completionUnread 就不算已达成（不自行补记）', (await phase('c1')) !== 'done')

await page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['c1', { running: false, completionUnread: true }]])), { ids, byId })
await page.waitForTimeout(300)
check('R227 补上 completionUnread=true → c1 变成已达成（仍是原版字段说了算）', (await phase('c1')) === 'done')

await ctx.close(); await browser.close(); await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
