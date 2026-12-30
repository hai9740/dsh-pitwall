// R238 — 窄版意图优化（独占端口 9317）
// 先生拍板三项：① 紧迫度排序（等我久→失败→在跑→未读完成）② 底栏瘦身+低频管理入口收进表头右键菜单
//               ③ A/B 层轻分界（最近 1 小时）。满宽排序与底栏一字不改，R237 待机胶囊不受破坏。
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照。
import { startServer, launch, openBoard, contextMenu, expandMenuMore } from './harness.mjs'

const PORT = Number(process.env.R238_PORT || 9317)
const VW = 1200
const VH = 760
const EDGE = 10
const BASE_LS = {
  expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite',
  filter: 'all', showall: '1', demo: 'off',
}
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const now = Date.now()
const H = 3600000
const M = 60000
const item = (id, title, ageMs) => ({ id, title: 'R238 ' + title, cwd: 'D:/x', updatedAt: now - ageMs, blank: false, origin: 'user' })
const ALL = [
  item('W_LONG', '等我两小时', 2 * H),
  item('W_SHORT', '等我五分钟', 5 * M),
  item('F1', '失败一条', 30 * M),
  item('R1', '在跑一条', 40 * M),
  item('D1', '未读完成', 20 * M),
  item('B1', '一小时前分四十', 10 * M),
  item('B2', '一小时前分五十', 50 * M),
  item('OLD', '三小时前老空闲', 3 * H),
]
const BY_ID = {}
for (const r of ALL) BY_ID[r.id] = r
const STATUS = new Map([
  ['W_LONG', { pendingInteraction: { kind: 'approval' } }],
  ['W_SHORT', { pendingInteraction: { kind: 'question' } }],
  ['F1', { completionFailed: true }],
  ['R1', { running: true }],
  ['D1', { completionUnread: true }],
])

const HOST_SCRIPT = `
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    if (u.indexOf('/plugin/dsh-pitwall/archive') >= 0) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ids: ['ARC1'], items: [{ id: 'ARC1', title: '归档样本' }] }) });
    }
    if (u.indexOf('/plugin/dsh-pitwall/trash') >= 0) {
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, items: [{ id: 'TR1', title: '回收站样本', at: Date.now() }] }) });
    }
    return origFetch.apply(this, arguments);
  };
`

const snap = () => {
  const cap = document.querySelector('.dsh-pitwall-standby')
  const card = document.querySelector('.dsh-pitwall-card')
  const foot = card ? card.querySelector('.dsh-pitwall-foot') : null
  const sep = card ? card.querySelector('[data-compact-sep="1"]') : null
  const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-row')) : []
  const rect = (el) => {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), h: +r.height.toFixed(1), w: +r.width.toFixed(1) }
  }
  const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
  let rules = -1
  try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
  const sepStyle = sep ? getComputedStyle(sep) : null
  const itemOf = (id) => {
    const el = rows.find((r) => r.getAttribute('data-rowid') === id)
    if (!el) return null
    const sub = el.querySelector('.dsh-pitwall-sub')
    return {
      id, h: +el.getBoundingClientRect().height.toFixed(1),
      compact: el.getAttribute('data-compact'),
      subDisplay: sub ? getComputedStyle(sub).display : 'none',
    }
  }
  return {
    cap: rect(cap), capText: cap ? cap.textContent.trim() : null,
    card: rect(card), mode: card ? card.getAttribute('data-mode') : null,
    nodeSkin: (() => { const n = document.querySelector('.dsh-pitwall-node'); return n ? n.getAttribute('data-skin') : null })(),
    ids: rows.map((r) => r.getAttribute('data-rowid')),
    rowInfo: rows.map((r) => itemOf(r.getAttribute('data-rowid'))),
    sep: sep ? { rect: rect(sep), text: sep.textContent.trim(), borderTop: sepStyle.borderTopWidth, fontSize: sepStyle.fontSize, top: sep.getBoundingClientRect().top } : null,
    footText: foot ? foot.textContent.trim() : null,
    footH: foot ? +foot.getBoundingClientRect().height.toFixed(1) : null,
    footBadges: foot ? Array.from(foot.querySelectorAll('.dsh-pitwall-badge')).map((b) => b.textContent.trim()) : [],
    footJump: (() => { const b = foot && foot.querySelector('.dsh-pitwall-jump'); return b ? { text: b.textContent.trim(), title: b.title } : null })(),
    statusParts: foot ? Array.from(foot.querySelectorAll('[data-r241-k]')).map((el) => {
      const dot = el.querySelector('i')
      const shortEl = el.querySelector('[data-r241-short]')
      const numEl = el.querySelector('b')
      return { k: el.getAttribute('data-r241-k'), text: el.textContent.trim(), title: el.title,
        shortText: shortEl ? shortEl.textContent.trim() : null,
        shortDisplay: shortEl ? getComputedStyle(shortEl).display : null,
        dotBg: dot ? getComputedStyle(dot).backgroundColor : null,
        markColor: shortEl ? getComputedStyle(shortEl).color : null,
        // 方案 D：可见文字是 <b> 数字、数字本身按语义色着色（markColor 旧字段读的是单字，已隐藏）
        num: numEl ? numEl.textContent.trim() : null, numColor: numEl ? getComputedStyle(numEl).color : null }
    }) : [],
    statusAria: foot && foot.querySelector('[data-r241-status="1"]') ? foot.querySelector('[data-r241-status="1"]').getAttribute('aria-label') : null,
    footSkin: !!(foot && foot.querySelector('.dsh-pitwall-skin')),
    footArchived: !!(foot && foot.querySelector('.dsh-pitwall-archived')),
    footTrash: !!(foot && foot.querySelector('.dsh-pitwall-trash')),
    footGroups: foot ? foot.querySelectorAll('.dsh-pitwall-group').length : 0,
    rules,
    quietText: (() => { const q = card && card.querySelector('.dsh-pitwall-quiet'); return q ? q.textContent.trim() : null })(),
    storeSkin: localStorage.getItem('dsh-pitwall:skin'),
    storeHidden: localStorage.getItem('dsh-pitwall:hidden'),
  }
}

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: ['ARC1'] })
const browser = await launch()
const pageErrors = []
const consoleErrors = []
let ctx
let page
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1000, hour: 14,
    context: { viewport: { width: VW, height: VH }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((ls) => {
        const state = { ready: true, subs: new Set() }
        const svc = {
          mark: () => Promise.resolve(),
          readingReady: {
            getSnapshot: () => state.ready,
            subscribe: (fn) => { state.subs.add(fn); return () => { state.subs.delete(fn) } },
          },
        }
        window.sessionStatusStub.mark = svc.mark
        window.sessionStatusStub.readingReady = svc.readingReady
        window.__rr = { setReady: (v) => { state.ready = v; Array.from(state.subs).forEach((f) => { try { f() } catch (_) {} }) } }
        localStorage.clear()
        for (const [k, v] of Object.entries(ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 'OLD'
      }, BASE_LS)
      await p.evaluate((s) => { eval(s) }, HOST_SCRIPT)
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })

  // 写 localStorage 与 session 夹具，并强制重渲染
  const setScenario = async (ls, ids, status) => {
    await page.evaluate((arg) => {
      localStorage.clear()
      for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
      window.__set(arg.ids, arg.byId, new Map(arg.status))
      window.dispatchEvent(new Event('resize'))
      window.dispatchEvent(new StorageEvent('storage', { key: 'dsh-pitwall:hidden', newValue: arg.ls.hidden || null }))
    }, { ls, ids: ids.map((x) => (typeof x === 'string' ? x : x.id)), byId: BY_ID, status: status || [] })
    await page.waitForTimeout(500)
  }
  // ── 0. R237 待机态：无任务胶囊 → 点击展开 → 有任务自动展开 ──────────────────────
  await setScenario(BASE_LS, ['OLD'], [])
  let s = await page.evaluate(snap)
  check('1a R237 无 A/B 任务：待机胶囊可见（空闲）、完整窄卡不渲染',
    s.cap !== null && s.capText === '空闲' && s.card === null, JSON.stringify({ cap: s.cap, text: s.capText }))
  await page.locator('.dsh-pitwall-standby').click()
  await page.waitForTimeout(400)
  s = await page.evaluate(snap)
  check('1b 点击胶囊展开完整窄版卡片，安静空态文案在',
    s.cap === null && s.card !== null && s.mode === 'compact' && (s.quietText || '').includes('当前没有进行中或待处理的对话'),
    JSON.stringify({ mode: s.mode, quiet: s.quietText }))
  await setScenario(BASE_LS, ALL, Array.from(STATUS.entries()))
  s = await page.evaluate(snap)
  check('1c 有 A 类任务出现后自动展开完整窄卡（胶囊消失），R237 状态机保持正常',
    s.cap === null && s.card !== null && s.mode === 'compact' && s.ids.includes('W_LONG'),
    JSON.stringify({ mode: s.mode, ids: s.ids }))

  // ── 1. 紧迫度排序（A 层） + B 层时间近远 + A/B 轻分界 ───────────────────────────
  const wantA = ['W_LONG', 'W_SHORT', 'F1', 'R1', 'D1']
  check('2 窄版 A 层精确按「等我久 → 等我短 → 失败 → 在跑 → 未读完成」排序',
    s.ids.slice(0, 5).join(',') === wantA.join(','), JSON.stringify(s.ids))
  check('3 A/B 之间出现极细分界线与极小标「最近 1 小时」，高度增加 ≤20px',
    s.sep !== null && s.sep.text === '最近 1 小时' && parseFloat(s.sep.borderTop) >= 1 && s.sep.rect.h <= 20
      && parseFloat(s.sep.fontSize) <= 10,
    JSON.stringify(s.sep))
  check('4 分界线后的 B 层仍按时间近远排列，且为紧凑单行',
    s.ids.slice(5).join(',') === 'B1,B2' && s.rowInfo.filter((r) => r.id === 'B1' || r.id === 'B2')
      .every((r) => r.compact === '1' && r.subDisplay === 'none' && r.h < 24),
    JSON.stringify(s.rowInfo.filter((r) => r.id === 'B1' || r.id === 'B2')))
  const sepBetween = s.sep !== null && s.sep.top > s.card.top && s.sep.top < s.card.bottom
    && s.ids.indexOf('D1') < s.ids.indexOf('B1')
  check('5 分界线位于 A 末行与 B 首行之间，不重复文字、不另起组头',
    sepBetween && s.footGroups === 0, JSON.stringify({ sepTop: s.sep && s.sep.top, footGroups: s.footGroups }))

  // ── 2. 纯函数 sortCompactUrgent / compactTierRows ──────────────────────────────
  const pure = await page.evaluate(() => {
    const T = window.__spec.factory((n) => (n === 'react' ? React : undefined)).__test
    const t0 = 1700000000000
    const rows = [
      { id: 'wShort', phase: 'wait', waitMs: 5 * 60000, at: t0 - 5 * 60000 },
      { id: 'fOld', phase: 'fail', at: t0 - 40 * 60000 },
      { id: 'r2', phase: 'run', at: t0 - 10000 },
      { id: 'd1', phase: 'done', at: t0 - 5 * 60000 },
      { id: 'wLong', phase: 'wait', waitMs: 2 * 3600000, at: t0 - 2 * 3600000 },
      { id: 'r1', phase: 'run', at: t0 - 3600000 },
      { id: 'fNew', phase: 'fail', at: t0 - 10 * 60000 },
      { id: 'doneNew', phase: 'done', at: t0 - 60000 },
      { id: 'b1', phase: 'idle', at: t0 - 60000 },
    ]
    const copy = rows.map((r) => Object.assign({}, r))
    const sorted = T.sortCompactUrgent(rows)
    const tiers = T.compactTierRows(rows, t0)
    return {
      order: sorted.map((r) => r.id),
      inputUnchanged: rows.map((r) => r.id).join(',') === copy.map((r) => r.id).join(','),
      aOrder: tiers.a.map((r) => r.id),
      bOrder: tiers.b.map((r) => r.id),
      zh: T.DICT.zh.compactRecent,
      en: T.DICT.en.compactRecent,
      missingWaitMs: T.sortCompactUrgent([
        { id: 'newNoWait', phase: 'wait', at: t0 - 1000 },
        { id: 'oldNoWait', phase: 'wait', at: t0 - 3600000 },
      ]).map((r) => r.id),
    }
  })
  check('6 纯函数 sortCompactUrgent：等 2h → 等 5min → 新失败 → 旧失败 → 在跑稳定保持入参序 → 新完成 → 旧完成',
    pure.order.join(',') === 'wLong,wShort,fNew,fOld,r2,r1,doneNew,d1', JSON.stringify(pure.order))
  check('7 纯函数不修改入参数组；waitMs 缺失时按 at 升序（旧请求在前）',
    pure.inputUnchanged && pure.missingWaitMs.join(',') === 'oldNoWait,newNoWait',
    JSON.stringify({ unchanged: pure.inputUnchanged, missing: pure.missingWaitMs }))
  check('8 compactTierRows 的 A 层走紧迫度排序、B 层保持原时间近远顺序',
    pure.aOrder.join(',') === pure.order.join(',') && pure.bOrder.join(',') === 'b1',
    JSON.stringify({ a: pure.aOrder, b: pure.bOrder }))
  check('9 DICT.zh/en 新增 compactRecent（最近 1 小时 / Last hour）',
    pure.zh === '最近 1 小时' && pure.en === 'Last hour', JSON.stringify({ zh: pure.zh, en: pure.en }))

  // ── 3. 窄版底栏瘦身 + 管理入口收进表头右键菜单 ─────────────────────────────────
  // R241：窄版底栏压薄为细状态带，状态计数改「语义色点 + 数字 + 单字短标」，title/aria 仍给全称
  // R255：语义色从独立圆点移到单字上（跑/等/败 + 数字），紧凑度不变、含义仍由颜色+单字+全称三路给出。
  // 方案 D（先生拍板纯数字着色）：单字隐藏，只显示数字、数字本身按语义色着色（含义由颜色 + 全称两路给出）。
  check('10 窄版底栏只含紧凑状态数字（方案D 纯数字着色：数字按语义色着色三色互异、单字隐藏，title/aria 全称），不含已归档/回收站/换肤/隐藏恢复/今日完成',
    s.footText !== null && s.footH <= 34
      && ['已归档', '回收站', '换肤', '隐藏恢复', '今日完成', '本周完成', '本月完成'].every((k) => !s.footText.includes(k))
      && ['run', 'wait', 'fail'].every((k) => s.statusParts.some((p) => p.k === k && /\d/.test(p.text)
        && p.num && p.numColor && p.numColor !== 'rgba(0, 0, 0, 0)' && p.shortDisplay === 'none'))
      && new Set(s.statusParts.map((p) => p.numColor)).size === 3
      && ['在跑', '待处理', '失败'].every((k) => s.statusParts.some((p) => p.title && p.title.includes(k))
        && (s.statusAria || '').includes(k))
      && !s.footSkin && !s.footArchived && !s.footTrash,
    JSON.stringify({ footText: s.footText, footH: s.footH, status: s.statusParts, aria: s.statusAria }))
  // R241：窄版删「定位当前」，但「入口不丢」的原意图在满宽验
  check('11 窄版无「定位当前」，满宽仍有且点击可用',
    s.footJump === null && !s.footText.includes('定位当前'),
    JSON.stringify({ compactFootJump: s.footJump }))
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
  await page.waitForTimeout(450)
  const fullJump = await page.evaluate(() => {
    const b = document.querySelector('.dsh-pitwall-foot .dsh-pitwall-jump')
    return b ? { text: b.textContent.trim(), title: b.title } : null
  })
  await page.click('.dsh-pitwall-jump')
  await page.waitForTimeout(150)
  const jumpOk = await page.evaluate(() => document.querySelector('.dsh-pitwall-row[data-jump="1"]') !== null)
  check('11b 满宽「定位当前」保留点击提示且点下高亮当前行',
    fullJump !== null && fullJump.text === '定位当前' && (fullJump.title || '').includes('滚到当前会话') && jumpOk,
    JSON.stringify({ fullJump, jumpOk }))
  await page.click('.dsh-pitwall-w')
  await page.waitForTimeout(450)

  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await expandMenuMore(page)
  const menu = await page.evaluate(() => {
    const m = document.querySelector('.dsh-pitwall-menu')
    if (!m) return null
    const txt = (sel) => { const b = m.querySelector(sel); return b ? { text: b.textContent.trim(), title: b.title || '', aria: b.getAttribute('aria-label') || '' } : null }
    return {
      skin: txt('.dsh-pitwall-skin'),
      archived: txt('.dsh-pitwall-archived'),
      trash: txt('.dsh-pitwall-trash'),
      hidden: Array.from(m.querySelectorAll('button')).find((b) => b.textContent.includes('恢复') && b.textContent.includes('已隐藏')) || null,
      manageLabel: Array.from(m.querySelectorAll('.dsh-pitwall-menu-label')).some((x) => x.textContent.trim() === '管理'),
    }
  })
  check('12 表头右键菜单新增「管理」分区，换肤/已归档/回收站入口均在（隐藏恢复随隐藏出现）',
    menu !== null && menu.manageLabel && menu.skin !== null && menu.skin.text === '◐' && menu.skin.title.length > 0
      && menu.archived !== null && menu.archived.text.includes('已归档') && menu.archived.title.length > 0
      && menu.trash !== null && menu.trash.text.includes('回收站') && menu.trash.title.length > 0,
    JSON.stringify(menu))
  await page.locator('.dsh-pitwall-menu .dsh-pitwall-archived').click()
  await page.waitForTimeout(500)
  const archivePop = await page.evaluate(() => {
    const p = document.querySelector('.dsh-pitwall-archivepop')
    return p ? { aria: p.getAttribute('aria-label'), rows: p.querySelectorAll('.dsh-pitwall-archivepop-row').length } : null
  })
  check('13 点菜单「已归档」真弹出归档面板（原回调与文案不丢）',
    archivePop !== null && archivePop.aria === '已归档会话' && archivePop.rows === 1, JSON.stringify(archivePop))
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await expandMenuMore(page)
  await page.locator('.dsh-pitwall-menu .dsh-pitwall-skin:not(.dsh-pitwall-iconstyle)').click()
  await page.waitForTimeout(300)
  s = await page.evaluate(snap)
  check('14 点菜单「◐ 换肤」切皮肤生效（原回调与 aria-label 保留）',
    s.storeSkin === 'biotech' && s.nodeSkin === 'biotech', JSON.stringify({ skin: s.storeSkin, node: s.nodeSkin }))

  // 隐藏恢复入口：先把 R1 藏掉，再从菜单恢复
  await setScenario(Object.assign({}, BASE_LS, { hidden: 'R1' }), ALL, Array.from(STATUS.entries()))
  s = await page.evaluate(snap)
  check('15 窄版已隐藏会话不走底栏、列表真被隐藏',
    !s.ids.includes('R1') && !s.footText.includes('隐藏'), JSON.stringify({ ids: s.ids, foot: s.footText }))
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await expandMenuMore(page)
  const hiddenMenu = await page.evaluate(() => {
    const m = document.querySelector('.dsh-pitwall-menu')
    const b = m && Array.from(m.querySelectorAll('button')).find((x) => x.textContent.includes('已隐藏'))
    return b ? { text: b.textContent.trim(), title: b.title } : null
  })
  check('15b 有隐藏会话时菜单出现「已隐藏 · 恢复」入口',
    hiddenMenu !== null && hiddenMenu.text.includes('已隐藏') && hiddenMenu.title.length > 0, JSON.stringify(hiddenMenu))
  await page.locator('.dsh-pitwall-menu button', { hasText: '已隐藏' }).click()
  await page.waitForTimeout(350)
  s = await page.evaluate(snap)
  check('16 菜单「已隐藏 · 恢复」一键恢复会话', s.ids.includes('R1') && s.storeHidden === null,
    JSON.stringify({ hasR1: s.ids.includes('R1'), hidden: s.storeHidden }))

  // ── 4. 只有 A / 只有 B 不出现分界 ───────────────────────────────────────────────
  await setScenario(BASE_LS, ['W_LONG', 'OLD'], [['W_LONG', { pendingInteraction: { kind: 'approval' } }]])
  s = await page.evaluate(snap)
  check('17 只有 A 层时无 A/B 分界线', s.sep === null && s.ids.length === 1, JSON.stringify(s.ids))
  await setScenario(BASE_LS, ['B1', 'OLD'], [])
  s = await page.evaluate(snap)
  check('18 只有 B 层时无 A/B 分界线，B 层仍紧凑单行',
    s.sep === null && s.ids.length === 1 && s.rowInfo[0].compact === '1', JSON.stringify(s.rowInfo))

  // ── 5. 满宽底栏与满宽排序不变 ───────────────────────────────────────────────────
  await setScenario(BASE_LS, ALL, Array.from(STATUS.entries()))
  // R240：窄版已无表头 .w，改走底栏右键菜单「展开成全宽」
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
  await page.waitForTimeout(450)
  s = await page.evaluate(snap)
  check('19 满宽底栏保留全部管理入口（含 ◐ 换肤、已归档、回收站）',
    s.mode === 'full' && s.footSkin && s.footArchived && s.footTrash
      && s.footText.includes('已归档') && s.footText.includes('回收站') && s.footText.includes('定位当前'),
    JSON.stringify({ mode: s.mode, foot: s.footText, skin: s.footSkin, arch: s.footArchived, trash: s.footTrash }))
  const fullFirstWait = s.ids.filter((id) => id.startsWith('W_'))
  const fullDoneIdx = s.ids.indexOf('D1')
  const fullRunIdx = s.ids.indexOf('R1')
  check('20 满宽排序不变（phaseRank + prevOrder）：未读完成仍在在跑之前，两等我仍在失败之前，B 层与老空闲回归',
    fullFirstWait.length === 2 && s.ids.indexOf('F1') > s.ids.indexOf('W_SHORT')
      && fullDoneIdx >= 0 && fullRunIdx > fullDoneIdx
      && s.ids.includes('B1') && s.ids.includes('OLD'),
    JSON.stringify(s.ids))

  // ── 6. CSS 预算、0 pageerror、0 hooks 报错 ─────────────────────────────────────
  const hooksStatic = await page.evaluate(() => {
    const body = window.__spec.factory.toString()
    return { hasBody: body.length > 1000, hasSortUrgent: body.includes('function sortCompactUrgent'), hasCompactFoot: body.includes('compactFoot') }
  })
  // Row 副标题 <b> 数组是基线既有的 React dev key 提示（与 R238 无关），实时报错仍一律判红
  const realConsoleErrors = consoleErrors.filter((x) => !/unique "key" prop/.test(x))
  check('21 CSS 规则数 <1000、0 pageerror、0 hooks 报错（React 树稳定渲染）',
    s.rules > 0 && s.rules < 1000 && pageErrors.length === 0 && realConsoleErrors.length === 0
      && hooksStatic.hasBody && hooksStatic.hasSortUrgent && hooksStatic.hasCompactFoot,
    JSON.stringify({ rules: s.rules, pageErrors, consoleErrors: realConsoleErrors, hooks: hooksStatic }))
  console.log('\n结果：' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
