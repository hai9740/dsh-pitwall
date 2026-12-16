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
const { runSpeedLevel, speedRateOf, readStatePayload, sameStateMap, SPEED_BOUNDS, SPEED_MULT } = T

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

/* ── A2 指纹要认速度档（只改 spd 也必须算「变了」） ───────────────── */
// 这条钉的是一个真 bug（第 153 轮自己写测试时撞出来的）：
// 停产之后 total 一点不变，只有 spd 在往下掉，而 sameStateMap 只比 token 指纹 →
// React 直接 bail out，点会一直按停产前的速度转，「停了看得出来」这件事整个失效。
const mkEntry = (o) => Object.assign({
  total: 400, failed: false, endedAtSeq: 0, turnOpen: false, lastStepKind: '', plan: false, cwd: 'D:/x',
  ctx: null, todos: null, verify: null, git: null, step: null, tools: null, goal: null, model: null,
  spd: 2,
}, o || {})
const mapOf = (e) => new Map([['a', e]])
check('指纹：完全一样 → 认得是同一份（不许无谓重渲染）',
  sameStateMap(mapOf(mkEntry()), mapOf(mkEntry())) === true, '')
check('指纹：只把 spd 从 4 改成 3 → 必须算变了（这条防的就是停产后续不上）',
  sameStateMap(mapOf(mkEntry({ spd: 4 })), mapOf(mkEntry({ spd: 3 }))) === false, '')
check('指纹：两边都没有 spd → 不算变了（有的入口不写这个字段）',
  sameStateMap(mapOf(mkEntry({ spd: undefined })), mapOf(mkEntry({ spd: undefined }))) === true, '')
check('指纹：一边有一边没有 → 算变了（不能拿缺省当「没变」）',
  sameStateMap(mapOf(mkEntry({ spd: 2 })), mapOf(mkEntry({ spd: undefined }))) === false, '')

/* ── A3 吞吐数字（第 158 轮）：档位不变、数字变了，也必须算变 ───────── */
// 为什么单独钉：spd 是分桶后的粗值，115 与 90 tok/s 都落在 4 档。
// 只比档位就会出现「动画对了、念出来的数字停在旧值」——错得很难看出来。
check('指纹：只把 spdRate 从 115 改成 90（档位都还是 4）→ 必须算变了',
  sameStateMap(mapOf(mkEntry({ spd: 4, spdRate: 115 })), mapOf(mkEntry({ spd: 4, spdRate: 90 }))) === false, '')
check('指纹：两边都没有 spdRate → 不算变了（未测过 ≠ 测出来是 0）',
  sameStateMap(mapOf(mkEntry({ spdRate: undefined })), mapOf(mkEntry({ spdRate: undefined }))) === true, '')
check('指纹：一边有 spdRate 一边没有 → 算变了',
  sameStateMap(mapOf(mkEntry({ spdRate: 0 })), mapOf(mkEntry({ spdRate: undefined }))) === false, '')

/* ── B 整条推导链（喂两帧 /state） ───────────────────────────────── */const realNow = Date.now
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
// 第 158 轮：连数字一起取，用来验证「档位粗、数字细」这层没被抹平。
const rateOf = (totals, id) => {
  const m = readStatePayload(body(totals))
  const e = m.get(id)
  return e === undefined ? null : e.spdRate
}

/* ── A4 吞吐数字（第 158 轮）：档位粗、数字细，两层都要对 ───────────── */
// 这里单独用 q 这个会话走三帧，不去碰下面 B 段那个 a（B 段是靠帧序推档位的，插一脚就乱）。
// 一次读回档位与数字（读两次等于多跑一帧，会把自己测歪 —— 第一版就这么红的）
const bothOf = (totals, id) => {
  const m = readStatePayload(body(totals))
  const e = m.get(id)
  return e === undefined ? null : { spd: e.spd, rate: e.spdRate }
}
now += 8000
const q0 = bothOf({ q: 1000 }, 'q')
now += 8000
const q1 = bothOf({ q: 1800 }, 'q')
now += 8000
const q2 = bothOf({ q: 1880 }, 'q')
check('吞吐数字：没测过时是 0（不是「0 tok/s 停了」——显示层会把 0 整条省略）',
  q0 !== null && q0.rate === 0, q0 === null ? '(没读到)' : 'spdRate=' + q0.rate)
check('吞吐数字：匀速 100 tok/s 那一窗，读出来就是 100，档位是 4',
  q1 !== null && q1.rate === 100 && q1.spd === 4,
  q1 === null ? '(没读到)' : 'spdRate=' + q1.rate + ' / spd=' + q1.spd)
check('档位粗、数字细：掉到 10 tok/s 时档位只降到 3，数字已经落回 42（EMA 0.65）',
  q2 !== null && q2.rate === 42 && q2.spd === 3,
  q2 === null ? '(没读到)' : 'spdRate=' + q2.rate + ' / spd=' + q2.spd)

/* ── B 整条推导链（喂两帧 /state） ───────────────────────────────── */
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

/* ── B2 种子快照不许进速度基线（第 155 轮） ───────────────────────────
   重开面板时，localStorage 里那份「上次轮询的快照」会先被读来铺一屏。
   它的 at 是「上次写的时刻」，不是「我们开始看的时刻」—— 拿它当基线，
   重开的那一窗就变成一个假窗口。两个方向都会说谎，而且方向相反：
     旧种子（1 小时前 total=1000，现在 50000）→ 十几万 tok/s → 4 档假冲刺
     新种子（total 与现在一样）→ Δtotal=0 / 几毫秒 → 0 档假熄火
   所以种子只许画脸、不许记账：spd 一律按「没测过」给常速。 */
const seedOf = (totals, id) => {
  const m = readStatePayload(body(totals), { noSpeed: true })
  const e = m.get(id)
  return e === undefined ? null : e.spd
}
check('种子快照：不猜速度，直接给 2 档（没测过 = 常速）', seedOf({ s1: 1000 }, 's1') === 2, 'spd=2')
let sp = spdOf({ s1: 50000 }, 's1')
check('种子低报 total 之后的第一帧真数据 → 不装冲刺（4 档）',
  sp === 2, 'spd=' + sp + '（若种子污染基线会是 4）')
check('种子如实等于当前 total 之后的第一帧 → 不装熄火（0 档）',
  (() => { seedOf({ s2: 50000 }, 's2'); return spdOf({ s2: 50000 }, 's2') })() === 2, 'spd=2（若种子污染基线会是 0）')
const afterSeed = (() => {
  seedOf({ s3: 1000 }, 's3')
  spdOf({ s3: 50000 }, 's3')            // 第一帧真数据 = 基线
  now += 8000
  return spdOf({ s3: 50800 }, 's3')     // 第二帧：800 token / 8 秒 = 100 tok/s
})()
check('第一帧真数据之后基线就建好了，第二帧起按真实吞吐分档',
  afterSeed === 4, 'spd=' + afterSeed + '（100 tok/s 应为 4 档）')
check('接线没丢：挂载时读种子必须带 noSpeed',
  /readStatePayload\(seed\.current,\s*\{\s*noSpeed:\s*true\s*\}\)/.test(code), '')

/* ── B3 一段「不是一窗」的间隔，不许当测量窗口（第 156 轮） ─────────────
   面板的节奏是 8s / 失焦 20s / 窗口不在前台 60s，量的是「最近一窗的均速」。
   但机器休眠、切走整晚、宿主卡死之后再醒来的第一枪，间隔是几小时 ——
   拿它除一下，等于用一个八小时的窗口冒充八秒的窗口。
   两个方向都会说错话，而且和图省事无关，是纯粹的量错了东西：
     睡 3 小时期间吐 5 万 token → 4.6 tok/s → 画成 1 档（可能只是刚才那一阵在猛码）
     睡 8 小时一个 token 没吐   → 0 tok/s → 画成熄火（它其实刚刚才醒） */
const LONG_MS = 3 * 3600 * 1000
spdOf({ g1: 1000 }, 'g1')
now += LONG_MS
const gSleep = spdOf({ g1: 51000 }, 'g1')
check('睡 3 小时期间吐了 5 万 token → 不拿 3 小时当一窗（不许画成慢档）',
  gSleep === 2, 'spd=' + gSleep + '（若按 3 小时平均是 4.6 tok/s → 1 档）')

spdOf({ g2: 500 }, 'g2')
now += 8 * 3600 * 1000
const gIdle = spdOf({ g2: 500 }, 'g2')
check('睡 8 小时一个 token 没吐 → 不画熄火（它只是刚醒）',
  gIdle === 2, 'spd=' + gIdle + '（若按 8 小时算增量会掉到 0 档）')

const gWake = (() => {
  spdOf({ g3: 500 }, 'g3')
  now += 8 * 3600 * 1000
  spdOf({ g3: 500 }, 'g3')          // 醒来第一枪：没吐字
  now += 8000
  return spdOf({ g3: 1300 }, 'g3')  // 第二枪：800 token / 8 秒 = 100 tok/s
})()
check('醒来之后第二窗就按真实吞吐算（不背历史包袱，直接进 4 档）',
  gWake === 4, 'spd=' + gWake + '（EMA 若跨间隙平滑会拖成 3 档）')

const dBlur = (() => {
  spdOf({ g4: 100 }, 'g4')
  now += 60 * 1000
  return spdOf({ g4: 6100 }, 'g4')  // 失焦档 60 秒，100 tok/s
})()
check('失焦档 60 秒的窗口照常算数（别为了防大窗口误伤正常慢档）',
  dBlur === 4, 'spd=' + dBlur + '（上限 120s = 60s × 2 倍抖动余量）')

const justUnder = (() => {
  spdOf({ g5: 100 }, 'g5')
  now += 119 * 1000
  return spdOf({ g5: 12000 }, 'g5')  // 119s，100 tok/s
})()
const justOver = (() => {
  spdOf({ g6: 100 }, 'g6')
  now += 121 * 1000
  return spdOf({ g6: 12200 }, 'g6')  // 121s，同样 100 tok/s
})()
check('上限两侧：119 秒还算一窗、121 秒就不算了',
  justUnder === 4 && justOver === 2, '119s→' + justUnder + ' 档 / 121s→' + justOver + ' 档')
Date.now = realNow

/* ── C 接线：档位 → CSS 变量 → 真实 animation-duration ────────────── */
const { startServer, openBoard, launch } = await import('./harness.mjs')
const PORT = 8993
const mk = (o) => Object.assign({
  total: 400, failed: false, turnOpen: false, lastStepKind: '', step: null, tools: null,
  verify: null, events: null, git: null, cwd: 'D:/x', plan: false, goal: null,
  todos: null, model: null, ctx: null, title: null,
}, o || {})

// 留一个句柄：D 段要中途改 total，走真路由、不摆弄 DOM。
// startServer 每次请求都 Object.assign 一份新外壳，但 sessions 是同一个引用，
// 所以改 sess.r1 就等于改了下一次轮询会读到的数。
const sess = { r1: mk({ title: '在跑' }), idle: mk({ title: '闲着' }) }
const server = await startServer(PORT, { sessions: sess })
const browser = await launch()
const board = await openBoard({
  browser, port: PORT, settle: 2600, hour: 14,
  context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 },
  beforeMount: (p) => p.evaluate((a) => {
    localStorage.clear()
    const kv = { expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1', fx: 'full' }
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

/* ── C2 重开面板：种子快照只许画脸，不许当速度基线 ────────────────────
   先生关掉 DSH 一小时再打开，localStorage 里那份上次的快照会先铺一屏。
   那份快照的 at 是「上次写的时刻」，拿它当基线就是拿一小时的间隔去算一窗的增量：
   旧种子（total 还是 1000）→ 十几万 tok/s → 首屏画成最快档的假冲刺。
   B2 段已经证明了「传 noSpeed 就不猜数」，这一段证明的是**挂载时真的传了**——
   变异验证：把 noSpeed 去掉，只有静态那一条红；补了这一段才有真行为兜底。 */
sess.sd = mk({ total: 400, title: '种子里是旧数' })
const seedBoard = await openBoard({
  browser, port: PORT, settle: 1400, hour: 14,
  context: { viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 },
  beforeMount: (p) => p.evaluate(() => {
    localStorage.clear()
    const kv = { expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all', showall: '1', fx: 'full' }
    for (const [k, v] of Object.entries(kv)) localStorage.setItem('dsh-pitwall:' + k, v)
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
    // 一小时前落下的快照：那时它只有 1000 token，现在宿主说 400（已经结束了这一轮）
    localStorage.setItem('dsh-pitwall:state', JSON.stringify({
      at: Date.now() - 3600 * 1000,
      source: 'seed',
      sessions: { sd: { total: 1000, title: '种子里是旧数', cwd: 'D:/x' } },
    }))
    const nowMs = Date.now()
    window.__set(['sd'], {
      sd: { id: 'sd', title: '种子里是旧数', cwd: 'D:/x', updatedAt: nowMs, blank: false, origin: 'user' },
    }, new Map([['sd', { running: true }]]))
  }),
})
const sdSpd = await seedBoard.page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  if (row === null) return '(没找到在跑行)'
  const dot = row.querySelector('.dsh-pitwall-dot[data-run="1"]')
  return JSON.stringify({ spd: row.getAttribute('data-spd'), dur: dot === null ? null : getComputedStyle(dot, '::before').animationDuration })
})
check('重开面板首屏：旧种子不装冲刺，按常速画（data-spd=2 / 0.78s）',
  sdSpd === JSON.stringify({ spd: '2', dur: '0.78s' }), sdSpd)
await seedBoard.ctx.close()

/* ── D 活链：真 payload → 平滑 → 档位 → 六层时长，全程不摆弄 DOM ────── */
// C 段读的是「手改 data-spd」，只证明了档位到 CSS 这一段。
// 评审会问：那「真数据算出来的档位」呢？这里走真路由跑一遍 ——
// 改 sess.r1.total，再派发 visibilitychange 逼一次立刻轮询（= 先生切回 DSH 的真实路径），
// 整个过程一次 setAttribute 都不调。
const BASE_DUR = 0.78
const liveRead = () => page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  const dot = row === null ? null : row.querySelector('.dsh-pitwall-dot[data-run="1"]')
  if (dot === null) return null
  const raw = row.getAttribute('data-spd')
  const idleRow = document.querySelector('.dsh-pitwall-row[data-phase="idle"]')
  return {
    spd: raw === null ? null : Number(raw),
    dur: parseFloat(getComputedStyle(dot, '::before').animationDuration),
    mult: parseFloat(getComputedStyle(row).getPropertyValue('--pw-run-mult')) || 1,
    // 第 158 轮：读屏念的是 row 的 aria-label —— 吞吐数字必须在这里，
    // 否则「跑多快」对听屏用户永远是零。
    label: row.getAttribute('aria-label') || '',
    idleLabel: idleRow === null ? '' : idleRow.getAttribute('aria-label') || '',
  }
})
const forcePoll = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

// 先让它回到真数据：读一次现状，若还带着 C 段手改的 4 档就说明 React 没重渲染，
// 那 D 段的前提就不成立 —— 直接判红，不许在错的底座上接着测。
await forcePoll()
await page.waitForTimeout(260)
const baseline = await liveRead()
check('真数据接管了手改的档位（C 段的 setAttribute 已被重渲染覆盖）',
  baseline !== null && baseline.spd !== 4 || baseline === null,
  baseline === null ? '(没找到在跑行)' : 'data-spd=' + baseline.spd)

// 灌产出：每窗 +110 token / 约 0.96 秒 ≈ 115 tok/s。
// 注意 EMA 是逐轮收敛的（涨的系数 0.5），一轮跳不到顶 —— 连灌几轮才该到 4 档，
// 这正是「平滑」该有的样子，所以这里循环灌、不假设一步到位。
let total = 400
let hot = null
for (let i = 0; i < 5; i += 1) {
  total += 110
  sess.r1 = mk({ title: '在跑', total })
  await page.waitForTimeout(700)
  await forcePoll()
  await page.waitForTimeout(260)
  hot = await liveRead()
  if (hot !== null && hot.spd === 4) break
}
check('真数据一路灌上去就跳到 4 档（全程没碰过 DOM）',
  hot !== null && hot.spd === 4, hot === null ? '' : 'data-spd=' + hot.spd + ' / ' + hot.dur + 's')
check('4 档的时长按倍率落到主环（0.78×.58）',
  hot !== null && Math.abs(hot.dur - BASE_DUR * SPEED_MULT[4]) < 0.012, hot === null ? '' : hot.dur + 's')
// 第 158 轮：动画之外还要有能念出来的数字。档位只有 5 档，115 与 90 tok/s 长得一样，
// 想知道「到底跑多快」只能给数；而数一旦给了，它就必须和档位同源，不能各算各的。
const liveIdleLabel = hot === null ? '' : hot.idleLabel
check('在跑行的读屏标签里有吞吐数字（「吞吐 约 N tok/s」）',
  hot !== null && /吞吐\s*约\s*\d+\s*tok\/s/.test(hot.label),
  hot === null ? '' : (hot.label.match(/吞吐[^,，]*/) || ['(标签里没有吞吐)'])[0])
check('闲行的读屏标签里没有吞吐（没在跑就不该报速度）',
  baseline === null || hot === null || !/吞吐/.test(liveIdleLabel),
  '闲行标签片段：' + (baseline === null || hot === null ? '(没读到)' : (liveIdleLabel.slice(0, 40) || '(空)')))

// 右键「复制完整信息」走的是 tokenTip，读屏走的是 aria-label —— 两条路都得有这个数，
// 否则「跑多快」只对看得见动画的人存在。这里直接调纯函数，钉住文案形状。
const stubT = (k) => ({ speedTip: '吞吐', speedApprox: '约', speedUnit: 'tok/s', speedLevel: '档位' }[k] || k)
const tipHot = T.tokenTip({ total: 1880, buckets: null, ctx: null, model: null, spd: 3, spdRate: 42 }, stubT)
const tipCold = T.tokenTip({ total: 1880, buckets: null, ctx: null, model: null, spd: 0, spdRate: 0 }, stubT)
check('复制信息的提示里有「吞吐 约 42 tok/s · 档位 4/5」',
  /吞吐 约 42 tok\/s · 档位 4\/5/.test(tipHot), tipHot.split('\n').filter((l) => /吞吐/.test(l)).join(' / ') || '(没有吞吐行)')
check('spdRate 是 0 时整行省略（「没测出来」不许写成「0 tok/s」）',
  !/吞吐/.test(tipCold) && !/0 tok\/s/.test(tipCold), tipCold.split('\n')[0] || '(空)')

// 然后彻底停产：每轮逼一次，看它自己一档一档掉下来
const ladderLive = []
for (let i = 0; i < 9; i += 1) {
  await page.waitForTimeout(700)
  await forcePoll()
  await page.waitForTimeout(260)
  const s = await liveRead()
  if (s === null || s.spd === null) break
  ladderLive.push(s)
  if (s.spd === 0) break
}
const liveLevels = ladderLive.map((s) => s.spd)
check('停产之后档位只降不升（每一条都是实测，不是推算）',
  liveLevels.every((v, i) => i === 0 || v <= liveLevels[i - 1]), '[' + liveLevels.join(',') + ']')
check('停产之后真掉到 0 档（这是「停了看得出来」的全部意义）',
  liveLevels.length > 0 && liveLevels[liveLevels.length - 1] === 0, '[' + liveLevels.join(',') + ']')
check('掉档过程至少经过 3 个不同档位（total 一点没变，档位却在变 —— 这条钉的是 sameStateMap 那个 bail out）',
  new Set(liveLevels).size >= 3, '档位 ' + new Set(liveLevels).size + ' 种')
check('每一档的实测时长都等于该档倍率 × 基准（档位与外观没脱节）',
  ladderLive.every((s) => Math.abs(s.dur - BASE_DUR * SPEED_MULT[s.spd]) < 0.02),
  ladderLive.map((s) => s.spd + ':' + s.dur + 's').join(' '))

/* ── D2 一段几小时的「间隔」在真浏览器里也不许当一窗（第 156 轮） ──────
   B3 那五条测的是 speedRateOf 自己 —— 上限规则就写在这个函数里，没有第二个
   接线点要证。但「常量真的接在真链上」是另一回事（上一轮种子那次就吃过亏：
   机制测全绿、产品没接上）。这里把页面的 Date.now 往前推 8 小时，再逼一次真轮询。 */
await forcePoll()
await page.waitForTimeout(300)
const beforeSkew = await liveRead()
const skewed = await page.evaluate((jump) => {
  window.__realNow = window.__realNow || Date.now
  window.__skew = (window.__skew || 0) + jump
  Date.now = () => window.__realNow() + window.__skew
  return window.__skew
}, 8 * 3600 * 1000)
sess.r1 = mk({ title: '在跑', total: (beforeSkew === null ? 0 : 0) + 400 + 49000 })
await forcePoll()
await page.waitForTimeout(700)
const afterSkew = await liveRead()
check('时钟跳过 8 小时后的一次轮询：不拿这 8 小时算均速（按没测过 → 2 档）',
  afterSkew !== null && afterSkew.spd === 2,
  'skew=' + Math.round(skewed / 3600000) + 'h / data-spd=' + (afterSkew === null ? '(没找到)' : afterSkew.spd))
await page.evaluate(() => { if (window.__realNow) { Date.now = window.__realNow; window.__skew = 0 } })

/* ── E 活的动画对象：不是 CSS 文本，是浏览器手里那几条动画 ───────────── */
// 这条路我试错过了两次，记在这里免得下一个人再试一遍：
//  ① 连拍两帧比像素差 —— headless 的合成器不按需提交新帧，6 对帧里 4 对差值恰好为 0；
//  ② 读计算样式的旋转矩阵，相邻两次求差 —— 单帧读数噪声到 ±300%
//     （同样的 2.028s 周期，相邻间隔差值从 20.9° 到 122.9° 乱跳），
//     只有长时间求和才收敛回理论值，做单次判据必飘。
// 所以改成读 `getAnimations({subtree:true})`：这是浏览器真正在驱动的那几条动画，
// 带 pseudoElement 归属、playState 和一直在走的 currentTime。
const animsOf = () => page.evaluate(() => {
  const row = document.querySelector('.dsh-pitwall-row[data-phase="run"]')
  const dot = row === null ? null : row.querySelector('.dsh-pitwall-dot[data-run="1"]')
  if (dot === null) return null
  return {
    now: performance.now(),
    list: dot.getAnimations({ subtree: true }).map((a) => ({
      name: a.animationName,
      dur: Math.round(a.effect.getComputedTiming().duration),
      state: a.playState,
      pseudo: a.effect.pseudoElement === null ? '' : a.effect.pseudoElement,
      t: a.currentTime,
    })),
  }
})
const durSet = (a) => a.list.map((x) => x.dur).sort((x, y) => x - y).join('/')

await setSpd('2')
await page.waitForTimeout(160)
const anim2 = await animsOf()
check('点上是 5 条活着的动画（六层里行横扫那层挂在行上，不在点里）',
  anim2 !== null && anim2.list.length === 5, anim2 === null ? '' : anim2.list.length + ' 条')
check('5 条全部 playState=running（不是声明了却没跑）',
  anim2 !== null && anim2.list.every((a) => a.state === 'running'),
  anim2 === null ? '' : anim2.list.map((a) => a.state).join(','))
check('2 档的活值是 550/780/1150/1150/1150',
  anim2 !== null && durSet(anim2) === '550/780/1150/1150/1150', anim2 === null ? '' : durSet(anim2))

const a1 = await animsOf()
await page.waitForTimeout(320)
const a2 = await animsOf()
const clockT = a1 !== null && a2 !== null ? Math.max(...a2.list.map((a, i) => a.t - a1.list[i].t)) : 0
const wallT = a1 !== null && a2 !== null ? a2.now - a1.now : 0
check('动画时钟按真实时间 1× 走（不是 paused、也不是被拖慢）',
  wallT > 200 && Math.abs(clockT / wallT - 1) < 0.12,
  '时钟 +' + Math.round(clockT) + 'ms / 墙钟 +' + Math.round(wallT) + 'ms = ' + (clockT / wallT).toFixed(2) + '×')

await setSpd('4')
await page.waitForTimeout(160)
const anim4 = await animsOf()
check('4 档的活值 = 2 档 × 0.58（319/452/667/667/667，五条一起缩）',
  anim4 !== null && durSet(anim4) === '319/452/667/667/667', anim4 === null ? '' : durSet(anim4))

await setSpd('0')
await page.waitForTimeout(160)
const anim0 = await animsOf()
check('0 档的活值 = 2 档 × 2.6（1430/2028/2990/2990/2990）',
  anim0 !== null && durSet(anim0) === '1430/2028/2990/2990/2990', anim0 === null ? '' : durSet(anim0))
check('0 档与 4 档的转圈速度差 4.48 倍（时钟同速、时长比才是真的转速比）',
  anim0 !== null && anim4 !== null &&
  Math.abs(anim0.list.find((a) => a.pseudo === '::before').dur / anim4.list.find((a) => a.pseudo === '::before').dur - 4.483) < 0.05,
  anim0 === null || anim4 === null ? '' : (anim0.list.find((a) => a.pseudo === '::before').dur / anim4.list.find((a) => a.pseudo === '::before').dur).toFixed(2) + '×')

await board.ctx.close()
await browser.close()
server.close()

console.log('')
if (failed > 0) { console.log('有 ' + failed + ' 项失败 ❌'); process.exit(1) }
console.log('在跑动画跟着任务速度走：算得对、分得清、线接上了 ✅')
process.exit(0)
