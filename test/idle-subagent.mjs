/**
 * R281 子会话漏判回归（纯 Node、不起浏览器、不联网、不写文件）：
 * DSH 的 byId 除 Host list 成员（ids）外，还含 subagentCatalog / retained fallback 行（它们不进 ids）。
 * 修复前 childrenOf 只遍历 ids、effectivePhaseOf/subCounts 只看 statusMap.running===true：
 *   - 只在 byId 里的在跑子会话 → 父行 groupPhase/tally 判成空闲（窄版 tally / activeNow / 待机胶囊漏判）；
 *   - statusMap 有该子会话但 running 为 undefined 时，不回退 byId 行的 running（DSH 自己用 ?? summaries[id].running）。
 *
 * 覆盖：
 *  1 byId-only 子会话在跑（statusMap running=true）→ 父行上浮 run、tally.run 计入、subCounts/children 计入；
 *  2 statusMap 缺该子会话项、仅 byId 行 running=true → 同样上浮（原来漏判）；
 *  3 statusMap 有项但 running===undefined → 回退 byId 行 running；
 *  4 statusMap 明确 running=false → 以它为准，不回退（与 DSH ?? 口径一致，不误报在跑）；
 *  5 byId-only 子会话 pendingInteraction → 父行上浮 wait；
 *  6 对照：子会话在 ids（Host list 成员）时结果与 byId-only 一致，且子会话本身仍不单列；
 *  7 边界：byId-only 非 subagent 行、无 parentId / 孤儿 parentId 的子行不生成行、不重复计票；
 *  8 !showAll 工作区过滤：范围外父行因 byId-only 在跑子行被视作 hot（保留 + 计票），不在跑时照旧跳过；
 *  9 父自身在跑 + byId-only 子在跑：父行只计 1 票（子会话不单独计票）；
 * 10 父自身 done + byId-only 子在跑：phase=done / groupPhase=run，tally.run 计入，排序/分层按 run，filter=run 可命中；
 * 11 sameBoardList / narrow / strict 覆盖 byId-only 子行：running/标题/parentId/增删/更新时间桶变化触发失效，
 *    非 subagent 的 byId-only 行变化不触发（不制造多余重渲染）；沿用 ids 行同桶行为；
 * 12 源码守卫：childrenOf 与 Board livePhaseById 都按 byId 全量扫描，kidRunningOf 在 effectivePhaseOf / subCounts 复用。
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

// ── 载入 client.js（与 compact-eff-key.mjs / anim-unread-persist.mjs 同款最小桩，仅取 __test 纯函数）──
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
const mkUser = (id, extra) => Object.assign({ id, title: '会话 ' + id, cwd: 'D:/x', updatedAt: NOW - 60000, blank: false, origin: 'user' }, extra || {})
const mkKid = (id, parentId, extra) => Object.assign({ id, parentId, title: '子 ' + id, cwd: 'D:/x', updatedAt: NOW - 30000, blank: false, origin: 'subagent' }, extra || {})
// buildRows(list, statusMap, showAll, currentId, t, stateMap, filter, demoFail, search, hidden, prevOrder, periodTagIds, workspaceScope, pendingDone, animMap)
const build = (list, status, opts) => {
  const o = opts || {}
  return T.buildRows(list, status, o.showAll !== false, o.currentId || 'OTHER', (k) => k, new Map(),
    o.filter || 'all', 'off', '', new Set(), null, null, o.scope === undefined ? null : o.scope, undefined, null)
}
const only = (rows, id) => { const hit = rows.filter((r) => r.id === id); if (hit.length !== 1) throw new Error(id + ' 行不唯一：' + rows.map((r) => r.id).join(',')); return hit[0] }

// ── 1 byId-only 子会话在跑（statusMap running=true）────────────────────
check('R281-1 byId-only 子会话在跑（statusMap running=true）：父行 groupPhase=run、tally.run=1、subCounts/children 计入、窄版 A 层/预算同源', () => {
  const list = { ids: ['P'], byId: { P: mkUser('P'), K: mkKid('K', 'P') } }
  const rows = build(list, new Map([['K', { running: true }]]))
  eq(rows.length, 1, '子会话不单列（R277）')
  const p = rows[0]
  eq(p.id, 'P')
  eq(p.phase, 'idle', '父自身仍 idle')
  eq(p.groupPhase, 'run', '子在跑 → 父行上浮 run')
  eq(rows.tally, { run: 1, wait: 0, fail: 0 }, 'tally.run 必须计入（旧实现为 0 → 底栏「空闲」）')
  eq(p.subCounts, { total: 1, running: 1, waiting: 0, done: 0, failed: 0, unknown: 0, groupWaitMs: 0 })
  eq(p.children.map((c) => c.id), ['K'])
  eq(p.children[0].phase, 'run')
  eq(T.compactTierRows(rows, NOW).a.map((r) => r.id), ['P'], 'idle+子在跑必须进窄版 A 层')
  eq(T.compactRowLimit(rows), T.COMPACT_ROWS, '1 个 active → active+2 = COMPACT_ROWS')
})

// ── 2 statusMap 缺项，仅 byId 行 running ───────────────────────────────
check('R281-2 statusMap 没有该子会话（catalog/retained fallback 场景）：回退 byId 行 running=true → 父行上浮 run', () => {
  const list = { ids: ['P'], byId: { P: mkUser('P'), K: mkKid('K', 'P', { running: true }) } }
  const rows = build(list, new Map())
  const p = only(rows, 'P')
  eq(p.phase, 'idle')
  eq(p.groupPhase, 'run', 'statusMap 缺项时必须回退 byId 行 running')
  eq(rows.tally, { run: 1, wait: 0, fail: 0 })
  eq(p.subCounts.running, 1, 'subCounts.running 复用同一口径')
  eq(p.subCounts.unknown, 0)
  eq(p.children[0].phase, 'run', 'phaseOf 已有 summary.running 回退，子行也显示在跑')
})

// ── 3 statusMap 有键但 running===undefined ─────────────────────────────
check('R281-3 statusMap 有该子会话但 running===undefined（DSH 发布表常态）：回退 byId 行 running=true', () => {
  const list = { ids: ['P'], byId: { P: mkUser('P'), K: mkKid('K', 'P', { running: true }) } }
  const rows = build(list, new Map([['K', {}]]))
  const p = only(rows, 'P')
  eq(p.groupPhase, 'run', 'running undefined 必须回退 byId（与 DSH ?? 一致）')
  eq(rows.tally.run, 1)
  eq(p.subCounts, { total: 1, running: 1, waiting: 0, done: 0, failed: 0, unknown: 0, groupWaitMs: 0 })
})

// ── 4 statusMap 明确 false 优先 ────────────────────────────────────────
check('R281-4 statusMap 明确 running=false 时以它为准（不回退 byId 行）：不误报在跑，状态有键仍按 done 计数', () => {
  const list = { ids: ['P'], byId: { P: mkUser('P'), K: mkKid('K', 'P', { running: true }) } }
  const rows = build(list, new Map([['K', { running: false }]]))
  const p = only(rows, 'P')
  eq(p.phase, 'idle')
  eq(p.groupPhase, 'idle', 'statusMap 明确 false 不得回退 byId 的 true（false 不是空值）')
  eq(rows.tally, { run: 0, wait: 0, fail: 0 })
  eq(p.subCounts.running, 0)
  eq(p.subCounts.done, 1, '有 status 且非 pending/run/fail → 维持原 done 桶')
  eq(p.children[0].phase, 'idle')
})

// ── 5 byId-only 子会话在等 ─────────────────────────────────────────────
check('R281-5 byId-only 子会话 pendingInteraction → 父行 groupPhase=wait、tally.wait=1、subCounts.waiting=1', () => {
  const list = { ids: ['P'], byId: { P: mkUser('P'), K: mkKid('K', 'P', { running: true }) } }
  const rows = build(list, new Map([['K', { running: true, pendingInteraction: { kind: 'approval' } }]]))
  const p = only(rows, 'P')
  eq(p.groupPhase, 'wait', 'wait 优先于 run')
  eq(rows.tally, { run: 0, wait: 1, fail: 0 })
  eq(p.subCounts.waiting, 1)
  eq(p.subCounts.running, 0)
  eq(p.children[0].phase, 'wait')
})

// ── 6 对照组：子会话在 ids ─────────────────────────────────────────────
check('R281-6 对照：子会话在 ids（Host list 成员）时与 byId-only 结果一致', () => {
  const list = { ids: ['P', 'K'], byId: { P: mkUser('P'), K: mkKid('K', 'P') } }
  const rows = build(list, new Map([['K', { running: true }]]))
  eq(rows.length, 1, '子会话在 ids 里也不单列')
  const p = rows[0]
  eq(p.id, 'P')
  eq(p.groupPhase, 'run')
  eq(rows.tally, { run: 1, wait: 0, fail: 0 })
  eq(p.subCounts.total, 1)
  eq(p.subCounts.running, 1)
  eq(p.children.map((c) => c.id), ['K'])
})

// ── 7 边界：不重复计票、不生成幽灵行 ──────────────────────────────────
check('R281-7 边界：byId-only 非 subagent 行 / 无 parentId / 孤儿 parentId 不生成行、不重复计票', () => {
  const list = {
    ids: ['P'],
    byId: {
      P: mkUser('P'),
      K1: mkKid('K1', 'P', { running: true }),
      N: mkUser('N', { running: true }),               // 非 subagent、不在 ids（Board 不渲染）
      K2: mkKid('K2', '', { running: true }),           // parentId 空
      K3: mkKid('K3', 'GHOST', { running: true }),      // 父行不在 ids
    },
  }
  const status = new Map([['K1', { running: true }], ['N', { running: true }], ['K2', { running: true }], ['K3', { running: true }]])
  const rows = build(list, status)
  eq(rows.map((r) => r.id), ['P'], '只为 ids 里非 subagent 的行建 row')
  const p = rows[0]
  eq(p.groupPhase, 'run')
  eq(rows.tally, { run: 1, wait: 0, fail: 0 }, '非 subagent 的 byId-only 行不得计票')
  eq(p.subCounts, { total: 1, running: 1, waiting: 0, done: 0, failed: 0, unknown: 0, groupWaitMs: 0 })
  eq(p.children.map((c) => c.id), ['K1'], '无 parentId / 孤儿不得挂进来')
})

// ── 8 工作区过滤：byId-only 子在跑 → 父行视作 hot ──────────────────────
check('R281-8 !showAll 工作区过滤：范围外父行有 byId-only 在跑子会话 → 视作 hot 保留并计票；不在跑时照旧跳过', () => {
  const mkList = (kidRunning) => ({
    ids: ['P'],
    byId: {
      P: mkUser('P', { cwd: 'D:/other' }),
      CUR: mkUser('CUR', { cwd: 'D:/ws' }),
      K: mkKid('K', 'P', { running: kidRunning }),
    },
  })
  const hot = T.buildRows(mkList(true), new Map([['K', { running: true }]]), false, 'CUR', (k) => k, new Map(),
    'all', 'off', '', new Set(), null, null, null, undefined, null)
  eq(hot.map((r) => r.id), ['P'], '范围外但在跑的父行必须保留（旧实现被 continue 掉）')
  eq(hot[0].groupPhase, 'run')
  eq(hot.tally, { run: 1, wait: 0, fail: 0 }, '窄版 tally 不得判成空闲')
  const cold = T.buildRows(mkList(false), new Map(), false, 'CUR', (k) => k, new Map(),
    'all', 'off', '', new Set(), null, null, null, undefined, null)
  eq(cold.map((r) => r.id), [], '范围外、非 hot、未置顶、无周期标签的父行照旧跳过')
  eq(cold.tally, { run: 0, wait: 0, fail: 0 })
})

// ── 9 父自身在跑 + 子在跑：不重复计票 ─────────────────────────────────
check('R281-9 父自身在跑 + byId-only 子在跑：父行只计 1 票（子会话不单独计票）', () => {
  const list = { ids: ['P'], byId: { P: mkUser('P', { running: true }), K: mkKid('K', 'P', { running: true }) } }
  const rows = build(list, new Map([['P', { running: true }], ['K', { running: true }]]))
  eq(rows.length, 1)
  const p = rows[0]
  eq(p.phase, 'run')
  eq(p.groupPhase, 'run')
  eq(rows.tally, { run: 1, wait: 0, fail: 0 }, '子会话自身不进 tally')
  eq(p.subCounts.running, 1)
  eq(p.children.map((c) => c.id), ['K'])
})

// ── 10 父自身 done + 子在跑 ────────────────────────────────────────────
check('R281-10 父自身 done + byId-only 子在跑：phase=done / groupPhase=run、tally.run 计入、窄版按 run 排序/分层、filter=run 可命中', () => {
  const list = { ids: ['P'], byId: { P: mkUser('P'), K: mkKid('K', 'P', { running: true }) } }
  const status = new Map([['P', { completionUnread: true }], ['K', { running: true }]])
  const rows = build(list, status)
  const p = only(rows, 'P')
  eq(p.phase, 'done')
  eq(p.unread, true)
  eq(p.groupPhase, 'run', 'done 的父行被子在跑上浮为 run')
  eq(rows.tally, { run: 1, wait: 0, fail: 0 }, 'tally 按有效相位计 run（旧实现按 idle+done 不计 run）')
  const tiers = T.compactTierRows(rows, NOW)
  eq(tiers.a.map((r) => r.id), ['P'])
  eq(tiers.a[0].groupPhase, 'run', 'A 层排序键取 groupPhase')
  eq(T.sortCompactUrgent(rows).map((r) => r.id), ['P'])
  eq(build(list, status, { filter: 'run' }).map((r) => r.id), ['P'], 'filter=run 走 effectivePhaseOf')
})

// ── 11 比较器覆盖 byId-only 子行 ───────────────────────────────────────
check('R281-11 sameBoardList / narrow / strict 覆盖 byId-only 子行：running/标题/parentId/增删/时间桶变化触发失效', () => {
  const snap = (extra) => ({ ids: ['P'], byId: Object.assign({ P: mkUser('P') }, extra || {}) })
  const kRow = (over) => mkKid('K', 'P', over)
  const a = snap({ K: kRow({ running: false }) })
  const b = snap({ K: kRow({ running: true }) })
  assert(T.sameBoardListNarrow(a, b) === false, 'byId-only 子行 running false→true 必须让窄版 selector 失效')
  assert(T.sameBoardListStrict(a, b) === false, 'strict 同样失效')
  assert(T.sameBoardList(a, b) === false, 'sameBoardList 走 narrow，同样失效')
  // 内容相同的两份快照（不同对象引用）→ 相等
  assert(T.sameBoardListNarrow(a, snap({ K: kRow({ running: false }) })) === true, '内容未变必须仍判相等（不制造多余重渲染）')
  assert(T.sameBoardListStrict(a, snap({ K: kRow({ running: false }) })) === true)
  // 非 subagent 的 byId-only 行变化 → 不触发（Board 不读它）
  const n1 = snap({ X: mkUser('X', { running: false }) })
  const n2 = snap({ X: mkUser('X', { running: true }) })
  assert(T.sameBoardListNarrow(n1, n2) === true, '非 subagent 的 byId-only 行 running 变化不应触发重渲染')
  // 增删 byId-only 子行
  assert(T.sameBoardListNarrow(a, snap({})) === false, '删除 byId-only 子行必须失效')
  assert(T.sameBoardListNarrow(snap({}), a) === false, '新增 byId-only 子行必须失效')
  // 标题 / parentId 变化
  assert(T.sameBoardListNarrow(a, snap({ K: kRow({ running: false, title: '改名' }) })) === false, '标题变化必须失效')
  assert(T.sameBoardListNarrow(a, snap({ K: kRow({ running: false, parentId: 'Q' }) })) === false, 'parentId 变化必须失效')
  // updatedAt：窄版 2s 桶内不算变、跨桶算变；strict 始终严格
  const t1 = snap({ K: kRow({ running: false, updatedAt: 1000000 }) })
  const t2 = snap({ K: kRow({ running: false, updatedAt: 1000001 }) })
  const t3 = snap({ K: kRow({ running: false, updatedAt: 1002000 }) })
  assert(T.sameBoardListNarrow(t1, t2) === true, '窄版同 2s 桶不触发')
  assert(T.sameBoardListStrict(t1, t2) === false, 'strict 严格比较 updatedAt')
  assert(T.sameBoardListNarrow(t1, t3) === false, '跨 2s 桶必须触发')
  // ids 行原有行为不变：同桶不触发、跨桶触发
  const i1 = { ids: ['P'], byId: { P: mkUser('P', { updatedAt: 1000000 }), K: kRow({ updatedAt: 1000000 }) } }
  const i2 = { ids: ['P'], byId: { P: mkUser('P', { updatedAt: 1000001 }), K: kRow({ updatedAt: 1000001 }) } }
  const i3 = { ids: ['P'], byId: { P: mkUser('P', { updatedAt: 1002000 }), K: kRow({ updatedAt: 1002000 }) } }
  assert(T.sameBoardListNarrow(i1, i2) === true, 'ids 行同桶行为不变')
  assert(T.sameBoardListNarrow(i1, i3) === false, 'ids 行跨桶行为不变')
})

// ── 12 源码守卫 ────────────────────────────────────────────────────────
check('R281-12 源码守卫：childrenOf 与 livePhaseById 都按 byId 全量扫描，kidRunningOf 在 effectivePhaseOf / subCounts 复用', () => {
  assert((code.split('for (const cs of Object.values(byId))').length - 1) >= 1, 'buildRows 的 childrenOf 必须遍历 Object.values(byId)')
  assert((code.split('for (const s of Object.values(byId))').length - 1) >= 1, 'Board 的 livePhaseById 必须同样遍历 Object.values(byId)')
  assert(code.includes('const kidRunningOf = (kidId)'), '必须存在 kidRunningOf(id)')
  const kidUses = code.split('kidRunningOf(').length - 1
  assert(kidUses >= 2, 'kidRunningOf 必须被 effectivePhaseOf 与 subCounts 复用（至少 2 处调用），实际 ' + kidUses)
  assert(!code.includes('for (let ci = 0; ci < ids.length; ci += 1) { const cs = byId[ids[ci]]'), '旧的只扫 ids 的 childrenOf 循环不得残留')
  assert(!code.includes("if (ks !== undefined && ks !== null && ks.running === true) kr = true"), 'effectivePhaseOf 不得再只看 statusMap.running')
  assert(!code.includes('else if (ks !== undefined && ks !== null && ks.running === true) running += 1'), 'subCounts 不得再只看 statusMap.running')
})

console.log('')
console.log('R281 子会话不在会话列表时仍按在跑计入父行：' + (failed === 0 ? 'PASS' : 'FAIL') + ' — ' + total + ' checks, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
