// R230 — 窄版两层聚焦：A 类重点完整行（run/wait/fail/done 原版未读）+ B 类 1 小时内动态紧凑单行，其余 idle 剔除
// （先生：「窄版的目的就是作为 dsh 原版对话列表的补充…」+ 补充「还可以显示 1 小时内的对话，以单行紧凑显示。」）
//
// 守：A 类完整行带副标题在前、B 类（59 分出现/61 分剔除、含 1h 边界）紧凑单行在后且不重复；
//     满宽不受 compactRow 标记影响（满宽 narrow 参数也是 true 的坑）；隐藏 filter chip 不干扰窄版；
//     A/B 皆空才出精简安静态（≤175px、底栏在、无 .empty 大插画），A 空 B 有则出纯紧凑列表不出空态；
//     R229 自动高度与超视口封顶内滚延续；scope 按钮与子会话 subCounts 正常；切回满宽恢复历史与分组。
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = Number(process.env.R230_PORT || 9233)
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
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
    if (s.parentId) byId[s.id].parentId = s.parentId
    status[s.id] = s.status || {}
    stateSessions[s.id] = { total: 1200, failed: s.stateFailed === true, plan: false, ctx: null, todos: null, events: s.events || null, title: byId[s.id].title, model: { provider: 'x', model: 'y' }, cwd: byId[s.id].cwd, phase: s.statePhase || 'idle' }
  }
  return { ids, byId, status, stateSessions, currentId: currentId || 'A_RUN' }
}

function mixedSpecs() {
  return [
    { id: 'A_RUN', ageMin: 2, status: { running: true }, statePhase: 'run', title: '在跑：窄版聚焦开发' },
    { id: 'K_RUN', ageMin: 1, origin: 'subagent', parentId: 'A_RUN', status: { running: true }, statePhase: 'run', title: '子任务跑测试' },
    { id: 'A_WAIT', ageMin: 4, status: { pendingInteraction: { kind: 'approval' } }, title: '等我审批授权' },
    { id: 'A_FAIL', ageMin: 6, status: { completionFailed: true }, stateFailed: true, title: '失败需处理' },
    { id: 'A_DONE', ageMin: 8, status: { completionUnread: true }, title: '刚跑完未读完成' },
    { id: 'B_30', ageMin: 30, status: {}, title: '30 分钟前的普通动态' },
    { id: 'B_59', ageMin: 59, status: {}, title: '59 分钟前的普通动态' },
    { id: 'B_61', ageMin: 61, status: {}, title: '61 分钟前的普通动态' },
    { id: 'B_3D', ageMin: 3 * 1440, status: {}, title: '3 天前的旧会话' },
    { id: 'B_5D', ageMin: 5 * 1440, status: {}, title: '5 天前的旧会话' },
  ]
}

const serverPayloadBase = { sessions: {}, totals: {}, archived: [] }
const server = await startServer(PORT, serverPayloadBase)
const browser = await launch()

async function openCompact(opts) {
  const fx = opts.fx
  const payload = { sessions: fx.stateSessions, totals: {}, archived: opts.archived || [] }
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: opts.vw || 1000, height: opts.vh || 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      // 覆盖 /plugin 状态接口的 state 载荷为当前夹具
      await p.route('**/plugin**', async (route) => {
        const url = route.request().url()
        if (/archive/i.test(url)) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: payload.sessions, totals: {}, archived: payload.archived }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = arg.currentId
      }, { ls: opts.ls, currentId: fx.currentId })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: fx.ids, byId: fx.byId, status: fx.status })
    },
  })
  await page.waitForTimeout(700)
  return { ctx, page }
}

const snap = () => {
  const card = document.querySelector('.dsh-pitwall-card')
  const cr = card.getBoundingClientRect()
  const rowEls = Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row'))
  const rows = rowEls.map((el) => {
    const sub = el.querySelector('.dsh-pitwall-sub')
    return {
      id: el.getAttribute('data-rowid'),
      phase: el.getAttribute('data-phase'),
      compact: el.getAttribute('data-compact'),
      h: +el.getBoundingClientRect().height.toFixed(1),
      subText: sub ? sub.textContent : '',
      subDisplay: sub ? getComputedStyle(sub).display : null,
      aria: el.getAttribute('aria-label') || '',
      hasKidBtn: !!el.querySelector('.dsh-pitwall-kidbtn'),
    }
  })
  const lastRow = rowEls.length ? rowEls[rowEls.length - 1].getBoundingClientRect() : null
  const foot = card.querySelector('.dsh-pitwall-foot')
  const runbar = card.querySelector('[data-r253-runbar]')
  const tail = runbar || foot
  const body = card.querySelector('.dsh-pitwall-body')
  const quiet = card.querySelector('.dsh-pitwall-quiet')
  return {
    mode: card.getAttribute('data-mode'),
    w: Math.round(cr.width),
    h: +cr.height.toFixed(1),
    top: +cr.top.toFixed(1),
    bottom: +cr.bottom.toFixed(1),
    vh: window.innerHeight,
    inlineH: card.style.height,
    rows,
    ids: rows.map((r) => r.id),
    groups: card.querySelectorAll('.dsh-pitwall-group').length,
    gapFootLastRow: tail && lastRow ? +(tail.getBoundingClientRect().top - lastRow.bottom).toFixed(1) : null,
    footH: foot ? +foot.getBoundingClientRect().height.toFixed(1) : 0,
    quietText: quiet ? quiet.textContent : null,
    hasEmpty: !!card.querySelector('.dsh-pitwall-empty'),
    hasEmptyArt: !!card.querySelector('.dsh-pitwall-emptyart'),
    hasNewSessionCopy: card.textContent.includes('开个新会话'),
    filtersDisplay: (() => { const f = card.querySelector('.dsh-pitwall-filters'); return f ? getComputedStyle(f).display : null })(),
    bodySH: body ? body.scrollHeight : 0,
    bodyCH: body ? body.clientHeight : 0,
    overflowY: body ? getComputedStyle(body).overflowY : null,
    dragh: localStorage.getItem('dsh-pitwall:dragh'),
  }
}

const sameSet = (a, b) => a.slice().sort().join(',') === b.slice().sort().join(',')
const baseLs = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1' }

// ── ① A 类 + B 类混合：两层顺序、去重、紧凑/完整样式、副标题与 kids ─────────────────
const fxMain = buildFixture(mixedSpecs(), 'A_RUN')
const main = await openCompact({ fx: fxMain, ls: Object.assign({}, baseLs, { dragh: '800' }) })
const m0 = await main.page.evaluate(snap)
const aIds = ['A_RUN', 'A_WAIT', 'A_FAIL', 'A_DONE']
check('窄版进入 compact 264px，A 类四类行全部在列、超 1h 的 61分/3天/5天 idle 全部剔除',
  m0.mode === 'compact' && m0.w === 264 && sameSet(m0.ids.filter((id) => aIds.includes(id)), aIds)
    && ['B_61', 'B_3D', 'B_5D'].every((id) => !m0.ids.includes(id)),
  JSON.stringify(m0.ids))

const aDomIdx = m0.ids.map((id, i) => (aIds.includes(id) ? i : -1)).filter((i) => i >= 0)
const bDomIdx = m0.ids.map((id, i) => (aIds.includes(id) ? -1 : i)).filter((i) => i >= 0)
check('A 类排在 B 类之前，B 类内部按时间近远排序（B_30 在 B_59 前），每个会话只出现一次',
  m0.ids.length === 6 && new Set(m0.ids).size === 6 && Math.max(...aDomIdx) < Math.min(...bDomIdx)
    && m0.ids.slice(4).join(',') === 'B_30,B_59',
  JSON.stringify(m0.ids))

const rowById = (s, id) => s.rows.find((r) => r.id === id) || {}
const aRowsNotCompact = aIds.every((id) => { const r = rowById(m0, id); return r.compact !== '1' && r.subDisplay !== 'none' })
const aHeights = aIds.map((id) => rowById(m0, id).h)
check('A 类四类行均为完整行（data-compact 非 1，副标题 display 非 none）', aRowsNotCompact, JSON.stringify(aIds.map((id) => ({ id, c: rowById(m0, id).compact, sub: rowById(m0, id).subDisplay }))))

const b30 = rowById(m0, 'B_30')
const b59 = rowById(m0, 'B_59')
const aMinH = Math.min(...aHeights)
check('B 类（30 分钟前与 59 分钟前 idle）均为 data-compact=1 紧凑单行、副标题隐藏、行高明显小于 A 类',
  b30.compact === '1' && b59.compact === '1' && b30.subDisplay === 'none' && b59.subDisplay === 'none' && b30.h < aMinH - 6,
  `B30 h=${b30.h} sub=${b30.subDisplay} vs A 最小行高=${aMinH}`)

const wRow = rowById(m0, 'A_WAIT')
check('wait 行副标题保留且能看出等待/审批提示（含「批准」），aria 非空',
  wRow.subText.includes('批准') && wRow.aria.length > 0, `sub="${wRow.subText}"`)

const runRow = rowById(m0, 'A_RUN')
check('R239 有子会话 subCounts 的在跑行不渲染 kidbtn，但子会话数量与详情仍在 aria-label / title 中保留',
  !runRow.hasKidBtn && runRow.compact !== '1' && runRow.aria.includes('子会话'), JSON.stringify({ hasKidBtn: runRow.hasKidBtn, compact: runRow.compact, aria: runRow.aria }))

check('窄版预置 dragh=800 也贴合新内容高度（inline height 为空、末行到底栏间距 ≤16px）',
  m0.inlineH === '' && m0.gapFootLastRow !== null && m0.gapFootLastRow <= 16 && m0.h < 450 && m0.dragh === '800',
  `h=${m0.h} gap=${m0.gapFootLastRow} inlineH="${m0.inlineH}"`)

// 点行调 openSession 切会话
await main.page.click('.dsh-pitwall-row[data-rowid="A_RUN"]')
await main.page.waitForTimeout(200)
const opened = await main.page.evaluate(() => window.__opened || [])
check('点击窄版会话行仍走 openSession（__opened 收到 A_RUN）', opened.includes('A_RUN'), JSON.stringify(opened))

// ── ② 原版未读标已读：>1h 的 done 标已读从窄版消失；<1h 的 done 标已读降到 B 层且不重复 ──
const fxRead = buildFixture(mixedSpecs().concat([{ id: 'D_OLD', ageMin: 90, status: { completionUnread: true }, title: '两小时前的未读完成' }]), 'A_RUN')
await main.page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: fxRead.ids, byId: fxRead.byId, status: fxRead.status })
await main.page.waitForTimeout(600)
const mWithOld = await main.page.evaluate(snap)
const hBeforeRead = mWithOld.h
const nextStatus = Object.assign({}, fxRead.status, { D_OLD: { completionUnread: false }, A_DONE: { completionUnread: false } })
await main.page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids: fxRead.ids, byId: fxRead.byId, status: nextStatus })
await main.page.waitForTimeout(700)
const mAfterRead = await main.page.evaluate(snap)
check('90 分钟前的 done 标为已读后变 idle 且超 1h：从窄版彻底消失，卡片高度收缩、顶边不动',
  mWithOld.ids.includes('D_OLD') && !mAfterRead.ids.includes('D_OLD') && mAfterRead.h < hBeforeRead - 20 && Math.abs(mAfterRead.top - mWithOld.top) <= 4,
  `D_OLD 在列 ${mWithOld.ids.includes('D_OLD')} → ${mAfterRead.ids.includes('D_OLD')}，h ${hBeforeRead} → ${mAfterRead.h}`)

const dRecentRows = mAfterRead.rows.filter((r) => r.id === 'A_DONE')
check('8 分钟前的未读完成标为已读后：仍在 1 小时窗口内，降级为 B 层紧凑单行且只出现一次',
  dRecentRows.length === 1 && dRecentRows[0].compact === '1' && mAfterRead.ids.filter((x) => x === 'A_DONE').length === 1,
  JSON.stringify(dRecentRows))

// ── ③ 纯函数边界与 30s tick 跨 1h 掉出（用 __test.compactTierRows 精确时间验证）───────────
const pure = await main.page.evaluate(() => {
  const mod = window.__spec.factory((n) => (n === 'react' ? React : undefined))
  const T = mod.__test
  const now = 1700000000000
  const rows = [
    { id: 'edge60', phase: 'idle', at: now - 3600000 },
    { id: 'over60', phase: 'idle', at: now - 3600001 },
    { id: 'm59_5', phase: 'idle', at: now - 59.5 * 60e3 },
    { id: 'doneOld', phase: 'done', at: now - 3 * 3600000 },
    { id: 'runNew', phase: 'run', at: now - 1000 },
    { id: 'idleOld', phase: 'idle', at: now - 2 * 3600000 },
  ]
  const atT0 = T.compactTierRows(rows, now)
  const later = T.compactTierRows(rows, now + 60e3) // 模拟时间滴答 +60s（跨 1 小时）
  return {
    aIds: atT0.a.map((r) => r.id), bIds: atT0.b.map((r) => r.id),
    laterA: later.a.map((r) => r.id), laterB: later.b.map((r) => r.id),
    hasCompactRowLimit: typeof T.compactRowLimit === 'function' && T.compactRowLimit([{ phase: 'run' }]) === 3,
  }
})
check('纯函数 1 小时边界：59 分钟前与恰好 60 分钟(含)进 B 层，61 分钟/3600001ms 剔除，A 类超 1h 仍在 A 且只算一次',
  sameSet(pure.bIds, ['edge60', 'm59_5']) && sameSet(pure.aIds, ['doneOld', 'runNew']) && pure.hasCompactRowLimit,
  JSON.stringify(pure))

check('纯函数随时间滴答推进：59.5 分钟的行过 60 秒后变 60.5 分钟自动掉出 B 层（无需真等 1 小时）',
  pure.bIds.includes('m59_5') && !pure.laterB.includes('m59_5') && !pure.laterA.includes('m59_5'),
  JSON.stringify({ b0: pure.bIds, bLater: pure.laterB }))

// ── ④ 隐藏 filter chip 不干扰窄版 ────────────────────────────────────────────────
const fxFilter = buildFixture(mixedSpecs(), 'A_RUN')
const fc = await openCompact({ fx: fxFilter, ls: Object.assign({}, baseLs, { filter: 'fail' }) })
const f0 = await fc.page.evaluate(snap)
check('窄版预置 localStorage filter=fail（隐藏 chip）：run/wait/fail/done 仍全部显示，不受隐藏筛选暗中截断',
  f0.filtersDisplay === 'none' && ['A_RUN', 'A_WAIT', 'A_FAIL', 'A_DONE'].every((id) => f0.ids.includes(id)),
  JSON.stringify(f0.ids))
await fc.ctx.close()

// 真实在满宽点 chip 再切窄版
const uf = await openCompact({ fx: fxFilter, ls: Object.assign({}, baseLs, { width: 'full' }) })
await uf.page.evaluate(() => { const btn = Array.from(document.querySelectorAll('.dsh-pitwall-filters button')).find((b) => b.textContent.trim().startsWith('失败')); if (btn) btn.click() })
await uf.page.waitForTimeout(500)
const fullFailState = await uf.page.evaluate(() => ({
  mode: document.querySelector('.dsh-pitwall-card').getAttribute('data-mode'),
  filterStored: localStorage.getItem('dsh-pitwall:filter'),
  rows: Array.from(document.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')).map((el) => el.getAttribute('data-phase')),
}))
await uf.page.evaluate(() => { document.querySelector('.dsh-pitwall-w').click() })
await uf.page.waitForTimeout(700)
const fBackCompact = await uf.page.evaluate(snap)
check('满宽点「失败」chip 后切回窄版：窄版 filter chip 仍隐藏但 run/wait/done 正常显示（满宽筛选真的生效过）',
  fullFailState.mode === 'full' && fullFailState.filterStored === 'fail' && fullFailState.rows.length > 0 && fullFailState.rows.every((p) => p === 'fail')
    && fBackCompact.mode === 'compact' && fBackCompact.filtersDisplay === 'none'
    && fBackCompact.ids.includes('A_RUN') && fBackCompact.ids.includes('A_WAIT') && fBackCompact.ids.includes('A_DONE'),
  JSON.stringify({ fullRows: fullFailState.rows.length, stored: fullFailState.filterStored, compactIds: fBackCompact.ids }))

// 切回满宽：B 类 30 分钟前 idle 在满宽也是普通非紧凑行，且历史 idle 与分组恢复
await contextMenu(uf.page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await uf.page.click('.dsh-pitwall-menu [data-r239-width="1"]')
await uf.page.waitForTimeout(600)
await uf.page.evaluate(() => { const btn = Array.from(document.querySelectorAll('.dsh-pitwall-filters button')).find((b) => b.textContent.trim() === '全部'); if (btn) btn.click() })
await uf.page.waitForTimeout(600)
const fFullBack = await uf.page.evaluate(snap)
check('同一批窄版会话切回满宽：30 分钟前 idle（B 类）在满宽是非紧凑普通行（data-compact 非 1），历史 idle 与分组恢复',
  fFullBack.mode === 'full' && rowById(fFullBack, 'B_30').compact !== '1' && fFullBack.ids.includes('B_61') && fFullBack.ids.includes('B_3D') && fFullBack.groups > 0,
  `B_30 compact=${rowById(fFullBack, 'B_30').compact} groups=${fFullBack.groups} rowCount=${fFullBack.ids.length}`)
await uf.ctx.close()

// ── ⑤ A 空 B 有：只渲染 2 个紧凑行、不出空态提示；随后两层皆空 → 精简安静态 ──────────
const fxBOnly = buildFixture([
  { id: 'B1', ageMin: 15, status: {} },
  { id: 'B2', ageMin: 40, status: {} },
  { id: 'OLD1', ageMin: 3 * 1440, status: {} },
  { id: 'OLD2', ageMin: 5 * 1440, status: {} },
], 'B1')
const bOnly = await openCompact({ fx: fxBOnly, ls: baseLs })
const b0 = await bOnly.page.evaluate(snap)
check('A 类为空但有 2 个 B 类（15 分钟前、40 分钟前 idle）：渲染这 2 个紧凑行，不显示空态提示',
  b0.rows.length === 2 && sameSet(b0.ids, ['B1', 'B2']) && b0.rows.every((r) => r.compact === '1')
    && b0.quietText === null && !b0.hasEmpty,
  JSON.stringify({ ids: b0.ids, compacts: b0.rows.map((r) => r.compact) }))

// 把 B1/B2 的 updatedAt 推到 3 天前且仍 idle → 两层皆空，进入精简安静态
await bOnly.page.evaluate(() => {
  const st = window.__stubState
  const byId = Object.assign({}, st.sessions.byId)
  for (const id of Object.keys(byId)) byId[id] = Object.assign({}, byId[id], { updatedAt: Date.now() - 3 * 86400e3 })
  window.__set(st.sessions.ids, byId, new Map())
})
await bOnly.page.waitForTimeout(700)
// R237：两层皆空时窄版先收成待机胶囊；点开胶囊才显示 R230 原精简 .quiet 安静态
if (await bOnly.page.locator('.dsh-pitwall-standby').count() > 0) {
  await bOnly.page.locator('.dsh-pitwall-standby').click()
  await bOnly.page.waitForTimeout(350)
}
const q0 = await bOnly.page.evaluate(snap)
check('A 类与 B 类（1 小时内）两层皆空（哪怕有 idle 旧会话）：显示精简安静态文案',
  q0.quietText === '当前没有进行中或待处理的对话' && q0.ids.length === 0, JSON.stringify({ quiet: q0.quietText }))

check('窄版安静态不渲染 .empty 大插画与「开个新会话」引导文案，底栏照常保留',
  !q0.hasEmpty && !q0.hasEmptyArt && !q0.hasNewSessionCopy && q0.footH >= 24,
  `hasEmpty=${q0.hasEmpty} footH=${q0.footH} footBottomText=${q0.quietText}`)

check('窄版安静态整张卡片自动收缩得很小（高 ≤175px、inline height 为空、底边不出屏）',
  q0.h <= 175 && q0.inlineH === '' && q0.bottom <= q0.vh, `h=${q0.h} bottom=${q0.bottom} vh=${q0.vh}`)

// 切回满宽验证满宽空态大插画与「开个新会话」文案完全不变
await contextMenu(bOnly.page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
await bOnly.page.click('.dsh-pitwall-menu [data-r239-width="1"]')
await bOnly.page.waitForTimeout(700)
const qFull = await bOnly.page.evaluate(snap)
check('同样全 idle 切回满宽：满宽仍正常显示 idle 行（不受影响）',
  qFull.mode === 'full' && qFull.ids.length >= 3 && !qFull.hasNewSessionCopy,
  `mode=${qFull.mode} rows=${qFull.ids.length}`)
await bOnly.ctx.close()

// 满宽真正空列表（0 会话）时空插画与引导文案原样保留
const fxEmpty = buildFixture([], 'NONE')
const emp = await openCompact({ fx: fxEmpty, ls: Object.assign({}, baseLs, { width: 'full' }) })
const empFull = await emp.page.evaluate(snap)
check('满宽空列表空态完全不变（.empty + 大插画 + 「开个新会话」文案原样在）',
  empFull.mode === 'full' && empFull.hasEmpty && empFull.hasEmptyArt && empFull.hasNewSessionCopy,
  `mode=${empFull.mode} hasEmpty=${empFull.hasEmpty} hasArt=${empFull.hasEmptyArt}`)
await emp.ctx.close()

// ── ⑥ 十几条活跃行超视口：卡片封顶不出屏、.body 可滚动到底 ──────────────────────────
const manyRunSpecs = []
for (let i = 0; i < 14; i += 1) manyRunSpecs.push({ id: 'R' + i, ageMin: i + 1, status: { running: true }, statePhase: 'run' })
const fxMany = buildFixture(manyRunSpecs, 'R0')
const many = await openCompact({ fx: fxMany, vh: 480, ls: Object.assign({}, baseLs, { dragh: '800' }) })
const many0 = await many.page.evaluate(snap)
check('窄版 14 个活跃行全渲染不截断，卡片高度封顶（≤ vh−20+1）且底边不出屏、顶边 ≥0、不吃 dragh=800',
  many0.rows.length === 14 && many0.h <= many0.vh - 20 + 1 && many0.bottom <= many0.vh && many0.top >= 0 && many0.inlineH === '',
  `rows=${many0.rows.length} h=${many0.h} top=${many0.top} bottom=${many0.bottom} vh=${many0.vh}`)

const mScroll = await many.page.evaluate(() => {
  const b = document.querySelector('.dsh-pitwall-body')
  b.scrollTop = b.scrollHeight
  return new Promise((res) => setTimeout(() => {
    const rows = Array.from(b.querySelectorAll('.dsh-pitwall-row'))
    const last = rows[rows.length - 1].getBoundingClientRect()
    const br = b.getBoundingClientRect()
    res({ st: b.scrollTop, max: b.scrollHeight - b.clientHeight, lastVisible: last.bottom <= br.bottom + 1 && last.top >= br.top - 1 })
  }, 300))
})
check('窄版超视口时 .body overflow-y:auto 内滚可到底（scrollTop 到顶差 ≤2，最后一行完整可见）',
  many0.bodySH > many0.bodyCH && many0.overflowY === 'auto' && mScroll.max > 0 && Math.abs(mScroll.st - mScroll.max) <= 2 && mScroll.lastVisible,
  `scrollH=${many0.bodySH} clientH=${many0.bodyCH} st=${mScroll.st} max=${mScroll.max}`)
await many.ctx.close()

// ── ⑦ 窄版「本工作区 / 全部」scope 按钮照常工作 ──────────────────────────────────
const fxScope = buildFixture([
  { id: 'S_RUN', ageMin: 2, cwd: 'D:/work', status: { running: true }, statePhase: 'run' },
  { id: 'S_RUN2', ageMin: 3, cwd: 'D:/work', status: { running: true }, statePhase: 'run' },
  { id: 'S_DONE_OTHER', ageMin: 20, cwd: 'D:/other-proj', status: { completionUnread: true } },
], 'S_RUN')
const scPage = await openCompact({ fx: fxScope, ls: baseLs })
const sc0 = await scPage.page.evaluate(snap)
await scPage.page.evaluate(() => { document.querySelectorAll('.dsh-pitwall-seg button')[0].click() })
await scPage.page.waitForTimeout(500)
const scWork = await scPage.page.evaluate(snap)
await scPage.page.evaluate(() => { document.querySelectorAll('.dsh-pitwall-seg button')[1].click() })
await scPage.page.waitForTimeout(500)
const scAll = await scPage.page.evaluate(snap)
check('窄版 scope 按钮正常：「全部」含外工作区未读行，点「本工作区」收起非本区行，再点「全部」恢复',
  sc0.ids.includes('S_DONE_OTHER') && !scWork.ids.includes('S_DONE_OTHER') && scWork.ids.includes('S_RUN')
    && scAll.ids.includes('S_DONE_OTHER'),
  JSON.stringify({ all0: sc0.ids, work: scWork.ids, all1: scAll.ids }))
await scPage.ctx.close()

await main.ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\nR230 窄版聚焦显示 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
