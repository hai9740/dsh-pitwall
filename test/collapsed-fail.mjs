// 收起态冷启动必须看得见「失败」维（第 119 轮）
//
// 可观测十二审挖出的竞态（他叫它「新挖到的，我认为比 ⑥ 更该修」）：
//   「轮询门是 if (!expanded) return undefined（L6221），收起态不拉 /state，
//    stateMap 只能来自 localStorage 缓存。夹具只有『孩子挂了』的父行，收起态无缓存：
//      行 FA  data-phase=idle   sub="D:/x"（没有「1 败」）
//      chips  ["全部","等我","在跑","失败"]   ← 不带数字
//      窄条主数字 = 0
//    同一夹具**预置一份 state 缓存** → 立刻正确（失败 1 / 1 败 / 窄条 1）。
//    …… 窄条是唯一常驻表面，它报『0 个要你管』是漏报方向，最难被注意。」
//
// 修：收起态也拉一次（不轮询，省电初衷不变）。
//
// 这条测试守的就是那一件事：**收起态 + 无缓存冷启动，失败维必须在**。
// R278：父行「失败」改为只看父会话自身（子失败不再上浮），夹具的失败方从「孩子挂了」改为「FA 自己挂了」，
// 守的仍是同一个竞态：收起态冷启动无缓存也要把失败维标出来。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.PITWALL_COLLAPSED_FAIL_PORT || 8902)
const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null,
}, o || {})

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? ' — ' + detail : ''))
}

// ⚠ failed 必须写在 payload.sessions 里（readStatePayload 读的是 body.sessions[id]），
// 不是 __set 的第三个参数（那个只影响 statusMap）。这一条我踩过一次。
const payload = { sessions: { FA: mk({ failed: true }), kf: mk() } }
const server = await startServer(PORT, payload)
const browser = await launch()

const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 2400, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((n) => {
      localStorage.clear()                                  // ⚠ 关键：无缓存
      localStorage.setItem('dsh-pitwall:expanded', '0')      // ⚠ 关键：收起态
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'rail')
      localStorage.setItem('dsh-pitwall:skin', 'biotech')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      const byId = {
        FA: { id: 'FA', title: 'FA-自己挂了', cwd: 'D:/x', updatedAt: n, blank: false, origin: 'user' },
        kf: { id: 'kf', parentId: 'FA', title: 'kf', cwd: 'D:/x', updatedAt: n - 2000, blank: false, origin: 'subagent' },
      }
      window.__set(['FA', 'kf'], byId, new Map())
    }, Date.now())
  },
})

await page.waitForTimeout(3000)

const r = await page.evaluate(() => ({
  dots: [...document.querySelectorAll('.dsh-pitwall-raildot')].map((x) => x.getAttribute('data-dot')),
  railText: (document.querySelector('[class*="rail"]') || {}).textContent || '',
  seed: (function () { try { return localStorage.getItem('dsh-pitwall:state') !== null } catch (e) { return false } })(),
}))

console.log('=== 收起态冷启动（无缓存 + 父会话自己失败）===')
console.log('  方点 data-dot: ' + JSON.stringify(r.dots))
console.log('  窄条文字: ' + JSON.stringify(r.railText))
console.log('')

// ① 核心：窄条必须报「1 个要你管」，不是 0
check('**窄条主数字是 1（不是 0）**（漏报方向，最难被注意）',
  /要你管的\s*1/.test(r.railText), r.railText.slice(0, 60))

// ② 方点必须是 fail，不是 today 灰点
check('**方点 data-dot = fail**（原来画成 today）',
  r.dots.indexOf('fail') >= 0, JSON.stringify(r.dots))

// ③ 缓存要写进去（下次冷启动能直接读）
check('state 缓存已写入 localStorage', r.seed === true)

await ctx.close()
await browser.close()
server.close()

console.log('')
console.log(failed === 0
  ? '收起态冷启动的失败维：在 ✅'
  : '有 ' + failed + ' 项失败 ❌')
process.exit(failed === 0 ? 0 : 1)
