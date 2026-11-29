// 第 4 轮：量「副标题这一行到底装得下几个字」。
// 目的：判断 displayReason 的 12 字上限是「按像素定的合理值」还是「比能装的少一大截」。
import { startServer, launch, openBoard } from '../test/harness.mjs'

const PORT = Number(process.env.PROBE_PORT || 8881)
const P = 'dsh-pitwall'
const now = Date.now()

const FULL = '删除 6 个包内 147 个文件，然后发布到 npm'
const FULLQ = '把 24 个目录里的周报合并成一页，并且按七个巡维中心分开统计，再发给我看一下可以吗'

const payload = {
  totals: {},
  sessions: {
    'w-approve': {
      total: 41234, ctx: { window: 128000, pressure: 117000 },
      todos: { done: 2, total: 6, current: '给 login.test.js 补 3 个用例' },
      verify: { lastEnd: 'completed', toolErrors: 1, toolTotal: 7, lastToolError: 'ENOENT' },
      events: [{ t: now - 500000, kind: 'error', text: '工具报错 ENOENT' }],
      cwd: 'D:/work/app', git: { branch: 'feature/auth' },
    },
    'w-approve2': {
      total: 12000, ctx: null,
      verify: { lastEnd: 'completed', toolErrors: 0, toolTotal: 1 },
      cwd: 'D:/work/app', git: null,
    },
    'r-run': {
      total: 15600, ctx: { window: 128000, pressure: 61000 },
      git: { branch: 'feature/auth' }, cwd: 'D:/work/app',
      tools: { count: 2, since: now - 130000 }, turnOpen: true,
      step: { turn: 4, step: 2, startedAt: now - 140000, firstTokenAt: now - 120000 },
    },
  },
}

const byId = {
  'w-approve': { id: 'w-approve', title: '加单测', cwd: 'D:/work/app', updatedAt: now - 7200000, origin: 'user' },
  'w-approve2': { id: 'w-approve2', title: '发布构建', cwd: 'D:/work/app', updatedAt: now - 3600000, origin: 'user' },
  'r-run': { id: 'r-run', title: '改登录页', cwd: 'D:/work/app', updatedAt: now - 30000, origin: 'user' },
}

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
        ['w-approve', { pendingInteraction: mkPI({ kind: 'approval', key: 'k1', toolName: 'Bash', displayReason: { zh: seed.full } }) }],
        ['w-approve2', { pendingInteraction: mkPI({ kind: 'approval', key: 'k9', toolName: 'Write', reason: seed.fullq }) }],
        ['r-run', { running: true }],
      ])
      window.__set(seed.ids, seed.byId, status)
    }, { ids: Object.keys(byId), byId, full: FULL, fullq: FULLQ })
  },
})

const out = await page.evaluate((arg) => {
  const { P, FULL, FULLQ } = arg
  const res = []
  for (const el of document.querySelectorAll('.' + P + '-row')) {
    const sub = el.querySelector('.' + P + '-sub')
    const txt = el.querySelector('.' + P + '-txt')
    const ttl = el.querySelector('.' + P + '-ttl')
    if (!sub || !txt) continue
    const cs = getComputedStyle(sub)
    // 这一行真正能给副标题的宽度 = .txt 的 clientWidth（sub 是它下面的块）
    const avail = Math.round(txt.clientWidth)
    // 用同一份字体量每个字的宽度，算「最多能塞几个字」
    const cv = document.createElement('canvas')
    const c2 = cv.getContext('2d')
    c2.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily
    const widthOf = (s) => c2.measureText(s).width
    const strs = [FULL, FULLQ]
    const fits = {}
    for (const s of strs) {
      let acc = 0
      let n = 0
      for (let i = 0; i < s.length; i += 1) {
        const w = widthOf(s[i])
        if (acc + w > avail) break
        acc += w
        n = i + 1
      }
      fits[s.slice(0, 8)] = { charsFit: n, of: s.length, px: Math.round(acc) }
    }
    res.push({
      title: (ttl || {}).textContent || '',
      phase: el.getAttribute('data-phase'),
      fontSize: cs.fontSize,
      subClient: Math.round(sub.clientWidth),
      subScroll: Math.round(sub.scrollWidth),
      txtW: avail,
      subText: sub.textContent,
      fullW: Math.round(widthOf(FULL)),
      fullQW: Math.round(widthOf(FULLQ)),
      fits,
    })
  }
  return res
}, { P, FULL, FULLQ })

for (const r of out) {
  console.log('--- ' + r.phase + ' 《' + r.title + '》 font=' + r.fontSize + ' txtW=' + r.txtW + ' sub=' + r.subClient + '/' + r.subScroll)
  console.log('    当前显示: ' + r.subText)
  console.log('    整句像素: 删除那句=' + r.fullW + 'px / 问题那句=' + r.fullQW + 'px')
  console.log('    这一行装得下: ' + JSON.stringify(r.fits))
}

await ctx.close()
await browser.close()
server.close()
