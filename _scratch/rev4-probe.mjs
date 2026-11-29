// 第 4 轮可预测性/可解释性评审的独立探针。
// 只量三件事，不判定：
//  ① .sub 的 title 里到底有没有被 waitDetail 切掉的那截原文
//  ② 副标题「0 被裁」是真看得全，还是 JS 先切好导致 scrollWidth 永远等于 clientWidth
//  ③ 搜一次，等我那行 / 等我计数 还在不在
import { startServer, launch, openBoard } from '../test/harness.mjs'

const PORT = Number(process.env.PROBE_PORT || 8873)
const P = 'dsh-pitwall'
const now = Date.now()

const payload = {
  totals: {},
  sessions: {
    'w-approve': {
      total: 41234, ctx: { window: 128000, pressure: 117000 },
      todos: { done: 2, total: 6, current: '给 login.test.js 补 3 个用例' },
      verify: { lastEnd: 'completed', toolErrors: 1, toolTotal: 7, lastToolError: 'ENOENT' },
      events: [{ t: now - 600000, kind: 'tool', text: '跑 pwsh' }, { t: now - 500000, kind: 'error', text: '工具报错 ENOENT' }],
      cwd: 'D:/work/app', git: { branch: 'feature/auth' },
    },
    'w-question': {
      total: 8000, ctx: { window: 128000, pressure: 30000 },
      todos: { done: 1, total: 3, current: '合并周报' },
      verify: { lastEnd: 'completed', toolErrors: 0, toolTotal: 2 },
      cwd: 'D:/work/app', git: null,
    },
    'r-run': {
      total: 15600, ctx: { window: 128000, pressure: 61000 },
      todos: { done: 1, total: 4, current: '改 auth 路由的 401 分支' },
      git: { branch: 'feature/auth' }, cwd: 'D:/work/app',
      tools: { count: 2, since: now - 130000 }, turnOpen: true,
      step: { turn: 4, step: 2, startedAt: now - 140000, firstTokenAt: now - 120000 },
    },
    'd-done': { total: 88210, ctx: { window: 128000, pressure: 40000 }, cwd: 'D:/work/app', git: { branch: 'chore/deps' } },
  },
}

const byId = {
  'w-approve': { id: 'w-approve', title: '加单测', cwd: 'D:/work/app', updatedAt: now - 7200000, origin: 'user' },
  'w-question': { id: 'w-question', title: '合并周报', cwd: 'D:/work/app', updatedAt: now - 1200000, origin: 'user' },
  'r-run': { id: 'r-run', title: '改登录页', cwd: 'D:/work/app', updatedAt: now - 30000, origin: 'user' },
  'd-done': { id: 'd-done', title: '查依赖', cwd: 'D:/work/app', updatedAt: now - 360000, origin: 'user' },
}

const FULL_APPROVE = '删除 6 个包内 147 个文件，然后发布到 npm'
const FULL_Q = '把 24 个目录里的周报合并成一页，并且按七个巡维中心分开统计，再发给我看一下可以吗'

const server = await startServer(PORT, payload)
const browser = await launch()
const { ctx, page } = await openBoard({
  browser, port: PORT, settle: 1600, hour: 14,
  context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
  beforeMount: async (p) => {
    await p.evaluate((seed) => {
      localStorage.clear()
      localStorage.setItem('dsh-pitwall:expanded', '1')
      localStorage.setItem('dsh-pitwall:hinted', '1')
      localStorage.setItem('dsh-pitwall:width', 'full')
      localStorage.setItem('dsh-pitwall:skin', 'none')
      localStorage.setItem('dsh-pitwall:fx', 'off')
      localStorage.setItem('dsh-pitwall:filter', 'all')
      localStorage.setItem('dsh-pitwall:showall', '1')
      localStorage.setItem('dsh-pitwall:demo', 'off')
      localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
      window.__current = 'r-run'
      const mkPI = (obj) => Object.assign({
        get answerable() { return true },
        answer() { return Promise.resolve() },
      }, obj)
      const status = new Map([
        ['w-approve', { pendingInteraction: mkPI({
          kind: 'approval', key: 'k1', toolName: 'Bash',
          displayReason: { zh: seed.fullApprove },
        }) }],
        ['w-question', { pendingInteraction: mkPI({
          kind: 'question', key: 'k2',
          questions: [{ question: seed.fullQ }],
        }) }],
        ['r-run', { running: true }],
        ['d-done', { completionUnread: true }],
      ])
      window.__set(seed.ids, seed.byId, status)
    }, { ids: Object.keys(byId), byId, fullApprove: FULL_APPROVE, fullQ: FULL_Q })
  },
})

const dump = async (label) => {
  const out = await page.evaluate((P) => {
    const rows = Array.from(document.querySelectorAll('.' + P + '-row')).map((el) => {
      const sub = el.querySelector('.' + P + '-sub')
      const clientW = sub ? Math.round(sub.clientWidth) : 0
      const scrollW = sub ? Math.round(sub.scrollWidth) : 0
      return {
        phase: el.getAttribute('data-phase'),
        title: (el.querySelector('.' + P + '-ttl') || {}).textContent || '',
        subText: sub ? sub.textContent : '',
        subTitleAttr: sub ? (sub.getAttribute('title') || '') : '',
        clientW, scrollW,
        clipped: scrollW > clientW + 1,
      }
    })
    const chips = Array.from(document.querySelectorAll('.' + P + '-filters button')).map((el) => (el.textContent || '').trim())
    const groups = Array.from(document.querySelectorAll('.' + P + '-group')).map((el) => (el.textContent || '').trim())
    const head = document.querySelector('.' + P + '-head')
    // 底栏 / 分组头里有没有「还有 N」「等我 N」
    const foot = document.querySelector('.' + P + '-foot')
    return {
      rows,
      chips,
      groups,
      headText: head ? (head.textContent || '').trim() : '',
      footText: foot ? (foot.textContent || '').trim() : '',
      empty: !!(document.querySelector('.' + P + '-empty')),
      bodyText: (document.querySelector('.' + P + '-rows') || document.body).textContent.slice(0, 300),
    }
  }, P)
  console.log('\n===== ' + label + ' =====')
  console.log('rows=' + out.rows.length + '  empty=' + out.empty)
  console.log('chips : ' + JSON.stringify(out.chips))
  console.log('groups: ' + JSON.stringify(out.groups))
  console.log('head  : ' + out.headText.slice(0, 120))
  console.log('foot  : ' + out.footText.slice(0, 160))
  for (const r of out.rows) {
    console.log('  [' + r.phase + '] sub=' + r.clientW + '/' + r.scrollW + (r.clipped ? ' ⚠裁' : '') + ' | ' + r.subText)
    console.log('      titleattr: ' + JSON.stringify(r.subTitleAttr))
  }
  return out
}

const before = await dump('未搜索')
const w = before.rows.find((r) => r.title === '加单测')
console.log('\n── 断言 A：title 里有没有被切掉的原文尾巴 ──')
console.log('  原文        : ' + FULL_APPROVE)
console.log('  sub 可见    : ' + (w ? w.subText : '(缺行)'))
console.log('  title 属性  : ' + (w ? w.subTitleAttr : '(缺行)'))
console.log('  title 含「个文件」? ' + (w && w.subTitleAttr.indexOf('个文件') >= 0 ? '是' : '否'))
console.log('  title 含「然后发布」? ' + (w && w.subTitleAttr.indexOf('然后发布') >= 0 ? '是' : '否'))
console.log('  title 含「待批准」? ' + (w && w.subTitleAttr.indexOf('待批准') >= 0 ? '是' : '否'))

// ③ 搜索：输一个只命中「合并周报」的词，看等我那条还在不在
await page.fill('.' + P + '-search input', '合并')
await page.waitForTimeout(900)
const after = await dump('搜索「合并」之后')
const stillWait = after.rows.filter((r) => r.phase === 'wait')
console.log('\n── 断言 B：搜索时等我行/计数还剩什么 ──')
console.log('  搜前等我行数: ' + before.rows.filter((r) => r.phase === 'wait').length)
console.log('  搜后等我行数: ' + stillWait.length)
console.log('  搜前 chips  : ' + JSON.stringify(before.chips))
console.log('  搜后 chips  : ' + JSON.stringify(after.chips))
console.log('  搜后是否还有任何「待批准/待回答」字样: '
  + ((after.bodyText.indexOf('待批准') >= 0 || after.bodyText.indexOf('待回答') >= 0) ? '有' : '无'))

// 清空搜索，确认行回来（证明只是被滤掉，不是数据丢了）
await page.fill('.' + P + '-search input', '')
await page.waitForTimeout(800)
const back = await dump('清空搜索')
console.log('\n── 断言 C：清空搜索后等我行回来了吗 ──')
console.log('  等我行数: ' + back.rows.filter((r) => r.phase === 'wait').length)

// ③b 搜一个只命中「在跑」会话的词：等我行全被滤掉，底栏会说什么？
await page.fill('.' + P + '-search input', '登录')
await page.waitForTimeout(900)
const hid = await dump('搜索「登录」（只命中在跑那条）')
console.log('\n── 断言 D：等我全被滤掉时，底栏的自我陈述 ──')
console.log('  实际挂着的待处理数: 2（approval + question）')
console.log('  chips : ' + JSON.stringify(hid.chips))
console.log('  foot  : ' + hid.footText)
console.log('  整块板里还有「待批/待答/等我」字样吗: '
  + ((hid.bodyText + hid.footText + JSON.stringify(hid.chips)).indexOf('待') >= 0 ? '有' : '无'))

// ③c 搜一个什么都不命中的词
await page.fill('.' + P + '-search input', 'zzzznomatch')
await page.waitForTimeout(900)
const none = await dump('搜索不命中')
console.log('\n── 断言 E：不命中时的空态与底栏 ──')
console.log('  chips : ' + JSON.stringify(none.chips))
console.log('  foot  : ' + none.footText)
console.log('  empty : ' + none.empty)

await ctx.close()
await browser.close()
server.close()
