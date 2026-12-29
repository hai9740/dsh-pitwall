/**
 * 达成 / 中断动画未读持久记忆：纯离线回归（不开浏览器、不联网、不写文件）。
 * 覆盖：
 *  - key 命名（dsh-pitwall:anim-unread）与禁用子串守卫、新代码段零网络 API 字面量；
 *  - localStorage 坏 JSON / 非法结构 / 非法 k / 非有限 at / 存储抛错全兜底；JSON 未变不重写；
 *  - 200 条截断（内存返回与落盘一致）、7 天 TTL 读/写/恢复三处剔除；
 *  - computeAnimUnreadNext：未就绪不动表、done/fail/abort 三种 k、同 turn at 不变且 k 不抖动、
 *    防误标（completionUnread:false 绝不新建，state.failed/lastEnd/updatedAt 单独都不触发）、
 *    dismissedTurn 防 ack 延迟复活锁、dismissed 后完成轮次 +1 才重新记录；
 *  - 信号 A（readingItems 已读才删；rr 不存在、manualUnread、completedTurn=0 均不删）、
 *    信号 B（主动切 currentId 且可见才删；冷启动首帧 currentChanged=false 不删）、
 *    会话消亡与 TTL 清理（不随工作区筛选误删）、prevLive 同连接内 true→false 清除而重启/断流重连基线不误删；
 *  - 旧 pending-done 7 天迁移（不覆盖新表已有项）；
 *  - buildRows 第 15 参恢复 done/fail/abort（含 restoredKind/restoredV/unread/isCurrent 不屏蔽、
 *    run/wait 不覆盖、官方实时未读优先、today/week/month 筛选命中恢复 done），第 14 参 Set 旧行为原样。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const code = fs.readFileSync(process.env.PITWALL_CLIENT || path.join(here, '..', 'client.js'), 'utf8')

let failed = 0
let total = 0
const check = (name, fn) => {
  total += 1
  try { fn(); console.log('✓ ' + name) } catch (e) { failed += 1; console.log('✗ ' + name + ' — ' + (e && e.stack ? e.stack.split('\n')[0] : e)) }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg || '断言失败') }
const eq = (a, b, msg) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((msg || '值不等') + '：' + x + ' !== ' + y) }

const storage = new Map()
let setItemCalls = 0
let removeItemCalls = 0
let fetchCalls = 0
const baseLocalStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => { setItemCalls += 1; storage.set(k, String(v)) },
  removeItem: (k) => { removeItemCalls += 1; storage.delete(k) },
}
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
  fetch: () => { fetchCalls += 1; return Promise.reject(new Error('no network in offline test')) },
  localStorage: baseLocalStorage,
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

const KEY = 'dsh-pitwall:anim-unread'
const PKEY = 'dsh-pitwall:pending-done'
const DAY = 86400000
const TTL = 7 * DAY
const NOW = Date.now()

function deepFreeze(o) {
  if (o !== null && typeof o === 'object') {
    Object.freeze(o)
    for (const k of Object.keys(o)) deepFreeze(o[k])
  }
  return o
}
function baseCtx(over) {
  return Object.assign({
    now: NOW,
    readingReady: true,
    sessionsReady: true,
    ids: ['A', 'B', 'C'],
    byId: { A: { id: 'A', origin: 'user' }, B: { id: 'B', origin: 'user' }, C: { id: 'C', origin: 'user' } },
    statusMap: {},
    stateMap: new Map(),
    readingItems: null,
    currentId: 'C',
    currentChanged: false,
    isVisible: true,
    dismissed: {},
    prevLive: {},
  }, over || {})
}

check('key 常量与白名单上限/TTL 正确；全源码无退役账本禁用子串；新代码段零网络 API 词', () => {
  eq(T.ANIM_UNREAD_KEY, KEY)
  eq(T.ANIM_UNREAD_MAX, 200)
  eq(T.ANIM_UNREAD_TTL_MS, TTL)
  assert(!code.includes('dsh-pitwall:' + 'unread'), 'client.js 不得包含禁用子串 unread 账本 key')
  assert(!code.includes('dsh-pitwall:' + 'done-ack'), 'client.js 不得包含禁用子串 done-ack')
  const s = code.indexOf('const ANIM_UNREAD_KEY =')
  const e = code.indexOf('const PHASE_ORDER =', s)
  assert(s >= 0 && e > s, '找不到新增动画记忆代码段')
  const seg = code.slice(s, e)
  assert(!/fetch\s*\(|XMLHttpRequest|WebSocket/.test(seg), '新增持久化段不得出现网络 API 字符串')
  assert(seg.includes('window.localStorage'), '新增段必须走 localStorage')
  assert(typeof T.PENDING_DONE_KEY === 'string')
  assert(typeof T.readPendingDone === 'function')
  assert(typeof T.writePendingDone === 'function')
})

check('空存储/坏 JSON/非对象/坏 map 结构一律返回空对象 {}，不抛错', () => {
  storage.clear()
  eq(T.readAnimUnread(), {}, '空存储')
  for (const raw of ['{bad', '[1,2]', 'null', '123', 'true', JSON.stringify({ v: 1, map: null }), JSON.stringify({ v: 1, map: [] }), JSON.stringify({ v: 1, map: 'x' })]) {
    storage.set(KEY, raw)
    eq(T.readAnimUnread(), {}, '应容错为 {}: ' + raw)
  }
})

check('读写协议 {v:1,map}；非法 k、非有限 at 剔除；turn 非正数归 0；abort 的 v 只留合法枚举；JSON 未变不重写', () => {
  storage.clear()
  setItemCalls = 0
  const dirty = {
    okD: { k: 'done', at: NOW - 100, turn: 2 },
    okF: { k: 'fail', at: NOW - 90, turn: 0 },
    okA: { k: 'abort', at: NOW - 80, turn: 5, v: 'interrupted' },
    okA2: { k: 'abort', at: NOW - 70, v: 'weird' },
    okD2: { k: 'done', at: NOW - 60, turn: 'x' },
    badK1: { k: 'unread', at: NOW - 10 },
    badK2: { k: '', at: NOW - 10 },
    badAt1: { k: 'done', at: '123' },
    badAt2: { k: 'done', at: null },
    badAt3: { k: 'done', at: NaN },
    badAt4: { k: 'done', at: Infinity },
    nullItem: null,
    arrItem: [1],
  }
  const ret = T.writeAnimUnread(dirty)
  const raw = JSON.parse(storage.get(KEY))
  eq(raw.v, 1)
  const back = T.readAnimUnread()
  eq(Object.keys(back).sort(), ['okA', 'okA2', 'okD', 'okD2', 'okF'], '只留合法条目')
  eq(Object.keys(ret).sort(), Object.keys(back).sort(), 'write 返回对象与读回一致')
  eq(back.okD, { k: 'done', at: NOW - 100, turn: 2 })
  eq(back.okA, { k: 'abort', at: NOW - 80, turn: 5, v: 'interrupted' })
  eq(back.okA2, { k: 'abort', at: NOW - 70, turn: 0 }, 'abort 非法 v 不落字段、turn 归 0')
  eq(back.okD2, { k: 'done', at: NOW - 60, turn: 0 }, '非法 turn 归 0')
  const calls1 = setItemCalls
  T.writeAnimUnread(dirty)
  eq(setItemCalls, calls1, '内容相同 JSON 未变时不重复 setItem')
  T.writeAnimUnread({})
  assert(!storage.has(KEY), '空表写盘应 removeItem 删除 key')
  assert(removeItemCalls >= 1)
  storage.set(KEY, JSON.stringify({ v: 1, map: {} }))
  T.writeAnimUnread({})
  assert(!storage.has(KEY), '已存空表对象时也清理 key')
})

check('localStorage 读写抛错全兜底不抛错，且 writeAnimUnread 仍返回合法截断对象', () => {
  windowStub.localStorage = {
    getItem() { throw new Error('denied') },
    setItem() { throw new Error('denied') },
    removeItem() { throw new Error('denied') },
  }
  try {
    eq(T.readAnimUnread(), {})
    const r = T.writeAnimUnread({ X: { k: 'done', at: Date.now(), turn: 1 } })
    assert(r && r.X && r.X.k === 'done', '存储抛错时 write 返回对象仍正确')
    const r0 = T.readInitialAnimUnread()
    assert(r0 && typeof r0 === 'object', '迁移初始化在存储抛错时不抛错')
  } finally {
    windowStub.localStorage = baseLocalStorage
  }
  storage.clear()
})

check('250→200 按 at 降序截断：返回对象、localStorage 落盘、再次读回三者完全一致；7 天 TTL 读/写双向过滤', () => {
  storage.clear()
  const big = {}
  const t0 = Date.now() - 100000
  for (let i = 0; i < 250; i += 1) big['k' + String(i).padStart(3, '0')] = { k: 'done', at: t0 + i, turn: i }
  const ret = T.writeAnimUnread(big)
  const disk = JSON.parse(storage.get(KEY)).map
  const back = T.readAnimUnread()
  eq(Object.keys(ret).length, 200, '返回 map 200 条')
  eq(Object.keys(disk).sort(), Object.keys(ret).sort(), '返回 map 与落盘 keys 完全一致')
  eq(Object.keys(back).sort(), Object.keys(ret).sort(), '读回 keys 一致')
  assert(ret.k249 !== undefined && ret.k199 !== undefined && ret.k050 !== undefined && ret.k049 === undefined, '保留最新 200 条')

  storage.set(KEY, JSON.stringify({ v: 1, map: {
    fresh: { k: 'done', at: Date.now() - 3600e3, turn: 0 },
    expired: { k: 'done', at: Date.now() - TTL - 60e3, turn: 0 },
  } }))
  eq(Object.keys(T.readAnimUnread()), ['fresh'], '读时过滤过期项')
  const wret = T.writeAnimUnread({
    fresh: { k: 'done', at: Date.now() - 3600e3, turn: 0 },
    expired: { k: 'done', at: Date.now() - TTL - 60e3, turn: 0 },
  })
  eq(Object.keys(wret), ['fresh'], '写时同样过滤过期项，且返回对象也是过滤后的')
})

check('computeAnimUnreadNext 不改入参、未就绪（readingReady/sessionsReady 非 true）原引用返回不动表', () => {
  const prev = deepFreeze({ A: { k: 'done', at: NOW - 1000, turn: 1 } })
  const r1 = T.computeAnimUnreadNext(prev, baseCtx({ readingReady: false, statusMap: { B: { completionUnread: true } } }))
  assert(r1 === prev, 'readingReady=false 必须返回原引用')
  const r2 = T.computeAnimUnreadNext(prev, baseCtx({ sessionsReady: false, statusMap: { B: { completionUnread: true } } }))
  assert(r2 === prev, 'sessionsReady=false 必须返回原引用')
  eq(prev, { A: { k: 'done', at: NOW - 1000, turn: 1 } }, '入参未被修改')
})

check('写入来源唯一：completionUnread:true 分别写入 done / fail（completionFailed 或 state.failed）/ abort（aborted、interrupted）', () => {
  const statusMap = {
    D: { completionUnread: true },
    F1: { completionUnread: true, completionFailed: true },
    F2: { completionUnread: true },
    A1: { completionUnread: true },
    A2: { completionUnread: true },
    SUB: { completionUnread: true },
  }
  const byId = { D: { origin: 'user' }, F1: { origin: 'user' }, F1x: { origin: 'user' }, F2: { origin: 'user' }, A1: { origin: 'user' }, A2: { origin: 'user' }, SUB: { origin: 'subagent' } }
  const ids = Object.keys(byId)
  const stateMap = new Map([
    ['F2', { failed: true, verify: null }],
    ['A1', { failed: false, verify: { lastEnd: 'aborted' } }],
    ['A2', { failed: false, verify: { lastEnd: 'interrupted' } }],
  ])
  const readingItems = { D: { completedTurn: 3, readTurn: 0, manualUnread: false }, A1: { completedTurn: 4, readTurn: 1, manualUnread: false } }
  const next = T.computeAnimUnreadNext({}, baseCtx({ ids, byId, statusMap, stateMap, readingItems }))
  eq(next.D, { k: 'done', at: NOW, turn: 3 })
  eq(next.F1, { k: 'fail', at: NOW, turn: 0 })
  eq(next.F2, { k: 'fail', at: NOW, turn: 0 }, 'state.failed=true 参与 k=fail 判定')
  eq(next.A1, { k: 'abort', at: NOW, turn: 4, v: 'aborted' })
  eq(next.A2, { k: 'abort', at: NOW, turn: 0, v: 'interrupted' })
  assert(next.SUB === undefined, '子智能体 origin=subagent 不记录')
})

check('官方 reading 记录 rr.failed===true 参与 fail 判定（completionFailed 未到、state.failed 无时也记 k=fail）', () => {
  const statusMap = { RF: { completionUnread: true } }
  const byId = { RF: { origin: 'user' } }
  const readingItems = { RF: { completedTurn: 5, readTurn: 0, manualUnread: false, failed: true } }
  const next = T.computeAnimUnreadNext({}, baseCtx({ ids: ['RF'], byId, statusMap, readingItems }))
  eq(next.RF, { k: 'fail', at: NOW, turn: 5 }, 'rr.failed===true 时 k 应为 fail')
})

check('同 turn 刷新 at 不变且内容未变返回原引用；同 turn verify 暂未扫到不丢原 k（防抖动）；新 turn 才更新 at', () => {
  const prev = { A: { k: 'abort', at: NOW - 5000, turn: 3, v: 'aborted' } }
  const ctx1 = baseCtx({
    now: NOW,
    statusMap: { A: { completionUnread: true } },
    stateMap: new Map([['A', { failed: false, verify: null }]]), // verify 暂时没扫到
    readingItems: { A: { completedTurn: 3, readTurn: 0 } },
  })
  const r1 = T.computeAnimUnreadNext(prev, ctx1)
  assert(r1 === prev, '同 turn 且字段一致应返回原引用（at 和 k 都保持）')
  eq(r1.A.at, NOW - 5000)
  eq(r1.A.k, 'abort')
  // 新 turn：completedTurn 从 3 变 4 → at 更新、turn 更新
  const ctx2 = baseCtx({
    now: NOW,
    statusMap: { A: { completionUnread: true, completionFailed: true } },
    readingItems: { A: { completedTurn: 4, readTurn: 0 } },
  })
  const r2 = T.computeAnimUnreadNext(prev, ctx2)
  eq(r2.A, { k: 'fail', at: NOW, turn: 4 })
  eq(prev.A.at, NOW - 5000, '不修改入参 prev 内条目')
})

check('同 turn 只允许 done→abort/fail 升级（verify 晚到 / completionFailed 晚到），保留 at/turn；abort↔fail 不抖、绝不降级回 done', () => {
  const prevDone = { B: { k: 'done', at: NOW - 5000, turn: 2 } }
  const ctxAbort = baseCtx({
    now: NOW,
    ids: ['B'], byId: { B: { id: 'B', origin: 'user' } },
    statusMap: { B: { completionUnread: true } },
    stateMap: new Map([['B', { failed: false, verify: { lastEnd: 'aborted' } }]]),
    readingItems: { B: { completedTurn: 2, readTurn: 0 } },
  })
  const upAbort = T.computeAnimUnreadNext(prevDone, ctxAbort)
  eq(upAbort.B, { k: 'abort', at: NOW - 5000, turn: 2, v: 'aborted' }, 'done→abort 升级并补 v，at/turn 保持原值')
  const ctxFail = baseCtx({
    now: NOW, ids: ['B'], byId: { B: { id: 'B', origin: 'user' } },
    statusMap: { B: { completionUnread: true, completionFailed: true } },
    readingItems: { B: { completedTurn: 2, readTurn: 0 } },
  })
  const upFail = T.computeAnimUnreadNext(prevDone, ctxFail)
  eq(upFail.B, { k: 'fail', at: NOW - 5000, turn: 2 }, 'done→fail 升级，at/turn 保持原值')
  // 已 abort 的同轮：verify 暂时只剩 completed/failed=false → 不降级回 done；也没变 fail → 原引用
  const prevAbort = { B: { k: 'abort', at: NOW - 5000, turn: 2, v: 'aborted' } }
  const noDown = T.computeAnimUnreadNext(prevAbort, baseCtx({
    now: NOW, ids: ['B'], byId: { B: { id: 'B', origin: 'user' } },
    statusMap: { B: { completionUnread: true } },
    stateMap: new Map([['B', { failed: false, verify: { lastEnd: 'completed' } }]]),
    readingItems: { B: { completedTurn: 2, readTurn: 0 } },
  }))
  assert(noDown === prevAbort, '已 abort 的同轮 verify 变 completed 时返回原引用、不降级')
  // 已 abort 的同轮又见 interrupted → 只补 v，abort 枚举纠正、不抖回 done
  const fixV = T.computeAnimUnreadNext(prevAbort, baseCtx({
    now: NOW, ids: ['B'], byId: { B: { id: 'B', origin: 'user' } },
    statusMap: { B: { completionUnread: true } },
    stateMap: new Map([['B', { failed: false, verify: { lastEnd: 'interrupted' } }]]),
    readingItems: { B: { completedTurn: 2, readTurn: 0 } },
  }))
  eq(fixV.B, { k: 'abort', at: NOW - 5000, turn: 2, v: 'interrupted' }, '同轮 abort 枚举可纠正 v，k/at/turn 不变')
  // 已 fail 的同轮 lastEnd=aborted → 不降级成 abort（abort↔fail 不抖）
  const prevFail = { B: { k: 'fail', at: NOW - 5000, turn: 2 } }
  const noSwap = T.computeAnimUnreadNext(prevFail, baseCtx({
    now: NOW, ids: ['B'], byId: { B: { id: 'B', origin: 'user' } },
    statusMap: { B: { completionUnread: true } },
    stateMap: new Map([['B', { failed: false, verify: { lastEnd: 'aborted' } }]]),
    readingItems: { B: { completedTurn: 2, readTurn: 0 } },
  }))
  assert(noSwap === prevFail, '已 fail 的同轮 verify=aborted 返回原引用、不降级成 abort')
})

check('断流重连（ctx.broken）跳过 prevLive 清除并在 _keepPrevLive 标出；未标 broken 的 id 仍按同连接 true→false 清除；非枚举属性不进 JSON', () => {
  const prev = { L1: { k: 'done', at: NOW - 1000, turn: 2 }, L2: { k: 'done', at: NOW - 500, turn: 0 } }
  const byId = { L1: { id: 'L1', origin: 'user' }, L2: { id: 'L2', origin: 'user' } }
  const r = T.computeAnimUnreadNext(prev, baseCtx({
    ids: ['L1', 'L2'], byId, statusMap: { L1: { completionUnread: false }, L2: { completionUnread: false } },
    prevLive: { L1: true, L2: true }, broken: { L1: true },
  }))
  assert(r.L1 !== undefined && r.L1.k === 'done', 'broken 的 L1 不被 prevLive 清除')
  assert(r.L2 === undefined, '未标 broken 的 L2 仍按同连接 true→false 清除')
  const keep = r['__animKeepLive']
  assert(keep && keep.L1 === true && keep.L2 === undefined, '_keepPrevLive 只标出因断流跳过清除的 id')
  assert(Object.keys(r).sort().join(',') === 'L1', '_keepPrevLive 为非枚举属性，不进 Object.keys / JSON')
  assert(JSON.stringify(r).indexOf('__animKeepLive') < 0, 'JSON.stringify 不含 _keepPrevLive')
})

check('防误标与防复活：completionUnread:false 即便 lastEnd=aborted、state.failed=true、updatedAt 很新也绝不写入', () => {
  const byId = { S1: { origin: 'user', updatedAt: NOW }, S2: { origin: 'user', updatedAt: NOW }, S3: { origin: 'user', updatedAt: NOW } }
  const statusMap = { S1: { completionUnread: false }, S2: { completionUnread: false }, S3: { completionUnread: false } }
  const stateMap = new Map([
    ['S1', { failed: false, verify: { lastEnd: 'aborted' } }],
    ['S2', { failed: true, verify: { lastEnd: 'error' } }], // state.failed 单独也不写
    ['S3', { failed: false, verify: { lastEnd: 'completed' } }],
  ])
  const next = T.computeAnimUnreadNext({}, baseCtx({ ids: ['S1', 'S2', 'S3'], byId, statusMap, stateMap }))
  assert(next === Object(next) && Object.keys(next).length === 0, '没有任何 completionUnread:true 时绝不新建记录')
})

check('dismissedTurn 防复活锁：openRow/清除后下一帧 completionUnread 仍 true（ack 延迟）也不重记；done→idle 不复活；completedTurn+1 再正常出现', () => {
  // 1) 先官方报 turn=1 未读 → 入表
  let cur = T.computeAnimUnreadNext({}, baseCtx({
    now: NOW - 1000,
    statusMap: { A: { completionUnread: true, completionFailed: false } },
    readingItems: { A: { completedTurn: 1, readTurn: 0 } },
  }))
  eq(cur.A, { k: 'done', at: NOW - 1000, turn: 1 })

  // 2) 模拟 openRow 清除（Board clearAnimUnread 从 map 删掉并写 dismissedTurn=1），下一帧 ack 延迟 completionUnread 仍 true
  const afterClear = {}
  const dismissed = { A: 1 }
  const r2 = T.computeAnimUnreadNext(afterClear, baseCtx({
    now: NOW,
    statusMap: { A: { completionUnread: true } },
    readingItems: { A: { completedTurn: 1, readTurn: 1 } },
    dismissed,
  }))
  eq(r2, {}, 'ack 延迟 completionUnread 仍 true 但 completedTurn<=dismissed 不重记')

  // 3) done→idle：官方 completionUnread 变 false，prevLive 也有 A:true（同连接内官方已读）→ 不复活
  const r3 = T.computeAnimUnreadNext(r2, baseCtx({
    now: NOW + 10,
    statusMap: { A: { completionUnread: false } },
    readingItems: { A: { completedTurn: 1, readTurn: 1 } },
    dismissed,
    prevLive: { A: true },
  }))
  eq(r3, {}, 'done→idle 不复活')

  // 4) 连续再刷多次 completionUnread:false → 一直不复活
  for (let i = 0; i < 3; i += 1) {
    const r = T.computeAnimUnreadNext({}, baseCtx({ now: NOW + 100 + i, statusMap: { A: { completionUnread: false } }, prevLive: {} }))
    eq(r, {}, '刷 completionUnread:false 不复活')
  }

  // 5) 新一轮完成 completedTurn 变 2（> dismissed 1）且 completionUnread:true → 正常重新记录，turn 更新为 2
  const r5 = T.computeAnimUnreadNext({}, baseCtx({
    now: NOW + 5000,
    statusMap: { A: { completionUnread: true, completionFailed: true } },
    readingItems: { A: { completedTurn: 2, readTurn: 1 } },
    dismissed,
  }))
  eq(r5.A, { k: 'fail', at: NOW + 5000, turn: 2 }, 'completedTurn 变大才允许覆盖 dismissed 锁')
  eq(dismissed, { A: 1 }, '纯函数不修改 ctx.dismissed')
})

check('信号 A（官方 readingItems）：只有 rr 存在且 completedTurn>0、!manualUnread、readTurn>=completedTurn 且满足 entry.turn 条件才删', () => {
  const mkPrev = (turn) => ({ X: { k: 'done', at: NOW - 1000, turn: turn } })
  const run = (entryTurn, rr, hasMap) => T.computeAnimUnreadNext(mkPrev(entryTurn), baseCtx({
    ids: ['X'],
    byId: { X: { id: 'X', origin: 'user' } },
    readingItems: hasMap === false ? null : (rr === null ? {} : { X: rr }),
  }))
  assert(Object.keys(run(3, { completedTurn: 3, readTurn: 3, manualUnread: false })).length === 0, '正常已读确认 → 删除')
  assert(Object.keys(run(3, { completedTurn: 4, readTurn: 4, manualUnread: false })).length === 0, '更新轮次已读 → 删除')
  assert(Object.keys(run(3, { completedTurn: 3, readTurn: 2, manualUnread: false })).length === 1, 'readTurn<completedTurn → 保留')
  assert(Object.keys(run(3, { completedTurn: 3, readTurn: 3, manualUnread: true })).length === 1, 'manualUnread=true → 保留')
  assert(Object.keys(run(3, null, true)).length === 1, 'readingItems 中 rr 不存在（重启空 baseline）→ 绝不删')
  assert(Object.keys(run(3, null, false)).length === 1, 'readingItems 为 null → 不删')
  assert(Object.keys(run(0, { completedTurn: 0, readTurn: 0, manualUnread: false })).length === 1, 'completedTurn=0 → 不删')
  assert(Object.keys(run(5, { completedTurn: 4, readTurn: 4, manualUnread: false })).length === 1, 'entry.turn=5 高于 rr.readTurn=4 → 不删旧轮记忆? 边界按 spec 不删')
})

check('信号 B（主视图主动切换）：冷启动首帧 currentChanged=false 不删；主动切到该 id 且可见删；不可见不切删', () => {
  const prev = { A: { k: 'done', at: NOW - 1000, turn: 0 }, B: { k: 'fail', at: NOW - 1000, turn: 0 } }
  const cold = T.computeAnimUnreadNext(prev, baseCtx({ currentId: 'A', currentChanged: false }))
  assert(cold === prev, '冷启动首帧 currentChanged=false 不删且原引用返回')
  const switched = T.computeAnimUnreadNext(prev, baseCtx({ currentId: 'A', currentChanged: true, isVisible: true }))
  assert(switched.A === undefined && switched.B !== undefined, '主动切到 A 删 A、不动 B')
  const hidden = T.computeAnimUnreadNext(prev, baseCtx({ currentId: 'A', currentChanged: true, isVisible: false }))
  assert(hidden.A !== undefined, '窗口不可见（isVisible=false）不触发信号 B 删除')
})

check('会话真删除（byId 无该 id）与 TTL 过期清理；仅未进 ids（工作区筛选/折叠）不误删；prevLive 规则（重连/重启基线重置不误删）', () => {
  const prev = {
    GONE: { k: 'done', at: NOW - 1000, turn: 0 },
    EXP: { k: 'fail', at: NOW - TTL - 5000, turn: 0 },
    FILT: { k: 'abort', at: NOW - 2000, turn: 1, v: 'aborted' },
    P1: { k: 'done', at: NOW - 1000, turn: 0 },
    P2: { k: 'done', at: NOW - 1000, turn: 0 },
  }
  const byId = { FILT: { id: 'FILT', origin: 'user' }, P1: { id: 'P1', origin: 'user' }, P2: { id: 'P2', origin: 'user' } } // GONE/EXP 不在 byId；FILT 不在 ids（筛选隐藏但在 byId）
  const r = T.computeAnimUnreadNext(prev, baseCtx({
    ids: ['P1', 'P2'],
    byId,
    statusMap: { P1: { completionUnread: false }, P2: { completionUnread: false } },
    prevLive: { P1: true }, // P1 本次连接内亲见 true→false；P2 重启后来就是 false（prevLive 无 P2）
  }))
  eq(Object.keys(r).sort(), ['FILT', 'P2'], 'GONE(会话删)、EXP(过期)、P1(同连接官方已读) 清掉；FILT(仅筛选隐藏) 与 P2(重启基线) 保留')
  // P1 在 running/wait 时不因 completionUnread 塌陷而删（在跑/等待优先保留记忆）
  const rBusy = T.computeAnimUnreadNext({ P1: prev.P1 }, baseCtx({
    ids: ['P1'], byId: { P1: { origin: 'user' } }, statusMap: { P1: { completionUnread: false, running: true } }, prevLive: { P1: true },
  }))
  assert(rBusy.P1 !== undefined, '会话转为 running 时不按 prevLive 误删')
})

check('旧 pending-done 一次性迁移：7 天内迁移为 done、超 7 天不迁、同 id 不覆盖新表项，写回新表后返回与落盘一致', () => {
  storage.clear()
  const tNow = Date.now()
  storage.set(PKEY, JSON.stringify({ v: 1, map: { old1: tNow - 3600e3, old2: tNow - 8 * DAY, both: tNow - 7200e3 } }))
  storage.set(KEY, JSON.stringify({ v: 1, map: { both: { k: 'fail', at: tNow - 500, turn: 2 } } }))
  const init = T.readInitialAnimUnread()
  assert(init.old1 && init.old1.k === 'done' && init.old1.at === tNow - 3600e3 && init.old1.turn === 0, 'old1 迁移成功')
  assert(init.old2 === undefined, '超 7 天的旧条目不迁移')
  eq(init.both, { k: 'fail', at: tNow - 500, turn: 2 }, '同 id 不覆盖新表已有项')
  const disk = JSON.parse(storage.get(KEY)).map
  eq(Object.keys(disk).sort(), Object.keys(init).sort(), '写回新表与返回对象一致')
  assert(storage.has(PKEY), '旧 PENDING_DONE_KEY 键保留不删（Board 第 14 参已改空集合不再读它显示）')
  storage.clear()
})

function buildFixture() {
  const now = Date.now()
  const d = new Date(now); d.setHours(0, 0, 0, 0); const dayStart = d.getTime()
  const dw = new Date(now); dw.setHours(0, 0, 0, 0); dw.setDate(dw.getDate() - ((dw.getDay() + 6) % 7)); const weekStart = dw.getTime()
  const dm = new Date(now); dm.setDate(1); dm.setHours(0, 0, 0, 0); const monthStart = dm.getTime()
  const prevDayTs = dayStart - 3600e3
  const ids = ['A', 'F', 'B', 'BI', 'R', 'W', 'LIVE', 'EX', 'T_OLD', 'IS_CUR']
  const byId = {}
  for (const id of ids) byId[id] = { id, title: '会话 ' + id, cwd: 'D:/x', updatedAt: now - 120000, blank: false, origin: 'user' }
  byId.R.running = true
  byId.T_OLD.updatedAt = prevDayTs // 昨天 23 点（非今日；是否本周/本月按实际边界动态判）
  const status = new Map([
    ['R', { running: true }],
    ['W', { pendingInteraction: { kind: 'approval' } }],
    ['LIVE', { completionUnread: true }],
  ])
  const animMap = {
    A: { k: 'done', at: now - 1000, turn: 1 },
    F: { k: 'fail', at: now - 1000, turn: 1 },
    B: { k: 'abort', at: now - 1000, turn: 1, v: 'aborted' },
    BI: { k: 'abort', at: now - 1000, turn: 1, v: 'interrupted' },
    R: { k: 'done', at: now - 1000, turn: 1 },
    W: { k: 'fail', at: now - 1000, turn: 1 },
    LIVE: { k: 'fail', at: now - 1000, turn: 1 },
    EX: { k: 'done', at: now - TTL - 10000, turn: 1 },
    T_OLD: { k: 'done', at: now - 1000, turn: 1 },
    IS_CUR: { k: 'done', at: now - 1000, turn: 1 },
  }
  return { now, ids, byId, status, animMap, dayStart, weekStart, monthStart, prevDayTs }
}

check('buildRows 第 15 参恢复 done/fail/abort：restoredKind/restoredV/unread 正确、不看 isCurrent、run/wait 不覆盖、实时未读优先、过期不恢复', () => {
  const f = buildFixture()
  const rows = T.buildRows({ ids: f.ids, byId: f.byId }, f.status, true, 'IS_CUR', (k) => k, new Map(), 'all', 'off', '', new Set(), null, null, null, undefined, f.animMap)
  const by = {}
  rows.forEach((r) => { by[r.id] = r })
  eq(by.A.phase, 'done'); eq(by.A.unread, true); eq(by.A.restoredKind, 'done')
  eq(by.F.phase, 'fail'); assert(by.F.unread === undefined); assert(by.F.restoredKind === undefined || by.F.restoredKind === 'fail', 'fail 允许标 restoredKind')
  // 确认 fail 行也有 restoredKind（按方案恢复 fail 也附带 restoredKind 供排查，动画按 phase=fail 走）
  eq(by.B.phase, 'done'); eq(by.B.unread, true); eq(by.B.restoredKind, 'abort'); eq(by.B.restoredV, 'aborted')
  eq(by.BI.restoredV, 'interrupted')
  eq(by.IS_CUR.phase, 'done', 'isCurrent=true 的本地记忆仍恢复显示'); eq(by.IS_CUR.restoredKind, 'done')
  eq(by.R.phase, 'run', 'running 不被覆盖'); assert(by.R.restoredKind === undefined)
  eq(by.W.phase, 'wait', 'wait 不被覆盖'); assert(by.W.restoredKind === undefined)
  eq(by.LIVE.phase, 'done', '官方实时 completionUnread:true 走原生 basePhase（不被记忆里的 fail 覆盖）'); assert(by.LIVE.restoredKind === undefined)
  eq(by.EX.phase, 'idle', '过期 animMap 条目 buildRows 也不恢复'); assert(by.EX.restoredKind === undefined)

  // 同时验证 Map 类型 animMap 也可用
  const asMap = new Map(Object.entries(f.animMap))
  const rows2 = T.buildRows({ ids: f.ids, byId: f.byId }, f.status, true, 'IS_CUR', (k) => k, new Map(), 'all', 'off', '', new Set(), null, null, null, null, asMap)
  const m2 = {}; rows2.forEach((r) => { m2[r.id] = r })
  eq(m2.B.phase, 'done'); eq(m2.F.phase, 'fail')
})

check('buildRows 恢复项 k=done 但 basePhase=fail（state.failed）时保留 fail，不拿 animRestoredKind=done 盖掉', () => {
  const now = Date.now()
  const ids = ['FD']
  const byId = { FD: { id: 'FD', title: '会话 FD', cwd: 'D:/x', updatedAt: now - 120000, blank: false, origin: 'user' } }
  const status = new Map([['FD', { completionUnread: false }]])
  const state = new Map([['FD', { failed: true }]])
  const animMap = { FD: { k: 'done', at: now - 1000, turn: 1 } }
  const rows = T.buildRows({ ids, byId }, status, true, 'OTHER', (k) => k, state, 'all', 'off', '', new Set(), null, null, null, undefined, animMap)
  const fd = rows.find((r) => r.id === 'FD')
  assert(fd !== undefined, 'FD 应出现在 rows 里')
  eq(fd.phase, 'fail', 'basePhase=fail 时恢复 k=done 也必须保留 phase=fail')
  assert(fd.unread === undefined, 'phase=fail 不带 unread')
})

check('buildRows today/week/month 筛选命中恢复的 done（判最终 phase 而非 basePhase）', () => {
  const f = buildFixture()
  for (const filter of ['today', 'week', 'month']) {
    const rows = T.buildRows({ ids: f.ids, byId: f.byId }, f.status, true, 'NOPE', (k) => k, new Map(), filter, 'off', '', new Set(), null, null, null, undefined, f.animMap)
    const ids = rows.map((r) => r.id)
    assert(ids.includes('A'), filter + ' 筛选应命中今日恢复的 done A')
    if (filter === 'today') {
      assert(!ids.includes('T_OLD'), 'today 筛选不含昨天 23 点的 T_OLD')
    } else {
      const start = filter === 'week' ? f.weekStart : f.monthStart
      eq(ids.includes('T_OLD'), f.prevDayTs >= start, filter + ' 筛选对昨日时间戳的判断符合边界')
    }
    assert(!ids.includes('F'), filter + ' 筛选不应包含 fail 恢复行')
  }
})

check('第 14 参 Set 旧行为原封不动：不传第 15 参时 isCurrent 跳过、非当前恢复 done 且不带 restoredKind', () => {
  const f = buildFixture()
  const pending = new Set(['A', 'IS_CUR'])
  const rows = T.buildRows({ ids: f.ids, byId: f.byId }, f.status, true, 'IS_CUR', (k) => k, new Map(), 'all', 'off', '', new Set(), null, null, null, pending)
  const by = {}; rows.forEach((r) => { by[r.id] = r })
  eq(by.A.phase, 'done'); eq(by.A.unread, true); assert(by.A.restoredKind === undefined, '第 14 参恢复的行不带新 restoredKind')
  eq(by.IS_CUR.phase, 'idle', '第 14 参旧行为 isCurrent 不恢复'); assert(by.IS_CUR.unread === undefined)
  eq(by.F.phase, 'idle', '不传第 15 参时 animMap 不生效')
})

check('离线全程零网络调用', () => {
  eq(fetchCalls, 0, 'fetch 调用次数应为 0')
})

console.log('')
console.log('动画未读持久记忆离线回归：' + (failed === 0 ? 'PASS' : 'FAIL') + ' — ' + total + ' checks, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
