// R208 — 点开「修复会话看板插件」这种新工作区的会话，置顶和更早的整组消失（先生 12-17 截图）
//
// 根因：「本工作区」范围取的是当前会话的 cwd（byId[currentId].cwd）。点开
// D:\dsh插件开发 里的会话后，本工作区只剩 2 条 → 别区的置顶与更早整组被 cwd
// 过滤没。同一份 241 条会话按当前会话所在目录切成两套「版本」
// （截图1: 70+171=241，截图2: 144+97=241）。不是真的有两套记录。
// 修法：① 默认范围改「全部工作区」；② 旧版隐式写下的 showall=0 一次性迁移到 1；
//       ③ 置顶行不受 cwd 过滤（点「本工作区」时置顶也在置顶组）。
import { startServer, launch, openBoard } from './harness.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PORT = 9148
let failed = 0
const check = (name, ok, detail) => {
  if (!ok) failed += 1
  console.log((ok ? '✓' : '✗') + ' ' + name + (detail ? '  — ' + detail : ''))
}

// ── 一、旧偏好迁移函数（离线跑，不经浏览器夹具）──────────────────────────
{
  const here = path.dirname(fileURLToPath(import.meta.url))
  const code = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
  let captured = null
  const store = new Map([['dsh-pitwall:showall', '0']])
  const windowStub = {
    __ModuleLoader__: { load: (spec) => { captured = spec } },
    innerWidth: 1728,
    innerHeight: 990,
    addEventListener() {},
    removeEventListener() {},
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)) },
    },
  }
  const React = {
    Fragment: Symbol('Fragment'),
    createElement: () => ({}),
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useEffect() {}, useLayoutEffect() {},
    useRef: (v) => ({ current: v }), useCallback: (f) => f,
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
  T.migrateScopeDefaultV2()
  check('旧版隐式默认 showall=0 升级后一次性迁移成 1（全部）', store.get('dsh-pitwall:showall') === '1', String(store.get('dsh-pitwall:showall')))
  store.set('dsh-pitwall:showall', '0') // 用户后来自己点了「本工作区」
  T.migrateScopeDefaultV2()
  check('迁移只做一次：用户自己点回本工作区后不再被改回全部', store.get('dsh-pitwall:showall') === '0', String(store.get('dsh-pitwall:showall')))
  store.delete('dsh-pitwall:showall')
  store.delete('dsh-pitwall:scope-default-v2')
  T.migrateScopeDefaultV2()
  check('新用户没有存过偏好：迁移不乱写 showall，交给默认值（true → 全部）', store.has('dsh-pitwall:showall') === false, String(store.get('dsh-pitwall:showall')))
}

// ── 二、浏览器里复现截图场景 ────────────────────────────────────────────────
const now = Date.now()
const ids = []
const byId = {}
const sessions = {}
const status = {}
const tags = {}
const add = (id, title, cwd, phase, tag) => {
  ids.push(id)
  byId[id] = { id, title, cwd, updatedAt: now - ids.length * 60e3, blank: false, origin: 'user' }
  sessions[id] = { total: 100, failed: false, plan: false, ctx: null, todos: null, events: null,
    title, model: { provider: 'x', model: 'y' }, cwd, phase }
  if (phase === 'run') status[id] = { running: true }
  if (tag) tags[id] = { key: tag, label: '', source: 'manual', at: now }
}
// 当前会话所在的新目录（D:\dsh插件开发 的缩影）：只有 2 条
add('CUR-FIX', '修复会话看板插件', 'D:/new', 'idle')
add('NEW2', '新目录第二条', 'D:/new', 'idle')
// 车辆管理工作（截图1 的本工作区）
add('P1', '置顶-车辆管理', 'D:/cur', 'idle')
add('IDLE1', '车辆管理-旧会话甲', 'D:/cur', 'idle')
add('IDLE2', '车辆管理-旧会话乙', 'D:/cur', 'idle')
add('RUN1', '车辆管理-在跑', 'D:/cur', 'run')
add('TAG1', '车辆维修', 'D:/cur', 'idle', 'week')
// default-workspace（截图2 的本工作区）
add('P2', '置顶-默认区', 'D:/other', 'idle')
add('IDLE3', '默认区-旧会话甲', 'D:/other', 'idle')
add('IDLE4', '默认区-旧会话乙', 'D:/other', 'idle')
add('RUN2', '默认区-在跑', 'D:/other', 'run')
add('TAG2', '群报数小程序', 'D:/other', 'idle', 'month')
// 已归档：永远不该被画出来
add('ARCH1', '已归档会话', 'D:/cur', 'idle')

const ALL_TITLES = ['修复会话看板插件', '新目录第二条', '置顶-车辆管理', '车辆管理-旧会话甲', '车辆管理-旧会话乙',
  '车辆管理-在跑', '车辆维修', '置顶-默认区', '默认区-旧会话甲', '默认区-旧会话乙', '默认区-在跑', '群报数小程序']

const server = await startServer(PORT, { sessions, totals: {}, archived: ['ARCH1'] })
const browser = await launch()
const { page } = await openBoard({
  browser, port: PORT, settle: 1200, hour: 14,
  context: { viewport: { width: 760, height: 900 } },
  beforeMount: async (p) => {
    await p.evaluate(() => {
      localStorage.clear()
      for (const [k, v] of Object.entries({ expanded: '1', hinted: '1', width: 'full', skin: 'neutral', filter: 'all' })) localStorage.setItem('dsh-pitwall:' + k, v)
      localStorage.setItem('dsh-pitwall:pinned', JSON.stringify(['P1', 'P2']))
      window.__current = 'CUR-FIX'
    })
    await p.evaluate((arg) => {
      localStorage.setItem('dsh-pitwall:period-tags', JSON.stringify(arg.tags))
      window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status)))
    }, { ids, byId, status, tags })
  },
})
await page.waitForTimeout(900)

const snap = () => page.evaluate(() => {
  const groups = [...document.querySelectorAll('.dsh-pitwall-group')].map((g) => {
    let el = g.nextElementSibling
    const rows = []
    while (el && !el.classList.contains('dsh-pitwall-group')) {
      if (el.classList.contains('dsh-pitwall-row')) {
        const t = el.querySelector('.dsh-pitwall-ttl')
        rows.push(t ? t.textContent.trim() : '')
      }
      el = el.nextElementSibling
    }
    return { phase: g.getAttribute('data-phase'), count: g.getAttribute('data-count'), rows }
  })
  const btn = [...document.querySelectorAll('.dsh-pitwall-more')].find((x) => x.textContent.includes('其他工作区'))
  const seg = [...document.querySelectorAll('.dsh-pitwall-seg button')].map((b) => ({
    text: b.textContent.trim(), on: b.getAttribute('data-on') === '1', pressed: b.getAttribute('aria-pressed'),
  }))
  return {
    groups,
    rows: [...document.querySelectorAll('.dsh-pitwall-row .dsh-pitwall-ttl')].map((x) => x.textContent.trim()),
    other: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '',
    seg,
  }
})

// A. 首次挂载（没存过 showall）→ 默认「全部」
const a = await snap()
const allBtn = a.seg.find((b) => b.text === '全部') || { on: false, pressed: '' }
const wsBtn = a.seg.find((b) => b.text === '本工作区') || { on: false }
check('默认范围是「全部」不是「本工作区」', allBtn.on === true && allBtn.pressed === 'true' && wsBtn.on !== true, JSON.stringify(a.seg))
check('默认显示全部工作区 12 条会话（旧版只剩 本区2 + 在跑2 + 周期2 = 6 条）', a.rows.length === 12 && ALL_TITLES.every((t) => a.rows.includes(t)), 'rows=' + a.rows.length + ' ' + JSON.stringify(a.rows))
const aPin = a.groups.find((g) => g.phase === 'pinned')
check('「置顶」组在，2 条跨区置顶都在（P1 车辆管理 / P2 默认区）', !!aPin && aPin.count === '2' && aPin.rows.includes('置顶-车辆管理') && aPin.rows.includes('置顶-默认区'), JSON.stringify(aPin))
const aIdle = a.groups.find((g) => g.phase === 'idle')
check('「更早」组在，包含别区的旧会话（车辆管理-旧会话甲 / 默认区-旧会话甲）', !!aIdle && aIdle.rows.includes('车辆管理-旧会话甲') && aIdle.rows.includes('默认区-旧会话甲'), JSON.stringify(aIdle && aIdle.rows))
check('「全部」时不再出现「其他工作区 N」按钮', a.other === '', a.other)

// B. 点开另一个工作区的会话（当前会话换到 D:/cur 的 IDLE1）→ 名单不变
await page.evaluate((arg) => {
  window.__current = 'IDLE1'
  window.__set(arg.ids, arg.byId, new Map(Object.entries(arg.status)))
}, { ids, byId, status })
await page.waitForTimeout(400)
const b = await snap()
check('当前会话换到别的工作区后，列表一条不少（不再出现两套「版本」）', b.rows.length === 12 && ALL_TITLES.every((t) => b.rows.includes(t)), 'rows=' + b.rows.length)
check('切换后「置顶」「更早」两组仍在', !!b.groups.find((g) => g.phase === 'pinned') && !!b.groups.find((g) => g.phase === 'idle'), JSON.stringify(b.groups.map((g) => g.phase)))

// C. 手动点「本工作区」→ 只画本区 + 活跃/周期；置顶照样在置顶组
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.dsh-pitwall-seg button')].find((x) => x.textContent.trim() === '本工作区')
  if (btn) btn.click()
})
await page.waitForTimeout(400)
const c = await snap()
const cPin = c.groups.find((g) => g.phase === 'pinned')
check('「本工作区」模式下置顶组仍在：跨区的 P1/P2 不被 cwd 过滤（R208 ②）', !!cPin && cPin.count === '2' && cPin.rows.includes('置顶-车辆管理') && cPin.rows.includes('置顶-默认区'), JSON.stringify(cPin))
check('「本工作区」模式只留本区 2 条 + 置顶 2 + 在跑 2 + 周期 2 = 8 条', c.rows.length === 8, 'rows=' + c.rows.length + ' ' + JSON.stringify(c.rows))
check('「其他工作区」只数点「全部」会多出来的 4 条空闲（不含置顶/活跃/周期）', c.other === '其他工作区 4', c.other)
const cIdle = c.groups.find((g) => g.phase === 'idle')
// B 步把当前会话换成了 IDLE1（D:/cur），所以此时「本工作区」= D:/cur
check('「更早」组仍在（此时本区 D:/cur 的 2 条旧会话）', !!cIdle && cIdle.rows.includes('车辆管理-旧会话甲') && cIdle.rows.includes('车辆管理-旧会话乙'), JSON.stringify(cIdle && cIdle.rows))

// D. 点回「全部」→ 恢复 12 条
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.dsh-pitwall-seg button')].find((x) => x.textContent.trim() === '全部')
  if (btn) btn.click()
})
await page.waitForTimeout(400)
const d = await snap()
check('点回「全部」恢复 12 条、按钮消失', d.rows.length === 12 && d.other === '', 'rows=' + d.rows.length + ' other=' + d.other)

await browser.close()
server.close()
console.log(failed === 0 ? '\n全部通过 ✅' : '\n有 ' + failed + ' 条没过')
process.exit(failed === 0 ? 0 : 1)
