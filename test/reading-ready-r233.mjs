// R233 — 窄版 readingReady 阅读基线防闪烁 + 未同步时禁一键已完成
// （先生针对新版 DSH 只勾选「优化 1：readingReady 基线防闪烁」，其他优化项一律不做）
//
// 官方 sessionStatus.readingReady 是 HostObservable<boolean>（getSnapshot/subscribe），未同步完成时：
//   · 窄版不再先闪「当前没有进行中或待处理的对话」再改口；重连塌空期间用上次就绪窄版行缓存防闪；
//   · 无缓存且列表空时显示紧凑「正在同步阅读状态…」（复用 .dsh-pitwall-quiet，不新增 CSS 规则）；
//   · markSessions 实时读 readReadingReady 兜底拦截 svc.mark，组头「一键已完成」原生 disabled；
//   · 老测试桩 / 旧宿主没有 readingReady 时一律按已就绪处理（向后兼容红线）。
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R233_PORT || 9267)
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const now = Date.now()
const sessions = {}
const byId = {}
for (const id of ['u1', 'u2', 'u3', 'd1', 'd2', 'i1', 'i2']) {
  byId[id] = { id, title: 'R233 会话 ' + id, cwd: 'D:/x', updatedAt: now - 3 * 86400e3, blank: false, origin: 'user' }
  sessions[id] = { total: 1000, failed: false, ctx: null, todos: null, events: null, title: byId[id].title, cwd: 'D:/x', phase: 'idle' }
}
const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()

// 注入可控 sessionStatus 服务（含 readingReady HostObservable + mark 计数；legacy=true 时不挂 readingReady）
async function injectService(p, opts) {
  await p.evaluate((cfg) => {
    const state = { ready: cfg.initialReady, subs: new Set(), markCalls: [] }
    const svc = {
      mark: (id, unread) => { state.markCalls.push([id, unread === true]); return Promise.resolve() },
    }
    if (!cfg.legacy) {
      svc.readingReady = {
        getSnapshot: () => state.ready,
        subscribe: (fn) => { state.subs.add(fn); return () => { state.subs.delete(fn) } },
      }
    }
    window.__rr = {
      setReady: (v) => { state.ready = v; Array.from(state.subs).forEach((f) => { try { f() } catch (_) {} }) },
      // 只改 getSnapshot 值、不发通知（测 markSessions 实时读取兜底、不靠 React 闭包旧 state）
      setSnapshotOnly: (v) => { state.ready = v },
      calls: () => state.markCalls.slice(),
      subCount: () => state.subs.size,
    }
    if (window.uiSessionStub) window.uiSessionStub.sessionStatus = svc
    else if (window.sessionStatusStub) Object.assign(window.sessionStatusStub, svc)
    // 记录挂载以来 DOM 里出现过的窄版「安静空态」文案（防先报安静再改口闪烁）
    window.__quietEmptySeen = []
    const scan = () => {
      document.querySelectorAll('.dsh-pitwall-quiet:not([data-syncing="1"])').forEach((el) => {
        if ((el.textContent || '').includes('当前没有进行中或待处理的对话')) window.__quietEmptySeen.push(Date.now())
      })
    }
    new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, characterData: true })
  }, opts)
}

const narrowLs = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1' }
const fullLs = { expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1' }

const snapNarrow = () => {
  const card = document.querySelector('.dsh-pitwall-card')
  const quiet = card ? card.querySelector('.dsh-pitwall-quiet') : null
  const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-row')) : []
  return {
    mode: card ? card.getAttribute('data-mode') : null,
    ids: rows.map((el) => el.getAttribute('data-rowid')),
    phases: rows.map((el) => el.getAttribute('data-phase')),
    compacts: rows.map((el) => el.getAttribute('data-compact')),
    h: card ? +card.getBoundingClientRect().height.toFixed(1) : 0,
    quietText: quiet ? quiet.textContent.trim() : null,
    syncingAttr: quiet ? quiet.getAttribute('data-syncing') : null,
    quietSeenCount: (window.__quietEmptySeen || []).length,
  }
}

async function openBoardWith(opts) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1000, hour: 14,
    context: { viewport: { width: opts.width || 1000, height: opts.height || 900 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await injectService(p, opts.inject)
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__current = 'd1'
      }, { ls: opts.ls })
      await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.st))), { ids: opts.ids, byId: opts.byId, st: opts.status || {} })
    },
  })
  await page.waitForTimeout(600)
  return { ctx, page }
}

// ── 场景 1 + 2：窄版初始未就绪 → 就绪 → 重连塌空 → 恢复 ─────────────────────────
const aIds = ['u1', 'u2']
const aById = { u1: byId.u1, u2: byId.u2 }
const a = await openBoardWith({ ls: narrowLs, inject: { initialReady: false }, ids: aIds, byId: aById, status: {} })
const s0 = await a.page.evaluate(snapNarrow)
check('初始 readingReady=false 且无缓存：显示 readingSyncing 同步提示而非安静空态文案',
  s0.mode === 'compact' && s0.quietText === '正在同步阅读状态…' && s0.syncingAttr === '1' && !s0.quietText.includes('当前没有进行中'),
  JSON.stringify({ quietText: s0.quietText, syncingAttr: s0.syncingAttr }))
// R240 去表头 + R241 细底栏后紧凑骨架更贴合内容，下限 80→50、上限 175 不变
check('同步提示态复用紧凑骨架高度很小（卡片高 50–175px）', s0.h >= 50 && s0.h <= 175, `h=${s0.h}`)

await a.page.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map([['u1', { completionUnread: true }], ['u2', { completionUnread: true }]])), { ids: aIds, byId: aById })
await a.page.waitForTimeout(250)
// 基线随后下发：readingReady false → true
await a.page.evaluate(() => window.__rr.setReady(true))
await a.page.waitForTimeout(600)
const s1 = await a.page.evaluate(snapNarrow)
check('readingReady 就绪后窄版准确显示 2 条未读 A 层完整行（done、副标题非紧凑）',
  s1.quietText === null && s1.ids.length === 2 && ['u1', 'u2'].every((x) => s1.ids.includes(x)) && s1.phases.every((p) => p === 'done') && s1.compacts.every((c) => c !== '1'),
  JSON.stringify({ ids: s1.ids, phases: s1.phases }))
check('从挂载到就绪全过程从未闪过「安静空态」（MutationObserver 记录为 0）', s1.quietSeenCount === 0, `quietSeen=${s1.quietSeenCount}`)

// 模拟流重连：readingReady 先翻 false，statusMap 同时清空 completionUnread（未读字段重建中）
const hBeforeReconnect = s1.h
await a.page.evaluate(() => {
  window.__rr.setReady(false)
  window.__set(window.__stubState.sessions.ids, window.__stubState.sessions.byId, new Map())
})
await a.page.waitForTimeout(600)
const s2 = await a.page.evaluate(snapNarrow)
check('重连期间（readingReady=false 且 status 清空）：窄版行不塌空（仍是 u1/u2 两条 done）',
  s2.ids.length === 2 && ['u1', 'u2'].every((x) => s2.ids.includes(x)) && s2.quietText === null,
  JSON.stringify({ ids: s2.ids, phases: s2.phases }))
check('重连期间卡片高度保持稳定（与就绪时差 ≤4px）且仍没闪出安静空态',
  Math.abs(s2.h - hBeforeReconnect) <= 4 && s2.quietSeenCount === 0, `h ${hBeforeReconnect} → ${s2.h}`)

// 未就绪期间过滤掉已从 allRows 删除的 id（防脏缓存残留）
await a.page.evaluate(() => {
  const st = window.__stubState
  const nextIds = st.sessions.ids.filter((x) => x !== 'u2')
  const nextById = { u1: st.sessions.byId.u1 }
  window.__set(nextIds, nextById, new Map())
})
await a.page.waitForTimeout(500)
const s2b = await a.page.evaluate(snapNarrow)
check('未就绪缓存只保留当前仍存在的会话 id（u2 删除后窄版只剩 u1，不残留死行）',
  s2b.ids.length === 1 && s2b.ids[0] === 'u1', JSON.stringify(s2b.ids))

// 恢复 readingReady=true → 立刻呈现最新未读（u1 与新增的 u3）
await a.page.evaluate(() => {
  const byId2 = { u1: window.__stubState.sessions.byId.u1 || {}, u3: window.__stubState.sessions.byId.u1 }
  byId2.u3 = Object.assign({}, byId2.u1, { id: 'u3', title: 'R233 新增未读 u3' })
  window.__set(['u1', 'u3'], byId2, new Map([['u1', { completionUnread: true }], ['u3', { completionUnread: true }]]))
  window.__rr.setReady(true)
})
await a.page.waitForTimeout(600)
const s3 = await a.page.evaluate(snapNarrow)
check('readingReady 恢复 true 后立即按最新状态呈现（显示最新 u1/u3 未读行）',
  s3.quietText === null && s3.ids.length === 2 && s3.ids.includes('u1') && s3.ids.includes('u3') && s3.phases.every((p) => p === 'done'),
  JSON.stringify(s3.ids))
const subCountAfterMount = await a.page.evaluate(() => window.__rr.subCount())
check('readingReady.subscribe 正常订阅（挂载后订阅数为 1，非常驻循环）', subCountAfterMount === 1, `subCount=${subCountAfterMount}`)
await a.ctx.close()

// ── 场景 3：gack 一键已完成未就绪禁用 + markSessions 实时兜底 ─────────────────────
const fIds = ['d1', 'd2']
const fById = { d1: byId.d1, d2: byId.d2 }
const fStatus = { d1: { completionUnread: true }, d2: { completionUnread: true } }
const f = await openBoardWith({ ls: fullLs, width: 1100, height: 800, inject: { initialReady: false }, ids: fIds, byId: fById, status: fStatus })
const g0 = await f.page.evaluate(() => {
  const g = document.querySelector('.dsh-pitwall-gack')
  return g ? { disabled: g.disabled, title: g.title, aria: g.getAttribute('aria-label'), calls: window.__rr.calls().length } : null
})
check('readingReady=false 时「一键已完成」gack 存在且 disabled=true、aria-label 原样保留、title 为同步提示',
  g0 !== null && g0.disabled === true && (g0.aria || '').includes('一键已完成') && g0.title === '正在同步阅读状态…',
  JSON.stringify(g0))

await f.page.evaluate(() => {
  const g = document.querySelector('.dsh-pitwall-gack')
  g.click()
  g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await f.page.waitForTimeout(300)
const markAfterBlockedClick = await f.page.evaluate(() => window.__rr.calls().length)
check('未就绪时程序点击与派发 click 事件均不触发 svc.mark（mark 调用计数为 0）', markAfterBlockedClick === 0, `calls=${markAfterBlockedClick}`)

// 测实时兜底：先就绪通知一次让按钮解禁，随后只改 getSnapshot 值不发通知（React 闭包 state 仍是 true）
await f.page.evaluate(() => window.__rr.setReady(true))
await f.page.waitForTimeout(400)
const enabledBeforeSilent = await f.page.evaluate(() => { const g = document.querySelector('.dsh-pitwall-gack'); return g ? g.disabled : true })
await f.page.evaluate(() => {
  window.__rr.setSnapshotOnly(false) // 闭包 readingReady 仍 true，但实时快照已 false
  document.querySelector('.dsh-pitwall-gack').click()
})
await f.page.waitForTimeout(300)
const callsAfterStale = await f.page.evaluate(() => window.__rr.calls().length)
check('markSessions 实时读 readReadingReady 兜底：React 闭包未刷新但快照已为 false 时也不调 mark',
  enabledBeforeSilent === false && callsAfterStale === 0, `enabledBefore=${!enabledBeforeSilent} calls=${callsAfterStale}`)

await f.page.evaluate(() => window.__rr.setReady(true))
await f.page.waitForTimeout(400)
const gReady = await f.page.evaluate(() => {
  const g = document.querySelector('.dsh-pitwall-gack')
  return { disabled: g.disabled, title: g.title, calls: window.__rr.calls() }
})
await f.page.evaluate(() => document.querySelector('.dsh-pitwall-gack').click())
await f.page.waitForTimeout(300)
const callsReady = await f.page.evaluate(() => window.__rr.calls())
check('恢复 readingReady=true 后 gack 解禁（disabled=false），点击正常调 mark 标已读',
  gReady.disabled === false && gReady.title.length > 0 && callsReady.length >= 2 && callsReady.some((c) => c[0] === 'd1' && c[1] === false) && callsReady.some((c) => c[0] === 'd2' && c[1] === false),
  JSON.stringify(callsReady))
await f.ctx.close()

// ── 场景 4：老式 sessionStatus 桩（无 readingReady 属性）向后兼容 ─────────────────
const lIds = ['i1', 'i2']
const lById = { i1: byId.i1, i2: byId.i2 }
const legacyNarrow = await openBoardWith({ ls: narrowLs, inject: { legacy: true }, ids: lIds, byId: lById, status: {} })
// R237：老桩无 readingReady → 默认就绪，窄版全 idle 先收成待机胶囊；点开胶囊才显示原安静空态文案
if (await legacyNarrow.page.locator('.dsh-pitwall-standby').count() > 0) {
  await legacyNarrow.page.locator('.dsh-pitwall-standby').click()
  await legacyNarrow.page.waitForTimeout(350)
}
const ln = await legacyNarrow.page.evaluate(snapNarrow)
check('老桩无 readingReady → 窄版全 idle 不被误判为同步中（待机胶囊点开后仍是原安静空态文案）',
  ln.mode === 'compact' && ln.quietText === '当前没有进行中或待处理的对话' && ln.syncingAttr === null, JSON.stringify({ q: ln.quietText }))
await legacyNarrow.ctx.close()

const legacyFull = await openBoardWith({ ls: fullLs, width: 1100, height: 800, inject: { legacy: true }, ids: fIds, byId: fById, status: fStatus })
const lgBefore = await legacyFull.page.evaluate(() => { const g = document.querySelector('.dsh-pitwall-gack'); return g ? g.disabled : null })
await legacyFull.page.evaluate(() => { const g = document.querySelector('.dsh-pitwall-gack'); if (g) g.click() })
await legacyFull.page.waitForTimeout(300)
const lgCalls = await legacyFull.page.evaluate(() => window.__rr.calls().length)
check('老桩无 readingReady → 满宽一键已完成照常可用（disabled=false，点击调 mark）',
  lgBefore === false && lgCalls >= 2, `disabled=${lgBefore} calls=${lgCalls}`)
// 纯函数 readReadingReady 兜底规则核对（__test 导出）
const pureRr = await legacyFull.page.evaluate(() => {
  const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
  return [T.readReadingReady(null), T.readReadingReady({}), T.readReadingReady({ readingReady: true }), T.readReadingReady({ readingReady: { getSnapshot: () => true } }), T.readReadingReady({ readingReady: { getSnapshot: () => false } })]
})
await legacyFull.ctx.close()
check('纯函数 readReadingReady 回退规则：null/缺属性/裸 boolean 均 true，getSnapshot true/false 如实返回',
  JSON.stringify(pureRr) === JSON.stringify([true, true, true, true, false]), JSON.stringify(pureRr))

await browser.close()
server.close()
console.log(failed === 0 ? '\nR233 readingReady 防闪烁 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
