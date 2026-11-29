// 评审探针 3：定论三件事
//  A) harness 的判据 scrollWidth > clientWidth 在这块副标题上到底灵不灵（强行塞长串验证）
//  B) 副标题内容的**真实**宽度（shrink-to-fit 克隆量，不再用 Range 求和 —— 那会重复计数）
//  C) 真实字号下，「删除 6 个包内 147 个文件，然后发布到 npm」这句能显示到第几个字
import { startServer, launch, openBoard } from '../../test/harness.mjs'

const PORT = 8994
const REASON = '删除 6 个包内 147 个文件，然后发布到 npm'
const SANDBOX = '把 24 个目录里的周报合并成一页'

const server = await startServer(PORT, {
  sessions: {
    ap1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/pkg', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    sz1: {
      total: 5000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/sz', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})
const browser = await launch()

const build = (payloadReason, payloadSandbox) => ({
  sessions: {
    ap1: {
      total: 12000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/pkg', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
    sz1: {
      total: 5000, failed: false, turnOpen: true, lastStepKind: '', step: null, tools: null,
      verify: null, events: null, git: null, cwd: 'D:/x/sz', plan: false, goal: null, todos: null, model: null, ctx: null,
    },
  },
})

async function mount(skin) {
  const { ctx, page } = await openBoard({
    browser, port: PORT, settle: 1700, hour: 14,
    context: { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 },
    beforeMount: async (p) => {
      await p.evaluate((sk) => {
        localStorage.clear()
        localStorage.setItem('dsh-pitwall:expanded', '1')
        localStorage.setItem('dsh-pitwall:hinted', '1')
        localStorage.setItem('dsh-pitwall:width', 'full')
        localStorage.setItem('dsh-pitwall:skin', sk)
        localStorage.setItem('dsh-pitwall:filter', 'all')
        localStorage.setItem('dsh-pitwall:showall', '1')
        localStorage.setItem('dsh-pitwall:dock', JSON.stringify({ side: 'left', center: false, top: 8 }))
        window.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
        const n = Date.now()
        window.__set(['ap1', 'sz1'], {
          ap1: { id: 'ap1', title: '发布构建', cwd: 'D:/x/pkg', updatedAt: n, blank: false, origin: 'user' },
          sz1: { id: 'sz1', title: '沙箱升级', cwd: 'D:/x/sz', updatedAt: n - 2000, blank: false, origin: 'user' },
        }, new Map([
          ['ap1', { running: true, pendingInteraction: {
            kind: 'approval', key: 'k1', toolName: 'Bash',
            displayReason: { zh: '删除 6 个包内 147 个文件，然后发布到 npm' },
            get answerable() { return true }, answer() { return Promise.resolve() },
          } }],
          ['sz1', { running: true, pendingInteraction: {
            kind: 'approval', key: 'k2', toolName: 'Bash',
            displayReason: { zh: '允许本次操作使用 danger-full-access 权限：把 24 个目录里的周报合并成一页' },
            get answerable() { return true }, answer() { return Promise.resolve() },
          } }],
        ]))
      }, skin)
    },
  })
  await page.waitForTimeout(1400)
  return { ctx, page }
}

// 用克隆量任意 markup 的真实宽度
async function widthOf(page, parts) {
  return page.evaluate((ps) => {
    const sub = document.querySelector('.dsh-pitwall-sub')
    if (!sub) return -1
    const clone = sub.cloneNode(false)
    clone.removeAttribute('title')
    clone.style.cssText = 'position:absolute;left:-9999px;top:0;width:auto;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap;'
    ps.forEach((p, i) => {
      if (i > 0) clone.appendChild(document.createTextNode(' · '))
      if (p.tone) {
        const b = document.createElement('b')
        b.setAttribute('data-tone', p.tone)
        b.textContent = p.t
        clone.appendChild(b)
      } else {
        clone.appendChild(document.createTextNode(p.t))
      }
    })
    document.body.appendChild(clone)
    const w = clone.getBoundingClientRect().width
    clone.remove()
    return Math.round(w * 100) / 100
  }, parts)
}

const out = { skins: {} }
for (const skin of ['none', 'biotech']) {
  const { ctx, page } = await mount(skin)
  const geom = await page.evaluate(() => {
    const res = []
    for (const row of document.querySelectorAll('.dsh-pitwall-row')) {
      const ttl = row.querySelector('.dsh-pitwall-ttl')
      const sub = row.querySelector('.dsh-pitwall-sub')
      if (!sub) continue
      const cs = window.getComputedStyle(sub)
      // 真实内容宽：克隆
      const clone = sub.cloneNode(true)
      clone.removeAttribute('title')
      clone.style.cssText = 'position:absolute;left:-9999px;top:0;width:auto;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap;'
      document.body.appendChild(clone)
      const trueW = clone.getBoundingClientRect().width
      clone.remove()
      // A) 强行塞一段 40 个汉字，看 scrollWidth 会不会 > clientWidth
      const backup = sub.innerHTML
      sub.textContent = '测试超长溢出检测测试超长溢出检测测试超长溢出检测测试超长溢出检测'
      const forced = { client: Math.round(sub.clientWidth), scroll: Math.round(sub.scrollWidth) }
      sub.innerHTML = backup
      res.push({
        title: ttl ? ttl.textContent : '',
        text: sub.textContent,
        fontSize: cs.fontSize,
        clientW: Math.round(sub.clientWidth),
        trueContentW: Math.round(trueW),
        slackPx: Math.round(sub.clientWidth - trueW),
        scrollW: Math.round(sub.scrollWidth),
        forcedOverflow: forced,
        forcedDetected: forced.scroll > forced.client + 1,
      })
    }
    return res
  })

  const widths = {}
  const cases = {
    '当前显示（12字+tag）': [{ t: '删除 6 个包内 147…', tone: 'bad' }, { t: '待批准', tone: 'bad' }],
    '只首句（14字）+tag': [{ t: '删除 6 个包内 147 个文件', tone: 'bad' }, { t: '待批准', tone: 'bad' }],
    '整句+tag': [{ t: REASON, tone: 'bad' }, { t: '待批准', tone: 'bad' }],
    '沙箱整句+tag': [{ t: SANDBOX, tone: 'bad' }, { t: '待批准', tone: 'bad' }],
    '沙箱当前+tag': [{ t: '把 24 个目录里的周报…', tone: 'bad' }, { t: '待批准', tone: 'bad' }],
  }
  for (const k of Object.keys(cases)) widths[k] = await widthOf(page, cases[k])

  // C) 逐字加长，找「能显示到第几个字」（detail 单独 + tag 占位）
  const clientW = geom.length > 0 ? geom[0].clientW : 0
  const fit = await page.evaluate((args) => {
    const sub = document.querySelector('.dsh-pitwall-sub')
    const clone = sub.cloneNode(false)
    clone.removeAttribute('title')
    clone.style.cssText = 'position:absolute;left:-9999px;top:0;width:auto;max-width:none;overflow:visible;text-overflow:clip;white-space:nowrap;'
    document.body.appendChild(clone)
    const measure = () => Math.round(clone.getBoundingClientRect().width)
    const tag = document.createElement('b')
    tag.setAttribute('data-tone', 'bad')
    tag.textContent = '待批准'
    const b = document.createElement('b')
    b.setAttribute('data-tone', 'bad')
    clone.appendChild(b)
    clone.appendChild(document.createTextNode(' · '))
    clone.appendChild(tag)
    const rows = []
    for (let i = 1; i <= args.s.length; i += 1) {
      b.textContent = args.s.slice(0, i)
      rows.push({ n: i, s: args.s.slice(0, i), w: measure() })
    }
    clone.remove()
    return { rows, tagW: null }
  }, { s: '删除 6 个包内 147 个文件，然后发布到 npm', clientW })

  out.skins[skin] = { geom, widths, fit: fit.rows.filter((r) => r.w <= clientW).length, fitRows: fit.rows }
  await ctx.close()
}

await browser.close()
server.close()

for (const skin of Object.keys(out.skins)) {
  const s = out.skins[skin]
  console.log('\n══════ skin=' + skin + ' ══════')
  for (const g of s.geom) {
    console.log('行「' + g.title + '」 ' + JSON.stringify(g.text))
    console.log('   字号=' + g.fontSize + ' client=' + g.clientW + ' 内容真宽=' + g.trueContentW + ' 余量=' + g.slackPx + 'px scroll=' + g.scrollW)
    console.log('   强行塞 40 汉字: client=' + g.forcedOverflow.client + ' scroll=' + g.forcedOverflow.scroll + ' → 判据' + (g.forcedDetected ? '有效 ✓' : '失效 ✗'))
  }
  console.log('候选宽度: ' + JSON.stringify(s.widths))
  console.log('逐字加长，全宽放得下 12 字以内的最长前缀 = 第 ' + s.fit + ' 个字')
  console.log('   ' + s.fitRows.filter((r) => r.n <= 18).map((r) => r.n + ':' + r.w).join('  '))
}
