// R232 — Board 条件 return 必须在所有组件级 hooks 之后：
// 只剩当前会话（无 wait/fail、非搜索/筛选态）时切到 return null，曾因跳过 keysOpen 的 useEffect
// 触发 React「Rendered fewer hooks than expected」白屏。本组同时做源码静态守卫与浏览器实测。
// 支持 PITWALL_CLIENT 指向未修复 client.js 做修复前红灯对照。
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9259
const CLIENT_PATH = process.env.PITWALL_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))
let failed = 0
let passed = 0
const check = (name, ok, detail) => {
  if (ok) passed += 1
  else failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

// ── 一、静态守卫：Board 组件主体层级的条件 return 不许早于任何组件级 hook ──
function boardLayout(src) {
  const lines = src.split(/\r?\n/)
  const start = lines.findIndex((l) => l.indexOf('function Board(props)') >= 0)
  const end = lines.findIndex((l, i) => i > start && l.indexOf('function Panel(props)') >= 0)
  const hookRe = /React\.use(?:State|Effect|LayoutEffect|Callback|Memo|Ref)\s*\(/
  // Board 函数体首层语句缩进 ≤6 空格（含偶发的 2 空格缩进行）；8 空格及以上视为内层函数/回调体。
  const bodyReturnRe = /^\s{0,6}(?:if\s*\(.*\)\s*)?return\s+(?:null|h\s*\()/
  const hookLines = []
  const bodyReturns = []
  let bootLine = -1
  for (let i = start; i < end; i += 1) {
    if (hookRe.test(lines[i])) hookLines.push(i + 1)
    if (bodyReturnRe.test(lines[i])) bodyReturns.push(i + 1)
    if (/^\s*if\s*\(booting\)\s*\{/.test(lines[i]) && bootLine < 0) bootLine = i + 1
  }
  return { hookLines, bodyReturns, bootLine, lastHook: Math.max.apply(null, hookLines), firstReturn: Math.min.apply(null, bodyReturns) }
}

const src = fs.readFileSync(CLIENT_PATH, 'utf8')
const layout = boardLayout(src)
console.log('=== R232 静态守卫（目标文件：' + CLIENT_PATH + '）===')
check('静态①：Board 区间可定位且组件级 hooks ≥ 40 个（防正则漏扫空转）',
  layout.hookLines.length >= 40, 'hooks=' + layout.hookLines.length + ' 个，最后 hook 在第 ' + layout.lastHook + ' 行')
check('静态②：所有组件主体层级 return null / return h(...) 都在最后一个 hook 之后',
  layout.bodyReturns.length > 0 && layout.firstReturn > layout.lastHook,
  '主体 return 行=' + JSON.stringify(layout.bodyReturns) + '，最后 hook 行=' + layout.lastHook)
const tailSrc = src.split(/\r?\n/).slice(layout.lastHook).join('\n')
check('静态③：boot 分支与两处「只剩当前会话/空列表」条件判断式不变且都位于最后 hook 之后',
  layout.bootLine > layout.lastHook
    && tailSrc.indexOf('if (allRows.length === 0 && !keepAlive) return null') >= 0
    && tailSrc.indexOf('if (others === 0 && !keepAlive && chipCounts.wait + chipCounts.fail === 0) return null') >= 0,
  'boot 行=' + layout.bootLine + '，最后 hook 行=' + layout.lastHook)

// ── 二、浏览器实测（独占端口 9259）──
const server = await startServer(PORT, { sessions: {}, totals: {}, archived: [] })
const browser = await launch()

function attachErrorWatch(page) {
  const state = { pageErrors: [], consoleErrors: [] }
  page.on('pageerror', (err) => state.pageErrors.push(String(err && err.message ? err.message : err)))
  page.on('console', (msg) => { if (msg.type() === 'error') state.consoleErrors.push(msg.text()) })
  return {
    state,
    hooksCount: () => state.pageErrors.concat(state.consoleErrors).filter((s) => /Rendered fewer hooks than expected/i.test(s)).length,
  }
}

const boardSnap = () => {
  const node = document.querySelector('.dsh-pitwall-node')
  const rail = document.querySelector('.dsh-pitwall-rail')
  const card = document.querySelector('.dsh-pitwall-card')
  const rowIds = Array.prototype.map.call(document.querySelectorAll('[data-rowid]'), (el) => el.getAttribute('data-rowid'))
  const segBtns = document.querySelectorAll('.dsh-pitwall-seg button')
  return {
    node: node !== null,
    rail: rail !== null,
    mode: card ? card.getAttribute('data-mode') : null,
    rowIds,
    curCount: document.querySelectorAll('[data-cur="1"]').length,
    workspacePressed: segBtns[0] ? segBtns[0].getAttribute('aria-pressed') : null,
  }
}

const makeById = (specs) => {
  const now = Date.now()
  const byId = {}
  for (const [id, cwd, title] of specs) byId[id] = { id, title, cwd, updatedAt: now - 60000, blank: false, origin: 'user' }
  return byId
}

try {
  // ── 场景①：满宽多行 → 切「本工作区」只剩当前会话（隐藏）→ 切回「全部」多行 ──
  console.log('\n=== 场景①：满宽多行 ↔ 只剩当前会话（scope 切换）===')
  const p1Specs = [['CUR1', 'D:/cur', '当前会话'], ['O1', 'D:/other', '别区会话1'], ['O2', 'D:/other', '别区会话2'], ['O3', 'D:/other', '别区会话3']]
  const s1 = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 760, height: 900 }, locale: 'zh-CN' },
    beforeMount: async (p) => p.evaluate((byId) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', filter: 'all', showall: '1', fx: 'lite' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__current = 'CUR1'
      const st = new Map()
      st.set('CUR1', { running: true })
      for (const id of ['O1', 'O2', 'O3']) st.set(id, {})
      window.__set(Object.keys(byId), byId, st)
    }, makeById(p1Specs)),
  })
  const w1 = attachErrorWatch(s1.page)
  await s1.page.waitForTimeout(500)
  const a0 = await s1.page.evaluate(boardSnap)
  check('①-1 初始满宽「全部」范围渲染 4 行且 data-mode=full', a0.node && a0.mode === 'full' && a0.rowIds.length === 4 && a0.curCount === 1, JSON.stringify(a0))
  check('①-2 初始多行渲染 0 hooks 报错、0 pageerror', w1.hooksCount() === 0 && w1.state.pageErrors.length === 0, JSON.stringify(w1.state))

  await s1.page.evaluate(() => { const b = document.querySelectorAll('.dsh-pitwall-seg button')[0]; if (b) b.click() })
  await s1.page.waitForTimeout(600)
  const a1 = await s1.page.evaluate(boardSnap)
  check('①-3 切「本工作区」只剩当前会话且无 wait/fail 时按原口径整块隐藏（node/rail 均不在）', !a1.node && !a1.rail, JSON.stringify(a1))
  check('①-4 切到只剩当前会话时不抛 Rendered fewer hooks than expected', w1.hooksCount() === 0, 'hooks 报错=' + w1.hooksCount() + ' ' + JSON.stringify(w1.state.pageErrors.slice(0, 2)))
  check('①-5 切到只剩当前会话时无未捕获 pageerror', w1.state.pageErrors.length === 0, JSON.stringify(w1.state.pageErrors.slice(0, 2)))

  // 隐藏态没有 DOM 按钮可点，先用 __set 在本工作区补两条空闲会话恢复面板，再点「全部」scope 按钮
  await s1.page.evaluate(() => {
    const now = Date.now()
    const specs = [['CUR1', 'D:/cur'], ['W1', 'D:/cur'], ['W2', 'D:/cur'], ['O1', 'D:/other'], ['O2', 'D:/other'], ['O3', 'D:/other']]
    const byId = {}
    const st = new Map()
    for (const [id, cwd] of specs) {
      byId[id] = { id, title: '会话 ' + id, cwd, updatedAt: now - 60000, blank: false, origin: 'user' }
      st.set(id, id === 'CUR1' ? { running: true } : {})
    }
    window.__set(specs.map((s) => s[0]), byId, st)
  })
  await s1.page.waitForTimeout(600)
  const a2 = await s1.page.evaluate(boardSnap)
  check('①-6 只剩当前会话隐藏后恢复本工作区多行：面板重新渲染 3 行满宽（不白屏）', a2.node && a2.mode === 'full' && a2.rowIds.length === 3 && a2.curCount === 1 && a2.workspacePressed === 'true', JSON.stringify(a2))

  await s1.page.evaluate(() => { const b = document.querySelectorAll('.dsh-pitwall-seg button')[1]; if (b) b.click() })
  await s1.page.waitForTimeout(600)
  const a3 = await s1.page.evaluate(boardSnap)
  check('①-7 再点「全部」scope 按钮切回全部范围：恢复 6 行、满宽正常渲染', a3.node && a3.mode === 'full' && a3.rowIds.length === 6 && a3.workspacePressed === 'false', JSON.stringify(a3))
  check('①-8 完整往返后全程 0 hooks 报错、0 pageerror', w1.hooksCount() === 0 && w1.state.pageErrors.length === 0, 'hooks=' + w1.hooksCount() + ' pageErrors=' + JSON.stringify(w1.state.pageErrors.slice(0, 2)))
  await s1.ctx.close()

  // ── 场景②：只剩当前会话时 wait/fail 有则显示、无则隐藏，恢复其他会话再显示 ──
  console.log('\n=== 场景②：只剩当前会话的 wait/fail 显隐口径 ===')
  const s2 = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 760, height: 900 }, locale: 'zh-CN' },
    beforeMount: async (p) => p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'deepseek', filter: 'all', showall: '1', fx: 'lite' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__current = 'ONLY'
      const now = Date.now()
      const byId = { ONLY: { id: 'ONLY', title: '唯一会话', cwd: 'D:/cur', updatedAt: now - 60000, blank: false, origin: 'user' } }
      const st = new Map()
      st.set('ONLY', { pendingInteraction: { kind: 'approval', key: 'k', toolName: 'Bash', displayReason: { zh: '请确认' }, answerable: true } })
      window.__set(['ONLY'], byId, st)
    }),
  })
  const w2 = attachErrorWatch(s2.page)
  await s2.page.waitForTimeout(400)
  const b0 = await s2.page.evaluate(boardSnap)
  check('②-1 唯一会话在等我（wait=1）时看板有节点、不隐藏', b0.node === true, JSON.stringify(b0))

  await s2.page.evaluate(() => {
    const st = new Map()
    st.set('ONLY', { running: true })
    const byId = { ONLY: { id: 'ONLY', title: '唯一会话', cwd: 'D:/cur', updatedAt: Date.now() - 60000, blank: false, origin: 'user' } }
    window.__set(['ONLY'], byId, st)
  })
  await s2.page.waitForTimeout(600)
  const b1 = await s2.page.evaluate(boardSnap)
  check('②-2 把 wait 清掉且只剩当前会话时按原口径隐藏', !b1.node && !b1.rail, JSON.stringify(b1))
  check('②-3 wait→隐藏切换 0 hooks 报错、0 pageerror', w2.hooksCount() === 0 && w2.state.pageErrors.length === 0, 'hooks=' + w2.hooksCount() + ' pageErrors=' + JSON.stringify(w2.state.pageErrors.slice(0, 2)))

  await s2.page.evaluate(() => {
    const st = new Map()
    st.set('ONLY', { completionFailed: true })
    const byId = { ONLY: { id: 'ONLY', title: '唯一会话', cwd: 'D:/cur', updatedAt: Date.now() - 60000, blank: false, origin: 'user' } }
    window.__set(['ONLY'], byId, st)
  })
  await s2.page.waitForTimeout(500)
  const b2 = await s2.page.evaluate(boardSnap)
  check('②-4 只剩当前会话但有 fail=1 时看板重新显示不隐藏', b2.node === true, JSON.stringify(b2))

  await s2.page.evaluate(() => {
    const st = new Map()
    st.set('ONLY', {})
    const now = Date.now()
    const byId = {
      ONLY: { id: 'ONLY', title: '唯一会话', cwd: 'D:/cur', updatedAt: now - 60000, blank: false, origin: 'user' },
      OTHER1: { id: 'OTHER1', title: '其他会话1', cwd: 'D:/cur', updatedAt: now - 70000, blank: false, origin: 'user' },
      OTHER2: { id: 'OTHER2', title: '其他会话2', cwd: 'D:/cur', updatedAt: now - 80000, blank: false, origin: 'user' },
    }
    st.set('OTHER1', {})
    st.set('OTHER2', {})
    window.__set(['ONLY', 'OTHER1', 'OTHER2'], byId, st)
  })
  await s2.page.waitForTimeout(600)
  const b3 = await s2.page.evaluate(boardSnap)
  check('②-5 恢复其他会话后重新显示多行（3 行齐）且节点正常', b3.node === true && b3.rowIds.length === 3 && b3.curCount === 1, JSON.stringify(b3))
  check('②-6 场景②全程 0 hooks 报错、0 pageerror', w2.hooksCount() === 0 && w2.state.pageErrors.length === 0, 'hooks=' + w2.hooksCount() + ' pageErrors=' + JSON.stringify(w2.state.pageErrors.slice(0, 2)))
  await s2.ctx.close()

  // ── 场景③：窄版（width: compact）多行 ↔ 只剩当前会话反复切换 6 次 ──
  console.log('\n=== 场景③：窄版（compact）反复切换 ≥5 次 ===')
  const p3Ids = ['S0', 'S1', 'S2', 'S3']
  const p3Specs = p3Ids.map((id, i) => [id, 'D:/c', '窄版会话' + i])
  const s3 = await openBoard({
    browser, port: PORT, settle: 1200, hour: 14,
    context: { viewport: { width: 760, height: 900 }, locale: 'zh-CN' },
    beforeMount: async (p) => p.evaluate(({ ids, byId }) => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'compact', skin: 'deepseek', filter: 'all', showall: '1', fx: 'lite' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__current = 'S0'
      const st = new Map()
      for (const id of ids) st.set(id, id === 'S0' ? { running: true } : {})
      window.__set(ids, byId, st)
    }, { ids: p3Ids, byId: makeById(p3Specs) }),
  })
  const w3 = attachErrorWatch(s3.page)
  await s3.page.waitForTimeout(400)
  const c0 = await s3.page.evaluate(boardSnap)
  check('③-0 窄版初始多行 data-mode=compact 且 4 行齐', c0.mode === 'compact' && c0.rowIds.length === 4, JSON.stringify(c0))

  const setIds = (ids) => s3.page.evaluate(({ ids }) => {
    const now = Date.now()
    const byId = {}
    const st = new Map()
    for (const id of ids) {
      byId[id] = { id, title: '窄版会话 ' + id, cwd: 'D:/c', updatedAt: now - 60000, blank: false, origin: 'user' }
      st.set(id, id === 'S0' ? { running: true } : {})
    }
    window.__set(ids, byId, st)
  }, { ids })

  for (let round = 1; round <= 6; round += 1) {
    await setIds(['S0'])
    await s3.page.waitForTimeout(260)
    const gone = await s3.page.evaluate(boardSnap)
    check('③-窄版第 ' + round + '/6 轮：只剩当前会话隐藏且 0 hooks/pageerror',
      !gone.node && !gone.rail && w3.hooksCount() === 0 && w3.state.pageErrors.length === 0,
      'node=' + gone.node + ' hooks=' + w3.hooksCount() + ' errs=' + JSON.stringify(w3.state.pageErrors.slice(0, 1)))

    await setIds(p3Ids)
    await s3.page.waitForTimeout(260)
    const back = await s3.page.evaluate(boardSnap)
    check('③-窄版第 ' + round + '/6 轮：切回多行恢复 4 行且 0 hooks/pageerror',
      back.node && back.mode === 'compact' && back.rowIds.length === 4 && w3.hooksCount() === 0 && w3.state.pageErrors.length === 0,
      'mode=' + back.mode + ' rows=' + back.rowIds.length + ' hooks=' + w3.hooksCount())
  }
  await s3.ctx.close()
} catch (err) {
  check('浏览器场景执行不抛未捕获脚本异常', false, String(err && err.stack ? err.stack : err))
} finally {
  await browser.close()
  server.close()
}

console.log('\n合计 ' + passed + ' 过 / ' + failed + ' 失败（共 ' + (passed + failed) + ' 条）')
process.exit(failed === 0 ? 0 : 1)
