/**
 * R280 窄版（compact）排序/分层键与渲染键同源回归：纯 Node、不起浏览器、不联网、不写文件。
 *
 * 背景：sortCompactUrgent / compactTierRows / compactRowLimit 曾用 r.phase，而渲染 data-phase 用
 * eff = groupPhase ?? phase（effectivePhaseOf 在子会话 pendingInteraction/running 时把父行提升为 wait/run）。
 * 后果：自身 done + 子在跑的行画成 run（蓝色流光）却排进 done 段，挡住未读达成行。
 *
 * 覆盖：
 *  1 sortCompactUrgent：done+groupPhase=run 按 run 段排序，排在 done 行之前；
 *  2 compactTierRows：idle+groupPhase=run（超 1 小时）进 A 层，不进 B、不掉出；
 *  3 compactRowLimit：idle+groupPhase=run 计为 active；
 *  4 不变量：遍历 A 层，排序键（eff）与渲染 data-phase 同值且非降序；源码守卫两处 data-phase 都用 eff；
 *  5 动画记忆恢复行不回归：恢复 done 无子会话 → done 段；带在跑子会话 → groupPhase=run 进 run 段；恢复 fail 计入 tally.fail；
 *  6 无 groupPhase 的裸 phase 夹具：排序/分层/行数预算与改动前完全一致；
 *  7 先生 2026-12-29 拍板口径：未读达成行排所有 run 行之后（不提前、不置顶）；
 *  8 R281 底栏「在跑指标」候选与右侧「跑 N」计数同源（eff），自身在跑优先、纯子会话在跑精简形态不落 waiting。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const SRC_PATH = process.env.PITWALL_CLIENT || path.join(here, '..', 'client.js')
const code = fs.readFileSync(SRC_PATH, 'utf8')

let failed = 0
let total = 0
const check = (name, fn) => {
  total += 1
  try { fn(); console.log('✓ ' + name) } catch (e) { failed += 1; console.log('✗ ' + name + ' — ' + (e && e.stack ? e.stack.split('\n')[0] : e)) }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg || '断言失败') }
const eq = (a, b, msg) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((msg || '值不等') + '：' + x + ' !== ' + y) }

// ── 载入 client.js（与 anim-unread-persist.mjs 同款最小桩，仅取 __test 纯函数）──
const windowStub = {
  __ModuleLoader__: { load: (spec) => { captured = spec } },
  innerWidth: 1400,
  innerHeight: 900,
  addEventListener() {},
  removeEventListener() {},
  setTimeout: () => 0,
  clearTimeout() {},
  requestAnimationFrame: (fn) => { fn(0); return 1 },
  cancelAnimationFrame() {},
  fetch: () => Promise.reject(new Error('no network in offline test')),
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
}
const React = {
  Fragment: Symbol('Fragment'),
  createElement: (type, props, ...children) => ({ type, props: props || {}, children, key: props && props.key }),
  useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useRef: (value) => ({ current: value }),
  useCallback: (fn) => fn,
}
const documentStub = {
  createElement: () => ({ setAttribute() {}, remove() {}, textContent: '', value: '', style: {}, select() {} }),
  execCommand: () => false,
  body: { appendChild() {}, removeChild() {} },
  head: { appendChild() {} },
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => null,
  elementFromPoint: () => null,
  activeElement: null,
  hidden: false,
  visibilityState: 'visible',
}
let captured = null
new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const plugin = captured.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require: ' + name) })
const T = plugin.__test

const NOW = Date.now()
const HOUR = 3600000
const effOf = (r) => (r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase)
const RANK = { wait: 0, fail: 1, run: 2, done: 3 }

// ── 7 先生拍板口径：未读达成排在所有 run 行之后 ────────────────────────
check('R280-1 sortCompactUrgent：done+groupPhase=run 按 run 段排序，排在 done 行（含未读达成）之前', () => {
  const P = { id: 'P', phase: 'done', groupPhase: 'run', at: NOW, unread: true, waitMs: 1 }
  const X = { id: 'X', phase: 'done', at: NOW - 1000, unread: true, waitMs: 1 }
  const D = { id: 'D', phase: 'done', at: NOW - 5000, unread: true, waitMs: 1 }
  const out = T.sortCompactUrgent([X, P, D])
  eq(out.map((r) => r.id), ['P', 'X', 'D'], 'P 必须排在 X 之前；P(done+子在跑) 进 run 段，X/D 留在 done 段')
  eq(effOf(out[0]), 'run')
  eq(out.map(effOf), ['run', 'done', 'done'])
})

check('R280-2 排序分段：等您 → 失败 → 在跑 → 达成；done→run/idle→run 归 run 段，done→wait/idle→fail 归对应段', () => {
  const rows = [
    { id: 'D1', phase: 'done', at: NOW - 3000, unread: true, waitMs: 5 },
    { id: 'P', phase: 'done', groupPhase: 'run', at: NOW - 1000, unread: true, waitMs: 5 },
    { id: 'R', phase: 'run', at: NOW - 9000, waitMs: 5 },
    { id: 'I', phase: 'idle', groupPhase: 'run', at: NOW - 30 * HOUR, waitMs: 5 },
    { id: 'Q', phase: 'done', groupPhase: 'wait', waitMs: 900, at: NOW - 8000 },
    { id: 'W', phase: 'wait', waitMs: 100, at: NOW - 7000 },
    { id: 'K', phase: 'idle', groupPhase: 'fail', at: NOW - 6000 },
    { id: 'F', phase: 'fail', at: NOW - 5000 },
    { id: 'D2', phase: 'done', at: NOW - 2000, unread: true, waitMs: 5 },
    { id: 'X', phase: 'done', at: NOW + 9999, unread: true, waitMs: 5 },
    { id: 'Z', phase: 'idle', at: NOW - 30 * HOUR },
  ]
  const tiers = T.compactTierRows(rows, NOW)
  eq(tiers.a.map((r) => r.id), ['Q', 'W', 'F', 'K', 'P', 'R', 'I', 'X', 'D2', 'D1'], 'A 层排序键必须按 eff（groupPhase ?? phase）分组')
  eq(tiers.b.length, 0, 'A 层之外只剩超 1 小时的裸 idle Z，不进 B')
  eq(effOf(tiers.a[0]), 'wait')
  eq(effOf(tiers.a[2]), 'fail')
  eq(['P', 'R', 'I'].map((id) => effOf(tiers.a.find((r) => r.id === id))), ['run', 'run', 'run'])
  eq(effOf(tiers.a.find((r) => r.id === 'Q')), 'wait')
  eq(effOf(tiers.a.find((r) => r.id === 'K')), 'fail')
})

check('R280-3 compactTierRows：idle+groupPhase=run（昨天，超 1 小时）必须进 A 层，不得进 B、不得掉出', () => {
  const y = NOW - 30 * HOUR
  const Iold = { id: 'Iold', phase: 'idle', groupPhase: 'run', at: y }
  const freshIdle = { id: 'Fresh', phase: 'idle', at: NOW - 60000 }
  const oldIdle = { id: 'OldIdle', phase: 'idle', at: y }
  const tiers = T.compactTierRows([Iold, freshIdle, oldIdle], NOW)
  eq(tiers.a.map((r) => r.id), ['Iold'], 'idle+子在跑进 A 层')
  eq(tiers.b.map((r) => r.id), ['Fresh'], '裸 idle 仍在 1 小时内进 B；裸 idle 超 1 小时掉出')
  assert(!tiers.b.some((r) => r.id === 'Iold'), 'Iold 不得进 B')
})

check('R280-4 compactRowLimit：idle+groupPhase=run 计为 active（与 A 层/渲染同源）', () => {
  eq(T.compactRowLimit([{ phase: 'idle', groupPhase: 'run' }]), T.COMPACT_ROWS, '单个 active → active+2 恰好等于 COMPACT_ROWS=3')
  eq(T.compactRowLimit([{ phase: 'run' }, { phase: 'idle', groupPhase: 'run' }]), 4, '1 个 run + 1 个 idle+子在跑 = 2 个 active → 4（旧口径只算 1 → 3）')
  eq(T.compactRowLimit([{ phase: 'idle', groupPhase: 'run' }, { phase: 'idle', groupPhase: 'run' }]), 4, '两个 idle+子在跑 = 2 个 active')
  eq(T.compactRowLimit([{ phase: 'idle', groupPhase: 'wait' }, { phase: 'idle', groupPhase: 'fail' }]), 4, 'idle+子在等 / idle+自身失败（groupPhase）同样计 active')
  eq(T.compactRowLimit([{ phase: 'idle' }, { phase: 'idle' }]), T.COMPACT_ROWS, '裸 idle 仍不计 active')
})

// ── 4 不变量：排序键 == 显示键 ─────────────────────────────────────────
check('R280-5 不变量：A 层每行排序键 eff == 渲染 data-phase，且排序结果按 eff 非降序；源码两处 data-phase 都取 eff', () => {
  const rows = [
    { id: 'W', phase: 'wait', waitMs: 100, at: NOW - 7000 },
    { id: 'F', phase: 'fail', at: NOW - 5000 },
    { id: 'R', phase: 'run', at: NOW - 9000 },
    { id: 'P', phase: 'done', groupPhase: 'run', at: NOW - 1000, unread: true, waitMs: 5 },
    { id: 'I', phase: 'idle', groupPhase: 'run', at: NOW - 30 * HOUR, waitMs: 5 },
    { id: 'X', phase: 'done', at: NOW + 9999, unread: true, waitMs: 5 },
    { id: 'D', phase: 'done', at: NOW - 3000, unread: true, waitMs: 5 },
  ]
  const a = T.compactTierRows(rows, NOW).a
  eq(a.length, rows.length, '7 行全部进 A 层（含 idle+子在跑）')
  const ranks = a.map((r) => {
    const e = effOf(r)
    assert(RANK[e] !== undefined, 'A 层不得出现非 wait/fail/run/done 的 eff：' + e)
    assert(effOf(r) === e, '渲染键与排序键必须同值')
    return RANK[e]
  })
  assert(ranks.every((v, i) => i === 0 || ranks[i - 1] <= v), '排序键必须按 eff 非降序：' + JSON.stringify(ranks))
  eq(a.map((r) => r.id), ['W', 'F', 'R', 'P', 'I', 'X', 'D'], '按 eff 分组后各段次序符合拍板口径（run 段保持入参序）')

  // 源码守卫：满宽 Row 与窄版 CompactRow 的 data-phase 都用 eff = groupPhase ?? phase
  const effExpr = 'const eff = row.groupPhase !== undefined && row.groupPhase !== null ? row.groupPhase : row.phase'
  const effCount = code.split(effExpr).length - 1
  assert(effCount >= 2, 'Row / CompactRow 两处 eff 表达式必须仍为 groupPhase ?? phase，实际 ' + effCount + ' 处')
  const dataPhaseCount = code.split("'data-phase': eff").length - 1
  assert(dataPhaseCount >= 2, "Row / CompactRow 两处 'data-phase': eff 必须仍在，实际 " + dataPhaseCount + ' 处')
  // 三处窄版键必须是 eff
  assert(code.includes('const ep = r.groupPhase ?? r.phase'), 'compactTierRows 必须用 ep = groupPhase ?? phase')
  assert(code.includes('const p = r.groupPhase ?? r.phase'), 'compactRowLimit 必须用 p = groupPhase ?? phase')
  assert(code.includes(": (r.groupPhase !== undefined && r.groupPhase !== null ? r.groupPhase : r.phase)"), 'sortCompactUrgent 的 rank 必须取 groupPhase ?? phase')
  // 签名与 red-line 函数未动
  assert(code.includes('function shouldCompactRow(row, narrow)'), 'shouldCompactRow 签名不得变')
  assert(code.includes('function compactTierRows(rows, nowMs, keepCurrentDoneId)'), 'compactTierRows 签名不得变')
})

// ── 5 动画记忆恢复行不回归 + tally 口径 ─────────────────────────────────
check('R280-6 animMap 恢复行：无子会话 done 仍在 done 段；带在跑子会话 → groupPhase=run 进 run 段；恢复 fail 计入 tally.fail', () => {
  const now = Date.now()
  const ids = ['RD', 'RK', 'rkChild', 'RF']
  const byId = {}
  for (const id of ids) {
    byId[id] = { id, title: '会话 ' + id, cwd: 'D:/x', updatedAt: now - 120000, blank: false, origin: 'user' }
  }
  byId.rkChild = { id: 'rkChild', parentId: 'RK', title: 'RK 的孩子', cwd: 'D:/x', updatedAt: now - 1000, blank: false, origin: 'subagent' }
  const status = new Map([['rkChild', { running: true }]])
  const animMap = {
    RD: { k: 'done', at: now - 1000, turn: 1 },
    RK: { k: 'done', at: now - 1000, turn: 1 },
    RF: { k: 'fail', at: now - 1000, turn: 1 },
  }
  const rows = T.buildRows({ ids, byId }, status, true, 'OTHER', (k) => k, new Map(), 'all', 'off', '', new Set(), null, null, null, undefined, animMap)
  const by = {}
  rows.forEach((r) => { by[r.id] = r })
  assert(by.RD && by.RK && by.RF, '三行恢复行都应出现')
  eq(by.RD.phase, 'done'); eq(by.RD.groupPhase, 'done'); eq(by.RD.unread, true); eq(by.RD.restoredKind, 'done')
  eq(by.RK.phase, 'done', '恢复行自身 phase=done'); eq(by.RK.groupPhase, 'run', '带在跑子会话 → groupPhase=run'); eq(by.RK.unread, true)
  eq(by.RF.phase, 'fail'); eq(by.RF.groupPhase, 'fail'); eq(by.RF.restoredKind, 'fail')

  const a = T.compactTierRows(rows, now).a
  eq(a.map((r) => r.id), ['RF', 'RK', 'RD'], '恢复 fail → run（子在跑）→ done（无子会话）三段，RK 在 RD 之前')
  eq(T.sortCompactUrgent(rows).map((r) => r.id), ['RF', 'RK', 'RD'], 'sortCompactUrgent 同样按 eff 排序')
  eq(rows.tally, { run: 1, wait: 0, fail: 1 }, '恢复到 fail 的行要计入底栏「败」（修复前 tally.fail 为 0）')
})

// ── 6 裸 phase 夹具防回归 ──────────────────────────────────────────────
check('R280-7 无 groupPhase 的裸 phase 夹具：排序、分层、行数预算与改动前完全一致', () => {
  const bare = [
    { id: 'bDoneOld', phase: 'done', at: NOW - 5000, unread: true },
    { id: 'bWait', phase: 'wait', waitMs: 100, at: NOW - 3000 },
    { id: 'bRun', phase: 'run', at: NOW - 2000 },
    { id: 'bFail', phase: 'fail', at: NOW - 1000 },
    { id: 'bDoneNew', phase: 'done', at: NOW - 500, unread: true },
    { id: 'bIdleFresh', phase: 'idle', at: NOW - 60000 },
    { id: 'bIdleOld', phase: 'idle', at: NOW - 3 * 24 * HOUR },
  ]
  const tiers = T.compactTierRows(bare, NOW)
  eq(tiers.a.map((r) => r.id), ['bWait', 'bFail', 'bRun', 'bDoneNew', 'bDoneOld'], 'A 层顺序与旧 rank(r.phase) 完全一致')
  eq(tiers.b.map((r) => r.id), ['bIdleFresh'], 'B 层仍是 1 小时内裸 idle')
  eq(T.sortCompactUrgent(bare).map((r) => r.id), ['bWait', 'bFail', 'bRun', 'bDoneNew', 'bDoneOld'], 'sortCompactUrgent 裸夹具与旧结果一致')

  const limitRows = [
    { id: 'l1', phase: 'run' },
    { id: 'l2', phase: 'wait' },
    { id: 'l3', phase: 'fail' },
    { id: 'l4', phase: 'done', unread: true },
    { id: 'l5', phase: 'done', unread: false, isToday: false },
    { id: 'l6', phase: 'idle', isToday: false },
  ]
  eq(T.compactRowLimit(limitRows), 6, '裸 phase 行数预算：4 个 active（run/wait/fail/未读达成）+2 = 6，与旧公式一致')
})

// ── 7 拍板口径：未读达成行排在所有 run 行之后 ───────────────────────────
check('R280-8 拍板口径：未读达成行（哪怕最新）仍排在所有 run 行之后，不提前、不置顶', () => {
  const rows = [
    { id: 'D_newest', phase: 'done', at: NOW + 99999, unread: true, waitMs: 0 },
    { id: 'R_ancient', phase: 'run', at: NOW - 30 * 24 * HOUR, waitMs: 0 },
    { id: 'R_new', phase: 'run', at: NOW, waitMs: 0 },
    { id: 'P_done_run', phase: 'done', groupPhase: 'run', at: NOW + 50000, unread: true, waitMs: 0 },
    { id: 'D_old', phase: 'done', at: NOW - 99999, unread: true, waitMs: 0 },
  ]
  const out = T.sortCompactUrgent(rows)
  const lastRunIdx = Math.max(...out.map((r, i) => (effOf(r) === 'run' ? i : -1)))
  const doneIdxs = out.map((r, i) => (effOf(r) === 'done' ? i : -1)).filter((i) => i >= 0)
  assert(doneIdxs.length === 2, '两条 eff=done 的达成行都要在列表里（P_done_run 的 eff 是 run，不算达成段）')
  assert(doneIdxs.every((i) => i > lastRunIdx), '所有未读达成行必须排在全部 run 行之后：run 最后位置=' + lastRunIdx + '，done 位置=' + JSON.stringify(doneIdxs))
  eq(out.filter((r) => effOf(r) === 'run').map((r) => r.id).sort(), ['P_done_run', 'R_ancient', 'R_new'], 'done+子在跑的行归 run 段')
  eq(out.map((r) => r.id), ['R_ancient', 'R_new', 'P_done_run', 'D_newest', 'D_old'], 'run 段保持入参序；done 段按 at 降序，最旧达成在最后')
})

// ── 8 R281 底栏在跑指标候选与「跑 N」计数同源 ──────────────────────────
check('R281-1 selectRunBarRows：按 eff=groupPhase ?? phase 选行——自身 run 与「自身 idle/done + 子在跑」都进候选，裸 idle 不进', () => {
  const rows = [
    { id: 'own', phase: 'run', at: NOW },
    { id: 'idleSub', phase: 'idle', groupPhase: 'run', at: NOW },
    { id: 'doneSub', phase: 'done', groupPhase: 'run', at: NOW },
    { id: 'idle', phase: 'idle', at: NOW },
    { id: 'wait', phase: 'wait', groupPhase: 'wait', at: NOW },
    { id: 'done', phase: 'done', at: NOW },
    { id: 'idleFail', phase: 'idle', groupPhase: 'fail', at: NOW },
  ]
  eq(T.selectRunBarRows(rows).map((r) => r.id), ['own', 'idleSub', 'doneSub'], '只收 eff=run 的行，同级保持 allRows 原顺序')
})

check('R281-2 selectRunBarRows 排序：当前会话优先（哪怕自身 idle 只是子在跑）→ 自身在跑 → 只有子会话在跑；同级保持原顺序', () => {
  const rows = [
    { id: 'subA', phase: 'idle', groupPhase: 'run' },
    { id: 'ownA', phase: 'run' },
    { id: 'subB', phase: 'done', groupPhase: 'run' },
    { id: 'curSub', phase: 'idle', groupPhase: 'run', isCurrent: true },
    { id: 'ownB', phase: 'run' },
    { id: 'ownC', phase: 'run' },
  ]
  eq(T.selectRunBarRows(rows).map((r) => r.id), ['curSub', 'ownA', 'ownB', 'ownC', 'subA', 'subB'])
  eq(T.selectRunBarRows([{ id: 'sub', phase: 'idle', groupPhase: 'run', isCurrent: true }, { id: 'own', phase: 'run' }]).map((r) => r.id), ['sub', 'own'], '当前会话是纯子会话在跑也得排第一')
  eq(T.selectRunBarRows([{ id: 'x', phase: 'idle' }, null, undefined]).map((r) => r.id), [], '空/非对象行安全跳过')
  eq(T.selectRunBarRows(null), [], 'null 返回空数组')
})

check('R281-3 同源不变量：buildRows 夹具（自身 idle + 子在跑）下候选 == eff=run 行 == tally.run', () => {
  const now = Date.now()
  const ids = ['OWN', 'P', 'kid', 'IDLE']
  const byId = {}
  for (const id of ids) byId[id] = { id, title: '会话 ' + id, cwd: 'D:/x', updatedAt: now - 1000, blank: false, origin: 'user' }
  byId.kid = { id: 'kid', parentId: 'P', title: 'P 的孩子', cwd: 'D:/x', updatedAt: now - 500, blank: false, origin: 'subagent' }
  const status = new Map([['OWN', { running: true }], ['kid', { running: true }]])
  const rows = T.buildRows({ ids, byId }, status, true, 'OTHER', (k) => k, new Map(), 'all', 'off', '', new Set(), null, null, null, undefined, undefined)
  const by = {}
  rows.forEach((r) => { by[r.id] = r })
  eq(by.OWN.phase, 'run')
  eq(by.P.phase, 'idle', '父行自身相位仍 idle')
  eq(by.P.groupPhase, 'run', '子在跑把父行有效相位提升为 run')
  const cand = T.selectRunBarRows(rows)
  const effRun = rows.filter((r) => effOf(r) === 'run')
  eq(cand.map((r) => r.id), effRun.map((r) => r.id), '候选与渲染/计数同源（同一批行、同一顺序）')
  eq(cand.length, rows.tally.run, '候选数 == 底栏「跑 N」计数')
  assert(cand.some((r) => r.id === 'P'), '自身 idle + 子在跑的行必须进底栏指标候选')
  assert(!cand.some((r) => r.id === 'IDLE'), '自身 idle 且无子在跑的行不得进候选')
  eq(rows.tally.run, 2, 'OWN + P 两条计入跑')
})

check('R281-4 源码守卫：纯子会话在跑不落 waiting、不画火花、图例不列速度/首字/总 token；自身在跑四枚指标与等待态照旧', () => {
  assert(code.includes('const selfRun = runSelf'), 'runBarNode 用 runSelf 区分自身是否在跑')
  assert(code.includes('const waiting = selfRun && total === 0 && speed === null && ttft <= 0 && avgTtft <= 0'), 'waiting 必须有 selfRun 前置，纯子会话行不得落 waiting')
  // 汇总态也不画单条速度火花（汇总速度为总吞吐，画某一条的曲线会误导），守卫补上 runAggregate 条件
  assert(code.includes('if (runAggregate || !selfRun || barExtraHidden || sparkState.id !== runRow.id'), '火花必须排除非自身在跑的行与汇总态')
  assert(code.includes("runSubsOnlyAria: '该会话自身未在跑，子会话在跑'"), 'zh 文案写明自身未在跑')
  assert(code.includes("runSubsOnlyAria: 'This session is not running itself; subagents running'"), 'en 文案同步')
  assert(code.includes("'data-run-mode': selfRun ? 'self' : 'subs'"), 'data-run-mode 标记 self/subs')
  // R281 之后底栏汇总把渲染块重构成 runAggregate → selfRun → 纯子会话三分支，改用 parts.push(...)，守卫按当前写法同步
  assert(code.includes("parts.push(metric('sub', IconUsers(), String(subs), subRun > 0 ? '（' + String(subRun) + ' ' + t('running') + '）' : '', subTip))"), '纯子会话形态只渲染子会话数（total + 其中在跑）')
  assert(code.includes("selfRun ? row('speed', IconBolt()"), '图例 speed 行仅在 selfRun 时列')
  assert(code.includes("selfRun ? row('first', IconTimer()"), '图例 first 行仅在 selfRun 时列')
  assert(code.includes("selfRun ? row('total', IconStack()"), '图例 total 行仅在 selfRun 时列')
  assert(code.includes("if (waiting) parts.push(h('span', { key: 'wait'"), '自身在跑的 waiting 分支保留')
  assert(code.includes("else parts.push(metric('speed', IconBolt(), speed !== null ? String(Math.round(speed)) : '—'"), '自身在跑的速度指标保留')
  assert(code.includes("if (!waiting && barFitLevel < 4) parts.push(metric('first'"), '自身在跑的首字指标保留')
  assert(code.includes("if (!waiting && barFitLevel < 5) parts.push(metric('total'"), '自身在跑的总 token 指标保留')
})

console.log('')
console.log('R280 窄版排序/分层键同源回归：' + (failed === 0 ? 'PASS' : 'FAIL') + ' — ' + total + ' checks, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
