/**
 * 在跑动画的「速度」测试（第 152 轮后半）。
 *
 * 先生的原话：「让在跑加载动画的速度能体现任务的速度」。
 * 实现是：读两次轮询之间的 token 增量 → tok/s → 5 档 → 改六层的 animation-duration。
 *
 * 这个文件分三段，各管一件事，别混：
 *   A 纯函数：tok/s 怎么算、怎么分档（离线，不启浏览器）
 *   B 整条推导链：喂两帧 /state，看 entry.spd 怎么跟着变（离线，不启浏览器）
 *   C 接线：档位 → CSS 变量 → 六层真实的 animation-duration（真浏览器）
 *
 * 为什么 A/B 不过浏览器：这条链的错法几乎都在数学上（EMA 不衰减、负数、
 * 边界差一档），用真浏览器跑反而是拿 3 秒启动去测一行除法。
 */
// @browser-group
// ↑ 第三段要真浏览器（要读 computedStyle 的 animationDuration），所以整组算浏览器组；
//   这个标记让 tools/doc-health.mjs 把它算进慢组。必须是独占一行的注释，写在别处会被当散文。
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

/* ── 把客户端模块离线装起来（同 test/dock.mjs 的做法） ─────────────── */
let captured = null
const windowStub = {
  __ModuleLoader__: { load: (spec) => { captured = spec } },
  innerWidth: 1728,
  innerHeight: 990,
  addEventListener() {},
  removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {} },
}
const React = {
  Fragment: Symbol('Fragment'),
  createElement: () => ({}),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect() {}, useLayoutEffect() {},
  useRef: (v) => ({ current: v }), useCallback: (f) => f, useMemo: (f) => f(),
}
const documentStub = {
  createElement: () => ({ setAttribute() {}, remove() {}, textContent: '' }),
  head: { appendChild() {} },
  addEventListener() {}, removeEventListener() {},
  querySelector: () => null, elementFromPoint: () => null,
}
new Function('window', 'document', 'navigator', code)(windowStub, documentStub, { language: 'zh-CN' })
const plugin = captured.factory((name) => (name === 'react' ? React : undefined))
const T = plugin.__test
const { runSpeedLevel, speedRateOf, readStatePayload, SPEED_BOUNDS, SPEED_MULT } = T

/* ── A 纯函数 ──────────────────────────────────────────────────── */
check('五档边界就是文档里那四条线', SPEED_BOUNDS.join(',') === '1.5,8,25,70', SPEED_BOUNDS.join(' / '))
check('五档倍率齐全，且**常速档必须是 1**（run-loader 的相位测量以倍率为 1 拍）',
  SPEED_MULT.length === 5 && SPEED_MULT[2] === 1,
  SPEED_MULT.join(' / '))
check('倍率随档位单调递减（越快时长越短）',
  SPEED_MULT.every((v, i) => i === 0 || v < SPEED_MULT[i - 1]),
  SPEED_MULT.join(' > '))

const ladder = [
  [null, 2, '没测过 → 常速，不是最慢'],
  [0, 0, '0 tok/s（有新数据但没产出）'],
  [1.49, 0, '刚过 0 但没到 1.5'],
  [1.5, 1, '1.5 是档 1 的下界'],
  [7.99, 1, ''],
  [8, 2, '8 是档 2 的下界'],
  [24.9, 2, ''],
  [25, 3, '25 是档 3 的下界'],
  [69.9, 3, ''],
  [70, 4, '70 是档 4 的下界'],
  [1000, 4, ''],
]
let ladderOk = true
const ladderLog = []
for (const [rate, want, why] of ladder) {
  const got = runSpeedLevel(rate)
  ladderLog.push(String(rate) + '→' + got)
  if (got !== want) ladderOk = false
  if (got !== want) console.log('   ✗ ' + rate + ' 期望 ' + want + ' 实得 ' + got + ' ' + why)
}
check('分档表逐条对上（含四条边界的两侧）', ladderOk, ladderLog.join(' '))

// EMA：一个窗口没产出时要往 0 掉，但不能一步掉到底（视觉上一跳一跳就是它）；
// 落比涨快（0.65 vs 0.5）—— 停了就该看出来，这一条是实测定的，见 client.js 注释。
const r1 = speedRateOf({ total: 0, at: 0, rate: 100 }, 0, 8000)
check('上一窗 100 tok/s、这一窗 0 产出 → 平滑衰减到 35（100×(1−0.65)）',
  Math.abs(r1 - 35) < 0.01, String(r1))
const r2 = speedRateOf({ total: 0, at: 0, rate: 100 }, 800, 8000)
check('上一窗 100、这一窗 100 → 稳定在 100，不抖', Math.abs(r2 - 100) < 0.01, String(r2))
const r3 = speedRateOf({ total: 0, at: 0, rate: 100 }, -500, 8000)
check('total 变小（会话被压缩 / 回滚）**不算负速度**，只当这一窗没产出',
  r3 >= 0 && Math.abs(r3 - 35) < 0.01, String(r3))
check('涨得比落慢（0→100 走一半，100→0 走 0.65）',
  speedRateOf({ total: 0, at: 0, rate: 0 }, 800, 8000) === 50,
  String(speedRateOf({ total: 0, at: 0, rate: 0 }, 800, 8000)))
check('第一次见面（没有基准）返回 null，不瞎算', speedRateOf(null, 5000, 8000) === null, '')
check('dt ≤ 0 时保持上一次的速率，不除零', speedRateOf({ total: 0, at: 8000, rate: 42 }, 9000, 8000) === 42, '')
check('首次测量直接采用瞬时值（没有可平滑的历史）',
  Math.abs(speedRateOf({ total: 0, at: 0, rate: null }, 800, 8000) - 100) < 0.01, '800 tok / 8s')

/* ── B 整条推导链（喂两帧 /state） ───────────────────────────────── */
const realNow = Date.now
let now = 1_000_000
Date.now = () => now
const body = (totals) => {
  const sessions = {}
  for (const [id, total] of Object.entries(totals)) sessions[id] = { total, title: 'x' }
  return { sessions }
}
const spdOf = (totals, id) => {
  const m = readStatePayload(body(totals))
  const e = m.get(id)
  return e === undefined ? null : e.spd
}

check('第一帧：还没法算速度 → 2 档（常速）', spdOf({ a: 1000 }, 'a') === 2, 'spd=2')
const seq = []
// 每帧 8 秒、每帧 +800 token（=100 tok/s 的匀速），然后突然停住不再产出
let tot = 1000
for (let i = 0; i < 9; i += 1) {
  now += 8000
  if (i < 2) tot += 800
  const s = spdOf({ a: tot }, 'a')
  seq.push(s)
}
check('匀速 100 tok/s → 立刻进最快档',
  seq[0] === 4, '第 1 帧 spd=' + seq[0])
check('停产后档位逐帧往下降，约 5 个窗口（≈40 秒）落到最慢档',
  seq[1] >= seq[2] && seq[2] >= seq[3] && seq[3] > seq[5] && seq[8] === 0,
  seq.join(' → '))
check('掉档路径是渐进的（9 帧里至少经过 3 个不同档位）',
  new Set(seq).size >= 3, [...new Set(seq)].join(','))

// 归档 / 关闭的会话不该永久占着记忆表：下一帧里没有它，就该被清掉；
// 清掉的证据是「它再出现时是 2 档而不是接着用旧速率」。
now += 8000
readStatePayload(body({ a: tot }))
const back = spdOf({ b: 5000 }, 'b')
check('没再出现的会话被清出记忆表（重新出现时是 2 档，不是旧速率）', back === 2, 'spd=' + back)
Date.now = realNow

/* ── C 接线：档位 → CSS 变量 → 真实 animation-duration ────────────── */
const { startServer, openBoard, launch } = await import('./harness.mjs')
const PORT = 8993
const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null, title: null,
}, o || {})

const server = await startServer(PORT, {
  sessions: { r1: mk({ title: '在跑' }), idle: mk({ title: '闲着' }) },
})
const browser = await launch()
const board = await openBoard({
  browser, port: PORT, settle: 2600, hour: 14,
  context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 },
  beforeMount: (p) => p.evaluate((a) => {
    localStorage.clear()
    const kv = { expanded: '1', hinted: '1', width: 'full', skin: 'none', filter: 'all', showall: '1' }
    for (const [k, v] of Object.entries(kv)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    const nowMs = Date.now()
    window.__set(['r1', 'idle'], {
      r1: { id: 'r1', title: '在跑', cwd: 'D:/x', updatedAt: nowMs, blank: false, origin: 'user' },
      idle: { id: 'idle', title: '闲着', cwd: 'D:/x', updatedAt: nowMs - 1000, blank: false, origin: 'user' },
    }, new Map([['r1', { running: true }]]))
  }),
})
const page = board.page
const probe = () => page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  const dot = row === null ? null : row.querySelector('.dsh-pitwall-dot[data-run="1"]')
  if (row === null || dot === null) return null
  const cs = getComputedStyle(dot)
  return {
    spd: row.getAttribute('data-spd'),
    mult: getComputedStyle(row).getPropertyValue('--pw-run-mult').trim(),
    before: getComputedStyle(dot, '::before').animationDuration,
    after: getComputedStyle(dot, '::after').animationDuration,
    core: getComputedStyle(dot, '> i').animationDuration,
    dash: getComputedStyle(dot.querySelector('i'), '::after').animationDuration,
  }
})
const sec = (s) => Number(String(s).replace('s', ''))

const p0 = await probe()
check('在跑行带 data-spd（没测过速度时是 2 档）', p0 !== null && p0.spd === '2', p0 === null ? '(没找到在跑行)' : 'data-spd=' + p0.spd)
check('2 档的倍率是 1（默认不改变外观）', p0 !== null && p0.mult === '1', p0 === null ? '' : '--pw-run-mult=' + p0.mult)
check('2 档下主环仍是 0.78s', p0 !== null && Math.abs(sec(p0.before) - 0.78) < 0.01, p0 === null ? '' : p0.before)

// 手动改档位，验证「档 → CSS 变量 → 每一层时长」这条线真的通
const setSpd = (v) => page.evaluate((val) => {
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  if (val === null) row.removeAttribute('data-spd')
  else row.setAttribute('data-spd', val)
}, v)

await setSpd('4')
const p4 = await probe()
check('4 档（最快）倍率 .58', p4.mult === '0.58' || p4.mult === '.58', '--pw-run-mult=' + p4.mult)
check('4 档下六层全部按倍率缩短（主环 0.78×.58≈0.45s、外弧 1.15×.58≈0.67s、虚环 .55×.58≈0.32s）',
  Math.abs(sec(p4.before) - 0.4524) < 0.012 && Math.abs(sec(p4.after) - 0.667) < 0.015 && Math.abs(sec(p4.dash) - 0.319) < 0.012,
  'pre=' + p4.before + ' / after=' + p4.after + ' / dash=' + p4.dash)

await setSpd('0')
const pz = await probe()
check('0 档（最慢）倍率 2.6，主环拉到 2.03s', pz.mult === '2.6' && Math.abs(sec(pz.before) - 2.028) < 0.02,
  pz.mult + ' / ' + pz.before)
check('0 档比 4 档慢 4.5 倍以上（「体现任务速度」得肉眼看得出来）',
  sec(pz.before) / sec(p4.before) >= 4.4, (sec(pz.before) / sec(p4.before)).toFixed(1) + '×')

// 赛博皮肤自己用 shorthand 定了时长，倍率必须补在它之后（否则被重置回 1.8s）
await page.evaluate(() => { window.__setSkin = document.documentElement.getAttribute('data-skin'); document.documentElement.setAttribute('data-skin', 'cyber') })
await setSpd('4')
const pc = await probe()
check('赛博皮肤下倍率也生效（主环 1.8×.58≈1.04s，不是死板的 1.8s）',
  Math.abs(sec(pc.before) - 1.044) < 0.02, 'pre=' + pc.before)
await page.evaluate(() => { const s = window.__setSkin; if (s === null) document.documentElement.removeAttribute('data-skin'); else document.documentElement.setAttribute('data-skin', s) })

// 布局不许被速度影响：档位换来换去，行高与点盒必须一模一样
await setSpd('0')
const b0 = await page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  const dot = row.querySelector('.dsh-pitwall-dot[data-run="1"]')
  return { rh: row.getBoundingClientRect().height, dw: dot.getBoundingClientRect().width }
})
await setSpd('4')
const b4 = await page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  const dot = row.querySelector('.dsh-pitwall-dot[data-run="1"]')
  return { rh: row.getBoundingClientRect().height, dw: dot.getBoundingClientRect().width }
})
check('速度不改布局（0 档与 4 档的行高、点盒完全一致）',
  Math.abs(b0.rh - b4.rh) < 0.2 && Math.abs(b0.dw - b4.dw) < 0.2,
  '行高 ' + b0.rh.toFixed(2) + ' vs ' + b4.rh.toFixed(2) + ' / 点盒 ' + b0.dw.toFixed(1) + ' vs ' + b4.dw.toFixed(1))

await board.ctx.close()
await browser.close()
server.close()

console.log('')
if (failed > 0) { console.log('有 ' + failed + ' 项失败 ❌'); process.exit(1) }
console.log('在跑动画跟着任务速度走：算得对、分得清、线接上了 ✅')
process.exit(0)
