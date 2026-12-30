// R239 — 窄版专属 CompactRow 结构性重做 + 窄版表头精简（独占端口 9327）
// 先生原话：「你得重新优化窄版本中会话条目的元素显示，明确哪些元素该显示，哪些不该显示。
//            还有，它新的布局应该针对我的意图来优化，而不是直接使用普通版本的。」
// 追加：「像上面的看板等工作区，全部还有一些其他按钮，在窄本本中基本用不到的，应该优化掉。
//        但是像切换按钮这种，你得想办法放在一个合适的位置，既不占地方还不占地方，还很实用。」
// 支持 PITWALL_CLIENT 指向基线 client.js 做反假对照。
import fs from 'node:fs'
import path from 'node:path'
import { startServer, launch, openBoard, contextMenu } from './harness.mjs'

const PORT = Number(process.env.R239_PORT || 9327)
const SHOT_DIR = process.env.R239_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r239-shots')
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

const NOW = Date.now()
const M = 60000
const H = 3600000
const ids = ['W_WAIT', 'A_FAIL', 'A_RUN', 'K_RUN', 'A_DONE', 'B_12', 'B_59', 'OLD_3H']
const byId = {}
for (const id of ids) {
  const age = id === 'W_WAIT' ? 140 * M
    : id === 'A_FAIL' ? 20 * M
      : id === 'A_RUN' ? 2 * M
        : id === 'K_RUN' ? 1 * M
          : id === 'A_DONE' ? 8 * M
            : id === 'B_12' ? 12 * M
              : id === 'B_59' ? 59 * M : 3 * H
  byId[id] = {
    id, title: 'R239 ' + id, cwd: 'D:/pitwall/' + id,
    updatedAt: NOW - age, blank: false,
    origin: id === 'K_RUN' ? 'subagent' : 'user',
    parentId: id === 'K_RUN' ? 'A_RUN' : undefined,
  }
}
const statusSeed = [
  ['W_WAIT', { pendingInteraction: { kind: 'approval', answerable: true, key: 'r239-approval', displayReason: { zh: '允许读取测试目录' } } }],
  ['A_FAIL', { completionFailed: true }],
  ['A_RUN', { running: true }],
  ['K_RUN', { running: true }],
  ['A_DONE', { completionUnread: true }],
]
const stateSessions = {
  W_WAIT: { total: 45678, failed: 0, phase: 'wait', waitMs: 2 * H, cwd: byId.W_WAIT.cwd, title: byId.W_WAIT.title, model: { provider: 'anthropic', model: 'claude' }, ctx: { window: 100000, pressure: 91000 }, todos: null, events: null, verify: null },
  A_FAIL: { total: 1200, failed: 1, phase: 'fail', waitMs: 5 * M, cwd: byId.A_FAIL.cwd, title: byId.A_FAIL.title, model: { provider: 'openai', model: 'gpt' }, ctx: { window: 100000, pressure: 85000 }, todos: null, events: [{ kind: 'error', t: Date.now() - 2 * M, text: '工具超时未返回' }], verify: { lastEnd: 'error', lastToolError: 'TOOL_TIMEOUT', toolErrors: 1 } },
  A_RUN: { total: 23456, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.A_RUN.cwd, title: byId.A_RUN.title, model: { provider: 'anthropic', model: 'claude' }, ctx: { window: 100000, pressure: 92000 }, todos: { current: '整理测试清单', done: 1, total: 4 }, events: null, verify: null, tools: { count: 2, since: NOW - 4000 } },
  K_RUN: { total: 600, failed: 0, phase: 'run', waitMs: 10000, cwd: byId.K_RUN.cwd, title: byId.K_RUN.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: null },
  A_DONE: { total: 5000, failed: 0, phase: 'done', waitMs: 30000, cwd: byId.A_DONE.cwd, title: byId.A_DONE.title, model: { provider: 'anthropic', model: 'claude' }, ctx: null, todos: null, events: null, verify: { lastEnd: 'completed', toolErrors: 0 } },
  B_12: { total: 800, failed: 0, phase: 'idle', waitMs: 12 * M, cwd: byId.B_12.cwd, title: byId.B_12.title, model: { provider: 'openai', model: 'gpt' }, ctx: null, todos: null, events: null, verify: null },
  B_59: { total: 900, failed: 0, phase: 'idle', waitMs: 59 * M, cwd: byId.B_59.cwd, title: byId.B_59.title, model: null, ctx: null, todos: null, events: null, verify: null },
  OLD_3H: { total: 100, failed: 0, phase: 'idle', waitMs: 3 * H, cwd: byId.OLD_3H.cwd, title: byId.OLD_3H.title, model: null, ctx: null, todos: null, events: null, verify: null },
}

const FORBIDDEN = [
  '.dsh-pitwall-tok', '.dsh-pitwall-spk', '.dsh-pitwall-ctx', '.dsh-pitwall-avatar',
  '.dsh-pitwall-kidbtn', '.dsh-pitwall-ptag', '.dsh-pitwall-ans', '.dsh-pitwall-stop',
  '.dsh-pitwall-wage', '.bio-waite',
]
const HEADER_FORBIDDEN = ['.dsh-pitwall-pv', '.dsh-pitwall-rf', '.dsh-pitwall-dock', '.dsh-pitwall-w', '.dsh-pitwall-x', '.dsh-pitwall-grip']

const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()
const pageErrors = []
const hooksErrors = []
let ctx
let page
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1000, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.route('**/plugin**', async (route) => {
        const url = route.request().url()
        if (/archive/i.test(url)) { await route.continue(); return }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ at: Date.now(), source: 'seed', sessions: stateSessions, totals: {}, archived: [] }) })
      })
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
        window.__current = 'A_RUN'
        window.__answers = []
        const st = new Map()
        for (const [id, raw] of arg.status) {
          const s = Object.assign({}, raw)
          if (s.pendingInteraction) {
            s.pendingInteraction = Object.assign({}, s.pendingInteraction, {
              answer: (outcome) => { window.__answers.push([id, outcome]); return Promise.resolve() },
            })
          }
          st.set(id, s)
        }
        window.__set(arg.ids, arg.byId, st)
      }, { ls: BASE_LS, ids, byId, status: statusSeed })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { const txt = msg.text(); if (msg.type() === 'error' && /hooks|Rendered fewer|Rendered more/i.test(txt)) hooksErrors.push(txt) })

  const snap = () => {
    const FORBIDDEN = [
      '.dsh-pitwall-tok', '.dsh-pitwall-spk', '.dsh-pitwall-ctx', '.dsh-pitwall-avatar',
      '.dsh-pitwall-kidbtn', '.dsh-pitwall-ptag', '.dsh-pitwall-ans', '.dsh-pitwall-stop',
      '.dsh-pitwall-wage', '.bio-waite',
    ]
    const HEADER_FORBIDDEN = ['.dsh-pitwall-pv', '.dsh-pitwall-rf', '.dsh-pitwall-dock', '.dsh-pitwall-w', '.dsh-pitwall-x', '.dsh-pitwall-grip']
    const card = document.querySelector('.dsh-pitwall-card')
    const cap = document.querySelector('.dsh-pitwall-standby')
    const head = card ? card.querySelector('.dsh-pitwall-head') : null
    const foot = card ? card.querySelector('.dsh-pitwall-foot') : null
    const seg = (head || foot) ? (head || foot).querySelector('.dsh-pitwall-seg') : null
    const segBtns = seg ? Array.from(seg.querySelectorAll('button')) : []
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const infinite = [...document.querySelectorAll('.dsh-pitwall-card *')].filter((el) => {
      // R257：默认 lite 档保留在跑点主环（::before）+ 中心核（>i，dotcore 无限）——要的「还在动」信号；
      // 这里只数除在跑点之外的无限循环动画（装饰/呼吸类仍不许常驻）。
      if (el.closest && el.closest('.dsh-pitwall-dot[data-run="1"]') !== null) return false
      // R265：窄版补回未读循环层后，lite 档由 CSS display:none 关闭；隐藏节点不产生实际动画，不计入。
      if (el.getClientRects().length === 0) return false
      // R268/R271：提醒脉冲（≤3 行）与鲸鱼循环（≤3 条）是设计内的无限动画，由 meta.mjs 守上限；
      // 这里只放过这两类，其他装饰/呼吸类仍禁止常驻。
      if (el.closest && el.closest('.dsh-pitwall-rowalert, .bio-burst-loop') !== null) return false
      // R276：状态图标（.sico 及其内部层）的常驻动画是设计内动效；crisp 起按行 data-iloop 视口门控（视口内/临近视口的已渲染行，ICON_LOOP_LIMIT=999 为渲染桶上限），full 额外层只给视口内前 3 条 run 行（data-ilfull），由 meta.mjs 守住。
      if (el.closest && el.closest('.dsh-pitwall-sico') !== null) return false
      const a = getComputedStyle(el).animationName
      return a && a !== 'none' && /infinite/.test(getComputedStyle(el).animationIterationCount)
    }).map((el) => (typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '')))
    const rows = card ? Array.from(card.querySelectorAll('.dsh-pitwall-body .dsh-pitwall-row')) : []
    const rowOf = (id) => {
      const el = rows.find((r) => r.getAttribute('data-rowid') === id)
      if (!el) return null
      const sub = el.querySelector('.dsh-pitwall-sub')
      return {
        id,
        phase: el.getAttribute('data-phase'),
        compact: el.getAttribute('data-compact'),
        compactW: el.getAttribute('data-compact-w'),
        narrow: el.getAttribute('data-narrow'),
        kids: el.getAttribute('data-kids'),
        role: el.getAttribute('role'),
        tabIndex: el.getAttribute('tabindex'),
        title: el.getAttribute('title') || '',
        aria: el.getAttribute('aria-label') || '',
        subText: sub ? sub.textContent : null,
        subDisplay: sub ? getComputedStyle(sub).display : null,
        timeText: (el.querySelector('.dsh-pitwall-time') || {}).textContent || '',
        ttlText: (el.querySelector('.dsh-pitwall-ttl') || {}).textContent || '',
        hasSbar: !!el.querySelector('.dsh-pitwall-sbar'),
        hasDot: !!el.querySelector('.dsh-pitwall-dot'),
        hasUnread: !!el.querySelector('.bio-unread'),
        icon: (() => { const n = el.querySelector('.dsh-pitwall-pico')
          if (!n) return null
          const b = n.getBoundingClientRect()
          return { w: Math.round(b.width), h: Math.round(b.height), naturalW: n.naturalWidth, title: n.title || '' }
        })(),
        forbidden: FORBIDDEN.filter((sel) => !!el.querySelector(sel)),
        h: +el.getBoundingClientRect().height.toFixed(1),
      }
    }
    return {
      cap: cap ? cap.textContent.trim() : null,
      mode: card ? card.getAttribute('data-mode') : null,
      ids: rows.map((r) => r.getAttribute('data-rowid')),
      rows: rows.map((r) => rowOf(r.getAttribute('data-rowid'))),
      headForbidden: head ? HEADER_FORBIDDEN.filter((sel) => !!head.querySelector(sel)) : [],
      headText: head ? head.textContent.trim() : '',
      hasHead: !!head,
      segVisible: segBtns.filter((b) => b.getClientRects().length > 0).map((b) => ({ text: b.textContent.trim(), w: +b.getBoundingClientRect().width.toFixed(1), on: b.getAttribute('data-on'), pressed: b.getAttribute('aria-pressed'), title: b.title, ariaHidden: b.getAttribute('aria-hidden') })),
      segAll: segBtns.map((b) => ({ text: b.textContent.trim(), display: getComputedStyle(b).display, tabIndex: b.tabIndex, ariaHidden: b.getAttribute('aria-hidden'), toggle: b.getAttribute('data-scope-toggle') })),
      rules,
      infinite,
      showAllStored: localStorage.getItem('dsh-pitwall:showall'),
    }
  }
  const setScenario = async (ls, scenarioIds, status) => {
    await page.evaluate((arg) => {
      localStorage.clear()
      for (const [k, v] of Object.entries(arg.ls)) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'right', center: false, top: 10, corner: 'br' }))
      window.__current = 'A_RUN'
      window.__answers = []
      const st = new Map()
      for (const [id, raw] of arg.status) {
        const s = Object.assign({}, raw)
        if (s.pendingInteraction) {
          s.pendingInteraction = Object.assign({}, s.pendingInteraction, {
            answer: (outcome) => { window.__answers.push([id, outcome]); return Promise.resolve() },
          })
        }
        st.set(id, s)
      }
      window.__set(arg.ids, arg.byId, st)
    }, { ls, ids: scenarioIds, byId, status })
    await page.waitForTimeout(500)
  }

  fs.mkdirSync(SHOT_DIR, { recursive: true })
  // ── 0. R237 待机胶囊 → 有任务自动展开走 CompactRow ──────────────────────────────
  await setScenario(BASE_LS, ['OLD_3H'], [])
  let s = await page.evaluate(snap)
  check('1 R237 空闲待机胶囊仍在（无 A/B 任务时卡片收起）', s.cap !== null && s.mode === null, JSON.stringify({ cap: s.cap, mode: s.mode }))
  await page.screenshot({ path: path.join(SHOT_DIR, '01-standby-capsule.png') })
  await setScenario(BASE_LS, ids, statusSeed)
  s = await page.evaluate(snap)
  check('2 有任务后自动展开窄卡，R237 胶囊消失且渲染 CompactRow', s.cap === null && s.mode === 'compact' && s.rows.length > 0, JSON.stringify({ cap: s.cap, mode: s.mode, rows: s.rows.length }))

  // ── 1. R238 紧迫度排序与 A/B 分界 ──────────────────────────────────────────────
  const aIds = ['W_WAIT', 'A_FAIL', 'A_RUN', 'A_DONE']
  const bIds = ['B_12', 'B_59']
  check('3 R238 紧迫度排序与 A/B 分界仍生效（A 层四类在前、B 层 1h 内按近远在后、OLD 剔除）',
    s.ids.join(',') === aIds.concat(bIds).join(','), JSON.stringify(s.ids))
  await page.screenshot({ path: path.join(SHOT_DIR, '02-compact-rows-ab.png') })

  const waitRow = s.rows.find((r) => r.id === 'W_WAIT')
  const failRow = s.rows.find((r) => r.id === 'A_FAIL')
  const runRow = s.rows.find((r) => r.id === 'A_RUN')
  const doneRow = s.rows.find((r) => r.id === 'A_DONE')
  const b12 = s.rows.find((r) => r.id === 'B_12')
  const b59 = s.rows.find((r) => r.id === 'B_59')

  // ── 2. A 层专属行动卡 DOM 清单 ─────────────────────────────────────────────────
  check('4 A 层四类行均保留 sbar + dot + ttl + 一条专属 .sub 且无 data-compact',
    [waitRow, failRow, runRow, doneRow].every((r) => r && r.hasSbar && r.hasDot && r.ttlText !== '' && r.subDisplay !== 'none' && r.compact === null),
    JSON.stringify([waitRow, failRow, runRow, doneRow].map((r) => r && { id: r.id, sbar: r.hasSbar, dot: r.hasDot, sub: r.subDisplay, compact: r.compact })))
  check('5 A 层 wait 副行给出「待批准 + 等了 2h」一条理由',
    waitRow.subText.includes('待批准') && waitRow.subText.includes('等了2h') && !waitRow.subText.includes(' · 允许'),
    JSON.stringify(waitRow.subText))
  check('6 A 层 fail 副行给出报错摘要（verdict.code / 最近事件错误）',
    failRow.subText.includes('TOOL_TIMEOUT') || failRow.subText.includes('工具超时'), JSON.stringify(failRow.subText))
  check('7 A 层 run 副行给出「当前活动 · 一句话待办」且只一条',
    /跑工具/.test(runRow.subText) && runRow.subText.includes('整理测试清单') && runRow.subText.split(' · ').length === 2,
    JSON.stringify(runRow.subText))
  check('8 A 层 done 未读保留静态 bio-unread 星点、副行留空不撑高',
    doneRow.hasUnread && (doneRow.subText === null || doneRow.subText === '') && doneRow.h < 46,
    JSON.stringify({ unread: doneRow.hasUnread, sub: doneRow.subText, h: doneRow.h }))
  check('9 A 层不渲染满宽元素（R265 起状态动效层按需恢复），并恢复显示 12px ProviderIcon（R245）',
    [waitRow, failRow, runRow, doneRow].every((r) => r && r.forbidden.length === 0 && !r.timeText
      && r.icon !== null && r.icon.w === 12 && r.icon.h === 12 && r.icon.naturalW > 0),
    JSON.stringify([waitRow, failRow, runRow, doneRow].map((r) => r && r.icon)))
  check('10 外部契约保留：role/tabIndex/data-compact-w/data-narrow/data-kids 与 registerRow 均正常',
    [waitRow, failRow, runRow, doneRow].every((r) => r.role === 'listitem' && r.tabIndex !== null && r.compactW === '1' && r.narrow === '1')
      && runRow.kids === '1',
    JSON.stringify({ runKids: runRow.kids, compactW: runRow.compactW, narrow: runRow.narrow }))
  check('11 hover title 与 aria-label 含目录 / token / 子会话 / 报错详情（视觉精简 ≠ 信息丢失）',
    runRow.title.includes('D:/pitwall/A_RUN') && runRow.aria.includes('23.5k')
      && runRow.aria.includes('1 个子会话') && runRow.aria.includes('整理测试清单')
      && failRow.aria.includes('TOOL_TIMEOUT') && waitRow.title.includes('45,678'),
    JSON.stringify({ runTitle: runRow.title, runAria: runRow.aria, failAria: failRow.aria }))

  // ── 3. B 层真·单行紧凑 ──────────────────────────────────────────────────────────
  check('12 B 层 1h 内 idle 仅 dot + ttl + 相对时间，data-compact=1 且 .sub 隐藏无内容',
    [b12, b59].every((r) => r && r.compact === '1' && r.hasDot && r.ttlText !== ''
      && r.timeText !== '' && r.subDisplay === 'none' && (r.subText === '' || r.subText === null) && r.h < 24),
    JSON.stringify([b12, b59].map((r) => r && { id: r.id, h: r.h, time: r.timeText, sub: r.subText, display: r.subDisplay })))
  check('13 B 层不渲染任何副标题内容与满宽元素（R265 起状态动效层按需恢复），有来源的行恢复显示 10px ProviderIcon（R245）',
    [b12, b59].every((r) => r.forbidden.length === 0
      && (r.id === 'B_12'
        ? (r.icon !== null && r.icon.w === 10 && r.icon.h === 10 && r.icon.naturalW > 0)
        : r.icon === null)),
    JSON.stringify([b12, b59].map((r) => r && { icon: r.icon, forbidden: r.forbidden })))

  // ── 4. 行动按钮收进窄版行右键菜单 ───────────────────────────────────────────────
  await contextMenu(page.locator('.dsh-pitwall-row[data-rowid="W_WAIT"]'), { timeout: 4000 })
  const waitMenu = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-menu [role="menuitem"]'))
    .map((b) => ({ text: b.textContent.trim(), allow: b.getAttribute('data-r239-allow'), reject: b.getAttribute('data-r239-reject'), title: b.title })))
  check('14 窄版 wait 行右键菜单含「允许一次 / 拒绝」并沿用 hint 文案',
    waitMenu.some((b) => b.allow === '1' && b.text === '允许一次' && b.title.includes('放行'))
      && waitMenu.some((b) => b.reject === '1' && b.text === '拒绝' && b.title.includes('拒绝')),
    JSON.stringify(waitMenu.filter((b) => b.allow || b.reject)))
  await page.screenshot({ path: path.join(SHOT_DIR, '03-wait-row-menu.png') })
  await page.click('.dsh-pitwall-menu [data-r239-allow="1"]')
  await page.waitForTimeout(250)
  const answers = await page.evaluate(() => window.__answers)
  check('15 点「允许一次」触发 answer 回调且不白屏',
    answers.length === 1 && answers[0][0] === 'W_WAIT' && answers[0][1] === 'allowed-once'
      && (await page.evaluate(() => !!document.querySelector('.dsh-pitwall-card'))) === true,
    JSON.stringify(answers))
  await contextMenu(page.locator('.dsh-pitwall-row[data-rowid="A_RUN"]'), { timeout: 4000 })
  const runMenu = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-menu [role="menuitem"]'))
    .map((b) => ({ text: b.textContent.trim(), stop: b.getAttribute('data-r239-stop'), title: b.title })))
  check('16 窄版 run 行右键菜单含「停止这一轮」及二次确认提示',
    runMenu.some((b) => b.stop === '1' && b.text === '停止这一轮' && b.title.includes('只中止这一轮')),
    JSON.stringify(runMenu.filter((b) => b.stop)))
  await page.click('.dsh-pitwall-menu [data-r239-stop="1"]')
  await page.waitForTimeout(150)
  const armed = await page.evaluate(() => {
    const b = document.querySelector('.dsh-pitwall-menu [data-r239-stop="1"]')
    return b ? { text: b.textContent.trim(), armed: b.getAttribute('data-armed') } : null
  })
  check('17 停止按钮二次确认逻辑在菜单内复用（首次点击进入 armed）',
    armed !== null && armed.armed === '1' && armed.text.includes('再点一次'), JSON.stringify(armed))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)

  // ── 5. 窄版表头精简 + 微型切换钮 + 右键菜单可达 ────────────────────────────────
  check('18 窄版彻底移除整条 .dsh-pitwall-head，标题「看板」不在表头位置',
    s.hasHead === false && !s.headText.includes('看板'), JSON.stringify({ hasHead: s.hasHead, text: s.headText }))
  // R241：切换钮去按钮感，改 20×14px 轻量「全/本」微标（区间 16–24px）
  check('19 窄版底栏范围切换视觉上仅 1 枚 16–24px 轻量微标，隐藏兼容钮 aria-hidden/tabIndex=-1',
    s.segVisible.length === 1 && s.segVisible[0].w >= 16 && s.segVisible[0].w <= 24
      && s.segVisible[0].text === '全' && s.segVisible[0].on === '1' && s.segVisible[0].pressed === 'true'
      && s.segVisible[0].title.includes('当前：全部 · 点击切本工作区')
      && s.segAll.length === 3 && s.segAll.filter((b) => b.display === 'none' && b.ariaHidden === 'true' && b.tabIndex === -1).length === 2,
    JSON.stringify({ visible: s.segVisible, all: s.segAll }))
  await page.screenshot({ path: path.join(SHOT_DIR, '04-compact-header-after.png') })
  await page.click('.dsh-pitwall-seg button[data-scope-toggle="1"]')
  await page.waitForTimeout(400)
  const afterToggle = await page.evaluate(snap)
  check('20 点微型切换钮切「本工作区」→ 显示「本」态、data-on/aria-pressed 跟随 showAll 并持久化',
    afterToggle.segVisible.length === 1 && afterToggle.segVisible[0].text === '本'
      && afterToggle.segVisible[0].on === null && afterToggle.segVisible[0].pressed === 'false'
      && afterToggle.showAllStored === '0',
    JSON.stringify({ visible: afterToggle.segVisible, stored: afterToggle.showAllStored }))
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  const headMenu = await page.evaluate(() => Array.from(document.querySelectorAll('.dsh-pitwall-menu [role="menuitem"]'))
    .map((b) => ({ text: b.textContent.trim(), refresh: b.getAttribute('data-r239-refresh'), width: b.getAttribute('data-r239-width'), pv: b.getAttribute('data-r239-pv'), collapse: b.getAttribute('data-r239-collapse'), disabled: b.disabled === true, title: b.title })))
  check('21 窄版底栏右键菜单可达「刷新 / 展开成全宽 / 周期视图(置灰说明) / 收起」与贴左贴右',
    headMenu.some((b) => b.refresh === '1') && headMenu.some((b) => b.width === '1')
      && headMenu.some((b) => b.pv === '1' && b.disabled && b.title.includes('全宽'))
      && headMenu.some((b) => b.collapse === '1')
      && headMenu.some((b) => b.text === '贴左') && headMenu.some((b) => b.text === '贴右'),
    JSON.stringify(headMenu.slice(0, 8)))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  await page.click('.dsh-pitwall-seg button[data-scope-toggle="1"]')
  await page.waitForTimeout(400)

  // ── 6. 点击行 / 键盘 / CSS 预算 / 错误 ─────────────────────────────────────────
  await page.click('.dsh-pitwall-row[data-rowid="B_12"]')
  await page.waitForTimeout(200)
  const openedIds = await page.evaluate(() => window.__opened || [])
  check('22 点击 CompactRow 照常切会话（__opened 收到 B_12）', openedIds.includes('B_12'), JSON.stringify(openedIds))
  await page.locator('.dsh-pitwall-row[data-rowid="A_RUN"]').focus()
  await page.keyboard.press('ContextMenu')
  await page.waitForTimeout(250)
  const kbMenu = await page.evaluate(() => document.querySelectorAll('.dsh-pitwall-menu [data-r239-stop="1"]').length)
  check('23 键盘 ContextMenu 可用（弹出含「停止这一轮」的行菜单）', kbMenu === 1, 'stop=' + kbMenu)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  check('24 CSS 规则数 <1000（R272 新口径）、0 pageerror、0 hooks 报错、无多余无限循环动画（在跑点主环/核心、提醒脉冲、鲸鱼循环除外）',
    s.rules > 0 && s.rules < 1000 && pageErrors.length === 0 && hooksErrors.length === 0 && s.infinite.length === 0,
    JSON.stringify({ rules: s.rules, pageErrors, hooksErrors, infinite: s.infinite }))

  // ── 7. 满宽 Row 与表头一字不动 ─────────────────────────────────────────────────
  await contextMenu(page.locator('.dsh-pitwall-foot').first(), { timeout: 4000 })
  await page.click('.dsh-pitwall-menu [data-r239-width="1"]')
  await page.waitForTimeout(600)
  const full = await page.evaluate(snap)
  const fullRun = full.rows.find((r) => r.id === 'A_RUN')
  const fullWait = full.rows.find((r) => r.id === 'W_WAIT')
  check('25 满宽仍走原 Row 与原表头：tok/ans/stop/kidbtn/ptag 与 pv/rf/dock/w/x 全部仍在',
    full.mode === 'full' && full.headForbidden.length === 6
      && ['.dsh-pitwall-tok', '.dsh-pitwall-stop', '.dsh-pitwall-kidbtn'].every((sel) => fullRun.forbidden.includes(sel))
      && fullWait.forbidden.includes('.dsh-pitwall-ans'),
    JSON.stringify({ mode: full.mode, headForbidden: full.headForbidden, fullRun: fullRun.forbidden, fullWait: fullWait.forbidden }))

  console.log('\nR239 结果：' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录=' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) await ctx.close()
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
