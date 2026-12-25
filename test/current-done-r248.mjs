// R248 — 当前选中的已完成会话不消失（独占端口 9417）
// 先生原话：「当前选中的已完成会话不应该消失」
// 复现：点开 >1h 的未读完成行 → 原版自动标已读 → phase done→idle → 旧逻辑 A/B 都不收 → 行消失甚至进待机。
// 守：当前点击/当前选中的完成会话标已读后仍留 A 层完整行；切走即释放；非当前旧完成标已读仍消失；
//     从未完成过的当前旧 idle 不被保留（R237 待机胶囊仍可触发）。
import fs from 'node:fs'
import path from 'node:path'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R248_PORT || 9417)
const SHOT_DIR = process.env.R248_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r248-shots')
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const NOW = Date.now()
function buildFixture(specs, currentId) {
  const ids = []
  const byId = {}
  const status = {}
  const stateSessions = {}
  for (const s of specs) {
    ids.push(s.id)
    byId[s.id] = { id: s.id, title: s.title || ('会话 ' + s.id), cwd: s.cwd || 'D:/work', updatedAt: NOW - s.ageMin * 60e3, blank: false, origin: s.origin || 'user' }
    status[s.id] = s.status || {}
    stateSessions[s.id] = { total: 1200, failed: false, plan: false, ctx: null, todos: null, events: null, title: byId[s.id].title, model: { provider: 'x', model: 'y' }, cwd: byId[s.id].cwd, phase: s.statePhase || 'idle' }
  }
  return { ids, byId, status, stateSessions, currentId }
}

const SPECS = [
  { id: 'RUN', ageMin: 2, status: { running: true }, statePhase: 'run', title: 'R248 在跑' },
  { id: 'DONE_OLD', ageMin: 90, status: { completionUnread: true }, title: 'R248 90 分钟前完成（点击）' },
  { id: 'DONE_REC', ageMin: 8, status: { completionUnread: true }, title: 'R248 8 分钟前完成' },
  { id: 'DONE_OTHER', ageMin: 120, status: { completionUnread: true }, title: 'R248 另一个旧完成（非当前）' },
  { id: 'B_30', ageMin: 30, status: {}, title: 'R248 30 分钟前普通' },
  { id: 'OLD_IDLE', ageMin: 180, status: {}, title: 'R248 3 小时前旧空闲' },
]

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
let ctx
let page
let ctx2
try {
  const fx = buildFixture(SPECS, 'RUN')
  const opened = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 1000, height: 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.route('**/plugin**', async (route) => {
        const url = route.request().url()
        if (/archive/i.test(url)) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: fx.stateSessions, totals: {}, archived: [] }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = arg.currentId
      }, { ls: { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1' }, currentId: fx.currentId })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: fx.ids, byId: fx.byId, status: fx.status })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  await page.waitForTimeout(700)

  const snap = () => {
    const card = document.querySelector('.dsh-pitwall-card')
    const rowEls = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const rows = rowEls.map((el) => ({
      id: el.getAttribute('data-rowid'),
      phase: el.getAttribute('data-phase'),
      compact: el.getAttribute('data-compact'),
      cur: el.getAttribute('data-cur'),
      h: +el.getBoundingClientRect().height.toFixed(1),
      aria: el.getAttribute('aria-label') || '',
      title: el.getAttribute('title') || '',
    }))
    const cap = document.querySelector('.dsh-pitwall-standby')
    return {
      mode: card ? card.getAttribute('data-mode') : null,
      card: card ? { h: +card.getBoundingClientRect().height.toFixed(1) } : null,
      rows,
      ids: rows.map((r) => r.id),
      standby: !!cap,
      quiet: !!document.querySelector('.dsh-pitwall-quiet'),
    }
  }
  const row = (s, id) => s.rows.find((r) => r.id === id) || null
  const patchStatus = async (changes) => {
    await page.evaluate((arg) => {
      const next = new Map(window.__stubState.status)
      for (const [id, patch] of Object.entries(arg.changes)) {
        const cur = next.get(id) || {}
        next.set(id, Object.assign({}, cur, patch))
      }
      window.__set(arg.ids, arg.byId, next)
    }, { ids: fx.ids, byId: fx.byId, changes })
  }
  let switchTick = 0
  const switchCurrent = async (id) => {
    switchTick += 1
    await page.evaluate((arg) => {
      window.__current = arg.id
      const next = new Map(window.__stubState.status)
      // 桩的 status selector 按内容判等；追加一个不会进入列表的哑状态，强制这次“只切当前”触发重渲染
      next.set('__r248_tick_' + arg.seq, { completionUnread: false })
      window.__set(arg.ids, arg.byId, next)
    }, { id, ids: fx.ids, byId: fx.byId, seq: switchTick })
  }

  // ── ① 初始：A 层完成行与 B 层普通行都在，旧 idle 不在 ────────────────────────────
  let s = await page.evaluate(snap)
  check('1 初始夹具：当前 RUN、两个旧完成与近期完成都在 A 层，B_30 在 B 层，OLD_IDLE 不在',
    s.mode === 'compact' && row(s, 'RUN') && row(s, 'DONE_OLD') && row(s, 'DONE_OLD').compact !== '1'
      && row(s, 'DONE_REC') && row(s, 'DONE_OTHER') && row(s, 'B_30') && !row(s, 'OLD_IDLE') && !s.standby,
    JSON.stringify(s.rows))

  // ── ② 非当前旧完成标已读：照旧消失（不把“所有旧完成”都保留）────────────────────
  await patchStatus({ DONE_OTHER: { completionUnread: false } })
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('2 非当前 DONE_OTHER 标已读后仍从窄版消失（旧规则不被扩大）',
    !row(s, 'DONE_OTHER') && row(s, 'DONE_OLD') && s.standby === false,
    JSON.stringify(s.ids))

  // ── ③ 真实点击 DONE_OLD → 模拟 DSH 同帧切当前 + 标已读 ──────────────────────────
  await page.click('.dsh-pitwall-row[data-rowid="DONE_OLD"]')
  await page.waitForTimeout(120)
  const openedIds = await page.evaluate(() => window.__opened || [])
  await page.evaluate((arg) => {
    window.__current = arg.id
    const next = new Map(window.__stubState.status)
    const cur = next.get(arg.id) || {}
    next.set(arg.id, Object.assign({}, cur, { completionUnread: false }))
    window.__set(arg.ids, arg.byId, next)
  }, { id: 'DONE_OLD', ids: fx.ids, byId: fx.byId })
  await page.waitForTimeout(600)
  s = await page.evaluate(snap)
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  await page.screenshot({ path: path.join(SHOT_DIR, '01-current-done-kept.png') })

  const kept = row(s, 'DONE_OLD')
  check('3 点击走 openSession（__opened 收到 DONE_OLD）', openedIds.includes('DONE_OLD'), JSON.stringify(openedIds))
  check('4 当前 DONE_OLD 标已读后仍在窄版、data-cur=1、phase=idle、A 层完整行、只出现一次、不进待机',
    !!kept && kept.cur === '1' && kept.phase === 'idle' && kept.compact !== '1'
      && s.ids.filter((x) => x === 'DONE_OLD').length === 1 && s.mode === 'compact' && !s.standby && !s.quiet,
    JSON.stringify({ kept, ids: s.ids, mode: s.mode, standby: s.standby }))
  check('5 当前完成保留行排在 done 之后、B 层之前（A 层 3.5 级，不插到 wait/fail/run 前）',
    s.ids.indexOf('DONE_OLD') > s.ids.indexOf('DONE_REC')
      && s.ids.indexOf('DONE_OLD') < s.ids.indexOf('B_30') && row(s, 'B_30').compact === '1',
    JSON.stringify(s.ids))
  check('6 当前 DONE_OLD 读屏/悬停信息仍在（aria-label 含标题）',
    !!kept && kept.aria.includes('R248 90 分钟前完成') && kept.title.includes('R248 90 分钟前完成'),
    JSON.stringify(kept && { aria: kept.aria.slice(0, 80), title: kept.title.slice(0, 80) }))

  // ── ④ 切到另一个完成会话（仍为未读）→ 旧保留释放；它再标已读仍保留 ──────────────
  await switchCurrent('DONE_REC')
  await page.waitForTimeout(500)
  s = await page.evaluate(snap)
  check('7 切到 DONE_REC（未读完成）：旧的 DONE_OLD 立即释放消失，DONE_REC 正常在 A 层',
    !row(s, 'DONE_OLD') && row(s, 'DONE_REC') && row(s, 'DONE_REC').cur === '1' && row(s, 'DONE_REC').phase === 'done',
    JSON.stringify(s.ids))
  await patchStatus({ DONE_REC: { completionUnread: false } })
  await page.waitForTimeout(500)
  s = await page.evaluate(snap)
  const keptRec = row(s, 'DONE_REC')
  check('8 当前 DONE_REC 标已读后仍保留（当前已是完成态、不依赖点击瞬间）',
    !!keptRec && keptRec.cur === '1' && keptRec.phase === 'idle' && keptRec.compact !== '1' && !s.standby,
    JSON.stringify(keptRec && { cur: keptRec.cur, phase: keptRec.phase, compact: keptRec.compact }))

  // ── ⑤ 切到普通 idle：释放当前完成；切回旧 idle 不再复活 ──────────────────────────
  await switchCurrent('B_30')
  await page.waitForTimeout(500)
  s = await page.evaluate(snap)
  check('9 切到 B_30 后 DONE_REC 释放降回 B 层（8 分钟内仍可见但不再是当前 A 层保留），B_30 仍在 B 层',
    !row(s, 'DONE_REC') ? false
      : row(s, 'DONE_REC').cur === null && row(s, 'DONE_REC').compact === '1'
        && row(s, 'B_30') && row(s, 'B_30').compact === '1' && !s.standby,
    JSON.stringify(s.rows))
  await switchCurrent('DONE_OLD')
  await page.waitForTimeout(500)
  s = await page.evaluate(snap)
  check('10 切回已读旧 idle 的 DONE_OLD 不会复活（保留只在同一次当前选中期间）',
    !row(s, 'DONE_OLD') && row(s, 'RUN') && !s.standby,
    JSON.stringify(s.ids))

  // ── ⑥ 纯函数：可选第三参 keepCurrentDoneId 的边界，不传时默认语义不变 ────────────
  const pure = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const now = 1700000000000
    const rows = [
      { id: 'doneNew', phase: 'done', at: now - 5 * 60e3, isCurrent: false },
      { id: 'doneOld', phase: 'done', at: now - 2 * 3600e3, isCurrent: false },
      { id: 'curIdle', phase: 'idle', at: now - 2 * 3600e3, isCurrent: true },
      { id: 'otherOld', phase: 'idle', at: now - 2 * 3600e3, isCurrent: false },
      { id: 'recent', phase: 'idle', at: now - 10 * 60e3, isCurrent: false },
    ]
    const normal = T.compactTierRows(rows, now)
    const kept = T.compactTierRows(rows, now, 'curIdle')
    const wrongId = T.compactTierRows(rows, now, 'otherOld')
    const doneKept = T.compactTierRows(rows, now, 'doneOld')
    return {
      normalA: normal.a.map((r) => r.id), normalB: normal.b.map((r) => r.id),
      keptA: kept.a.map((r) => r.id), keptB: kept.b.map((r) => r.id),
      wrongA: wrongId.a.map((r) => r.id),
      doneKeptA: doneKept.a.map((r) => r.id),
    }
  })
  check('11 纯函数：不传第三参时行为不变（idle 只按 1h 进 B，旧 idle 剔除）',
    pure.normalA.join(',') === 'doneNew,doneOld' && pure.normalB.join(',') === 'recent',
    JSON.stringify(pure))
  check('12 纯函数：keepCurrentDoneId 只对 isCurrent 的那一行生效，保留在 A 层 done 之后、B 层之前且不重复',
    pure.keptA.join(',') === 'doneNew,doneOld,curIdle' && pure.keptB.join(',') === 'recent'
      && pure.wrongA.join(',') === 'doneNew,doneOld'
      && pure.doneKeptA.join(',') === 'doneNew,doneOld',
    JSON.stringify(pure))

  // ── ⑦ 当前是从未完成过的旧 idle：不能被保留，R237 待机胶囊仍应出现 ───────────────
  // 看板在“只有一个当前旧 idle、没有其它行”时本来就不渲染（others===0 早退）；
  // 补一个非当前旧会话，才能让 R237 待机胶囊真实出现，验证它没有被 R248 的保留逻辑堵死。
  const idleFx = buildFixture([
    { id: 'OLD_IDLE', ageMin: 180, status: {}, title: 'R248 旧空闲当前' },
    { id: 'OLD_IDLE2', ageMin: 240, status: {}, title: 'R248 另一个旧空闲' },
  ], 'OLD_IDLE')
  const opened2 = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 1000, height: 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.route('**/plugin**', async (route) => {
        const url = route.request().url()
        if (/archive/i.test(url)) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: idleFx.stateSessions, totals: {}, archived: [] }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = arg.currentId
      }, { ls: { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1' }, currentId: idleFx.currentId })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: idleFx.ids, byId: idleFx.byId, status: idleFx.status })
    },
  })
  ctx2 = opened2.ctx
  const page2 = opened2.page
  await page2.waitForTimeout(700)
  const s2 = await page2.evaluate(snap)
  check('13 当前旧 idle 从未完成过：不保留，窄版仍进 R237 待机胶囊（无行、无卡片）',
    s2.standby === true && s2.mode === null && s2.rows.length === 0,
    JSON.stringify({ standby: s2.standby, mode: s2.mode, ids: s2.ids }))

  check('14 全程 0 pageerror', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)))
  console.log('\nR248 合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  if (ctx2) await ctx2.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
