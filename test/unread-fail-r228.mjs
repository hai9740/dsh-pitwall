// R228 — 原版未读判定 + 插件状态动画：DSH completionFailed 必须走插件的「失败」相，不能用「已达成」动画
//
// 先生：「用原版的逻辑，但是动画要用插件的。现在插件里失败和等待等状态的动画都没有做，
//        有时候失败怎么能用达成的动画呢？这是不对的。」
// DSH 原版 SessionStatus.completionUnread 对失败/取消完成也是 true（另给 completionFailed=true）。
// phaseOf 只看 completionUnread 会把失败塞进「已达成」组、播鲸鱼循环 → 改为 completionFailed 先判 fail；
// wait 仍由 pendingInteraction 判（原版字段），各相由插件自己的 data-phase 动画负责。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9179
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed += 1; console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : '')) }
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
check('R228 phaseOf 认 DSH 原版 completionFailed → fail', SRC.includes("status.completionFailed === true") && SRC.indexOf("status.completionFailed === true") < SRC.indexOf("status.completionUnread === true"))
check('R228 子会话失败也认 completionFailed', SRC.includes('kst.completionFailed === true'))

const now = Date.now()
const ids = ['f1', 'f2', 'w1', 'r1']
const byId = {}
for (const id of ids) byId[id] = { id, title: 'R228 ' + id, cwd: 'D:/x', updatedAt: now - 300000, origin: 'user' }
const sessions = {}; for (const id of ids) sessions[id] = { total: 1000, ctx: null, todos: null, events: null, phase: 'idle' }
const server = await startServer(PORT, { sessions })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 500, hour: 14, context: { viewport: { width: 760, height: 700 } },
  beforeMount: async (p) => {
    await p.evaluate(() => { localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', filter: 'all', showall: '1', skin: 'deepseek', fx: 'full' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([
      ['f1', { completionUnread: true, completionFailed: true }],
      ['f2', { completionUnread: true }],
      ['w1', { pendingInteraction: { kind: 'approval' } }],
      ['r1', { running: true }],
    ])), { ids, byId })
  },
})
await page.waitForTimeout(500)

const snap = await page.evaluate(() => {
  const row = (id) => document.querySelector('.dsh-pitwall-row[data-rowid="' + id + '"]')
  const st = (id) => { const r = row(id); if (!r) return null; const cs = getComputedStyle(r); return { phase: r.getAttribute('data-phase'), fail: r.getAttribute('data-fail'), done: r.getAttribute('data-done'), cls: r.className,
    sbarAnim: getComputedStyle(r.querySelector('.dsh-pitwall-sbar')).animationName || '', sbarAfterAnim: getComputedStyle(r.querySelector('.dsh-pitwall-sbar'), '::after').animationName || '',
    ttlAnim: getComputedStyle(r.querySelector('.dsh-pitwall-ttl')).animationName || '', dotPing: (r.querySelector('.dsh-pitwall-dot') || {}).getAttribute ? r.querySelector('.dsh-pitwall-dot').getAttribute('data-ping') : null } }
  const groups = [...document.querySelectorAll('.dsh-pitwall-group')].map((g) => ({ phase: g.getAttribute('data-phase'), count: g.getAttribute('data-count') }))
  return { f1: st('f1'), f2: st('f2'), w1: st('w1'), r1: st('r1'), groups,
    loopTotal: document.querySelectorAll('.bio-burst-loop').length,
    loopInF1: row('f1') ? row('f1').querySelectorAll('.bio-burst-loop').length : -1,
    unreadF1: row('f1') ? row('f1').querySelectorAll('.bio-unread').length : -1,
    unreadF2: row('f2') ? row('f2').querySelectorAll('.bio-unread').length : -1 }
})

check('R228 completionUnread+completionFailed → 失败相（不是已达成）', snap.f1 && snap.f1.phase === 'fail' && snap.f1.fail === '1' && snap.f1.done === null, JSON.stringify(snap.f1))
check('R228 普通 completionUnread → 仍是已达成', snap.f2 && snap.f2.phase === 'done' && snap.f2.done === '1', JSON.stringify(snap.f2))
check('R228 pendingInteraction → wait；running → run', snap.w1 && snap.w1.phase === 'wait' && snap.w1.dotPing === '1' && snap.r1 && snap.r1.phase === 'run', JSON.stringify({ w1: snap.w1, r1: snap.r1 }))
check('R228 失败不进已达成组：组里只有 f2 一条，另有 fail 组', !!snap.groups.find((g) => g.phase === 'fail' && g.count === '1') && !!snap.groups.find((g) => g.phase === 'done' && g.count === '1'), JSON.stringify(snap.groups))
check('R228 失败行没有达成鲸鱼循环/未读描边', snap.loopInF1 === 0 && snap.unreadF1 === 0 && snap.loopTotal === 1 && snap.unreadF2 === 1, JSON.stringify({ loopInF1: snap.loopInF1, unreadF1: snap.unreadF1, loopTotal: snap.loopTotal, unreadF2: snap.unreadF2 }))
check('R228 失败行用插件自己的失败动画（sbar pixel-blink / ttl glitch）', snap.f1.sbarAnim.includes('pixel-blink') || snap.f1.ttlAnim.includes('glitch'), JSON.stringify({ sbar: snap.f1.sbarAnim, ttl: snap.f1.ttlAnim }))
check('R228 等待行用插件自己的等待动画（sbar::after pixel-fill）', snap.w1.sbarAfterAnim.includes('pixel-fill') || snap.w1.sbarAnim.includes('pixel-fill'), JSON.stringify({ after: snap.w1.sbarAfterAnim, sbar: snap.w1.sbarAnim }))

await ctx.close(); await browser.close(); await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
