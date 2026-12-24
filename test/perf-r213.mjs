// R213 — 流式「每帧新快照」不再拖垮看板（第 212 轮后土豆姐式性能验收）
//
// 「为什么dsh还是卡」会话的 CPU 剖面结论：dsh-pitwall 两个问题把 renderer 主线程打满——
//   ① place() 的 useLayoutEffect 没有依赖数组 → 每次 Board 渲染后都跑，先写 style.width 立刻读
//      el.offsetWidth → 强制同步整页样式重算（150 秒剖面里 29 秒，RecalcStyle 53.8 秒）
//   ② Board 订阅整个 useSessions / useSessionStatus 快照（snapshot => snapshot）→ 流式每帧
//      新快照对象（内容几乎没变）也整块重渲染。
// R213 修：① 给 place 的 effect 加依赖数组 + 不再读 offsetWidth；② 两个 hook 带相等函数
// （sameBoardList / sameBoardStatus）—— 快照对象换了但 Board 关心的字段没变 → 不重渲染。
//
// 这一组守：源码形状（依赖数组/相等函数/place 里无 offsetWidth）+ 运行时计数
// （equal 抖动 0 次 offsetWidth 读、0 次 DOM 变更；activity 抖动有重渲染但 0 次 offsetWidth 读）。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, launch, openBoard } from './harness.mjs'

const PORT = 9156
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

const here = path.dirname(fileURLToPath(import.meta.url))
const SRC = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

// ── ① 源码形状 ───────────────────────────────────────────────
// R239：R237 待机胶囊后 place(cardRef.current, ...) 的参数与依赖数组纳入 standby/placeCardW/rightbarLeft 等，
// 静态守卫不再写死逐个参数与完整顺序，但必须仍是带非空依赖数组、且依赖含 sizes.card 与 placeTick 的 useLayoutEffect。
const placeEffect = /place\(cardRef\.current,[^\n]*\n\s*\}, \[([^\]]+)\]\)/.exec(SRC)
const placeDeps = placeEffect !== null ? placeEffect[1].split(',').map((s) => s.trim()).filter(Boolean) : []
check('place 的 useLayoutEffect 有非空依赖数组且含 sizes.card 与 placeTick（不再每次渲染都跑）',
  placeEffect !== null && placeDeps.length >= 8 && placeDeps.includes('sizes.card') && placeDeps.includes('placeTick'),
  'deps=' + placeDeps.join(', '))
const placeStart = SRC.indexOf('const place = (el, w, h, slot)')
const placeEnd = SRC.indexOf("place(railRef.current, RAIL_W, sizes.rail, 'rail')", placeStart)
const placeSrc = placeStart >= 0 && placeEnd > placeStart ? SRC.slice(placeStart, placeEnd) : ''
const placeCode = placeSrc.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
check('place 里不再读 offsetWidth（写完 width 立刻读 = 强制同步重排）', placeSrc !== '' && !placeCode.includes('offsetWidth'), 'len=' + placeCode.length)
check('useSessions 带相等函数 sameBoardList', /const list = useSessions\(\(snapshot\) => snapshot, sameBoardList\)/.test(SRC))
check('useSessionStatus 带相等函数 sameBoardStatus', /const rawStatusMap = useSessionStatus\(\(snapshot\) => snapshot, sameBoardStatus\)/.test(SRC))
check('两个相等函数都在', SRC.includes('function sameBoardList(') && SRC.includes('function sameBoardStatus('))

// ── ② 运行时：夹具（20 条，和截图同款）──────────────────────
const now = Date.now()
const ids = []
const byId = {}
const sessions = {}
const status = {}
const titles = ['修复会话看板插件', '高风险时段用车预警与申请比对', '车辆维修', '车辆月度报表', '12月交通安全学习会议议程',
  'magpie monitor 性能跟踪', '对话看板插件性能优化与修复', '排查首字延迟后卸载插件', 'Magpie Monitor 插件界面重构',
  '卸载插件对话卡住，其他对话也出错', '查找DSH置顶设置者', '2027春节交接班排班模板制作', '更新9717班组长为付于伦',
  '查看隐患文件夹并准备二所资料', '根据报价清单重做维修配件模板', '加油明细PDF改为横向', '月度会议', '整理ETC发票台账',
  '年度工作总结素材', '安全生产月活动记录']
for (let i = 0; i < titles.length; i += 1) {
  const id = 'B' + i
  ids.push(id)
  byId[id] = { id, title: titles[i], cwd: i % 2 ? 'D:\\Documents\\车辆管理工作' : 'D:\\Documents\\deepseek-harness\\default-workspace', updatedAt: now - i * 60e3, blank: false, origin: 'user' }
  sessions[id] = { total: 1e6 + i * 123456, failed: false, ctx: null, todos: null, events: null, title: titles[i], cwd: byId[id].cwd, phase: 'idle' }
  status[id] = {}
}
status.B0 = { running: true }
status.B1 = { completionUnread: true }

const server = await startServer(PORT, { sessions, totals: {}, archived: [] })
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1400, hour: 14,
  context: { viewport: { width: 760, height: 900 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', filter: 'all', skin: 'deepseek', fx: 'lite' })) localStorage.setItem('dsh-pitwall:' + k, v)
      window.__current = 'B0'
    })
    await p.evaluate((arg) => window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status))), { ids, byId, status })
    await p.evaluate(() => {
      window.__ow = 0
      const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { window.__ow += 1; return d.get.call(this) } })
      window.__mut = 0
      window.__mo = new MutationObserver((l) => { window.__mut += l.length })
      window.__mo.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true })
    })
  },
})
await page.waitForTimeout(900)
const before = await page.evaluate(() => ({ rows: document.querySelectorAll('.dsh-pitwall-row').length, title: (document.querySelector('.dsh-pitwall-row .dsh-pitwall-ttl') || {}).textContent || '' }))
check('夹具：看板画了 20 行（还没抖动）', before.rows === 20, JSON.stringify(before))

// 在页内按 ~30Hz 喂 40 次「新快照对象、内容相同」（模拟流式每帧新快照）
const runTicks = async (kind, ticks) => {
  return await page.evaluate(async (arg) => {
    window.__ow = 0
    window.__mut = 0
    const st = window.__stubState
    const ids = st.sessions.ids
    return await new Promise((resolve) => {
      let n = 0
      const timer = setInterval(() => {
        const s = window.__stubState
        const by = s.sessions.byId
        if (arg.kind === 'activity') {
          const next = Object.assign({}, by)
          next.B1 = Object.assign({}, by.B1, { updatedAt: Date.now() })
          window.__set(ids, next, s.status)
        } else {
          window.__set(ids, Object.assign({}, by), s.status)
        }
        n += 1
        if (n >= arg.ticks) { clearInterval(timer); resolve({ n, ow: window.__ow, mut: window.__mut }) }
      }, 25)
    })
  }, { kind, ticks })
}

// ── ③ equal 抖动：快照对象换了、内容没变 ─────────────────────
const rEqual = await runTicks('equal', 40)
await page.waitForTimeout(300)
check('快照换了但内容没变（40 次）→ 0 次 offsetWidth 读', rEqual.ow === 0, JSON.stringify(rEqual))
check('快照换了但内容没变 → 0 次 DOM 变更（整块 Board 没重渲染）', rEqual.mut === 0, JSON.stringify(rEqual))

// ── ④ activity 抖动：updatedAt 变了（真重渲染）───────────────
const rAct = await runTicks('activity', 40)
await page.waitForTimeout(300)
check('updatedAt 真变了（40 次）→ 确实重渲染了（DOM 有变更）', rAct.mut > 0, JSON.stringify(rAct))
check('updatedAt 真变了 → 仍然 0 次 offsetWidth 读（不再强制同步重排）', rAct.ow === 0, JSON.stringify(rAct))

// ── ⑤ 重渲染之后看板还是对的 ─────────────────────────────────
const after = await page.evaluate(() => ({
  rows: document.querySelectorAll('.dsh-pitwall-row').length,
  firstIdle: (function () { const g = document.querySelector('.dsh-pitwall-group[data-phase="idle"]'); if (!g) return ''; const r = g.parentElement.querySelector('.dsh-pitwall-row[data-rowid="B1"]'); return r ? 'B1' : 'none' })(),
  rowIds: Array.from(document.querySelectorAll('.dsh-pitwall-row')).map((e) => e.getAttribute('data-rowid')).slice(0, 6),
}))
check('抖动后行数不变、排序仍生效（B1 的 updatedAt 拉新 → 被排到前面）', after.rows === 20 && after.rowIds.indexOf('B1') >= 0 && after.rowIds.indexOf('B1') <= 3, JSON.stringify(after))

// ── ⑥ 对抗审查实锤回归 1：居中带内水平拖 60px 松手（dock 数值没变）→ 必须弹回原位 ────
const geom = () => page.evaluate(() => {
  const n = document.querySelector('.dsh-pitwall-node[data-active="1"]')
  const r = n.getBoundingClientRect()
  return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), width: Math.round(r.width), vw: window.innerWidth, dock: localStorage.getItem('dsh-pitwall:dock') }
})
const g0 = await geom()
const tp = await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-h .dsh-pitwall-htxt').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) } })
await page.mouse.move(tp.x, tp.y)
await page.mouse.down()
await page.mouse.move(tp.x - 60, tp.y, { steps: 6 })
await page.waitForTimeout(100)
const gDuring = await geom()
await page.mouse.up()
await page.waitForTimeout(700)
const g1 = await geom()
let dockStayedDefault = false
try { const d = JSON.parse(g1.dock || 'null'); dockStayedDefault = d !== null && d.side === 'right' && d.center === true && d.top === 0 } catch (_) {}
check('⑥ 居中带内水平拖 60px 松手（dock 数值没变）→ 弹回原位（placeTick 顶了那次 effect）',
  gDuring.left < g0.left - 10 && Math.abs(g1.left - g0.left) <= 2 && dockStayedDefault,
  JSON.stringify({ before: g0.left, during: gDuring.left, after: g1.left, dock: g1.dock }))

// ── ⑦ 对抗审查实锤回归 2：拖宽中途 sizes 变 → 右贴边不能越窗（resizeWRef 取实际宽）───
const rp = await page.evaluate(() => { const b = document.querySelector('.dsh-pitwall-resizer').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) } })
await page.mouse.move(rp.x, rp.y)
await page.mouse.down()
await page.mouse.move(rp.x - 120, rp.y, { steps: 6 })
await page.waitForTimeout(150)
const mid1 = await geom()
await page.evaluate(() => {
  const s = window.__stubState.sessions
  const ids = s.ids.slice()
  const by = Object.assign({}, s.byId)
  const t = Date.now()
  for (let i = 0; i < 20; i += 1) { const id = 'X' + i; ids.push(id); by[id] = { id, title: '加行 ' + i, cwd: 'D:/x', updatedAt: t - i * 1000, blank: false, origin: 'user' } }
  window.__set(ids, by, s.status)
})
await page.waitForTimeout(500)
const mid2 = await geom()
await page.mouse.up()
await page.waitForTimeout(500)
const done = await geom()
check('⑦ 拖宽中途快照加 20 行（sizes.card 变）→ 卡片右缘不越窗（≤ vw − EDGE）',
  mid1.right <= mid1.vw - 9 && mid2.right <= mid2.vw - 9,
  JSON.stringify({ mid1: { w: mid1.width, right: mid1.right, vw: mid1.vw }, mid2: { w: mid2.width, right: mid2.right, vw: mid2.vw }, afterUp: { w: done.width, right: done.right } }))

// ── ⑧ R214：tokenTip 缓存（同一内容第二次命中；改签名里的字段必须重算，不能吃旧值）──────
const tipProbe = await page.evaluate(() => {
  const mod2 = window.__spec.factory(function (id) { if (id === 'react') return window.React; throw new Error('req:' + id) })
  const T = mod2.__test
  const t = (k) => k
  const e1 = { total: 1880, buckets: { uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 20, cacheWriteTokens: 5 }, ctx: { pressure: 10, window: 100 }, model: { model: 'x/y', provider: 'p' }, failed: false, endedAtSeq: 0, plan: false, goal: null, todos: { done: 1, total: 3 }, spd: 1, spdRate: 42 }
  const a = T.tokenTip(e1, t)
  const b = T.tokenTip(Object.assign({}, e1), t)
  const c = T.tokenTip(Object.assign({}, e1, { todos: { done: 2, total: 3 } }), t)
  const d = T.tokenTip(Object.assign({}, e1, { buckets: { uncachedInputTokens: 101, outputTokens: 50, cacheReadTokens: 20, cacheWriteTokens: 5 } }), t)
  const f = T.tokenTip(Object.assign({}, e1, { total: 1881 }), t)
  const g = T.tokenTip(Object.assign({}, e1, { ctx: { pressure: 11, window: 100 } }), t)
  const h = T.tokenTip(Object.assign({}, e1, { spdRate: 43 }), t)
  return { len: a.length, sameContentSame: a === b, todos: a !== c, buckets: a !== d, total: a !== f, ctx: a !== g, spdRate: a !== h }
})
check('⑧ tokenTip：同内容（新对象）返回同一结果（命中缓存）；签名里的字段变了必须重算',
  tipProbe.sameContentSame === true && tipProbe.todos === true && tipProbe.buckets === true && tipProbe.total === true
    && tipProbe.ctx === true && tipProbe.spdRate === true && tipProbe.len > 20, JSON.stringify(tipProbe))

await ctx.close()
await browser.close()
server.close()
console.log(failed === 0 ? '\nR213 性能回归 全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
