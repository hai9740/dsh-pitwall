// R255 — 在跑动画不再被「误判卡住」停掉（浏览器回归，独占端口 9488，可用 R255_PORT 覆盖）
//
// 背景（根因见 docs/R255-FOOT-DISPLAY.md）：
//   DSH 0.4 的 sessionStats.openStep.firstTokenTime 在正常步骤里全程是 null（只有失败重试/中断的
//   assistant/attempt 才写它），宿主映射成 step.firstTokenAt = 0。旧 activityOf 把「没有首字时间」
//   当成「还没吐字」，按耗时分级：≥90s slow、≥240s stalled → 行上 data-stall="1" → CSS 把六层
//   加载动画全部 animation:none!important。于是任何跑过 4 分钟的正常长步骤（token 还在涨）都被
//   显示成 amber 方框 +「卡住了」，转圈全停 —— 用户看到的就是「任务在进行的也不会转圈了」。
//
// 本组在真实浏览器里钉住修复后的契约：
//   ① 跑了 5 分钟、firstTokenAt=0（= 宿主对 null 的映射）的在跑行：没有 data-stall，文案是「进行中 5m」；
//      「输出中」（有首字时间）与「跑工具」两种行也照常；
//   ② 六层加载动画全部有 animation-name（dot::before / ::after / >i / >i::before / >i::after / row::before）；
//   ③ 不是只声明了动画：用 Web Animations API 读 currentTime，200ms 一档采样，确认真在推进；
//   ④ 反假对照（手工跑）：PITWALL_CLIENT=<R254 备份的旧 client.js> 时本组必须红（旧逻辑会打 data-stall）。
// 不重启/不触碰真实 DSH 进程：全部跑在 harness 的假宿主 + 独立 Chrome 上。
// @browser-group
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R255_PORT || 9488)
const NOW = Date.now()
const M = 60000
const ids = ['run-long', 'run-tools', 'run-stream', 'idle']
const byId = {}
for (const id of ids) {
  byId[id] = { id, title: 'R255 ' + id, cwd: 'D:/r255/anim', updatedAt: NOW - 2 * M, blank: false, origin: 'user' }
}
const base = { total: 134680179, failed: false, waitMs: 5000, cwd: 'D:/r255/anim', model: null, ctx: null, todos: null, events: null, verify: null }
const sessions = {
  // 正常长步骤：宿主投影 openStep.firstTokenTime=null → firstTokenAt=0；已跑 5 分钟，token 还在涨
  'run-long': Object.assign({}, base, { title: 'R255 长步骤（首字时间缺失）', phase: 'run', turnOpen: true, step: { turn: 1, step: 1, startedAt: NOW - 300000, firstTokenAt: 0 } }),
  // 工具在跑：长任务（刚跑了 10 分钟工具）不该误判卡住
  'run-tools': Object.assign({}, base, { title: 'R255 长工具', phase: 'run', turnOpen: true, step: { turn: 1, step: 2, startedAt: NOW - 200000, firstTokenAt: 0 }, tools: { count: 1, since: NOW - 600000 } }),
  // 已有首字时间：输出中从首字算，时长 5s（哪怕步骤本身已开始 5 分钟）
  'run-stream': Object.assign({}, base, { title: 'R255 输出中', phase: 'run', turnOpen: true, step: { turn: 1, step: 3, startedAt: NOW - 300000, firstTokenAt: NOW - 5000 } }),
  idle: Object.assign({}, base, { total: 0, title: 'R255 空闲', phase: 'idle', turnOpen: false, step: null }),
}
const status = [['run-long', { running: true }], ['run-tools', { running: true }], ['run-stream', { running: true }]]

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()
let ctx
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1400, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        const ls = { expanded: '1', hinted: '1', width: 'compact', skin: 'neutral', fx: 'full', filter: 'all', showall: '1', demo: 'off' }
        for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = 'run-long'
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { ids, byId, status })
    },
  })
  ctx = opened.ctx
  const page = opened.page
  // 首轮 /state 未回来时 in-progress 行只有 phase、没有活动副文案；轮询等真实文案与状态落位（超时不抛出，由原 check 报红）。
  const waitRowState = (fn, arg, timeout = 10000) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).catch(() => {})
  await waitRowState(() => {
    const info = (id) => {
      const row = document.querySelector('.dsh-pitwall-row[data-rowid="' + id + '"]')
      if (!row) return null
      const sub = row.querySelector('.dsh-pitwall-sub')
      const dot = row.querySelector('.dsh-pitwall-dot')
      return {
        phase: row.getAttribute('data-phase'), stall: row.getAttribute('data-stall'),
        sub: sub ? sub.textContent.trim() : '', text: row.textContent.replace(/\s+/g, ' ').trim(), aria: row.getAttribute('aria-label') || '',
        hasDot: dot !== null, dotRun: dot ? dot.getAttribute('data-run') : null,
        hasSpin: dot ? dot.querySelector('.dsh-pitwall-sico-run-spin') !== null : false,
      }
    }
    const fx = document.querySelector('.dsh-pitwall-node') ? document.querySelector('.dsh-pitwall-node').getAttribute('data-fx') : null
    const long = info('run-long'), stream = info('run-stream'), tools = info('run-tools')
    return !!long && !!stream && !!tools && fx === 'full'
      && long.stall === null && long.phase === 'run' && long.hasDot && long.dotRun === '1' && long.hasSpin
      && /^进行中/.test(long.sub) && /5m/.test(long.sub) && !/卡住|久无响应/.test(long.text) && !/卡住|久无响应/.test(long.aria)
      && /^输出中 ([5-9]|1[0-5])s/.test(stream.sub) && stream.stall === null
      && /^跑工具/.test(tools.sub) && /10m/.test(tools.sub) && tools.stall === null
  })

  // ── 1. 行级：无 data-stall、文案是「进行中」，另两种活动也各自正确 ────────────────
  const rows = await page.evaluate(() => {
    const out = {}
    for (const row of document.querySelectorAll('.dsh-pitwall-row')) {
      const id = row.getAttribute('data-rowid')
      const sub = row.querySelector('.dsh-pitwall-sub')
      const dot = row.querySelector('.dsh-pitwall-dot')
      out[id] = {
        phase: row.getAttribute('data-phase'),
        stall: row.getAttribute('data-stall'),
        cur: row.getAttribute('data-cur'),
        sub: sub ? sub.textContent.trim() : '',
        text: row.textContent.replace(/\s+/g, ' ').trim(),
        aria: row.getAttribute('aria-label') || '',
        hasDot: dot !== null,
        dotRun: dot ? dot.getAttribute('data-run') : null,
        hasSpin: dot ? dot.querySelector('.dsh-pitwall-sico-run-spin') !== null : false,
      }
    }
    return { rows: out, fx: document.querySelector('.dsh-pitwall-node') ? document.querySelector('.dsh-pitwall-node').getAttribute('data-fx') : null }
  })
  const R = rows.rows
  const long = R['run-long']
  check('1 跑了 5 分钟、首字时间缺失的在跑行不再被判卡住：data-stall 不存在、仍是 run 相位、带在跑图标主环',
    long !== undefined && long.stall === null && long.phase === 'run' && long.hasDot === true && long.dotRun === '1'
      && long.hasSpin === true && rows.fx === 'full',
    JSON.stringify({ stall: long ? long.stall : '(无此行)', phase: long ? long.phase : null, dotRun: long ? long.dotRun : null, fx: rows.fx }))
  check('2 行文案是「进行中 5m…」而不是「卡住了」；aria 里不再出现卡住/久无响应',
    long !== undefined && /^进行中/.test(long.sub) && /5m/.test(long.sub) && !/卡住|久无响应/.test(long.text) && !/卡住|久无响应/.test(long.aria),
    JSON.stringify({ sub: long ? long.sub : null, ariaHasStalled: long ? /卡住|久无响应/.test(long.aria) : null }))
  // 夹具把首字钉在 NOW-5000；启动/轮询有 1–数秒抖动，秒数会随真实时钟走，放宽到 5–15s（只要远小于步骤本身的 5 分钟即可证明是从首字算）
  check('3 另外两种在跑活动照旧：输出中 5s 起（从首字算，非步骤开始）、跑工具 10m（工具在跑不算卡住），都不带 data-stall',
    R['run-stream'] !== undefined && /^输出中 ([5-9]|1[0-5])s/.test(R['run-stream'].sub) && R['run-stream'].stall === null
      && R['run-tools'] !== undefined && /^跑工具/.test(R['run-tools'].sub) && /10m/.test(R['run-tools'].sub) && R['run-tools'].stall === null,
    JSON.stringify({ stream: R['run-stream'] ? R['run-stream'].sub : null, tools: R['run-tools'] ? R['run-tools'].sub : null }))

  // ── 2. 六层动画：computed animationName 非 none + infinite ──────────────────────
  const css = await page.evaluate(() => {
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="run-long"]')
    const dot = row ? row.querySelector('.dsh-pitwall-dot') : null
    const root = dot ? dot.querySelector('.dsh-pitwall-sico') : null
    const spin = dot ? dot.querySelector('.dsh-pitwall-sico-run-spin') : null
    const trail = dot ? dot.querySelector('.dsh-pitwall-sico-run-trail') : null
    const cs = (el, p) => (el ? getComputedStyle(el, p) : null)
    const nm = (el, p) => (el ? cs(el, p).animationName : null)
    const it = (el, p) => (el ? cs(el, p).animationIterationCount : null)
    const du = (el, p) => (el ? cs(el, p).animationDuration : null)
    return {
      slots: { root: nm(root), spin: nm(spin), trail: nm(trail), sweep: nm(row, '::before') },
      iters: { spin: it(spin), trail: it(trail), sweep: it(row, '::before') },
      durs: { spin: du(spin), trail: du(trail), sweep: du(row, '::before') },
    }
  })
  const slotsOk = Object.values(css.slots).every((n) => typeof n === 'string' && n !== '' && n !== 'none')
  check('4 四层动画名全部生效（图标呼吸 .sico / 主环 .sico-run-spin / 拖尾 .sico-run-trail / 当前行横扫 row::before）',
    slotsOk && css.iters.spin === 'infinite', JSON.stringify(css))

  // ── 3. 真的在动：Web Animations API 读 currentTime，200ms 一档采样，最多 10 档 ───────
  // 无头 Chrome 偶发一两档不产帧（playState 仍 running、时间线短暂冻住），所以采到「有推进」为止，
  // 最多等 2s；整段时间线都不走才会红（那才是真停）。
  await page.bringToFront().catch(() => {})
  const sampleAnims = () => page.evaluate(() => {
    const row = document.querySelector('.dsh-pitwall-row[data-rowid="run-long"]')
    if (row === null) return { spin: null, sweep: null }
    const pick = (name) => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target
      && (a.effect.target === row || row.contains(a.effect.target)) && String(a.animationName || '').indexOf(name) >= 0)
    const spinEl = row.querySelector('.dsh-pitwall-sico-run-spin')
    if (spinEl === null) return { spin: null, sweep: null, spinName: '', sweepName: '' }
    const spinName = getComputedStyle(spinEl).animationName
    const sweepName = getComputedStyle(row, '::before').animationName
    const first = (name) => { const a = pick(name)[0]; return a ? +(Number(a.currentTime) || 0).toFixed(1) : null }
    return {
      spin: first(spinName), sweep: first(sweepName), spinName, sweepName,
      running: document.getAnimations().filter((a) => a.playState === 'running').length,
      // 诊断：无头浏览器偶发不产帧时，动画 playState 仍是 running 但时间线冻住；带上时间线/可见性便于区分
      tl: Number(document.timeline.currentTime) || 0, vis: document.visibilityState, focus: document.hasFocus(),
    }
  })
  const series = [await sampleAnims()]
  for (let i = 0; i < 9; i += 1) {
    await page.waitForTimeout(200)
    series.push(await sampleAnims())
    const a = series[series.length - 2]
    const b = series[series.length - 1]
    const spinOk = a.spin !== null && b.spin !== null && b.spin - a.spin >= 100
    const sweepOk = a.sweep !== null && b.sweep !== null && b.sweep - a.sweep >= 100
    if (spinOk && sweepOk) break
  }
  const t0 = series[0]
  const tN = series[series.length - 1]
  const advances = (k) => series.slice(1).map((s, i) => (s[k] === null || series[i][k] === null ? NaN : s[k] - series[i][k])).filter((x) => Number.isFinite(x))
  const spinAdvance = advances('spin')
  const sweepAdvance = advances('sweep')
  const spinVals = series.map((s) => s.spin)
  const sweepVals = series.map((s) => s.sweep)
  check('5 主环动画在真实推进（Web Animations currentTime 200ms 一档采样，有档位推进 ≥100ms；不是只声明不跑）',
    spinVals.every((v) => v !== null) && spinVals.length >= 2 && Math.max(...spinAdvance) >= 100 && tN.running >= 2,
    JSON.stringify({ spin: spinVals, advance: spinAdvance, running: tN.running, tl: series.map((s) => s.tl), vis: [t0.vis, tN.vis], focus: [t0.focus, tN.focus] }))
  check('6 当前行横扫也在推进（只在当前行），采样期间动画没有停',
    sweepVals.every((v) => v !== null) && sweepVals.length >= 2 && Math.max(...sweepAdvance) >= 100,
    JSON.stringify({ sweep: sweepVals, advance: sweepAdvance }))

  // ── 4. 所有在跑行都有转圈（不只当前行）────────────────────────────────────────────
  await waitRowState(() => {
    const all = Array.from(document.querySelectorAll('.dsh-pitwall-row[data-phase="run"]'))
    if (all.length !== 3) return false
    return all.every((row) => {
      const dot = row.querySelector('.dsh-pitwall-dot')
      const root = dot ? dot.querySelector('.dsh-pitwall-sico') : null
      const spin = dot ? dot.querySelector('.dsh-pitwall-sico-run-spin') : null
      const trail = dot ? dot.querySelector('.dsh-pitwall-sico-run-trail') : null
      const nm = (el) => (el ? getComputedStyle(el).animationName : '')
      return row.getAttribute('data-stall') === null && nm(root) !== 'none' && nm(root) !== ''
        && nm(spin) !== 'none' && nm(spin) !== '' && nm(trail) !== 'none' && nm(trail) !== ''
    })
  })
  const allRun = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-row[data-phase="run"]')).map((row) => {
    const dot = row.querySelector('.dsh-pitwall-dot')
    const root = dot ? dot.querySelector('.dsh-pitwall-sico') : null
    const spin = dot ? dot.querySelector('.dsh-pitwall-sico-run-spin') : null
    const trail = dot ? dot.querySelector('.dsh-pitwall-sico-run-trail') : null
    const cs = (el, p) => (el ? getComputedStyle(el, p).animationName : null)
    return {
      id: row.getAttribute('data-rowid'), stall: row.getAttribute('data-stall'),
      root: cs(root), dotBefore: cs(spin), trail: cs(trail),
      sub: row.querySelector('.dsh-pitwall-sub') ? row.querySelector('.dsh-pitwall-sub').textContent.trim() : '',
    }
  }))
  const everyAlive = allRun.length === 3 && allRun.every((r) => r.stall === null && r.root !== 'none' && r.dotBefore !== 'none' && r.dotBefore !== '' && r.trail !== 'none')
  check('7 三条在跑行（长步骤 / 长工具 / 输出中）每个都有完整转圈动画、无 data-stall（非当前行也不该静止）',
    everyAlive, JSON.stringify(allRun.map((r) => ({ id: r.id, stall: r.stall, sub: r.sub, root: r.root, dotBefore: r.dotBefore, trail: r.trail }))))

  console.log('\nR255 动画存活合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
