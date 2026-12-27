/**
 * R269 持久「待读达成 / 已确认」纯离线回归（不开浏览器、不连网）：
 *  - localStorage 协议：key 名、{v:1} 结构、坏数据/权限异常（getItem/setItem 抛错）一律当空表不抛错；
 *  - 上限：待读表最多 200 条（留最新）、已确认表最多 400 条；
 *  - buildRows：持久待读表里的 idle 会话恢复成 done+unread（进已达成组/提醒层），
 *    但主视图当前会话（isCurrent）不恢复；DSH 自己报 unread=true 的会话照旧；旧 13 参调用不受影响；
 *  - 静态：key 不叫 R227 退役的本地账本名（dsh-pitwall:unread*），不新增网络请求。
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
  try { fn(); console.log('✓ ' + name) } catch (e) { failed += 1; console.log('✗ ' + name + ' — ' + e.message) }
}
const eq = (a, b, msg) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((msg || '值不等') + '：' + x + ' !== ' + y) }
const eqMap = (a, b, msg) => {
  const ka = Object.keys(a || {}).sort(), kb = Object.keys(b || {}).sort()
  eq(ka, kb, (msg || '键集不等'))
  for (const k of ka) eq(a[k], b[k], (msg || '值不等') + ' @' + k)
}

const storage = new Map()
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
  fetch: () => Promise.reject(new Error('no network in pure-node test')),
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)) },
    removeItem: (k) => { storage.delete(k) },
  },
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
}
let captured = null
new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const plugin = captured.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require: ' + name) })
const T = plugin.__test

check('R269 key 名与 R227 退役的本地账本区分开（不叫 dsh-pitwall:unread* / done-ack）', () => {
  eq(T.PENDING_DONE_KEY, 'dsh-pitwall:pending-done', '待读表 key')
  eq(T.ALERT_ACK_KEY, 'dsh-pitwall:alert-ack', '已确认表 key')
  eq([T.PENDING_DONE_MAX, T.ALERT_ACK_MAX], [200, 400], '上限')
  if (T.PENDING_DONE_KEY.indexOf('dsh-pitwall:unread') === 0) throw new Error('撞上 R227 禁用的本地未读账本名')
})

check('空存储：两张表读出来都是空（{} / []）', () => {
  storage.clear()
  eq(T.readPendingDone(), {}, '空待读表')
  eq(T.readAlertAcks(), [], '空确认表')
})

check('写读往返：待读表 {v:1,map:{id:时间戳}}；确认表 {v:1,list:[kind|id]} 且只收 done/wait/fail', () => {
  storage.clear()
  T.writePendingDone({ A: 100, B: 200 })
  const rawPending = JSON.parse(storage.get(T.PENDING_DONE_KEY))
  eq(rawPending.v, 1, '待读表版本')
  eq(Object.keys(rawPending.map).sort(), ['A', 'B'], '待读表条目')
  eq([rawPending.map.A, rawPending.map.B], [100, 200], '待读表时间戳')
  eqMap(T.readPendingDone(), { A: 100, B: 200 }, '待读表读回')
  T.writeAlertAcks(['done|A', 'wait|B', 'fail|C', 'bogus|D', 'done|', 'wait|B'])
  const rawAck = JSON.parse(storage.get(T.ALERT_ACK_KEY))
  eq(rawAck.v, 1, '确认表版本')
  eq(typeof rawAck.list, 'object', '确认表 list')
  eq(T.readAlertAcks(), ['done|A', 'wait|B', 'fail|C'], '确认表读回（读时校验：只留合法 kind|id 且去重）')
  T.writeAlertAcks([])
  if (storage.has(T.ALERT_ACK_KEY)) throw new Error('空确认表应删 key')
  T.writePendingDone({})
  if (storage.has(T.PENDING_DONE_KEY)) throw new Error('空待读表应删 key')
})

check('坏数据/坏结构容错：坏 JSON、数组、字段类型不对一律当空表', () => {
  storage.clear()
  storage.set(T.PENDING_DONE_KEY, '{bad json')
  eq(T.readPendingDone(), {}, '坏 JSON')
  storage.set(T.PENDING_DONE_KEY, JSON.stringify([1, 2, 3]))
  eq(T.readPendingDone(), {}, '数组')
  storage.set(T.PENDING_DONE_KEY, JSON.stringify({ v: 1, map: { ok: 5, bad: 'x', nan: null } }))
  eq(T.readPendingDone(), { ok: 5 }, '只留合法条目')
  storage.set(T.ALERT_ACK_KEY, 'not-json')
  eq(T.readAlertAcks(), [], '确认表坏 JSON')
  storage.set(T.ALERT_ACK_KEY, JSON.stringify({ v: 1, list: [1, 'done|A', 'bad'] }))
  eq(T.readAlertAcks(), ['done|A'], '确认表只留合法 kind|id')
})

check('localStorage 抛错（不可用/被禁）：读写全部兜底不抛错', () => {
  const real = windowStub.localStorage
  windowStub.localStorage = {
    getItem() { throw new Error('denied') },
    setItem() { throw new Error('denied') },
    removeItem() { throw new Error('denied') },
  }
  try {
    eq(T.readPendingDone(), {}, '读待读表兜底')
    eq(T.readAlertAcks(), [], '读确认表兜底')
    T.writePendingDone({ X: 1 })
    T.writeAlertAcks(['done|X'])
    T.writePendingDone({})
    T.writeAlertAcks([])
  } finally { windowStub.localStorage = real }
})

check('上限：待读表 250 条只留最新 200 条；确认表 450 条只留 400 条', () => {
  storage.clear()
  const big = {}
  for (let i = 0; i < 250; i += 1) big['k' + i] = i
  T.writePendingDone(big)
  const back = T.readPendingDone()
  const ids = Object.keys(back)
  eq(ids.length, 200, '待读条数上限')
  if (back.k249 !== 249 || back.k50 !== 50) throw new Error('该留最新的（k50..k249）')
  if (back.k49 !== undefined || back.k0 !== undefined) throw new Error('最旧的应被丢掉')
  const acks = []
  for (let i = 0; i < 450; i += 1) acks.push('done|a' + i)
  T.writeAlertAcks(acks)
  const ackBack = T.readAlertAcks()
  eq(ackBack.length, 400, '确认条数上限')
})

check('buildRows：持久待读表里的 idle 会话恢复成 done+unread；不传表时行为不变（旧 13 参调用）', () => {
  const NOW = Date.now()
  const list = {
    ids: ['A', 'B', 'R'],
    byId: {
      A: { id: 'A', title: '旧达成 A', cwd: 'D:/x', updatedAt: NOW - 3000, blank: false, origin: 'user' },
      B: { id: 'B', title: 'DSH 未读 B', cwd: 'D:/x', updatedAt: NOW - 2000, blank: false, origin: 'user' },
      R: { id: 'R', title: '在跑 R', cwd: 'D:/x', updatedAt: NOW - 1000, blank: false, origin: 'user' },
    },
  }
  const status = new Map([['B', { completionUnread: true }], ['R', { running: true }]])
  const t = (k) => k
  const rows = T.buildRows(list, status, true, 'NONE', t, new Map(), 'all', 'off', '', new Set(), null, null, null, new Set(['A']))
  const by = {}
  rows.forEach((r) => { by[r.id] = r })
  if (!by.A || by.A.phase !== 'done' || by.A.unread !== true) throw new Error('A 应从持久表恢复成 done+unread：' + JSON.stringify(by.A))
  if (!by.B || by.B.phase !== 'done' || by.B.unread !== true) throw new Error('B 仍应由 DSH unread 驱动')
  if (!by.R || by.R.phase !== 'run') throw new Error('R 不应被恢复成 done')
  const old = T.buildRows(list, status, true, 'NONE', t, new Map(), 'all', 'off', '')
  const oldBy = {}
  old.forEach((r) => { oldBy[r.id] = r })
  if (!oldBy.A || oldBy.A.phase !== 'idle' || oldBy.A.unread !== undefined) throw new Error('不传表时 A 应保持 idle（旧调用不变）')
})

check('buildRows：待读表里的会话若是主视图当前会话（isCurrent），不恢复成待读', () => {
  const NOW = Date.now()
  const list = {
    ids: ['A', 'R'],
    byId: {
      A: { id: 'A', title: '当前会话 A', cwd: 'D:/x', updatedAt: NOW - 2000, blank: false, origin: 'user' },
      R: { id: 'R', title: '在跑 R', cwd: 'D:/x', updatedAt: NOW - 1000, blank: false, origin: 'user' },
    },
  }
  const status = new Map([['R', { running: true }]])
  const rows = T.buildRows(list, status, true, 'A', (k) => k, new Map(), 'all', 'off', '', new Set(), null, null, null, new Set(['A']))
  const a = rows.find((r) => r.id === 'A')
  if (!a || a.phase !== 'idle') throw new Error('当前会话不应被恢复成 done：' + JSON.stringify(a))
  if (a.unread !== undefined) throw new Error('当前会话不应带 unread')
})

check('静态：不新增网络请求 / host 字段（只读写既有 localStorage，无 fetch/XMLHttpRequest 新增）', () => {
  // 持久化实现只用 localStorage；新增代码段里不许出现 fetch / XMLHttpRequest / WebSocket
  const start = code.indexOf('R269：跨 DSH 重启')
  const end = code.indexOf('// R213：Board 只关心会话的这些字段')
  if (start < 0 || end < 0 || end <= start) throw new Error('找不到 R269 持久化代码段')
  const seg = code.slice(start, end)
  if (/fetch\s*\(|XMLHttpRequest|WebSocket/.test(seg)) throw new Error('持久化代码段里出现了网络请求')
  if (/window\.localStorage\.(setItem|getItem|removeItem)/.test(seg) === false) throw new Error('持久化代码段没走 localStorage')
})

console.log('')
console.log('R269 持久化离线回归：' + (failed === 0 ? 'PASS' : 'FAIL') + ' — ' + total + ' checks, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
