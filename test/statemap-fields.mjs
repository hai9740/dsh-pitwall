/**
 * stateMap 的每个字段，要么进指纹，要么写明为什么不必进（第 156 轮）。
 *
 * 为什么要有这一组：这个仓库在同一个坑里摔过两次 ——
 *   第 154 轮 `spd` 没进 sameStateMap → 停产之后点继续按旧速度转，「停了看得出来」整条失效；
 *   第 156 轮 `title` / `events` 也没进 → 只改标题或只追加事件时，整行不重渲染，显示停在旧值。
 * 两次都不是「写错了」，而是「新增字段时忘了还有一张指纹表」。
 * 靠人记不住，就让机器数：entry 字面量里有几个字段、sameStateMap 比了几个、差的那个凭什么不比。
 *
 * 判据故意做得笨（正则数名字，不跑 AST）：它要守的是「字段清单」，不是求值语义。
 * 一旦有人加字段忘了指纹，这条会红并点名。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const code = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✅ ✓ ' : '❌ ✗ ') + name + (detail === undefined ? '' : '  — ' + detail))
}

/* ── ① entry 字面量里到底有哪些字段 ─────────────────────────────── */
const entryStart = code.indexOf('const entry = {')
if (entryStart < 0) {
  console.log('❌ ✗ 找不到 stateMap 的 entry 字面量（源码结构变了，这组要跟着改）')
  process.exit(1)
}
// R212：源码压缩后对象字面量不再一行一个字段 —— 改成按花括号配平取整个字面量、再按顶层逗号切字段。
const entryBrace = code.indexOf('{', entryStart)
let depth = 0
let quote = ''
let entryEndIdx = entryBrace
for (let i = entryBrace; i < code.length; i += 1) {
  const c = code[i]
  if (quote !== '') {
    if (c === '\\') { i += 1; continue }
    if (c === quote) quote = ''
    continue
  }
  if (c === "'" || c === '"' || c === '`') { quote = c; continue }
  if (c === '{') depth += 1
  else if (c === '}') { depth -= 1; if (depth === 0) { entryEndIdx = i; break } }
}
const entrySrc = code.slice(entryBrace + 1, entryEndIdx)
const entryKeys = []
{
  let d = 0
  let q = ''
  let cur = ''
  const take = (s) => {
    const m = s.match(/^\s*([A-Za-z_$][\w$]*)\s*(?:[:,=]|$)/)
    if (m !== null && entryKeys.indexOf(m[1]) < 0) entryKeys.push(m[1])
  }
  for (let k = 0; k < entrySrc.length; k += 1) {
    const c = entrySrc[k]
    if (q !== '') {
      cur += c
      if (c === '\\') { cur += entrySrc[k + 1] || ''; k += 1; continue }
      if (c === q) q = ''
      continue
    }
    if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue }
    if (c === '{' || c === '(' || c === '[') d += 1
    else if (c === '}' || c === ')' || c === ']') d -= 1
    if (c === ',' && d === 0) { take(cur); cur = ''; continue }
    cur += c
  }
  take(cur)
}
check('解析到了 entry 的字段清单（不是空对空）', entryKeys.length >= 15, entryKeys.length + ' 个：' + entryKeys.join(','))

/* ── ② sameStateMap 实际比了哪些字段 ────────────────────────────── */
const ssStart = code.indexOf('function sameStateMap(')
const ssEnd = code.indexOf('\n    }', ssStart)
const ssSrc = ssStart < 0 ? '' : code.slice(ssStart, ssEnd < 0 ? ssStart + 6000 : ssEnd)
const compared = new Set()
for (const m of ssSrc.matchAll(/\bav\.([A-Za-z_$][\w$]*)/g)) compared.add(m[1])
// 标量数组：scalars = ['total', 'failed', …] 是循环比的，名字不在 av.X 里
const scalarsMatch = ssSrc.match(/const scalars = \[([^\]]*)\]/)
if (scalarsMatch !== null) {
  for (const m of scalarsMatch[1].matchAll(/'([^']+)'/g)) compared.add(m[1])
}
check('解析到了指纹比对的字段清单', compared.size >= 10, compared.size + ' 个')

/* ── ③ 不比的字段必须写在这里，并说明凭什么不比 ─────────────────── */
const EXEMPT = {
  buckets: '它是 total 的分解（uncached/cacheRead/cacheWrite/output 五项之和）。total 变了它才可能变，total 不进这一步就等于比过了；单独比反而多四次数字比较。',
  last: '上一轮的用量（turn/step/buckets），只在一轮结束时更新，而那一刻 total 必然已变。',
}
// 这两条故意留空：它们是「应该比但没比」的候选，空着就会红。
// （第 156 轮之前 title / events 也没比，正是这一组要点出来的东西。）

const missing = entryKeys.filter((k) => !compared.has(k) && EXEMPT[k] === undefined)
check('entry 的每个字段要么进了指纹，要么在豁免表里写明理由',
  missing.length === 0, missing.length === 0 ? '全部有交代' : '没交代：' + missing.join(', '))

/* ── ④ 豁免表不许变成橡皮图章 ───────────────────────────────────── */
const stale = Object.keys(EXEMPT).filter((k) => entryKeys.indexOf(k) < 0)
check('豁免表里没有已经不存在的字段（过期豁免要删掉）',
  stale.length === 0, stale.length === 0 ? '' : '已不存在：' + stale.join(', '))
const thin = Object.keys(EXEMPT).filter((k) => String(EXEMPT[k]).length < 20)
check('每一条豁免都写了理由（不是随手勾掉）',
  thin.length === 0, thin.length === 0 ? Object.keys(EXEMPT).length + ' 条都有理由' : '理由太短：' + thin.join(', '))

/* ── ⑤ 点名两类必须比、而且成本极低的字段（防止以后被「优化」掉） ── */
for (const k of ['spd', 'spdRate', 'title', 'events']) {
  check('`' + k + '` 在指纹里（它能在别的字段一动不动时自己变）',
    compared.has(k), compared.has(k) ? '' : '不在 av.X 引用里')
}

/* ── ⑥ 光有静态名单不算数：让这两类「只变一个字段」的载荷真跑一遍 ──────
   静态那几条只能证明名字出现了，证明不了行为。这里把客户端模块离线装起来
   （同 test/run-speed.mjs 的做法），喂两份只差一个字段的 /state，
   看指纹认不认得出「变了」—— 认不出就等于 React 会 bail out，行停在旧值。 */
let captured = null
const windowStub = {
  __ModuleLoader__: { load: (spec) => { captured = spec } },
  innerWidth: 1728, innerHeight: 990, addEventListener() {}, removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {} },
}
const ReactStub = {
  Fragment: Symbol('Fragment'), createElement: () => ({}),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect() {}, useLayoutEffect() {}, useRef: (v) => ({ current: v }),
  useCallback: (f) => f, useMemo: (f) => f(),
}
const documentStub = {
  createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
  head: { appendChild() {} }, addEventListener() {}, removeEventListener() {},
  querySelector: () => null, elementFromPoint: () => null,
}
new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const T = captured.factory((n) => (n === 'react' ? ReactStub : undefined)).__test
const { readStatePayload, sameStateMap } = T
const payload = (over) => ({ sessions: { s: Object.assign({ total: 1000, title: '旧名字' }, over || {}) } })
// ⚠ 两个坑，都踩过：
//   ① 必须钉住 Date.now。速度档 spd 是「两次调用之间的增量 ÷ 间隔」，不钉的话
//      两次构造 mapOf() 只要跨过一个毫秒，第二个 map 的 spd 就从 2 变成 0，
//      于是「两份完全一样的载荷」被判成不同 —— 这条断言会偶发红（我第一次跑就撞上了）。
//   ② 顺便用 noSpeed 把这组和速度彻底解耦：这里要测的是字段清单，不是动效。
const realNow = Date.now
Date.now = () => 1_000_000
const mapOf = (over) => readStatePayload(payload(over), { noSpeed: true })

check('指纹：两份完全一样的载荷 → 认得是同一份（不许无谓重渲染）',
  sameStateMap(mapOf(), mapOf()) === true, '')
check('只改标题（total 一点没动）→ 必须算变了，否则行上一直挂着旧名字',
  sameStateMap(mapOf(), mapOf({ title: '新名字' })) === false, '')
check('只追加一条事件（total 一点没动）→ 必须算变了，否则右键「复制最近事件」复制到旧的',
  sameStateMap(mapOf(), mapOf({ events: [{ t: 1, kind: 'x', text: '刚发生' }] })) === false, '')
check('事件多了一条但要能分清「是新的」与「只是重排」——最后一条变了就算变',
  sameStateMap(mapOf({ events: [{ t: 1, kind: 'x', text: 'a' }] }),
    mapOf({ events: [{ t: 1, kind: 'x', text: 'a' }, { t: 2, kind: 'y', text: 'b' }] })) === false, '')

/* ── ⑦ 宿主真实的 verify 键必须进指纹（第 177 轮对抗性评审实测的谎） ──
   verify 是 { lastEnd, toolErrors, toolTotal, lastToolError }，只比 code/kind 时
   「这轮出错但 token 没动」会被判没变，行不重渲染，看板把 errored 显示成 clean。 */
for (const k of ['lastEnd', 'toolErrors', 'toolTotal', 'lastToolError']) {
  check('`verify.' + k + '` 在指纹的比较键里', ssSrc.indexOf("'" + k + "'") >= 0, '')
}
check('只改 verify.lastEnd（total 不动）→ 必须算变了',
  sameStateMap(mapOf({ verify: { lastEnd: 'end', toolErrors: 0 } }),
    mapOf({ verify: { lastEnd: 'error', toolErrors: 0 } })) === false, '')
check('只改 verify.toolErrors（total 不动）→ 必须算变了',
  sameStateMap(mapOf({ verify: { lastEnd: 'end', toolErrors: 0 } }),
    mapOf({ verify: { lastEnd: 'end', toolErrors: 2 } })) === false, '')
check('verify 完全一样 → 不许无谓重渲染',
  sameStateMap(mapOf({ verify: { lastEnd: 'end', toolErrors: 0 } }),
    mapOf({ verify: { lastEnd: 'end', toolErrors: 0 } })) === true, '')
Date.now = realNow

console.log(failed === 0 ? '\nstateMap 字段与指纹对得上：没有一个字段是「忘了比」的 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
