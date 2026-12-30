// R281 — 窄版底栏「在跑指标」与右侧「跑 N」计数同源（eff = groupPhase ?? phase）
//
// 先生真机截图：窄版底栏右侧显示「跑3」，但左侧在跑指标整串不显示。
// 方案 D（先生拍板纯数字着色）后右侧计数只显示数字（跑3 → 可见「3」，单字隐藏、数字按语义色着色）。
// 根因：runRows 用 r.phase !== 'run' 过滤（只看会话自身相位），而计数/渲染用 eff=groupPhase ?? phase
// （子会话在跑会把父行提升为 run）。本组覆盖：
//   1 自身在跑的行：四枚指标（子/速度/首字/总 token）与既有行为一致；
//   2 自身 idle/done + 子会话在跑的行进入候选（1/N 可切到它）；
//   3 这种行走精简形态：只显示子会话数与其中在跑数，不显示速度/首字/token，不落 waiting（等待首字…）；
//   4 图例同样只列子会话一项；不画速度小火花；title/aria 写明「该会话自身未在跑，子会话在跑 N」；
//   5 底栏「跑 N」计数与候选同源（同一批行），且 CSS 规则数 998（R301 拖动期暂停动画 +1）。
// 反假对照（手工）：把 selectRunBarRows 改回 r.phase !== 'run' → 第 1 条的 SUBONLY 行/候选/切主体必红。
// @browser-group
import path from 'node:path'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = Number(process.env.R281_PORT || 22851)
const SHOT_DIR = process.env.R281_SHOTS || path.join(process.env.TEMP || process.env.TMP || '.', 'r281-shots')
const NOW = Date.now()
const M = 60000
let passed = 0
let failed = 0
const check = (name, ok, detail) => {
  if (ok) { passed += 1; console.log('✓ ' + name + (detail ? '  — ' + detail : '')) }
  else { failed += 1; console.log('✗ ' + name + (detail ? '  — ' + detail : '')) }
}

const titles = {
  RUN1: 'R281 自身在跑',
  SUBONLY: 'R281 只有子会话在跑（有历史数据）',
  SUBWAIT: 'R281 只有子会话在跑（无数据）',
  IDLE1: 'R281 普通空闲',
  KID0: 'R281 在跑的子孩子',
  KID1: 'R281 在跑的子孩子甲',
  KID1B: 'R281 已停的子孩子丙',
  KID2: 'R281 在跑的子孩子乙',
}
const parents = { KID0: 'RUN1', KID1: 'SUBONLY', KID1B: 'SUBONLY', KID2: 'SUBWAIT' }
const ids = ['RUN1', 'SUBONLY', 'SUBWAIT', 'IDLE1', 'KID0', 'KID1', 'KID1B', 'KID2']
const byId = {}
for (const id of ids) {
  byId[id] = {
    id, title: titles[id], cwd: 'D:/r281', blank: false,
    origin: parents[id] ? 'subagent' : 'user', parentId: parents[id],
    updatedAt: NOW - (ids.indexOf(id) + 1) * M,
  }
}
// 状态：RUN1 自身在跑；SUBONLY/SUBWAIT 自身 idle，只有子会话在跑；IDLE1 完全空闲。
const status = [
  ['RUN1', { running: true }], ['KID0', { running: true }], ['KID1', { running: true }], ['KID2', { running: true }],
]
const states = {}
for (const id of ids) {
  states[id] = { total: 0, failed: 0, phase: 'idle', waitMs: 0, cwd: 'D:/r281', title: titles[id], model: null, ctx: null, todos: null, events: null, verify: null }
}
// 自身在跑：有速度/历史首字/总 token（四枚指标齐全，含 1 个在跑子会话）。
states.RUN1.total = 134680179
states.RUN1.phase = 'run'
states.RUN1.turnOpen = true
states.RUN1.step = { turn: 1, step: 2, startedAt: NOW - 3000, firstTokenAt: 0 }
states.RUN1.decode = { tokens: 80000, ms: 298483 }
states.RUN1.ttft = { ms: 84000, steps: 10 }
// 只有子会话在跑：故意带上历史 speed/首字/total 数据，旧代码会误报成自己的指标。
states.SUBONLY.total = 5000
states.SUBONLY.decode = { tokens: 1000, ms: 4000 }
states.SUBONLY.ttft = { ms: 8000, steps: 2 }
states.SUBONLY.step = { turn: 1, step: 1, startedAt: NOW - 3000, firstTokenAt: NOW - 1000 }
// 只有子会话在跑且没有任何自身数据：旧代码会落进「等待首字…」，新形态不得落进去。
states.SUBWAIT.step = { turn: 1, step: 1, startedAt: NOW - 2000, firstTokenAt: 0 }
states.IDLE1.total = 800
const LS = { expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', fx: 'lite', filter: 'all', showall: '1', demo: 'off' }

const server = await startServer(PORT, { sessions: states, totals: {}, archived: [] })
const browser = await launch()
let ctx
let page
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
        window.__current = 'RUN1'
        window.__set(arg.ids, arg.byId, new Map(arg.status))
      }, { LS, ids, byId, status })
    },
  })
  ctx = opened.ctx
  page = opened.page
  page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(String(msg.text()).slice(0, 200)) })
  await page.waitForTimeout(1100)

  const snap = () => page.evaluate(() => {
    const bar = document.querySelector('[data-r253-runbar]')
    const pager = document.querySelector('[data-run-pager]')
    const foot = document.querySelector('.dsh-pitwall-foot')
    const statusRunEl = document.querySelector('[data-r241-status] [data-r241-k="run"]')
    const statusRunNum = statusRunEl ? statusRunEl.querySelector('b') : null
    const legend = document.querySelector('[data-r259-legend]')
    const rowRun = document.querySelector('[data-rowid="RUN1"]')
    const rowSub = document.querySelector('[data-rowid="SUBONLY"]')
    const sheet = [...document.styleSheets].find((s) => s.ownerNode && s.ownerNode.getAttribute('data-plugin') === 'dsh-pitwall')
    let rules = -1
    try { rules = sheet ? sheet.cssRules.length : -1 } catch (_) {}
    const metrics = bar ? Array.from(bar.querySelectorAll('[data-r253-k]')).map((el) => ({
      k: el.getAttribute('data-r253-k'),
      text: el.textContent.replace(/\s+/g, ''),
    })) : []
    const legendRows = legend ? Array.from(legend.querySelectorAll('[data-legend-k]')).map((el) => ({
      k: el.getAttribute('data-legend-k'),
      text: el.textContent.replace(/\s+/g, ' ').trim(),
    })) : []
    return {
      footH: foot ? +foot.getBoundingClientRect().height.toFixed(1) : null,
      footOverflow: foot ? foot.scrollWidth - foot.clientWidth : null,
      footText: foot ? foot.textContent.replace(/\s+/g, ' ').trim() : '',
      // 方案 D（纯数字着色）：可见文字是 <b> 数字（单字 display:none 仍在 DOM，textContent 仍带「跑」）。
      statusRun: statusRunNum ? statusRunNum.textContent.replace(/\s+/g, '') : null,
      bar: bar ? {
        id: bar.getAttribute('data-run-id'), mode: bar.getAttribute('data-run-mode'), view: bar.getAttribute('data-run-view'),
        sub: bar.getAttribute('data-run-sub'), speed: bar.getAttribute('data-run-speed'),
        ttft: bar.getAttribute('data-run-ttft'), total: bar.getAttribute('data-run-total'),
        wait: bar.getAttribute('data-run-wait'), expanded: bar.getAttribute('aria-expanded'),
        text: bar.textContent.replace(/\s+/g, ' ').trim(), aria: bar.getAttribute('aria-label') || '',
        spark: bar.querySelector('[data-run-spark]') !== null, overflow: bar.scrollWidth - bar.clientWidth,
      } : null,
      metrics, legendRows,
      legendText: legend ? legend.textContent.replace(/\s+/g, ' ').trim() : '',
      pager: pager ? pager.textContent.trim() : null,
      rowRunPhase: rowRun ? rowRun.getAttribute('data-phase') : null,
      rowSubPhase: rowSub ? rowSub.getAttribute('data-phase') : null,
      rules,
    }
  })
  const shot = async (name) => {
    try { await page.locator('.dsh-pitwall-card').screenshot({ path: path.join(SHOT_DIR, name) }) } catch (_) {}
  }

  // 默认汇总态：先核对汇总，再点 Σ 进单条；下面 1–6 条单条断言照旧验证。
  let s = await snap()
  check('0 默认汇总态：Σ 在跑子智能体 3（RUN1 1 + SUBONLY 1 + SUBWAIT 1，共 4）、Σ 自身速度 268 tok/s（SUBONLY 的历史 250 不算）、平均首字 ≈8.4s、总 token 134.7M（含空闲 IDLE1 800）；页码 Σ',
    s.bar !== null && s.bar.view === 'sum' && s.bar.mode === 'sum' && s.bar.id === '' && s.pager === 'Σ'
      && s.metrics.map((m) => m.k).join(',') === 'sub,speed,first,total'
      && s.metrics[0].text === '3' && s.metrics[1].text === '268tok/s'
      && s.metrics[2].text === '≈8.4s' && s.metrics[3].text === '134.7M'
      && s.statusRun === '3' && s.footH === 24 && s.footOverflow === 0 && s.bar.overflow <= 0,
    JSON.stringify({ bar: s.bar, metrics: s.metrics, pager: s.pager }))
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  check('1 初始（当前 RUN1 自身在跑）：右侧纯数字「3」（跑3 的单字隐藏）、左侧 runbar 出现且是自身在跑的四枚指标（子1/268 tok/s/≈8.4s/134.7M）',
    s.statusRun === '3' && s.bar !== null && s.bar.id === 'RUN1' && s.bar.mode === 'self'
      && s.metrics.map((m) => m.k).join(',') === 'sub,speed,first,total'
      && s.metrics[0].text === '1' && s.metrics[1].text.includes('268tok/s')
      && s.metrics[2].text.includes('≈8.4s') && s.metrics[3].text.includes('134.7M')
      && s.bar.wait === null && s.bar.aria.includes('当前在跑会话指标')
      && s.rowRunPhase === 'run' && s.rowSubPhase === 'run'
      && s.pager === '1/3' && s.footH === 24 && s.footOverflow === 0 && s.bar.overflow <= 0,
    JSON.stringify({ statusRun: s.statusRun, bar: s.bar, metrics: s.metrics, rowSubPhase: s.rowSubPhase, pager: s.pager }))
  await shot('01-self.png')

  const pager = page.locator('[data-run-pager]')
  await pager.click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  check('2 点 1/N 切到只有子会话在跑的行（SUBONLY，自身带历史数据）：只剩子会话数 2（1 在跑），不报速度/首字/token，不落 waiting，不画火花',
    s.bar !== null && s.bar.id === 'SUBONLY' && s.bar.mode === 'subs'
      && s.metrics.map((m) => m.k).join(',') === 'sub' && s.metrics[0].text === '2（1在跑）'
      && s.bar.sub === '2' && s.bar.speed === '' && s.bar.ttft === '' && s.bar.total === ''
      && s.bar.wait === null && s.bar.spark === false && !s.bar.text.includes('等待首字')
      && !s.bar.text.includes('tok/s') && !s.bar.text.includes('速度')
      && s.bar.aria.includes('该会话自身未在跑，子会话在跑 1') && s.bar.aria.includes('子智能体 2（1 在跑）')
      && s.bar.aria.includes('速度') === false && s.bar.aria.includes('总 token') === false
      && s.pager === '2/3',
    JSON.stringify({ bar: s.bar, metrics: s.metrics, pager: s.pager }))
  await shot('02-subs.png')

  // 打开图例：只有子会话一项
  await page.locator('[data-r253-runbar]').click({ timeout: 6000 })
  await page.waitForTimeout(300)
  s = await snap()
  check('3 精简形态打开图例：只列子智能体一项（2（1 在跑）），不列速度/首字/总 token；图例文案里没有这三项全称',
    s.legendRows.map((r) => r.k).join(',') === 'sub'
      && s.legendRows[0].text.includes('子智能体') && s.legendRows[0].text.includes('2（1 在跑）')
      && !s.legendText.includes('速度') && !s.legendText.includes('首字') && !s.legendText.includes('总 token')
      && s.bar.expanded === 'true',
    JSON.stringify({ legendRows: s.legendRows, legendText: s.legendText.slice(0, 120), expanded: s.bar.expanded }))
  await page.locator('[data-r253-runbar]').click({ timeout: 6000 })
  await page.waitForTimeout(200)

  // 切到没有自身数据、只有子会话在跑的 SUBWAIT：不得落 waiting
  await pager.click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  check('4 切到无自身数据的纯子会话行（SUBWAIT）：仍是精简形态（子1（1 在跑）），绝不显示「等待首字…」，data-run-wait 不得为 1',
    s.bar !== null && s.bar.id === 'SUBWAIT' && s.bar.mode === 'subs'
      && s.metrics.map((m) => m.k).join(',') === 'sub' && s.metrics[0].text === '1（1在跑）'
      && s.bar.wait === null && s.bar.spark === false && !s.bar.text.includes('等待首字')
      && s.bar.speed === '' && s.bar.ttft === '' && s.bar.total === ''
      && s.bar.aria.includes('该会话自身未在跑，子会话在跑 1')
      && s.pager === '3/3',
    JSON.stringify({ bar: s.bar, metrics: s.metrics, pager: s.pager }))
  await shot('03-subwait.png')

  // 末页后再点回汇总 Σ；再点 Σ 进单条 RUN1（1/3）：自身在跑的原有行为不变（四枚指标 + 图例四项）
  await pager.click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  const backSum = s.pager === 'Σ' && s.bar.view === 'sum' && s.bar.mode === 'sum'
    && s.metrics.map((m) => m.k).join(',') === 'sub,speed,first,total'
    && s.metrics[0].text === '3' && s.metrics[1].text === '268tok/s'
    && s.metrics[2].text === '≈8.4s' && s.metrics[3].text === '134.7M'
  await page.locator('[data-run-pager]').click({ timeout: 6000 })
  await page.waitForTimeout(350)
  s = await snap()
  const selfBack = s.bar !== null && s.bar.id === 'RUN1' && s.bar.mode === 'self'
    && s.metrics.map((m) => m.k).join(',') === 'sub,speed,first,total' && s.pager === '1/3'
  await page.locator('[data-r253-runbar]').click({ timeout: 6000 })
  await page.waitForTimeout(300)
  s = await snap()
  check('5 末页再点回汇总（Σ，总子数 3 / 速度 268 / ≈8.4s / 134.7M）；再点 Σ 进单条 RUN1：四枚指标与图例四项（子/速度/首字/总 token）照旧，1/3 复归',
    backSum && selfBack && s.legendRows.map((r) => r.k).join(',') === 'sub,speed,first,total'
      && s.legendText.includes('速度') && s.legendText.includes('首字') && s.legendText.includes('总 token')
      && s.bar.expanded === 'true',
    JSON.stringify({ backSum, selfBack, legendRows: s.legendRows.map((r) => r.k), pager: s.pager }))

  check('6 底栏仍 24px 单行、0 横向溢出；CSS 规则数 998（R301 拖动期暂停动画 +1）；全程 0 pageerror / 0 console.error',
    s.footH === 24 && s.footOverflow === 0 && s.bar.overflow <= 0 && s.rules === 998
      && pageErrors.length === 0 && consoleErrors.length === 0,
    JSON.stringify({ footH: s.footH, footOverflow: s.footOverflow, barOverflow: s.bar.overflow, rules: s.rules, pageErrors: pageErrors.slice(0, 2), consoleErrors: consoleErrors.slice(0, 2) }))

  console.log('\nR281 底栏在跑指标同源合计 ' + passed + ' / ' + (passed + failed) + ' 条通过，失败 ' + failed + ' 条；截图目录 ' + SHOT_DIR)
} catch (err) {
  check('专项执行不抛未捕获异常', false, String(err && err.stack ? err.stack : err))
} finally {
  if (ctx) { try { await ctx.close() } catch (_) {} }
  await browser.close()
  server.close()
}
process.exit(failed === 0 ? 0 : 1)
