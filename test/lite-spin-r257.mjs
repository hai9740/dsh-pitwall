// R257 — 默认动效档（lite）下，在跑的点必须看得见转动
//
// 先生原话（2026-12-26）：「那为什么动画还是不会动呢？」
// 根因（与 R255 的「耗时误判卡住」是两个独立问题）：
//   readFx() 在没有存过档时返回 'lite'（R203 起默认），而 lite 档的 CSS 里有两条
//     .node[data-fx="lite"] .dot::before{animation:none!important}      ← 主环
//     .node[data-fx="lite"] .dot[data-run="1"] > i{animation:none!important} ← 中心核
//   加上轨道弧/冲击波/仪表环/行横扫也停 —— 默认设置下在跑点六层一层都不动。
// 修复：把主环 + 中心核还给 lite（只动 transform/opacity），其余昂贵层仍停；
//   `.dot{animation:none}`（等我的呼吸）保留；off / prefers-reduced-motion 仍然全部关闭。
//
// 本组钉住：默认（不存 fx）= lite 时主环与核心在转且 currentTime 真推进；
//   lite 下其余四层仍停；off 六层全停；full 六层仍在（不回退 R255 的动画存活）。
// 反假对照（手工）：把这两条 lite 停止规则加回 client.js，本组第 2/3/4 条必须红。
// @browser-group
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9498
const now = Date.now()
const M = 60000
const ids = ['S-RUN', 'S-IDLE']
const byId = {
  'S-RUN': { id: 'S-RUN', title: 'R257 在跑', cwd: 'D:/r257', updatedAt: now - 1 * M, blank: false, origin: 'user' },
  'S-IDLE': { id: 'S-IDLE', title: 'R257 空闲', cwd: 'D:/r257', updatedAt: now - 20 * M, blank: false, origin: 'user' },
}
const sessions = {
  'S-RUN': { total: 12345, failed: false, ctx: null, todos: null, events: null, phase: 'run', turnOpen: true, step: { turn: 1, step: 1, startedAt: now - 5 * M, firstTokenAt: 0 } },
  'S-IDLE': { total: 0, failed: false, ctx: null, todos: null, events: null, phase: 'idle' },
}
const status = [['S-RUN', { running: true }]]

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
const ctxs = []
try {
  const mount = async (fx) => {
    const opened = await openBoard({
      browser, port: PORT, settle: 1400, hour: 14,
      context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
      beforeMount: async (p) => {
        await p.evaluate((arg) => {
          localStorage.clear()
          const ls = { expanded: '1', hinted: '1', width: 'compact', skin: 'neutral', filter: 'all', showall: '1', demo: 'off' }
          if (arg.fx !== null) ls.fx = arg.fx
          for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
          window.__current = 'S-RUN'
          window.__set(arg.ids, arg.byId, new Map(arg.status))
        }, { fx, ids, byId, status })
      },
    })
    opened.page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
    opened.page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
    ctxs.push(opened.ctx)
    await opened.page.waitForTimeout(900)
    return opened.page
  }

  const probe = (page) => page.evaluate(() => {
    const node = document.querySelector('.dsh-pitwall-node')
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="S-RUN"]')
    const dot = row ? row.querySelector('.dsh-pitwall-dot') : null
    // R276：状态图标是内联 SVG（.sico），run 层为 .sico / .sico-run-spin / .sico-run-trail；
    // full 追加外轨是 .sico-full-orbit（只在 full 获得动画）
    const root = dot ? dot.querySelector('.dsh-pitwall-sico') : null
    const spin = dot ? dot.querySelector('.dsh-pitwall-sico-run-spin') : null
    const trail = dot ? dot.querySelector('.dsh-pitwall-sico-run-trail') : null
    const fullOrbit = dot ? dot.querySelector('.dsh-pitwall-sico-full-orbit') : null
    const nm = (el, pseudo) => (el ? getComputedStyle(el, pseudo).animationName : '(没有节点)')
    const dur = (el, pseudo) => (el ? getComputedStyle(el, pseudo).animationDuration : null)
    return {
      fx: node ? node.getAttribute('data-fx') : null,
      stall: row ? row.getAttribute('data-stall') : null,
      phase: row ? row.getAttribute('data-phase') : null,
      root: nm(root), spin: nm(spin), trail: nm(trail), fullOrbit: nm(fullOrbit), sweep: nm(row, '::before'),
      durSpin: dur(spin), durTrail: dur(trail),
      rules: (() => { try { const s = [...document.styleSheets].find((x) => x.ownerNode && x.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall'); return s ? s.cssRules.length : -1 } catch (_) { return -1 } })(),
    }
  })

  // ── 1) 默认（不存 fx）→ lite → 在跑点主环 + 中心核在转 ─────────────────────────
  const page = await mount(null)
  const lite = await probe(page)
  check('1 不存 fx 时默认档是 lite，在跑行仍是 run 相位、无 data-stall',
    lite.fx === 'lite' && lite.phase === 'run' && lite.stall === null, JSON.stringify({ fx: lite.fx, phase: lite.phase, stall: lite.stall }))
  check('2 lite 档在跑图标根呼吸（.sico）与主环（.sico-run-spin）/ 拖尾（.sico-run-trail）在转，动画时长已设',
    lite.root === 'dsh-pitwall-ico-run-breath' && lite.spin === 'dsh-pitwall-ico-run-pulse'
      && lite.trail === 'dsh-pitwall-ico-trail-sway' && parseFloat(lite.durSpin) > 0 && parseFloat(lite.durTrail) > 0,
    JSON.stringify({ root: lite.root, spin: lite.spin, trail: lite.trail, durSpin: lite.durSpin, durTrail: lite.durTrail }))
  check('3 lite 档 full 追加外轨与行横扫仍停（.sico-full-orbit / row::before）—— 省电口径不变',
    lite.fullOrbit === 'none' && lite.sweep === 'none',
    JSON.stringify({ fullOrbit: lite.fullOrbit, sweep: lite.sweep }))

  // ── 2) 真的在推进：Web Animations currentTime 200ms 一档，最多 10 档 ───────────
  const sample = () => page.evaluate(() => {
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="S-RUN"]')
    if (!row) return { spin: null, trail: null }
    const pick = (name) => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target
      && (a.effect.target === row || row.contains(a.effect.target)) && String(a.animationName || '').indexOf(name) >= 0)
    const first = (name) => { const a = pick(name)[0]; return a ? +(Number(a.currentTime) || 0).toFixed(1) : null }
    return { spin: first('dsh-pitwall-ico-run-pulse'), trail: first('dsh-pitwall-ico-trail-sway') }
  })
  const series = [await sample()]
  for (let i = 0; i < 9; i += 1) {
    await page.waitForTimeout(200)
    series.push(await sample())
    const a = series[series.length - 2]
    const b = series[series.length - 1]
    if (a.spin !== null && b.spin !== null && b.spin - a.spin >= 100) break
  }
  const spins = series.map((s) => s.spin)
  const adv = series.slice(1).map((s, i) => (s.spin === null || series[i].spin === null ? NaN : s.spin - series[i].spin)).filter((x) => Number.isFinite(x))
  check('4 主环 currentTime 真在推进（不是只声明动画）：200ms 一档采样，至少一档前进 ≥100ms',
    spins.every((v) => v !== null) && spins.length >= 2 && Math.max(...adv) >= 100, JSON.stringify({ spin: spins, advance: adv }))
  check('5 拖尾也在跑（running 列表里有 ico-trail-sway）',
    series.some((s) => s.trail !== null), JSON.stringify(series.map((s) => s.trail)))
  check('6 CSS 规则数 <1000（R272 新口径；R268–R271 后实测 997；R301 后 998）', lite.rules > 0 && lite.rules < 1000, 'rules=' + lite.rules)

  // ── 3) off 档仍然六层全停（不强行动画）────────────────────────────────────────
  const offPage = await mount('off')
  const off = await probe(offPage)
  check('7 off 档（以及 prefers-reduced-motion 走的档）图标各层与行横扫全停，一个都不许偷偷动',
    off.fx === 'off' && off.root === 'none' && off.spin === 'none' && off.trail === 'none' && off.fullOrbit === 'none' && off.sweep === 'none',
    JSON.stringify({ fx: off.fx, root: off.root, spin: off.spin, trail: off.trail, fullOrbit: off.fullOrbit, sweep: off.sweep }))

  // ── 4) full 档不回退：六层仍在 ─────────────────────────────────────────────────
  const fullPage = await mount('full')
  const full = await probe(fullPage)
  check('8 full 档图标呼吸 / 主环 / 拖尾 / 追加外轨 / 行横扫都在（动画存活不回退）',
    full.fx === 'full' && full.root === 'dsh-pitwall-ico-run-breath' && full.spin === 'dsh-pitwall-ico-run-pulse'
      && full.trail === 'dsh-pitwall-ico-trail-sway' && full.fullOrbit === 'dsh-pitwall-spin' && full.sweep !== 'none',
    JSON.stringify({ fx: full.fx, root: full.root, spin: full.spin, trail: full.trail, fullOrbit: full.fullOrbit, sweep: full.sweep }))

  check('9 全程 0 pageerror、0 console.error', pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify({ pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))

  console.log('\nR257 默认档转圈合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  for (const c of ctxs) { try { await c.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
