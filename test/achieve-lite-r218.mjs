// R218 — 达成动画在 lite 档也要激发（之前只有 full 档才有）
//
// 先生反馈「达成动画好像不会激发了」→ 实测：R217 的 content-visibility 不是原因
// （达成行 done+unread 本来就不紧凑，CV=visible）。真因是 `doneFresh = ... && fx === 'full'`
// —— 默认档位是 lite（R203 起），所以绝大多数情况下达成特效根本不渲染。
// 对照实验（刚完成的会话）：full 档 16 动画/14 running；lite 档 1 动画/0 running。
// 修：`fx === 'full'` → `fx !== 'off'`（off 档仍不激发，尊重用户关动画的意图）；
// CSS 里 lite 档的 `animation:none` 只作用于 row 自身的伪元素扫光/星点，
// `.bio-ultra` / `.bio-burst` 是独立子节点，不受影响，仍会跑一次性达成动画。
// R218：一次性达成动画（ultra/burst/clear）在 lite 档也会跑（off 档仍不激发）。
// R271 起：达成未读的鲸鱼循环（.bio-burst-loop）在默认 lite 档也可见并常驻运行（先生：「鱼的动画怎么不会一直循环放」）；
// 上限仍是 Board 的 loopIds ≤3；off / prefers-reduced-motion 不渲染循环（fx !== 'off' 门控）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9166
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}
const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

check('R218 doneFresh 判据从 fx===full 改为 fx!==off（lite 档也激发、off 档仍不激发）',
  SRC.includes("const doneFresh = eff === 'done' && row.waitMs <= 90000 && fx !== 'off'") &&
  !SRC.includes("const doneFresh = eff === 'done' && row.waitMs <= 90000 && fx === 'full'"))
check('R273 达成鲸鱼循环用回 R271 之前的单向跃起关键帧（不是左右横跳）',
  SRC.includes('@keyframes bio-whale-loop{0%{opacity:0;transform:translate(206px,11px) rotate(-20deg) scale(.78)} 3%{opacity:1}') &&
  SRC.includes('@keyframes bio-whale-loop-narrow{0%{opacity:0;transform:translate(148px,8px) rotate(-18deg) scale(.74)} 3%{opacity:1}') &&
  !SRC.includes('translate(224px,-6px)') && !SRC.includes('translate(166px,-6px)'))

const now = Date.now()
const ids = ['d0', 'd1', 'd2']
const byId = {
  d0: { id: 'd0', title: '刚完成的会话', cwd: 'D:/x', updatedAt: now - 5000, origin: 'user' },
  d1: { id: 'd1', title: '一小时前完成的会话', cwd: 'D:/x', updatedAt: now - 3600000, origin: 'user' },
  d2: { id: 'd2', title: '在跑的会话', cwd: 'D:/x', updatedAt: now, origin: 'user' },
}
const statusArr = [['d0', { completionUnread: true }], ['d1', { completionUnread: true }], ['d2', { running: true }]]

const server = await startServer(PORT, { sessions: byId, status: new Map(statusArr) })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 800, hour: 14,
  context: { viewport: { width: 760, height: 900 } },
  beforeMount: async (p) => {
    await p.evaluate((arg) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', skin: 'biotech', fx: arg.fx, 'fx-manual': '1', filter: 'all', demo: 'off' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__set(arg.ids, arg.byId, new Map(arg.status))
    }, { ids, byId, status: statusArr, fx: process.env.FX || 'lite' })
  },
})

const snap = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.dsh-pitwall-row')]
  const info = rows.map((r) => {
    const anims = r.getAnimations({ subtree: true })
    return {
      phase: r.getAttribute('data-phase'), fresh: r.getAttribute('data-fresh'), compact: r.getAttribute('data-compact'),
      cv: getComputedStyle(r).contentVisibility,
      ultra: !!r.querySelector('.bio-ultra'), burst: !!r.querySelector('.bio-burst'),
      anims: anims.length, running: anims.filter((a) => a.playState === 'running').length,
    }
  })
  const loopEl = document.querySelector('.bio-burst-loop')
  return { rows: info, loopHidden: getComputedStyle(loopEl || document.body).display, loopRunning: loopEl ? loopEl.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length : 0 }
})
await page.waitForTimeout(400)
const r = await snap()
const fresh = r.rows.find((x) => x.fresh === '1')
const old = r.rows.filter((x) => x.phase === 'done' && x.fresh !== '1')
check('lite 档：刚完成的会话有 data-fresh=1', !!fresh, JSON.stringify(r.rows))
check('lite 档：刚完成的会话渲染了 ultra + burst 特效', !!fresh && fresh.ultra && fresh.burst, JSON.stringify(fresh))
check('lite 档：达成动画真的在跑（>0 running）', !!fresh && fresh.running > 0, JSON.stringify(fresh))
check('lite 档：一小时前完成的会话不再激发（90 秒窗口正确）', old.length === 1 && old[0].fresh !== '1', JSON.stringify(old))
check('lite 档：达成未读鲸鱼循环可见并在跑（R271 起 loop 不再 display:none）', r.loopHidden !== 'none' && r.loopRunning > 0, 'display=' + r.loopHidden + ' running=' + r.loopRunning)

await ctx.close()
await browser.close()
await server.close()
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1) }
console.log('ALL PASS')
