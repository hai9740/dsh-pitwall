// R259 — 窄版底栏两项优化（先生选的 P0-1 + P0-2）
//
// P0-1：底栏「跑 / 等 / 败」从只读数字改成按钮 —— 点一下跳到下一条同状态会话，再点下一条、循环；
//       用同一个 openRow 走正常打开链路；title / aria-label 写明「点击跳到下一条」；键盘 Enter/Space 可触发。
// P0-2：指标数值 9→10px、单位 7→8px（平时）；子智能体 = 0 时整项不渲染（aria/title 也省），
//       最坏宽度自动退回 9/7（由 foot-display-r255 的 worst 断言守，这里只测正常字号与零值隐藏）。
//
// 反假对照（手工）：把计数改回 span（去掉 onClick）或把子=0 改回渲染，相应断言必红。
// @browser-group
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R259_PORT || 9500)
const NOW = Date.now()
const M = 60000
const ids = ['W1', 'W2', 'F1', 'R1', 'R2', 'I1', 'S1']
const byId = {}
const titles = { W1: 'R259 等我甲', W2: 'R259 等我乙', F1: 'R259 失败', R1: 'R259 在跑甲', R2: 'R259 在跑乙', I1: 'R259 空闲', S1: 'R259 子智能体' }
for (const id of ids) {
  byId[id] = { id, title: titles[id], cwd: 'D:/r259', updatedAt: NOW - (ids.indexOf(id) + 1) * M, blank: false, origin: id === 'S1' ? 'subagent' : 'user', parentId: id === 'S1' ? 'R1' : undefined }
}
const states = {}
for (const id of ids) states[id] = { total: 800, failed: 0, phase: 'idle', waitMs: 0, cwd: 'D:/r259', title: titles[id], model: null, ctx: null, todos: null, events: null, verify: null }
states.W1.waitMs = 3 * M
states.W2.waitMs = 5 * M
states.F1.total = 120
states.R1.total = 134680179
states.R1.phase = 'run'
states.R1.turnOpen = true
states.R1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
states.R1.decode = { tokens: 80000, ms: 298483 }
states.R1.ttft = { ms: 84000, steps: 10 }
states.R2.total = 0
states.R2.phase = 'run'
states.R2.turnOpen = true
states.R2.step = { turn: 1, step: 1, startedAt: NOW - 2000, firstTokenAt: 0 }

const pending = (id) => ({ pendingInteraction: { kind: 'approval', answerable: true, key: 'r259-' + id, displayReason: { zh: '等待确认' } } })
const status = [
  ['W1', pending('W1')], ['W2', pending('W2')],
  ['F1', { completionFailed: true }],
  ['R1', { running: true }], ['R2', { running: true }],
]
const LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'dark', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const server = await startServer(PORT, { sessions: states, totals: {}, archived: [] })
const browser = await launch()
let ctx
const pageErrors = []
const consoleErrors = []
try {
  const opened = await openBoard({
    browser, port: PORT, settle: 1500, hour: 14,
    context: { viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((arg) => {
        localStorage.clear()
        for (const [k, v] of Object.entries(arg.LS)) localStorage.setItem('dsh-pitwall:' + k, v)
        window.__opened = []
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { LS, ids, byId, status })
    },
  })
  ctx = opened.ctx
  const page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)) })
  await page.waitForTimeout(1100)

  const snap = () => page.evaluate(() => {
    const foot = document.querySelector('.dsh-pitwall-foot')
    const rows = [...document.querySelectorAll('.dsh-pitwall-row')].map((r) => ({ id: r.getAttribute('data-rowid'), phase: r.getAttribute('data-phase') }))
    const st = document.querySelector('[data-r241-status]')
    const parts = st ? [...st.querySelectorAll('[data-r241-k]')].map((el) => {
      const numEl = el.querySelector('b')
      const shortEl = el.querySelector('[data-r241-short]')
      return {
        k: el.getAttribute('data-r241-k'), tag: el.tagName, text: el.textContent.trim(), title: el.title, aria: el.getAttribute('aria-label') || '',
        jump: el.getAttribute('data-r241-jump'), role: el.getAttribute('role'), type: el.getAttribute('type'),
        // 方案 D（纯数字着色）：可见文字是 <b> 数字，数字本身按语义色着色；单字 display:none 仍在 DOM（textContent 仍带单字）。
        num: numEl ? numEl.textContent.trim() : '', numColor: numEl ? getComputedStyle(numEl).color : '',
        shortDisplay: shortEl ? getComputedStyle(shortEl).display : null,
      }
    }) : []
    const statusVisible = st ? [...st.querySelectorAll('[data-r241-k] b')].map((b) => b.textContent.trim()).join('|') : null
    const metrics = {}
    for (const el of document.querySelectorAll('.dsh-pitwall-runbar [data-r253-k]')) {
      const k = el.getAttribute('data-r253-k')
      metrics[k] = { text: el.textContent.trim(), vs: el.querySelector('b') ? getComputedStyle(el.querySelector('b')).fontSize : '', us: el.querySelector('em') ? getComputedStyle(el.querySelector('em')).fontSize : '' }
    }
    const bar = document.querySelector('[data-r253-runbar]')
    const fr = foot ? foot.getBoundingClientRect() : null
    const barR = bar ? bar.getBoundingClientRect() : null
    return {
      statusText: st ? st.textContent.replace(/\s+/g, '').trim() : null, statusVisible, statusRole: st ? st.getAttribute('role') : null, statusAria: st ? st.getAttribute('aria-label') : null,
      parts, rows, opened: (window.__opened || []).slice(),
      metrics, barId: bar ? bar.getAttribute('data-run-id') : null, barIcons: bar ? bar.querySelectorAll('svg').length : 0,
      barText: bar ? bar.textContent.replace(/\s+/g, ' ').trim() : '', barAria: bar ? bar.getAttribute('aria-label') || '' : '', barOverflow: bar ? bar.scrollWidth - bar.clientWidth : null,
      footH: fr ? fr.height : null, footOverflow: foot ? foot.scrollWidth - foot.clientWidth : null,
      spare: fr ? Math.round((fr.width - 12 - ((barR ? barR.width : 0) + 2.5)) * 100) / 100 : null,
    }
  })

  // 默认汇总态：先核对汇总（子=0 不占位），再点 Σ 进单条，后面 1–10 条单条断言照旧验证。
  let s = await snap()
  check('0 默认汇总态：Σ 速度 268、平均首字 ≈8.4s、总 token 134.7M（含等待/失败/空闲可见行），子在跑=0 整枚不显示，页码 Σ',
    s.barId === '' && s.metrics.sub === undefined && s.metrics.speed && s.metrics.speed.text === '268tok/s'
      && s.metrics.first && s.metrics.first.text === '≈8.4s' && s.metrics.total && s.metrics.total.text === '134.7M'
      && s.barAria.includes('在跑指标汇总') && s.statusVisible === '2|2|1',
    JSON.stringify({ metrics: s.metrics, aria: s.barAria.slice(0, 120) }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(400)
  s = await snap()
  const waitIds = s.rows.filter((r) => r.phase === 'wait').map((r) => r.id)
  const runIds = s.rows.filter((r) => r.phase === 'run').map((r) => r.id)
  const failIds = s.rows.filter((r) => r.phase === 'fail').map((r) => r.id)

  // ── 1) 夹具：三态都在，计数为可见数字 2|2|1（跑2等2败1 的单字隐藏）────────────────
  check('1 夹具：窄版有 2 等我 / 2 在跑 / 1 失败行，底栏计数为可见数字 2|2|1；所有计数都可以点',
    s.statusVisible === '2|2|1' && waitIds.length === 2 && runIds.length === 2 && failIds.length === 1 && s.parts.length === 3
      && s.parts.every((p) => p.tag === 'BUTTON' && p.type === 'button' && p.role === null && p.jump === p.k && s.statusRole === 'group'),
    JSON.stringify({ status: s.statusText, waitIds, runIds, failIds, parts: s.parts.map((p) => ({ k: p.k, tag: p.tag, jump: p.jump, role: p.role, type: p.type })), statusRole: s.statusRole }))

  // ── 2) 按钮外观与无障碍：方案 D 纯数字着色（数字 2/2/1 各自语义色、单字隐藏），title/aria 带可点提示 ─────
  check('2 计数按钮（方案D 纯数字着色）：只显示数字 2|2|1、数字各按语义色着色三色互异、单字隐藏；title 与 aria-label 都写「点击跳到下一条」',
    s.parts.map((p) => p.num).join('|') === '2|2|1'
      && s.parts.every((p) => p.numColor && p.numColor !== 'rgba(0, 0, 0, 0)' && p.shortDisplay === 'none')
      && new Set(s.parts.map((p) => p.numColor)).size === 3
      && s.parts[0].title === '2 在跑 · 点击跳到下一条' && s.parts[1].title === '2 待处理 · 点击跳到下一条' && s.parts[2].title === '1 失败 · 点击跳到下一条'
      && s.parts.every((p) => p.aria.endsWith('· 点击跳到下一条') && /^\d+ (在跑|待处理|失败) · 点击跳到下一条$/.test(p.aria)),
    JSON.stringify({ parts: s.parts.map((p) => ({ num: p.num, numColor: p.numColor, shortDisplay: p.shortDisplay, title: p.title, aria: p.aria })), groupAria: s.statusAria }))

  // ── 3) 点「等2」三次：按列表顺序走完两条再绕回第一条 ─────────────────────────
  const waitBtn = page.locator('.dsh-pitwall-foot [data-r241-jump="wait"]')
  await waitBtn.click({ timeout: 5000 })
  await page.waitForTimeout(160)
  let s1 = await snap()
  const jump1 = s1.opened[s1.opened.length - 1]
  await waitBtn.click()
  await page.waitForTimeout(160)
  let s2 = await snap()
  const jump2 = s2.opened[s2.opened.length - 1]
  await waitBtn.click()
  await page.waitForTimeout(160)
  let s3 = await snap()
  const jump3 = s3.opened[s3.opened.length - 1]
  check('3 点「等2」依次打开列表里的两条等我会话，第三次绕回第一条（循环）；且状态计数本身不变',
    jump1 === waitIds[0] && jump2 === waitIds[1] && jump3 === waitIds[0] && s3.opened.length === 3 && s3.statusVisible === '2|2|1',
    JSON.stringify({ waitIds, jumps: [jump1, jump2, jump3], opened: s3.opened }))

  // ── 4) 点「跑2」两次：走两条在跑会话，不误入等我/失败 ─────────────────────────
  const runBtn = page.locator('.dsh-pitwall-foot [data-r241-jump="run"]')
  await runBtn.click({ timeout: 5000 })
  await page.waitForTimeout(160)
  let r1 = await snap()
  const rJump1 = r1.opened[r1.opened.length - 1]
  await runBtn.click()
  await page.waitForTimeout(160)
  let r2 = await snap()
  const rJump2 = r2.opened[r2.opened.length - 1]
  check('4 点「跑2」依次打开两条在跑会话（不是等我/失败行）',
    rJump1 === runIds[0] && rJump2 === runIds[1] && runIds.every((id) => !waitIds.includes(id)) && !failIds.includes(rJump1),
    JSON.stringify({ runIds, jumps: [rJump1, rJump2] }))

  // ── 5) 点「败1」：打开唯一的失败会话 ─────────────────────────────────────────
  const failBtn = page.locator('.dsh-pitwall-foot [data-r241-jump="fail"]')
  await failBtn.click({ timeout: 5000 })
  await page.waitForTimeout(160)
  const f1 = await snap()
  check('5 点「败1」打开那一条失败会话', f1.opened[f1.opened.length - 1] === failIds[0], JSON.stringify({ failIds, last: f1.opened[f1.opened.length - 1] }))

  // ── 6) 键盘：聚焦「等2」按 Enter / 空格，同样跳到下一条 ─────────────────────────
  await waitBtn.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(160)
  const k1 = await snap()
  const kEnter = k1.opened[k1.opened.length - 1]
  await page.keyboard.press('Space')
  await page.waitForTimeout(160)
  const k2 = await snap()
  const kSpace = k2.opened[k2.opened.length - 1]
  check('6 键盘可操作：聚焦「等2」按 Enter、再按 Space，各跳下一条等我（循环）',
    kEnter === waitIds[1] && kSpace === waitIds[0] && k2.opened.length === k1.opened.length + 1,
    JSON.stringify({ waitIds, kEnter, kSpace, openedLen: k2.opened.length }))

  // ── 7) 三态下底栏仍单行 24px、0 裁切 ─────────────────────────────────────────
  check('7 计数变按钮后底栏几何不变：24px 单行、0 横向溢出、指标组不被压缩（barOverflow=0）',
    k2.footH === 24 && k2.footOverflow === 0 && k2.barOverflow === 0 && k2.metrics.sub !== undefined,
    JSON.stringify({ footH: k2.footH, footOverflow: k2.footOverflow, barOverflow: k2.barOverflow, barId: k2.barId, metrics: k2.metrics }))

  // ── 7b) R261：命中区 —— 计数按钮的可点区域必须盖满底栏内高（之前只有 9px 字那么高 ≈10px，其余都是 grab 拖动区）──
  const hit = await page.evaluate(() => {
    const foot = document.querySelector('.dsh-pitwall-foot').getBoundingClientRect()
    const out = []
    for (const b of document.querySelectorAll('.dsh-pitwall-foot [data-r241-jump]')) {
      const r = b.getBoundingClientRect()
      const ext = b.querySelector('[data-hit]')
      const er = ext ? ext.getBoundingClientRect() : null
      const cx = Math.round(r.left + r.width / 2)
      const probes = {}
      for (const [name, y] of [['top', foot.top + 3], ['mid', foot.top + foot.height / 2], ['bottom', foot.bottom - 3]]) {
        const el = document.elementFromPoint(cx, y)
        probes[name] = el ? { inside: b === el || b.contains(el), cursor: getComputedStyle(el).cursor, tag: el.tagName } : null
      }
      out.push({ k: b.getAttribute('data-r241-jump'), boxH: +r.height.toFixed(1), extH: er ? +er.height.toFixed(1) : null, extW: er ? +er.width.toFixed(1) : null, boxW: +r.width.toFixed(1), probes })
    }
    // R301（drag-smooth B5/B6）：窄版不再渲染宽度把手，命中扩展也去掉横向溢出；取底栏最右 2px（右内边距 6px 内、命中扩展之外），应是 footer 本体
    const dragPt = document.elementFromPoint(foot.right - 2, foot.top + foot.height / 2)
    return { parts: out, footH: +foot.height.toFixed(1), dragCursor: dragPt ? getComputedStyle(dragPt).cursor : null, dragIsFoot: dragPt === document.querySelector('.dsh-pitwall-foot') }
  })
  check('7b R261/R301 命中区：每个计数按钮的透明扩展层高 ≥18px、宽不横向溢出（≤ 按钮宽+0.5）；在底栏上/中/下三处探测都命中按钮且 cursor=pointer（不再是巴掌）',
    hit.parts.length === 3 && hit.parts.every((p) => p.extH !== null && p.extH >= 18 && p.extW <= p.boxW + 0.5
      && ['top', 'mid', 'bottom'].every((n) => p.probes[n] && p.probes[n].inside === true && p.probes[n].cursor === 'pointer')),
    JSON.stringify(hit.parts))
  check('7c R261/R301 拖动区仍在：底栏最右 2px（内边距里、命中扩展之外）仍是 footer（cursor=grab），按住空白/边缘仍可拖动面板',
    hit.dragIsFoot === true && hit.dragCursor === 'grab', JSON.stringify({ dragIsFoot: hit.dragIsFoot, dragCursor: hit.dragCursor, footH: hit.footH }))

  // ── 8) P0-2 字号：平时数值 10px、单位 8px ─────────────────────────────────────
  check('8 P0-2：平时指标数值 10px、速度单位 8px（比 R255 的 9/7 大半号）',
    k2.metrics.speed.vs === '10px' && k2.metrics.speed.us === '8px' && k2.metrics.total.vs === '10px' && k2.metrics.sub.vs === '10px',
    JSON.stringify(k2.metrics))

  // ── 9) P0-2 零值不占位：切到没有子智能体的在跑会话 R2 → 子项不渲染，只剩 3 枚图标 ──
  // 会话列表内容没变（同 ids/byId）→ sameBoardList 会把重渲染挡掉；换当前会话用 visibilitychange 逼一次重算（同 foot-display-r255）
  await page.evaluate((arg) => { window.__current = 'R2'; window.__set(arg.ids, arg.byId, new Map(arg.status)); document.dispatchEvent(new Event('visibilitychange')) }, { ids, byId, status })
  await page.waitForTimeout(900)
  const z = await snap()
  check('9 P0-2/R264：当前在跑会话 R2 没有子智能体且尚无 token/首字 → 显示「等待首字…」，不渲染 3 枚空指标、不报「子智能体 0」',
    z.barId === 'R2' && Object.keys(z.metrics).length === 0 && z.barIcons === 0 && z.barText === '等待首字…'
      && z.barAria.includes('等待首字…') && !z.barAria.includes('子智能体 0') && !/子智能体/.test(z.barAria)
      && z.barOverflow === 0 && z.footH === 24,
    JSON.stringify({ barId: z.barId, metrics: z.metrics, icons: z.barIcons, text: z.barText, aria: z.barAria }))
  check('10 全程 0 pageerror、0 console.error', pageErrors.length === 0 && consoleErrors.length === 0,
    JSON.stringify({ pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))

  console.log('\nR259 底栏可操作 + 字号合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条')
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) { try { await ctx.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
